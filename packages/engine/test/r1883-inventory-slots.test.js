// r1883 — the non-PST slot law, `UpdateSlot` (InventoryCommon.py:753–863): the sprite
// backgrounds behind an occupied slot (PST's IVSLOT :821–823, IWD2's quiver STONSLOT
// :824–826 — both dropped by the port), the empty slot's double-press (:849–851) and the
// four button states the slot's contents decide (:853–865).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { SLOT } from "../src/core/Inventory.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { setSlotMap, updateSlot } from "../src/GUIScripts/InventoryCommon.js";

const sprite = (ref, which = 0) => ({ ref, which, Frame: { x: 0, y: 0, w: 40, h: 40 } });

/** One authored slot: `id` is the CHU control, `type` the SLOT bitfield, `resref`
 * the empty-slot art. */
function makeSlot({ id = 5, type = SLOT.INVENTORY, resref = "", tip = 1200, flags = 0 } = {}) {
	return { id, type, resref, tip, flags };
}

function harness({ gameType = "bg2ee", slot = makeSlot(), item = null, equipSlot = 999 } = {}) {
	const drawn = [];
	const spriteSheets = [];
	const button = new Button(new Region(0, 0, 40, 40));
	const table = {
		slots: Array.from({ length: 40 }, () => ({})),
		querySlot: (i) => i,
		querySlotEffects: () => 0,
		querySlotType: (i) => (i === 5 ? slot.type : 0),
		querySlotID: (i) => (i === 5 ? slot.id : -1),
		querySlotTip: (i) => (i === 5 ? slot.tip : 0),
		querySlotFlags: (i) => (i === 5 ? slot.flags : 0),
		querySlotResRef: (i) => (i === 5 ? slot.resref : ""),
		findSlot: (i) => i,
	};
	const gs = {
		game: { slotTable: table },
		getGame: () => gs.game,
		getVar: () => 0,
		getString: (ref) => `<${ref}>`,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => ({
				ItemIcon: "ISW1H01",
				MaxStackAmount: 1,
				ItemName: 1,
				ItemNameIdentified: 1,
				ItemType: 0,
				extHeaders: [],
				Flags: 0,
				LoreToID: 0,
				Enchantment: 0,
				getItemName: () => "Long Sword",
			}),
			getAnySprite: (ref, _x, which) => {
				drawn.push([ref, which]);
				return sprite(ref, which);
			},
			getFactoryResource: (ref) => {
				spriteSheets.push(ref);
				return {
					getFrame: (frame, cycle) => {
						sheets.push([ref, cycle, frame]);
						return sprite(ref, `${cycle}:${frame}`);
					},
				};
			},
		},
		itemTypes: { canUseItemType: () => 0, checkItemType: () => false },
	};
	const sheets = [];
	const pc = {
		inventory: { getSlotItem: () => item, getEquippedSlot: () => equipSlot },
		PCStats: { QuickWeaponSlots: [], getHeaderForSlot: () => -1 },
		getStat: () => 0,
	};
	// InventoryCommon.py:756 — `Window = GemRB.GetView ("WIN_INV")`, so the harness aliases a
	// window the way bg2/GUIINV.py:27 does. `getWindow` is a throwing getter: that facade name
	// is retired (r2088/FA-50) and reading it must fail.
	const window = {
		getControl: (id) => (id === slot.id ? button : null),
		// The eviction path of View.AddAlias calls this on the incumbent, so it has to really
		// unregister — a no-op would leave the previous harness's window aliased.
		removeScriptingRef: (ref) => ScriptEngine.unregisterScriptingRef(ref),
		assignScriptingRef: (id, group) => {
			const ref = {
				Id: id,
				scriptingGroup: () => group,
				getObject: () => window,
				removeScriptingRef: (self) => ScriptEngine.unregisterScriptingRef(self),
			};
			return ScriptEngine.registerScriptingRef(ref) ? ref : null;
		},
	};
	// A previous harness in this file may still own the group; the registry is process-global
	// (ScriptEngine.GUIDict), so the fake clears it before aliasing itself.
	ScriptEngine.GUIDict.delete("win_inv");
	viewAddAlias(window, "WIN_INV", 0, true);
	const svc = {
		gs,
		gameType,
		getFont: () => ({}),
		get getWindow() {
			throw new Error("UpdateSlot must read the WIN_INV view alias, not svc.getWindow");
		},
		GameGetSelectedPCSingle: () => pc,
		refresh: () => {},
	};
	return { svc, gs, pc, button, drawn, spriteSheets, sheets };
}

const ITEM = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Usages0: 1, Flags: 0 };

test("UpdateSlot: an empty inventory slot is LOCKED and its double press opens the amount window (:849–853)", () => {
	const { svc, pc, button } = harness({ slot: makeSlot({ resref: "SLOTBG" }) });
	updateSlot(svc, pc, 4);
	assert.equal(button.state, ButtonState.LOCKED, ":853");
	assert.equal(button.supportsAction(ControlAction.DoubleClick), true, ":851");
	assert.equal(
		button.supportsAction(ControlAction.Click),
		false,
		"no press handler while empty (:848)",
	);
	assert.equal(button.supportsAction(ControlAction.RightClick), false);
	assert.equal(button.supportsAction(ControlAction.ShiftClick), false);
});

