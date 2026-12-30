import { useEffect } from "react";
/** A single playback graph shared by the room. Local audio only goes to a meter. */
export function Sound({
	context,
	id,
	track,
	volume,
	mark,
}: {
	context: AudioContext | null;
	id: string;
	track: MediaStreamTrack;
	volume: number;
	mark: (id: string, on: boolean) => void;
}) {
	useEffect(() => {
		if (!context || context.state === "closed") return;
		const stream = new MediaStream([track]);
		// Keep incoming WebRTC audio attached to a muted sink for Chromium. Only the gain graph is audible.
		const sink = new Audio();
		sink.muted = true;
		sink.srcObject = stream;
		void sink.play().catch(() => {});
		const input = context.createMediaStreamSource(stream);
		const meter = context.createAnalyser();
		meter.fftSize = 512;
		input.connect(meter);
		const level = context.createGain();
		level.gain.value = volume;
		input.connect(level);
		level.connect(context.destination);
		const samples = new Float32Array(meter.fftSize);
		let last = 0,
			active = false;
		const timer = setInterval(() => {
			meter.getFloatTimeDomainData(samples);
			if (samples.some((n) => Math.abs(n) > 0.046)) last = Date.now();
			const on = Date.now() - last < 320;
			if (active !== on) {
				active = on;
				mark(id, on);
			}
		}, 100);
		return () => {
			clearInterval(timer);
			sink.pause();
			sink.srcObject = null;
			input.disconnect();
			level.disconnect();
			meter.disconnect();
			if (active) mark(id, false);
		};
	}, [context, id, track, volume, mark]);
	return null;
}
