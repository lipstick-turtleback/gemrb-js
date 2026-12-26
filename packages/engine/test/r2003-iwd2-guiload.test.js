// SPDX-License-Identifier: GPL-2.0-or-later
// r2003 — iwd2/GUILOAD.py (GUILOAD 0/1): the load window. Its laws are the five-row window
// over the `mpsave` list, the row index living in the button's own value, the redraw that
// fills name/game-date/save-date/portraits, and the delete confirmation that carries only
// the row offset into its own button.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ModalShadow, WindowFlags } from "../src/core/GUI/Window.js";
import {
	deleteGameCancel,
	deleteGameConfirm,
	deleteGamePress,
	getConfirmWindow,
	getGames,
	getLoadWindow,
	getQuickLoadSlot,
	loadGamePress,
	onLoad,
	quickLoadPressed,
	resetGUILOADState,
	scrollBarPress,
} from "../src/GUIScripts/iwd2/GUILOAD.js";

const STR = {
	13727: "Cancel",
	15590: "Load",
	13957: "Delete",
	15305: "Delete this save?",
};

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

function control(id) {
	const c = {
		controlId: id,
		text: "",
		state: undefined,
		flags: 0,
		value: undefined,
		hotkey: null,
		picture: undefined,
		actions: new Map(),
		setText(t) {
			c.text = String(t);
			return c;
		},
		setState(s) {
			c.state = s;
			return c;
		},
		setFlags(v, op) {
			c.flags = op === BitOp.SET ? v : (c.flags | v) >>> 0;
			return c;
		},
		setValue(v) {
			c.value = v;
			return c;
		},
		getValue() {
			return c.value;
		},
		setHotKey(key, mod, glob) {
			c.hotkey = { key, mod, glob };
			return c;
		},
		makeEscape() {
			return c.setHotKey(GEM_KEY.ESCAPE, 0, false);
		},
		setAction(kind, fn) {
			c.actions.set(kind, fn);
			return c;
		},
		setPicture(p) {
			c.picture = p;
			return c;
		},
		bindDictVariable(name, value) {
			c.varAssoc = [name, value];
			return c;
		},
		setFrame(f) {
			c.frame = f;
			return c;
		},
		frame: { x: 0, y: 0, w: 100, h: 20 },
	};
	return c;
}

function windowOf(id) {
	return {
		id,
		pack: "GUILOAD",
		controls: new Map(),
		proxy: undefined,
		flags: 0,
		modal: undefined,
		focusCount: 0,
		closed: 0,
		getControl(cid) {
			if (!this.controls.has(cid)) this.controls.set(cid, control(cid));
			return this.controls.get(cid);
		},
		setEventProxy(p) {
			this.proxy = p;
			return this;
		},
		setFlags(v, op) {
			this.flags = op === BitOp.SET ? v : (this.flags | v) >>> 0;
			return this;
		},
		displayModal(shadow) {
			this.modal = shadow;
			return this;
		},
		close() {
			this.closed++;
		},
		focus() {
			this.focusCount++;
		},
	};
}

/** A save as `GetSaveGames()` hands it over (core/SaveGame.js:49–95). */
function save({ id = 1, name = "Quick Save", gameDate = "Day 1", date = "2026-01-01" } = {}) {
	return {
		getSaveID: () => id,
		getName: () => name,
		getGameDate: () => gameDate,
		getDate: () => date,
		getPreview: () => `PREVIEW_${name}`,
		getPortrait: (j) => `PORTRAIT_${j}`,
	};
}

function scene({ games = [], win = windowOf(0), confirm = windowOf(1) } = {}) {
	const log = { next: [], tokens: [], loaded: [], entered: 0, deleted: [] };
	const vars = new Map();
	const svc = {
		gameType: "iwd2",
		log,
		getVar: (name) => vars.get(name) ?? null,
		GetVar: (name) => vars.get(name) ?? null,
		SetVar: (name, value) => vars.set(name, value),
		SetToken: (name, value) => log.tokens.push([name, value]),
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetSaveGames: () => games,
		LoadGame: (game) => log.loaded.push(game),
		EnterGame: () => {
			log.entered++;
		},
		DeleteSaveGame: (game) => log.deleted.push(game),
		LoadWindow: (id) => {
			if (id === 0) return win;
			if (id === 1) return confirm;
			return null;
		},
		vars,
		win,
		confirm,
	};
	return svc;
}

