const kinds = ["mic", "cam", "screen"] as const;
type Kind = (typeof kinds)[number];
type Signal =
	| { type: "request" }
	| { type: "offer" | "answer"; session: string; sdp: string }
	| { type: "ice"; session: string; candidate: RTCIceCandidateInit }
	| { type: "tracks"; session: string; revision: number; active: Kind[] };

type Peer = {
	id: string;
	session: string;
	pc: RTCPeerConnection;
	timer?: ReturnType<typeof setTimeout>;
	queue: Promise<void>;
	early: RTCIceCandidateInit[];
	revision: number;
	seen: number;
	active: Set<Kind>;
	shown: Set<Kind>;
};

/** One offerer per pair, with fixed duplex m-lines in mic/camera/screen order.
 * Toggling devices never changes the SDP. replaceTrack(null) doesn't end the
 * receiver's track, so explicitly advertise which slots are in use. */
export class Mesh {
	private id: string;
	private send: (to: string, data: string) => void;
	private remote: (id: string, kind: Kind, track: MediaStreamTrack | null) => void;
	private status: (id: string, state: string) => void;
	private iceServers: RTCIceServer[];
	private peers = new Map<string, Peer>();
	private local = new Map<Kind, MediaStreamTrack>();
	private closed = false;

	constructor(
		id: string,
		send: Mesh["send"],
		remote: Mesh["remote"],
		status: Mesh["status"],
		iceServers: RTCIceServer[] = [],
	) {
		this.id = id;
		this.send = send;
		this.remote = remote;
		this.status = status;
		this.iceServers = iceServers;
	}

	sync(ids: string[]) {
		if (this.closed) return;
		const wanted = new Set(ids);
		wanted.delete(this.id);
		for (const p of this.peers.values()) if (!wanted.has(p.id)) this.drop(p);
		for (const id of wanted) if (!this.peers.has(id)) this.start(id);
	}

	private start(id: string, offer?: { session: string; sdp: string }) {
		const old = this.peers.get(id);
		if (old) this.drop(old);
		let pc: RTCPeerConnection;
		try {
			pc = new RTCPeerConnection({ iceServers: this.iceServers });
		} catch {
			this.status(id, "failed");
			return;
		}
		const caller = this.id < id;
		const p: Peer = {
			id,
			pc,
			session: offer?.session ?? (caller ? crypto.getRandomValues(new Uint32Array(4)).join("-") : ""),
			queue: Promise.resolve(),
			early: [],
			revision: 0,
			seen: 0,
			active: new Set(),
			shown: new Set(),
		};
		this.peers.set(id, p);
		this.status(id, "connecting");
		pc.onicecandidate = ({ candidate }) => {
			if (candidate) this.signal(p, { type: "ice", session: p.session, candidate: candidate.toJSON() });
		};
		pc.onconnectionstatechange = () => {
			if (!this.current(p)) return;
			const state = pc.connectionState;
			this.status(id, state);
			if (state === "connected") {
				clearTimeout(p.timer);
				// Reassert publication state if signaling raced the initial offer.
				this.advertise(p);
			}
			if (state === "failed") this.retry(p, 1000);
			if (state === "disconnected") this.retry(p, 5000);
		};
		// Covers missed initial signaling, lost answers, and stalled ICE. Only the
		// smaller id ever sends offers, including on a full connection rebuild.
		this.retry(p, 15000);
		if (caller) {
			this.enqueue(p, async () => {
				for (const k of kinds) pc.addTransceiver(k === "mic" ? "audio" : "video", { direction: "sendrecv" });
				await this.attach(p);
				await this.describe(p, "offer");
			});
		} else if (offer) {
			this.enqueue(p, async () => {
				await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
				for (const t of pc.getTransceivers()) t.direction = "sendrecv";
				await this.attach(p);
				await this.describe(p, "answer");
			});
		} else {
			// Let an in-flight offer arrive before asking the other side to retry.
			clearTimeout(p.timer);
			p.timer = setTimeout(
				() => {
					this.retry(p, 15000);
					this.signal(p, { type: "request" });
				},
				old ? 0 : 800,
			);
		}
	}

