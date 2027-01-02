// SPDX-License-Identifier: GPL-2.0-or-later
// QUITBOX-1: the text of a small window with a few buttons stands in the middle, in larger letters if they fit.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { Label } from "../src/core/GUI/Label.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { dressQuestion, questionText } from "../src/GUIScripts/QuestionBox.js";

/** A font whose letters are all of one width; words wrap at spaces. */
const font = (width, LineHeight) => ({
	LineHeight,
	Baseline: LineHeight - 3,
	getGlyph: () => ({ size: { w: width, h: LineHeight } }),
	stringSize(text, metrics) {
		const room = metrics?.size?.w ? Math.max(1, Math.floor(metrics.size.w / width)) : text.length;
		let count = Math.min(text.length, room);
		if (count < text.length) count = text.lastIndexOf(" ", count) + 1 || count;
		if (metrics) Object.assign(metrics, { numChars: count, numLines: 1 });
		return { w: count * width, h: LineHeight };
	},
});
const SMALL = font(6, 14);
const LARGE = font(10, 26);
const svc = { gameType: "iwdee", getFont: () => LARGE };

const area = (frame = new Region(29, 21, 600, 126)) => new TextArea(frame, SMALL);
const button = (x, y = 170) => new Button(new Region(x, y, 230, 44));
const box = (controls, h = 234) => ({
	frame: new Region(0, 0, 657, h),
	controls: new Set(controls),
});

test("only a small window with one text over its buttons is a question", () => {
	const text = area();
	assert.equal(questionText(box([text, button(79), button(343)])), text);
	const label = new Label(new Region(13, 13, 316, 66), SMALL, "");
	assert.equal(questionText(box([label, button(79, 90)], 139)), label);
	assert.equal(questionText(box([text], 234)), null, "nothing to press");
	assert.equal(questionText(box([text, button(79)], 768)), null, "a page");
	assert.equal(
		questionText(box([text, button(640, 30)])),
		null,
		"the button stands beside the text",
	);
	assert.equal(questionText(box([text, area(), button(79)])), null, "two texts");
	const log = area(new Region(10, 10, 740, 118));
	assert.equal(questionText(box([log, button(79, 130)])), null, "the message log");
});

test("the question stands in the middle and keeps its text", () => {
	const text = area();
	dressQuestion(box([text, button(79)]), svc);
	text.setText("Are you sure?");
	assert.equal(text.text.trim(), "Are you sure?");
	assert.equal(text.textContainer.font, LARGE);
	assert.equal(text.textContainer.margin.top, (126 - 26) / 2);
	assert.equal(text.textContainer.margin.left, text.textContainer.margin.right);
});

test("a longer text takes the smaller letters, and one too long for the box the look of the file", () => {
	const text = area();
	dressQuestion(box([text, button(79)]), svc);
	text.setText("word ".repeat(70));
	assert.equal(text.textContainer.font, SMALL);
	assert.ok(text.textContainer.margin.top > 0);
	text.setText("word ".repeat(400));
	assert.equal(text.textContainer.margin.top, 0);
	assert.equal(text.textContainer.margin.left, 0);
});

test("Icewind Dale II has no larger letters: its questions only move to the middle", () => {
	const text = area(new Region(17, 17, 234, 76));
	dressQuestion(box([text, button(17, 120)]), { gameType: "iwd2", getFont: () => null });
	text.setText("Are you sure you wish to rest?");
	assert.equal(text.textContainer.font, SMALL);
	assert.equal(text.textContainer.margin.top, (76 - 14) / 2, "one line of 30 letters fits");
});

test("a game without the correction keeps its boxes", () => {
	const text = area();
	dressQuestion(box([text, button(79)]), { ...svc, gameType: "bg2" });
	assert.equal(text.style, null);
});
