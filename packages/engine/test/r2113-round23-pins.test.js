// r2113 — round 23's four audits (item use, quick slots, party AI, cutscenes/movies/ambience)
// shipped one P2, two P3s and a family of P4s. Each fixed row is pinned here:
//   SCENE23-F1 (P2)  `Interface::SetCutSceneMode` toggles the chrome through
//                    `ToggleViewsVisible(!active, "HIDE_CUT")`, which also moves
//                    `Game::ControlStatus`'s `CS_HIDEGUI` bit (`Interface.cpp:1841–1843`).
//                    The port called it without a `game`, so the bit never moved (measured 0 vs 16)
//                    and a later `EF_CONTROL` re-showed the HIDE_CUT views inside a cutscene.
//   ITEM23-F1 (P3)   `GemRB.UseItem`'s normal-slot arm is the **GUI** slot number mapped through
//                    `core->QuerySlot` (`GUIScript.cpp:11379`), not the engine index.
//   QSLOT23-F1 (P3)  in the IWD2 configure bar a quick-item press *assigns* the slot
//                    (`ActionsWindow.py:928–936`), it does not use the item.
//   AI23-F2  (P4)    an in-party actor without the `game` seam skipped the party-AI narrowing
//                    silently (`Scriptable.cpp:337`); now it logs once (rule 12).
//   QSLOT23-F2 (P4)  `SetQSlotBtn`'s `ACT_IWDQITEM` arms answer DISABLED (`ActionsWindow.py:1399–1402`).
//   ITEM23-F2 (P4)   `HasSpecialItem`'s depleted candidate still reaches `UseItem`
//                    (`GUIScript.cpp:11691–11709`), whose result the binding answers.
//   SCENE23-F4 (P4)  the ARE ambient interval is `interval * 1000` in a 32-bit `tick_t`
//                    (`AREImporter.cpp:1245,1247`).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { ScriptableType } from "../src/core/Core.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlStatus, setCutSceneMode } from "../src/core/Interface.js";
import { CREItem, Inventory } from "../src/core/Inventory.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { ACT } from "../src/core/Scriptable/PCStatStruct.js";
import { Spellbook } from "../src/core/Spellbook.js";
import {
	actionQItem1Pressed,
	actionQItem2Pressed,
	actionQItem5Pressed,
	bindActionsWindow,
} from "../src/GUIScripts/ActionsWindow.js";
import { hasSpecialItem, spellCast, useItem } from "../src/plugins/GUIScript/GUIScript.js";

Inventory.init(() => false);
Inventory.setFistSlot(0);
Inventory.setWeaponSlot(1);
Inventory.setQuickSlot(30);

// ---------------------------------------------------------------------------------------------
// SCENE23-F1 — the cutscene's CS_HIDEGUI bit.
test("SCENE23-F1: cutscene mode raises and clears CS_HIDEGUI (Interface.cpp:1841–1843)", () => {
	let status = 0;
	const game = {
		setControlStatus(flag, op) {
			// Game::SetControlStatus (Game.cpp): BitOp::OR sets, BitOp::NAND clears.
			status = op === 2 /* BitOp.OR */ ? status | flag : status & ~flag;
		},
	};
	const calls = [];
	const gameControl = { setCutSceneMode: (on) => calls.push(on) };
	setCutSceneMode(true, { gameControl, game });
	assert.equal(status & ControlStatus.HIDEGUI, ControlStatus.HIDEGUI, "entering hides the GUI");
	assert.deepEqual(calls, [true]);
	setCutSceneMode(false, { gameControl, game });
	assert.equal(status & ControlStatus.HIDEGUI, 0, "leaving re-shows it");
	assert.deepEqual(calls, [true, false]);
	// Without the seam the views still toggle; the status bit simply cannot move.
	assert.doesNotThrow(() => setCutSceneMode(true, { gameControl }));
	setCutSceneMode(false, { gameControl });
});

