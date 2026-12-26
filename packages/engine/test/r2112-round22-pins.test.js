// r2112 — round 22's four audits (casting, saves, drag-and-drop) shipped four defects plus two
// stale-cite/doc rows. Each is pinned here:
//   DRAG22-F1 (P1)  `DropDraggedItem` kept the ieDword `QuerySlotType` answer where the oracle
//                   narrows it to `int Slottype` (GUIScript.cpp:9485, :9499). Every backpack row
//                   of the shipped slottype.2da is `-1`, so in the port `slottype !== -1` held,
//                   `slottype & SLOT_WEAPON` was non-zero and `CanUseItemType` never reached its
//                   `-1 → SLOT_INVENTORY` shortcut (Interface.cpp:2929–2931): a potion or misc
//                   item could not be dragged between backpack slots at all, and a wielded
//                   cursed weapon refused *every* backpack drop (GUIScript.cpp:9530 skips that
//                   gate for `Slottype == -1`).
//   DRAG22-F2 (P3)  the split-amount window painted an invented item-description icon; upstream
//                   `OpenItemAmountWindow` touches only controls 0, 6, 4, 3, 2, 1
//                   (InventoryCommon.py:671–751).
//   DRAG22-F3 (P4)  `StackAmount<=1` owes an `UpdateSlot (pc, UsedSlot-1)` (:701–703) that the
//                   port's collapsed test dropped.
//   DRAG22-F4 (P4)  with nothing on the cursor the binding answers `None` (:9450–9452), not 0.
//   SAVE22-F1 (P4)  `Damage`'s MOD_PERCENT multiplies an `ieDword` by an `int` (:4329): 32-bit
//                   wrap first, division after. Double precision rounded the product.
//   cast22    (P4)  a rule-12 marker on the missing-spell log (GSUtils.cpp:2218 is silent) and
//                   the SpellCast cite range (:1346–1414, not :1423).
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
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { getScriptingView, WindowScriptingRef } from "../src/core/GUI/GUIScriptInterface.js";
import { WindowAction } from "../src/core/GUI/Window.js";
import { dragItem as putOnCursor, SlotTable } from "../src/core/Interface.js";
import { ASI, CREItem, SLOT } from "../src/core/Inventory.js";
import { Actor, MOD_TYPE } from "../src/core/Scriptable/Actor.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { Table } from "../src/core/Table.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";
import { openItemAmountWindow } from "../src/GUIScripts/InventoryCommon.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { dropDraggedItem, isDraggingItem } from "../src/plugins/GUIScript/GUIScript.js";

// ---------------------------------------------------------------------------------------------
// The shipped slot table: rows named by slot index, field 0 = SLOTTYPE (Interface.cpp:2730–2800).
// Every backpack row carries -1, which Table reads as the ieDword 0xFFFFFFFF.
const slottypeTable = new Table(UNHARDCODED_BG2EE["slottype.2da"], "slottype");
const slotTable = new SlotTable(slottypeTable, () => false);

const rows = [];
for (let row = 0; row < slottypeTable.getRowCount(); row++) {
	const cre = slotTable.querySlot(row);
	rows.push({ row, cre, type: slotTable.querySlotType(cre) });
}
const backpackRows = rows.filter((r) => r.type === 0xffffffff);

/** The oracle's `int Slottype` for a GUI slot value. */
function oracleSlotType(row) {
	return slotTable.querySlotType(slotTable.querySlot(row)) | 0;
}

/** A one-item ITM record: a potion (no weapon header, no equipment ability). */
function potionItem() {
	return {
		ItemResRef: "POTN02",
		ItemExcl: 0,
		ItemIcon: "IPOTN02",
		DescriptionIcon: "IPOTN02",
		SlotMask: SLOT.ITEM | SLOT.POTION | SLOT.INVENTORY,
		MaxStackAmount: 20,
		extHeaders: [],
		getWeaponHeader: () => null,
		getWeaponHeaderNumber: () => 0xffff,
		getExtHeader: () => null,
		getEquipmentHeaderNumber: () => 0xffff,
		getItemName: () => 1,
		getItemDesc: () => 2,
	};
}

