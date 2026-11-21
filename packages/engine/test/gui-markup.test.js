// SPDX-License-Identifier: GPL-2.0-or-later
// GemMarkup parser (GemMarkup.cpp) and TextArea colored-span append.

import assert from "node:assert/strict";
import test from "node:test";
import {
	GemMarkupParser,
	markupToPlainText,
	parseColor,
	TextArea,
	TextAreaFlags,
} from "@grb/engine";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { BitOp } from "../src/core/globals.js";
import { Region } from "../src/core/Region.js";

/** A minimal TextContainer stand-in recording the parser's runs. */
function sink() {
	const runs = [];
	return {
		runs,
		get text() {
			return runs.map((r) => r.text).join("");
		},
		appendText(text) {
			runs.push({ text, color: null });
		},
		appendSpan(text, color) {
			runs.push({ text, color });
		},
	};
}

test("parseColor packs hex nibbles 0xRRGGBBAA and forces opaque short colors", () => {
	const c = parseColor("665C55FF");
	assert.deepEqual([c.r, c.g, c.b, c.a], [0x66, 0x5c, 0x55, 0xff]);
	const short = parseColor("FF0000"); // 6 nibbles → alpha forced
	assert.deepEqual([short.r, short.g, short.b, short.a], [0xff, 0, 0, 0xff]);
});

test("GemMarkup parses DisplayStringName markup into colored runs", () => {
	const markup =
		"[color=665C55FF]FIGHTER - [/color][p][color=FF0000FF]Ready for anything.[/color][/p]";
	const out = sink();
	new GemMarkupParser().parseMarkupStringIntoContainer(markup, out);
	assert.equal(out.text, "FIGHTER - Ready for anything.");
	const name = out.runs.find((r) => r.text.includes("FIGHTER"));
	const body = out.runs.find((r) => r.text.includes("Ready"));
	assert.deepEqual([name.color.r, name.color.g, name.color.b], [0x66, 0x5c, 0x55]);
	assert.deepEqual([body.color.r, body.color.g, body.color.b], [0xff, 0, 0]);
});

test("markupToPlainText strips tags for overhead speech and the debug log", () => {
	assert.equal(
		markupToPlainText("[color=665C55FF]FIGHTER - [/color][p][color=FF0000FF]Ready.[/color][/p]"),
		"FIGHTER - Ready.",
	);
	assert.equal(markupToPlainText("[p]A simple line.[/p]"), "A simple line.");
	assert.equal(markupToPlainText("no markup here"), "no markup here");
});

test("GemMarkup handles [int=] character codes and tag flushing", () => {
	const icons = sink();
	new GemMarkupParser().parseMarkupStringIntoContainer("[int=0xee]", icons);
	assert.equal(icons.text, String.fromCodePoint(0xee));
	// text before a tag flushes as its own run; an unknown tag name is dropped
	const out = sink();
	new GemMarkupParser().parseMarkupStringIntoContainer("hello[color=FF0000FF]world[/color]", out);
	assert.equal(out.text, "helloworld");
	assert.equal(out.runs.length, 2);
});

test("TextArea appends markup as colored segments and keeps plain text for parity", () => {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	const area = new TextArea(new Region(0, 0, 200, 30), font);
	area.setFlags(TextAreaFlags.AutoScroll, BitOp.OR);
	area.appendText("[color=FF0000FF]Imoen - [/color][p]Ready for anything.[/p]\n");
	assert.equal(area.text, "Imoen - Ready for anything.\n");
	const colored = area.textContainer.segments.find((s) => s.color);
	assert.ok(colored, "a colored segment exists");
	assert.deepEqual([colored.color.r, colored.color.g, colored.color.b], [0xff, 0, 0]);
	assert.equal(area.textContainer.text.slice(colored.start, colored.end), "Imoen - ");
	// a plain append still works and autoscrolls
	for (let i = 0; i < 30; i++) area.appendText(`line ${i}\n`);
	assert.ok(area.text.endsWith("line 29\n"));
	assert.ok(area.scrollview.scrollOffset().y < 0);
});
