// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/message-window-and-action-bar.md: the
// MessageWindow.py size law (SetMWSize / UpdateControlStatus, :154–245) and the
// MWinBG background table + one-retry fallback (:85–122), driven through the
// ported facade with a synthetic window (no video, no GUIScript).

import assert from "node:assert/strict";
import test from "node:test";
import { GEM_KEY } from "../../../packages/engine/src/core/GUI/EventMgr.js";
import { registerScriptableControl } from "../../../packages/engine/src/core/GUI/GUIScriptInterface.js";
import { ViewFlags } from "../../../packages/engine/src/core/GUI/View.js";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { RES } from "../../../packages/engine/src/GUIScripts/ieRestype.js";
import {
	bindMessageWindow,
	GS,
	updateControlStatus,
} from "../../../packages/engine/src/GUIScripts/MessageWindow.js";

/** Frame → plain numbers (setFrame takes a Region, which stores origin/size). */
const rect = (r) => [r.x, r.y, r.w, r.h];

/** A control stub: only the members bindMessageWindow/UpdateControlStatus touch. */
function control(id) {
	return {
		id,
		frame: { x: 4, y: 40, w: 12, h: 20 },
		flags: 0,
		disabled: false,
		hotKey: null,
		actions: new Map(),
		setFlags(f, op) {
			// ViewFlags: NAND clears, OR sets, SET replaces (View.h:99–103 semantics)
			if (op === BitOp.NAND) this.flags &= ~f;
			else if (op === BitOp.OR) this.flags |= f;
			else this.flags = f;
		},
		setAutoResizeFlags() {},
		setHotKey(k) {
			this.hotKey = k;
		},
		setDisabled(d) {
			this.disabled = d;
		},
		setAction(a, fn) {
			this.actions.set(a, fn);
		},
		setFrame(r) {
			this.frame = r;
		},
		getFrame() {
			return this.frame;
		},
		setBackground() {},
		setVisible() {},
		setColor() {},
		setTooltip() {},
		appendText(t) {
			if (!this.text) this.text = [];
			this.text.push(t);
		},
		aliases: [],
		assignScriptingRef(id, group) {
			this.aliases.push([group, id]);
			return {};
		},
		removeScriptingRef() {},
	};
}

/** A CHU window stub with controls 0..3 (expand, text area, scrollbar, contract). */
function fakeWindow() {
	const controls = new Map([0, 1, 2, 3].map((i) => [i, control(i)]));
	const win = {
		windowId: 12,
		frame: { x: 0, y: 0, w: 1024, h: 110 },
		aliases: [],
		background: null,
		getControl: (i) => controls.get(i) ?? null,
		setFrame(r) {
			this.frame = r;
		},
		setBackground(s) {
			this.background = s;
		},
		assignScriptingRef(id, group) {
			this.aliases.push([group, id]);
			return {};
		},
		removeScriptingRef() {},
	};
	return win;
}

/**
 * The facade + game stub. `found` is the set of MOS names that "exist"; `asked`
 * records every HasResource probe so the MWinBG table can be read off it.
 */
function fakeSvc({
	pack = "GUIW10",
	isAnyEE = true,
	isBG2OrEE = true,
	found = new Set(),
	status = 0,
	spriteHeight = 237,
} = {}) {
	const asked = [];
	const game = {
		controlStatus: status,
		setControlStatus(v, op) {
			if (op === BitOp.SET) this.controlStatus = v;
			else if (op === BitOp.OR) this.controlStatus |= v;
			else if (op === BitOp.NAND) this.controlStatus &= ~v;
			this.lastOp = op;
		},
	};
	const svc = {
		game,
		asked,
		getWindowPack: () => pack,
		hasResource(name, type) {
			asked.push([name, type]);
			return found.has(name) || found.has("*");
		},
		// GetSprite(bg, -1, 0, 0, 1)["h"] — the MOS height the size flag reads.
		getSprite: (name) => ({
			h: typeof spriteHeight === "function" ? spriteHeight(name) : spriteHeight,
		}),
		getImage: (name) => ({ Frame: { w: 1024, h: 110 }, name }),
		isAnyEE,
		isBG2OrEE,
		GetView: () => null,
	};
	return svc;
}

