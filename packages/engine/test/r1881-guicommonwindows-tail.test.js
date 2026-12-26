// r1881 — the five GUICommonWindows.py bodies the item-7 sweep had left unread:
// GetActorPortrait (:21–29), OpenInventoryWindowClick (:288–291), OpenWaitForDiscWindow
// (:381–402), ToggleAlwaysRun (:388–389), OpenPSTDeathWindow (:391–407) and the
// ReturnToStart helper the option/save/world scripts share (GUIOPT.py:475–476,
// GUISAVE.py:315–317, GUIWORLD.py:145–146).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { addLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getGuiScriptEngine, setGuiScriptEngine } from "../src/core/Interface.js";
import {
	getActorPortrait,
	openInventoryWindowClick,
	openPSTDeathWindow,
	openWaitForDiscWindow,
	returnToStart,
	toggleAlwaysRun,
} from "../src/GUIScripts/GUICommonWindows.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

const SELECT_REPLACE = 0x01;
const MODAL_SHADOW_GRAY = 1;

/** Warning/error lines the functions under test emit (rule 12 checks). */
const sink = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "GUICommonWindows" || msg.owner === "GUI") sink.push(msg.message);
	},
	flush() {},
});

const taken = () => sink.splice(0, sink.length);

/** A Pdolls-shaped 2DA stub: rows keyed by the "0x%02X" animation id. */
function pdolls(rows, columns) {
	return {
		getRowIndex: (name) => rows[name] ?? -1,
		getColumnIndex: (name) => columns.indexOf(name),
		queryField: (row, col) => Object.values(rows)[row] ?? "",
	};
}

test("GetActorPortrait: the Pdolls row is the low byte as 0x%02X (:24–29)", () => {
	const seen = [];
	const svc = {
		gameData: {
			loadTable: (name) => {
				seen.push(name);
				return {
					getRowIndex: (row) => (row === "0x0A" ? 0 : row === "0x10A" ? 1 : -1),
					getColumnIndex: (col) => ({ INVENTORY: 0, STATS: 1, FMENU: 2 })[col] ?? -1,
					queryField: (row, col) => `${row}:${col}`,
				};
			},
		},
	};
	const actor = (animId) => ({ getStat: (id) => (id === IE.IE_ANIMATION_ID ? animId : 0) });
	assert.equal(getActorPortrait(actor(10), "STATS", svc), "0:1", "0x0A row, STATS column");
	assert.deepEqual(seen, ["Pdolls"]);
	// OneByteAnimID: 0x10A folds to 0x0A, so it reads the same row.
	assert.equal(getActorPortrait(actor(0x10a), "INVENTORY", svc), "0:0");
});

test("GetActorPortrait: a missing table, row or column answers an empty resref and logs", () => {
	taken();
	assert.equal(
		getActorPortrait({ getStat: () => 10 }, "STATS", { gameData: { loadTable: () => null } }),
		"",
	);
	const noTable = taken();
	assert.equal(noTable.length, 1, "the refusal is logged (rule 12)");
	assert.match(noTable[0], /GetActorPortrait: no Pdolls row 0x0A/);

	const noRow = getActorPortrait({ getStat: () => 99 }, "STATS", {
		gameData: { loadTable: () => pdolls({ "0x0A": "A" }, ["STATS"]) },
	});
	assert.equal(noRow, "");
	assert.match(taken()[0], /no Pdolls row 0x63/);

	const noColumn = getActorPortrait({ getStat: () => 10 }, "NOPE", {
		gameData: { loadTable: () => pdolls({ "0x0A": "A" }, ["STATS"]) },
	});
	assert.equal(noColumn, "");
	assert.match(taken()[0], /no "NOPE" column/);
});

test("OpenInventoryWindowClick: select the PC, then GUIINV.OpenInventoryWindow (:288–291)", () => {
	const calls = [];
	const prior = getGuiScriptEngine();
	// The call is upstream's `import GUIINV; GUIINV.OpenInventoryWindow ()`, resolved by
	// sys.path — i.e. RunFunction, which picks the game's own GUIINV (:288–291,
	// GUIScript.cpp:13245). A facade member would be an invented name: the getter throws,
	// so any `svc.openInventoryWindow` read fails the test instead of passing silently.
	const svc = {
		gameSelectPC: (...args) => calls.push(["select", ...args]),
		get openInventoryWindow() {
			throw new Error("svc.openInventoryWindow is not an upstream name");
		},
	};
	setGuiScriptEngine({ runFunction: (...args) => calls.push(["run", ...args]) });
	try {
		openInventoryWindowClick({ getValue: () => 3 }, svc);
		assert.deepEqual(calls, [
			["select", 3, true, SELECT_REPLACE],
			["run", "GUIINV", "OpenInventoryWindow"],
		]);
	} finally {
		setGuiScriptEngine(prior);
	}

	// No engine at all is a logged refusal, not a silent no-op (rule 12).
	taken();
	setGuiScriptEngine(null);
	try {
		openInventoryWindowClick({ getValue: () => 4 }, { gameSelectPC: () => {} });
	} finally {
		setGuiScriptEngine(prior);
	}
	assert.match(taken()[0], /no GUI script engine/);
});

