import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { Channels } from "../Channels.tsx";

it("creates shared Pi channels, sends to people, links a thread and a subchannel", async () => {
	const page = await componentPage({ as: "owner", address: async (world) => `/w/${world.pi}` });
	page.render(<Channels close={() => {}} />);
	const click = async (name: string) =>
		page.user.click(await page.screen.findByRole("button", { name }, { timeout: 5000 }));
	async function create(button: string, name: string) {
		await click(button);
		await page.user.type(await page.screen.findByLabelText("Channel or thread name"), name);
		await click("Create");
	}
	await create("New channel", "general");
	await page.user.type(await page.screen.findByLabelText("Message channel", {}, { timeout: 7000 }), "Hello everyone");
	await click("Send to people");
	await page.screen.findByText("Hello everyone", { selector: "article div" }, { timeout: 5000 });
	await create("Start thread", "discussion");
	await click("← #general");
	await create("New subchannel", "design");
	await page.screen.findByText("#general/design", { selector: "b" });
	await page.user.type(await page.screen.findByLabelText("Message channel"), "@Pi hello");
	await page.screen.findByRole("button", { name: "Send to Pi" });
});
