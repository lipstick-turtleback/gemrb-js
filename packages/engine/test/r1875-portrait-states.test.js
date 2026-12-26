// §7.2 item 7, second slice (r1875): the portrait pane's text and placement laws —
// SetIcons' effect-glyph grouping (PortraitWindow.py:344–362) and SnapPortraitWindow
// (:400–443). The grouping had a real divergence: upstream opens the first row with a newline
// even when the effect count divides evenly, so its glyphs sit one row lower than the port's.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { portraitStateText, snapPortraitWindow } from "../src/GUIScripts/PortraitWindow.js";

// ── SetIcons' state glyphs (PortraitWindow.py:344–362) ──────────────────────

test("portraitStateText: no effect icons means no label text (:350, :362)", () => {
	assert.equal(portraitStateText("", 4), "");
	assert.equal(portraitStateText("", 3), "");
});

test("portraitStateText: a partial first row is not preceded by a newline (:353–355)", () => {
	// idx = 2 % 3 = 2 → states starts with those two, then '\n' opens the next row
	assert.equal(portraitStateText("AB", 3), "AB");
	assert.equal(portraitStateText("ABCDE", 3), "AB\\nCDE".replace("\\n", "\n"));
	assert.equal(portraitStateText("ABC", 4), "ABC");
});

test("portraitStateText: an exact multiple of the column count opens an empty row (:355)", () => {
	// `states.append('\n')` runs on the first loop iteration, so a full row is indented
	assert.equal(portraitStateText("ABCD", 4), "\nABCD");
	assert.equal(portraitStateText("ABC", 3), "\nABC");
	assert.equal(portraitStateText("ABCDEFGH", 4), "\nABCD\nEFGH");
});

test("portraitStateText: the columns come from the game family — 4 for IWD2/BG2EE, else 3 (:346)", () => {
	const five = "ABCDE";
	assert.equal(portraitStateText(five, 3), "AB\nCDE", "3-wide: a 2-glyph partial row");
	assert.equal(portraitStateText(five, 4), "A\nBCDE", "4-wide: a 1-glyph partial row");
	assert.equal(portraitStateText("ABCDEF", 3), "\nABC\nDEF");
	assert.equal(portraitStateText("ABCDEFG", 4), "ABC\nDEFG");
});

// ── SnapPortraitWindow (PortraitWindow.py:400–443) ─────────────────────────

/** A view stub carrying a frame plus the control 0 the snap maths reads. */
const view = (frame, control0 = null) => {
	const v = {
		frame,
		setFrame(r) {
			v.frame = r;
		},
		getControl: (id) => (id === 0 ? control0 : null),
	};
	return v;
};

/** `svc` with the two system variables and the party size the snap law reads. */
const svc = ({ views = {}, screenW = 800, screenH = 600, partySize = 6 } = {}) => ({
	getView: (alias) => views[alias] ?? null,
	getSystemVariable: (v) => (v === 1 ? screenW : screenH),
	getPartySize: () => partySize,
});

test("SnapPortraitWindow: unsnapping before any snap is a no-op (the NameError catch, :439–443)", () => {
	// OriginalH is a module global that only a successful snap sets, so this must run first.
	// The geometry is chosen so a wrong branch is visible: an unsnap would move x to
	// screenW - w = 800 - 300 = 500 and reset the height.
	const port = view(new Region(50, 30, 300, 250));
	snapPortraitWindow(false, svc({ views: { PORTWIN: port } }));
	assert.equal(port.frame.x, 50, "nothing to restore → the frame is untouched");
	assert.equal(port.frame.y, 30);
	assert.equal(port.frame.h, 250);
});

test("SnapPortraitWindow: snapping needs a PORTWIN and a WIN_TOP (:405, :414–416)", () => {
	const { snapPortraitWindow: snapFn } = { snapPortraitWindow };
	assert.doesNotThrow(() => snapFn(true, svc())); // no PORTWIN at all
	const port = view(new Region(600, 100, 200, 400));
	assert.doesNotThrow(() => snapFn(true, svc({ views: { PORTWIN: port } }))); // no WIN_TOP
	assert.equal(port.frame.x, 600, "an unhooked snap never moves the window");
});

