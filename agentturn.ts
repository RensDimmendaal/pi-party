import { INPUT_ENTRY, inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";

/** Undefined while waiting, null for an interrupted or ambiguous turn. Never read the streaming draft. */
export function voiceAnswer(view: ConversationView, person: string, prompt: string): string | null | undefined {
	const { entries } = view;
	const index = entries.findIndex((entry) => {
		if (entry.kind !== INPUT_ENTRY) return false;
		const author = inputAuthor(entry);
		const message = entry.model?.[0];
		if (
			author?.kind !== "person" ||
			author.person !== person ||
			message?.role !== "user" ||
			typeof message.content === "string"
		)
			return false;
		const [said] = saidParts(message.content, entry);
		return said?.type === "text" && said.text === prompt;
	});
	const input = entries[index];
	if (!input) return undefined;
	// Two queued inputs can be placed together in one boundary, with a shared answer.
	const previous = entries[index - 1]?.model?.[0];
	if (previous?.role === "user" && previous.timestamp === input.model?.[0]?.timestamp) return null;
	const live = view.docs["pi.live"] as { run?: { first?: number }; runFailure?: { first?: number } } | undefined;
	if (live?.runFailure?.first === input.id) return null;
	for (let i = index + 1; i < entries.length; i++) {
		const entry = entries[i]!;
		const message = entry.model?.[0];
		if (entry.kind === "pi.reset" || (message?.role === "user" && entry.kind !== "pi.compaction")) return null;
		if (entry.kind !== "pi.assistant" || message?.role !== "assistant") continue;
		if (message.stopReason === "aborted" || message.stopReason === "error") return null;
		if (message.content.some((part) => part.type === "toolCall")) continue;
		if (message.stopReason !== "stop" && message.stopReason !== "length") return null;
		return (
			message.content
				.filter((part) => part.type === "text")
				.map((part) => part.text)
				.join("\n")
				.trim() || null
		);
	}
	return live?.run && (live.run.first === undefined || live.run.first <= input.id) ? undefined : null;
}
