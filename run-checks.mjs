// Chord must see Pi Roam's built-in contracts outside the installed plugin's root.

import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = await mkdtemp(join(tmpdir(), "party-check-"));
const cwd = join(root, "plugin");
try {
	for (const name of await readdir("."))
		if (name === "test" || /\.(tsx?|json|css)$/.test(name)) await cp(name, join(cwd, name), { recursive: true });
	await symlink(join(process.cwd(), "node_modules"), join(root, "node_modules"), "dir");
	function run(...args) {
		const r = spawnSync("npm", args, { cwd, stdio: "inherit" });
		if (r.status !== 0) throw new Error(`npm ${args[0]} failed`);
	}
	run("ci", "--omit=dev", "--legacy-peer-deps", "--ignore-scripts", "--prefer-offline", "--no-audit");
	run("run", process.argv[2] === "page" ? "test:page:direct" : "test:direct");
} finally {
	await rm(root, { recursive: true, force: true });
}
