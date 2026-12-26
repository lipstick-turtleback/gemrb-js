// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	closeCurrentStore,
	EventFlags,
	getCurrentStore,
	getEventFlag,
	resetEventFlag,
} from "../src/core/Interface.js";
import { IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import {
	LSR_FULL,
	LSR_INVALID,
	LSR_KNOWN,
	LSR_LEVEL,
	LSR_OK,
	LSR_STAT,
} from "../src/core/Spellbook.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	bindItemSlotActions,
	ITM_ACTIONS,
	itemFunction,
	openItemInfoWindow,
} from "../src/GUIScripts/InventoryCommon.js";
import { cannotLearnSlotSpell, hasSpell, learnFromScroll } from "../src/GUIScripts/Spellbook.js";

const LEARN_OPCODE = 147;

/** Mage-class CommonTables stub so the scroll-reading class gate resolves (GUICommon.py:316–331). */
function loadMageTables() {
	const stub = {
		classes: { queryField: () => "*", findTableValue: () => 0, getRowName: () => "MAGE" },
		clskills: { queryField: (_row, col) => (col === "BOOKTYPE" ? 0 : "*") },
		racetext: { findTableValue: () => 0, getRowName: () => "HUMAN" },
		racedata: { queryField: () => "*" },
		xplevel: { queryFieldSigned: () => 0 },
		strmod: { queryFieldSigned: () => 0 },
		strmodex: { queryFieldSigned: () => 0 },
		spldisp: { queryFieldSigned: () => 0 },
		itemtype: { queryField: () => "*" },
		ability: { queryField: () => "*" },
		clastext: { findTableValue: (_col, id) => (id === 1 ? 0 : -1), getRowName: () => "MAGE" },
	};
	loadCommonTables({
		loadTable: (name) => stub[name] ?? null,
		hasResource: (name) => name === "clastext",
	});
}

function fakeItem(resref, extHeaders, slots, extra = {}) {
	return {
		// A real engine Item carries its own resref as `Name` (Item.js:195); `ItemResRef` is
		// the slot field (FA-58).
		Name: resref,
		ItemResRef: resref,
		extHeaders,
		ItemType: extra.ItemType ?? 0,
		Dialog: extra.Dialog ?? "",
		DialogName: extra.DialogName ?? -1,
		LoreToID: extra.LoreToID ?? 0,
		getItemName: () => "Name",
		getItemDesc: () => "Desc",
		_slots: slots,
	};
}

function fakeGs(slotsForItem, stores = ["bag01"]) {
	return {
		itemTypes: {
			checkItemType: (item, slot) => item._slots.includes(slot),
			canUseItemType: () => 1,
		},
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => null,
			exists: (ref) => stores.includes(ref),
		},
		resolveEffect: (ref) => (ref === "Spell:Learn" ? LEARN_OPCODE : -1),
		getGame: () => ({ slotTable: { querySlot: (i) => 10 + i } }),
	};
}

test("GetItem's Function bits mirror the plugin's special-use detection (GUIScript.cpp:9164–9202)", () => {
	const gs = fakeGs([]);
	const potion = fakeItem("pot01", [{ features: [] }], [SLOT.POTION]);
	assert.equal(itemFunction(gs, potion).function, ITM_ACTIONS.DRINK);

	const bag = fakeItem("bag01", [{ features: [] }], [SLOT.BAG]);
	assert.equal(itemFunction(gs, bag).function, ITM_ACTIONS.STUFF);

	// a bag without a store file stays non-container (pst eye items, :9191–9198)
	const eye = fakeItem("eye01", [{ features: [] }], [SLOT.BAG]);
	assert.equal(itemFunction(gs, eye).function, 0);

	const scroll = fakeItem(
		"scr01",
		[{ features: [] }, { features: [{ Opcode: LEARN_OPCODE, Resource: "SPCL701" }] }],
		[SLOT.SCROLL],
	);
	const scrollFn = itemFunction(gs, scroll);
	assert.equal(scrollFn.function, ITM_ACTIONS.READ);
	assert.equal(scrollFn.spell, "SPCL701");

	// a scroll whose first 2nd-header feature is not Spell:Learn is not readable (:9176–9187)
	const plain = fakeItem(
		"scr02",
		[{ features: [] }, { features: [{ Opcode: 66, Resource: "X" }] }],
		[SLOT.SCROLL],
	);
	assert.equal(itemFunction(gs, plain).function, 0);

	// non-scroll with more abilities gets CAN_SELECT (:9188–9190)
	const sword = fakeItem("sw01", [{ features: [] }, { features: [] }], [SLOT.WEAPON]);
	assert.equal(itemFunction(gs, sword).function, ITM_ACTIONS.SELECT);
});

