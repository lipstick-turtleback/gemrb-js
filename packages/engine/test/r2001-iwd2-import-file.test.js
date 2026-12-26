// SPDX-License-Identifier: GPL-2.0-or-later
// r2001 — iwd2/ImportFile.py (GUICG20): the overview's Import button. Its laws are the two
// windows it keeps alive (the frame behind, disabled), the selection that creates the .CHR
// into the chargen slot with the 0x8000 "creating a PC" flag, and Cancel returning to the
// script recorded in the `NextScript` token.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import {
	cancelPress,
	donePress,
	getDoneButton,
	getImportWindow,
	getMainWindow,
	getPortraitButton,
	getTextAreaControl,
	onLoad,
	resetImportFileState,
	selectFile,
} from "../src/GUIScripts/iwd2/ImportFile.js";

const STR = { 10963: "Pick a character to import.", 36789: "Done", 15416: "Back" };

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
		hotkey: null,
		actions: new Map(),
		selected: "",
		picture: null,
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
		setPicture(picture) {
			c.picture = picture;
			return c;
		},
		queryText() {
			return c.selected;
		},
	};
	return c;
}

function windowOf(id) {
	const win = {
		id,
		pack: "GUICG",
		controls: new Map(),
		closed: 0,
		focusCount: 0,
		getControl(cid) {
			if (!this.controls.has(cid)) this.controls.set(cid, control(cid));
			return this.controls.get(cid);
		},
		close() {
			this.closed++;
		},
		focus() {
			this.focusCount++;
		},
		Frame() {
			return { x: 0, y: 0, w: 640, h: 480 };
		},
	};
	return win;
}

/** The overview frame (0) and the import page (20) plus the facade the page calls. */
function scene({ vars = {}, tokens = new Map(), portraits = null, slot = 1 } = {}) {
	const log = { next: [], vars: [], tokens: [], created: [], loaded: [] };
	const dictionary = new Map(Object.entries({ Slot: slot, ...vars }));
	const windows = new Map([
		[0, windowOf(0)],
		[20, windowOf(20)],
	]);
	const playerPortrait = (id, which) => {
		if (!portraits) return null;
		return which
			? { ResRef: portraits.small, Sprite: null }
			: { ResRef: portraits.large, Sprite: "SPR" };
	};
	const svc = {
		gameType: "iwd2",
		log,
		windows,
		getVar: (name) => dictionary.get(name) ?? null,
		GetVar: (name) => svc.getVar(name),
		SetVar: (name, value) => {
			dictionary.set(name, value);
			log.vars.push([name, value]);
		},
		GetToken: (name) => tokens.get(name) ?? null,
		SetToken: (name, value) => {
			tokens.set(name, value);
			log.tokens.push([name, value]);
		},
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetPlayerName: () => "Imported Hero",
		GetPlayerPortrait: (id, which) => playerPortrait(id, which),
		CreatePlayer: (name, slotArg, withItems) => log.created.push([name, slotArg, withItems]),
		SetNextScript: (name) => log.next.push(name),
		LoadWindow: (id, pack) => {
			log.loaded.push([id, pack]);
			return windows.get(id) ?? null;
		},
		gs: { gameData: { loadTable: () => null } },
	};
	return svc;
}