// ---------------------------------------------------------------------------------------------
// ITEM23-F1 — the GUI slot number is mapped through QuerySlot.
test("ITEM23-F1: UseItem maps the GUI slot through QuerySlot (GUIScript.cpp:11379)", () => {
	const seen = [];
	const actor = {
		getItemSlotInfo: (_data, slot) => seen.push(slot),
		useItem: () => 1,
	};
	const gs = {
		log: () => {},
		hasFeature: () => false,
		gameControl: { setupItemUse() {}, tryToCast() {}, resetTargetMode() {} },
		// BG2:EE's alias rows: GUI 21 → engine 17, GUI 30 → engine 26 (slottype.2da).
		getGame: () => ({ slotTable: { querySlot: (s) => ({ 21: 17, 30: 26 })[s] ?? s } }),
	};
	useItem(gs, actor, 21, 0, 0);
	useItem(gs, actor, 30, 0, 0);
	assert.deepEqual(seen, [17, 26], "the engine index reaches GetItemSlotInfo");
	// -1 (equipment) and -2 (quick slot) never go through the mapping.
	seen.length = 0;
	const equipmentActor = { inventory: { getEquipmentInfo: (list) => list.push({}) } };
	useItem(gs, equipmentActor, -1, 0, 0);
	assert.deepEqual(seen, [], "the -1 arm reads the equipment list");
});

// ---------------------------------------------------------------------------------------------
// ITEM23-F2 — a depleted itemspec candidate still reaches UseItem.
test("ITEM23-F2: a depleted special item still calls UseItem (GUIScript.cpp:11691–11709)", () => {
	// The loop walks the table backwards and reassigns `slot` on every row whose value
	// matches, so only HOWL01 matches itemtype 1 here (upstream :11684–11699).
	const rows = [
		["POTN01", "2"],
		["HOWL01", "1"],
	];
	const table = {
		getRowCount: () => rows.length,
		getRowName: (i) => rows[i][0],
		queryFieldSigned: (i) => Number(rows[i][1]),
	};
	const used = [];
	const actor = {
		inventory: {
			findItem: (ref) => (ref === "HOWL01" ? 12 : -1),
			// the candidate is depleted: Usages[0] == 0, which upstream keeps as `slot`
			getSlotItem: () => ({ ItemResRef: "HOWL01", Usages: [0, 0, 0] }),
		},
		useItem: (slot, header) => {
			used.push([slot, header]);
			return 1;
		},
	};
	const gs = { gameData: { loadTable: () => table }, log: () => {} };
	assert.equal(hasSpecialItem(gs, actor, 1, 0), 0, "a depleted candidate answers 0 when not using");
	assert.deepEqual(used, [], "and does not use anything");
	assert.equal(hasSpecialItem(gs, actor, 1, 1), 1, "useup answers UseItem's own result");
	assert.deepEqual(used, [[12, 0]], "the depleted candidate is the one UseItem is given");
	// nothing matched at all → 0, no UseItem
	used.length = 0;
	const empty = {
		inventory: { findItem: () => -1, getSlotItem: () => null },
		useItem: () => {
			used.push("x");
			return 1;
		},
	};
	assert.equal(hasSpecialItem(gs, empty, 1, 1), 0);
	assert.deepEqual(used, []);
});

// ---------------------------------------------------------------------------------------------
// AI23-F2 — the missing game seam is named once, not silently fail-open.
const logLines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg?.owner === "Scriptable") logLines.push(msg.message);
	},
	flush() {},
});
toggleLogging(true);

test("AI23-F2: an in-party actor without the game seam logs the skipped narrowing once", () => {
	const a = new Actor({});
	// the minimum executeScript needs to reach the party-AI block: no gameControl, no game
	a.svc = () => ({ hasFeature: () => false, gameControl: null, game: null });
	a.Type = ScriptableType.ST_ACTOR; // 0 — triggers are 2
	a.InParty = 1;
	a.scriptName = "IMOEN";
	a.CurrentActionInterruptible = true;
	const linesBefore = logLines.length;
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		for (let i = 0; i < 5; i++) a.executeScript(8);
	} finally {
		setMainLogLevel(previous);
	}
	const mine = logLines.slice(linesBefore).filter((l) => l.includes("party-AI narrowing skipped"));
	assert.equal(mine.length, 1, `logged exactly once per actor, got ${mine.length}`);
	assert.match(mine[0], /game seam is missing/);
	assert.equal(a.loggedMissingGameSeam, true);
});

