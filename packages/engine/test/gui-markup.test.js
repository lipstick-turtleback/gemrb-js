// SPDX-License-Identifier: GPL-2.0-or-later
// GemMarkup parser (GemMarkup.cpp) and TextArea colored-span append.

import assert from "node:assert/strict";
import test from "node:test";
import {
	COLOR_TYPE,
	Color,
	GemMarkupParser,
	markupToPlainText,
	parseColor,
	TextArea,
	TextAreaFlags,
} from "@gemrb-js/engine";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { typeSetStats } from "../src/GUIScripts/GUIRECCommon.js";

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

test("GemMarkup consumes a base-zero prefix and emits exactly one 16-bit glyph", () => {
	const cases = [
		["189", 0xbd],
		["  +0275suffix", 0xbd],
		["0X000000000000000000bd", 0xbd],
		["089", 0],
		["bad", 0],
		["-2", 0xfffe],
		["0xd800", 0xd800],
		["0x1f642", 0xf642],
		["0xffffffffffff0041", 0x41],
		["18446744073709551616", 0xffff],
	];
	const parser = new GemMarkupParser();
	for (const [token, glyph] of cases) {
		const output = sink();
		parser.parseMarkupStringIntoContainer(`[int=${token}]`, output);
		assert.equal(output.text.length, 1, token);
		assert.equal(output.text.charCodeAt(0), glyph, token);
	}
});

test("Record APR and effect icon markup retain their font and run boundaries", () => {
	const body = new Font(null, 10, 8);
	const states = new Font(null, 12, 8);
	for (const ch of "Attacks: 1Slowed") {
		body.createGlyphForCharSprite(ch.charCodeAt(0), { Frame: { w: 5, h: 8, y: 8 } });
	}
	const halfAttack = 189;
	const stateIcon = 0xee;
	body.createGlyphForCharSprite(halfAttack, { Frame: { w: 7, h: 8, y: 8 } });
	for (const char of [stateIcon, 37]) {
		states.createGlyphForCharSprite(char, { Frame: { w: 9, h: 8, y: 8 } });
	}
	const area = new TextArea(new Region(0, 0, 200, 60), body, states);
	const services = { getString: (ref) => ({ 9458: "Attacks", 100: "Slowed" })[ref] ?? "" };
	area.appendText(typeSetStats([[9458, `1[+int=${halfAttack}]`, ""]], {}, services));
	area.appendText(typeSetStats([[100, stateIcon, "a"]], {}, services));
	const [attacks, icon, description] = area.textContainer.contents;
	assert.equal(attacks.text, `Attacks: 1${String.fromCharCode(halfAttack)}`);
	assert.equal(attacks.layoutFont(), body);
	assert.equal(icon.text, `${String.fromCharCode(stateIcon)}%`);
	assert.equal(icon.layoutFont(), states);
	assert.equal(description.text, "Slowed");
	assert.equal(description.layoutFont(), body);
});

test("TextArea appends markup as colored segments and keeps plain text for parity", () => {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	const area = new TextArea(new Region(0, 0, 200, 30), font);
	area.setFlags(TextAreaFlags.AutoScroll, BitOp.OR);
	area.appendText("[color=FF0000FF]Imoen - [/color][p]Ready for anything.[/p]\n");
	assert.equal(area.text, "Imoen - Ready for anything.\n");
	const colored = area.textContainer.contents.find((c) => c.colors);
	assert.ok(colored, "a colored TextSpan exists");
	assert.deepEqual([colored.colors.fg.r, colored.colors.fg.g, colored.colors.fg.b], [0xff, 0, 0]);
	assert.equal(colored.text, "Imoen - ");
	// a plain append still works and autoscrolls
	for (let i = 0; i < 30; i++) area.appendText(`line ${i}\n`);
	assert.ok(area.text.endsWith("line 29\n"));
	assert.ok(area.scrollview.scrollOffset().y < 0);
});

