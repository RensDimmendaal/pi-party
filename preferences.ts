import { useState } from "react";

// Only the active tab should rejoin. Browser preferences survive closing it.
function read(key: string, tab: boolean) {
	try {
		return (tab ? sessionStorage : localStorage).getItem(key);
	} catch {
		return null;
	}
}
function write(key: string, value: string, tab: boolean) {
	try {
		const storage = tab ? sessionStorage : localStorage;
		if (value) storage.setItem(key, value);
		else storage.removeItem(key);
	} catch {
		/* Storage may be unavailable; keep the live setting. */
	}
}
export function useRoom(person: string) {
	const key = `pi-party:${person}:room`;
	const [room, setRoom] = useState(() => {
		const name = read(key, true);
		return name?.trim() && name.length <= 128 ? name : "";
	});
	return [
		room,
		(name: string) => {
			write(key, name, true);
			setRoom(name);
		},
	] as const;
}
export function usePreference(person: string, name: string, fallback = false) {
	const key = `pi-party:${person}:${name}`;
	const [value, set] = useState(() => {
		const saved = read(key, false);
		return saved === "1" || (saved !== "0" && fallback);
	});
	return [
		value,
		(next: boolean) => {
			write(key, next ? "1" : "0", false);
			set(next);
		},
	] as const;
}
export function useVolumes(person: string) {
	const key = `pi-party:${person}:volumes`;
	const [levels, set] = useState<Record<string, number>>(() => {
		try {
			const saved = JSON.parse(read(key, false) ?? "{}");
			return Object.fromEntries(
				Object.entries(saved).filter((entry): entry is [string, number] => {
					const v = entry[1];
					return typeof v === "number" && v >= 0 && v <= 1;
				}),
			);
		} catch {
			return {};
		}
	});
	return [
		levels,
		(peer: string, value: number) => {
			const next = { ...levels, [peer]: value };
			write(key, JSON.stringify(next), false);
			set(next);
		},
	] as const;
}
export function usePenColor(person: string, colors: string[]) {
	const key = `pi-party:${person}:pen`;
	const [value, set] = useState(() => {
		const saved = read(key, false);
		return saved && colors.includes(saved) ? saved : colors[0];
	});
	return [
		value,
		(next: string) => {
			write(key, next, false);
			set(next);
		},
	] as const;
}
