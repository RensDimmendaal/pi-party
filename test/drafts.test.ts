import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type PersonId,
	type SessionId,
	type ThingId,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { testPlugin } from "@earendil-works/pi-roam/v1/testing";
import { Party } from "../contract.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const ann = { kind: "person", person: "ann" as PersonId, name: "Ann" } as const;
const bob = { kind: "person", person: "bob" as PersonId, name: "Bob" } as const;
const session = "shared" as SessionId;
const sessions = defineFacet((host) => {
	host.serve(SessionAccess, ({ session: target }) => ({
		answer: constant(target === session ? { agentThing: "agent" as ThingId, ticks: ["read", "send"] } : null),
	}));
});

import { Drafts } from "../draftContract.ts";

it("limits live drafts to active tabs in the same room, authorized session and thread", async () => {
	const plugin = await testPlugin(
		root,
		{ kind: "server", stubs: [{ name: "pi.sessions", facet: sessions }] },
		context,
	);
	try {
		await plugin.root(
			async (a) => {
				const args = { tab: "a", room: "room", thread: "main", session };
				const sender = await a.get(Party, { tab: "a", room: "room" });
				const channel = await a.get(Drafts, args);
				await plugin.root(
					async (b) => {
						const peer = { ...args, tab: "b" };
						await b.get(Party, { tab: "b", room: "room" });
						await b.get(Party, { tab: "b", room: "other" });
						await assert.rejects(b.get(Drafts, { ...peer, session: "private" as SessionId }));
						const seen: string[] = [];
						for (const params of [
							peer,
							{ ...peer, room: "other" },
							{ ...peer, thread: "side" },
							{ ...peer, tab: "outside" },
						]) {
							const target = await b.get(Drafts, params);
							await target.changed.on(({ value }) => {
								assert.equal(value.from, sender.id.value);
								seen.push(value.text);
							}, b);
						}
						await channel.publish({ text: "one" }, a);
						await channel.publish({ text: "" }, a);
						assert.deepEqual(seen, ["one", ""]);
					},
					a,
					{ principal: bob },
				);
			},
			context,
			{ principal: ann },
		);
	} finally {
		await plugin.close(context);
	}
});
