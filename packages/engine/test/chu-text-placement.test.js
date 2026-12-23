// SPDX-License-Identifier: GPL-2.0-or-later
// Where the BG2:EE windows put their text and pictures when the CHU's own numbers look wrong:
// RECPORTRAIT-1, STOREROW-1, STOREPACK-1, STOREPARCH-1, TEXTTOP-1, SPELLTITLE-1 and the slot highlight SLOTHOVER-1.
import assert from "node:assert/strict";
import test from "node:test";
import { setLabelFeatureProvider } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_TOP,
} from "../src/core/GUI/TextSystem/Font.js";
import { Region } from "../src/core/Region.js";
import { framedPortrait } from "../src/GUIScripts/GUICommon.js";
import { setSlotSprites } from "../src/GUIScripts/GUIINV.js";
import { centreSpellTitle } from "../src/GUIScripts/GUIMG.js";
import { rowName, setupStoreEncumbrance } from "../src/GUIScripts/GUISTORE.js";
import { clearOfTop, insetParchment } from "../src/GUIScripts/StatDetails.js";

setLabelFeatureProvider(() => false);
const ee = { gameType: "bg2ee" };
const label = (x, y, w, h) => {
	const made = new Label(new Region(x, y, w, h), { LineHeight: 16 }, "");
	made.setAlignment(IE_FONT_ALIGN_TOP);
	return made;
};
const holds = (controls) => ({
	frame: new Region(0, 0, 864, 710),
	getControl: (id) => controls[id] ?? null,
});

test("a portrait wider than its frame gives way to the one made for it (RECPORTRAIT-1)", () => {
	const picture = (w, h) => ({ Frame: new Region(0, 0, w, h) });
	const files = { NIMOENM: picture(169, 266) };
	const svc = { gameData: { exists: (ref) => ref in files }, getImage: (ref) => files[ref] };
	const frame = { frame: new Region(0, 0, 171, 268) };
	const large = picture(210, 330);
	const shown = (ResRef, Sprite = large) => framedPortrait(svc, { ResRef, Sprite }, frame);
	assert.equal(shown("NIMOENL"), files.NIMOENM, "every companion's file names the L portrait");
	assert.equal(shown("CUSTOML"), large, "no M portrait: upstream's shrinking applies");
	assert.equal(shown("PICTURE"), large);
	const small = picture(110, 170);
	assert.equal(shown("NIMOENL", small), small, "it fits already");
	assert.equal(shown("NIMOENL", null), null);
});

test("a store row's name is level with its icon on the Enhanced Editions (STOREROW-1)", () => {
	const row = label(100, 157, 330, 40);
	assert.equal(
		rowName({}, holds({ 1: row }), 1).alignment,
		IE_FONT_ALIGN_TOP,
		"classic: as authored",
	);
	assert.equal(rowName(ee, holds({ 1: row }), 1).alignment, IE_FONT_ALIGN_MIDDLE);
	assert.equal(rowName(ee, holds({}), 1), null);
});

test("text keeps 6 px from a frame it was authored flush with (TEXTTOP-1)", () => {
	let margins = { top: 0, right: 1, bottom: 2, left: 3 };
	clearOfTop({
		getMargins: () => margins,
		setMargins: (next) => {
			margins = next;
		},
	});
	assert.deepEqual(margins, { top: 6, right: 1, bottom: 2, left: 3 });
});

test("a spell's title is centred on the whole plate (SPELLTITLE-1)", () => {
	const title = label(78, 16, 353, 37);
	const both = { 268435455: title, 268435456: label(434, 10, 356, 50) };
	centreSpellTitle(holds({ 268435455: title }), ee);
	assert.equal(title.frame.w, 353, "a page with one label is left alone");
	centreSpellTitle(holds(both), ee);
	assert.equal(title.frame.x + title.frame.w / 2, 432, "the middle of the 864 px window");
	assert.equal(title.alignment & IE_FONT_ALIGN_CENTER, IE_FONT_ALIGN_CENTER);
	assert.equal(title.alignment & IE_FONT_ALIGN_MIDDLE, IE_FONT_ALIGN_MIDDLE);
});

test("a slot under a dragged item takes a picture its file has (SLOTHOVER-1)", () => {
	const shown = (frames) => {
		const asked = [];
		const factory = { getCycleSize: () => frames, getFrame: (i) => asked.push(i) && { i } };
		const button = { setImage() {}, setFlags() {}, flags: 0 };
		setSlotSprites({ gs: { gameData: { getFactoryResource: () => factory } } }, button);
		return asked;
	};
	assert.ok(!shown(4).includes(4), "BG2:EE's STONSLOT has pictures 0–3");
	assert.ok(shown(4).includes(2), "the golden frame");
	assert.ok(shown(5).includes(4), "classic: upstream's picture");
});

test("the shop's two weights keep to the backpack's panel (STOREPACK-1)", () => {
	const made = (svc) => {
		const labels = [];
		const backpack = { frame: new Region(14, 499, 68, 99), addSubview: (l) => labels.push(l) };
		setupStoreEncumbrance({}, svc, backpack, { LineHeight: 16 }, 22);
		return labels;
	};
	const [carried, limit] = made(ee);
	for (const { frame } of [carried, limit]) {
		assert.ok(499 + frame.y + frame.h <= 587, "the panel ends 11 px above the window's edge");
		assert.ok(14 + frame.x + frame.w <= 84);
	}
	assert.equal(carried.alignment, IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_TOP);
	assert.equal(limit.alignment, IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_BOTTOM);
	assert.deepEqual(
		made({ gameType: "bg2" }).map(({ frame }) => frame.h),
		[99, 99],
		"classic: the whole button, as upstream",
	);
});

test("descriptions keep clear of the shop's parchment border on every side (STOREPARCH-1)", () => {
	let margins;
	insetParchment({
		setMargins: (next) => {
			margins = next;
		},
	});
	assert.ok(Object.values(margins).every((side) => side >= 6));
	assert.equal(margins.left, margins.right);
});
