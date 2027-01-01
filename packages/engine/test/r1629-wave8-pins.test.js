// r1629 wave-8 V1 pins (report: docs/engine/archive/audits/audit-wave8-report.md): the modules the
// engine itself dispatches to by name are registered in GUI_SCRIPT_MODULES, so
// RunFunction resolves them instead of logging "not available" and no-oping.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { applyFeats } from "../src/GUIScripts/LUCommon.js";
import { updatePortraitWindow } from "../src/GUIScripts/PortraitWindow.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

// Every engine-side dispatch site (Interface::HandleEvents EF_* flags, Game.cpp,
// GameControl.cpp, Actor.cpp, boot's openTravelWindow) — module → function → cite.
const DISPATCH_SITES = [
	["PortraitWindow", "UpdatePortraitWindow", "Interface.cpp:729 EF_PORTRAIT"],
	["ActionsWindow", "UpdateActionsWindow", "Interface.cpp:739 EF_ACTION"],
	["GUIMA", "ShowMap", "Interface.cpp:758 EF_SHOWMAP"],
	["GUIMA", "ToggleMapWindow", "GameControl.cpp:2530"],
	["GUIMA", "OpenTravelWindow", "Actions.cpp:2308 NIDSpecial2"],
	["GUISTORE", "OpenStoreWindow", "Interface.cpp:774 EF_OPENSTORE"],
	["TextScreen", "StartTextScreen", "Interface.cpp:804 EF_TEXTSCREEN"],
	["PartyReform", "OpenReformPartyWindow", "Game.cpp:1673 party overflow"],
	["Clock", "UpdateClock", "Game.cpp:1448"],
	["GUIINV", "ToggleInventoryWindow", "GameControl.cpp:2528"],
	["LUCommon", "ApplyFeats", "Actor.cpp:6259"],
	["CommonWindow", "ToggleGUIHidden", "keymap Hide_Interface row"],
	["GUIREC", "OpenRecordsWindow", "keymap records row"],
	["GUIPR", "OpenPriestWindow", "keymap priest row"],
	["GUIJRNL", "OpenJournalWindow", "keymap journal row"],
	["GUISONGS", "OnLoad", "GUIOPT songs window"],
];

test("r1629 w8-V1: every engine-dispatched module name resolves to a ported function", () => {
	for (const [module, fn, cite] of DISPATCH_SITES) {
		const resolved = resolveGUIScriptFunction(module, fn);
		assert.equal(
			typeof resolved,
			"function",
			`RunFunction(${module}, ${fn}) — ${cite} — was a logged no-op before r1629`,
		);
	}
});

test("r1629 w8-V1: resolveGUIScriptFunction keeps the camelCase fallback (GUIScript.cpp RunFunction)", () => {
	assert.equal(typeof resolveGUIScriptFunction("GUIMA", "showMap"), "function");
	assert.equal(resolveGUIScriptFunction("NoSuchModule", "NoSuchFn"), undefined);
});

test("r1629 w8-V1: UpdatePortraitWindow with no PORTWIN bound is a silent return (PortraitWindow.py:319–321)", () => {
	assert.doesNotThrow(() => updatePortraitWindow());
	assert.equal(updatePortraitWindow(), undefined);
});

test("r1629 w8-V1: LUCommon.ApplyFeats is the BG2:EE no-op law (LUCommon.py:459–462, IWD2-only)", () => {
	assert.doesNotThrow(() => applyFeats(1));
	assert.doesNotThrow(() => applyFeats(10001, true));
	assert.equal(applyFeats(1), undefined);
});

// --- w8 V4 ---------------------------------------------------------------------

import { updateMageWindow } from "../src/GUIScripts/GUIMG.js";

function mkBtn() {
	return {
		value: 0,
		setValue(v) {
			this.value = v;
		},
		setAction() {},
		setFlags() {},
		setTooltip() {},
		enableBorder() {},
		setText() {},
		bindDictVariable() {},
		setPicture() {},
		setHotKey() {},
	};
}

test("r1629 w8-V4: updateMageWindow never annotates the shared cached Spell and survives a null known spell (rule 5; GUIMG.py:218)", () => {
	const cached = { SpellResRef: "spwi101", SpellName: 1001, SpellbookIcon: "ISPWI101" };
	const controls = new Map();
	const win = {
		getControl: (id) => {
			if (!controls.has(id)) controls.set(id, mkBtn());
			return controls.get(id);
		},
		setFlags() {},
		setDisabled() {},
		isVisible: () => true,
	};
	const pc = {
		getName: () => "PC",
		getStat: () => 0,
		getGlobalID: () => 10001,
		spellbook: {
			getKnownSpellsCount: () => 2, // one real, one null (getKnownSpell miss)
			getKnownSpell: (t, l, i) => (i === 0 ? { SpellResRef: "spwi101" } : null),
			getMemorizedSpellsCount: () => 0,
			getMemorizableSpellsCount: () => 0,
		},
	};
	const gs = {
		gameData: {
			getSpell: (ref) => (ref === "spwi101" ? cached : null),
			getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
			getAnySprite: () => null,
		},
		getGame: () => ({ getSelectedPCSingle: () => pc }),
		getFont: () => ({ stringSize: () => ({ w: 4, h: 8 }), print() {} }),
	};
	const svc = {
		gs,
		game: gs.getGame(),
		getString: (r) => `#${r}`,
		SetToken() {},
		getVar: () => 0,
		hasFeature: () => true,
		isBG2OrEE: true,
		isBGEE: true,
		isAnyEE: true,
	};
	// old code: getSpell("") → null → `spell.CurrentIndex = i` TypeError; fixed: null-safe
	assert.doesNotThrow(() => updateMageWindow(win, svc));
	assert.equal("CurrentIndex" in cached, false, "shared SpellCache entry must stay clean");
});

