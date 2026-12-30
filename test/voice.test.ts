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
	until,
} from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { Party } from "../contract.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const ann = { kind: "person", person: "ann" as PersonId, name: "Ann" } as const;
const bob = { kind: "person", person: "bob" as PersonId, name: "Bob" } as const;
const session = "shared" as SessionId;
const sessions = defineFacet((host) => {
	host.serve(SessionAccess, ({ session: target }) => ({
		answer: constant(target === session ? { agentThing: "agent" as ThingId, ticks: ["send"] } : null),
	}));
});

it("assigns a single voice turn to its speaker, with consent-scoped context and a bounded transcript", async () => {
	const plugin = await testPlugin(
		root,
		{ kind: "server", stubs: [{ name: "pi.sessions", facet: sessions }] },
		context,
	);
	try {
		await plugin.root(
			async (a) => {
				const host = await a.get(Party, { tab: "host", room: "room" });
				const other = await a.get(Party, { tab: "second", room: "room" });
				const elsewhere = await a.get(Party, { tab: "host", room: "elsewhere" });
				const lobby = await a.get(Party, { tab: "host", room: "" });
				const args = { session, name: "shared" };
				await assert.rejects(lobby.invite(args, a));
				await assert.rejects(host.invite({ ...args, session: "missing" as SessionId }, a));
				await host.invite(args, a);
				await assert.rejects(other.invite(args, a));
				assert.equal(elsewhere.voice.value, null);
				const invitation = host.voice.value!.id;
				const join = { invitation, enabled: true };
				const say = (text: string, ask = false) => host.transcribe({ invitation, text, ask }, a);
				await assert.rejects(say("Pi, before joining"));
				await host.optIn(join, a);
				await say("Pi Party fails");
				await say("We discussed Pi, yesterday.");
				assert.deepEqual(other.voice.value?.lines, []);
				assert.equal(host.voice.value?.pending, 0);
				await plugin.root(
					async (b) => {
						const guest = await b.get(Party, { tab: "host", room: "room" });
						await assert.rejects(guest.dismiss({ invitation }, b));
						await guest.optIn(join, b);
						assert.deepEqual(guest.voice.value?.lines, []);
						await say("recent");
						await guest.transcribe({ invitation, text: "Hey pie, what happened?", ask: false }, b);
						const request = guest.voice.value!.request!;
						assert.equal(request.name, "Bob");
						assert.equal(request.person, bob.person);
						assert.equal(request.text, "what happened?");
						assert.deepEqual(
							request.context.map((line) => line.text),
							["recent"],
						);
						await say("explicit", true);
						assert.equal(Boolean(host.voice.value?.request), false);
						const reply = { invitation, id: request.id, text: "Here is what happened.", error: false };
						await assert.rejects(host.reply(reply, a));
						await guest.reply(reply, b);
						await assert.rejects(guest.reply(reply, b));
						assert.equal(host.voice.value?.request?.text, "explicit");
						const line = host.voice.value?.lines.at(-1);
						assert.equal(line?.kind, "reply");
						assert.equal(line?.person, undefined);
						await guest.transcribe({ invitation, text: "Hi Pi! Next?", ask: false }, b);
						await host.optIn({ ...join, enabled: false }, a);
						assert.equal(guest.voice.value?.request?.text, "Next?");
						await guest.optIn({ ...join, enabled: false }, b);
						assert.deepEqual(guest.voice.value?.lines, []);
						await host.optIn(join, a);
						for (let i = 0; i < 45; i++) await say(`speech ${i}`);
						assert.equal(host.voice.value?.lines.length, 40);
						await say("Pi, ready?");
						assert.equal(host.voice.value?.request?.context.length, 10);
						host.release();
						await until(guest.voice, (v) => v === null, within("host gone", b));
						await assert.rejects(guest.optIn(join, b));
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

it("refuses opt-in without session send access; revocation ends a live invitation", async () => {
	let revoke = () => {};
	const access = defineFacet((host) => {
		host.serve(SessionAccess, ({ callerKey: key }, _principal, self) => {
			const sent = self.writable(key === callerKey(ann));
			if (sent.value) revoke = () => sent.set(false);
			return {
				answer: self.derive([sent], ([canSend]) => ({
					agentThing: "agent" as ThingId,
					ticks: canSend ? ["send"] : ["read"],
				})),
			};
		});
	});
	const plugin = await testPlugin(root, { kind: "server", stubs: [{ name: "pi.sessions", facet: access }] }, context);
	try {
		await plugin.root(
			async (a) => {
				const host = await a.get(Party, { tab: "tab", room: "room" });
				await host.invite({ session, name: "Private" }, a);
				const invitation = host.voice.value!.id;
				await host.optIn({ invitation, enabled: true }, a);
				await plugin.root(
					async (b) => {
						const guest = await b.get(Party, { tab: "g", room: "room" });
						await assert.rejects(guest.optIn({ invitation, enabled: true }, b));
						await host.transcribe({ invitation, text: "private", ask: false }, a);
						assert.deepEqual(guest.voice.value?.lines, []);
						revoke();
						await until(guest.voice, (v) => v === null, within("session revoked", b));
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
