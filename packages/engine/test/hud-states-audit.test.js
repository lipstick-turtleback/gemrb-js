// SPDX-License-Identifier: GPL-2.0-or-later
// Pins of the HUD states audit of 2026-12-24: item icons that fit their button (ICONHALF-1).

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { Button } from "../src/core/GUI/Button.js";
import { setVideoDriver, Video } from "../src/core/Video/Video.js";
import { setItemIcon } from "../src/plugins/GUIScript/GUIScript.js";

const rgba = PixelFormat.rgba32Bit();
const icon = (w, h) =>
	new Sprite2D(new Region(0, 0, w, h), new Uint8Array(w * h * 4).fill(255), rgba, w * 4);

/** The size setItemIcon gives an icon in a button. */
function drawn([w, h], button, stacked = false) {
	const btn = new Button(new Region(0, 0, button, button));
	const item = { ItemIcon: "ICON", extHeaders: [], getWeaponHeader: () => null };
	const gameData = { getItem: () => item, freeItem: () => {}, getAnySprite: () => icon(w, h) };
	setItemIcon({ gameData }, btn, "ITEM", stacked ? 4 : 0, 0, 0, stacked ? "ARROW" : "");
	const { Frame } = stacked ? btn.pictureList[0] : btn.picture;
	return [Frame.w, Frame.h];
}

test("an item icon is scaled to its button, never halved (ICONHALF-1)", (t) => {
	setVideoDriver(
		new Video({ createSprite: (rgn, pixels, fmt) => new Sprite2D(rgn, pixels, fmt, rgn.w * 4) }),
	);
	t.after(() => setVideoDriver(null));
	// Measured on the original: icons 55, 58 and 62 wide are 49 wide in the action bar.
	for (const w of [55, 58, 62]) assert.equal(drawn([w, 45], 54)[0], 49);
	assert.deepEqual(drawn([58, 51], 54), [49, 43], "the fist; a whole ratio gave 29x25");
	assert.deepEqual(drawn([32, 32], 54), [32, 32], "a smaller icon stays as it is");
	assert.deepEqual(drawn([24, 60], 52), [19, 47], "a tall icon keeps inside the slot too");
	assert.deepEqual(drawn([58, 51], 54, true), [49, 43], "a bow drawn over its arrows");
});

test("a picture wider than its button fills the button's width (ICONHALF-1)", (t) => {
	setVideoDriver(
		new Video({ createSprite: (rgn, pixels, fmt) => new Sprite2D(rgn, pixels, fmt, rgn.w * 4) }),
	);
	t.after(() => setVideoDriver(null));
	const btn = new Button(new Region(0, 0, 171, 268));
	btn.setPicture(icon(210, 330));
	assert.deepEqual([btn.picture.Frame.w, btn.picture.Frame.h], [171, 269]);
});