test("HasSpell finds a known spell by resref, case-insensitively (Spellbook.py:677–687)", () => {
	const pc = {
		spellbook: {
			getKnownSpellsCount: () => 2,
			getKnownSpell: (_t, _l, i) =>
				i === 0 ? { SpellResRef: "spcl601" } : { SpellResRef: "spcl802" },
		},
	};
	assert.equal(hasSpell(pc, 1, 2, "SPCL802"), 1);
	assert.equal(hasSpell(pc, 1, 2, "spcl999"), -1);
});

test("CannotLearnSlotSpell applies the scroll gates (Spellbook.py:706–730)", () => {
	const base = (level, knownCount, intelligence, difficulty) => ({
		pc: {
			getStat: (stat) => (stat === IE.IE_INT ? intelligence : 0),
			spellbook: {
				getKnownSpellsCount: () => knownCount,
				getKnownSpell: () => null,
			},
		},
		svc: {
			getSpell: () => ({ SpellLevel: level }),
			gs: { getVar: (name) => (name === "Difficulty Level" ? difficulty : 0) },
			// GemRB.GetAbilityBonus (GUIScript.cpp:10373–10415) — the intmod columns. The old
			// shape read `pc.getAbilityBonus` (Actor::GetAbilityBonus, `stat/2-5`), which answered
			// -5/-4 for every intelligence and made every scroll "spellbook full" (r2208,
			// R20-MAGIC-01); the actor no longer carries the seam at all.
			GetAbilityBonus: (_stat, column, value) => (column === 1 ? (value >= 13 ? 3 : 1) : 2),
		},
	});

	assert.equal(
		cannotLearnSlotSpell(base(3, 0, 18, 1).svc, base(3, 0, 18, 1).pc, "spcl301"),
		LSR_OK,
	);
	// a known spell is refused (LSR_KNOWN)
	const knownPc = {
		spellbook: {
			getKnownSpellsCount: () => 1,
			getKnownSpell: () => ({ SpellResRef: "spcl301" }),
		},
		getStat: () => 18,
	};
	assert.equal(cannotLearnSlotSpell(base(3, 0, 18, 1).svc, knownPc, "spcl301"), LSR_KNOWN);
	// core+ difficulty: level above the intelligence bonus (LSR_LEVEL)
	const weak = base(3, 0, 10, 2); // Core Rules, counted from 0 (DIFFSTART-2)
	assert.equal(cannotLearnSlotSpell(weak.svc, weak.pc, "spcl301"), LSR_LEVEL);
	const normal = base(3, 0, 10, 1);
	assert.equal(cannotLearnSlotSpell(normal.svc, normal.pc, "spcl301"), LSR_OK);
	// the wizard book for this level is full vs the INT bonus (LSR_FULL)
	const full = base(3, 2, 18, 1);
	assert.equal(cannotLearnSlotSpell(full.svc, full.pc, "spcl301"), LSR_FULL);
	// a missing spell logs and reports LSR_INVALID
	assert.equal(cannotLearnSlotSpell({ getSpell: () => null }, knownPc, "spcl301"), LSR_INVALID);
});