test("UpdateSlot: an empty slot's authored background is drawn and its tip set (:828–847)", () => {
	const { svc, pc, button, drawn } = harness({ slot: makeSlot({ resref: "SLOTBG" }) });
	updateSlot(svc, pc, 4);
	assert.deepEqual(
		drawn.filter(([ref]) => ref === "SLOTBG"),
		[["SLOTBG", 0]],
		"the slot's ResRef art",
	);
	assert.equal(button.tooltip, "<1200>", "SlotType.Tip");
});

test('UpdateSlot: a "" ResRef hides the art and clears the hint (:834–838)', () => {
	const { svc, pc, button } = harness({ slot: makeSlot({ resref: "" }) });
	updateSlot(svc, pc, 4);
	assert.equal(button.tooltip, "", "an authored empty slot has no hint");
});

test("UpdateSlot: an occupied inventory-type slot stays UNPRESSED (:855–856)", () => {
	const { svc, pc, button } = harness({ item: ITEM });
	updateSlot(svc, pc, 4);
	assert.equal(button.state, ButtonState.UNPRESSED);
});

test("UpdateSlot: an equipment slot never offers a drop while nothing is dragged (:857–860)", () => {
	const { svc, pc, button } = harness({ slot: makeSlot({ id: 7, type: SLOT.WEAPON }), item: ITEM });
	updateSlot(svc, pc, 4);
	assert.equal(button.state, ButtonState.UNPRESSED, 'no drag → CanUseItemType(Type, "") is 0');
});

test("UpdateSlot: the equipped quick slot is FAKEDISABLED (:862–865)", () => {
	const { svc, pc, button } = harness({
		slot: makeSlot({ id: 7, type: SLOT.WEAPON }),
		item: ITEM,
		equipSlot: 5, // GetEquippedQuickSlot answers native slot 5; slot + 1 === 5
	});
	updateSlot(svc, pc, 4);
	assert.equal(button.state, ButtonState.FAKEDISABLED);

	// A different equipped slot leaves the button alone.
	const other = harness({
		slot: makeSlot({ id: 7, type: SLOT.WEAPON }),
		item: ITEM,
		equipSlot: 6,
	});
	updateSlot(other.svc, other.pc, 4);
	assert.equal(other.button.state, ButtonState.UNPRESSED);
});

test("UpdateSlot: PST paints IVSLOT behind an occupied item (:821–823)", () => {
	// PST resolves the display slot through its SlotMap (r2028, :772–773), so the page must
	// have installed an avslots row before UpdateSlot can reach the item branch.
	setSlotMap([0, 1, 2, 3, 4]);
	const pst = harness({ gameType: "pst", item: ITEM });
	updateSlot(pst.svc, pst.pc, 4);
	assert.deepEqual(pst.spriteSheets, ["IVSLOT"]);
	assert.deepEqual(
		pst.sheets.map(([, cycle, frame]) => [cycle, frame]),
		[
			[0, 0],
			[0, 0],
			[0, 0],
			[0, 0],
		],
		':822 — SetSprites ("IVSLOT", 0, 0, 0, 0, 0)',
	);

	setSlotMap(null);
	// BG2 never asks for it, occupied or not.
	const bg2 = harness({ gameType: "bg2ee", item: ITEM });
	updateSlot(bg2.svc, bg2.pc, 4);
	assert.deepEqual(bg2.spriteSheets, []);
});

test("UpdateSlot: IWD2's quiver slots (15/16/17) use STONSLOT cycle 3 + (controlID - 15) (:824–826)", () => {
	for (const [id, cycle] of [
		[15, 3],
		[16, 4],
		[17, 5],
	]) {
		const iwd2 = harness({
			gameType: "iwd2",
			slot: makeSlot({ id, type: SLOT.QUIVER }),
			item: ITEM,
		});
		updateSlot(iwd2.svc, iwd2.pc, 4);
		assert.deepEqual(iwd2.spriteSheets, ["STONSLOT"], `control ${id}`);
		assert.deepEqual(
			iwd2.sheets.map(([, c]) => c),
			[cycle, cycle, cycle, cycle],
			`control ${id} → cycle ${cycle}`,
		);
		assert.deepEqual(
			iwd2.sheets.map(([, , f]) => f),
			[0, 1, 2, 3],
			"the four state frames",
		);
	}

	// Any other IWD2 control id takes the ordinary path.
	const other = harness({
		gameType: "iwd2",
		slot: makeSlot({ id: 5, type: SLOT.QUIVER }),
		item: ITEM,
	});
	updateSlot(other.svc, other.pc, 4);
	assert.deepEqual(other.spriteSheets, []);
});

test("UpdateSlot: the slot argument is 0-based over GetSlotType (slot 4 reads native slot 5)", () => {
	const asked = [];
	const { svc, pc } = harness({ item: ITEM });
	const table = svc.gs.getGame().slotTable;
	const querySlot = table.querySlot;
	table.querySlot = (i) => {
		asked.push(i);
		return querySlot(i);
	};
	updateSlot(svc, pc, 4);
	assert.ok(asked.includes(5), "native slot 5 was queried");
	assert.equal(asked.includes(4), false, "never the raw 0-based index");
});
