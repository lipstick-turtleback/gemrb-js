// SPDX-License-Identifier: GPL-2.0-or-later
// HELPGEARS-1, ITEMCAPS-1: two buttons that lost a part of their look.
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags, ButtonImage, ButtonState } from "../src/core/GUI/Button.js";
import { frameGears } from "../src/GUIScripts/GUIHELP.js";
import { offer } from "../src/GUIScripts/InventoryCommon.js";

test("the gears on the Help page get the border that the clock lays over them", () => {
	const gears = (h) => {
		const button = new Button(new Region(0, 0, 60, 60));
		button.controlId = 16;
		button.setImage(ButtonImage.Unpressed, { Frame: { x: 0, y: 0, w: 60, h } });
		return button;
	};
	const border = { Frame: { x: 0, y: 0, w: 60, h: 64 } };
	const svc = { gs: { gameData: { getAnySprite: (name) => (name === "CPEN" ? border : null) } } };
	const own = gears(64);
	frameGears([own], svc);
	assert.equal(own.picture, border);
	assert.ok(own.flags & ButtonFlags.PICTURE);
	const orb = gears(50);
	frameGears([orb], svc);
	assert.equal(orb.picture ?? null, null, "a picture of another size has a rim of its own");
});

test("the side buttons of the item page keep the capitals of their file", () => {
	const button = new Button(new Region(0, 0, 60, 30));
	button.flags = ButtonFlags.CAPS | ButtonFlags.NO_IMAGE;
	button.setState(ButtonState.DISABLED);
	offer(button);
	assert.ok(button.flags & ButtonFlags.CAPS);
	assert.ok(button.flags & ButtonFlags.PICTURE);
	assert.ok(!(button.flags & ButtonFlags.NO_IMAGE));
	assert.equal(button.state, ButtonState.UNPRESSED);
});
