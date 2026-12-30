import { mayMake, PI_WORKSPACE, type SessionId, sessionOf, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type ConversationView, useAction, useHeld, useLinks, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { ArrowUpRight, Hash, MessagesSquare, Plus, Send, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import s from "./channels.module.css";
import { destination, lines, newName, pathOf } from "./channels.ts";

export type Row = { parent?: SessionId; entry?: number; name: string; session: SessionId };
type Start = { parent: string; entry?: number };
export function Channels({ close }: { close: () => void }) {
	const route = useRoute();
	const current = route.kind === "target" ? route.target.workspace : PI_WORKSPACE;
	const here = useWorkspace(current, ["info"]);
	const info = here.kind === "ready" ? here.held.data.info : undefined;
	const place = info?.kind === SessionWorkspace.name ? info.parent : info?.workspace;
	return place ? (
		<Directory key={place} place={place} current={current} close={close} />
	) : (
		<p>{here.kind === "loading" ? "Loading…" : "Open a workspace to see its channels."}</p>
	);
}
function Directory({ place, current, close }: { place: WorkspaceId; current: WorkspaceId; close: () => void }) {
	const hold = useWorkspace(place, ["children", "info", "makes"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const make = held?.can.make;
	const canCreate = make && held && mayMake(held.data.makes, SessionWorkspace);
	const [selected, select] = useState<WorkspaceId>(current);
	const [creating, start] = useState<Start>();
	const [title, setTitle] = useState("");
	const [drafts, setDrafts] = useState<Record<string, string>>({});
	const links = useLinks();
	if (!held) return <p>{hold.kind === "loading" ? "Loading…" : "Cannot list channels in this workspace."}</p>;
	const rows = held.data.children.rows
		.flatMap((r) =>
			r.kind === SessionWorkspace.name && r.presence.kind === "present" && pathOf(r.name)
				? [{ session: sessionOf(r.workspace), name: r.name }]
				: [],
		)
		.sort((a, b) => a.name.localeCompare(b.name));
	const active = rows.find((r) => r.session === selected) ?? rows[0];
	const parent = active && pathOf(active.name)?.parent;
	const up = rows.find((r) => r.name === parent);
	const name = creating ? newName(creating.parent, creating.entry, title) : "";
	const exists = rows.some((r) => r.name.toLowerCase() === name.toLowerCase());
	function begin(value?: Start) {
		start(value);
		setTitle("");
	}
	function open(row: Row) {
		select(row.session);
		begin();
	}
	return (
		<div className={s.layout}>
			<div className={s.tree}>
				<div className={s.line}>
					<b>{held.data.info.name || "Global"}</b>
					{canCreate && (
						<button
							type="button"
							title="New channel"
							aria-label="New channel"
							onClick={() => begin({ parent: "" })}
						>
							<Plus size={16} />
						</button>
					)}
				</div>
				{rows.map((row) => {
					const item = pathOf(row.name)!;
					return (
						<button
							key={row.session}
							type="button"
							title={row.name}
							aria-current={active === row ? "page" : undefined}
							className={s.item}
							style={{ paddingLeft: 8 + Math.min(4, item.depth) * 13 }}
							onClick={() => open(row)}
						>
							{item.thread ? <MessagesSquare size={14} /> : <Hash size={15} />}
							<b>{item.label}</b>
						</button>
					);
				})}
				{!rows.length && <small>No channels yet.</small>}
			</div>
			<div className={s.main}>
				{creating ? (
					<div className={s.create}>
						<div className={s.line}>
							<b>New {creating.entry !== undefined ? "thread" : creating.parent ? "subchannel" : "channel"}</b>
							<button type="button" aria-label="Cancel creation" onClick={() => begin()}>
								<X size={16} />
							</button>
						</div>
						<p>
							Creates a shared Pi session in <b>{held.data.info.name || "Global"}</b>. Access comes from this
							workspace, not the parent chat. No history is copied.
						</p>
						<form
							onSubmit={async (e) => {
								e.preventDefault();
								if (!make || !name || exists || name.length > 200) return;
								const result = await action.run((ctx) =>
									make.makeWorkspace({ kind: SessionWorkspace.name, name, input: { shared: true } }, ctx),
								);
								if (result.kind === "done") {
									select(result.value.workspace);
									begin();
								}
							}}
						>
							<input
								aria-label="Channel or thread name"
								placeholder="Name"
								maxLength={60}
								value={title}
								onChange={(e) => setTitle(e.target.value)}
							/>
							<button type="submit" disabled={!name || exists || action.pending || name.length > 200}>
								Create
							</button>
						</form>
						<small>
							{exists
								? "Name already in use"
								: name.length > 200
									? "Name too long"
									: name || "Use a name without #, / or ↳."}
						</small>
						{action.error && <p role="alert">{action.error}</p>}
					</div>
				) : active ? (
					<>
						<div className={s.line}>
							<b title={active.name}>{active.name}</b>
							{canCreate && !pathOf(active.name)?.thread && (
								<button
									type="button"
									title="New subchannel"
									aria-label="New subchannel"
									onClick={() => begin({ parent: active.name })}
								>
									<Plus size={16} />
								</button>
							)}
							<button
								type="button"
								title="Open full Pi chat"
								aria-label="Open full Pi chat"
								onClick={() => {
									links.open({ kind: "workspace", workspace: active.session });
									close();
								}}
							>
								<ArrowUpRight size={17} />
							</button>
						</div>
						{up && (
							<button type="button" className={s.back} onClick={() => open(up)}>
								← {up.name}
							</button>
						)}
						<Feed
							key={active.session}
							row={active}
							rows={rows}
							open={open}
							thread={canCreate && !pathOf(active.name)?.thread ? begin : undefined}
							text={drafts[active.session] ?? ""}
							change={(text) => setDrafts((old) => ({ ...old, [active.session]: text }))}
						/>
					</>
				) : (
					<div className={s.create}>
						<h3>Text channels</h3>
						<p>
							{canCreate ? "Use + to start a shared Pi chat." : "Ask a workspace editor to create a channel."}
						</p>
						<small>Already have a session? Rename it #general to list it here.</small>
					</div>
				)}
			</div>
		</div>
	);
}
export function Feed({
	grouped,
	row,
	rows,
	open,
	thread,
	text,
	change,
}: {
	grouped?: boolean;
	row: Row;
	rows: Row[];
	open: (row: Row) => void;
	thread: ((value: Start) => void) | undefined;
	text: string;
	change: (value: string) => void;
}) {
	const session = row.session;
	const main = useMainConversation(session);
	const feed = useHeld(AgentConversation, main.kind === "ready" ? { session, conversation: main.main } : undefined, [
		"view",
	]);
	const held = feed.kind === "ready" ? feed.held : undefined;
	const submit = held?.can.send?.submit;
	const action = useAction(held);
	const view = held?.data.view as ConversationView | null | undefined;
	const messages = useMemo(() => (view ? lines(view) : []), [view]);
	const last = messages.at(-1)?.id;
	const scroll = useRef<HTMLDivElement>(null);
	const pinned = useRef(true);
	useEffect(() => {
		if (last !== undefined && scroll.current && pinned.current)
			scroll.current.scrollTop = scroll.current.scrollHeight;
	}, [last]);
	const [ask, setAsk] = useState(false);
	const to = destination(text, ask);
	async function send() {
		if (!submit || !text.trim()) return;
		const result = await action.run((ctx) =>
			submit({ parts: [text.trim()], requestId: `party:${uuidv7()}`, whenBusy: "followUp", to }, ctx),
		);
		if (result.kind === "done") {
			change("");
			setAsk(false);
			pinned.current = true;
			if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
		}
	}
	if (!view)
		return (
			<p>
				{main.kind === "loading" || (main.kind === "ready" && (feed.kind === "loading" || held))
					? "Loading chat…"
					: "Chat unavailable. Check session access."}
			</p>
		);
	return (
		<>
			<div
				className={s.log}
				role="log"
				ref={scroll}
				onScroll={(e) => {
					const el = e.currentTarget;
					pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
				}}
			>
				{!messages.length && <p>Start the conversation. Type @Pi at the start of a message to ask Pi.</p>}
				{messages.map((m) => (
					<article key={m.id}>
						<div className={s.line}>
							<b data-pi={m.pi}>{m.name}</b>
							<small>{new Date(m.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small>
							{thread && (
								<button
									type="button"
									title="Start thread"
									aria-label="Start thread"
									onClick={() => thread({ parent: row.name, entry: m.id })}
								>
									<MessagesSquare size={14} />
								</button>
							)}
						</div>
						<div className={s.body}>{m.text}</div>
						{rows
							.filter((r) =>
								grouped
									? r.parent === row.session && r.entry === m.id
									: r.name.startsWith(`${row.name} ↳ ${m.id}: `),
							)
							.map((r) => (
								<button key={r.session} type="button" className={s.back} onClick={() => open(r)}>
									↳ {grouped ? r.name : pathOf(r.name)?.label}
								</button>
							))}
					</article>
				))}
			</div>
			{view.docs["pi.live"]?.run && <small>Pi is working…</small>}
			{action.error && <small role="alert">{action.error}</small>}
			{submit ? (
				<>
					<small>
						{to === "agent"
							? "Sending to Pi · uses this session’s tools"
							: "To people · Pi sees chat on its next turn"}
					</small>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							void send();
						}}
					>
						<textarea
							rows={2}
							aria-label="Message channel"
							disabled={action.pending}
							placeholder="Message or @Pi…"
							value={text}
							onChange={(e) => change(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
									e.preventDefault();
									void send();
								}
							}}
						/>
						<button type="button" aria-pressed={ask} disabled={action.pending} onClick={() => setAsk(!ask)}>
							Ask Pi
						</button>
						<button
							type="submit"
							aria-label={to === "agent" ? "Send to Pi" : "Send to people"}
							disabled={action.pending || !text.trim()}
						>
							<Send size={16} />
						</button>
					</form>
				</>
			) : (
				<small>Read only</small>
			)}
		</>
	);
}
