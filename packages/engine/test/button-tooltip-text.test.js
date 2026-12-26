// Button::TooltipText pins — Button.cpp:396–438, Control.h:157.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags } from "../src/core/GUI/Button.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { Window } from "../src/core/GUI/Window.js";
import { getDictionary } from "../src/core/Interface.js";
import { setItemIcon } from "../src/plugins/GUIScript/GUIScript.js";

function buttonWithWindow() {
	const win = new Window(new Region(0, 0, 100, 60));
	const button = new Button(new Region(0, 0, 20, 20));
	win.addSubview(button);
	return button;
}

test("disabled and NO_TOOLTIP buttons have no tooltip (:398–400)", () => {
	const b = buttonWithWindow();
	b.setTooltip("Secret");
	assert.equal(b.tooltipText(), "Secret");
	b.setDisabled(true);
	assert.equal(b.tooltipText(), "");
	b.setDisabled(false);
	b.setFlags(ButtonFlags.NO_TOOLTIP, BitOp.OR);
	assert.equal(b.tooltipText(), "");
});

test("hotkey names prefix the tooltip when the dictionary asks (:402–435)", () => {
	const dict = getDictionary();
	dict.set("Hotkeys On Tooltips", 1);
	try {
		const b = buttonWithWindow();
		b.setHotKey(GEM_KEY.RETURN);
		b.setTooltip("Pick");
		assert.equal(b.tooltipText(), "Enter: Pick"); // :409, :434

		b.setTooltip("");
		b.setFlags(ButtonFlags.CAPS, BitOp.OR);
		b.setText("Pick");
		assert.equal(b.tooltipText(), "Enter: PICK"); // Button.cpp:433, 549–562

		const esc = buttonWithWindow();
		esc.setHotKey(GEM_KEY.ESCAPE);
		assert.equal(esc.tooltipText(), "Esc", "no tooltip: just the key (:435)");

		const pg = buttonWithWindow();
		pg.setHotKey(GEM_KEY.PGUP);
		assert.equal(pg.tooltipText(), "PgUp");

		const f5 = buttonWithWindow();
		f5.setHotKey(0x90 + 4); // GEM_FUNCTIONX(5)
		assert.equal(f5.tooltipText(), "F5");
		const f12 = buttonWithWindow();
		f12.setHotKey(0x90 + 11);
		assert.equal(f12.tooltipText(), "F12");

		const letter = buttonWithWindow();
		letter.setHotKey(0x61); // towupper → 'A' (:428)
		assert.equal(letter.tooltipText(), "A");
	} finally {
		dict.delete("Hotkeys On Tooltips");
	}
});

test("without the dictionary key the View base tooltip wins (:437)", () => {
	const b = buttonWithWindow();
	b.setHotKey(GEM_KEY.RETURN);
	b.setTooltip("Plain");
	assert.equal(b.tooltipText(), "Plain");
});

test("Control::QueryText base is empty (Control.h:157)", () => {
	assert.equal(buttonWithWindow().queryText(), "");
});

test("item icon tooltips resolve the identified and unidentified name refs", () => {
	const button = buttonWithWindow();
	const gs = {
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => ({ ItemIcon: "ISWORD", getItemName: (identified) => (identified ? 2 : 1) }),
			getAnySprite: () => null,
		},
		getString: (ref) => ["", "Sword", "Bastard Sword"][ref],
	};
	setItemIcon(gs, button, "SWORD", 0, 1, 1);
	assert.equal(button.tooltip, "Sword");
	setItemIcon(gs, button, "SWORD", 0, 2, 1);
	assert.equal(button.tooltip, "Bastard Sword");
});
