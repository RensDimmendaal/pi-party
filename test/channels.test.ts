import assert from "node:assert/strict";
import { it } from "node:test";
import { destination, newName, pathOf } from "../channels.ts";

it("keeps people chat separate from explicit requests to Pi", () => {
	for (const text of ["@Piper", "ask @Pi", "a regular note"]) assert.equal(destination(text, false), "people");
	for (const text of ["@Pi", " @pi, please help", "@Pi do this"]) assert.equal(destination(text, false), "agent");
	assert.equal(destination("please help", true), "agent");
});
it("groups session names and keeps thread origins distinct", () => {
	const name = newName("#team", undefined, "team plans");
	assert.equal(name, "#team/team-plans");
	assert.equal(pathOf(name)?.parent, "#team");
	assert.equal(pathOf(newName(name, 5, "topic"))?.parent, name);
	assert.notEqual(newName(name, 5, "topic"), newName(name, 8, "topic"));
	assert.equal(pathOf("regular session"), undefined);
	assert.equal(newName("", undefined, "bad/name"), "");
});