// --- w8 V7 ---------------------------------------------------------------------

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { WindowFlags } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";

test("r1629 w8-V7: WindowManager.dispose runs ~WindowManager — closeAll + destroyClosedWindows, no leaks (WindowManager.cpp:78–86)", () => {
	const wm = new WindowManager();
	const w1 = wm.makeWindow(new Region(0, 0, 10, 10));
	const w2 = wm.makeWindow(new Region(0, 0, 10, 10));
	assert.equal(wm.windows.length, 2);
	// close with DestroyOnClose → queued in closedWindows, not freed yet (cpp:298)
	w1.setFlags(WindowFlags.DestroyOnClose, BitOp.OR);
	w1.close();
	assert.equal(wm.closedWindows.length, 1, "closed window is queued while a callback may run");
	wm.dispose();
	assert.equal(wm.windows.length, 0, "CloseAllWindows emptied the stack");
	assert.equal(wm.closedWindows.length, 0, "DestroyClosedWindows freed the queue (rule 21)");
	assert.equal(wm.gameWin, null, "delete gameWin");
	assert.equal(
		w2.manager,
		null,
		"w2 was force-closed and disposed via closeAll+destroyClosedWindows",
	);
});

// --- w8 V3 ---------------------------------------------------------------------

import { setActionIcon, setSpellIcon } from "../src/plugins/GUIScript/GUIScript.js";

test("r1629 w8-V3: setActionIcon installs QuickSlotButton binding + GEM_FUNCTIONX hotkey (GUIScript.cpp:10534–10540,10582)", () => {
	const guibtact = {
		getRowCount: () => 1,
		getRowName: () => "ATTACK",
		queryFieldUnsigned: (r, c) => [0, 1, 2, 3][c] ?? 8,
		queryFieldAsStrRef: () => 0xffffffff,
		queryField: (r, c) => (c === 5 ? "GUIBT01" : ""),
	};
	const frame = { fake: true };
	const bam = { getFrame: (c, f) => ({ cycle: c, frame: f }) };
	const calls = { bind: [], hotkey: [] };
	const btn = {
		value: 7,
		setImage() {},
		setFlags() {},
		setAction() {},
		setTooltip() {},
		bindDictVariable: (name, val) => calls.bind.push([name, val]),
		setHotKey: (key, mod, global) => calls.hotkey.push([key, mod, global]),
	};
	const gs = {
		getVar: () => null, // SettingButtons unset
		getString: (r) => `#${r}`,
		gameData: {
			loadTable: (n) => (n === "guibtact" ? guibtact : null),
			getFactoryResource: () => bam,
		},
	};
	const handlers = { attackPressed: () => "atk", attackRightPressed: () => "menu" };
	setActionIcon(gs, btn, 0, 5, handlers);
	assert.deepEqual(calls.bind, [["QuickSlotButton", 4]], "Function-1 bound (cpp:10517)");
	assert.deepEqual(
		calls.hotkey,
		[[0x8f + 5, 0, true]],
		"GEM_FUNCTIONX(5)=0x94 global hotkey (cpp:10563)",
	);
	// customizing: the button's current place moves to SecondLevelActionButton
	calls.bind.length = 0;
	calls.hotkey.length = 0;
	gs.getVar = (n) => (n === "SettingButtons" ? 1 : null);
	setActionIcon(gs, btn, 0, 5, handlers);
	assert.deepEqual(
		calls.bind,
		[["SecondLevelActionButton", 7]],
		"original value preserved (cpp:10519)",
	);
	// Index < 0 clears and returns before the hotkey (cpp:10528–10535)
	calls.bind.length = 0;
	calls.hotkey.length = 0;
	setActionIcon(gs, btn, -1, 5, handlers);
	assert.deepEqual(calls.hotkey, [], "no hotkey on the cleared path");
});

test("r1629 w8-V3: setSpellIcon sets the hotkey only with a tooltip (GUIScript.cpp:6455–6458)", () => {
	const calls = { hotkey: [] };
	const btn = {
		setImage() {},
		setPicture() {},
		setTooltip() {},
		setHotKey: (key, mod, global) => calls.hotkey.push([key, mod, global]),
	};
	const gs = {
		getString: (r) => `#${r}`,
		gameData: {
			getSpell: () => ({ SpellName: 100, SpellbookIcon: "ISPWI101" }),
			getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => ({}) }),
		},
	};
	setSpellIcon(gs, btn, "spwi101", 0, 1, 3);
	assert.deepEqual(calls.hotkey, [[0x8f + 3, 0, true]]);
	calls.hotkey.length = 0;
	setSpellIcon(gs, btn, "spwi101", 0, 0, 3);
	assert.deepEqual(calls.hotkey, [], "tooltip=0 → no hotkey (cpp:6437)");
});
