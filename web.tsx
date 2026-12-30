import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, createPortal, pageHold, thingPage, useMe } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
import {
	AudioLines,
	ChevronRight,
	EyeOff,
	HeadphoneOff,
	Headphones,
	LayoutGrid,
	Maximize2,
	Mic,
	MicOff,
	MonitorOff,
	MonitorUp,
	PartyPopper,
	PenLine,
	PhoneOff,
	Plus,
	Radio,
	Video,
	VideoOff,
	Volume2,
	X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Channels } from "./Channels.tsx";
import { Companion } from "./Companion.tsx";
import { PartyApp, PartyGroup, PartyView, partyWords } from "./contract.ts";
import { Ink } from "./Ink.tsx";
import { useCall } from "./media.ts";
import { GroupView, launch, PartyScreen, PartyTile } from "./PartyApp.tsx";
import c from "./party.module.css";
import { piPartyPlugin } from "./plugin.ts";
import { usePreference, useRoom, useVolumes } from "./preferences.ts";
import { useResume } from "./resume.ts";
import { Sound } from "./Sound.tsx";
import { Tiles } from "./Tiles.tsx";
import { Together } from "./Together.tsx";

export default defineFacet((_host, self) => {
	pageHold(self, Party);
	self.contribute(Translations, partyWords.translations);
	appView(self, { id: PartyApp, title: partyWords.message("app"), icon: PartyPopper, component: PartyScreen });
	thingPage(self, PartyGroup, {
		title: partyWords.message("group"),
		icon: PartyPopper,
		views: [
			{
				id: PartyView,
				title: partyWords.message("app"),
				area: "main",
				read: ["name", "channels"] as const,
				component: GroupView,
			},
		],
	});
	homePart(self, { slot: "tile", part: piPartyPlugin.id("app"), component: PartyTile });
});
const defaults = ["The Lounge", "Studio", "Deep Work"];
export function Party() {
	const me = useMe();
	return me?.kind === "person" ? <PartyPanel key={me.person} person={me.person} /> : null;
}
function PartyPanel({ person }: { person: string }) {
	const [internet, setInternet] = usePreference(person, "internet");
	const [deaf, setDeaf] = usePreference(person, "deaf");
	const [room, setRoom] = useRoom(person);
	const [resume, setResume] = useResume(person, room);
	const [chat, setChat] = useState(false);
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState("");
	const [pen, setPen] = useState(false);
	const [hidden, setHidden] = usePreference(person, "hidden");
	const [audio, setAudio] = useState<AudioContext | null>(null);
	const [paused, setPaused] = useState(false);
	const [speaking, setSpeaking] = useState<Record<string, boolean>>({});
	const [volume, setVolume] = useVolumes(person);
	const { party, peers, states, feeds, error, setError, pending, toggle } = useCall(room, internet, resume);
	const { members, id, ready, livekit } = party;
	const local = feeds[id];
	const mark = useCallback((who: string, on: boolean) => setSpeaking((old) => ({ ...old, [who]: on })), []);
	useEffect(() => {
		if (!audio) return;
		audio.onstatechange = () => setPaused(audio.state !== "running");
		audio.onstatechange(new Event("statechange"));
		return () => {
			audio.onstatechange = null;
			void audio.close();
		};
	}, [audio]);
	const joined = !!room;
	useEffect(() => {
		if (!joined || audio) return;
		try {
			setAudio(new AudioContext());
		} catch {
			setError("Audio unavailable in this browser.");
		}
	}, [joined, audio, setError]);
	function join(next: string) {
		if (next === room) return;
		if (next && !audio) {
			try {
				const ctx = new AudioContext();
				setAudio(ctx);
				void ctx.resume();
			} catch {
				setError("Audio unavailable in this browser.");
				return;
			}
		}
		if (!next) setAudio(null);
		setPen(false);
		resume.enable(false);
		setRoom(next);
		setDraft("");

		setOpen(!next);
	}
	const rooms = [...new Set([...defaults, ...members.map((m) => m.room), room].filter(Boolean))];
	const count = new Set(members.map((m) => m.person)).size;
	const tiles = peers.flatMap((m) => {
		const f = feeds[m.id];
		const slot = peers.filter((p) => p.person === m.person).findIndex((p) => p.id === m.id);
		const tile = {
			id: `${m.person}:${slot}`,
			name: m.id === id ? "You" : m.name,
			local: m.id === id,
			screen: false,
			source: m.id,
			track: f?.cam ?? null,
			speaking: !!speaking[m.id],
			muted: !f?.mic,
		};
		return f?.screen ? [tile, { ...tile, id: `${tile.id}-screen`, screen: true, track: f.screen }] : [tile];
	});
	const blocked = peers.some((m) => ["failed", "disconnected"].includes(states[m.id] ?? ""));
	const message =
		error ||
		(!ready
			? "Connecting to Pi…"
			: blocked
				? "Media connection lost. Rejoin or check your network."
				: room && !livekit && peers.length > 4
					? "Direct call: use LiveKit for larger groups."
					: "");
	const controls = [
		{ key: "mic", on: Mic, off: MicOff, start: "Unmute", stop: "Mute" },
		{ key: "cam", on: Video, off: VideoOff, start: "Start camera", stop: "Stop camera" },
		{ key: "screen", on: MonitorOff, off: MonitorUp, start: "Share screen", stop: "Stop sharing" },
	] as const;
	return (
		<>
			<TitleBarItem id="solveit.pi-party.launch">
				<button
					type="button"
					className={c.launch}
					aria-label="Pi Party"
					aria-expanded={open}
					onClick={() => setOpen(!open)}
				>
					<PartyPopper size={16} />
					<span>Party</span>
					<i data-live={ready} />
					{count}
				</button>
			</TitleBarItem>
			{createPortal(
				<div className={c.root} data-party-ui="">
					{(open || room) && (
						<section hidden={!open} aria-label="Pi Party rooms" data-chat={chat} className={c.panel}>
							<header>
								<div className={c.logo}>
									<PartyPopper size={20} />
								</div>
								<div>
									<strong>Pi Party</strong>
									<small>{ready ? `${count} online` : "Connecting…"}</small>
								</div>
								<button
									type="button"
									title="Open Pi Party app"
									aria-label="Open Pi Party app"
									onClick={() => {
										setOpen(false);
										launch();
									}}
								>
									<Maximize2 size={16} />
								</button>
								<button
									type="button"
									title="Close panel"
									aria-label="Close panel"
									onClick={() => setOpen(false)}
								>
									<X size={18} />
								</button>
							</header>
							<div className={c.tabs}>
								<button type="button" aria-pressed={!chat} onClick={() => setChat(false)}>
									Voice rooms
								</button>
								<button type="button" aria-pressed={chat} onClick={() => setChat(true)}>
									Channels
								</button>
							</div>
							{chat && <Channels close={() => setOpen(false)} />}
							<div hidden={chat}>
								{!room && (
									<label className={c.internet}>
										<input
											type="checkbox"
											checked={internet}
											onChange={(e) => setInternet(e.target.checked)}
										/>
										<span>
											Different networks<small>Use Cloudflare STUN for IP discovery, not media relay.</small>
										</span>
									</label>
								)}
								{room && (
									<label className={c.internet}>
										<input
											type="checkbox"
											checked={resume.enabled}
											onChange={(e) => setResume(e.target.checked)}
										/>
										<span>
											Resume sharing after updates
											<small>
												For this call, restart active mic, camera and location/cursor sharing (including
												enabled drafts) after a brief reconnect or reload. Screen sharing stays off.
											</small>
										</span>
									</label>
								)}
								{room && ready && (
									<Together
										resume={resume}
										key={room}
										party={party}
										room={room}
										close={() => setOpen(false)}
									/>
								)}
								<h3>Voice rooms</h3>
								{rooms.map((name) => {
									const here = members.filter((m) => m.room === name);
									const current = name === room;
									return (
										<div className={c.group} data-current={current} key={name}>
											<button
												type="button"
												className={c.room}
												disabled={!ready || current}
												aria-label={current ? `In ${name}` : `Join ${name}`}
												onClick={() => join(name)}
											>
												{current ? <AudioLines size={17} /> : <Radio size={17} />}
												<b>{name}</b>
												<small>{current ? "Joined" : here.length || "Join"}</small>
												{!current && <ChevronRight size={15} />}
											</button>
											{here.map((m) => (
												<div className={c.person} key={m.id} data-speaking={speaking[m.id]}>
													<i />
													{m.id === id ? "You" : m.name}
													{current && m.id !== id && (
														<>
															{feeds[m.id]?.mic ? (
																<>
																	<Volume2 size={14} />
																	<input
																		type="range"
																		aria-label={`${m.name} volume`}
																		min={0}
																		max={1}
																		step={0.05}
																		value={volume[m.person] ?? 1}
																		onChange={(e) => setVolume(m.person, Number(e.target.value))}
																	/>
																</>
															) : (
																<MicOff size={13} />
															)}
															{!livekit && <small>{states[m.id] || "Joining"}</small>}
														</>
													)}
												</div>
											))}
										</div>
									);
								})}
								<form
									onSubmit={(e) => {
										e.preventDefault();
										if (draft.trim() && ready) join(draft.trim());
									}}
								>
									<input
										aria-label="Room name"
										maxLength={32}
										placeholder="Create a room"
										value={draft}
										onChange={(e) => setDraft(e.target.value)}
									/>
									<button type="submit" disabled={!ready || !draft.trim()} aria-label="Create and join">
										<Plus size={18} />
									</button>
								</form>
								<h3>Outside rooms</h3>
								{[
									...new Map(
										members
											.filter((m) => !m.room && !members.some((n) => n.person === m.person && n.room))
											.map((m) => [m.person, m]),
									).values(),
								].map((m) => (
									<div key={m.id} className={c.person}>
										<i />
										{m.name}
									</div>
								))}
								<footer>
									{room
										? livekit
											? `LiveKit · ${states[id] || "connecting"}`
											: party.iceServers
												? "Direct WebRTC · custom ICE"
												: internet
													? "Direct WebRTC · Cloudflare STUN"
													: "Direct WebRTC · local only"
										: "This tab rejoins after reload, muted with camera off. Leave to stop."}
								</footer>
							</div>
						</section>
					)}
					{room && (
						<>
							{ready && (
								<Companion
									key={`voice:${room}`}
									party={party}
									mic={local?.mic ?? null}
									audio={audio}
									control={(action) => {
										switch (action) {
											case "hide":
											case "show":
												setHidden(action === "hide");
												break;
											case "draw":
											case "penOff":
												setPen(action === "draw");
												break;
											case "mute":
												if (local?.mic) void toggle("mic");
												break;
											case "cameraOff":
												if (local?.cam) void toggle("cam");
												break;
											case "stopSharing":
												if (local?.screen) void toggle("screen");
												break;
										}
									}}
									deaf={deaf}
									collapse={() => setOpen(false)}
								/>
							)}
							<Ink person={person} key={room} party={party} room={room} active={pen && ready} stop={setPen} />
							<Tiles tiles={tiles} hidden={hidden} />
							{peers.map((m) => {
								const mic = feeds[m.id]?.mic;
								return mic ? (
									<Sound
										key={m.id}
										context={audio}
										mark={mark}
										track={mic}
										id={m.id}
										volume={m.id === id || deaf ? 0 : (volume[m.person] ?? 1)}
									/>
								) : null;
							})}
							<div className={c.dock}>
								<button type="button" aria-label="Room menu" title={room} onClick={() => setOpen(!open)}>
									<AudioLines size={18} />
									<b>{room}</b>
								</button>
								<button
									type="button"
									disabled={!ready}
									data-on={pen}
									aria-pressed={pen}
									aria-label="Annotation pen"
									title={
										pen ? "Stop drawing (Esc)" : "Annotation pen · draw on this Pi page or a screen share"
									}
									onClick={() => {
										setOpen(false);
										setPen(!pen);
									}}
								>
									<PenLine size={18} />
								</button>
								{controls.map((item) => {
									const on = !!local?.[item.key];
									const Icon = on ? item.on : item.off;
									const label = on ? item.stop : item.start;
									return (
										<button
											type="button"
											key={item.key}
											disabled={!ready || pending[item.key]}
											title={label}
											aria-label={label}
											data-on={on}
											onClick={() => void toggle(item.key)}
										>
											<Icon size={18} />
										</button>
									);
								})}
								<button
									type="button"
									title={deaf ? "Hear room" : "Mute incoming audio"}
									aria-label="Deafen"
									aria-pressed={deaf}
									onClick={() => setDeaf(!deaf)}
								>
									{deaf ? <HeadphoneOff size={18} /> : <Headphones size={18} />}
								</button>
								<button
									type="button"
									title={hidden ? "Show tiles" : "Hide tiles"}
									aria-label="Toggle tiles"
									aria-pressed={hidden}
									onClick={() => setHidden(!hidden)}
								>
									{hidden ? <EyeOff size={18} /> : <LayoutGrid size={18} />}
								</button>
								<button
									type="button"
									className={c.leave}
									title="Leave room"
									aria-label="Leave room"
									onClick={() => join("")}
								>
									<PhoneOff size={18} />
								</button>
							</div>
						</>
					)}
					{((message && (room || open)) || (room && paused)) && (
						<output className={c.notice}>
							{message}
							{room && paused && (
								<button type="button" onClick={() => void audio?.resume()}>
									Enable audio
								</button>
							)}
							{error && (
								<button type="button" aria-label="Dismiss" onClick={() => setError("")}>
									<X size={15} />
								</button>
							)}
						</output>
					)}
				</div>,
				document.body,
			)}
		</>
	);
}
