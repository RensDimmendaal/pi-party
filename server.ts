import { createHash } from "node:crypto";
import {
	allow,
	type Ctx,
	checkValue,
	constant,
	defineFacet,
	deny,
	forbidden,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	until,
	uuidv7,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AccessToken } from "livekit-server-sdk";
import { Media, Party, type Signal, type Voice, type VoiceLine, type VoiceRequest } from "./contract.ts";
import { wake as address } from "./controls.ts";
import { serveDrafts } from "./draftServer.ts";
import { serveGroups } from "./groupServer.ts";
import { speechUrl } from "./speechurl.ts";

// The private tab nonce never appears in the directory. Another holder can't
// address its own Party object as a listed peer by copying that peer's id.
function identity(person: string, tab: string) {
	return createHash("sha256")
		.update(JSON.stringify([person, tab]))
		.digest("hex");
}

function iceConfig(): Media {
	const raw = process.env.PI_PARTY_ICE_SERVERS;
	if (raw) {
		try {
			const config = { iceServers: JSON.parse(raw) };
			if (checkValue(Media, config) === undefined) return config;
		} catch {
			/* Don't include TURN credentials in diagnostics. */
		}
	}
	return {};
}

// Only the server creates ids, attributes speech, recognizes direct addresses and
// assigns work. A reply is a report by that request's tab, not a signed model output.

type Job = { tab: string; request: VoiceRequest };
type Invitation = Pick<Voice, "id" | "host" | "name" | "session">;
class VoiceRoom {
	readonly tabs = new Map<string, (voice: Voice | null) => void>();
	invitation?: Invitation;
	// Separate sliding windows keep a late joiner's transcript AND future prompts
	// free of speech from before consent (even after opting out and back in).
	private readonly windows = new Map<string, VoiceLine[]>();
	private queue: Job[] = [];
	private active?: Job;
	private timer?: ReturnType<typeof setTimeout>;

	private publish() {
		const next = this.queue[0];
		if (this.active !== next) {
			clearTimeout(this.timer);
			this.active = next;
			if (next)
				this.timer = setTimeout(() => {
					if (this.active === next) this.reply(next.tab, next.request.id, "Pi did not respond in time.", true);
				}, 190_000);
		}
		for (const [tab, send] of this.tabs) {
			const lines = this.windows.get(tab);
			send(
				this.invitation
					? {
							...this.invitation,
							opted: !!lines,
							optedCount: this.windows.size,
							lines: lines ?? [],
							pending: this.queue.length,
							...(next?.tab === tab ? { request: next.request } : {}),
						}
					: null,
			);
		}
	}
	join(tab: string, send: (voice: Voice | null) => void) {
		this.tabs.set(tab, send);
		this.publish();
	}
	leave(tab: string) {
		this.tabs.delete(tab);
		this.withdraw(tab);
	}
	withdraw(tab: string) {
		if (this.invitation?.host === tab) {
			this.invitation = undefined;
			this.windows.clear();
			this.queue = [];
			this.publish();
		} else this.optIn(tab, false);
	}
	invite(host: string, session: SessionId, name: string) {
		if (this.invitation) throw forbidden("Pi is already in this room.");
		this.invitation = { id: uuidv7(), host, session, name: name.trim() || "Pi" };
		this.publish();
	}
	optIn(tab: string, enabled: boolean) {
		if (enabled === this.windows.has(tab)) return;
		if (enabled) this.windows.set(tab, []);
		else {
			this.windows.delete(tab);
			this.queue = this.queue.filter((job) => job.tab !== tab);
		}
		this.publish();
	}
	private append(line: VoiceLine) {
		for (const [tab, lines] of this.windows) this.windows.set(tab, [...lines.slice(-39), line]);
	}
	transcribe(tab: string, person: PersonId, name: string, text: string, ask: boolean) {
		const lines = this.windows.get(tab);
		if (!lines) throw forbidden("Opt in before sharing speech.");
		if (!text) return;
		const prompt = ask ? text : address.exec(text)?.[1]?.trim();
		const id = uuidv7();
		if (prompt) {
			if (this.queue.length >= 10) throw forbidden("Pi’s request queue is full. Try again later.");
			this.queue.push({ tab, request: { id, person, name, text: prompt, context: lines.slice(-10) } });
		}
		this.append({ id, at: Date.now(), kind: prompt ? "ask" : "speech", name, person, text });
		this.publish();
	}
	reply(tab: string, id: string, text: string, error: boolean) {
		if (this.active?.tab !== tab || this.active.request.id !== id)
			throw forbidden("This request is not yours or has ended.");
		this.queue.shift();
		this.append({
			id: uuidv7(),
			at: Date.now(),
			kind: error || !text ? "error" : "reply",
			name: "Pi",
			text: text || "Pi returned no answer.",
		});
		this.publish();
	}
}

