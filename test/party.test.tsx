import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { useCall } from "../media.ts";

function Root() {
	const Frame = useRegistry(PageRoot);
	return Frame ? <Frame /> : null;
}
it("opens Party, joins silently, stops media on leave", async () => {
	const page = await componentPage({ as: "participant" });
	page.render(<Root />);
	const canvas = document.createElement("canvas");
	canvas.width = 320;
	canvas.height = 180;
	const camera = canvas.captureStream(5);
	let requested = 0;
	Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
		value: async () => {
			requested++;
			return camera;
		},
		configurable: true,
	});
	const click = async (name: string) => {
		const button = await page.screen.findByRole("button", { name }, { timeout: 6000 });
		await waitFor(() => assert.ok(!button.hasAttribute("disabled")));
		await page.user.click(button);
	};
	await click("Pi Party");
	await page.user.click(await page.screen.findByRole("checkbox", { name: /Different networks/ }));
	await click("Join Studio");
	await page.loaded();
	assert.equal(requested, 0);
	await click("Room menu");
	await page.screen.findByText(/Direct WebRTC · Cloudflare STUN/);
	await click("Room menu");
	await click("Start camera");
	await waitFor(() => assert.ok(document.querySelector("video")));
	assert.equal(requested, 1);
	await click("Deafen");
	await click("Toggle tiles");
	page.render(<Root key="update" />);
	await waitFor(() => assert.equal(camera.getVideoTracks()[0].readyState, "ended"));
	await click("Room menu");
	await page.screen.findByText(/Direct WebRTC · Cloudflare STUN/);
	await page.screen.findByRole("button", { name: "In Studio" });
	for (const name of ["Deafen", "Toggle tiles"])
		assert.equal(page.screen.getByRole("button", { name }).getAttribute("aria-pressed"), "true");
	assert.equal(requested, 1);
	await click("Leave room");
	page.render(null);
	await waitFor(() => assert.equal(page.screen.queryByRole("button", { name: "Pi Party" }), null));
	page.render(<Root key="after-leave" />);
	await click("Pi Party");
	await page.screen.findByRole("button", { name: "Join Studio" });
});

function Guest({ label }: { label: string }) {
	const call = useCall("Pair");
	const peer = call.peers.find((m) => m.id !== call.party.id);
	const other = peer && call.feeds[peer.id];
	return (
		<button
			type="button"
			disabled={!call.party.ready}
			data-cam={other?.cam?.readyState}
			data-mic={other?.mic?.readyState}
			data-conn={peer && call.states[peer.id]}
			onClick={() => {
				void call.toggle("mic");
				void call.toggle("cam");
			}}
		>
			{label}
		</button>
	);
}
it("two tabs negotiate through Pi and exchange microphone and camera tracks", async () => {
	const page = await componentPage({ as: "participant" });
	const audio = new AudioContext();
	const osc = audio.createOscillator();
	const dest = audio.createMediaStreamDestination();
	osc.connect(dest);
	osc.start();
	const canvas = document.createElement("canvas");
	canvas.width = 320;
	canvas.height = 180;
	const paint = setInterval(() => canvas.getContext("2d")?.fillRect(0, 0, 40, 40), 60);
	Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
		value: async (c: MediaStreamConstraints) => (c.audio ? dest.stream.clone() : canvas.captureStream(10)),
		configurable: true,
	});
	try {
		page.render(
			<>
				<Guest label="A" />
				<Guest label="B" />
			</>,
		);
		const a = await page.screen.findByText("A");
		const b = await page.screen.findByText("B");
		await waitFor(() => assert.equal(a.dataset.conn, "connected"), { timeout: 20000 });
		await page.user.click(a);
		await page.user.click(b);
		await waitFor(
			() => {
				for (const button of [a, b]) {
					assert.equal(button.dataset.cam, "live");
					assert.equal(button.dataset.mic, "live");
				}
			},
			{ timeout: 5000 },
		);
	} finally {
		clearInterval(paint);
		osc.stop();
		await audio.close();
	}
});

import { within } from "@testing-library/dom";
import { allowed, Together } from "../Together.tsx";
import { useParty } from "../useParty.ts";

