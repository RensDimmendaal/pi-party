import { type FacetHost, forbidden, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { DirectoryLinks, PartyGroup } from "./contract.ts";
import { piPartyPlugin } from "./plugin.ts";

const links = piPartyPlugin.thingValue(PartyGroup, "links", { version: 1, schema: DirectoryLinks, empty: [] });
export function serveGroups(host: FacetHost<PiRoamPrincipal>) {
	thingServer(host, PartyGroup, {
		values: [links],
		implement: ({ thing, self }) => {
			const directory = links.at(self, thing);
			return {
				channels: () => directory.value,
				attach: (link, ctx) =>
					directory.update((rows) => {
						if (rows.some((r) => r.session === link.session)) throw forbidden("Already in this group.");
						if (rows.length >= 1000) throw forbidden("Group is full.");
						if (link.parent ? !rows.some((r) => r.session === link.parent) : link.entry !== undefined)
							throw forbidden("Parent channel not found.");
						return [...rows, link];
					}, ctx),
				detach: ({ session }, ctx) =>
					directory.update((rows) => {
						if (rows.some((r) => r.parent === session))
							throw forbidden("Remove its threads and subchannels first.");
						return rows.filter((r) => r.session !== session);
					}, ctx),
			};
		},
	});
}