export default defineFacet((host) => {
	const voices = new Map<string, VoiceRoom>();
	const inboxes = new Map<string, (signal: Signal) => void>();
	const rooms = new Map<string, Map<string, (signal: Signal) => void>>();
	serveDrafts(host, identity, rooms);
	serveGroups(host);
	const ice = iceConfig();
	host.serve(
		Party,
		({ tab, room }, principal, { person, name }, self) => {
			const id = identity(person, tab);
			const signal = self.events<Signal>();
			const together = self.events<Signal>();
			const voice = self.writable<Voice | null>(null);
			const accessKey = callerKey(principal);
			let consentChange = 0;
			const joined = (invitation?: string) => {
				const channel = voices.get(room);
				if (!channel?.tabs.has(id) || (invitation !== undefined && channel.invitation?.id !== invitation))
					throw forbidden("Join a room with an active Pi invitation.");
				return channel;
			};
			const check = async (session: SessionId, ctx: Ctx<PiRoamPrincipal>) => {
				const { answer } = await ctx.get(SessionAccess, { session, callerKey: accessKey });
				if (!answer.value?.ticks.includes("send"))
					throw forbidden("You need permission to send messages in this session.");
			};
			// Hold access while hosting or participating. Losing it (including session
			// archival) ends participation immediately; no polling or persistent state.
			const watching = self.writable<string | null>(null);
			let stop: AbortController | undefined;
			const update = (value: Voice | null) => {
				voice.set(value);
				const target = value && (value.opted || value.host === id) ? value.id : null;
				if (watching.value !== target) {
					stop?.abort();
					watching.set(target);
				}
			};
			self.on(watching, async ({ value }, ctx) => {
				const channel = voices.get(room);
				if (!value || watching.value !== value || channel?.invitation?.id !== value) return;
				const controller = new AbortController();
				stop = controller;
				try {
					const access = await ctx.get(SessionAccess, {
						session: channel.invitation.session,
						callerKey: accessKey,
					});
					await until(access.answer, (a) => !a?.ticks.includes("send"), withAbortSignal(controller.signal, ctx));
				} catch (error) {
					// Ending participation cancels the watch; this is not a routine failure.
					if (!controller.signal.aborted && !ctx.abortSignal?.aborted) throw error;
				} finally {
					if (!controller.signal.aborted && !ctx.abortSignal?.aborted && channel.invitation?.id === value)
						channel.withdraw(id);
				}
			});
			const key = room + id;
			self.open(
				async () => {
					const receive = (value: Signal) => signal.emit(value);
					inboxes.set(key, receive);
					if (room) {
						const channel = rooms.get(room) ?? new Map<string, (signal: Signal) => void>();
						channel.set(id, (value) => together.emit(value));
						rooms.set(room, channel);
						const group = voices.get(room) ?? new VoiceRoom();
						voices.set(room, group);
						group.join(id, update);
					}
					return receive;
				},
				(receive) => {
					if (inboxes.get(key) === receive) {
						inboxes.delete(key);
						stop?.abort();
						const group = voices.get(room);
						group?.leave(id);
						if (!group?.tabs.size) voices.delete(room);
						const channel = rooms.get(room);
						channel?.delete(id);
						if (!channel?.size) rooms.delete(room);
					}
				},
			);
			const members = self.derive([host.references(Party)], ([held]) =>
				held.flatMap(({ params, principal }) => {
					if (principal?.kind !== "person") return [];
					return [
						{
							id: identity(principal.person, params.tab),
							name: principal.name,
							person: principal.person,
							room: params.room,
						},
					];
				}),
			);
			return {
				id: constant(id),
				members,
				signal,
				together,
				voice: self.derive([voice], ([value]) => value),
				speech: async ({ invitation }, ctx) => {
					const session = joined(invitation).invitation!.session;
					if (!voice.value?.opted) throw forbidden("Join Pi voice before using speech.");
					await check(session, ctx);
					if (!voice.value?.opted || voice.value.id !== invitation) throw forbidden("Voice ended.");
					return speechUrl({ session }, ctx);
				},
				invite: async ({ session, name }, ctx) => {
					joined();
					await check(session, ctx);
					ctx.abortSignal?.throwIfAborted();
					joined().invite(id, session, name);
					return null;
				},
				dismiss: async ({ invitation }) => {
					const channel = joined(invitation);
					if (channel.invitation?.host !== id) throw forbidden("Only the tab that invited Pi can dismiss it.");
					channel.withdraw(id);
					return null;
				},
				optIn: async ({ invitation, enabled }, ctx) => {
					const channel = joined(invitation);
					// A newer opt-out must beat a consent check still in flight.
					const change = ++consentChange;
					if (enabled) await check(channel.invitation!.session, ctx);
					if (change !== consentChange) return null;
					ctx.abortSignal?.throwIfAborted();
					joined(invitation).optIn(id, enabled);
					return null;
				},
				transcribe: async ({ invitation, text, ask }) => {
					joined(invitation).transcribe(id, person, name, text.trim(), ask);
					return null;
				},
				reply: async ({ invitation, id: request, text, error }) => {
					joined(invitation).reply(id, request, text.trim(), error);
					return null;
				},
				broadcast: async ({ data }) => {
					const channel = rooms.get(room);
					if (room && channel?.has(id))
						for (const [other, emit] of channel) if (other !== id) emit({ from: id, data });
					return null;
				},
				send: async ({ to, data }) => {
					if (room && to !== id && /^[a-f0-9]{64}$/.test(to)) inboxes.get(room + to)?.({ from: id, data });
					return null;
				},
				media: async () => {
					if (!room) return {};
					const {
						PI_PARTY_LIVEKIT_URL: url,
						PI_PARTY_LIVEKIT_API_KEY: apiKey,
						PI_PARTY_LIVEKIT_API_SECRET: secret,
					} = process.env;
					if (!url || !apiKey || !secret) return ice;
					const token = new AccessToken(apiKey, secret, { identity: id, name, ttl: 600 });
					token.addGrant({ roomJoin: true, room: `pi-party:${room}`, canPublish: true, canSubscribe: true });
					return { livekit: { url, token: await token.toJwt() } };
				},
			};
		},
		{
			admit: (_params, p) =>
				constant(p.kind === "person" ? allow({ person: p.person, name: p.name }) : deny("Pi Party: people only")),
		},
	);
});
