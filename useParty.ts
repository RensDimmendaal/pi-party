import { type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import { PageConnection, useAction, useEvents, useHeld, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Media, Party, type Signal } from "./contract.ts";

export function useParty(room: string, receive: (from: string, data: string) => void) {
	const [tab] = useState(() => uuidv7());
	const hold = useHeld(Party, { tab, room }, ["id", "members", "voice"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const connected = useRegistry(PageConnection) === "connected";
	const plain = connected ? held?.plain : undefined;
	const { overlap } = useAction(plain);
	const voice = plain ? (held?.data.voice ?? undefined) : undefined;
	const invitation = voice?.id;
	const { overlap: act, error: voiceError } = useAction(plain);
	const voiceActions = useMemo(
		() => ({
			async speech() {
				if (!plain || !invitation) throw new Error("No Pi voice invitation.");
				const result = await act((ctx) => plain.speech({ invitation }, ctx));
				if (result.kind !== "done") throw new Error(result.error);
				return result.value.url;
			},
			invite(session: SessionId, name: string) {
				if (plain) void act((ctx) => plain.invite({ session, name: name.slice(0, 256) }, ctx));
			},
			dismiss() {
				if (plain && invitation) void act((ctx) => plain.dismiss({ invitation }, ctx));
			},
			optIn(enabled: boolean) {
				if (plain && invitation) void act((ctx) => plain.optIn({ invitation, enabled }, ctx));
			},
			transcribe(text: string, ask = false) {
				if (plain && invitation) void act((ctx) => plain.transcribe({ invitation, text, ask }, ctx));
			},
			reply(id: string, text: string, error = false) {
				if (plain && invitation)
					void act((ctx) => plain.reply({ invitation, id, text: text.slice(0, 8000), error }, ctx));
			},
		}),
		[plain, invitation, act],
	);
	const listeners = useRef(new Set<(s: Signal) => void>());
	useEvents(plain?.together, ({ value }) => {
		for (const fn of listeners.current) fn(value);
	});
	const listen = useCallback((fn: (s: Signal) => void) => {
		listeners.current.add(fn);
		return () => {
			listeners.current.delete(fn);
		};
	}, []);
	const broadcast = useCallback(
		(data: string) => {
			if (room && plain && data.length <= 4096) void overlap((ctx) => plain.broadcast({ data }, ctx));
		},
		[plain, room, overlap],
	);
	const current = useRef<(to: string, data: string) => void>(undefined);
	useLayoutEffect(() => {
		current.current = (to, data) => {
			if (room && plain) void overlap((ctx) => plain.send({ to, data }, ctx));
		};
		return () => {
			current.current = undefined;
		};
	}, [plain, room, overlap]);
	const send = useCallback((to: string, data: string) => current.current?.(to, data), []);
	const [config, setConfig] = useState<{ owner: typeof plain; media: Media }>();
	useEffect(() => {
		if (!plain || !room) {
			setConfig(undefined);
			return;
		}
		let left = false;
		void overlap((ctx) => plain.media(ctx)).then((result) => {
			if (!left && result.kind === "done") setConfig({ owner: plain, media: result.value });
		});
		return () => {
			left = true;
		};
	}, [plain, room, overlap]);
	const media = plain && config?.owner === plain ? config.media : undefined;
	// A peer may send its offer while media() is still in flight. Drain the
	// bounded inbox after the consumer's effects have created the mesh.
	const inbox = useMemo(() => ({ owner: plain, pending: [] as Signal[], started: false }), [plain]);
	useEvents(plain?.signal, ({ value }) => {
		if (!inbox.owner || !room || media?.livekit) return;
		if (inbox.started) receive(value.from, value.data);
		else if (inbox.pending.length < 64) inbox.pending.push(value);
	});
	const receiveRef = useRef(receive);
	useLayoutEffect(() => {
		receiveRef.current = receive;
	}, [receive]);
	const drain = useCallback(() => {
		if (!inbox.owner) return;
		inbox.started = true;
		for (const signal of inbox.pending.splice(0)) receiveRef.current(signal.from, signal.data);
	}, [inbox]);
	return {
		tab,
		voice,
		voiceError,
		...voiceActions,
		id: held?.data.id ?? "",
		members: held?.data.members ?? [],
		send,
		listen,
		broadcast,
		drain,
		ready: !!plain && (!room || !!media),
		livekit: media?.livekit,
		iceServers: media?.iceServers,
	};
}
