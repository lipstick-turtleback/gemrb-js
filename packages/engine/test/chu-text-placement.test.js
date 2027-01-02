// SPDX-License-Identifier: GPL-2.0-or-later
// Where the BG2:EE windows put their text and pictures when the CHU's own numbers look wrong:
// RECPORTRAIT-1, STOREROW-1, STOREPACK-1, STOREPARCH-1, TEXTMARGIN-1, SOUNDPAGE-1, PORTTEXT-1, SPELLTITLE-1 and the slot highlight SLOTHOVER-1.
import assert from "node:assert/strict";
import test from "node:test";
import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_TOP,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { setLabelFeatureProvider } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { placePage, sliderStep, textInset } from "../src/GUIScripts/ChuMeasures.js";
import { setSlotSprites } from "../src/GUIScripts/GUIINV.js";
import { nameSpell } from "../src/GUIScripts/GUIMG.js";
import { arrangeCustomPage } from "../src/GUIScripts/GUIPortraitCommon.js";
import { rowName, setupStoreEncumbrance } from "../src/GUIScripts/GUISTORE.js";
import { insetParchment } from "../src/GUIScripts/StatDetails.js";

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

test("text keeps the same distance from its painted frame on every page of BG2:EE (TEXTMARGIN-1)", () => {
	const game = { gameType: "bg2ee" };
	// The painted opening of the chargen help, and the control right at its corner (GUICG.CHU window 7)
	assert.deepEqual(textInset(game, "GUICG", 7, 41), { left: 9, top: 7 });
	assert.deepEqual(textInset(game, "guirec", 2, 45), { left: 0, top: 6 });
	assert.deepEqual(textInset(game, "GUIJRNL", 2, 1), { left: 0, top: 0, bottom: 16 });
	assert.equal(textInset(game, "GUICG", 11, 7), null, "26 and 32 px already");
	assert.equal(textInset(game, "GUIWORLD", 0, 1), null);
	assert.equal(textInset({ gameType: "bg2" }, "GUICG", 7, 41), null, "classic: as authored");
	// IWD:EE paints a box around the text of a chapter, right at its edge; the others paint none.
	const room = { left: 14, top: 12, bottom: 12, right: 14 };
	assert.deepEqual(textInset({ gameType: "iwdee" }, "GUICHAP", 2, 2), room);
	assert.equal(textInset(game, "GUICHAP", 62, 2), null);
});

test("a slider's last step is at the end of its bar (SLIDERSPAN-1)", () => {
	const game = { gameType: "bg2ee" };
	for (const [start, count] of [
		[11, 11], // volumes
		[11, 5], // difficulty
		[11, 6], // feedback: 40 px apart in the file, 11 px beyond the bar
		[14, 11],
	]) {
		const last = start + (count - 1) * sliderStep(game, "guisldr", start, count);
		assert.ok(Math.abs(last + 11 - 192) < 1e-9);
	}
	assert.equal(sliderStep({ gameType: "bg2" }, "GUISLDR", 11, 11), null);
	assert.equal(sliderStep(game, "OTHER", 11, 11), null);
});

test("the button on the Sound page is clear of the description (SOUNDPAGE-1)", () => {
	const frames = { 1: [432, 160, 262, 50], 22: [432, 370, 262, 50], 13: [277, 481, 299, 43] };
	frames[14] = [118, 524, 623, 87];
	const made = Object.fromEntries(
		Object.entries(frames).map(([id, frame]) => [id, label(...frame)]),
	);
	placePage(holds(made), ee, "sound");
	const { 22: last, 13: button, 14: help } = made;
	assert.ok(
		button.frame.y >= last.frame.y + 40,
		"below the last slider, 33 px of its 50 are painted",
	);
	assert.ok(button.frame.y + button.frame.h <= 455, "in the upper panel, which ends at 461");
	assert.ok(help.frame.y - 478 >= 8, "the description begins inside its own box");
	assert.ok(help.frame.y + help.frame.h <= 478 + 138);
	assert.equal(made[1].frame.x, 432);
});

test("the page for portraits of one's own gives its text the room of an empty list (PORTTEXT-1)", () => {
	const page = () => ({
		268435467: label(540, 187, 450, 300),
		268435465: label(40, 526, 595, 135),
	});
	const big = { LineHeight: 22 };
	const svc = { ...ee, getFont: (name) => (name === "LOGTEXT" ? big : null) };
	const empty = page();
	arrangeCustomPage(holds(empty), svc, "GUICG", [0, 0]);
	const [upper, lower] = [empty[0x1000000b], empty[0x10000009]];
	assert.equal(upper.font, big);
	assert.equal(
		upper.frame.x - 271,
		994 - (upper.frame.x + upper.frame.w),
		"even margins in its box",
	);
	const listed = page();
	arrangeCustomPage(holds(listed), svc, "GUICG", [3, 0]);
	assert.ok(listed[0x1000000b].frame.x >= 275 + 240, "beside the list");
	assert.notEqual(listed[0x1000000b].font, big);
	assert.deepEqual(listed[0x10000009].frame, lower.frame, "each text by its own list");
});

test("a spell's title is centred on the whole plate (SPELLTITLE-1)", () => {
	const title = label(78, 16, 353, 37);
	const both = { 268435455: title, 268435456: label(434, 10, 356, 50) };
	nameSpell(holds({ 268435455: title }), {}, 0x0fffffff, ee);
	assert.equal(title.frame.w, 353, "a page with one label is left alone");
	nameSpell(holds(both), {}, 0x0fffffff, ee);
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

test("a game can give all its text boxes one margin, but not those of one line (TEXTROOM-1)", () => {
	const iwd2 = { gameType: "iwd2" };
	const inset = textInset(iwd2, "GUIREC", 2, 45, 200);
	assert.ok(inset.left >= 4 && inset.top >= 4, JSON.stringify(inset));
	assert.equal(textInset(iwd2, "GUIREC", 2, 45, 20), null);
	assert.equal(
		textInset({ gameType: "bg2" }, "GUIREC", 2, 45, 200),
		null,
		"only where a profile says so",
	);
});