/**
 * One actor, one ITM, the shipped slot table, a message log and the recorded
 * `CanUseItemType` arguments. `canUse` mirrors Interface::CanUseItemType's two laws that matter
 * here: the `-1 → SLOT_INVENTORY` shortcut, and the equip-feedback refusal for a potion.
 */
function world({ cursedWeapon = false } = {}) {
	const item = potionItem();
	const messages = [];
	const seen = [];
	const added = [];

	const actor = {
		Pos: { x: 0, y: 0 },
		InParty: 1,
		PCStats: { getHeaderForSlot: () => 0 },
		inventory: {
			getSlotItem: (slot) => (slot === 30 ? { ...creItem(), Slot: slot } : null),
			getEquipExclusion: () => 0,
			getUsedWeapon: () => ({
				item: cursedWeapon ? { ItemResRef: "SW1H99", Flags: 0x400 } : null,
			}),
			addSlotItem: (slotitem, slot, type, ranged) => {
				added.push({ slot, type, ranged });
				return ASI.SUCCESS;
			},
			whyCantEquip: () => 99,
		},
		refreshEffects() {},
		reinitQuickSlots() {},
		getScriptName: () => "PC1",
		getCurrentArea: () => ({ getPile: () => ({ addItem: () => ASI.SUCCESS }) }),
		getStat: () => 0,
	};

	const gs = {
		gameData: {
			GoldResRef: "GOLD",
			getItem: () => item,
			freeItem: () => {},
			getAnySprite: (ref, _dir, frame) => ({ ref, frame }),
			getBAMSprite: (ref, _dir, frame) => ({ ref, frame }),
			getItemSound: () => null,
			getMiscRule: () => 500, // MAX_DRAGGING_DISTANCE
			loadTable: () => null,
		},
		getGame: () => ({
			slotTable,
			partyGold: 0,
			getSelectedPCSingle: () => actor,
			getFirstSelectedPC: () => actor,
			findPC: () => actor,
		}),
		displaymsg: {
			displayStringRef: () => {},
			displayConstantString: (ref) => messages.push(ref),
			displayString: () => {},
		},
		itemTypes: {
			canUseItemType: (type, _item, _actor, feedback, _equipped, say) => {
				seen.push(type);
				// Interface.cpp:2929–2931 — "inventory is a special case, we allow any items to
				// enter it".
				if (type === -1) return SLOT.INVENTORY;
				// A potion has no equipment ability and no weapon header, so the equip-feedback
				// law (Interface.js canUseItemType) refuses with HCStrings::ItemUnusable.
				if (feedback) say?.(HCStrings.ItemUnusable);
				return 0;
			},
		},
		playSound: () => {},
		setEventFlag: () => {},
		hasFeature: () => false,
		gameType: "bg2ee",
	};

	return { gs, actor, item, messages, seen, added };
}

/** One identified potion stack of two (a CREItem, as coreDragItem takes). */
function creItem() {
	const it = new CREItem();
	it.ItemResRef = "POTN02";
	it.Usages = [2, 0, 0];
	it.Flags = 0x1; // identified
	it.MaxStackAmount = 20;
	return it;
}