test("GUILOAD.py:20–66 — five rows over mpsave, with the row index in each button", () => {
	resetGUILOADState();
	const svc = scene({ games: [save({ name: "Save One" }), save({ id: 2, name: "Save Two" })] });
	const win = onLoad(svc);
	assert.equal(win, svc.win);
	assert.equal(getLoadWindow(), svc.win);
	assert.deepEqual(svc.log.tokens, [["SaveDir", "mpsave"]], ":23 — always mpsave");

	// :26–29 — the frame's Cancel closes the window and is the escape route.
	const cancel = svc.win.getControl(22);
	assert.equal(cancel.text, "Cancel");
	assert.deepEqual(cancel.hotkey, { key: GEM_KEY.ESCAPE, mod: 0, glob: false });
	cancel.actions.get(ControlAction.Click)();
	assert.equal(svc.win.closed, 1);

	// :31–42 — five Load and five Delete buttons, each carrying its own row.
	for (let i = 0; i < 5; i++) {
		const load = svc.win.getControl(55 + i);
		assert.equal(load.text, "Load");
		assert.equal(load.getValue(), i, `:36 — Load ${i} carries its row`);
		const del = svc.win.getControl(60 + i);
		assert.equal(del.text, "Delete");
		assert.equal(del.getValue(), i, `:42 — Delete ${i} carries its row`);
	}

	// :44–47 — the previews are locked and picture-less until the redraw.
	for (let i = 0; i < 5; i++) {
		const preview = svc.win.getControl(1 + i);
		assert.equal(preview.state, ButtonState.LOCKED);
		assert.equal(preview.flags, ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, ":47 — OP_SET");
	}

	// :49–54 — six portraits per row, 21×21 and locked.
	const portrait = svc.win.getControl(25);
	assert.equal(portrait.state, ButtonState.LOCKED);
	assert.equal(portrait.flags, ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE);
	assert.deepEqual([portrait.frame.w, portrait.frame.h], [21, 21], ":54 — SetSize(21, 21)");
	assert.equal(svc.win.proxy, svc.win.getControl(23), ":64 — the scrollbar owns the wheel");
	assert.equal(svc.win.focusCount, 1, ":65");
});

test("GUILOAD.py:68–107 — the redraw fills the rows and blanks the empty ones", () => {
	resetGUILOADState();
	const svc = scene({ games: [save({ name: "Save One" }), save({ id: 2, name: "Save Two" })] });
	onLoad(svc);
	svc.vars.set("TopIndex", 0);
	scrollBarPress(svc);

	// Row 0: an enabled pair, the screenshot and the three labels.
	assert.equal(svc.win.getControl(55).state, ButtonState.ENABLED, ":78");
	assert.equal(svc.win.getControl(60).state, ButtonState.ENABLED, ":79");
	assert.equal(svc.win.getControl(1).picture, "PREVIEW_Save One", ":80");
	assert.equal(svc.win.getControl(0x10000005).text, "Save One", ":92–93 — the slot name");
	assert.equal(svc.win.getControl(0x1000000a).text, "Day 1", ":95–96 — the game date");
	assert.equal(svc.win.getControl(0x1000000f).text, "2026-01-01", ":98–99 — the save date");
	assert.equal(svc.win.getControl(25).picture, "PORTRAIT_0", ":104 — portrait 0 of row 0");

	// Row 2 has no save: both buttons dark, no screenshot, empty labels.
	assert.equal(svc.win.getControl(57).state, ButtonState.DISABLED, ":85");
	assert.equal(svc.win.getControl(62).state, ButtonState.DISABLED, ":86");
	assert.equal(svc.win.getControl(3).picture, null, ":87");
	assert.equal(svc.win.getControl(0x10000007).text, "", "the empty row has no name");
	assert.equal(svc.win.getControl(37).picture, null, ":106 — row 2, portrait 0");

	// Scrolling to the end shows the last two saves on the bottom rows.
	svc.vars.set("TopIndex", 0);
	svc.vars.set("TopIndex", 3);
	scrollBarPress(svc);
	assert.equal(svc.win.getControl(55).state, ButtonState.DISABLED, "row 3 is past the two saves");
});

test("GUILOAD.py:109–116 — Load closes, starts the load screen and enters", () => {
	resetGUILOADState();
	const svc = scene({ games: [save({ name: "A" }), save({ id: 2, name: "B" })] });
	onLoad(svc);
	svc.vars.set("TopIndex", 1);
	loadGamePress(svc, { getValue: () => 0 });
	assert.equal(svc.win.closed, 1, ":111");
	assert.deepEqual(
		svc.log.loaded.map((g) => g.getName()),
		["B"],
		":112–114 — TopIndex + the button's value",
	);
	assert.equal(svc.log.entered, 1, ":115");
});

