/** A single opted-in Party listener. Never opens devices or communicates with an agent. */
type Options = {
	audio: AudioContext;
	url: () => Promise<string>;
	final: (text: string) => void;
	partial: (text: string) => void;
	error: (text: string) => void;

	connected: (on: boolean) => void;
};

// Integrate over each output sample, retaining fractional samples between
// callbacks (in particular 44.1 kHz doesn't divide evenly into 16 kHz).
function encoder(rate: number) {
	const width = rate / 16000;
	let remaining = width,
		sum = 0;
	return (input: Float32Array) => {
		const out = new DataView(new ArrayBuffer(2 * (1 + Math.ceil(input.length / width))));
		let offset = 0;
		for (const sample of input) {
			let left = 1;
			while (left > 0) {
				const n = Math.min(remaining, left);
				sum += sample * n;
				left -= n;
				remaining -= n;
				if (remaining === 0) {
					out.setInt16(offset, Math.max(-32768, Math.min(32767, Math.round((32768 * sum) / width))), true);
					offset += 2;
					remaining = width;
					sum = 0;
				}
			}
		}
		return new Uint8Array(out.buffer, 0, offset);
	};
}

export class SpeechLink {
	private options: Options;
	private closed = false;
	private socket?: WebSocket;
	private ready = false;
	private retry?: ReturnType<typeof setTimeout>;
	private timeout?: ReturnType<typeof setTimeout>;
	private generation = 0;
	private failures = 0;
	private detach?: () => void;
	private track: MediaStreamTrack | null = null;
	constructor(options: Options) {
		this.options = options;
		void this.connect();
	}
	private async connect() {
		if (this.closed) return;
		const generation = ++this.generation;
		this.timeout = setTimeout(() => this.failed("Speech connection timed out."), 20000);
		try {
			const path = await this.options.url();
			if (this.closed || generation !== this.generation) return;
			if (!path.startsWith("/x/badlogic.voice/room/")) throw new Error("No voice room");
			const socket = new WebSocket(location.origin.replace(/^http/, "ws") + path);
			this.socket = socket;
			socket.binaryType = "arraybuffer";
			socket.onclose = (e) => {
				if (socket === this.socket)
					this.failed(e.reason || "Speech disconnected. Check Voice mode and session access.", e.code !== 1008);
			};
			socket.onmessage = (e) => {
				if (socket !== this.socket) return;
				try {
					if (typeof e.data === "string") this.event(JSON.parse(e.data));
				} catch {
					this.failed("Cannot process speech audio.");
				}
			};
		} catch {
			if (!this.closed && generation === this.generation)
				this.failed("Cannot open speech. Check Voice mode and session access.");
		}
	}
	private failed(message: string, retry = true) {
		this.disconnect();
		this.options.error(message);
		if (retry && !this.closed)
			this.retry = setTimeout(() => void this.connect(), Math.min(30000, 1000 * 2 ** Math.min(this.failures++, 5)));
	}
	private disconnect() {
		++this.generation;
		clearTimeout(this.timeout);
		clearTimeout(this.retry);
		this.ready = false;
		const socket = this.socket;
		this.socket = undefined;
		socket?.close();

		this.options.partial("");
		this.options.connected(false);
	}
	private send(command: object) {
		if (this.ready && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(command));
	}
	private listening() {
		return this.ready && this.track?.readyState === "live" && this.track.enabled && !this.track.muted;
	}
	mic(track: MediaStreamTrack | null) {
		if (this.closed || track === this.track) return;
		this.detach?.();
		this.detach = undefined;
		this.track = null;
		this.options.partial("");
		this.send({ type: "reset" });
		if (!track || track.kind !== "audio" || track.readyState !== "live") return;
		try {
			const audio = this.options.audio;
			const source = audio.createMediaStreamSource(new MediaStream([track]));
			// Same silent ScriptProcessor tap as Voice mode; only read the input.
			const tap = audio.createScriptProcessor(1024, 1, 1);
			const encode = encoder(audio.sampleRate);
			const ended = () => this.mic(null);
			this.track = track;
			this.detach = () => {
				track.removeEventListener("ended", ended);
				tap.onaudioprocess = null;
				source.disconnect();
				tap.disconnect();
			};
			track.addEventListener("ended", ended);
			tap.onaudioprocess = (e) => {
				const ws = this.socket;
				if (
					track !== this.track ||
					!this.listening() ||
					ws?.readyState !== WebSocket.OPEN ||
					ws.bufferedAmount > 16000
				)
					return;
				ws.send(encode(e.inputBuffer.getChannelData(0)));
			};
			source.connect(tap);
			tap.connect(audio.destination);
		} catch {
			this.mic(null);
			this.options.error("Cannot read the Party microphone.");
		}
	}
	private event(e: Record<string, unknown>) {
		switch (e.type) {
			case "welcome":
				if (e.micSampleRate !== 16000) {
					this.failed("Unsupported speech sample rate.", false);
					return;
				}
				clearTimeout(this.timeout);
				this.ready = true;
				this.failures = 0;
				this.send({ type: "vad", silence: 0.4 });
				this.options.error("");
				this.options.connected(true);

				break;
			case "interim":
			case "final":
				if (!this.listening() || typeof e.text !== "string") return;
				if (e.type === "interim") this.options.partial(e.text);
				else {
					this.options.partial("");
					if (e.text.trim()) this.options.final(e.text.trim());
				}
				break;
			case "error":
				if (e.code !== "mic_rate")
					this.options.error(typeof e.message === "string" ? e.message : "Speech service error.");
				break;
		}
	}
	close() {
		if (this.closed) return;
		this.mic(null);
		this.closed = true;
		this.disconnect();
	}
}
