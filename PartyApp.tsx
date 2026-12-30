import {
	type IdOf,
	mayMake,
	PI_WORKSPACE,
	type SessionId,
	sessionOf,
	type ThingId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type AppProps,
	homePath,
	navigate,
	type ThingViewProps,
	useAction,
	useLinks,
	useMakeIn,
	useRolePlaces,
	useThing,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { HomeTileProps, PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import {
	ArrowUpRight,
	ChevronLeft,
	Hash,
	Layers,
	MessagesSquare,
	PartyPopper,
	Plus,
	Settings,
	Unlink,
	X,
} from "lucide-react";
import { useLayoutEffect, useState } from "react";
import s from "./app.module.css";
import { Feed, type Row } from "./Channels.tsx";
import c from "./channels.module.css";
import { type ChannelLink, PartyApp, PartyGroup } from "./contract.ts";
import p from "./party.module.css";

const glyph: PixelGlyph = {
	columns: 5,
	cells: [
		[0, 1, "yellow"],
		[0, 3, "cyan"],
		[1, 0, "coral"],
		[1, 1, "yellow"],
		[1, 2, "yellow"],
		[1, 3, "cyan"],
		[1, 4, "cyan"],
		[2, 1, "yellow"],
		[2, 3, "cyan"],
		[3, 0, "coral"],
		[3, 1, "coral"],
		[3, 2, "blue"],
		[3, 3, "blue"],
		[3, 4, "blue"],
		[4, 1, "coral"],
		[4, 3, "blue"],
	],
};
export function PartyTile({ onTile }: HomeTileProps) {
	useLayoutEffect(() => onTile({ title: "Pi Party", glyph, path: homePath([], PartyApp) }), [onTile]);
	return null;
}
export function launch() {
	navigate(homePath([], PartyApp));
}
export function PartyScreen({ root, focus, path }: AppProps) {
	const target = focus?.workspace ?? path.at(-1)?.workspace ?? root ?? PI_WORKSPACE;
	const here = useWorkspace(target, ["info"]);
	const info = here.kind === "ready" ? here.held.data.info : undefined;
	const current = info?.kind === SessionWorkspace.name ? info.parent : info?.workspace;
	return current ? (
		<Shell
			key={current}
			workspace={current}
			selected={focus?.kind === "thing" ? focus.thing : undefined}
			root={root ?? PI_WORKSPACE}
		/>
	) : (
		<div>{here.kind === "loading" ? "Loading Pi Party…" : "Workspace unavailable"}</div>
	);
}
const read = ["name", "channels"] as const;
export function GroupView({ workspace, thing }: ThingViewProps<typeof PartyGroup, typeof read>) {
	return <Shell workspace={workspace} selected={thing} root={PI_WORKSPACE} />;
}
function Shell({
	workspace,
	selected,
	root,
}: {
	workspace: WorkspaceId;
	selected: ThingId | undefined;
	root: WorkspaceId;
}) {
	const links = useLinks();
	const places = useRolePlaces(root, { containers: true });
	const here = useWorkspace(workspace, ["info", "makes"]);
	const groups = useThings(workspace, { kind: PartyGroup, from: "here" });
	const rows = groups.kind === "ready" ? groups.rows.filter((r) => r.letIn && r.available) : [];
	const current = selected ?? rows[0]?.thing;
	const [adding, setAdding] = useState(false);
	const [name, setName] = useState("");
	const make = useMakeIn();
	const action = useAction();
	const canCreate = here.kind === "ready" && mayMake(here.held.data.makes, PartyGroup);
	function choose(thing: ThingId) {
		setAdding(false);
		links.open({ kind: "thing", workspace, thing }, { kind: "app", app: PartyApp });
	}
	const label = here.kind === "ready" ? here.held.data.info.name || "Global" : "Workspace";
	return (
		<div className={`${p.root} ${s.app}`} data-party-ui="" data-party-app="">
			<aside className={s.rail}>
				<div className={s.brand}>
					<PartyPopper size={23} />
					Pi Party
				</div>
				<select
					aria-label="Party workspace"
					value={workspace}
					onChange={(e) =>
						links.open(
							{ kind: "workspace", workspace: e.target.value as WorkspaceId },
							{ kind: "app", app: PartyApp },
						)
					}
				>
					<option value={workspace}>{label}</option>
					{places.kind === "ready" &&
						places.rows
							.filter((r) => r.workspace !== workspace)
							.map((r) => (
								<option key={r.workspace} value={r.workspace}>
									{r.name || "Global"}
								</option>
							))}
				</select>
				<div className={s.section}>
					Groups{" "}
					{canCreate && (
						<button
							type="button"
							aria-label="New Party group"
							title="New Party group"
							onClick={() => setAdding(true)}
						>
							<Plus size={17} />
						</button>
					)}
				</div>
				{rows.map((r) => (
					<button
						key={r.thing}
						type="button"
						className={s.group}
						aria-current={!adding && r.thing === current ? "page" : undefined}
						onClick={() => choose(r.thing)}
					>
						<Layers size={16} />
						<b>{r.name}</b>
					</button>
				))}
				<small className={s.hint}>Voice & video are always available from Party in the title bar.</small>
			</aside>
			<section className={s.stage}>
				{adding || !current ? (
					<div className={s.welcome}>
						<Layers size={38} />
						<h2>{adding ? "New Party group" : "Bring your team together"}</h2>
						<p>
							Organize Pi chats into channels, subchannels and threads in <strong>{label}</strong>.
						</p>
						{canCreate ? (
							<form
								onSubmit={async (e) => {
									e.preventDefault();
									if (!name.trim()) return;
									const result = await action.run((ctx) =>
										make(workspace, PartyGroup, { name: name.trim(), input: {} }, ctx),
									);
									if (result.kind === "done") {
										setName("");
										choose(result.value.thing);
									}
								}}
							>
								<input
									aria-label="Group name"
									placeholder="Group name"
									value={name}
									maxLength={80}
									onChange={(e) => setName(e.target.value)}
								/>
								<button type="submit" disabled={!name.trim() || action.pending}>
									Create group
								</button>
								{adding && current && (
									<button type="button" onClick={() => setAdding(false)}>
										Cancel
									</button>
								)}
							</form>
						) : (
							<p>Choose a workspace or ask an editor to make a group.</p>
						)}
						{action.error && <p role="alert">{action.error}</p>}
					</div>
				) : (
					<Group key={current} workspace={workspace} thing={current as IdOf<typeof PartyGroup>} />
				)}
			</section>
		</div>
	);
}
type Start = { parent?: SessionId; entry?: number };
function Group({ workspace, thing }: { workspace: WorkspaceId; thing: IdOf<typeof PartyGroup> }) {
	const group = useThing(PartyGroup, workspace, thing, read);
	const held = group.kind === "ready" ? group.held : undefined;
	const edit = held?.can.edit;
	const place = useWorkspace(workspace, ["children", "makes", "info"]);
	const at = place.kind === "ready" ? place.held : undefined;
	const make = at?.can.make;
	const action = useAction(held);
	const links = useLinks();
	const [selected, select] = useState<SessionId>();
	const [drafts, setDrafts] = useState<Record<string, string>>({});
	const [creating, start] = useState<Start>();
	const [title, setTitle] = useState("");
	const [existing, pick] = useState("");
	const [removing, remove] = useState(false);
	if (!held || !at)
		return (
			<p>
				{group.kind === "loading" || place.kind === "loading"
					? "Loading group…"
					: "Group unavailable in this workspace."}
			</p>
		);
	const channels = held.data.channels;
	const sessions = at.data.children.rows.flatMap((r) =>
		r.kind === SessionWorkspace.name && r.presence.kind === "present"
			? [{ session: sessionOf(r.workspace), name: r.name }]
			: [],
	);
	const available = sessions.filter((r) => !channels.some((l) => l.session === r.session));
	const rows: Row[] = [];
	const depth = new Map<string, number>();
	function children(parent?: SessionId, level = 0) {
		for (const link of channels) {
			if (link.parent !== parent) continue;
			const row = sessions.find((r) => r.session === link.session);
			if (row) {
				rows.push({ ...row, ...link });
				depth.set(row.session, level);
			}
			children(link.session, level + 1);
		}
	}
	children();
	const active = rows.find((r) => r.session === selected) ?? rows[0];
	const up = rows.find((r) => r.session === active?.parent);
	function begin(value?: Start) {
		setTitle("");
		pick("");
		start(value);
		remove(false);
	}
	function open(row: Row) {
		select(row.session);
		begin();
	}
	const canMake = make && mayMake(at.data.makes, SessionWorkspace);
	const kind = creating?.entry !== undefined ? "thread" : creating?.parent ? "subchannel" : "channel";
	const parent = rows.find((r) => r.session === creating?.parent);
	const hasChildren = channels.some((r) => r.parent === active?.session);
	return (
		<div className={`${c.layout} ${s.full}`}>
			<div className={c.tree}>
				<div className={c.line}>
					<b>{held.data.name}</b>
					<button
						type="button"
						aria-label="Group settings"
						onClick={() => links.open({ kind: "thing", workspace, thing }, { kind: "settings" })}
					>
						<Settings size={15} />
					</button>
				</div>
				<div className={s.section}>
					Channels
					{edit && (
						<button type="button" aria-label="New channel" onClick={() => begin({})}>
							<Plus size={16} />
						</button>
					)}
				</div>
				{rows.map((row) => (
					<button
						type="button"
						key={row.session}
						className={c.item}
						aria-current={row === active && !creating ? "page" : undefined}
						title={row.name}
						style={{ paddingLeft: 9 + Math.min(5, depth.get(row.session) ?? 0) * 14 }}
						onClick={() => open(row)}
					>
						{row.entry !== undefined ? <MessagesSquare size={15} /> : <Hash size={15} />}
						<b>{row.name.replace(/^#/, "")}</b>
					</button>
				))}
			</div>
			<div className={c.main}>
				{creating ? (
					<div className={s.welcome}>
						<h2>New {kind}</h2>
						{parent && <p>Under {parent.name}</p>}
						<p>
							Link an existing chat without changing its access, or create a shared session in{" "}
							{at.data.info.name || "Global"}. Group membership does not grant chat access. New chats start
							without parent history.
						</p>
						<form
							onSubmit={async (e) => {
								e.preventDefault();
								if (!edit || (!existing && (!canMake || !title.trim()))) return;
								const result = await action.run(async (ctx) => {
									let session = existing as SessionId;
									if (!session && make) {
										const made = await make.makeWorkspace(
											{
												kind: SessionWorkspace.name,
												name: `#${title.trim().replace(/^#+/, "")}`,
												input: { shared: true },
											},
											ctx,
										);
										session = sessionOf(made.workspace);
										pick(session);
									}
									const link: ChannelLink = { session, ...creating };
									await edit.attach(link, ctx);
									return session;
								});
								if (result.kind === "done") {
									select(result.value);
									begin();
								}
							}}
						>
							<select aria-label="Choose chat" value={existing} onChange={(e) => pick(e.target.value)}>
								<option value="">{canMake ? "Create new Pi chat" : "Choose a session"}</option>
								{available.map((row) => (
									<option key={row.session} value={row.session}>
										{row.name}
									</option>
								))}
							</select>
							{!existing && canMake && (
								<input
									aria-label="Channel or thread name"
									placeholder={`${kind} name`}
									value={title}
									maxLength={80}
									onChange={(e) => setTitle(e.target.value)}
								/>
							)}
							<button
								type="submit"
								disabled={action.pending || (!existing && (!canMake || !title.trim().replace(/^#+/, "")))}
							>
								{existing ? "Link chat" : "Create"}
							</button>
							<button type="button" onClick={() => begin()}>
								Cancel
							</button>
						</form>
						{action.error && <p role="alert">{action.error}</p>}
					</div>
				) : active ? (
					<>
						<div className={`${c.line} ${s.heading}`}>
							<b>{active.name}</b>
							{edit && (
								<>
									<button
										type="button"
										title="New subchannel"
										aria-label="New subchannel"
										onClick={() => begin({ parent: active.session })}
									>
										<Plus size={18} />
									</button>
									<button
										type="button"
										title={hasChildren ? "Unlink child chats first" : "Unlink chat"}
										disabled={hasChildren}
										aria-label="Unlink chat"
										onClick={() => remove(true)}
									>
										<Unlink size={16} />
									</button>
								</>
							)}
							<button
								type="button"
								aria-label="Open full Pi chat"
								title="Open full Pi chat"
								onClick={() =>
									links.open({ kind: "workspace", workspace: active.session }, { kind: "default" })
								}
							>
								<ArrowUpRight size={18} />
							</button>
						</div>
						{removing && (
							<div>
								Remove from this group only? The chat stays in Pi.{" "}
								<button
									type="button"
									onClick={async () => {
										if (
											edit &&
											(await action.run((ctx) => edit.detach({ session: active.session }, ctx))).kind ===
												"done"
										)
											begin();
									}}
								>
									Unlink
								</button>
								<button type="button" aria-label="Cancel" onClick={() => remove(false)}>
									<X size={16} />
								</button>
								{action.error}
							</div>
						)}
						{up && (
							<button type="button" className={c.back} onClick={() => open(up)}>
								<ChevronLeft size={14} />
								{up.name}
							</button>
						)}
						<Feed
							key={active.session}
							row={active}
							rows={rows}
							open={open}
							grouped
							thread={edit ? ({ entry }) => begin({ parent: active.session, entry }) : undefined}
							text={drafts[active.session] ?? ""}
							change={(text) => setDrafts((old) => ({ ...old, [active.session]: text }))}
						/>
					</>
				) : (
					<div className={s.welcome}>
						<MessagesSquare size={38} />
						<h2>{held.data.name}</h2>
						<p>
							{channels.length
								? "No linked chats are visible to you here."
								: "Start with a channel or bring in an existing Pi conversation."}
						</p>
						{edit && (
							<button type="button" onClick={() => begin({})}>
								Add channel
							</button>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
