import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { PartyApp } from "../contract.ts";

function Root() {
	const Frame = useRegistry(PageRoot);
	return Frame ? <Frame /> : null;
}
it("opens Party as an app and creates a group with linked chats and nested threads", async () => {
	const page = await componentPage({ as: "owner", address: async (world) => `/w/${world.pi}?app=${PartyApp}` });
	page.render(<Root />);
	const click = async (name: string) =>
		page.user.click(await page.screen.findByRole("button", { name }, { timeout: 5000 }));
	const type = async (label: string, text: string) =>
		page.user.type(await page.screen.findByLabelText(label, {}, { timeout: 5000 }), text);
	await type("Group name", "Team space");
	await click("Create group");
	await click("Add channel");
	await type("Channel or thread name", "lounge");
	await click("Create");
	await type("Message channel", "How is it going?");
	await click("Send to people");
	await click("Start thread");
	await type("Channel or thread name", "Updates");
	await click("Create");
	await page.screen.findByText("#Updates", { selector: "b" }, { timeout: 5000 });
	await click("New subchannel");
	await type("Channel or thread name", "More");
	await click("Create");
	await page.screen.findByText("#More", { selector: "b" }, { timeout: 5000 });
	await click("Unlink chat");
	await click("Unlink");
	await page.screen.findByText("#lounge", { selector: "b" }, { timeout: 5000 });
});