test("LearnFromScroll learns with the stats flags, consumes one scroll, fires the tutorial (Spellbook.py:880–896)", () => {
	const calls = [];
	const pc = {
		getStat: () => 0,
		learnSpell: (ref, flags, bookmask) => {
			calls.push({ ref, flags, bookmask });
			return LSR_OK;
		},
		inventory: {
			unEquipItem: (slot, force) => calls.push({ slot, force }),
			removeItem: (slot, count) => calls.push({ slot, count }),
		},
	};
	const globals = [];
	const svc = {
		gs: { getGame: () => ({ slotTable: { querySlot: (i) => i } }) },
		SetGlobal: (name, area, value) => globals.push({ name, area, value }),
	};
	assert.equal(learnFromScroll(svc, pc, 12, "scr01", "spcl701"), LSR_OK);
	assert.equal(calls[0].ref, "spcl701");
	assert.equal(calls[0].flags, 4 | 1); // LS_STATS | LS_ADDXP
	assert.equal(calls[0].bookmask, -1);
	assert.deepEqual(calls[1], { slot: 12, force: false });
	assert.deepEqual(calls[2], { slot: 12, count: 1 });
	assert.deepEqual(globals, []);

	// the BG2 tutorial scroll sets the global (Spellbook.py:893–895)
	learnFromScroll(svc, pc, 12, "ttscrl01", "spcl701");
	assert.deepEqual(globals, [{ name: "TutorialLesson", area: "GLOBAL", value: 20 }]);
});

test("The item description window dispatches special uses in the upstream order (InventoryCommon.py:455–516)", () => {
	const press = {};
	const made = [];
	const packs = [];
	function fakeControl() {
		return {
			text: "",
			state: 0,
			flags: 0,
			setText(t) {
				this.text = t;
			},
			setState(s) {
				this.state = s;
			},
			setFlags(f) {
				this.flags = f;
			},
			setPicture() {},
			setColor() {}, // :410–413 recolours the description's initials on BG2/EE
			makeDefault() {},
			setAction(_a, fn) {
				this.fn = fn;
			},
		};
	}
	const windows = {};
	const svc = {
		gs: {
			itemTypes: {
				checkItemType: (item, slot) => item._slots.includes(slot),
				canUseItemType: () => 1,
			},
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: (ref) => (ref.toLowerCase() === "scr01" ? scrollItem : potionItem), // ResRef compares case-insensitively
				exists: () => false,
				getAnySprite: () => null,
				// the resolver's home, which GemRB.GetItem's Function bits read (r2132)
				services: { resolveEffect: (ref) => (ref === "Spell:Learn" ? LEARN_OPCODE : -1) },
			},
			resolveEffect: (ref) => (ref === "Spell:Learn" ? LEARN_OPCODE : -1),
			getGame: () => ({ slotTable: { querySlot: (i) => 10 + i } }),
		},
		GameGetSelectedPCSingle: () => pc,
		loadWindow: (id, pack) => {
			packs.push([id, pack]);
			const win = {
				controls: {},
				getControl(id2) {
					if (!(id2 in this.controls)) this.controls[id2] = fakeControl();
					return this.controls[id2];
				},
				setEventProxy: () => {},
				displayModal: () => {},
				setFocused: () => {},
				close: () => {},
			};
			windows[id] = win;
			made.push(id);
			return win;
		},
		getString: (ref) => `Str${ref}`,
		getSpell: () => ({ SpellLevel: 3 }),
		// GemRB.GetAbilityBonus (GUIScript.cpp:10373–10415): the intmod columns for INT 18.
		GetAbilityBonus: (_stat, column) => (column === 1 ? 11 : 18),
		refresh: () => {},
		UseItem: (_actor, slot) => {
			press.use = slot;
		},
		playSound: (ref) => {
			press.sound = ref;
		},
		// InventoryCommon.py:960–968 — `GemRB.ExecuteString (text, pc)`; the sender is the
		// second argument (an actor object, GUIScript.cpp:7878–7899). The invented
		// `executeStringForActor` never existed on any facade (r2097).
		executeString: (text, actor) => {
			press.dialog = text;
			press.dialogActor = actor;
			return 1;
		},
		gameType: "bg2", // GameCheck reads GemRB.GameType
		SetGlobal: () => {},
	};
	const scrollItem = fakeItem(
		"scr01",
		[{ features: [] }, { features: [{ Opcode: LEARN_OPCODE, Resource: "spcl701" }] }],
		[SLOT.SCROLL],
	);
	const potionItem = fakeItem("pot01", [{ features: [{ Opcode: 66 }] }], [SLOT.POTION]);
	const pc = {
		getStat: (stat) => (stat === IE.IE_CLASS ? 1 : 20),
		getAbilityBonus: () => 2,
		inventory: {
			getSlotItem: () => ({
				ItemResRef: "scr01",
				Usages: [0, 0, 0],
				Flags: IE_INV_ITEM.IDENTIFIED,
			}),
			unEquipItem: (slot) => {
				press.unequipped = slot;
			},
			removeItem: (slot, count) => {
				press.removed = [slot, count];
				return true;
			},
		},
		learnSpell: () => LSR_OK,
		spellbook: { getKnownSpellsCount: () => 0, getKnownSpell: () => null },
	};

	loadMageTables();
	openItemInfoWindow(svc, { value: 4 }, false);
	// InventoryCommon.py:370 — the info window comes from the GUIINV pack, not the
	// main window pack.
	assert.deepEqual(packs.at(-1), [5, "GUIINV"]);
	// control 9 carries the Read strref (17104); ItemPress (:363–368) reads, then closes
	const use = windows[5].getControl(9);
	assert.equal(use.text, "Str17104");
	use.fn();
	assert.equal(press.unequipped, 14);
	assert.deepEqual(press.removed, [14, 1]);
	assert.equal(press.sound, "GAM_44"); // success sound
	assert.equal(made.at(-1), 7); // the error window
	assert.equal(windows[7].getControl(3).text, "Str10830");
	assert.equal(windows[7].getControl(0).text, "Str11973");

	// a full book answers the BG2 "full" strref and the failure sound. The limit is the intmod
	// column (GemRB.GetAbilityBonus, GUIScript.cpp:10373–10415), not an actor method (r2208).
	pc.spellbook.getKnownSpellsCount = () => 2;
	svc.GetAbilityBonus = () => 1;
	openItemInfoWindow(svc, { value: 4 }, false);
	windows[5].getControl(9).fn();
	assert.equal(press.sound, "EFF_M10");
	assert.equal(windows[7].getControl(3).text, "Str32097");
	resetCommonTables();
});

