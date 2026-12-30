import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useEffect, useRef } from "react";
import s from "./ink.module.css";
import { usePenColor } from "./preferences.ts";
import { address, color } from "./Together.tsx";
import type { useParty } from "./useParty.ts";

type Party = ReturnType<typeof useParty>;
type Box = { left: number; top: number; width: number; height: number };
type Stroke = { target: string; points: number[]; ink: string; last: number };
const palette = {
	Red: "#ff4057",
	Orange: "#ff8c20",
	Yellow: "#ffda22",
	Green: "#12c77b",
	Blue: "#2785ff",
	Purple: "#a263ff",
	Pink: "#ff54bc",
};
const colors: string[] = Object.values(palette);
const lifetime = 5400;
function box(target: string): Box | undefined {
	if (target.startsWith("screen:")) {
		const video = document.querySelector<HTMLVideoElement>(
			`[data-party-tile="${CSS.escape(target.slice(7))}"] video`,
		);
		if (!video?.videoWidth || !video.videoHeight) return;
		const r = video.getBoundingClientRect(),
			scale = Math.min(r.width / video.videoWidth, r.height / video.videoHeight);
		const width = video.videoWidth * scale,
			height = video.videoHeight * scale;
		return { left: r.left + (r.width - width) / 2, top: r.top + (r.height - height) / 2, width, height };
	}
	if (target.startsWith("row:"))
		return document
			.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(target.slice(4))}"]`)
			?.getBoundingClientRect();
	return { left: 0, top: 0, width: innerWidth, height: innerHeight };
}
function targetAt(x: number, y: number, path: string) {
	for (const el of document.elementsFromPoint(x, y)) {
		const tile = el.closest<HTMLElement>("[data-party-tile]")?.dataset.partyTile;
		if (tile) return tile === "camera" ? "" : `screen:${tile}`;
		if (!path) continue;
		const row = el.closest<HTMLElement>("[data-row-key]");
		if (row?.dataset.rowKey) return `row:${row.dataset.rowKey}`;
	}
	return path ? "page" : "";
}
function paint(ctx: CanvasRenderingContext2D, line: Stroke, age: number) {
	const r = box(line.target);
	if (!r?.width || !r.height) return;
	const p = line.points;
	const x = (i: number) => r.left + p[i] * r.width,
		y = (i: number) => r.top + p[i + 1] * r.height;
	ctx.save();
	ctx.beginPath();
	ctx.rect(r.left, r.top, r.width, r.height);
	ctx.clip();
	ctx.globalAlpha = 0.72 * Math.min(1, (lifetime - age) / 3300) ** 1.5;
	ctx.lineJoin = "round";
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(x(0), y(0));
	for (let i = 2; i < p.length - 2; i += 2)
		ctx.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 2)) / 2, (y(i) + y(i + 2)) / 2);
	ctx.lineTo(x(p.length - 2) + 0.01, y(p.length - 2));
	ctx.strokeStyle = line.ink;
	ctx.lineWidth = 5;
	ctx.stroke();
	ctx.restore();
}
export function Ink({
	party,
	person,
	room,
	active,
	stop,
}: {
	party: Party;
	person: string;
	room: string;
	active: boolean;
	stop: (value: boolean) => void;
}) {
	const [pen, choose] = usePenColor(person, colors);
	const canvas = useRef<HTMLCanvasElement>(null);
	const path = address(useRoute());
	const { listen, broadcast, id, members } = party;
	const ids = members
		.filter((m) => m.room === room)
		.map((m) => m.id)
		.sort()
		.join(",");
	const lines = useRef(new Map<string, Stroke>());
	const wake = useRef(() => {});
	// biome-ignore lint/correctness/useExhaustiveDependencies: discard strokes whenever the Pi destination changes
	useEffect(() => {
		const el = canvas.current;
		const ctx = el?.getContext("2d");
		if (!el || !ctx) return;
		let frame = 0;
		const strokes = lines.current;
		const render = () => {
			frame = 0;
			const now = performance.now();
			const ratio = Math.min(devicePixelRatio || 1, 2);
			if (el.width !== Math.round(innerWidth * ratio) || el.height !== Math.round(innerHeight * ratio)) {
				el.width = Math.round(innerWidth * ratio);
				el.height = Math.round(innerHeight * ratio);
			}
			ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
			ctx.clearRect(0, 0, innerWidth, innerHeight);
			for (const [key, line] of strokes) {
				const age = now - line.last;
				if (age >= lifetime) strokes.delete(key);
				else paint(ctx, line, age);
			}
			if (strokes.size) frame = requestAnimationFrame(render);
			else {
				el.width = 1;
				el.height = 1;
			}
		};
		wake.current = () => {
			if (!frame) frame = requestAnimationFrame(render);
		};
		return () => {
			cancelAnimationFrame(frame);
			strokes.clear();
			el.width = 1;
			wake.current = () => {};
		};
	}, [path]);
	useEffect(
		() =>
			listen(({ from, data }) => {
				if (!ids.split(",").includes(from) || !data.startsWith('{"type":"ink"')) return;
				try {
					const { target, seq, points, at, ink } = JSON.parse(data);
					if (
						typeof target !== "string" ||
						target.length > 280 ||
						!Number.isSafeInteger(seq) ||
						!Array.isArray(points) ||
						points.length < 2 ||
						points.length > 120 ||
						points.length % 2 ||
						!points.every((n) => typeof n === "number" && n >= 0 && n <= 1)
					)
						return;
					if (target.startsWith("screen:")) {
						if (!ids.split(",").includes(target.slice(7))) return;
					} else if (!path || at !== path || !(target === "page" || target.startsWith("row:"))) return;
					const key = `${from}:${seq}`;
					const line: Stroke = lines.current.get(key) ?? {
						target,
						ink: colors.includes(ink) ? ink : color(from),
						points: [],
						last: 0,
					};
					if (
						line.target !== target ||
						line.points.length >= 4096 ||
						(lines.current.size >= 128 && !lines.current.has(key))
					)
						return;
					line.points.push(...points);
					line.last = performance.now();
					lines.current.set(key, line);
					wake.current();
				} catch {
					return;
				}
			}),
		[ids, listen, path],
	);
	useEffect(() => {
		const el = canvas.current;
		if (!el || !active) return;
		let drawing: { pointer: number; line: Stroke; seq: number; sent: number } | undefined;
		function flush() {
			if (!drawing) return;
			const { line, seq } = drawing;
			while (drawing.sent < line.points.length) {
				const points = line.points.slice(drawing.sent, drawing.sent + 120);
				drawing.sent += points.length;
				broadcast(
					JSON.stringify({
						type: "ink",
						ink: line.ink,
						target: line.target,
						seq,
						points,
						at: line.target.startsWith("screen:") ? "" : path,
					}),
				);
			}
		}
		function move(e: PointerEvent) {
			if (!drawing || e.pointerId !== drawing.pointer) return;
			const { line } = drawing;
			const r = box(line.target);
			if (!r?.width || !r.height || line.points.length >= 4096) return;
			const x = (e.clientX - r.left) / r.width,
				y = (e.clientY - r.top) / r.height;
			if (x < 0 || y < 0 || x > 1 || y > 1) return;
			const p = line.points;
			if (p.length && Math.hypot((x - p[p.length - 2]) * r.width, (y - p[p.length - 1]) * r.height) < 1.5) return;
			p.push(Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000);
			line.last = performance.now();
			lines.current.set(`${id}:${drawing.seq}`, line);
			wake.current();
		}
		function down(e: PointerEvent) {
			if (e.button !== 0 || drawing || !el) return;
			const target = targetAt(e.clientX, e.clientY, path);
			if (!target) return;
			if (el.hasPointerCapture(e.pointerId) === false && e.isTrusted) el.setPointerCapture(e.pointerId);
			drawing = {
				line: { ink: pen, target, points: [], last: 0 },
				seq: crypto.getRandomValues(new Uint32Array(1))[0],
				pointer: e.pointerId,
				sent: 0,
			};
			move(e);
			flush();
		}
		function end(e: PointerEvent) {
			if (drawing?.pointer !== e.pointerId) return;
			if (e.type === "pointerup") move(e);
			flush();
			drawing = undefined;
		}
		function key(e: KeyboardEvent) {
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				stop(false);
			}
		}
		const timer = setInterval(flush, 45);
		el.addEventListener("pointerdown", down);
		el.addEventListener("pointermove", move);
		el.addEventListener("pointerup", end);
		el.addEventListener("lostpointercapture", end);
		el.addEventListener("pointercancel", end);
		window.addEventListener("keydown", key, true);
		return () => {
			clearInterval(timer);
			el.removeEventListener("pointerdown", down);
			el.removeEventListener("pointermove", move);
			el.removeEventListener("pointerup", end);
			el.removeEventListener("lostpointercapture", end);
			el.removeEventListener("pointercancel", end);
			window.removeEventListener("keydown", key, true);
		};
	}, [active, path, broadcast, id, stop, pen]);
	return (
		<>
			<canvas className={s.ink} data-party-pen={active ? "on" : "off"} aria-label="Room annotations" ref={canvas} />
			{active && (
				<div className={s.palette}>
					{!path && <span>Screen shares only</span>}
					{Object.entries(palette).map(([name, value]) => (
						<button
							key={name}
							type="button"
							className={s.swatch}
							aria-label={`${name} pen`}
							title={name}
							aria-pressed={pen === value}
							onClick={() => choose(value)}
						>
							<i style={{ background: value }} />
						</button>
					))}
					<button type="button" className={s.done} onClick={() => stop(false)}>
						Done
					</button>
				</div>
			)}
		</>
	);
}
