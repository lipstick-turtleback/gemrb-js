// SPDX-License-Identifier: GPL-2.0-or-later
// Pins of the CHU window audit of 2026-12-24 that no other test holds.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { TextEdit } from "../src/core/GUI/TextEdit.js";
import { Window } from "../src/core/GUI/Window.js";
import { positionStepWin } from "../src/GUIScripts/CharGenCommon.js";
import { besideGrid } from "../src/GUIScripts/GUIClasses.js";

const font = (LineHeight) => ({ LineHeight, stringSizeWidth: (s) => s.length * 5 });
const margins = (h, line, caret) => {
	const edit = new TextEdit(new Region(0, 0, 200, h), 20, caret);
	edit.setFont(font(line));
	return edit;
};

test("a one-line field keeps its text in the middle (EDITMID-1)", () => {
	assert.deepEqual(margins(35, 15).textContainer.margin, { top: 10, right: 0, bottom: 0, left: 0 });
	assert.equal(margins(24, 14).textContainer.margin.top, 5);
	assert.equal(margins(15, 14).textContainer.margin.top, 0, "a field as high as its line");
	assert.equal(margins(12, 14).textContainer.margin.top, 0, "a field lower than its line");
});

test("a field for several lines, or with its own margin, starts at the top (EDITMID-1)", () => {
	assert.equal(margins(148, 14).textContainer.margin.top, 0);
	assert.equal(margins(62, 14, new Point(5, 5)).textContainer.margin.top, 5);
});

test("the middle follows a field that changes its height (EDITMID-1)", () => {
	const edit = margins(24, 14);
	edit.setFrameSize(new Size(200, 34));
	assert.equal(edit.textContainer.margin.top, 10);
});

test("a page of character creation stands at the bottom of its frame (CGPOS-1)", () => {
	const window = (h) => new Window(new Region(0, 0, 1024, h), {});
	const overview = window(768);
	overview.setFrameOrigin(new Point(171, 0));
	const at = (gameType, h, classicOffset) => {
		const page = window(h);
		positionStepWin(page, { gameType }, classicOffset, overview);
		return [page.frame.x, page.frame.y];
	};
	assert.deepEqual(at("bg2ee", 612), [171, 156], "GUICG:4, authored at y 156");
	assert.deepEqual(at("bg2ee", 609, -6), [171, 159], "GUICG:13, authored at y 159");
	assert.deepEqual(at("bg2", 609, -6), [171, 153], "the classic game keeps upstream's offset");
	assert.deepEqual(at("iwd2", 612), [0, 0], "another game keeps the page where it opened");
});

test("the bar of a grid stands right of its last column (GRIDBAR-1)", () => {
	const icon = (x, y) => new Region(x, y, 52, 52);
	const { x, y, w, h } = besideGrid([icon(73, 208), icon(398, 210), icon(399, 534)], 16);
	assert.deepEqual([x, y, w, h], [457, 208, 16, 378]);
});