	private current(p: Peer) {
		return this.peers.get(p.id) === p;
	}
	private retry(p: Peer, ms: number) {
		clearTimeout(p.timer);
		p.timer = setTimeout(() => {
			if (this.current(p)) this.start(p.id);
		}, ms);
	}
	private enqueue(p: Peer, action: () => Promise<void>) {
		p.queue = p.queue
			.then(() => {
				if (this.current(p)) return action();
			})
			.catch(() => {
				if (this.current(p)) {
					this.status(p.id, "failed");
					this.retry(p, 2000);
				}
			});
	}
	private signal(p: Peer, message: Signal) {
		if (this.current(p)) this.send(p.id, JSON.stringify(message));
	}
	private async describe(p: Peer, type: "offer" | "answer") {
		await p.pc.setLocalDescription();
		this.signal(p, { type, session: p.session, sdp: p.pc.localDescription!.sdp });
		this.advertise(p);
	}
	private async attach(p: Peer) {
		const slots = p.pc.getTransceivers();
		if (slots.length !== kinds.length) throw new Error("Unexpected media slots");
		await Promise.all(kinds.map((k, i) => slots[i].sender.replaceTrack(this.local.get(k) ?? null)));
	}
	private advertise(p: Peer) {
		const slots = p.pc.getTransceivers();
		const active = kinds.filter((_, i) => slots[i].sender.track?.readyState === "live");
		this.signal(p, { type: "tracks", session: p.session, revision: ++p.revision, active });
	}

	publish(kind: Kind, track: MediaStreamTrack | null) {
		if (this.closed) return;
		if (track) this.local.set(kind, track);
		else this.local.delete(kind);
		for (const p of this.peers.values())
			if (p.session)
				this.enqueue(p, async () => {
					const slot = p.pc.getTransceivers()[kinds.indexOf(kind)];
					await slot.sender.replaceTrack(this.local.get(kind) ?? null);
					this.advertise(p);
				});
	}

	receive(from: string, data: string) {
		const p = this.peers.get(from);
		if (!p) return;
		let msg: Signal;
		try {
			msg = JSON.parse(data);
		} catch {
			return;
		}
		if (!msg || typeof msg !== "object") return;
		if (msg.type === "request") {
			if (this.id < from) this.start(from);
			return;
		}
		if (!msg.session || typeof msg.session !== "string") return;
		if (msg.type === "offer") {
			if (this.id > from && msg.session !== p.session && typeof msg.sdp === "string") this.start(from, msg);
			return;
		}
		if (msg.session !== p.session) return;
		this.enqueue(p, async () => {
			const pc = p.pc;
			if (msg.type === "answer" && this.id < from && !pc.remoteDescription && typeof msg.sdp === "string") {
				await pc.setRemoteDescription({ type: "answer", sdp: msg.sdp });
				for (const ice of p.early) await pc.addIceCandidate(ice).catch(() => {});
				p.early = [];
				this.render(p);
			} else if (msg.type === "ice" && typeof msg.candidate?.candidate === "string") {
				if (pc.remoteDescription) await pc.addIceCandidate(msg.candidate).catch(() => {});
				else if (p.early.length < 128) p.early.push(msg.candidate);
			} else if (
				msg.type === "tracks" &&
				Number.isSafeInteger(msg.revision) &&
				msg.revision > p.seen &&
				Array.isArray(msg.active)
			) {
				p.seen = msg.revision;
				p.active = new Set(msg.active);
				this.render(p);
			}
		});
	}
	private render(p: Peer) {
		if (!this.current(p) || !p.pc.remoteDescription) return;
		const slots = p.pc.getTransceivers();
		kinds.forEach((k, i) => {
			if (p.active.has(k) === p.shown.has(k)) return;
			if (p.active.has(k)) p.shown.add(k);
			else p.shown.delete(k);
			this.remote(p.id, k, p.active.has(k) ? slots[i].receiver.track : null);
		});
	}
	private drop(p: Peer) {
		this.peers.delete(p.id);
		clearTimeout(p.timer);
		p.pc.onicecandidate = null;
		p.pc.onconnectionstatechange = null;
		p.pc.close();
		for (const k of p.shown) this.remote(p.id, k, null);
		this.status(p.id, "closed");
	}
	close() {
		this.closed = true;
		for (const p of this.peers.values()) this.drop(p);
		this.local.clear();
	}
}