test("DRAG22-F1: a potion drops between backpack slots (int Slottype == -1)", () => {
	assert.equal(backpackRows.length, 16, "the shipped bg2ee table has 16 backpack rows");
	assert.equal(backpackRows[0].type, 0xffffffff, "their SLOTTYPE reads as the ieDword 0xFFFFFFFF");
	const src = backpackRows[0];
	const dst = backpackRows[2];
	assert.equal(oracleSlotType(dst.row), -1, "the oracle's int Slottype for a backpack row is -1");

	const w = world();
	putOnCursor(creItem(), w.gs.gameData); // Interface::DragItem (:3141–3155)
	assert.equal(isDraggingItem(w.gs), true, "the potion is on the cursor");

	const res = dropDraggedItem(w.gs, w.actor, dst.row);
	assert.equal(
		w.seen.at(-1),
		-1,
		"CanUseItemType is asked with the signed -1 (GUIScript.cpp:9499)",
	);
	assert.equal(res, ASI.SUCCESS, "the drop succeeds");
	assert.deepEqual(
		w.added.map((a) => a.type),
		[SLOT.INVENTORY],
		"AddSlotItem gets the inventory mask, not an equip mask",
	);
	assert.equal(w.added.at(-1).slot, dst.cre);
	assert.deepEqual(w.messages, [], "no ItemUnusable feedback");
	assert.equal(isDraggingItem(w.gs), false, "the cursor is cleared");
});

test("DRAG22-F1: a wielded cursed weapon does not refuse a backpack drop (GUIScript.cpp:9530)", () => {
	const src = backpackRows[1];
	const dst = backpackRows[3];
	const w = world({ cursedWeapon: true });
	putOnCursor(creItem(), w.gs.gameData);
	const res = dropDraggedItem(w.gs, w.actor, dst.row);
	assert.equal(w.seen.at(-1), -1, "Slottype == -1 short-circuits the weapon gate");
	assert.equal(res, ASI.SUCCESS);
	assert.deepEqual(w.messages, [], "no HCStrings::Cursed");
});

test("DRAG22-F1 preservation: a real equip slot still runs the gate and refuses a potion", () => {
	// Row 1 of the shipped table is the helmet slot: SLOTTYPE 1, not -1.
	const helmRow = rows.find((r) => r.type === SLOT.HELM);
	assert.ok(helmRow, "the shipped table has a helmet row");
	const w = world();
	putOnCursor(creItem(), w.gs.gameData);
	const res = dropDraggedItem(w.gs, w.actor, helmRow.row);
	assert.equal(res, ASI.FAILED, "a potion cannot be worn on the head");
	assert.equal(w.seen.at(-1), oracleSlotType(helmRow.row), "the equip mask is passed through");
	assert.deepEqual(
		w.messages,
		[HCStrings.ItemUnusable],
		"ItemUnusable, as Interface::CanUseItemType says",
	);
	assert.equal(isDraggingItem(w.gs), true, "the item stays on the cursor");
});

test("DRAG22-F4: nothing on the cursor answers None (GUIScript.cpp:9450–9452)", () => {
	const w = world();
	assert.equal(isDraggingItem(w.gs), false);
	assert.equal(dropDraggedItem(w.gs, w.actor, -3), null, "Py_RETURN_NONE, not 0");
});

// ---------------------------------------------------------------------------------------------
// The split-amount window.
const logLines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg?.owner === "GUIScript") logLines.push(msg.message);
	},
	flush() {},
});
toggleLogging(true);
function withLog(run) {
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.DEBUG);
	try {
		return run();
	} finally {
		setMainLogLevel(previous);
	}
}

function fakeControl(id) {
	return {
		id,
		text: "",
		state: null,
		touched: [],
		setText(t) {
			this.text = t;
			this.touched.push("setText");
		},
		setState(s) {
			this.state = s;
			this.touched.push("setState");
		},
		setFlags() {
			this.touched.push("setFlags");
		},
		setPicture() {},
		stackPicture() {},
		setColor() {},
		setFrameSize(size) {
			this.size = size;
		},
		setTooltip() {},
		setAction(type) {
			this.actionType = type;
		},
		setActionInterval() {},
		makeDefault() {
			return this;
		},
		makeEscape() {
			return this;
		},
		queryText() {
			return this.text;
		},
	};
}

/**
 * The split dialog's scene: `stack` potions in slot 30, the GUIINV window double, and a
 * registered `WIN_INV` view so the real `updateSlot` can run (it would otherwise throw on the
 * null view — which is exactly why the old test's redraw seam was dead).
 */