// ---------------------------------------------------------------------------------------------
// The action bar: QSLOT23-F1 (configure mode assigns) and QSLOT23-F2 (IWDQItem state).
/** A permissive stub for the game-data reads the bar's refresh performs. */
function anyStub() {
	return new Proxy(() => {}, {
		get: (t, p) => {
			if (p === Symbol.toPrimitive) return () => 0;
			if (p === "then") return undefined;
			if (p === "length") return 0;
			if (p === "getRowCount") return () => 0;
			return anyStub();
		},
		apply: () => anyStub(),
	});
}

function barHarness() {
	const dispatched = [];
	const gs = {
		gameData: anyStub(),
		log: () => {},
		hasFeature: () => false,
		getGame: () => ({ slotTable: { querySlot: (s) => s, findSlot: (s) => s } }),
		gameControl: {
			setCursor() {},
			setupCasting() {},
			tryToCast() {},
			resetTargetMode() {},
			setupItemUse() {},
			setTargetMode() {},
		},
	};
	const inv = new Inventory({
		getItem: () => ({
			Name: "POTN01",
			ItemType: 0x800,
			Usages: [1, 0, 0],
			Target: 5,
			getExtHeader: () => ({ Target: 5, Charges: 1 }),
			getWeaponHeader: () => null,
			getExtHeaderCount: () => 1,
		}),
		freeItem() {},
		querySlotEffects: () => 0,
	});
	inv.setSlotCount(42);
	const pc = new Actor({ inventory: inv });
	pc.createStats();
	pc.addEffects = () => {};
	pc.removeEffects = () => {};
	pc.services.gameData = inv.services;
	pc.Modal = { State: 0, Spell: "" };
	// the row the bar paints; a test replaces it wholesale (setRow)
	let forcedRow = new Array(12).fill(ACT.NONE);
	pc.getActionButtonRow = (ar) => {
		const row = forcedRow;
		for (let i = 0; i < 12; i++) if (ar) ar[i] = row[i];
		return row;
	};
	pc.getModalState = () => 0;
	pc.getName = () => "QSLOT-PC";
	pc.isSelected = () => true;
	pc.PCStats.QSlots = new Array(12).fill(0);
	pc.PCStats.QuickItemSlots = [30, 0xffff, 0xffff, 0xffff, 0xffff];
	pc.PCStats.QuickItemHeaders = [0, 0xffff, 0xffff, 0xffff, 0xffff];
	inv.setSlotItem(Object.assign(new CREItem(), { ItemResRef: "POTN01", Usages: [1, 0, 0] }), 30);

	const buttons = Array.from({ length: 12 }, (_, i) => {
		const b = new Button(new (class {})(), { x: 0, y: 0, w: 32, h: 32 });
		b.controlId = i;
		return b;
	});
	const win = { getControl: (id) => buttons[id] ?? null, addAlias() {}, assignScriptingRef() {} };
	const vars = new Map();
	const svc = {
		gs,
		game: { selected: [pc] },
		vars,
		isEE: false,
		isBG2OrEE: true,
		getFont: () => null,
		gc: gs.gameControl,
		spellCast: (actor, type, spell) => {
			dispatched.push(["SpellCast", type, spell]);
			return spellCast(gs, actor, type, spell);
		},
		UseItem: (actor, slot, header, force) => {
			dispatched.push(["UseItem", slot, header, force]);
			return useItem(gs, actor, slot, header, force);
		},
		openSpellbook() {},
		openEquipment() {},
		playSound() {},
		SetModalState() {},
		ClearActions() {},
		gamePause() {},
		getView: () => null,
	};
	const binding = bindActionsWindow(win, svc);
	const setRow = (patch) => {
		const row = new Array(12).fill(ACT.NONE);
		Object.assign(row, patch);
		forcedRow = row;
		binding.refresh();
	};
	const press = (fn) => {
		dispatched.length = 0;
		try {
			fn();
		} catch {
			/* the bar's refresh into a synthetic window is not the subject */
		}
		return dispatched.slice();
	};
	return { pc, win, vars, binding, press, setRow };
}