function Companion({ label }: { label: string }) {
	const party = useParty("Together", () => {});
	return (
		<section aria-label={label}>{party.ready && <Together room="Together" party={party} close={() => {}} />}</section>
	);
}
it("shares cursor and place only on opt-in, invites, follows and exits", async () => {
	const page = await componentPage({
		as: "participant",
		address: (world) => `/w/${world.pi}/${world.team}?app=pi.coding.app`,
	});
	assert.equal(allowed("//other.example"), false);
	assert.equal(allowed("/w/test?modal=secret"), false);
	assert.ok(allowed("/w/team/123?app=pi.coding.app"));
	page.render(
		<>
			<div data-party-ui="" data-party-app="">
				<span>Channel content</span>
				<Companion label="Alice" />
			</div>
			<Companion label="Bob" />
		</>,
	);
	const a = within(await page.screen.findByLabelText("Alice"));
	const b = within(await page.screen.findByLabelText("Bob"));
	await b.findByText("Not sharing");
	assert.equal(b.queryByText("Follow"), null);
	await page.user.click(await a.findByLabelText("Share my location & cursor"));
	await b.findByText("Jump");
	await b.findByText("Team");
	await page.user.click(await a.findByText("Gather here"));
	await page.screen.findByText(/invites you to/);
	await page.user.click(await page.screen.findByText("Join"));
	page.screen
		.getByText("Channel content")
		.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 105, clientY: 150 }));
	await waitFor(() => assert.ok(document.querySelector('[style*="translate3d"]')));
	await page.user.click(await b.findByText("Follow"));
	await page.screen.findByText("Stop · Esc");
	window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
	await waitFor(() => assert.equal(page.screen.queryByText("Stop · Esc"), null));
	await page.user.click(await a.findByLabelText("Share my location & cursor"));
	await b.findByText("Not sharing");
});

function Driver({ path }: { path: string }) {
	const party = useParty("Together", () => {});
	const send = (msg: object) => party.broadcast(JSON.stringify(msg));
	return (
		<>
			<button type="button" onClick={() => send({ type: "place", sharing: true, title: "Project", path })}>
				Show project
			</button>
			<button type="button" onClick={() => send({ type: "place", sharing: true, title: "", path: "" })}>
				Pause
			</button>
			<button type="button" onClick={() => send({ type: "scroll", path, row: "middle", ratio: 0.25, offset: 0.5 })}>
				Scroll leader
			</button>
		</>
	);
}
it("follows a different route, survives clicks and temporary pauses, aligns a transcript row", async () => {
	const page = await componentPage({ as: "participant" });
	const path = `/w/${page.pi}/${page.team}?app=pi.coding.app`;
	page.render(
		<>
			<Driver path={path} />
			<Companion label="Follower" />
			<div data-transcript-scroller="" style={{ height: 100, overflow: "auto" }}>
				<div style={{ height: 100 }} />
				<div data-row-key="middle" style={{ height: 200 }} />
				<div style={{ height: 500 }} />
			</div>
		</>,
	);
	await page.screen.findByText("Not sharing");
	const press = async (name: string) => page.user.click(await page.screen.findByText(name));
	await press("Show project");
	await press("Follow");
	await waitFor(() => assert.ok(page.moves.some((m) => m.to === path)));
	await press("Pause");
	await page.screen.findByText(/Paused on this page/);
	await press("Show project");
	await press("Scroll leader");
	await waitFor(() => assert.equal(document.querySelector("[data-transcript-scroller]")?.scrollTop, 200));
	window.dispatchEvent(new WheelEvent("wheel"));
	await page.screen.findByText("Stop · Esc");
	await press("Stop · Esc");
	await waitFor(() => assert.equal(page.screen.queryByText("Stop · Esc"), null));
});

import { useState } from "react";
import { Ink } from "../Ink.tsx";

function Artist({ draw }: { draw: boolean }) {
	const party = useParty("Ink", () => {});
	const [active, setActive] = useState(draw);
	return party.ready && party.members.filter((m) => m.room === "Ink").length === 2 ? (
		<Ink person="artist" party={party} room="Ink" active={active} stop={setActive} />
	) : null;
}
it("sends a translucent blue line to a passive teammate, releases input on Escape, then fades both canvases", async () => {
	const page = await componentPage({ as: "participant" });
	page.render(
		<>
			<Artist draw />
			<Artist draw={false} />
		</>,
	);
	const blue = await page.screen.findByLabelText("Blue pen");
	blue.click();
	await waitFor(() => assert.equal(blue.getAttribute("aria-pressed"), "true"));
	await page.loaded();
	const [local, remote] = (await page.screen.findAllByLabelText("Room annotations")) as HTMLCanvasElement[];
	await waitFor(() => assert.equal(local.dataset.partyPen, "on"));
	for (const [type, x] of [
		["pointerdown", 80],
		["pointermove", 110],
		["pointerup", 160],
	] as const)
		local.dispatchEvent(new PointerEvent(type, { button: 0, pointerId: 4, clientX: x, clientY: 100, bubbles: true }));
	await waitFor(
		() => {
			for (const el of [local, remote]) {
				const scale = el.width / innerWidth;
				const [r, g, b, a] = el.getContext("2d")!.getImageData(110 * scale, 100 * scale, 1, 1).data;
				assert.ok(Math.abs(r - 39) <= 2 && Math.abs(g - 133) <= 2 && b >= 253 && Math.abs(a - 184) <= 2);
			}
		},
		{ timeout: 2500 },
	);
	window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
	await waitFor(() => assert.equal(local.dataset.partyPen, "off"));
	await waitFor(
		() => {
			assert.equal(local.width, 1);
			assert.equal(remote.width, 1);
		},
		{ timeout: 7200 },
	);
});