function amountHarness({ stack }) {
	const controls = new Map();
	const windows = [];
	const effectsQueries = [];
	const svc = {
		gameType: "bg2ee",
		GameGetSelectedPCSingle: () => pc,
		getString: (ref) => `s${ref}`,
		isPST: () => false,
		SetGlobal: () => {},
		evaluateString: () => false,
		loadWindow: () => {
			const win = {
				handlers: {},
				getControl(cid) {
					if (!controls.has(cid)) controls.set(cid, fakeControl(cid));
					return controls.get(cid);
				},
				setFlags() {},
				setEventHandler(action, fn) {
					win.handlers[action] = fn;
				},
				close() {
					win.handlers[WindowAction.Closed]?.();
				},
				displayModal() {},
				setFocused() {},
			};
			windows.push(win);
			return win;
		},
		gs: {
			gameData: {
				getItem: () => potionItem(),
				freeItem: () => {},
				getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 8, h: 8 } }),
				getMiscRule: () => 0,
				loadTable: () => null,
				GoldResRef: "GOLD",
			},
			getGame: () => ({
				slotTable: {
					slots: Array.from({ length: 54 }, () => ({})),
					querySlot: (i) => i,
					// getSlotType (the only caller inside UpdateSlot) asks for the effects; the mere
					// GetSlotItem reads above ask querySlot alone, so this is the redraw's fingerprint.
					querySlotEffects: (i) => {
						effectsQueries.push(i);
						return 0;
					},
					querySlotType: () => SLOT.INVENTORY,
					querySlotID: () => 3,
					querySlotTip: () => 0,
					querySlotFlags: () => 0,
					querySlotResRef: () => "*",
				},
				getSelectedPCSingle: () => pc,
				getPartySize: () => 1,
				findPC: () => pc,
			}),
			itemTypes: { checkItemType: () => false, canUseItemType: () => SLOT.ALL },
			displaymsg: { displayStringRef: () => {}, displayConstantString: () => {} },
			hasFeature: () => 0,
			setEventFlag() {},
		},
	};
	const pc = {
		InParty: 1,
		Pos: { x: 0, y: 0 },
		getScriptName: () => "PC1",
		inventory: {
			getSlotItem: () => ({ ...creItem(), Usages: [stack, 0, 0] }),
			findSlotRangedWeapon: () => 0,
		},
		PCStats: { getHeaderForSlot: () => 0 },
		getQuickSlot: () => 0xffff,
		getAbilityBonus: () => 0,
		getStat: () => 0,
	};
	return { svc, pc, controls, windows, effectsQueries };
}

/** Register a `WIN_INV` view whose control lookup answers null (UpdateSlot's early return). */
function withView(run) {
	const ref = new WindowScriptingRef({ getControl: () => null }, 0, "WIN_INV");
	assert.equal(ScriptEngine.registerScriptingRef(ref), true, "the WIN_INV alias registers");
	try {
		assert.notEqual(getScriptingView("WIN_INV"), null, "and resolves for UpdateSlot");
		return run();
	} finally {
		ScriptEngine.unregisterScriptingRef(ref);
	}
}

test("DRAG22-F2: the split window never asks for the description icon (control 7)", () => {
	const h = amountHarness({ stack: 6 });
	withView(() => openItemAmountWindow(h.svc, { value: 30 }, false));
	assert.equal(h.windows.length, 1, "the dialog opened");
	assert.equal(h.controls.has(7), false, "control 7 is not part of OpenItemAmountWindow");
	assert.deepEqual(
		[...h.controls.keys()].sort((a, b) => a - b),
		[0, 1, 2, 3, 4, 6],
		"InventoryCommon.py:671–751 touches 0, 6, 4, 3, 2, 1 only",
	);
	h.windows.at(-1).close();
});

