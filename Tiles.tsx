import { createPortal } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import styles from "./tiles.module.css";

type Tile = {
	id: string;
	name: string;
	local: boolean;
	screen: boolean;
	source: string;
	track: MediaStreamTrack | null;
	speaking: boolean;
	muted: boolean;
};
type Layout = { x: number; y: number; width: number; mini: boolean };
type Box = { left: number; top: number; width: number; height: number };
const storageKey = "pi-party:tiles:v1";
const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max));
function loadLayout(): Map<string, Layout> {
	try {
		const saved = new Map<string, Layout>(JSON.parse(localStorage.getItem(storageKey) ?? "[]"));
		for (const [key, v] of saved)
			if (!v || ![v.width, v.x, v.y].every(Number.isFinite) || typeof v.mini !== "boolean") saved.delete(key);
		return saved;
	} catch {
		return new Map();
	}
}
function viewport() {
	const v = window.visualViewport;
	const w = v?.width ?? window.innerWidth,
		h = v?.height ?? window.innerHeight;
	const pad = w < 600 ? 8 : 16;
	return {
		left: (v?.offsetLeft ?? 0) + pad,
		top: (v?.offsetTop ?? 0) + pad,
		width: Math.max(1, w - 2 * pad),
		height: Math.max(1, h - pad - 76),
	};
}
type Area = ReturnType<typeof viewport>;
function size(area: Area, width: number, mini: boolean) {
	const w = mini ? Math.min(area.width, 142) : Math.min(Math.max(144, width), area.width, (area.height * 16) / 9);
	return { width: w, height: Math.min(area.height, mini ? 42 : (w * 9) / 16) };
}
function place(area: Area, layout: Layout): Box {
	const s = size(area, layout.width, layout.mini);
	return {
		...s,
		left: clamp(layout.x, 1) * (area.width - s.width),
		top: clamp(layout.y, 1) * (area.height - s.height),
	};
}
// Store fractions of the available travel, so edge-docked tiles stay docked after rotation.
function position(area: Area, b: Box, mini: boolean, width: number): Layout {
	const fraction = (n: number, span: number) =>
		span <= 0 || span - n <= Math.min(16, span / 2) ? 1 : n <= 16 ? 0 : n / span;
	return { x: fraction(b.left, area.width - b.width), y: fraction(b.top, area.height - b.height), width, mini };
}
function arrange(tiles: Tile[], area: Area, saved: Map<string, Layout>) {
	const boxes = new Map<string, Box>();
	for (const tile of tiles) {
		const layout = saved.get(tile.id);
		if (layout) boxes.set(tile.id, place(area, layout));
	}
	for (const tile of tiles) {
		if (boxes.has(tile.id)) continue;
		const s = size(area, tile.screen ? 384 : area.width < 420 ? 164 : 212, false);
		const taken = [...boxes.values()];
		let left = area.width - s.width,
			top = 40;
		while (left >= 0) {
			const hit = taken.find(
				(b) =>
					left < b.left + b.width + 10 &&
					left + s.width + 10 > b.left &&
					top < b.top + b.height + 10 &&
					top + s.height + 10 > b.top,
			);
			if (!hit && top + s.height <= area.height) break;
			if (hit && top + s.height <= area.height) top = hit.top + hit.height + 10;
			else {
				left -= s.width + 10;
				top = 0;
			}
		}
		if (left < 0) {
			left = 0;
			top = clamp(boxes.size * 34, area.height - s.height);
		}
		boxes.set(tile.id, { ...s, left, top });
	}
	return boxes;
}

export function Tiles({ tiles, hidden }: { tiles: Tile[]; hidden: boolean }) {
	const [area, setArea] = useState(viewport);
	const [saved, setSaved] = useState(loadLayout);
	const [front, setFront] = useState<string>();
	useEffect(() => {
		const v = window.visualViewport;
		const update = () => setArea(viewport());
		window.addEventListener("resize", update);
		v?.addEventListener("resize", update);
		v?.addEventListener("scroll", update);
		return () => {
			window.removeEventListener("resize", update);
			v?.removeEventListener("resize", update);
			v?.removeEventListener("scroll", update);
		};
	}, []);
	if (hidden || !tiles.length) return null;
	function save(id: string, value: Layout) {
		const next = new Map(saved);
		next.delete(id);
		next.set(id, value);
		setSaved(next);
		try {
			localStorage.setItem(storageKey, JSON.stringify([...next].slice(-100)));
		} catch {
			/* Private browsing: keep the in-memory layout. */
		}
	}
	const boxes = arrange(tiles, area, saved);
	return createPortal(
		<div data-party-ui="" className={styles.layer} style={area}>
			{tiles.map((tile) => {
				const box = boxes.get(tile.id);
				return (
					box && (
						<Floating
							key={tile.id}
							tile={tile}
							area={area}
							box={box}
							layout={saved.get(tile.id) ?? position(area, box, false, box.width)}
							front={front === tile.id}
							raise={() => setFront(tile.id)}
							save={(l) => save(tile.id, l)}
						/>
					)
				);
			})}
		</div>,
		document.body,
	);
}

