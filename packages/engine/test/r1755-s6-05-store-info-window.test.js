// r1755 (wave-14 batch B6, part 2) — S6-05: GUISTORE's InfoWindow deletes control 9.
//
// GUISTORE.py:1578–1580 hides the empty button by REMOVING it:
//   if GameCheck.IsBG2OrEE() or GameCheck.IsIWD2(): Window.DeleteControl (9)
// The port called `win.getControl(9)?.setVisible(false)`, which leaves the control in the
// window's list: it keeps taking focus, hotkey and mouse dispatch that upstream's removal
// takes away. This pin drives the real window through the exported InfoWindow and asserts the
// control is gone for BG2 and still there for a game the Python branch does not cover.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { infoWindow } from "../src/GUIScripts/GUISTORE.js";
import { Button, Label, Region, TextArea, WindowManager } from "../src/index.js";

/** GUISTORE:12 — the info window's controls (0x10000000 name, 0x10000007 unused label,
 * 5 description, 2/7 item icons, 9 the empty button the branch removes, 4 Done). */
function mkInfoWindow() {
	const win = new WindowManager().createWindow(12, new Region(0, 0, 400, 300));
	const add = (id, control) => {
		control.controlId = id;
		win.addSubview(control);
		return control;
	};
	add(0x10000000, new Label(new Region(0, 0, 200, 20)));
	add(0x10000007, new Label(new Region(0, 20, 200, 20)));
	add(5, new TextArea(new Region(0, 40, 380, 200)));
	add(2, new Button(new Region(0, 240, 40, 40)));
	add(7, new Button(new Region(40, 240, 40, 40)));
	add(9, new Button(new Region(80, 240, 40, 40)));
	add(4, new Button(new Region(300, 250, 80, 24)));
	return win;
}

/** PST's info window: 0x0fffffff name, 0x10000000 fake label, 4 description, 6 the
 * description icon, 3 Done (GUISTORE.py:1531–1533, :1538). */
function mkPstInfoWindow() {
	const win = new WindowManager().createWindow(12, new Region(0, 0, 400, 300));
	const add = (id, control) => {
		control.controlId = id;
		win.addSubview(control);
		return control;
	};
	add(0x0fffffff, new Label(new Region(0, 0, 200, 20)));
	add(0x10000000, new Label(new Region(0, 20, 200, 20)));
	add(4, new TextArea(new Region(0, 40, 380, 200)));
	add(2, new Button(new Region(0, 240, 40, 40)));
	add(6, new Button(new Region(40, 240, 40, 40)));
	add(9, new Button(new Region(80, 240, 40, 40)));
	add(3, new Button(new Region(300, 250, 80, 24)));
	return win;
}

/** A store-pane service bag: only what InfoWindow reads. */
function mkSvc(win, gameType = "bg2") {
	return {
		gameType,
		getString: (s) => `str${s}`,
		loadWindow: () => win,
		gs: {
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: () => ({ ItemIcon: "IINV0A", ItemName: 1, ItemNameIdentified: 2 }),
				getAnySprite: () => null,
			},
		},
	};
}

/** The `GemRB.GetItem` dict InfoWindow reads (GUISTORE.py:1566–1571). */
const ITEM = {
	ItemName: 100,
	ItemNameIdentified: 101,
	ItemDesc: 200,
	ItemDescIdentified: 201,
};

test("r1755 S6-05: BG2's InfoWindow deletes control 9 instead of hiding it", () => {
	const win = mkInfoWindow();
	const svc = mkSvc(win);
	const entry = { ItemResRef: "sw1h01", Flags: 0 };
	assert.ok(win.getControl(9), "the loaded window carries the empty button");
	infoWindow(svc, entry, ITEM);
	assert.equal(win.getControl(9), null, "GUISTORE.py:1580 — Window.DeleteControl(9)");
	// The name/description went through the normal control path.
	assert.equal(win.getControl(0x10000000).text, "str100");
	assert.equal(win.getControl(5).text, "str200");
});

test("r1755 S6-05: a non-BG2 game keeps control 9 (the Python branch is gated)", () => {
	const win = mkPstInfoWindow();
	infoWindow(mkSvc(win, "pst"), { ItemResRef: "sw1h01", Flags: 0 }, ITEM);
	assert.ok(win.getControl(9), "PST does not take the BG2-only branch");
	// :1530–1532, :1538 — PST names through 0x0fffffff, describes in 4 and blanks 0x10000000
	assert.equal(win.getControl(0x0fffffff).text, "str100");
	assert.equal(win.getControl(4).text, "str200");
	assert.equal(win.getControl(0x10000000).text, "");
	assert.equal(win.getControl(3).text, "str1403", "PST's Done strref on its own button");
});

test("STORENAME-1: IWD2 writes the name on its own label, and says when an item is not identified", () => {
	const win = mkInfoWindow();
	infoWindow(mkSvc(win, "iwd2"), { ItemResRef: "dart01", Flags: 0 }, ITEM);
	assert.equal(win.getControl(0x10000000).text, "str100");
	assert.equal(win.getControl(0x10000007).text, "str17108");
	const known = mkInfoWindow();
	infoWindow(mkSvc(known, "iwd2"), { ItemResRef: "dart01", Flags: 1 }, ITEM);
	assert.equal(known.getControl(0x10000000).text, "str101");
	assert.equal(known.getControl(0x10000007).text, "");
});
