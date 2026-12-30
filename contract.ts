import {
	arr,
	bool,
	editor,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	PersonId,
	Server,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { piPartyPlugin } from "./plugin.ts";

const Member = obj({ id: str(), name: str(), person: PersonId, room: str() });
const Data = str({ max: 128 * 1024 });
const Signal = obj({ from: str(), data: Data });
export type Signal = Static<typeof Signal>;
const IceServer = obj({ urls: union([str(), arr(str())]), username: opt(str()), credential: opt(str()) });
export const Media = obj({
	livekit: opt(obj({ url: str(), token: str() })),
	iceServers: opt(arr(IceServer)),
});
export type Media = Static<typeof Media>;

const VoiceLine = obj({
	id: str(),
	at: int(),
	kind: oneOf("speech", "ask", "reply", "error"),
	name: str(),
	person: opt(PersonId),
	text: str(),
});
export type VoiceLine = Static<typeof VoiceLine>;
const VoiceRequest = obj({ id: str(), person: PersonId, name: str(), text: str(), context: arr(VoiceLine) });
export type VoiceRequest = Static<typeof VoiceRequest>;
const Voice = obj({
	id: str(),
	host: str(),
	session: SessionId,
	name: str(),
	opted: bool(),
	optedCount: int(),
	lines: arr(VoiceLine),
	pending: int(),
	request: opt(VoiceRequest),
});
export type Voice = Static<typeof Voice>;
const invitation = str({ max: 64 });

// Holding this object is presence. Don't keep the old room alive after a switch.
export const Party = piPartyPlugin.remote(
	"party",
	{
		version: 3,
		params: { tab: str({ min: 1, max: 64 }), room: str({ max: 128 }) },
		hostAddress: () => Server(),
		admission: obj({ person: PersonId, name: str() }),
		state: { id: str(), members: arr(Member), voice: union([Voice, nul()]) },
		events: { signal: Signal, together: Signal },
		methods: {
			speech: method(obj({ invitation }), obj({ url: str() })),
			invite: method(obj({ session: str<SessionId>({ min: 1, max: 128 }), name: str({ max: 256 }) })),
			dismiss: method(obj({ invitation })),
			optIn: method(obj({ invitation, enabled: bool() })),
			transcribe: method(obj({ invitation, text: str({ max: 2000 }), ask: bool() })),
			reply: method(obj({ invitation, id: str({ max: 64 }), text: str({ max: 8000 }), error: bool() })),
			broadcast: method(obj({ data: str({ max: 4096 }) })),
			send: method(obj({ to: str({ max: 64 }), data: Data })),
			// Credentials go only to the calling tab, never in presence or events.
			media: method(undefined, Media),
		},
	},
	{ linger: false },
);

export const partyWords = piPartyPlugin.messages({
	en: { app: "Pi Party", group: "Party group", read: "View channels", edit: "Organize channels" },
});
export const PartyApp = piPartyPlugin.app("app");
export const PartyView = piPartyPlugin.view("group");
export const ChannelLink = obj({ session: SessionId, parent: opt(SessionId), entry: opt(int({ min: 0 })) });
export type ChannelLink = Static<typeof ChannelLink>;
export const DirectoryLinks = arr(ChannelLink, { max: 1000 });
export const PartyGroup = piPartyPlugin.thing("group", {
	version: 1,
	make: { atLeast: editor },
	input: obj({}),
	state: { channels: DirectoryLinks },
	methods: { attach: method(ChannelLink), detach: method(obj({ session: SessionId })) },
	ticks: {
		read: { atLeast: viewer, label: partyWords.message("read"), gives: ["channels"] },
		edit: { atLeast: editor, label: partyWords.message("edit"), gives: ["read", "attach", "detach"] },
	},
});
