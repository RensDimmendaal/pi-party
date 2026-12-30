import type { SessionId } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type ConversationView, useAction, useHeld, useMe } from "@earendil-works/pi-roam/v1/web";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { voiceAnswer } from "./agentturn.ts";

const READ = ["view"] as const;
/** Key by request id. The requesting page holds this until the answer, independently of navigation. */
export function AgentLink({
	session,
	request,
	reply,
}: {
	session: string;
	request: { id: string; text: string };
	reply: (id: string, text: string, error?: boolean) => void;
}) {
	const me = useMe();
	const person = me?.kind === "person" ? me.person : undefined;
	const [target] = useState(session as SessionId);
	const main = useMainConversation(target);
	const current = main.kind === "ready" ? main.main : undefined;
	// A switch of the session's main while answering must not switch the observed conversation.
	const [pinned, pin] = useState<typeof current>();
	const conversation = pinned ?? current;
	const feed = useHeld(
		AgentConversation,
		conversation === undefined ? undefined : { session: target, conversation },
		READ,
	);
	const held = feed.kind === "ready" ? feed.held : undefined;
	const { overlap } = useAction(held);
	const submit = held?.can.send?.submit;
	const view = held?.data.view as ConversationView | null | undefined;
	// submit is idempotent but returns no entry id, and requestId isn't exposed in the transcript.
	// Keep the server-issued UUID in the input, stable even across a remount or retry.
	const [prompt] = useState(() => `<!-- party:${request.id} -->\n${request.text}`);
	const sent = useRef(false);
	const done = useRef(false);
	const [failure, setFailure] = useState(false);
	const finish = useEffectEvent((text: string, error = false) => {
		if (done.current) return;
		done.current = true;
		reply(request.id, text, error);
	});
	useEffect(() => {
		const timer = setTimeout(() => finish("Pi didn't answer in time.", true), 180_000);
		return () => clearTimeout(timer);
	}, []);
	useEffect(() => {
		if (done.current) return;
		if (
			failure ||
			main.kind === "failed" ||
			main.kind === "unavailable" ||
			feed.kind === "failed" ||
			feed.kind === "unavailable" ||
			(held && (!submit || !held.can.read))
		) {
			finish("Couldn't reach Pi in that session.", true);
			return;
		}
		if (!submit || !view || !person || !conversation) return;
		if (!sent.current) {
			sent.current = true;
			pin(conversation);
			void overlap((ctx) =>
				submit({ parts: [prompt], requestId: `party:${request.id}`, whenBusy: "followUp", to: "agent" }, ctx),
			).then(
				(result) => {
					if (result.kind === "failed") setFailure(true);
				},
				() => setFailure(true),
			);
			return;
		}
		const answer = voiceAnswer(view, person, prompt);
		if (answer === null) finish("Pi didn't return a separate spoken answer.", true);
		else if (answer !== undefined) finish(answer.slice(0, 8000));
	}, [conversation, main.kind, feed.kind, held, submit, view, person, overlap, request.id, prompt, failure]);
	return null;
}
