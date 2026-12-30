import assert from "node:assert/strict";
import { it } from "node:test";
import { SpeechLink } from "../speechlink.ts";

it("uses only the opted-in track and sets a short pause without synthesizing replies", async (t) => {
	const commands: { type: string; id: string; text: string; voice: string }[] = [];
	const pcm: Uint8Array[] = [];
	let receive: (data: unknown) => void = () => assert.fail("No socket");
	let closed = false;
	class Socket {
		static OPEN = 1;
		readyState = 1;
		bufferedAmount = 0;
		onmessage?: (event: { data: unknown }) => void;
		constructor(url: string) {
			assert.equal(url, "wss://example.test/x/badlogic.voice/room/test/123?once");
			receive = (data) => this.onmessage?.({ data: data instanceof ArrayBuffer ? data : JSON.stringify(data) });
		}
		send(data: string | Uint8Array) {
			if (typeof data === "string") commands.push(JSON.parse(data));
			else pcm.push(data);
		}
		close() {
			closed = true;
		}
	}
	const track = Object.assign(new EventTarget(), { readyState: "live", kind: "audio", enabled: true, muted: false });
	class Stream {
		constructor(tracks: unknown[]) {
			assert.deepEqual(tracks, [track]);
		}
	}
	for (const [key, value] of Object.entries({
		WebSocket: Socket,
		location: { origin: "https://example.test" },
		MediaStream: Stream,
	})) {
		const original = Object.getOwnPropertyDescriptor(globalThis, key);
		Object.defineProperty(globalThis, key, { value, configurable: true });
		t.after(() => {
			if (original) Object.defineProperty(globalThis, key, original);
			else Reflect.deleteProperty(globalThis, key);
		});
	}
	const node = { connect() {}, disconnect() {} };
	const tap = { ...node, onaudioprocess: null as ((event: unknown) => void) | null };
	const frame = () =>
		tap.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(1024).fill(0.5) } });
	const audio = {
		currentTime: 1,
		sampleRate: 44100,
		createMediaStreamSource: () => node,
		createScriptProcessor: () => tap,
	};
	const heard: string[] = [];
	const link = new SpeechLink({
		audio: audio as unknown as AudioContext,
		url: async () => "/x/badlogic.voice/room/test/123?once",
		final: (text) => heard.push(text),
		partial: () => {},
		error: (msg) => assert.equal(msg, ""),

		connected: () => {},
	});
	t.after(() => link.close());
	await Promise.resolve();
	link.mic(track as unknown as MediaStreamTrack);
	frame();
	assert.equal(pcm.length, 0);
	receive({ type: "welcome", micSampleRate: 16000 });
	assert.deepEqual(commands.at(-1), { type: "vad", silence: 0.4 });
	for (let i = 0; i < 100; i++) frame();
	assert.equal(
		pcm.reduce((n, p) => n + p.byteLength, 0),
		2 * Math.floor((102400 * 16000) / 44100),
	);
	assert.deepEqual([...pcm[0]!.slice(0, 2)], [0, 64]);
	receive({ type: "final", text: " hello " });
	assert.ok(!commands.some((c) => c.type === "speak"));
	link.mic(null);
	audio.currentTime += 1;
	receive({ type: "final", text: "stale" });
	link.close();
	assert.equal(closed, true);
	assert.deepEqual(heard, ["hello"]);
	assert.equal(tap.onaudioprocess, null);
});
