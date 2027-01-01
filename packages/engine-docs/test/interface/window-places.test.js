// SPDX-License-Identifier: GPL-2.0-or-later
// The windows of IWD:EE: titles on their planks, creation pages under the title, art over the frames of the skills.
import assert from "node:assert/strict";
import test from "node:test";
import { Label } from "@gemrb-js/engine/core/GUI/Label.js";
import { creationPagePlace } from "@gemrb-js/engine/GUIScripts/CharGenCommon.js";
import { coverArt, placeOnPlank, placePage } from "@gemrb-js/engine/GUIScripts/ChuMeasures.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { iwdee } from "@gemrb-js/game-profiles/iwdee.js";

const game = (gameType) => ({ gameType });

/** A font whose capitals go from `top` to `base`, and its small letters from `x` to `base`. */
const face = (LineHeight, top, x, base) => ({
	LineHeight,
	getGlyph: (code) => {
		const y = code === "H".charCodeAt(0) ? top : x;
		return { pos: { x: 0, y }, size: { w: 8, h: base - y } };
	},
});

test("the letters of a title stand in the middle of its plank, in any font (PLANK-1)", () => {
	const plank = iwdee.planks.GUISTORE["7:8"];
	for (const font of [face(30, 6, 11, 24), face(18, 2, 5, 13), face(15, 0, 3, 11)]) {
		const label = new Label(new Region(255, 69, 360, 30), font);
		placeOnPlank(game("iwdee"), label, "guistore", 7, 0x10000008);
		const line = label.frame.y + Math.trunc((label.frame.h - font.LineHeight) / 2);
		const capital = line + (font.getGlyph(72).pos.y + font.getGlyph(72).size.h / 2);
		const small = line + (font.getGlyph(120).pos.y + font.getGlyph(120).size.h / 2);
		assert.ok(Math.abs((capital + small) / 2 - plank) <= 0.5);
		assert.deepEqual([label.frame.x, label.frame.w, label.frame.h], [255, 360, 30]);
	}
});

test("a label without a plank, and every one of BG2:EE, stays where the file has it", () => {
	const at = (gameType, id) => {
		const label = new Label(new Region(10, 69, 360, 30), face(18, 2, 5, 13));
		placeOnPlank(game(gameType), label, "GUISTORE", 7, id);
		return label.frame.y;
	};
	assert.equal(at("iwdee", 0x10000063), 69);
	assert.equal(at("bg2ee", 0x10000008), 69);
});

test("the gold of the stores ends before its frame (STOREGOLD-1)", () => {
	const gold = new Label(new Region(719, 70, 110, 48), face(15, 0, 3, 11));
	placePage({ getControl: (id) => (id === 0x10000001 ? gold : null) }, game("iwdee"), "storeCures");
	assert.ok(gold.frame.x + gold.frame.w <= 820);
});

test("a creation page stands in the middle of the room under the title (CGPOS-3)", () => {
	const overview = new Region(171, 0, 1024, 768);
	const at = (gameType, w, h) =>
		creationPagePlace(game(gameType), overview, new Region(0, 0, w, h));
	assert.deepEqual(at("iwdee", 864, 710), [80, 58], "fills the room");
	assert.deepEqual(at("iwdee", 539, 669), [242, 78]);
	assert.deepEqual(at("bg2ee", 1024, 612), [0, 156], "BG2:EE: at the bottom");
});

test("a plain piece of the art covers a place, mirrored where it is too short (SKILLROOM-1)", () => {
	const [w, h] = [4, 8];
	const pixels = new Uint8Array(w * h * 4).map((_, i) => Math.trunc(i / (w * 4)));
	const art = new Sprite2D(new Region(0, 0, w, h), pixels, PixelFormat.rgba32Bit(), w * 4);
	const covered = coverArt(art, { to: [1, 0, 2, 5], from: [1, 5], rows: 2 });
	const row = (sprite, x) => Array.from({ length: h }, (_, y) => sprite.pixels[(y * w + x) * 4]);
	assert.deepEqual(row(covered, 1), [5, 6, 6, 5, 5, 5, 6, 7]);
	assert.deepEqual(row(covered, 0), [0, 1, 2, 3, 4, 5, 6, 7], "beside it nothing changes");
	assert.deepEqual(row(art, 1), [0, 1, 2, 3, 4, 5, 6, 7], "the picture of the game is not touched");
});
