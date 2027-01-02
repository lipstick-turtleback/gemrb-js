// SPDX-License-Identifier: GPL-2.0-or-later
// POINTROWS-1: the rows of the pages where points are spent are even, and each stands on its buttons.
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { profileFor } from "@gemrb-js/game-profiles";
import { Label } from "../src/core/GUI/Label.js";
import { View } from "../src/core/GUI/View.js";
import { alignPointRows } from "../src/GUIScripts/CommonWindow.js";

test("POINTROWS-1: rows are even, columns straight, headings over their columns", () => {
	const controls = new Map();
	const add = (id, View_, x, y, w, h) =>
		controls.set(id, new View_(new Region(x, y, w, h), null, ""));
	// GUIREC 3: three rows of the Enhanced Edition's file, with their uneven steps
	for (const [row, y] of [262, 327, 386].entries()) {
		add(row * 2 + 1, View, 450, y, 45, 42);
		add(row * 2 + 2, View, 494, y, 46, 42);
		add(24 + row, Label, 37, [261, 318, 376][row], 260, 54);
		add(48 + row, View, row ? 430 : 432, [273, 338, 395][row], 16, 17);
	}
	add(36, Label, 454, 182, 48, 46);
	add(38, Label, 50, 182, 387, 46);
	const window = { windowId: 3, getControl: (id) => controls.get(id) ?? null };
	const rows = [0, 1, 2].map((row) => ({
		plus: row * 2 + 1,
		minus: row * 2 + 2,
		name: 24 + row,
		others: [48 + row],
	}));
	alignPointRows(window, rows, { title: 38, sum: 36, barMiddle: 195 });
	const frame = (id) => controls.get(id).frame;
	const middle = (id) => frame(id).y + frame(id).h / 2;
	assert.deepEqual(
		[1, 3, 5].map((id) => frame(id).y),
		[262, 324, 386],
	);
	for (const [row, id] of [1, 3, 5].entries()) {
		assert.equal(frame(id + 1).y, frame(id).y);
		assert.ok(Math.abs(middle(24 + row) - 3 - middle(id)) <= 0.5, "the letters stand 3 px high");
		assert.ok(Math.abs(middle(48 + row) - middle(id)) <= 0.5);
		assert.equal(frame(48 + row).x, 430);
	}
	assert.equal(frame(36).x + 24, 495, "the number is over the two buttons");
	assert.equal(frame(38).x + frame(38).w, 297, "the heading ends where the names end");
	assert.deepEqual([middle(36), middle(38)], [198, 198]);
});

test("POINTBAR-1, DUALBAR-1: names, buttons and the bar move by their own steps", () => {
	const controls = new Map();
	const add = (id, View_, x, y, w, h) =>
		controls.set(id, new View_(new Region(x, y, w, h), null, ""));
	for (const [row, y] of [193, 245].entries()) {
		add(50 + row * 2, View, 395, y, 45, 42);
		add(51 + row * 2, View, 437, y, 46, 42);
		add(41 + row, Label, 40, y, 213, 53);
		add(row, View, 345, y, 16, 17);
	}
	add(78, View, 495, 188, 16, 421);
	const window = { windowId: 15, getControl: (id) => controls.get(id) ?? null };
	const rows = [0, 1].map((row) => ({
		plus: 50 + row * 2,
		minus: 51 + row * 2,
		name: 41 + row,
		others: [row],
	}));
	const shift = profileFor("bg2ee").dualClassShift;
	alignPointRows(window, rows, { scrollbar: 78, shift });
	const { x, y, w, h } = controls.get(78).frame;
	assert.ok(x + w <= 484, "the post between the panels begins at 484");
	assert.deepEqual([y, h], [188, 421]);
	const minus = controls.get(51).frame;
	assert.ok(x - (minus.x + minus.w) >= 4, "the bar stands clear of the buttons");
	assert.equal(controls.get(41).frame.x, 40 + shift.names);
	assert.equal(controls.get(1).frame.x, 345 + shift.buttons, "the dots go with their buttons");
});