test("OpenWaitForDiscWindow: PST's insert-disc box opens, then a second call closes it (:381–387)", () => {
	const closed = [];
	let label = null;
	const window = {
		getControl: (id) => {
			assert.equal(id, 0);
			return {
				setText: (text) => {
					label = text;
				},
			};
		},
		close: () => closed.push("closed"),
	};
	const svc = {
		loadWindow: (id, pack, pos) => {
			assert.deepEqual([id, pack], [0, "GUIID"]);
			return window;
		},
		getString: (ref) => `<${ref}>`,
	};
	openWaitForDiscWindow(2, svc);
	assert.equal(
		label,
		"<31483> 2 <31569> XX:\n<49152>",
		":397–399 — the three strings, the disc number and the drive",
	);
	openWaitForDiscWindow(3, svc);
	assert.deepEqual(closed, ["closed"], ":384–386 — the second call only closes");
	assert.equal(label, "<31483> 2 <31569> XX:\n<49152>", "and does not rewrite the label");
});

test("OpenWaitForDiscWindow: an unavailable GUIID window is logged and leaves no state", () => {
	taken();
	openWaitForDiscWindow(1, { loadWindow: () => null, getString: () => "" });
	assert.match(taken()[0], /GUIID window unavailable/);
	// The module global stayed null, so the next call tries to load again.
	let loads = 0;
	openWaitForDiscWindow(1, {
		loadWindow: () => {
			loads++;
			return null;
		},
		getString: () => "",
	});
	assert.equal(loads, 1);
});

test("ToggleAlwaysRun forwards to the control seam (:388–389)", () => {
	const calls = [];
	toggleAlwaysRun({ gameControlToggleAlwaysRun: () => calls.push("toggle") });
	assert.deepEqual(calls, ["toggle"]);
});

test("OpenPSTDeathWindow: PST only, and it reuses window 25 with the finale strings (:391–407)", () => {
	const calls = [];
	const svc = {
		isPST: false,
		loadWindow: () => {
			calls.push("load");
			return null;
		},
	};
	openPSTDeathWindow(svc);
	assert.deepEqual(calls, [], "a non-PST game never loads the window");

	// The authored control id is 0xfffffff ("-1 in the CHU"); the label sits there.
	const label = { setText: (ref) => calls.push(["label", ref]) };
	const button = {
		setText: (ref) => calls.push(["button", ref]),
		setAction: (action, cb) => calls.push(["action", action, cb]),
	};
	const window = {
		getControl: (id) =>
			id === 0xffffffff || id === -1 || id === 0x0fffffff ? label : id === 1 ? button : null,
		displayModal: (shadow) => calls.push(["modal", shadow]),
	};
	const pst = {
		isPST: true,
		getWindowPack: () => "GUIPSTPACK",
		loadWindow: (id, pack) => {
			calls.push(["load", id, pack]);
			return window;
		},
		executeString: (text) => calls.push(["exec", text]),
		getString: (ref) => `s${ref}`,
		// the real binding: a strref becomes its string before the control sees it (CHU-44)
		Control_SetText: (ctrl, text) => PY_BINDINGS.Control_SetText(pst, ctrl, text),
	};
	openPSTDeathWindow(pst);
	assert.deepEqual(calls[0], ["load", 25, "GUIPSTPACK"]);
	assert.deepEqual(calls[1], ["label", "s48155"]);
	assert.deepEqual(calls[2], ["button", "s1403"]);
	assert.deepEqual(calls[3].slice(0, 2), ["action", ControlAction.Click]);
	assert.deepEqual(calls[4], ["modal", MODAL_SHADOW_GRAY]);
	calls[3][2](); // press the confirm button
	assert.deepEqual(calls.at(-1), ["exec", "EndCredits()"]);
});

test('ReturnToStart: QuitGame + SetNextScript("Start"), never a host seam', () => {
	const calls = [];
	// GUIOPT.py:475–476 / GUISAVE.py:315–317 / GUIWORLD.py:144–147 are the same two
	// calls. An invented `returnToStart` member used to win; reading it now must be fatal
	// (FA-47), so a throwing getter is the proof that the pair runs unconditionally.
	returnToStart({
		get returnToStart() {
			throw new Error("returnToStart must not be consulted");
		},
		quitGame: () => calls.push("quit"),
		setNextScript: (name) => calls.push(["next", name]),
	});
	assert.deepEqual(calls, ["quit", ["next", "Start"]]);

	// Neither seam: a logged refusal (rule 12), never a throw.
	taken();
	returnToStart({});
	assert.match(taken()[0], /campaign exit is unavailable/);
});