test("TextArea reserves the authored drop cap height and gutter when lines wrap", () => {
	const font = new Font(null, 10, 8);
	for (const chr of " abc")
		font.createGlyphForCharSprite(chr.charCodeAt(0), { Frame: { w: 5, h: 8, y: 8 } });
	const initials = new Font(null, 10, 8);
	const initial = initials.createGlyphForCharSprite(65, {
		Frame: { w: 7, h: 22, y: 8 },
		pixels: new Uint8Array(7 * 22 * 4).fill(255),
	});
	const area = new TextArea(new Region(0, 0, 30, 90), font, initials);
	area.capital = true;
	area.appendText("A abc abc abc abc abc");
	const [cap, body] = area.textContainer.layout;
	assert.equal(cap.content.layoutFont(), initials);
	assert.equal(cap.regions[0].region.w, 10);
	assert.equal(cap.regions[0].region.h, 22);
	assert.equal(initial.size.w, 7, "the cached glyph is unchanged");
	const alongside = body.regions.filter(({ region }) => region.y < 22);
	assert.ok(alongside.length >= 2);
	assert.ok(alongside.every(({ region }) => region.x >= 10));
	assert.ok(body.regions.some(({ region }) => region.y >= 22 && region.x === 0));
	const draws = [];
	cap.content.drawContentsInRegions(cap.regions, new Region().origin, {
		blitSpriteRegion: (_sprite, _src, dst) => draws.push([dst.w, dst.h]),
	});
	assert.deepEqual(draws, [[7, 22]], "draws the full glyph while keeping the gutter empty");
});

test("a first letter one pixel above the line height leaves the lines below it alone (CAPLINE-1)", () => {
	const font = new Font(null, 13, 10);
	for (const chr of ": abcdefghijklmnopqrstuvwxyzMEF")
		font.createGlyphForCharSprite(chr.charCodeAt(0), { Frame: { w: 5, h: 11, y: 10 } });
	const initials = new Font(null, 14, 11);
	for (const [chr, h] of [
		["G", 14], // BG2:EE's NORMAL beside TOOLFONT, as measured in the browser
		["R", 12],
		["C", 12],
	])
		initials.createGlyphForCharSprite(chr.charCodeAt(0), { Frame: { w: 10, h, y: 11 } });
	const area = new TextArea(new Region(0, 0, 200, 90), font, initials);
	area.capital = true;
	for (const line of ["Gender: Male\n", "Race: Elf\n", "Class: Fighter\n"]) area.appendText(line);
	const caps = area.textContainer.layout.filter(({ content }) => content.layoutFont() === initials);
	assert.deepEqual(
		caps.map(({ regions: [{ region }] }) => [region.x, region.y, region.w]),
		[
			[0, 0, 10],
			[0, 13, 10],
			[0, 26, 10],
		],
		"every first letter starts its own line",
	);
});

test("a log in its own style starts a plain line with a plain letter (LOGCAP-1)", () => {
	const font = new Font(null, 13, 10);
	const initials = new Font(null, 20, 16);
	for (const chr of "Game loaded.")
		for (const each of [font, initials])
			each.createGlyphForCharSprite(chr.charCodeAt(0), { Frame: { w: 5, h: 11, y: 10 } });
	const fonts = (capital) => {
		const area = new TextArea(new Region(0, 0, 200, 90), font, initials);
		area.capital = capital;
		area.appendText("Game loaded.");
		return new Set(area.textContainer.layout.map(({ content }) => content.layoutFont()));
	};
	assert.ok(fonts(true).has(initials), "the window file's own look");
	assert.deepEqual([...fonts(false)], [font], "the same font to the end");
});

test("markup keeps the text background and swaps font and color inside cap tags", () => {
	const font = new Font(null, 10, 8);
	const initials = new Font(null, 14, 10);
	for (const chr of "ABC") {
		font.createGlyphForCharSprite(chr.charCodeAt(0), { Frame: { w: 5, h: 8, y: 8 } });
		initials.createGlyphForCharSprite(chr.charCodeAt(0), { Frame: { w: 8, h: 12, y: 10 } });
	}
	const normal = new Color(0xffffffff);
	const capColor = new Color(0xffaa33ff);
	const background = new Color(0x101820ff);
	const area = new TextArea(new Region(0, 0, 100, 60), font, initials);
	area.setColor(normal, COLOR_TYPE.NORMAL);
	area.setColor(capColor, COLOR_TYPE.INITIALS);
	area.setColor(background, COLOR_TYPE.BACKGROUND);
	area.appendText("[color=FF0000FF]A[cap]B[/cap]C[/color]");
	const [start, cap, end] = area.textContainer.contents;
	assert.equal(start.layoutFont(), font);
	assert.equal(cap.layoutFont(), initials);
	assert.equal(end.layoutFont(), font);
	assert.equal(start.colors.fg.r, 255);
	assert.equal(start.colors.fg.g, 0);
	assert.ok(cap.colors.fg.equals(capColor));
	assert.ok(end.colors.fg.equals(start.colors.fg));
	for (const span of [start, cap, end]) assert.ok(span.colors.bg.equals(background));
});
