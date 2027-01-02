// SPDX-License-Identifier: GPL-2.0-or-later
// ITEMART-1, PLAINSTART-1: the page of an item.
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { profileFor } from "@gemrb-js/game-profiles";
import { Button, ButtonFlags } from "../src/core/GUI/Button.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { centerDrawing } from "../src/GUIScripts/ChuMeasures.js";

/** A picture of 100 × 100 that is painted only inside the box [x, y, w, h]. */
const picture = ([x, y, w, h], hotspot) => ({
	Frame: { x: hotspot, y: hotspot, w: 100, h: 100 },
	isPixelTransparent: (p) => p.x < x || p.y < y || p.x >= x + w || p.y >= y + h,
});

test("a drawing stands in the middle of its place, whatever its margins and hotspot", () => {
	for (const [parts, hotspot] of [
		[[[60, 70, 20, 30]], 0],
		[[[0, 0, 20, 30]], 50],
		[
			[
				[10, 10, 20, 20],
				[50, 60, 10, 20],
			],
			100,
		],
	]) {
		const button = new Button(new Region(66, 200, 280, 336));
		button.pictureList = parts.map((part) => picture(part, hotspot));
		centerDrawing(button);
		assert.ok(button.flags & ButtonFlags.CENTER_PICTURES);
		const edge = (at, size, pick) =>
			button.frame[at] +
			button.frame[size] / 2 -
			hotspot +
			pick(
				...parts.map(([x, y, w, h]) =>
					at === "x" ? (pick === Math.min ? x : x + w) : pick === Math.min ? y : y + h,
				),
			);
		assert.ok(Math.abs((edge("x", "w", Math.min) + edge("x", "w", Math.max)) / 2 - 206) <= 1);
		assert.ok(Math.abs((edge("y", "h", Math.min) + edge("y", "h", Math.max)) / 2 - 368) <= 1);
	}
});

test("ARTTWICE-1: a page filled twice has its drawing where it was", () => {
	const button = new Button(new Region(66, 200, 280, 336));
	button.pictureList = [picture([60, 70, 20, 30], 0)];
	centerDrawing(button);
	const first = { ...button.frame };
	centerDrawing(button);
	assert.deepEqual({ ...button.frame }, first);
	assert.notEqual(first.x, 66);
});

test("an item without a drawing leaves the control alone", () => {
	const button = new Button(new Region(1, 2, 3, 4));
	button.pictureList = [picture([0, 0, 0, 0], 0)];
	centerDrawing(button);
	assert.deepEqual([button.frame.x, button.frame.y], [1, 2]);
});

test("no game starts a text with a painted letter, and the Enhanced Editions centre the drawing", () => {
	assert.equal(new TextArea(new Region(0, 0, 9, 9)).capital, false);
	for (const game of ["bgee", "bg2ee", "iwdee"])
		assert.ok(profileFor(game).corrections.has("ITEMART-1"), game);
});
