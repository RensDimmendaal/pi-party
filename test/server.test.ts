import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type PersonId, until } from "@earendil-works/pi-roam/v1";
import { testPlugin, within } from "@earendil-works/pi-roam/v1/testing";
import { TokenVerifier } from "livekit-server-sdk";
import { Party, type Signal } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ann = { kind: "person", person: "ann" as PersonId, name: "Ann" } as const;
const bob = { kind: "person", person: "bob" as PersonId, name: "Bob" } as const;

it("lists held human tabs and routes only to the addressed peer in the same nonempty room", async () => {
	const plugin = await testPlugin(ROOT, { kind: "server" }, context);
	try {
		await assert.rejects(
			plugin.root(async (ctx) => {
				await ctx.get(Party, { tab: "server", room: "" });
			}, context),
		);
		await plugin.root(
			async (a) => {
				const first = await a.get(Party, { tab: "a", room: "one" });
				const lobby = await a.get(Party, { tab: "b", room: "" });
				assert.deepEqual(await lobby.media(a), {});
				const events: Signal[] = [];
				await first.signal.on(({ value }) => events.push(value), a);
				await lobby.signal.on(({ value }) => events.push(value), a);
				await plugin.root(
					async (b) => {
						const peer = await b.get(Party, { tab: "a", room: "one" });
						const bystander = await b.get(Party, { tab: "e", room: "one" });
						const other = await b.get(Party, { tab: "c", room: "two" });
						const online = await b.get(Party, { tab: "d", room: "" });
						const members = await until(first.members, (rows) => rows.length === 6, within("six tabs", a));
						assert.equal(new Set(members.map((row) => row.id)).size, 6);
						assert.equal(members.filter((row) => row.name === "Bob" && row.person === bob.person).length, 4);
						const shared: Signal[] = [];
						for (const ref of [peer, bystander]) await ref.together.on(({ value }) => shared.push(value), b);
						for (const ref of [other, online]) await ref.together.on(({ value }) => events.push(value), b);
						await first.together.on(({ value }) => events.push(value), a);
						await first.broadcast({ data: "pointer" }, a);
						await lobby.broadcast({ data: "private" }, a);
						assert.deepEqual(shared, Array(2).fill({ from: first.id.value, data: "pointer" }));
						const signals: Signal[] = [];
						await peer.signal.on(({ value }) => signals.push(value), b);
						await bystander.signal.on(({ value }) => events.push(value), b);
						await other.signal.on(({ value }) => events.push(value), b);
						await online.signal.on(({ value }) => events.push(value), b);
						await first.send({ to: other.id.value, data: "wrong room" }, a);
						await lobby.send({ to: online.id.value, data: "lobby" }, a);
						const data = "s".repeat(32768);
						await first.send({ to: peer.id.value, data }, a);
						assert.deepEqual(events, []);
						assert.deepEqual(signals, [{ from: first.id.value, data }]);
					},
					context,
					{ principal: bob },
				);
				await until(first.members, (rows) => rows.length === 2, within("departures", a));
			},
			context,
			{ principal: ann },
		);
	} finally {
		await plugin.close(context);
	}
});

it("issues a room-specific LiveKit token to the authenticated tab only", async (t) => {
	const key = "test-key";
	const secret = "test-secret-not-a-real-credential-123";
	const url = "wss://example.invalid";
	const saved = { ...process.env };
	Object.assign(process.env, {
		PI_PARTY_LIVEKIT_API_KEY: key,
		PI_PARTY_LIVEKIT_API_SECRET: secret,
		PI_PARTY_LIVEKIT_URL: url,
	});
	t.after(() => {
		for (const k of ["PI_PARTY_LIVEKIT_API_KEY", "PI_PARTY_LIVEKIT_API_SECRET", "PI_PARTY_LIVEKIT_URL"]) {
			if (saved[k] === undefined) delete process.env[k];
			else process.env[k] = saved[k];
		}
	});
	const plugin = await testPlugin(ROOT, { kind: "server" }, context);
	try {
		await plugin.root(
			async (ctx) => {
				const ref = await ctx.get(Party, { tab: "tab", room: "desk" });
				const { livekit } = await ref.media(ctx);
				assert.ok(livekit);
				assert.equal(livekit.url, url);
				const claims = await new TokenVerifier(key, secret).verify(livekit.token);
				assert.equal(claims.sub, ref.id.value);
				assert.equal(claims.name, "Ann");
				assert.equal(claims.video?.room, "pi-party:desk");
				assert.equal(claims.video?.roomJoin, true);
				const lobby = await ctx.get(Party, { tab: "tab", room: "" });
				assert.deepEqual(await lobby.media(ctx), {});
				assert.equal(JSON.stringify(lobby.members.value).includes(livekit.token), false);
			},
			context,
			{ principal: ann },
		);
	} finally {
		await plugin.close(context);
	}
});

it("returns configured ICE servers only when joined without LiveKit", async (t) => {
	const iceServers = [{ urls: ["turn:example.invalid"], username: "test", credential: "test" }];
	const saved = process.env;
	process.env = { ...saved, PI_PARTY_ICE_SERVERS: JSON.stringify(iceServers), PI_PARTY_LIVEKIT_URL: "" };
	t.after(() => {
		process.env = saved;
	});
	const plugin = await testPlugin(ROOT, { kind: "server" }, context);
	try {
		await plugin.root(
			async (ctx) => {
				const ref = await ctx.get(Party, { tab: "tab", room: "desk" });
				assert.deepEqual(await ref.media(ctx), { iceServers });
				const lobby = await ctx.get(Party, { tab: "tab", room: "" });
				assert.deepEqual(await lobby.media(ctx), {});
			},
			context,
			{ principal: ann },
		);
	} finally {
		await plugin.close(context);
	}
});