function Floating({
	tile,
	area,
	box,
	layout,
	front,
	raise,
	save,
}: {
	tile: Tile;
	area: Area;
	box: Box;
	layout: Layout;
	front: boolean;
	raise: () => void;
	save: (l: Layout) => void;
}) {
	const gesture = useRef<{
		id: number;
		x: number;
		y: number;
		start: Box;
		resize: boolean;
		west: boolean;
		north: boolean;
	} | null>(null);
	const [preview, setPreview] = useState<Box>();
	const { mini } = layout;
	const west = box.left > (area.width - box.width) / 2;
	const north = box.top > (area.height - box.height) / 2;
	function begin(e: PointerEvent<HTMLFieldSetElement>) {
		if (e.button !== 0 || gesture.current) return;
		const target = e.target as Element;
		if (target.closest("[data-toggle]")) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		gesture.current = {
			id: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			start: box,
			resize: !!target.closest("[data-resize]"),
			west,
			north,
		};
	}
	function move(e: PointerEvent<HTMLFieldSetElement>) {
		const g = gesture.current;
		if (!g || g.id !== e.pointerId) return;
		const dx = e.clientX - g.x,
			dy = e.clientY - g.y,
			b = g.start;
		if (!g.resize) {
			setPreview({
				...b,
				left: clamp(b.left + dx, area.width - b.width),
				top: clamp(b.top + dy, area.height - b.height),
			});
			return;
		}
		const delta = Math.abs(dx) >= Math.abs(dy) ? dx * (g.west ? -1 : 1) : ((dy * 16) / 9) * (g.north ? -1 : 1);
		const s = size(
			area,
			Math.min(
				b.width + delta,
				g.west ? b.left + b.width : area.width - b.left,
				((g.north ? b.top + b.height : area.height - b.top) * 16) / 9,
			),
			false,
		);
		setPreview({
			...s,
			left: g.west ? b.left + b.width - s.width : b.left,
			top: g.north ? b.top + b.height - s.height : b.top,
		});
	}
	function finish(e: PointerEvent<HTMLFieldSetElement>) {
		const g = gesture.current;
		if (!g || g.id !== e.pointerId) return;
		if (preview && e.type === "pointerup")
			save(position(area, preview, mini, g.resize ? preview.width : layout.width));
		gesture.current = null;
		setPreview(undefined);
	}
	function keys(e: KeyboardEvent<HTMLFieldSetElement>) {
		const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
		const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
		if (!dx && !dy) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.shiftKey && !mini) save({ ...layout, width: size(area, box.width + (dx - dy) * 24, false).width });
		else save(position(area, { ...box, left: box.left + dx * 24, top: box.top + dy * 24 }, mini, layout.width));
	}
	const name = tile.local ? "You" : tile.name || "Guest";
	const label = tile.screen ? `${name} · Screen` : name;
	const action = mini ? "Restore" : "Minimize";
	const initials = name
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((w) => Array.from(w)[0])
		.join("")
		.toUpperCase();
	return (
		<fieldset
			className={styles.tile}
			aria-label={label}
			style={{ ...(preview ?? box), zIndex: front ? 2 : 1 }}
			data-party-tile={tile.screen ? tile.source : "camera"}
			data-mini={mini}
			data-speaking={tile.speaking && !tile.muted}
			data-west={west}
			data-north={north}
			data-active={!!preview}
			onPointerDownCapture={raise}
			onFocusCapture={raise}
			onPointerDown={begin}
			onPointerMove={move}
			onPointerUp={finish}
			onPointerCancel={finish}
			onLostPointerCapture={finish}
			onKeyDown={keys}
		>
			<div className={styles.avatar}>
				{tile.screen ? (
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<rect x="3" y="4" width="18" height="13" rx="2" />
						<path d="M12 17v4m-4 0h8" />
					</svg>
				) : (
					initials
				)}
			</div>
			{!mini && tile.track && <Video track={tile.track} mirror={tile.local && !tile.screen} screen={tile.screen} />}
			<div className={styles.name} title={label}>
				{tile.muted ? (
					<svg viewBox="0 0 24 24" aria-label="Muted" role="img">
						<title>Muted</title>
						<path d="M3 3l18 18M9 9v3a3 3 0 0 0 5 2M9 5a3 3 0 0 1 6 0v6m-10 0a7 7 0 0 0 12 5m2-5v1m-7 6v4m-4 0h8" />
					</svg>
				) : (
					<i />
				)}
				<span>{label}</span>
			</div>
			<button
				type="button"
				data-toggle=""
				className={styles.toggle}
				aria-label={`${action} ${label}`}
				title={`${action} · Arrow keys to move, Shift + arrows to resize`}
				onClick={() => save({ ...layout, mini: !mini })}
			>
				<svg viewBox="0 0 20 20" aria-hidden="true">
					<path d={mini ? "M4 9V4h5m2 12h5v-5M4 4l12 12" : "M4 11h12"} />
				</svg>
			</button>
			{!mini && <div data-resize="" className={styles.resize} title="Drag to resize" />}
		</fieldset>
	);
}

function Video({ track, mirror, screen }: { track: MediaStreamTrack; mirror: boolean; screen: boolean }) {
	const ref = useRef<HTMLVideoElement>(null);
	useEffect(() => {
		const video = ref.current;
		if (!video) return;
		const update = () => {
			video.style.opacity =
				track.muted || !track.enabled || track.readyState === "ended" || video.readyState < 2 ? "0" : "1";
		};
		video.srcObject = new MediaStream([track]);
		update();
		video.addEventListener("playing", update);
		for (const event of ["ended", "mute", "unmute"]) track.addEventListener(event, update);
		return () => {
			video.removeEventListener("playing", update);
			for (const event of ["ended", "mute", "unmute"]) track.removeEventListener(event, update);
			video.srcObject = null;
		};
	}, [track]);
	return (
		<video
			ref={ref}
			autoPlay
			playsInline
			muted
			disablePictureInPicture
			style={{ objectFit: screen ? "contain" : "cover", transform: mirror ? "scaleX(-1)" : undefined }}
		/>
	);
}