test("SnapPortraitWindow: the window moves beside WIN_TOP and remembers its height (:418–425)", () => {
	const port = view(new Region(600, 100, 200, 400), view(new Region(0, 0, 100, 60)));
	const top = view(new Region(500, 40, 120, 30));
	snapPortraitWindow(true, svc({ views: { PORTWIN: port, WIN_TOP: top } }));
	assert.equal(port.frame.x, 620, "topWin.x + topWin.w");
	assert.equal(port.frame.y, 100, "y unchanged when there is no room to lift it");
	assert.deepEqual([port.frame.w, port.frame.h], [200, 400]);
});

test("SnapPortraitWindow: spare space lifts the window to WIN_TOP's line (:427–434)", () => {
	// space = 400 - 10 - (60+5)*6 = -0 → not > (100 - 40), so no lift; make the window taller
	const port = view(new Region(600, 100, 200, 400), view(new Region(0, 0, 100, 20)));
	const top = view(new Region(500, 40, 120, 30));
	// space = 400 - 10 - 25*6 = 240 > 100-40 = 60 → newY = 100 - 60 = 40
	snapPortraitWindow(true, svc({ views: { PORTWIN: port, WIN_TOP: top } }));
	assert.equal(port.frame.y, 40, "lifted to the top window's own y");
});

test("SnapPortraitWindow: unsnapping restores the authored height and the right border (:437–442)", () => {
	const port = view(new Region(0, 0, 200, 380), view(new Region(0, 0, 100, 20)));
	const top = view(new Region(500, 40, 120, 30));
	const s = svc({ views: { PORTWIN: port, WIN_TOP: top }, screenW: 800, screenH: 600 });
	snapPortraitWindow(true, s);
	assert.equal(port.frame.x, 620, "snapped first");
	snapPortraitWindow(false, s);
	assert.equal(port.frame.x, 600, "screenW - width");
	assert.equal(port.frame.h, 380, "OriginalH restored");
	assert.equal(port.frame.y, Math.floor((600 - 380) / 2), "vertically centred on the screen");
});

test("SnapPortraitWindow: a negative half-height floors, as Python's // does (:441)", () => {
	const port = view(new Region(0, 0, 200, 700), view(new Region(0, 0, 100, 20)));
	const top = view(new Region(500, 40, 120, 30));
	const s = svc({ views: { PORTWIN: port, WIN_TOP: top }, screenW: 800, screenH: 600 });
	snapPortraitWindow(true, s);
	snapPortraitWindow(false, s);
	// (600 - 700) // 2 = -50 (floor), where trunc would give -50 too; use an odd remainder
	assert.equal(port.frame.y, Math.floor((600 - 700) / 2));

	const odd = view(new Region(0, 0, 200, 701), view(new Region(0, 0, 100, 20)));
	const s2 = svc({ views: { PORTWIN: odd, WIN_TOP: top }, screenW: 800, screenH: 600 });
	snapPortraitWindow(true, s2);
	snapPortraitWindow(false, s2);
	assert.equal(odd.frame.y, -51, "floor(-101/2) = -51; trunc would answer -50");
});

test("SnapPortraitWindow: the party size in the space rule has a floor of six (:428)", () => {
	// a 4-member party still reserves six slots: space = 400 - 10 - 25*6 = 240
	const port = view(new Region(600, 100, 200, 400), view(new Region(0, 0, 100, 20)));
	const top = view(new Region(500, 40, 120, 30));
	snapPortraitWindow(true, svc({ views: { PORTWIN: port, WIN_TOP: top }, partySize: 4 }));
	assert.equal(port.frame.y, 40, "max(6, partySize) keeps the six-slot reservation");
	assert.ok(port.frame.x === 620);
	assert.ok(new Point(0, 0) instanceof Point);
});