test("ImportFile.py:18–53 — the page over the dimmed frame, only a selection unlocks Done", () => {
	resetImportFileState();
	const svc = scene();
	onLoad(svc);
	assert.equal(getMainWindow(), svc.windows.get(0));
	assert.equal(getImportWindow(), svc.windows.get(20));
	assert.deepEqual(svc.log.loaded, [
		[0, "GUICG"],
		[20, "GUICG"],
	]);

	// :24–25 — the frame's portrait slot shows no image until a file is picked.
	const portrait = svc.windows.get(0).getControl(12);
	assert.equal(getPortraitButton(), portrait);
	assert.equal(portrait.flags, ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, ":25 — OP_SET, not OR");

	// :30–34 — the help text and the export list.
	assert.equal(svc.windows.get(20).getControl(4).text, "Pick a character to import.");
	const list = svc.windows.get(20).getControl(2);
	assert.equal(getTextAreaControl(), list);
	assert.ok(list.actions.get(ControlAction.Select), ":51 — OnSelect is the Select action");

	// :36–42 — Done starts shut, Cancel is the escape route.
	assert.equal(svc.windows.get(20).getControl(0).text, "Done");
	assert.equal(getDoneButton().state, ButtonState.DISABLED, ":38");
	assert.equal(svc.windows.get(20).getControl(1).text, "Back");
	assert.deepEqual(svc.windows.get(20).getControl(1).hotkey, {
		key: GEM_KEY.ESCAPE,
		mod: 0,
		glob: false,
	});

	// :45–47 — the frame's three extraneous buttons are disabled behind the page.
	for (const id of [16, 13, 15]) {
		assert.equal(
			svc.windows.get(0).getControl(id).state,
			ButtonState.DISABLED,
			`frame control ${id} is dark`,
		);
	}
	assert.equal(svc.windows.get(20).focusCount, 1, ":52 — the page takes the focus");
});

test("ImportFile.py:78–90 — a selection creates the .CHR with the 0x8000 flag", () => {
	resetImportFileState();
	const svc = scene({ slot: 3, portraits: { large: "HEROL", small: "HEROS" } });
	onLoad(svc);
	const list = svc.windows.get(20).getControl(2);
	list.selected = "IMPORT1";

	selectFile(svc);
	assert.deepEqual(svc.log.created, [["IMPORT1", 3 | 0x8000, 1]], ":81 — PC creation flag");
	assert.deepEqual(svc.log.tokens, [
		["CHARNAME", "Imported Hero"],
		["SmallPortrait", "HEROS"],
		["LargePortrait", "HEROL"],
	]);
	assert.equal(svc.windows.get(0).getControl(12).picture, "SPR", ":87 — the large portrait");
	assert.equal(getDoneButton().state, ButtonState.ENABLED, ":89");
	assert.equal(svc.windows.get(20).focusCount, 2, ":88 — the page is brought forward again");
});

test("ImportFile.py:55–68 — Done flags the import and hands over to CharGen7", () => {
	resetImportFileState();
	const svc = scene();
	onLoad(svc);
	donePress(svc);
	assert.deepEqual(svc.log.vars, [["ImportedChar", 1]], ":66");
	assert.deepEqual(svc.log.next, ["CharGen7"], ":67");
	assert.equal(svc.windows.get(20).closed, 1);
	assert.equal(svc.windows.get(0).closed, 1);
});

test("ImportFile.py:70–76 — Cancel returns to the script recorded in NextScript", () => {
	resetImportFileState();
	const svc = scene({ tokens: new Map([["NextScript", "CharOverview"]]) });
	onLoad(svc);
	cancelPress(svc);
	assert.deepEqual(svc.log.next, ["CharOverview"], ":75");
	assert.equal(svc.windows.get(20).closed, 1);
	assert.equal(svc.windows.get(0).closed, 1);
});

test("ImportFile.py:18–34 — a missing window or list is refused and named", () => {
	resetImportFileState();
	const noFrame = scene();
	noFrame.LoadWindow = () => null;
	const lines = captureLogs(() => assert.equal(onLoad(noFrame), null));
	assert.ok(
		lines.some(
			(line) => line.level <= LogLevel.ERROR && /GUICG window 0 is unavailable/.test(line.message),
		),
		"the missing frame is logged (rule 12)",
	);

	resetImportFileState();
	const noList = scene();
	const page = noList.windows.get(20);
	page.getControl = () => null;
	const pageLines = captureLogs(() => assert.equal(onLoad(noList), null));
	assert.ok(
		pageLines.some((line) => line.level <= LogLevel.ERROR && /no export list/.test(line.message)),
		"the missing list is logged",
	);
	assert.equal(noList.windows.get(0).closed, 1, "the frame is closed again on the way out");
});
