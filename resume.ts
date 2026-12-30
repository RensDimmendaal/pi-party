import { useEffect, useMemo, useState } from "react";

type Source = "mic" | "cam" | "cursor";
// Track intent separately from media tracks, which disappear during a hot reload.
function create(person: string, room: string) {
	const key = `pi-party:${person}:resume`;
	const active = { mic: false, cam: false, cursor: false };
	let enabled = false;
	try {
		const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
		const age = Date.now() - saved?.at;
		if (room && saved?.room === room && age >= 0 && age < 120000) {
			enabled = true;
			for (const k of ["mic", "cam", "cursor"] as const) active[k] = saved[k] === true;
		}
	} catch {
		/* Private storage unavailable. */
	}
	function save() {
		try {
			if (enabled) sessionStorage.setItem(key, JSON.stringify({ ...active, room, at: Date.now() }));
			else sessionStorage.removeItem(key);
		} catch {
			/* Keep in-memory intent only. */
		}
	}
	return {
		get enabled() {
			return enabled;
		},
		wants: (k: Source) => enabled && active[k],
		mark(k: Source, on: boolean) {
			active[k] = on;
			save();
		},
		enable(on: boolean) {
			enabled = on;
			save();
		},
		heartbeat() {
			if (enabled) save();
		},
	};
}
export type Resume = ReturnType<typeof create>;
export function useResume(person: string, room: string) {
	const resume = useMemo(() => create(person, room), [person, room]);
	const [, refresh] = useState(0);
	useEffect(() => {
		if (!room) return;
		const timer = setInterval(resume.heartbeat, 20000);
		return () => clearInterval(timer);
	}, [room, resume]);
	return [
		resume,
		(enabled: boolean) => {
			resume.enable(enabled);
			refresh((n) => n + 1);
		},
	] as const;
}