test("MWinBG: the MOS name table, in the GUIW branch and the resolution branch (MessageWindow.py:90–106)", () => {
	// The medium row is `guiwdmb` in BOTH branches — upstream's non-GUIW dict repeats the
	// `guiw…` spelling (MessageWindow.py:96), it is not `guwdmb`.
	const namesFor = (pack, isAnyEE, size) => {
		const svc = fakeSvc({ pack, isAnyEE, found: new Set(["*"]) });
		const facade = bindMessageWindow(fakeWindow(), svc);
		svc.asked.length = 0;
		facade.setMWSize(size, 0);
		return svc.asked.map(([name]) => name);
	};
	// GUIW (classic 800-px pack): no suffix at all.
	assert.deepEqual(namesFor("GUIW", false, GS.SMALLDIALOG), ["guiwbtp2"]);
	assert.deepEqual(namesFor("GUIW", false, GS.MEDIUMDIALOG), ["guiwdmb"]);
	assert.deepEqual(namesFor("GUIW", false, GS.LARGEDIALOG), ["guiwbtp3"]);
	// The resolution packs share the guw/guiw mix and add an art suffix.
	assert.deepEqual(namesFor("GUIW08", false, GS.SMALLDIALOG), ["guwbtp28"]);
	assert.deepEqual(namesFor("GUIW08", false, GS.MEDIUMDIALOG), ["guiwdmb8"]);
	assert.deepEqual(namesFor("GUIW10", false, GS.LARGEDIALOG), ["guwbtp30"]);
	assert.deepEqual(namesFor("GUIW13", true, GS.SMALLDIALOG), ["guwbtp29"]); // EE → "9"
});

test("MWinBG: probes the MOS class and retries exactly once into GUIW08 (MessageWindow.py:108–118)", () => {
	const svc = fakeSvc({ pack: "GUIW10", found: new Set(["guwbtp28"]) });
	const facade = bindMessageWindow(fakeWindow(), svc);
	svc.asked.length = 0;
	facade.setMWSize(GS.SMALLDIALOG, 0);
	// GUIW10 name misses → one retry under GUIW08; the name is probed as a MOS both times.
	assert.deepEqual(svc.asked, [
		["guwbtp20", RES.RES_MOS],
		["guwbtp28", RES.RES_MOS],
	]);
	// The retry hit resets the process-wide `tries` counter, so the next miss may retry again.
	svc.asked.length = 0;
	facade.setMWSize(GS.SMALLDIALOG, 0);
	assert.deepEqual(svc.asked, [
		["guwbtp20", RES.RES_MOS],
		["guwbtp28", RES.RES_MOS],
	]);
});

test("MWinBG: a second consecutive miss aborts — upstream RuntimeError, here a logged abort that leaves the pane alone (MessageWindow.py:112–113)", () => {
	// Nothing resolves: the bind's own init call misses twice already.
	const svc = fakeSvc({ pack: "GUIW10", found: new Set() });
	const win = fakeWindow();
	const facade = bindMessageWindow(win, svc); // its init call exhausts the one retry
	const before = rect(win.frame);
	facade.setMWSize(GS.LARGEDIALOG, 0);
	// The pane keeps its authored frame and gains no background: the abort is not a silent
	// no-op (the port logs ERROR "cannot find message window background"), and it never
	// falls back to a hand-built candidate name.
	assert.deepEqual(rect(win.frame), before);
	assert.equal(win.background, null);
	// The probes, in order: the init's SMALL name, its one GUIW08 retry, then this call's
	// LARGE name — and no second retry, because the counter is exhausted (:108–118). Three
	// names exactly; a candidate list would show up here as a fourth.
	assert.deepEqual(svc.asked, [
		["guwbtp20", RES.RES_MOS],
		["guwbtp28", RES.RES_MOS],
		["guwbtp30", RES.RES_MOS],
	]);
});

test("SetMWSize: the bottom edge stays fixed and the expand button rides above the contract button (MessageWindow.py:161–172)", () => {
	const heights = { guwbtp20: 110, guiwdmb0: 163, guwbtp30: 237 };
	const svc = fakeSvc({ found: new Set(["*"]), spriteHeight: (name) => heights[name] ?? 110 });
	const win = fakeWindow();
	win.frame = { x: 0, y: 100, w: 1024, h: 110 };
	const facade = bindMessageWindow(win, svc);
	const contract = win.getControl(3);
	const expand = win.getControl(0);
	// Growth: 110 → 237 keeps the bottom edge at y+h = 210, so y drops to -27.
	facade.setMWSize(GS.LARGEDIALOG, 0);
	assert.deepEqual(rect(win.frame), [0, -27, 1024, 237]);
	// The expand button sits on the contract button's frame, raised by h+6 above it.
	assert.deepEqual(rect(expand.frame), [4, 40 - 26, 12, 20]);
	// Back to SMALL: the expand button keeps the authored (unraised) frame.
	facade.setMWSize(GS.SMALLDIALOG, 0);
	assert.deepEqual(rect(expand.frame), rect(contract.frame));
	// GameSetScreenFlags(size + GSFlags, OP_SET) rides in ControlStatus.
	assert.equal(svc.game.controlStatus, GS.SMALLDIALOG);
	assert.equal(svc.game.lastOp, BitOp.SET);
});

