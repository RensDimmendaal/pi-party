import { Room, RoomEvent, Track } from "livekit-client";
export type Kind = "mic" | "cam" | "screen";
const sources = { mic: Track.Source.Microphone, cam: Track.Source.Camera, screen: Track.Source.ScreenShare };
function kindOf(source: Track.Source) {
	return (Object.keys(sources) as Kind[]).find((k) => sources[k] === source);
}

/** Room membership comes from Pi; only media goes through the SFU. */
export class Sfu {
	private room = new Room({ disconnectOnPageLeave: true });
	private outgoing = new Map<Kind, MediaStreamTrack>();
	private incoming = new Map<string, string>();
	private closed = false;
	private queue: Promise<void>;
	private error: (message: string) => void;
	constructor(
		config: { url: string; token: string },
		remote: (id: string, k: Kind, t: MediaStreamTrack | null) => void,
		status: (state: string) => void,
		error: (message: string) => void,
	) {
		this.error = error;
		this.room
			.on(RoomEvent.TrackSubscribed, (t, p, user) => {
				const k = kindOf(p.source);
				if (!k || this.closed) return;
				this.incoming.set(user.identity + k, p.trackSid);
				remote(user.identity, k, t.mediaStreamTrack);
			})
			.on(RoomEvent.TrackUnsubscribed, (_, p, user) => {
				const k = kindOf(p.source);
				if (!k || this.closed || this.incoming.get(user.identity + k) !== p.trackSid) return;
				this.incoming.delete(user.identity + k);
				remote(user.identity, k, null);
			})
			.on(RoomEvent.ConnectionStateChanged, (state) => {
				if (!this.closed) status(state);
			});
		this.queue = this.room.connect(config.url, config.token).catch(() => {
			if (!this.closed) error("Media server unavailable. Leave and rejoin to retry.");
		});
	}
	publish(k: Kind, t: MediaStreamTrack | null) {
		this.queue = this.queue
			.then(async () => {
				if (this.closed) return;
				const old = this.outgoing.get(k);
				if (old) {
					this.outgoing.delete(k);
					await this.room.localParticipant.unpublishTrack(old, false);
				}
				if (!this.closed && t?.readyState === "live") {
					await this.room.localParticipant.publishTrack(t, { source: sources[k], simulcast: k === "cam" });
					this.outgoing.set(k, t);
				}
			})
			.catch(() => {
				if (!this.closed) this.error("Could not publish media. Toggle the device to retry.");
			});
	}
	close() {
		this.closed = true;
		void this.room.disconnect();
	}
}
