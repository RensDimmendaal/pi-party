import { allow, constant, deny, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { type Draft, Drafts } from "./draftContract.ts";
// A Party room alone gives no access to drafts. Keep only subscriptions, never text.
export function serveDrafts(
	host: FacetHost<PiRoamPrincipal>,
	identity: (person: string, tab: string) => string,
	rooms: ReadonlyMap<string, { has(id: string): boolean }>,
) {
	const channels = new Map<string, Map<string, (draft: Draft) => void>>();
	host.serve(
		Drafts,
		({ session, thread, room }, _principal, { id }, self) => {
			const key = JSON.stringify([room, session, thread]);
			const changed = self.events<Draft>();
			const receive = (value: Draft) => changed.emit(value);
			function publish(text: string) {
				const peers = channels.get(key),
					active = rooms.get(room);
				if (!active?.has(id) || peers?.get(id) !== receive) return;
				for (const [peer, send] of peers) if (peer !== id && active.has(peer)) send({ from: id, text });
			}
			self.open(
				async () => {
					const peers = channels.get(key) ?? new Map<string, (draft: Draft) => void>();
					peers.set(id, receive);
					channels.set(key, peers);
					return peers;
				},
				(peers) => {
					if (peers.get(id) !== receive) return;
					peers.delete(id);
					if (!peers.size) channels.delete(key);
				},
			);
			return {
				changed,
				publish: async ({ text }) => {
					publish(text);
					return null;
				},
			};
		},
		{
			admit: ({ session, tab }, p, self) => {
				if (p.kind !== "person") return constant(deny("People only"));
				const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(p) });
				return self.derive([answer], ([access]) =>
					!access?.ticks.includes("read")
						? deny("Session access required")
						: allow({ id: identity(p.person, tab) }),
				);
			},
		},
	);
}