test("DRAG22-F3: a single-unit stack still redraws the slot (InventoryCommon.py:701–703)", () => {
	const h = amountHarness({ stack: 1 });
	h.effectsQueries.length = 0;
	const opened = withView(() => openItemAmountWindow(h.svc, { value: 30 }, false));
	assert.equal(opened, undefined, "no dialog for a stack of one");
	assert.deepEqual(h.windows, [], "no window was loaded");
	assert.ok(
		h.effectsQueries.includes(30),
		`UpdateSlot(pc, UsedSlot-1) ran getSlotType(slot 30) — got ${JSON.stringify(h.effectsQueries)}`,
	);
});

test("DRAG22-F3 preservation: a non-stackable item returns before any redraw (:694–695)", () => {
	const h = amountHarness({ stack: 1 });
	h.svc.gs.gameData.getItem = () => ({ ...potionItem(), MaxStackAmount: 1 });
	h.effectsQueries.length = 0;
	const opened = withView(() => openItemAmountWindow(h.svc, { value: 30 }, false));
	assert.equal(opened, undefined);
	assert.deepEqual(h.windows, []);
	assert.deepEqual(h.effectsQueries, [], "the MaxStackAmount exit owes no UpdateSlot");
});

// ---------------------------------------------------------------------------------------------
// SAVE22-F1 — Actor::Damage MOD_PERCENT (Actor.cpp:4329).
function mkTarget(hp, maxHp) {
	const t = new Actor({});
	t.maximumValues[IE.IE_HITPOINTS] = 0; // lift the clamp to observe raw HP
	t.BaseStats[IE.IE_HITPOINTS] = hp;
	t.Modified[IE.IE_HITPOINTS] = hp;
	t.Modified[IE.IE_MAXHITPOINTS] = maxHp;
	t.Modified[IE.IE_EA] = 30; // below EA_GOODCUTOFF: no difficulty modifier
	return t;
}

test("SAVE22-F1: MOD_PERCENT wraps the ieDword*int product before dividing (Actor.cpp:4329)", () => {
	const maxHp = 1000000007;
	const dmg = 1000000009;
	// The oracle's arithmetic, independently: `ieDword * int` promotes to unsigned 32-bit, so
	// the product is taken mod 2^32 and only then divided (unsigned, truncating).
	const product = (BigInt(maxHp) * BigInt(dmg)) % 2n ** 32n;
	const expected = Number(product / 100n);
	// Guard the premise: this case must be one where double precision cannot stand in.
	const exact = (BigInt(maxHp) * BigInt(dmg)) / 100n;
	assert.ok(product > 2n ** 32n / 4n, "the product really wraps far above INT_MAX");
	assert.notEqual(Number(exact), expected, "and double precision would answer differently");

	const t = mkTarget(30000000, maxHp);
	const ret = t.damage(dmg, 0, null, MOD_TYPE.PERCENT);
	assert.equal(ret, expected, `oracle ${expected}, double-precision ${Number(exact)}`);
});

// ---------------------------------------------------------------------------------------------
// cast22 — the two documentation rows.
test("cast22: the missing-spell log is a marked rule-12 addition; SpellCast cites :1346–1414", () => {
	const gsutils = readFileSync(
		new URL("../src/core/GameScript/GSUtils.js", import.meta.url),
		"utf8",
	);
	assert.match(
		gsutils,
		/port addition \(rule 12\)[\s\S]{0,200}Cast spell \$\{sender\.SpellResRef\} not found/,
		"GSUtils.cpp:2218 is silent, so the log must say it is ours",
	);
	const scriptable = readFileSync(
		new URL("../src/core/Scriptable/Scriptable.js", import.meta.url),
		"utf8",
	);
	assert.match(scriptable, /SpellCast \(Scriptable\.cpp:1346–1414\)/);
	assert.doesNotMatch(scriptable, /SpellCast \(Scriptable\.cpp:1346–1423\)/);
});
