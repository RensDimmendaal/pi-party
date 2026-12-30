import { checkValue, SessionId } from "@earendil-works/pi-roam/v1";
import { createPortal, useAction, useEvents, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { Drafts } from "./draftContract.ts";
import s from "./together.module.css";
import type { useParty } from "./useParty.ts";

type Props = { party: ReturnType<typeof useParty>; room: string; sharing: boolean };
type Field = { session: SessionId; thread: string; editor: HTMLElement; dock: HTMLElement };
// Match the transcript next to this dock, not another pane or a new-session prompt.
function fields() {
	const result: Field[] = [];
	for (const editor of document.querySelectorAll<HTMLElement>(
		'[data-composer] [data-message][contenteditable="true"]',
	)) {
		const dock = editor.closest<HTMLElement>("[data-main-foot]");
		const frame = dock?.closest<HTMLElement>("[data-coding-session],[data-transcript-session]");
		const session = frame?.dataset.codingSession ?? frame?.dataset.transcriptSession;
		if (
			!dock ||
			!frame ||
			!session ||
			checkValue(SessionId, session) !== undefined ||
			!editor.getClientRects().length
		)
			continue;
		for (let parent = dock.parentElement; parent && frame.contains(parent); parent = parent.parentElement) {
			const lists = parent.querySelectorAll<HTMLElement>("[data-transcript]");
			if (!lists.length) continue;
			const thread = lists[0].dataset.transcript;
			if (lists.length === 1 && thread && thread.length <= 256)
				result.push({ session: session as SessionId, thread, editor, dock });
			break;
		}
	}
	return result;
}
export function DraftPreview(props: Props) {
	const [open, set] = useState<Field[]>([]);
	useEffect(() => {
		function refresh() {
			const next = fields();
			set((old) =>
				old.length === next.length &&
				old.every(
					(f, i) =>
						f.editor === next[i].editor &&
						f.thread === next[i].thread &&
						f.session === next[i].session &&
						f.dock === next[i].dock,
				)
					? old
					: next,
			);
		}
		refresh();
		const timer = setInterval(refresh, 450);
		return () => clearInterval(timer);
	}, []);
	return open.map((field, i) => <Preview key={`${field.session}:${field.thread}:${i}`} {...props} {...field} />);
}
function Preview({ party, room, sharing, session, thread, editor, dock }: Props & Field) {
	const hold = useHeld(Drafts, { session, thread, room, tab: party.tab }, []);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	const { overlap } = useAction(plain);
	const [lines, set] = useState<Record<string, { text: string; until: number }>>({});
	useEvents(plain?.changed, ({ value: { from, text } }) => {
		set((old) => ({ ...old, [from]: { text, until: Date.now() + (text ? 6500 : 0) } }));
	});
	useEffect(() => {
		const timer = setInterval(
			() =>
				set((old) => {
					const live = Object.entries(old).filter(([, v]) => v.until > Date.now());
					return live.length === Object.keys(old).length ? old : Object.fromEntries(live);
				}),
			1000,
		);
		return () => clearInterval(timer);
	}, []);
	useEffect(() => {
		if (!sharing || !plain) return;
		const channel = plain;
		let last = "",
			sent = 0,
			edited = 0;
		function publish(text: string) {
			last = text;
			sent = Date.now();
			void overlap((ctx) => channel.publish({ text }, ctx));
		}
		// Never announce restored drafts just because the user opened a thread.
		function input() {
			edited = Date.now();
		}
		function clear() {
			edited = 0;
			if (last) publish("");
		}
		function tick() {
			if (!edited) return;
			if (
				document.hidden ||
				Date.now() - edited > 12000 ||
				!fields().some((f) => f.editor === editor && f.session === session && f.thread === thread)
			) {
				clear();
				return;
			}
			const value = editor.innerText.replace(/\u200b/g, "").trim();
			const text = value.length > 1199 ? `…${value.slice(-1199)}` : value;
			if (text !== last || (text && Date.now() - sent > 3000)) publish(text);
		}
		editor.addEventListener("input", input);
		editor.addEventListener("beforeinput", input);
		editor.addEventListener("blur", clear);
		const timer = setInterval(tick, 160);
		return () => {
			clearInterval(timer);
			editor.removeEventListener("input", input);
			editor.removeEventListener("beforeinput", input);
			editor.removeEventListener("blur", clear);
			clear();
		};
	}, [sharing, plain, overlap, editor, session, thread]);
	const visible = party.members.filter((m) => m.room === room && m.id !== party.id && lines[m.id]?.text);
	if (!plain || !visible.length) return null;
	return createPortal(
		<section className={s.drafts} data-party-ui="" aria-label="Party drafts">
			{visible.map((m) => (
				<div key={m.id}>
					<strong>{m.name} · typing</strong> <bdi>{lines[m.id].text}</bdi>
				</div>
			))}
		</section>,
		dock,
	);
}
