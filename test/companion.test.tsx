import assert from "node:assert/strict";
import { it } from "node:test";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { Companion } from "../Companion.tsx";
import { useParty } from "../useParty.ts";

function Talk() {
	const [issued, setIssued] = useState(false);
	const party = useParty("Talk", () => {});
	return party.ready ? (
		<>
			<button
				type="button"
				onClick={() =>
					void party.speech().then(
						(url) => setIssued(url.startsWith("/x/badlogic.voice/room/")),
						() => setIssued(false),
					)
				}
			>
				Check URL
			</button>
			{issued && <span>Issued</span>}
			<Companion party={party} audio={null} mic={null} deaf={false} collapse={() => {}} />
			{party.voice?.opted && (
				<button type="button" onClick={() => party.transcribe("An ordinary conversation.")}>
					Simulate speech
				</button>
			)}
		</>
	) : null;
}
it("invites a session, requires opt-in, shows speech and ends the invitation", async () => {
	const page = await componentPage({
		as: "owner",
		address: async (world, store) => {
			const session = await store.makeWorkspace({
				kind: SessionWorkspace.name,
				workspace: world.pi,
				name: "Team call",
				input: {},
				by: { kind: "person", person: world.person },
			});
			return `/w/${world.pi}/${session}?app=pi.coding.app`;
		},
	});
	page.render(<Talk />);
	const click = async (label: string) => page.user.click(await page.screen.findByText(label, {}, { timeout: 4500 }));
	await click("Invite Pi");
	await click("Invite this session’s Pi");
	await page.screen.findByText("Join & transcribe my mic");
	assert.equal(page.screen.queryByText("Simulate speech"), null);
	await click("Join & transcribe my mic");
	await click("Check URL");
	await page.screen.findByText("Issued");
	await click("Simulate speech");
	await page.screen.findByText("An ordinary conversation.");
	await click("End for everyone");
	await waitFor(() => assert.equal(page.screen.queryByText("An ordinary conversation."), null));
});
