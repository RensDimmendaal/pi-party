import { INPUT_ENTRY, inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import { ChatEntry } from "@earendil-works/pi-roam/v1/sessions";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";

// Session names are the directory. No shadow ACL, transcript or channel database.
export function pathOf(name: string) {
	if (!name.startsWith("#")) return;
	const [path, thread, ...extra] = name.slice(1).split(" ↳ ");
	if (!path || extra.length || thread === "") return;
	const parts = path.split("/");
	if (parts.some((p) => !p.trim())) return;
	return {
		depth: parts.length - 1 + (thread ? 1 : 0),
		label: thread ?? parts.at(-1)!,
		thread: !!thread,
		parent: thread ? `#${path}` : parts.length > 1 ? `#${parts.slice(0, -1).join("/")}` : "",
	};
}
export function newName(parent: string, entry: number | undefined, title: string) {
	const clean = title.trim().replace(/\s+/g, "-");
	if (!clean || /[#↳/]/.test(clean)) return "";
	return entry !== undefined ? `${parent} ↳ ${entry}: ${clean}` : `${parent ? `${parent}/` : "#"}${clean}`;
}
export function destination(text: string, ask: boolean) {
	return ask || /^@pi(?=$|[\s,:!?])/i.test(text.trim()) ? "agent" : "people";
}
export function lines(view: ConversationView) {
	const rows: { id: number; name: string; text: string; at: number; pi: boolean }[] = [];
	for (const entry of view.entries) {
		const id = entry.id;
		if (ChatEntry.is(entry)) {
			const { author, said, sentAt } = entry.data;
			rows.push({ id, name: author.name, text: said, at: sentAt, pi: false });
			continue;
		}
		const message = entry.model?.[0];
		if (entry.kind === INPUT_ENTRY && message?.role === "user" && typeof message.content !== "string") {
			const author = inputAuthor(entry);
			if (author?.kind !== "person") continue;
			const text = saidParts(message.content, entry)
				.map((p) => (p.type === "text" ? p.text : "[attachment]"))
				.join("\n");
			rows.push({ id, name: author.name, text, at: message.timestamp, pi: false });
		} else if (
			entry.kind === "pi.assistant" &&
			message?.role === "assistant" &&
			["stop", "length"].includes(message.stopReason) &&
			!message.content.some((p) => p.type === "toolCall")
		) {
			const text = message.content
				.filter((p) => p.type === "text")
				.map((p) => p.text)
				.join("\n");
			if (text) rows.push({ id, name: "Pi", text, at: message.timestamp, pi: true });
		}
	}
	return rows;
}