test("Dialog and familiar item uses reach the engine mechanisms (InventoryCommon.py:503–516)", () => {
	const press = {};
	const windows = {};
	function fakeControl() {
		return {
			text: "",
			setText(t) {
				this.text = t;
			},
			setState() {},
			setFlags() {},
			setPicture() {},
			setColor() {}, // :410–413 recolours the description's initials on BG2/EE
			makeDefault() {},
			setAction(_a, fn) {
				this.fn = fn;
			},
		};
	}
	const svc = {
		gs: {
			itemTypes: { checkItemType: () => false, canUseItemType: () => 1 },
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: (ref) => (ref.toLowerCase() === "fam01" ? familiarItem : talkItem),
				exists: () => false,
				getAnySprite: () => null,
			},
			resolveEffect: () => -1,
			getGame: () => ({ slotTable: { querySlot: (i) => 10 + i } }),
		},
		GameGetSelectedPCSingle: () => pc,
		loadWindow: (id) => {
			const win = {
				getControl: (id2) => {
					if (!(id2 in win.controls)) win.controls[id2] = fakeControl();
					return win.controls[id2];
				},
				controls: {},
				setEventProxy: () => {},
				displayModal: () => {},
				setFocused: () => {},
				close: () => {},
			};
			windows[id] = win;
			return win;
		},
		getString: (ref) => `Str${ref}`,
		refresh: () => {},
		UseItem: (_actor, slot) => {
			press.use = slot;
		},
		executeString: (text, actor) => {
			press.dialog = text;
			press.dialogActor = actor;
			return 1;
		},
		gameType: "bg2", // GameCheck reads GemRB.GameType
	};
	const talkItem = fakeItem("talk01", [{ features: [] }], [], {
		Dialog: "dlg01",
		DialogName: 1234,
	});
	const familiarItem = fakeItem("fam01", [{ features: [] }], [], { ItemType: 38 });
	const pc = {
		getStat: (stat) => (stat === IE.IE_CLASS ? 1 : 20),
		inventory: {
			getSlotItem: (slot) =>
				slot === 14
					? { ItemResRef: "fam01", Usages: [0, 0, 0], Flags: IE_INV_ITEM.UNDROPPABLE }
					: { ItemResRef: "talk01", Usages: [0, 0, 0], Flags: IE_INV_ITEM.IDENTIFIED },
			changeItemFlag: () => {},
		},
	};

	loadMageTables();
	openItemInfoWindow(svc, { value: 5 }, false);
	assert.equal(windows[5].getControl(9).text, "Str1234"); // 'talk to item' uses DialogName
	windows[5].getControl(9).fn();
	assert.equal(press.dialog, 'StartDialogOverride("dlg01",Myself,0,0,1)');
	assert.equal(
		press.dialogActor,
		pc,
		"the PC is ExecuteString's sender, so `Myself` is that actor",
	);

	openItemInfoWindow(svc, { value: 4 }, false);
	assert.equal(windows[5].getControl(9).text, "Str4373"); // Release Familiar
	windows[5].getControl(9).fn();
	// header 0, forced target 5, and the GUI slot (4) — GemRB.UseItem maps it through
	// core->QuerySlot itself (GUIScript.cpp:11379), so the binding sees the row, not 14.
	assert.equal(press.use, 4);
	resetCommonTables();
});

