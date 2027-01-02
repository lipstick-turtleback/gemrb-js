// SPDX-License-Identifier: GPL-2.0-or-later
// ITEMNAME-1, PLAINLABEL-1, LABELPLATE-1: names and captions on the plates of the art.
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { profileFor } from "@gemrb-js/game-profiles";
import { Button } from "../src/core/GUI/Button.js";
import { Label } from "../src/core/GUI/Label.js";
import { nameItem, placeOnPlank } from "../src/GUIScripts/ChuMeasures.js";

/** Every letter as wide as asked. */
function font(width, lineHeight = 14) {
	const made = new Font(null, lineHeight, 10);
	for (let code = 33; code < 127; code++)
		made.createGlyphForCharSprite(code, { Frame: { w: width, h: 10, y: 10 } });
	made.createGlyphForCharSprite(32, { Frame: { w: width, h: 10, y: 10 } });
	return made;
}
const fonts = { NORMAL: font(6), QUESTION: font(9, 20), LABEL: font(7, 18) };
const svc = (gameType) => ({ gameType, getFont: (name) => fonts[name] ?? null });
const ids = { name: 0x10000000, icon: 2, drawing: 7 };
const painted = { Frame: { x: 0, y: 0, w: 40, h: 40 }, isPixelTransparent: () => false };

function page(text, drawn) {
	const controls = new Map([
		[ids.name, new Label(new Region(100, 175, 654, 27), fonts.NORMAL, text)],
		[ids.icon, new Button(new Region(398, 59, 71, 62))],
		[ids.drawing, new Button(new Region(66, 201, 280, 336))],
	]);
	controls.get(ids.icon).picture = painted;
	if (drawn) controls.get(ids.drawing).pictureList = [painted];
	return { getControl: (id) => controls.get(id) ?? null };
}
const middle = ({ frame }) => [frame.x + frame.w / 2, frame.y + frame.h / 2];

test("the name of an item stands alone in the middle of its plate, in large letters if it fits", () => {
	for (const game of ["bgee", "bg2ee"]) {
		const { itemPlate } = profileFor(game);
		const win = page("Plate Mail", true);
		nameItem(win, ids, svc(game));
		const name = win.getControl(ids.name);
		assert.deepEqual(middle(name), [itemPlate.x, itemPlate.y], game);
		assert.equal(name.font, fonts.QUESTION);
		assert.equal(win.getControl(ids.icon).isVisible(), false, "the drawing shows the item already");
		const long = page("The Recipes and Ruminations of One Dradeel of Tethyr", true);
		nameItem(long, ids, svc(game));
		assert.equal(long.getControl(ids.name).font, fonts.NORMAL);
		assert.ok(
			long.getControl(ids.name).frame.h >= 2 * fonts.NORMAL.LineHeight,
			"room for two lines",
		);
	}
});

test("an item without a drawing has its icon in the place of it", () => {
	const win = page("Gem", false);
	nameItem(win, ids, svc("bg2ee"));
	const icon = win.getControl(ids.icon);
	assert.equal(icon.isVisible(), true);
	assert.deepEqual(
		middle(icon).map((at) => at + 20),
		[66 + 140, 201 + 168],
	);
});

test("IWD:EE keeps the icon and the plate of its own file, and a classic game its letters", () => {
	const win = page("Plate Mail", false);
	nameItem(win, ids, svc("iwdee"));
	assert.deepEqual({ ...win.getControl(ids.name).frame }, { ...new Region(100, 175, 654, 27) });
	assert.equal(win.getControl(ids.name).font, fonts.QUESTION);
	assert.equal(win.getControl(ids.icon).isVisible(), true);
	const classic = page("Plate Mail", false);
	nameItem(classic, ids, svc("bg2"));
	assert.equal(classic.getControl(ids.name).font, fonts.NORMAL);
});

test("a label moves to the middle of its plate, and its letters to that of a plank", () => {
	const label = () => new Label(new Region(25, 121, 349, 19), fonts.LABEL, "Store");
	const [bg1, ice, classic] = [label(), label(), label()];
	placeOnPlank({ gameType: "bgee" }, bg1, "GUISTORE", 2, 0x1000002d);
	assert.deepEqual([bg1.frame.x, bg1.frame.y], [35, 121]);
	placeOnPlank({ gameType: "iwdee" }, ice, "GUISTORE", 2, 0x1000002d);
	assert.equal(ice.frame.x, 35, "a plank moves it up or down, and it keeps its step to the side");
	placeOnPlank({ gameType: "bg2" }, classic, "GUISTORE", 2, 0x1000002d);
	assert.deepEqual([classic.frame.x, classic.frame.y], [25, 121]);
});

test("labels of the Enhanced Editions have no small capitals", () => {
	for (const game of ["bgee", "bg2ee", "iwdee"]) {
		const { plainFonts, extraFonts } = profileFor(game);
		assert.deepEqual(Object.keys(plainFonts), ["STONESML", "STONEBIG", "TOOLFONT"], game);
		for (const plain of Object.values(plainFonts))
			assert.ok(extraFonts.some(({ resref }) => resref === plain));
		assert.ok(
			extraFonts.every(({ fontName }) => !(fontName in plainFonts)),
			game,
		);
	}
	assert.equal(profileFor("bg2")?.plainFonts, undefined);
});
