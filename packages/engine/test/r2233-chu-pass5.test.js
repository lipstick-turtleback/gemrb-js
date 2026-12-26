// SPDX-License-Identifier: GPL-2.0-or-later
// r2233 — CHU window logic review, pass 5: the six scripts pass 4 only swept, read line by
// line. Pins the Button_SetPicture None law (CHU-51), the BG1 rest button's OP_SET (CHU-46),
// the level-up HLA flags quirk is pinned on real data in gui-levelup.test.js (CHU-48), and
// the IWD2 MsgSys overlay delete in r1879-topwindow-lifecycle.test.js (CHU-47).
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags } from "../src/core/GUI/Button.js";
import { buttonSetPicture, PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

const sprite = (name) => ({ name, Frame: { w: 1, h: 1 } });

function lookups(images) {
	const asked = [];
	return {
		asked,
		getImage: (ref) => {
			asked.push(ref);
			return images[ref] ?? null;
		},
	};
}

test("Button_SetPicture: None clears and never tries the default (GUIScript.cpp:3380–3382)", () => {
	const svc = lookups({ NOPORTMD: sprite("NOPORTMD") });
	const btn = new Button(new Region(0, 0, 10, 10));
	btn.setPicture(sprite("OLD"));
	buttonSetPicture(svc, btn, null, "NOPORTMD");
	assert.equal(btn.picture, null);
	assert.deepEqual(svc.asked, [], "the default is not looked up");
});

test("Button_SetPicture: a missing resref falls back to the default (:3384–3389)", () => {
	const svc = lookups({ NOPORTMD: sprite("NOPORTMD") });
	const btn = new Button(new Region(0, 0, 10, 10));
	buttonSetPicture(svc, btn, "MISSING", "NOPORTMD");
	assert.equal(btn.picture?.name, "NOPORTMD");
	assert.deepEqual(svc.asked, ["MISSING", "NOPORTMD"]);
	buttonSetPicture(svc, btn, "", "NOPORTMD");
	assert.equal(btn.picture?.name, "NOPORTMD", '"" (GUIREC with no PC) also takes the default');
});

test("Button_SetPicture: a sprite passes through; a double miss clears (:3390–3396)", () => {
	const svc = lookups({});
	const btn = new Button(new Region(0, 0, 10, 10));
	const pic = sprite("PIC");
	buttonSetPicture(svc, btn, pic, "NOPORTMD");
	assert.equal(btn.picture, pic);
	buttonSetPicture(svc, btn, "MISSING", "ALSOMISSING");
	assert.equal(btn.picture, null);
});

test("the Python Button_SetPicture binding shares the None law", () => {
	const svc = lookups({ NOPORTSM: sprite("NOPORTSM") });
	const btn = new Button(new Region(0, 0, 10, 10));
	btn.setPicture(sprite("OLD"));
	PY_BINDINGS.Button_SetPicture(svc, btn, null, "NOPORTSM");
	assert.equal(btn.picture, null);
	assert.deepEqual(svc.asked, []);
});

test("MenuWindow BG1 rest button: SetFlags(IE_GUI_BUTTON_PICTURE, OP_SET) (MenuWindow.py:208, CHU-46)", async () => {
	const { setupMenuWindowControls } = await import("../src/GUIScripts/MenuWindow.js");
	const { Window } = await import("../src/core/GUI/Window.js");
	const { WindowManager } = await import("../src/core/GUI/WindowManager.js");
	const mgr = new WindowManager();
	const win = new Window(new Region(0, 0, 640, 480), mgr);
	for (let id = 0; id <= 10; id++) {
		const b = new Button(new Region(0, id * 40, 40, 40));
		b.controlId = id;
		win.addSubview(b);
	}
	const rest = win.getControl(8);
	rest.setFlags(ButtonFlags.SOUND | ButtonFlags.NO_IMAGE, BitOp.SET);
	setupMenuWindowControls(
		win,
		{
			isBG1: true,
			isBG2OrEE: false,
			gs: {
				getString: (r) => `s${r}`,
				gameData: { getAnySprite: () => null, getFactoryResource: () => null },
			},
		},
		false,
	);
	assert.equal(rest.flags, ButtonFlags.PICTURE, "OP_SET replaces every other flag");
});
