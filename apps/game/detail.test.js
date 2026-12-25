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
		"fine-windows": Object.assign(new EventTarget(), { checked: false }),
		"fine-icons": Object.assign(new EventTarget(), { checked: false }),
		"fine-frames": Object.assign(new EventTarget(), { checked: false }),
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
		seen.push([detail.sharp, detail.frames, detail.density]),
	);
	const click = (id) => {
		page[id].checked = !page[id].checked;
		page[id].dispatchEvent(new Event("change"));
	};
	return { detail, seen, click, stored };
}
const state = ({ sharp, frames, density }) => [sharp, frames, density];

test("each switch works alone and at once, and either asks for the denser picture", (t) => {
	const { detail, seen, click, stored } = open(t);
	assert.deepEqual(state(detail), [false, false, 1]);
	assert.deepEqual(seen, [], "nothing changed yet");
	for (const id of ["fine-frames", "sharp-text", "fine-frames", "sharp-text"]) click(id);
	assert.deepEqual(seen, [
		[false, true, 2],
		[true, true, 2],
		[true, false, 2],
		[false, false, 1],
	]);
	assert.deepEqual(stored, { "grb.fineFrames": "0", "grb.sharpText": "0" });
});

test("who had enlarged frames from the two old switches keeps them; the address wins", (t) => {
	const both = { "grb.sharpText": "1", "grb.softEdges": "1" };
	assert.deepEqual(state(open(t, { ...both }).detail), [true, true, 2]);
	assert.deepEqual(state(open(t, { "grb.softEdges": "1" }).detail), [false, false, 1]);
	assert.deepEqual(state(open(t, { ...both, "grb.fineFrames": "0" }).detail), [true, false, 2]);
	assert.deepEqual(state(open(t, { ...both }, "density=1").detail), [false, false, 1]);
	assert.deepEqual(state(open(t, {}, "density=2").detail), [true, false, 2]);
	assert.deepEqual(state(open(t, {}, "density=1&fineframes=1").detail), [false, true, 2]);
});

test("the window art has a switch of its own", (t) => {
	const { detail, click, stored } = open(t);
	click("fine-windows");
	assert.deepEqual([detail.windows, ...state(detail)], [true, false, false, 2]);
	click("fine-windows");
	assert.deepEqual([detail.windows, detail.density], [false, 1]);
	assert.deepEqual(stored, { "grb.fineWindows": "0" });
	assert.equal(open(t, { "grb.fineWindows": "1" }, "density=1").detail.windows, false);
	assert.equal(open(t, {}, "density=1&finewindows=1").detail.density, 2);
});

test("so do the icons", (t) => {
	const { detail, click, stored } = open(t);
	assert.equal(detail.icons, false);
	click("fine-icons");
	assert.deepEqual(
		[detail.icons, detail.windows, ...state(detail)],
		[true, false, false, false, 2],
	);
	assert.deepEqual(stored, { "grb.fineIcons": "1" });
	assert.equal(open(t, { "grb.fineIcons": "1" }, "density=1").detail.icons, false);
	assert.equal(open(t, {}, "density=1&fineicons=1").detail.density, 2);
});