import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";

it("previews active shared thread typing outside the editor and clears it on stop", async () => {
	const page = await componentPage({ as: "owner" });
	const session = await page.things.makeWorkspace({
		kind: SessionWorkspace.name,
		workspace: page.team,
		name: "Typing",
		input: {},
		by: { kind: "person", person: page.person },
	});
	page.render(
		<>
			<Companion label="Alice" />
			<Companion label="Bob" />
			<div data-coding-session={session}>
				<section data-transcript="main" />
				<div data-main-foot="">
					<div data-composer="">
						<div data-message="" contentEditable="true" />
					</div>
				</div>
			</div>
		</>,
	);
	const a = within(await page.screen.findByLabelText("Alice"));
	const share = await a.findByLabelText("Share my location & cursor");
	await page.loaded();
	const editor = document.querySelector<HTMLElement>("[data-message]")!;
	editor.innerText = "private";
	editor.dispatchEvent(new InputEvent("input", { bubbles: true }));
	await page.user.click(share);
	await page.loaded();
	assert.equal(page.screen.queryByLabelText("Party drafts"), null);
	editor.focus();
	editor.innerText = "work in progress";
	editor.dispatchEvent(new InputEvent("input", { bubbles: true }));
	const preview = await page.screen.findByLabelText("Party drafts", {}, { timeout: 3000 });
	assert.ok(preview.textContent?.includes("work in progress"));
	assert.ok(preview.textContent?.includes(page.name));
	assert.ok(!editor.contains(preview));
	assert.equal(document.activeElement, editor);
	await page.user.click(share);
	await waitFor(() => assert.equal(page.screen.queryByLabelText("Party drafts"), null));
	assert.equal(editor.innerText, "work in progress");
});

it("resumes only opted-in active mic, camera and cursor across updates and forgets them on leave", async () => {
	const page = await componentPage({ as: "participant" });
	const audio = new AudioContext();
	const dest = audio.createMediaStreamDestination();
	const canvas = document.createElement("canvas");
	let requests = 0;
	Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
		configurable: true,
		value: async (c: MediaStreamConstraints) => {
			requests++;
			return c.audio ? dest.stream.clone() : canvas.captureStream(5);
		},
	});
	const click = async (name: string) => {
		const b = await page.screen.findByRole("button", { name }, { timeout: 5000 });
		await waitFor(() => assert.ok(!b.hasAttribute("disabled")));
		await page.user.click(b);
	};
	async function reload(key: string) {
		page.render(null);
		await waitFor(() => assert.equal(page.screen.queryByRole("button", { name: "Pi Party" }), null));
		page.render(<Root key={key} />);
		await page.loaded();
	}
	try {
		page.render(<Root />);
		await click("Pi Party");
		await click("Join Studio");
		await click("Unmute");
		await click("Start camera");
		await click("Room menu");
		await page.user.click(await page.screen.findByLabelText("Share my location & cursor"));
		await page.user.click(await page.screen.findByLabelText(/Resume sharing after updates/));
		await reload("second");
		await page.screen.findByRole("button", { name: "Stop camera" });
		await click("Mute");
		await click("Room menu");
		assert.ok(((await page.screen.findByLabelText("Share my location & cursor")) as HTMLInputElement).checked);
		assert.equal(requests, 4);
		await page.user.click(await page.screen.findByLabelText("Share my location & cursor"));
		await reload("third");
		await page.screen.findByRole("button", { name: "Stop camera" });
		await page.screen.findByRole("button", { name: "Unmute" });
		assert.equal(requests, 5);
		await click("Room menu");
		assert.ok(!((await page.screen.findByLabelText("Share my location & cursor")) as HTMLInputElement).checked);
		await click("Leave room");
		await click("Join Studio");
		await page.loaded();
		assert.equal(requests, 5);
	} finally {
		await audio.close();
	}
});
