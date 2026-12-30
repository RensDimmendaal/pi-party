import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { it } from "node:test";
import { chromium } from "playwright-core";
import type { Mesh } from "../mesh.ts";

declare const BrowserMesh: typeof Mesh;
const executablePath = process.env.CHROMIUM_BIN || chromium.executablePath();
it(
	"negotiates duplex media, recovers a missed offer and keeps camera live through screen toggles and rejoin",
	{ skip: !existsSync(executablePath) && "Set CHROMIUM_BIN for the WebRTC test" },
	async () => {
		const browser = await chromium.launch({ executablePath });
		try {
			const page = await browser.newPage();
			const source = stripTypeScriptTypes(readFileSync(new URL("../mesh.ts", import.meta.url), "utf8"));
			await page.addScriptTag({ content: source.replace("export class Mesh", "class BrowserMesh") });
			const result = await page.evaluate(async () => {
				const peers = new Map<string, Mesh>();
				const tracks = new Map<string, MediaStreamTrack>();
				const states = new Map<string, string>();
				let missed = false;
				function join(id: string) {
					const mesh = new BrowserMesh(
						id,
						(to, data) => {
							if (!missed && JSON.parse(data).type === "offer") {
								missed = true;
								return;
							}
							peers.get(to)?.receive(id, data);
						},
						(_, kind, t) => {
							if (t) tracks.set(id + kind, t);
							else tracks.delete(id + kind);
						},
						(_, state) => states.set(id, state),
					);
					peers.set(id, mesh);
					return mesh;
				}
				async function wait(check: () => boolean) {
					for (let i = 0; i < 400; i++) {
						if (check()) return;
						await new Promise((resolve) => setTimeout(resolve, 25));
					}
					throw new Error(`Timeout: ${JSON.stringify([...states])}, tracks: ${[...tracks.keys()]}`);
				}
				function video(width: number) {
					const c = document.createElement("canvas");
					c.width = width;
					const ctx = c.getContext("2d")!;
					setInterval(() => ctx.fillRect(0, 0, width, 100), 50);
					return c.captureStream(15).getVideoTracks()[0];
				}
				const a = join("a");
				const b = join("b");
				const cam = video(320);
				const screen = video(640);
				a.publish("cam", cam);
				a.publish("screen", screen);
				const audio = new AudioContext();
				const oscillator = audio.createOscillator();
				const destination = audio.createMediaStreamDestination();
				oscillator.connect(destination);
				oscillator.start();
				b.publish("mic", destination.stream.getAudioTracks()[0]);
				a.sync(["b"]);
				b.sync(["a"]);
				const live = (key: string) => tracks.get(key)?.muted === false;
				await wait(
					() =>
						states.get("a") === "connected" &&
						states.get("b") === "connected" &&
						live("bcam") &&
						live("bscreen") &&
						live("amic"),
				);
				// The answering peer initially negotiated this video slot without a device.
				b.publish("cam", video(240));
				await wait(() => live("acam"));
				const first = tracks.get("bcam");
				const distinct = first !== tracks.get("bscreen");
				a.publish("screen", null);
				await wait(() => !tracks.has("bscreen"));
				a.publish("screen", screen);
				await wait(() => live("bscreen"));
				const stable = tracks.get("bcam") === first;
				a.sync([]);
				b.sync([]);
				const cleared = tracks.size === 0;
				a.sync(["b"]);
				b.sync(["a"]);
				await wait(() => live("bcam") && live("bscreen") && live("amic"));
				a.close();
				b.close();
				return { missed, distinct, stable, cleared, remaining: tracks.size, local: cam.readyState };
			});
			assert.deepEqual(result, {
				missed: true,
				distinct: true,
				stable: true,
				cleared: true,
				remaining: 0,
				local: "live",
			});
		} finally {
			await browser.close();
		}
	},
);
