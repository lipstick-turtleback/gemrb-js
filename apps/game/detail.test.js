// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { bindDetail } from "./detail.js";

/** The page with the three switches, and what the browser has kept. */
function open(t, stored = {}, search = "") {
	const real = ["document", "localStorage"].map((name) => [
		name,
		Object.getOwnPropertyDescriptor(globalThis, name),
	]);
	t.after(() => {
		for (const [name, old] of real)
			if (old) Object.defineProperty(globalThis, name, old);
			else delete globalThis[name];
	});
	const page = {
		"sharp-text": Object.assign(new EventTarget(), { checked: false }),
		"fine-art": Object.assign(new EventTarget(), { checked: false }),
		"fine-creatures": Object.assign(new EventTarget(), { checked: false }),
	};
	globalThis.document = { getElementById: (id) => page[id] ?? null };
	globalThis.localStorage = {
		getItem: (key) => stored[key] ?? null,
		setItem: (key, value) => {
			stored[key] = value;
		},
	};
	const seen = [];
	const detail = bindDetail(new URLSearchParams(search), () =>
		seen.push([detail.sharp, detail.art, detail.density]),
	);
	const click = (id) => {
		page[id].checked = !page[id].checked;
		page[id].dispatchEvent(new Event("change"));
	};
	return { detail, seen, click, stored };
}
const state = ({ sharp, art, density }) => [sharp, art, density];

test("each switch works alone and at once, and either asks for the denser picture", (t) => {
	const { detail, seen, click, stored } = open(t);
	assert.deepEqual(state(detail), [false, false, 1]);
	assert.deepEqual(seen, [], "nothing changed yet");
	for (const id of ["fine-art", "sharp-text", "fine-art", "sharp-text"]) click(id);
	assert.deepEqual(seen, [
		[false, true, 2],
		[true, true, 2],
		[true, false, 2],
		[false, false, 1],
	]);
	assert.deepEqual(stored, { "grb.fineIcons": "0", "grb.sharpText": "0" });
});

test("the address wins", (t) => {
	const kept = { "grb.sharpText": "1", "grb.fineIcons": "1" };
	assert.deepEqual(state(open(t, { ...kept }).detail), [true, true, 2]);
	assert.deepEqual(state(open(t, { ...kept }, "density=1").detail), [false, false, 1]);
	assert.deepEqual(state(open(t, {}, "density=2").detail), [true, false, 2]);
	assert.deepEqual(state(open(t, {}, "density=1&fineart=1").detail), [false, true, 2]);
});

test("creatures have a switch of their own", (t) => {
	const { detail, click, stored } = open(t);
	assert.equal(detail.creatures, false);
	click("fine-creatures");
	assert.deepEqual([detail.creatures, ...state(detail)], [true, false, false, 2]);
	assert.deepEqual(stored, { "grb.fineCreatures": "1" });
	assert.equal(open(t, { "grb.fineCreatures": "1" }, "density=1").detail.creatures, false);
	assert.equal(open(t, {}, "density=1&finecreatures=1").detail.density, 2);
});
