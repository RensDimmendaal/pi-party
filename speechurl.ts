import { randomBytes } from "node:crypto";
import { type Ctx, forbidden, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";

// The installed badlogic.voice bridge checks and watches Send on this session.
// Its conversation segment is a room salt, not a chat lookup. Use a fresh
// 20-digit ConversationKey so no audio/config/cancel reaches another voice tab.
export async function speechUrl({ session }: { session: SessionId }, ctx: Ctx): Promise<{ url: string }> {
	const caller = ctx.principal as PiRoamPrincipal | undefined;
	if (caller?.kind !== "person" || !caller.signIn) throw forbidden("Pi Party speech needs a sign-in");
	if (!/^[A-Za-z0-9_-]{1,128}$/.test(session)) throw forbidden("Invalid session");
	const key = 10000000000000000000n + randomBytes(8).readBigUInt64BE();
	const path = `/x/badlogic.voice/room/${session}/${key}`;
	const signIns = await ctx.get(SignIns, {});
	return signIns.urlToken({ signIn: caller.signIn, path }, ctx);
}
