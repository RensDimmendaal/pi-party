import { createPortal, navigate, type Target, useLocate } from "@earendil-works/pi-roam/v1/web";
import { type Route, useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { ArrowUpRight, Eye, MousePointer2, Users, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DraftPreview } from "./DraftPreview.tsx";
import { usePreference } from "./preferences.ts";
import type { Resume } from "./resume.ts";
import s from "./together.module.css";
import type { useParty } from "./useParty.ts";

type Party = ReturnType<typeof useParty>;
type Place = { path: string; title: string };
type Point = { x: number; y: number; row: string; ping: boolean };
type Spot = { row: string; offset: number; ratio: number };
const colors = ["#81efcd", "#c9afff", "#ffb28e", "#87ceff", "#ff9ab9", "#ffdf78"];
export function color(id: string) {
	return colors[Number.parseInt(id.slice(0, 6), 16) % colors.length] ?? colors[0];
}
// Never transmit arbitrary URLs, modal state, settings, file names or app-specific inner addresses.
export function allowed(path: unknown): path is string {
	return (
		typeof path === "string" &&
		path.length < 1800 &&
		/^(?:\/|\/w\/[\w-]+(?:\/[\w-]+)*(?:\/-\/~thing\/[\w-]+)?)(?:\?(?:app|view)=[\w.-]+)?$/.test(path) &&
		!path.includes("/settings")
	);
}
export function address(r: Route) {
	if (r.kind === "home") return r.piece.length ? "" : `/${r.app ? `?app=${r.app.app}` : ""}`;
	if (r.kind !== "target" || r.face.kind === "settings" || r.target.kind === "person" || r.target.kind === "group")
		return "";
	const [first, part] = r.piece;
	if (first && first !== "~thing" && first !== "~c") return "";
	const base = `/w/${r.path.join("/")}${r.target.kind === "thing" ? `/t/${r.target.thing}` : ""}`;
	const url =
		base +
		(first === "~thing" && part ? `/-/~thing/${part}` : "") +
		(r.face.kind === "app" ? `?app=${r.face.app}` : r.face.kind === "view" ? `?view=${r.face.view}` : "");
	return allowed(url) ? url : "";
}
function Title({ target, change }: { target: Target; change: (value: string) => void }) {
	const loc = useLocate(target);
	const name = loc.kind === "ready" ? loc.row.name : "";
	useEffect(() => {
		change(name);
		return () => change("");
	}, [change, name]);
	return null;
}
function scroller() {
	return Array.from(document.querySelectorAll<HTMLElement>("[data-transcript-scroller]")).find(
		(el) =>
			el.clientHeight > 0 &&
			el.getBoundingClientRect().bottom > 0 &&
			el.getBoundingClientRect().top < innerHeight &&
			!el.closest('[hidden],[inert],[aria-hidden="true"]'),
	);
}
function findRow(key: string) {
	return key ? scroller()?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(key)}"]`) : null;
}
function unit(x: unknown): x is number {
	return typeof x === "number" && x >= 0 && x <= 1;
}
function relative(value: number) {
	return Math.min(1, Math.max(0, value));
}
function validRow(row: unknown): row is string {
	return typeof row === "string" && row.length < 256;
}
function spot(): Spot | undefined {
	const el = scroller();
	if (!el) return;
	const top = el.getBoundingClientRect().top;
	const row = Array.from(el.querySelectorAll<HTMLElement>("[data-row-key]")).find(
		(n) => n.getBoundingClientRect().bottom > top + 2,
	);
	const rect = row?.getBoundingClientRect();
	return {
		row: row?.dataset.rowKey ?? "",
		offset: rect ? relative((top - rect.top) / Math.max(1, rect.height)) : 0,
		ratio: relative(el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)),
	};
}
function align(pos: Spot) {
	const el = scroller();
	if (!el) return;
	const box = findRow(pos.row)?.getBoundingClientRect();
	const next =
		pos.ratio === 1
			? el.scrollHeight - el.clientHeight
			: pos.ratio === 0
				? 0
				: box
					? el.scrollTop + box.top - el.getBoundingClientRect().top + pos.offset * box.height
					: pos.ratio * (el.scrollHeight - el.clientHeight);
	if (Math.abs(next - el.scrollTop) > 2) el.scrollTop = next;
}
function Pointer({ who, name, point }: { who: string; name: string; point: Point }) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		function draw() {
			if (!el) return;
			const rect = findRow(point.row)?.getBoundingClientRect();
			el.hidden = !!point.row && !rect;
			const x = rect ? rect.left + point.x * rect.width : point.x * innerWidth;
			const y = rect ? rect.top + point.y * rect.height : point.y * innerHeight;
			el.style.transform = `translate3d(${x}px,${y}px,0)`;
		}
		draw();
		window.addEventListener("scroll", draw, true);
		window.addEventListener("resize", draw);
		return () => {
			window.removeEventListener("scroll", draw, true);
			window.removeEventListener("resize", draw);
		};
	}, [point]);
	return (
		<div ref={ref} className={s.pointer} style={{ color: color(who) }}>
			{point.ping && <i />}
			<MousePointer2 size={21} fill="currentColor" />
			<b style={{ background: color(who) }}>{name}</b>
		</div>
	);
}
export function Together({
	party,
	room,
	close,
	resume,
}: {
	resume?: Resume;
	party: Party;
	room: string;
	close: () => void;
}) {
	const { id, members, broadcast, listen } = party;
	const others = members.filter((m) => m.room === room && m.id !== id);
	const ids = others
		.map((m) => m.id)
		.sort()
		.join(",");
	const route = useRoute();
	const path = address(route);
	const [label, setLabel] = useState("");
	const title = (route.kind === "home" ? (route.app?.app ?? "Home") : label || "Workspace").slice(0, 100);
	const [drafts, setDrafts] = usePreference(
		party.members.find((m) => m.id === party.id)?.person ?? party.id,
		"drafts",
		true,
	);
	const [share, changeShare] = useState(() => resume?.wants("cursor") ?? false);
	function setShare(on: boolean) {
		resume?.mark("cursor", on);
		changeShare(on);
	}
	const [follow, setFollow] = useState("");
	const [places, setPlaces] = useState<Record<string, Place>>({});
	const [points, setPoints] = useState<Record<string, Point>>({});
	const [invite, setInvite] = useState<{ from: string; place: Place } | null>(null);
	const [sent, setSent] = useState(false);
	const [show, setShow] = usePreference(
		party.members.find((m) => m.id === party.id)?.person ?? party.id,
		"cursors",
		true,
	);
	const leader = others.find((m) => m.id === follow);
	const inviter = others.find((m) => m.id === invite?.from);
	const emit = useCallback((event: object) => broadcast(JSON.stringify(event)), [broadcast]);
	const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
	const clear = useCallback((from: string) => {
		clearTimeout(timers.current.get(from));
		timers.current.delete(from);
		setPoints((old) => {
			if (!old[from]) return old;
			const copy = { ...old };
			delete copy[from];
			return copy;
		});
	}, []);
	useEffect(() => {
		const t = timers.current;
		return () => {
			for (const v of t.values()) clearTimeout(v);
		};
	}, []);
	useEffect(() => {
		if (!ids) return;
		const announce = () =>
			emit({ type: "place", sharing: share, path: share ? path : "", title: share && path ? title : "" });
		announce();
		const timer = setInterval(announce, 5000);
		return () => clearInterval(timer);
	}, [share, path, title, ids, emit]);
	useEffect(() => {
		if (!leader) setFollow("");
		if (!inviter) setInvite(null);
	}, [leader, inviter]);
	useEffect(() => {
		if (!invite) return;
		const timer = setTimeout(() => setInvite(null), 18000);
		return () => clearTimeout(timer);
	}, [invite]);
	useEffect(() => {
		if (!sent) return;
		const timer = setTimeout(() => setSent(false), 2000);
		return () => clearTimeout(timer);
	}, [sent]);
	useEffect(
		() =>
			listen(({ from, data }) => {
				if (!ids.split(",").includes(from)) return;
				let msg: Record<string, unknown>;
				try {
					msg = JSON.parse(data);
				} catch {
					return;
				}
				if (!msg || typeof msg !== "object") return;
				if (msg.type === "sync" && msg.to === id && share && path) {
					const current = spot();
					if (current) emit({ type: "scroll", path, ...current });
					return;
				}
				if (msg.type === "place" || msg.type === "invite") {
					const place = {
						path: allowed(msg.path) ? msg.path : "",
						title: typeof msg.title === "string" ? msg.title.slice(0, 100) : "",
					};
					if (msg.type === "invite") {
						if (place.path) setInvite({ from, place });
						return;
					}
					setPlaces((old) => {
						if (old[from]?.path === place.path && old[from]?.title === place.title) return old;
						return { ...old, [from]: place };
					});
					if (!place.path || place.path !== path) clear(from);
					if (msg.sharing === false && from === follow) setFollow("");
					return;
				}
				if (!path || path !== msg.path || !validRow(msg.row)) return;
				if (msg.type === "scroll" && from === follow && unit(msg.offset) && unit(msg.ratio)) {
					const pos = { offset: msg.offset, ratio: msg.ratio, row: msg.row };
					pending.current = { path, from, pos };
					align(pos);
					return;
				}
				if (msg.type === "point" && show && unit(msg.x) && unit(msg.y)) {
					const point = { x: msg.x, y: msg.y, row: msg.row, ping: msg.ping === true };
					setPoints((old) => ({ ...old, [from]: point }));
					clearTimeout(timers.current.get(from));
					timers.current.set(
						from,
						setTimeout(() => clear(from), 3500),
					);
				}
			}),
		[listen, ids, path, follow, show, clear, share, emit, id],
	);
	const pending = useRef<{ path: string; from: string; pos: Spot } | null>(null);
	const destination = places[follow]?.path;
	useEffect(() => {
		if (!follow || !destination || path !== destination) {
			pending.current = null;
			return;
		}
		emit({ type: "sync", to: follow });
		const retry = () => {
			const current = pending.current;
			if (current?.path === path && current.from === follow) align(current.pos);
		};
		const timer = setInterval(retry, 450);
		return () => clearInterval(timer);
	}, [path, follow, destination, emit]);
	const [missed, setMissed] = useState(false);
	useEffect(() => {
		setMissed(false);
		if (!follow || !destination || path === destination) return;
		const move = () => {
			try {
				navigate(destination);
			} catch {
				setMissed(true);
			}
		};
		const soon = setTimeout(move, 60);
		const retry = setTimeout(move, 800);
		const fail = setTimeout(() => setMissed(true), 2000);
		return () => {
			clearTimeout(soon);
			clearTimeout(retry);
			clearTimeout(fail);
		};
	}, [follow, destination, path]);
	useEffect(() => {
		if (!follow) return;
		function stop() {
			setFollow("");
		}
		function key(e: KeyboardEvent) {
			if (e.key === "Escape" && !document.querySelector("[data-party-pen=on]")) stop();
		}
		window.addEventListener("keydown", key, true);
		return () => {
			window.removeEventListener("keydown", key, true);
		};
	}, [follow]);
	useEffect(() => {
		if (!share || !path || !ids) return;
		let last = 0;
		function point(e: PointerEvent) {
			if (
				!(e.target instanceof Element) ||
				e.target.closest(
					"[data-party-ui]:not([data-party-app]),input,textarea,select,[contenteditable=true],[role=dialog]",
				)
			)
				return;
			const ping = e.type === "pointerdown";
			if (!ping && performance.now() - last < 65) return;
			last = performance.now();
			const row = e.target.closest<HTMLElement>("[data-row-key]");
			const r = row?.getBoundingClientRect();
			emit({
				type: "point",
				path,
				row: row?.dataset.rowKey ?? "",
				x: relative(r ? (e.clientX - r.left) / r.width : e.clientX / innerWidth),
				y: relative(r ? (e.clientY - r.top) / r.height : e.clientY / innerHeight),
				ping,
			});
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		function sync() {
			if (document.hidden) return;
			const current = spot();
			if (current) emit({ type: "scroll", path, ...current });
		}
		function scroll(e: Event) {
			if (e.target instanceof Element && e.target.matches("[data-transcript-scroller]") && !timer)
				timer = setTimeout(() => {
					timer = undefined;
					sync();
				}, 125);
		}
		const interval = setInterval(sync, 2200);
		window.addEventListener("scroll", scroll, true);
		window.addEventListener("pointermove", point, true);
		window.addEventListener("pointerdown", point, true);
		return () => {
			clearInterval(interval);
			clearTimeout(timer);
			window.removeEventListener("scroll", scroll, true);
			window.removeEventListener("pointermove", point, true);
			window.removeEventListener("pointerdown", point, true);
		};
	}, [share, path, ids, emit]);
	return (
		<>
			{path && ids && <DraftPreview key={path} party={party} room={room} sharing={share && drafts} />}
			{share && path && route.kind === "target" && <Title target={route.target} change={setLabel} />}
			<section className={s.card} aria-label="Multiplayer">
				<strong>
					<Users size={15} /> Together
				</strong>
				<label>
					<input
						type="checkbox"
						checked={share}
						disabled={!!follow}
						onChange={(e) => setShare(e.target.checked)}
					/>
					Share my location & cursor
				</label>
				<label>
					<input type="checkbox" checked={drafts} onChange={(e) => setDrafts(e.target.checked)} /> Include live
					thread drafts while sharing
				</label>
				<small>
					{drafts
						? "Editing shares the draft, including pasted text, with room members in that thread."
						: "Drafts stay private."}
				</small>
				<small>
					{share
						? path
							? `Sharing · ${title}`
							: "Paused on this page"
						: "Only people in this room can see what you share."}
				</small>
				<label>
					<input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
					Show teammate cursors
				</label>
				{others.map((m) => {
					const place = places[m.id];
					return (
						<div className={s.peer} key={m.id}>
							<b style={{ color: color(m.id) }}>{m.name}</b>
							<small>{place?.path ? place.title : "Not sharing"}</small>
							{place?.path && (
								<div>
									<button
										type="button"
										onClick={() => {
											setFollow("");
											navigate(place.path);
											close();
										}}
									>
										<ArrowUpRight size={14} />
										Jump
									</button>
									<button
										type="button"
										onClick={() => {
											setShare(false);
											setFollow(m.id);
											close();
										}}
									>
										<Eye size={14} />
										Follow
									</button>
								</div>
							)}
						</div>
					);
				})}
				{share && (
					<button
						type="button"
						disabled={!path || !ids || sent}
						onClick={() => {
							emit({ type: "invite", path, title });
							setSent(true);
						}}
					>
						<Users size={14} />
						{sent ? "Invite sent" : "Gather here"}
					</button>
				)}
			</section>
			{createPortal(
				<div data-party-ui="">
					{show &&
						others.map((m) => {
							const p = points[m.id];
							return p && places[m.id]?.path === path ? (
								<Pointer key={m.id} who={m.id} name={m.name} point={p} />
							) : null;
						})}
					{(share || leader || (invite && inviter)) && (
						<div className={s.banner}>
							{invite && inviter ? (
								<>
									<span>
										{inviter.name} invites you to {invite.place.title}
									</span>
									<button
										type="button"
										onClick={() => {
											setFollow("");
											navigate(invite.place.path);
											setInvite(null);
											close();
										}}
									>
										Join
									</button>
									<button type="button" aria-label="Dismiss invitation" onClick={() => setInvite(null)}>
										<X size={15} />
									</button>
								</>
							) : leader ? (
								<>
									<Eye size={16} />
									Following {leader.name} ·{" "}
									{!destination
										? "Paused on this page"
										: missed
											? "Unable to open page"
											: path !== destination
												? "Opening…"
												: places[follow]?.title}
									<button type="button" onClick={() => setFollow("")}>
										Stop · Esc
									</button>
								</>
							) : (
								<>
									<MousePointer2 size={16} />
									{path
										? drafts
											? "Sharing location, cursor & drafts"
											: "Sharing location & cursor"
										: "Sharing paused"}
									<button type="button" onClick={() => setShare(false)}>
										Stop
									</button>
								</>
							)}
						</div>
					)}
				</div>,
				document.body,
			)}
		</>
	);
}