/** A mutable slot entry the plugin reads through getSlotItem. */
function makeSlotEntry(resref, flags = 0) {
	return { ItemResRef: resref, Usages: [5, 0, 0], Flags: flags };
}

test("The identify chain marks items identified through spell or scroll (InventoryCommon.py:970–1023)", () => {
	const press = {};
	const windows = {};
	function control() {
		return {
			text: "",
			state: 0,
			setText(t) {
				this.text = t;
			},
			setState(s) {
				this.state = s;
			},
			setFlags() {},
			setPicture() {},
			setColor() {}, // :410–413 recolours the description's initials on BG2/EE
			makeDefault() {},
			makeEscape() {},
			setAction(_a, fn) {
				this.fn = fn;
			},
		};
	}
	function makeWindow(id) {
		const win = {
			controls: {},
			getControl(cid) {
				if (!(cid in win.controls)) win.controls[cid] = control();
				return win.controls[cid];
			},
			setEventProxy: () => {},
			displayModal: () => {},
			setFocused: () => {},
			close: () => {},
		};
		windows[id] = win;
		return win;
	}

	const entry = makeSlotEntry("sw02");
	const unidentified = fakeItem("sw02", [{ features: [] }], [], { LoreToID: 99 });
	const pc = {
		getStat: (stat) => (stat === IE.IE_CLASS ? 1 : stat === IE.IE_LORE ? 5 : 20),
		getAbilityBonus: () => 2,
		inventory: {
			getSlotItem: () => entry,
			changeItemFlag: (_slot, flags, op) => {
				if (op === BitOp.OR) entry.Flags |= flags;
			},
			findItem: (ref) => (ref === "sw01" ? 20 : -1),
		},
		spellbook: { haveSpell: (ref) => ref === "SPCL462" },
		// actor method (Actor::UseItem), not the GUI facade binding
		useItem: () => true,
	};
	const svc = {
		gs: {
			itemTypes: { checkItemType: () => false, canUseItemType: () => 1 },
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: () => unidentified,
				exists: () => false,
				getAnySprite: () => null,
				getSpecialSpells: () => [{ resref: "SPCL462", flags: 1 }],
				loadTable: (name) =>
					name === "itemspec"
						? { getRowCount: () => 1, getRowName: () => "sw01", queryFieldSigned: () => 1 }
						: null,
			},
			resolveEffect: () => -1,
			getGame: () => ({ slotTable: { querySlot: (i) => 10 + i } }),
			getVar: () => 0,
		},
		GameGetSelectedPCSingle: () => pc,
		loadWindow: makeWindow,
		getString: (ref) => `Str${ref}`,
		refresh: () => {},
		UseItem: () => {},
		PlaySound: (index) => {
			press.default = index;
		},
		gameType: "bg2", // GameCheck reads GemRB.GameType
	};

	openItemInfoWindow(svc, { value: 4 }, false);
	// an unidentified item shows the Identify button (strref 14133)
	assert.equal(windows[5].getControl(8).text, "Str14133");
	windows[5].getControl(8).fn();

	assert.equal(windows[9].getControl(0).text, "Str17105");
	assert.equal(windows[9].getControl(1).text, "Str17106");
	assert.equal(windows[9].getControl(2).text, "Str13727");
	assert.equal(windows[9].getControl(3).text, "Str19394");
	windows[9].getControl(0).fn();

	assert.equal(press.default, 30); // DEF_IDENTIFY
	assert.ok(entry.Flags & IE_INV_ITEM.IDENTIFIED, "the spell identified the item");
	// reopened info: identified, so the label clears and no Identify button remains
	assert.equal(windows[5].getControl(0x1000000b).text, "");
	assert.notEqual(windows[5].getControl(8).text, "Str14133");

	// without the spell, the spell button is disabled and the scroll path works
	pc.spellbook.haveSpell = () => false;
	entry.Flags = 0;
	openItemInfoWindow(svc, { value: 4 }, false);
	assert.equal(windows[5].getControl(8).text, "Str14133");
	windows[5].getControl(8).fn();
	assert.equal(windows[9].getControl(0).state, 3); // ButtonState.DISABLED
	windows[9].getControl(1).fn();
	assert.ok(entry.Flags & IE_INV_ITEM.IDENTIFIED, "the identify scroll was used");
});