test("UpdateControlStatus: init arms both buttons; a dialogue remembers the size and restore returns to it (MessageWindow.py:186–243)", () => {
	const heights = { guwbtp20: 110, guiwdmb0: 163, guwbtp30: 237 };
	const svc = fakeSvc({ found: new Set(["*"]), spriteHeight: (name) => heights[name] ?? 110 });
	const win = fakeWindow();
	win.frame = { x: 0, y: 100, w: 1024, h: 110 };
	const facade = bindMessageWindow(win, svc); // binds mid-loop → the init call
	const expand = win.getControl(0);
	const contract = win.getControl(3);
	// init at SMALL re-arms both; the contract button is NOT hidden by the init call
	// (only the non-init SMALL arm at :242–243 hides it).
	assert.equal(expand.disabled, false);
	assert.equal(expand.hotKey, GEM_KEY.PGUP);
	assert.equal(contract.hotKey, GEM_KEY.PGDOWN);
	assert.equal(contract.flags & ViewFlags.Invisible, 0, "init does not hide the contract button");
	assert.deepEqual(rect(win.frame), [0, 100, 1024, 110], "SMALL keeps the authored height");

	// A dialogue opens: GUIWORLD.OnDialogueChange ORs GS_DIALOG (GUIWORLD.py:52–53).
	svc.game.setControlStatus(GS.DIALOG, BitOp.OR);
	assert.equal(facade.refresh(), true);
	assert.deepEqual(rect(win.frame), [0, -27, 1024, 237], "LARGE, bottom edge fixed");
	// The size it must come back to is remembered, and ControlStatus keeps GS_DIALOG.
	assert.equal(svc.game.controlStatus & GS.DIALOG, GS.DIALOG);

	// The dialogue ends: only the DIALOG bit is cleared, so the flags still read LARGE and
	// the restore branch runs. Setting SMALL directly would skip MTARestoreSize entirely.
	svc.game.setControlStatus(GS.DIALOG, BitOp.NAND);
	assert.equal(svc.game.controlStatus & GS.DIALOGMASK, GS.LARGEDIALOG);
	assert.equal(facade.refresh(), true);
	assert.deepEqual(rect(win.frame), [0, 100, 1024, 110], "restored to the pre-dialogue SMALL");

	// `refresh()` only re-runs on a dialogue transition, so the EF_CONTROL round-trip calls
	// the module-level UpdateControlStatus (Interface.cpp:754 RunFunction) directly.
	facade.refresh(); // no flag change → no-op
	updateControlStatus();
	assert.equal(
		contract.flags & ViewFlags.Invisible,
		ViewFlags.Invisible,
		"Invisible on the SMALL arm",
	);
	assert.equal(
		contract.flags & ViewFlags.Disabled,
		ViewFlags.Disabled,
		"Disabled on the SMALL arm",
	);
});

test("RegisterScriptableControl keys a control by its window's pack alias (GUIScriptInterface.cpp:58–78)", () => {
	const assigned = [];
	const ctrl = {
		window: null,
		controlId: 0,
		assignScriptingRef(id, group) {
			assigned.push([group, id]);
			return { id, group };
		},
		replaceScriptingRef() {},
	};
	// No window: the global "Control" group under the bare id.
	registerScriptableControl(ctrl, 3);
	assert.deepEqual(assigned.at(-1), ["Control", 3]);

	// With a window pack alias the key becomes MSB | windowId << 32 | id
	// (ModifiedCtrlIdForWin, :9–17), so control 3 of window 12 is its own id…
	ctrl.window = { firstScriptingRef: () => ({ Id: 12, scriptingGroup: () => "MSGWIN" }) };
	registerScriptableControl(ctrl, 3);
	assert.deepEqual(assigned.at(-1), ["MSGWIN", 0x8000000c00000003n]);
	// …while ControlID keeps the plain 32-bit id (`(ieDword) id`, :72).
	assert.equal(ctrl.controlId, 3);

	// Window 0 / control 0 still differs from a bare control 0 — that is why the MSB exists.
	ctrl.window = { firstScriptingRef: () => ({ Id: 0, scriptingGroup: () => "MSGWIN" }) };
	registerScriptableControl(ctrl, 0);
	assert.deepEqual(assigned.at(-1), ["MSGWIN", 0x8000000000000000n]);

	// The window id is the upper 32 bits of the composite, never the caller's own.
	registerScriptableControl(ctrl, 0x100000003);
	assert.equal(ctrl.controlId, 3, "bits above 32 are masked off");
});