test("GUILOAD.py:141–155 — deleting removes the save, steps the top index back and redraws", () => {
	resetGUILOADState();
	const svc = scene({ games: [save({ name: "A" }), save({ id: 2, name: "B" })] });
	onLoad(svc);
	svc.vars.set("TopIndex", 1);
	// The real flow: the row's Delete button asks first, and the confirmation's own button
	// carries the row offset into the delete (`:174`).
	deleteGamePress(svc, { getValue: () => 0 });
	deleteGameConfirm(svc, { getValue: () => 0 });
	assert.deepEqual(
		svc.log.deleted.map((g) => g.getName()),
		["B"],
		":146 — DeleteSaveGame gets the object",
	);
	assert.equal(getGames().length, 1, ":147 — the list drops the row too");
	// :148–150 — the stepped index is re-bound to the scrollbar (SetVarAssoc binds the
	// control; it does not write the dictionary until the control is pressed).
	assert.deepEqual(
		svc.win.getControl(23).varAssoc,
		["TopIndex", 0],
		":148–150 — the window steps back one row",
	);
	assert.equal(svc.confirm.closed, 1, ":152–153 — the question closes itself");
	assert.equal(svc.win.focusCount, 2, ":154 — the load window takes the focus back");
});

test("GUILOAD.py:163–181 — Delete asks first, in GUILOAD window 1", () => {
	resetGUILOADState();
	const svc = scene({ games: [save({ name: "A" })] });
	onLoad(svc);
	deleteGamePress(svc, { getValue: () => 0 });
	const confirm = getConfirmWindow();
	assert.equal(confirm, svc.confirm);
	assert.equal(confirm.flags & WindowFlags.AlphaChannel, WindowFlags.AlphaChannel, ":167");
	assert.equal(confirm.getControl(0).text, "Delete this save?", ":169–170");
	const deleteButton = confirm.getControl(1);
	assert.equal(deleteButton.text, "Delete");
	assert.equal(deleteButton.getValue(), 0, ":174 — the row offset is carried over");
	const cancel = confirm.getControl(2);
	assert.equal(cancel.text, "Cancel");
	assert.deepEqual(cancel.hotkey, { key: GEM_KEY.ESCAPE, mod: 0, glob: false }, ":178");
	assert.equal(confirm.modal, ModalShadow.Gray, ":180 — MODAL_SHADOW_GRAY");

	deleteGameCancel(svc);
	assert.equal(confirm.closed, 1, ":158–159");
	assert.equal(svc.win.focusCount, 2, ":160");
});

test("GUILOAD.py:118–139 — quick load takes save id 1, else the second entry", () => {
	resetGUILOADState();
	const first = save({ id: 1, name: "Quick" });
	const second = save({ id: 2, name: "Auto" });
	const svcFast = scene({ games: [second, first] });
	assert.equal(getQuickLoadSlot(svcFast), first, ":127 — id 1 wins wherever it is");

	const svcExpansion = scene({ games: [save({ id: 4, name: "Chapter" }), second] });
	assert.equal(getQuickLoadSlot(svcExpansion), second, ":127 — no id 1, so the second entry");

	const svcNone = scene({ games: [save({ id: 7 })] });
	assert.equal(getQuickLoadSlot(svcNone), null, "nothing matches");
	svcNone.log.loaded = [];
	quickLoadPressed(svcNone);
	assert.deepEqual(svcNone.log.loaded, [], ":135 — no slot, no load");

	const svcLoad = scene({ games: [first] });
	quickLoadPressed(svcLoad);
	assert.deepEqual(svcLoad.log.loaded, [first], ":137");
	assert.equal(svcLoad.log.entered, 1, ":138");
});

test("GUILOAD.py:109, :145 — a row past the list is refused and named", () => {
	resetGUILOADState();
	const svc = scene({ games: [] });
	onLoad(svc);
	const lines = captureLogs(() => {
		loadGamePress(svc, { getValue: () => 2 });
		deleteGameConfirm(svc, { getValue: () => 3 });
	});
	assert.ok(
		lines.some(
			(line) =>
				line.level <= LogLevel.ERROR &&
				line.owner === "GUILOAD" &&
				/no save at row 2/.test(line.message),
		),
		"the missing load row is logged (rule 12)",
	);
	assert.ok(
		lines.some((line) => line.owner === "GUILOAD" && /no save at row 3/.test(line.message)),
		"the missing delete row is logged",
	);
});
