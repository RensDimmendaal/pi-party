import assert from "node:assert/strict";
import { it } from "node:test";
import { INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { voiceAnswer } from "../agentturn.ts";

const prompt = "Read that back.\n\n<!-- party:123 -->";
function input(person: string, text: string, timestamp = 1) {
	return {
		kind: INPUT_ENTRY,
		data: { author: { kind: "person", person } },
		model: [
			{
				role: "user",
				timestamp,
				content: [
					{ type: "text", text: "sender" },
					{ type: "text", text },
				],
			},
		],
	};
}
function assistant(text: string, tool = false) {
	return {
		kind: "pi.assistant",
		model: [
			{
				role: "assistant",
				stopReason: tool ? "toolUse" : "stop",
				content: [
					{ type: "thinking", thinking: "private" },
					{ type: "text", text },
					...(tool ? [{ type: "toolCall" }] : []),
				],
			},
		],
	};
}
function answer(entries: object[], live: object = {}) {
	const view = { entries: entries.map((entry, i) => ({ ...entry, id: i + 1 })), docs: { "pi.live": live } };
	return voiceAnswer(view as unknown as ConversationView, "me", prompt);
}
const mine = input("me", prompt);
it("requires this person's exact input, skips ambient, streaming and tool text and stops at its committed reply", () => {
	const before = [input("other", prompt), assistant("other"), input("me", "Read that back."), assistant("previous")];
	assert.equal(answer(before), undefined);
	const waiting = [...before, mine, assistant("checking", true), { kind: "pi.tool-result" }];
	assert.equal(
		answer(waiting, { run: { first: 5 }, generation: { message: assistant("draft").model[0] } }),
		undefined,
	);
	assert.equal(answer([...waiting, assistant("yes"), input("other", "more"), assistant("later")]), "yes");
});
it("fails closed on a second input, co-placed inputs, reset or a failed run", () => {
	assert.equal(answer([mine, input("other", "steer", 2), assistant("mixed")]), null);
	assert.equal(answer([input("other", "first"), mine, assistant("mixed")]), null);
	assert.equal(answer([mine, { kind: "pi.reset" }, assistant("unrelated")]), null);
	assert.equal(answer([mine], { runFailure: { first: 1 } }), null);
});