test("GUIEnhancement bits: auto-identify on transfer and open-container passthrough", () => {
	const actions = {};
	const button = {
		value: 4,
		setAction(action, fn) {
			actions[action] = fn;
		},
	};
	const entry = makeSlotEntry("sw02");
	const item = fakeItem("sw02", [{ features: [] }], [], { LoreToID: 99 });
	const pc = {
		getStat: (stat) => (stat === IE.IE_LORE ? 100 : 20),
		inventory: {
			getSlotItem: () => entry,
			changeItemFlag: (_slot, flags, op) => {
				if (op === BitOp.OR) entry.Flags |= flags;
			},
		},
	};
	const svc = {
		gs: {
			itemTypes: { checkItemType: () => false },
			gameData: { getItem: () => item, freeItem: () => {}, getItemSound: () => null },
			getGame: () => ({ slotTable: { querySlot: (i) => 10 + i } }),
			getVar: (name) => (name === "GUIEnhancements" ? 2 : 0), // GE_TRY_IDENTIFY_ON_TRANSFER
		},
		GameGetSelectedPCSingle: () => pc,
	};
	bindItemSlotActions(svc, button, 4, "inventory");
	assert.ok(entry.Flags & IE_INV_ITEM.IDENTIFIED, "the transfer bit auto-identifies");

	// GE_ALWAYS_OPEN_CONTAINER_ITEMS: the bag opens straight from the description page
	const bagEntry = makeSlotEntry("bag01", IE_INV_ITEM.IDENTIFIED);
	const bagItem = fakeItem("bag01", [{ features: [] }], [SLOT.BAG]);
	const closed = [];
	const svc2 = {
		gs: {
			itemTypes: { checkItemType: (it, slot) => it._slots.includes(slot), canUseItemType: () => 1 },
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: () => bagItem,
				exists: () => true,
				getAnySprite: () => null,
				// OpenItemWindow is GemRB.EnterStore(ResRef) (:953–958) → SetCurrentStore.
				getStore: (ref) => ({ Name: ref }),
			},
			resolveEffect: () => -1,
			getGame: () => ({ slotTable: { querySlot: (i) => 10 + i } }),
			getVar: (name) => (name === "GUIEnhancements" ? 4 : 0),
		},
		GameGetSelectedPCSingle: () => ({
			getStat: () => 20,
			inventory: { getSlotItem: () => bagEntry, changeItemFlag: () => {} },
		}),
		loadWindow: () => {
			const win = {
				controls: {},
				getControl(cid) {
					if (!(cid in win.controls)) win.controls[cid] = control();
					return win.controls[cid];
				},
				setEventProxy: () => {},
				displayModal: () => {},
				setFocused: () => {},
				close: () => closed.push(true),
			};
			return win;
		},
		getString: (ref) => `Str${ref}`,
		refresh: () => {},
		UseItem: () => {},
		gameType: "bg2", // GameCheck reads GemRB.GameType
	};
	function control() {
		return {
			text: "",
			setText(t) {
				this.text = t;
			},
			setState() {},
			setFlags() {},
			setPicture() {},
			setColor() {}, // :410–413 recolours the description's initials on BG2/EE
			makeDefault() {},
			setAction() {},
		};
	}
	openItemInfoWindow(svc2, { value: 4 }, false);
	assert.equal(getCurrentStore()?.Name, "bag01", "the bag became the current store");
	assert.ok(getEventFlag() & EventFlags.OPENSTORE, "EF_OPENSTORE armed");
	assert.deepEqual(closed, [true]);
	resetEventFlag(EventFlags.OPENSTORE);
	closeCurrentStore();
});

