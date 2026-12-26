// The switches for lines and circles.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { bindCreatureSwitches } from "./creature-switches.js";

test("a switch starts as the page has it, then as the player left it; the address wins", (t) => {
	const ids = ["outlines", "creature-circles"];
	const [outlines, circles] = ids;
	const start = (stored, search) => {
		const page = {};
		for (const id of ids)
			page[id] = Object.assign(new EventTarget(), { checked: id !== "creature-circles" });
		globalThis.document = { getElementById: (id) => page[id] };
		globalThis.localStorage = {
			getItem: (key) => stored[key] ?? null,
			setItem: (key, value) => {
				stored[key] = value;
			},
		};
		return { page, choice: bindCreatureSwitches(new URLSearchParams(search)) };
	};
	const real = ["document", "localStorage"].map((name) => [
		name,
		Object.getOwnPropertyDescriptor(globalThis, name),
	]);
	t.after(() => {
		for (const [name, old] of real)
			if (old) Object.defineProperty(globalThis, name, old);
			else delete globalThis[name];
	});
	const stored = {};
	const on = (page) => ids.filter((id) => page[id].checked);
	const { page, choice } = start(stored, "");
	assert.deepEqual(on(page), [outlines]);
	assert.deepEqual(stored, {}, "nothing is stored that nobody chose");
	page[outlines].checked = false;
	page[outlines].dispatchEvent(new Event("change"));
	assert.equal(choice.outline, false, "at once");
	assert.deepEqual(on(start(stored, "").page), []);
	assert.deepEqual(on(start(stored, "circles=1&outline=1").page), ids);
	const asked = start(stored, "");
	asked.choice.wantCircles();
	assert.equal(asked.choice.circles, true, "asked for in the game's own options");
	assert.equal(stored["grb.creatureCircles"], "1");
});
