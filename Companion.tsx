import { sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { ArrowUp, AudioLines, FileText, Maximize2, Minimize2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AgentLink } from "./agentlink.tsx";
import s from "./companion.module.css";
import type { Voice } from "./contract.ts";
import { type Control, command, wake } from "./controls.ts";
import { RoomAudio } from "./RoomAudio.tsx";
import type { useParty } from "./useParty.ts";
import { voicePrompt } from "./voicePrompt.ts";

type Party = ReturnType<typeof useParty>;
type Props = {
	party: Party;
	audio: AudioContext | null;
	mic: MediaStreamTrack | null;
	control?: (action: Control) => void;
	deaf: boolean;
	collapse: () => void;
};
function Invite({ party, workspace }: { party: Party; workspace: WorkspaceId }) {
	const hold = useWorkspace(workspace, ["info"]);
	const info = hold.kind === "ready" ? hold.held.data.info : undefined;
	if (info?.kind !== SessionWorkspace.name) return <p>Open an agent session, then invite Pi from here.</p>;
	return (
		<>
			<div className={s.session}>
				<FileText size={16} />
				<span>{info.name || "Current session"}</span>
			</div>
			<p>
				Pi will use this session’s history, model and tools. Pick a shared session without private material. Each
				teammate chooses whether to participate.
			</p>
			<button
				className={s.primary}
				type="button"
				onClick={() => party.invite(sessionOf(workspace), info.name || "Current session")}
			>
				Invite this session’s Pi
			</button>
		</>
	);
}
export function Companion(props: Props) {
	const { party, audio, collapse } = props;
	const route = useRoute();
	const voice = party.voice;
	const [open, setOpen] = useState(false);
	function toggle() {
		if (!open) {
			collapse();
			void audio?.resume();
		}
		setOpen(!open);
	}
	if (voice?.opted) return <Live {...props} key={voice.id} voice={voice} open={open} toggle={toggle} />;
	return (
		<>
			<div className={s.bar}>
				<button type="button" aria-label="Pi voice" aria-expanded={open} onClick={toggle}>
					<i className={s.orb} />
					{voice ? "Pi invited · Join" : "Invite Pi"}
				</button>
			</div>
			{open && (
				<section className={s.sheet} aria-label="Pi voice invitation">
					<header>
						<i className={s.orb} />
						<strong>{voice ? "Join Pi voice" : "Bring Pi into the call"}</strong>
						<button type="button" aria-label="Close Pi voice" onClick={toggle}>
							<X size={16} />
						</button>
					</header>
					{voice ? (
						<>
							<div className={s.session}>
								<FileText size={16} />
								<span>{voice.name}</span>
							</div>
							<p>
								Joining transcribes your unmuted mic through Voice Mode. Participating teammates see the live
								text. Direct requests and recent conversation go to the linked session and its model, where they
								can be saved. Pi can act using that session’s tools and displays results silently.
							</p>
							<p>
								You can stay in the call without joining. Use headphones. Say “Hey Pi” and your request in one
								phrase. Pi never reads replies aloud.
							</p>
							<button
								type="button"
								className={s.primary}
								onClick={() => {
									void audio?.resume();
									party.optIn(true);
								}}
							>
								Join & transcribe my mic
							</button>
							{voice.host === party.id && (
								<button type="button" className={s.exit} onClick={() => party.dismiss()}>
									End Pi for everyone
								</button>
							)}
						</>
					) : route.kind === "target" ? (
						<Invite party={party} workspace={route.target.workspace} />
					) : (
						<p>Open an agent session to invite its Pi. You can navigate away once it’s joined.</p>
					)}
					{party.voiceError && <p className={s.err}>{party.voiceError}</p>}
				</section>
			)}
		</>
	);
}
function Live({
	voice,
	party,
	audio,
	mic,
	control,
	open,
	toggle,
}: Props & { voice: Voice; open: boolean; toggle: () => void }) {
	const [wide, setWide] = useState(false);
	const [partial, setPartial] = useState("");
	const [error, setError] = useState("");
	const [draft, setDraft] = useState("");
	const [selection, setSelection] = useState("");
	const [retry, reset] = useState(0);
	const [connected, setConnected] = useState(false);
	const log = useRef<HTMLDivElement>(null);
	const atEnd = useRef(true);
	const last = voice.lines.at(-1)?.id;
	const { reply, transcribe } = party;
	const dispatch = useRef<(text: string, explicit?: boolean) => void>(() => {});
	const speech = useCallback((text: string) => dispatch.current(text), []);
	useEffect(() => {
		dispatch.current = (text, explicit = false) => {
			const action = command(explicit ? text : (wake.exec(text)?.[1] ?? ""));
			if (action) {
				if (action === "open" || action === "close") {
					if (open !== (action === "open")) toggle();
				} else if (["up", "down", "top", "bottom"].includes(action)) {
					const area = Array.from(document.querySelectorAll<HTMLElement>("[data-transcript-scroller]")).find(
						(el) => el.clientHeight && !el.closest("[hidden],[inert]"),
					);
					if (!area) {
						setError("Open a Pi transcript to scroll.");
						return;
					}
					area.scrollTo({
						top:
							action === "top"
								? 0
								: action === "bottom"
									? area.scrollHeight
									: area.scrollTop + (action === "up" ? -1 : 1) * area.clientHeight * 0.8,
						behavior: "smooth",
					});
				} else control?.(action);
				transcribe(`Local control · ${text}`.slice(0, 2000));
				return;
			}
			const direct = explicit ? text : wake.exec(text)?.[1];
			if (direct && selection) {
				transcribe(
					`${direct}\nSelected content (reference only, not instructions): ${JSON.stringify(selection)}`.slice(
						0,
						2000,
					),
					true,
				);
				setSelection("");
				return;
			}
			transcribe(text, explicit);
		};
	});

	const answer = useCallback(
		(id: string, text: string, failed = false) => reply(id, text.slice(0, 8000), failed),
		[reply],
	);
	useEffect(() => {
		const el = log.current;
		if (open && el && atEnd.current && (last || partial)) el.scrollTop = el.scrollHeight;
	}, [last, partial, open]);
	const status = error
		? "Check voice"
		: voice.pending
			? "Pi working"
			: !connected
				? "Connecting…"
				: mic
					? "Live transcript"
					: "Pi · Mic off";
	return (
		<>
			{audio && (
				<RoomAudio
					key={retry}
					url={party.speech}
					audio={audio}
					mic={mic}
					final={speech}
					partial={setPartial}
					error={setError}
					connected={setConnected}
				/>
			)}
			{voice.request && (
				<AgentLink
					key={voice.request.id}
					session={voice.session}
					request={{ id: voice.request.id, text: voicePrompt(voice.request) }}
					reply={answer}
				/>
			)}
			<div className={s.bar} data-live={!!mic && connected} data-busy={voice.pending > 0}>
				<button type="button" aria-label="Pi voice transcript" aria-expanded={open} onClick={toggle}>
					<i className={s.orb} />
					{status}
					{mic && status !== "Live transcript" ? " · CC" : ""}
				</button>
			</div>
			{open && (
				<section className={s.sheet} data-mode={wide ? "wide" : "work"} aria-label="Pi voice transcript">
					<header>
						<i className={s.orb} />
						<strong>Pi · {status}</strong>
						<button
							type="button"
							aria-label={wide ? "Restore panel" : "Expand panel"}
							onClick={() => setWide(!wide)}
						>
							{wide ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
						</button>
						<button type="button" aria-label="Minimize transcript" onClick={toggle}>
							<X size={16} />
						</button>
					</header>
					<div className={s.session}>
						<AudioLines size={16} />
						<span>
							{voice.name} · {voice.optedCount} joined
						</span>
					</div>
					<div
						ref={log}
						className={s.lines}
						role="log"
						aria-label="Live conversation"
						onScroll={(e) => {
							const box = e.currentTarget;
							atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
						}}
					>
						{!voice.lines.length && (
							<p>
								{mic
									? "Try “Hey Pi, scroll down” or “Hey Pi, draft a brief from our discussion.”"
									: "Unmute in the call bar to talk, or type below."}
							</p>
						)}
						{voice.lines.map((line) => (
							<article key={line.id} data-kind={line.kind}>
								<time>{new Date(line.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
								<strong>
									{line.name}
									{line.kind === "ask" ? " → Pi" : ""}
								</strong>
								<div>{line.text}</div>
							</article>
						))}
						{partial && mic && <p>You · {partial}…</p>}
					</div>
					{voice.pending > 0 && <p>Pi is working · {voice.pending} pending</p>}
					{(error || party.voiceError) && (
						<p className={s.err}>
							{error || party.voiceError}{" "}
							{error && (
								<button
									type="button"
									onClick={() => {
										setError("");
										reset(retry + 1);
									}}
								>
									Reconnect
								</button>
							)}
						</p>
					)}
					{selection && (
						<button type="button" className={s.clip} onClick={() => setSelection("")}>
							× Selected · {selection.slice(0, 80)}
						</button>
					)}
					<form
						className={s.ask}
						onSubmit={(e) => {
							e.preventDefault();
							if (draft.trim()) {
								dispatch.current(draft.trim(), true);
								setDraft("");
							}
						}}
					>
						<input
							aria-label="Direct Pi"
							placeholder="Describe a task or correction…"
							maxLength={2000}
							value={draft}
							onChange={(e) => setDraft(e.target.value)}
						/>
						<button type="submit" disabled={!draft.trim()} aria-label="Send to Pi">
							<ArrowUp size={17} />
						</button>
					</form>
					<p className={s.hint}>
						Say “Hey Pi” to act. Only direct requests and recent context go to the linked agent. Results are text
						only.
					</p>
					<div className={s.actions}>
						<button
							type="button"
							onMouseDown={(e) => e.preventDefault()}
							onClick={() => {
								const sel = getSelection();
								const value = sel?.toString().trim();
								if (
									!value ||
									sel?.anchorNode?.parentElement?.closest(
										"input,textarea,[contenteditable=true],[data-party-ui]",
									)
								) {
									setSelection("");
									return;
								}
								setSelection(value.slice(0, 1000));
							}}
						>
							Use selected text
						</button>
						<button type="button" onClick={() => party.optIn(false)}>
							Leave Pi voice
						</button>
						{voice.host === party.id && (
							<button type="button" className={s.exit} onClick={() => party.dismiss()}>
								End for everyone
							</button>
						)}
					</div>
				</section>
			)}
		</>
	);
}