// Spellbook.py:880–896, GUIScript.cpp:8523–8526 and :8667–8675.
for (const [install, flag] of [
	["bg2-demo/game", "GRB_TEST_DATA"],
	["Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`Scribing a real scroll consumes one copy and refreshes actions in ${install}`, {
		skip: process.env[flag] !== "1",
	}, async (t) => {
		const { bootEngine } = await import("../src/boot.js");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { quiet } = await import("./helpers/boot-item-arena.js");
		const path = gameFolder(`${install}/`);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		resetCommonTables();
		loadCommonTables(eng.gameData);
		t.after(() => {
			resetCommonTables();
			resetEventFlag(EventFlags.ACTION);
		});
		const pc = eng.createPartyMember({
			classId: 1,
			level: 7,
			name: "MAGE",
			abilities: { int: 18 },
		});
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 0);
		const svc = eng.guiScriptSvc();
		const table = eng.game.slotTable;
		const idx = table.slots.findIndex((_, i) => {
			const slot = table.querySlot(i);
			return table.querySlotType(slot) & SLOT.INVENTORY && !pc.inventory.getSlotItem(slot);
		});
		assert.ok(idx >= 0);
		const slot = table.querySlot(idx);
		const ref = "SCRL67";
		const { spell } = itemFunction(svc.gs, eng.gameData.getItem(ref, true));
		assert.ok(spell);
		pc.inventory.addSlotItemRes(ref, slot, 3, 0, 0);
		assert.equal(pc.inventory.getSlotItem(slot).Usages[0], 3);
		assert.equal(cannotLearnSlotSpell(svc, pc, spell), LSR_OK);
		pc.luckyRoll = () => 1;
		resetEventFlag(EventFlags.ACTION);
		assert.equal(learnFromScroll(svc, pc, idx, ref, spell), LSR_OK);
		assert.equal(pc.inventory.getSlotItem(slot).Usages[0], 2);
		assert.equal(cannotLearnSlotSpell(svc, pc, spell), LSR_KNOWN);
		assert.ok(getEventFlag() & EventFlags.ACTION);
	});
}
