import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Mesh } from "./mesh.ts";
import type { Resume } from "./resume.ts";
import { type Kind, Sfu } from "./sfu.ts";
import { useParty } from "./useParty.ts";

type Feeds = Partial<Record<Kind, MediaStreamTrack | null>>;
const devices: Kind[] = ["mic", "cam", "screen"];
async function acquire(k: Kind) {
	if (!navigator.mediaDevices) throw new Error("Open Pi over HTTPS or localhost to use capture devices.");
	if (k === "screen") {
		if (!navigator.mediaDevices.getDisplayMedia)
			throw new Error("Screen sharing is not supported here. Try a desktop browser.");
		return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 12, max: 24 } }, audio: false });
	}
	return navigator.mediaDevices.getUserMedia(
		k === "mic"
			? { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }
			: { video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 } } },
	);
}
const publicIce = [{ urls: "stun:stun.cloudflare.com:3478" }];
export function useCall(room: string, internet = false, resume?: Resume) {
	const engine = useRef<Mesh | Sfu | null>(null);
	const party = useParty(room, (from, data) => {
		const e = engine.current;
		if (e instanceof Mesh) e.receive(from, data);
	});
	const { ready, id, send, livekit, members, iceServers: configured, drain } = party;
	const iceServers = configured ?? (internet ? publicIce : undefined);
	const [feeds, setFeeds] = useState<Record<string, Feeds>>({});
	const [states, setStates] = useState<Record<string, string>>({});
	const [error, setError] = useState("");
	const [pending, setPending] = useState<Partial<Record<Kind, boolean>>>({});

	const local = useRef<Feeds>({});
	const peers = members.filter((m) => room && m.room === room);
	const ids = JSON.stringify(
		peers
			.filter((m) => m.id !== id)
			.map((m) => m.id)
			.sort(),
	);

	const restart = useEffectEvent(() => {
		for (const k of ["mic", "cam"] as const) if (resume?.wants(k)) void toggle(k, true);
	});
	useEffect(() => {
		if (!ready || !room) return;
		let active = true;
		function update(who: string, k: Kind, t: MediaStreamTrack | null) {
			if (active) setFeeds((f) => ({ ...f, [who]: { ...f[who], [k]: t } }));
		}
		function status(who: string, state: string) {
			if (active) setStates((s) => ({ ...s, [who]: state }));
		}
		try {
			engine.current = livekit
				? new Sfu(livekit, update, (s) => status(id, s), setError)
				: new Mesh(id, send, update, status, iceServers);
		} catch {
			setError("Could not initialize WebRTC in this browser.");
		}
		restart();
		function stop() {
			active = false;
			for (const k of devices) local.current[k]?.stop();
			local.current = {};
			engine.current?.close();
			engine.current = null;
		}
		window.addEventListener("pagehide", stop);
		return () => {
			window.removeEventListener("pagehide", stop);
			stop();
			setFeeds({});
			setStates({});
			setPending({});

			setError("");
		};
	}, [room, id, ready, livekit, iceServers, send]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: resync whenever the media engine is replaced
	useEffect(() => {
		const e = engine.current;
		if (e instanceof Mesh) {
			e.sync(JSON.parse(ids));
			drain();
		}
	}, [ids, drain, room, id, ready, livekit, iceServers, send]);
	function publish(k: Kind, t: MediaStreamTrack | null) {
		if (k !== "screen") resume?.mark(k, !!t);
		local.current[k]?.stop();
		local.current[k] = t;
		setFeeds((f) => ({ ...f, [id]: { ...f[id], [k]: t } }));
		engine.current?.publish(k, t);
	}
	async function toggle(k: Kind, restoring = false) {
		const current = engine.current;
		if (!current || (!restoring && pending[k])) return;
		setError("");
		if (local.current[k]) {
			publish(k, null);
			return;
		}
		setPending((p) => ({ ...p, [k]: true }));
		try {
			const stream = await acquire(k);
			if (current !== engine.current || (restoring && !resume?.enabled)) {
				for (const t of stream.getTracks()) t.stop();
				return;
			}
			const t = stream.getTracks()[0];
			if (!t) throw new Error("No track available.");
			t.onended = () => {
				if (local.current[k] === t) publish(k, null);
			};
			publish(k, t);
		} catch (e) {
			if (current === engine.current) {
				if (k !== "screen") resume?.mark(k, false);
				setError(e instanceof Error ? e.message : "Capture failed.");
			}
		} finally {
			if (current === engine.current) setPending((p) => ({ ...p, [k]: false }));
		}
	}
	return { party, peers, states, feeds, error, setError, pending, toggle };
}