test("QSLOT23-F1: the IWD2 configure bar assigns a quick item instead of using it", () => {
	const h = barHarness();
	h.setRow({ 0: ACT.QSLOT1, 1: ACT.QSLOT2, 4: ACT.QSLOT5 }); // the bar's ordinary row
	h.vars.set("SettingButtons", 1);
	h.vars.set("QuickSlotButton", 5);
	h.pc.PCStats.QSlots = new Array(12).fill(0);
	assert.deepEqual(h.press(actionQItem1Pressed), [], "no UseItem in configure mode");
	assert.equal(
		h.pc.PCStats.QSlots[5],
		ACT.IWDQITEM,
		"SaveActionButton writes ACT_IWDQITEM into QSlots[QuickSlotButton]",
	);
	// leave configure mode: the same press uses the item again (preservation)
	h.vars.set("SettingButtons", 0);
	assert.deepEqual(h.press(actionQItem1Pressed), [["UseItem", -2, ACT.QSLOT1, -1]]);
	assert.deepEqual(h.press(actionQItem5Pressed), [["UseItem", -2, ACT.QSLOT5, -1]]);
	assert.deepEqual(h.press(actionQItem2Pressed), [["UseItem", -2, ACT.QSLOT2, -1]]);
});

test("QSLOT23-F2: an ACT_IWDQITEM button answers DISABLED for empty and vanished items", () => {
	const h = barHarness();
	const refreshWith = (rowIdx, action) => {
		h.setRow({ [rowIdx]: action });
		return h.win.getControl(rowIdx).state;
	};
	// `SetQSlotBtn (btn, pc, action - ACT_IWDQITEM, i, action)`: the row's action picks the
	// QuickItemSlots index, so ACT_IWDQITEM on row 3 reads QuickItemSlots[0].
	h.pc.PCStats.QuickItemSlots[0] = 0xffff;
	assert.equal(
		refreshWith(3, ACT.IWDQITEM),
		ButtonState.DISABLED,
		"an unassigned IWD2 quick item is disabled (ActionsWindow.py:1401–1402)",
	);
	h.pc.PCStats.QuickItemSlots[0] = 25; // assigned, but the inventory slot holds nothing
	assert.equal(
		refreshWith(3, ACT.IWDQITEM),
		ButtonState.DISABLED,
		"a vanished IWD2 quick item is disabled (ActionsWindow.py:1399–1400)",
	);
	// control: the same empty slot on a BG2 quick-slot button stays UNPRESSED
	h.pc.PCStats.QuickItemSlots[3] = 0xffff;
	assert.equal(
		refreshWith(3, ACT.QSLOT1),
		ButtonState.UNPRESSED,
		"the ACT_QSLOT1 arm has no DISABLED branch upstream",
	);
});

// ---------------------------------------------------------------------------------------------
// SCENE23-F4 — the ARE ambient interval wraps in the 32-bit tick_t.
test("SCENE23-F4: the ambient interval wraps like `interval * 1000` in tick_t", () => {
	// The audit's measured case: raw 4294968 ms → 4294968000 mod 2^32 = 704.
	assert.equal(Math.imul(4294968, 1000) >>> 0, 704);
	const src = readFileSync(
		new URL("../src/plugins/AREImporter/AREFormat.js", import.meta.url),
		"utf8",
	);
	assert.match(src, /Math\.imul\(rd\.readDword\(\), 1000\) >>> 0; \/\/ ms in the engine/);
	assert.doesNotMatch(src, /rd\.readDword\(\) \* 1000; \/\/ ms in the engine/);
});

// ---------------------------------------------------------------------------------------------
// UE-SCR-1 — a throwing script is logged once per instance and message, not once per tick.
test("UE-SCR-1: a script that throws every tick logs one ERROR, and a new message logs again", () => {
	const a = new Actor({});
	a.svc = () => ({ hasFeature: () => false, gameControl: null, game: null });
	a.Type = ScriptableType.ST_ACTOR;
	a.scriptName = "BROKEN";
	a.CurrentActionInterruptible = true;
	let message = "boom";
	let calls = 0;
	a.Scripts[0] = {
		update() {
			calls++;
			throw new TypeError(message);
		},
		getName: () => "BROKEN",
		dead: false,
	};
	const linesBefore = logLines.length;
	for (let i = 0; i < 10; i++) a.executeScript(1);
	message = "other";
	for (let i = 0; i < 10; i++) a.executeScript(1);
	assert.equal(calls, 20, "the script keeps being evaluated every tick");
	const mine = logLines.slice(linesBefore).filter((l) => l.includes("Script BROKEN failed"));
	assert.equal(mine.length, 2, `one line per distinct failure, got ${mine.length}`);
	assert.match(mine[0], /boom/);
	assert.match(mine[1], /other/);
});
