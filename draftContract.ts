import { method, obj, Server, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { piPartyPlugin } from "./plugin.ts";

const preview = str({ max: 1200 });
const Draft = obj({ from: str(), text: preview });
export type Draft = Static<typeof Draft>;
export const Drafts = piPartyPlugin.remote(
	"drafts",
	{
		version: 1,
		params: {
			session: SessionId,
			thread: str({ min: 1, max: 256 }),
			room: str({ min: 1, max: 128 }),
			tab: str({ min: 1, max: 64 }),
		},
		hostAddress: () => Server(),
		admission: obj({ id: str() }),
		state: {},
		events: { changed: Draft },
		methods: { publish: method(obj({ text: preview })) },
	},
	{ linger: false },
);
