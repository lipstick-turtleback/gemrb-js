// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 5 (plan §5.2): the item/spell creation rows and the first
// resistance modifier — Item:CreateMagic (242 BG2:EE uses), Spell:Add (184),
// Item:CreateInventory (183), ColdResistanceModifier (160).
//
// These handlers reach into Inventory/Spellbook, so the corpus is a stub object that
// records the calls: the law being pinned is the *sequence and arguments* upstream
// passes, not the inventory implementation (that has its own pins).

import assert from "node:assert/strict";
import test from "node:test";
import { IE_IWD2_SPELL_INNATE, IE_IWD2_SPELL_SHAPE } from "../src/core/Spellbook.js";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	FX_DURATION,
	FX_RESULT,
	IE,
	IE_INV_ITEM,
	IE_SPELL_TYPE_INNATE,
	Inventory,
	LS_MEMO,
	OpcodeRegistry,
	SLOT_ONLYINVENTORY,
} from "../src/index.js";

const EFFECTS = {
	28: "ColdResistanceModifier",
	84: "MagicalFireResistanceModifier",
	111: "Item:CreateMagic",
	122: "Item:CreateInventory",
	171: "Spell:Add",
};

function setup(extra = {}) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature: () => false,
		roll: () => 1,
		resolveEffect: (name) => {
			for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
			return -1;
		},
		...extra,
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

/** A recording stand-in for Inventory: every call lands in `calls`. */
function recordingBag(
	calls,
	{ shieldEmpty = true, twoHanded = false, item = { EquippingFeatureCount: 0 } } = {},
) {
	return {
		setSlotItemRes: (...args) => calls.push(["setSlotItemRes", ...args]),
		getItemFlag: () => (twoHanded ? IE_INV_ITEM.TWOHANDED : 0),
		isSlotEmpty: () => shieldEmpty,
		getShieldSlot: () => 3,
		removeItem: (...args) => calls.push(["removeItem", ...args]),
		setEquippedSlot: (...args) => calls.push(["setEquippedSlot", ...args]),
		addSlotItemRes: (...args) => calls.push(["addSlotItemRes", ...args]),
		get item() {
			return item;
		},
	};
}

test("op 111 Item:CreateMagic defaults Parameter3/4 to Parameter1 and equips the magic slot (FXOpcodes.cpp:3713–3741)", () => {
	const calls = [];
	const reg = setup({ gameData: { getItem: () => ({ EquippingFeatureCount: 0 }) } });
	const a = new Actor({});
	a.inventory = recordingBag(calls);
	const effect = fx({ Opcode: 111, Resource: "SW1H01", Parameter1: 2 });
	const desc = reg.getOpcodeDesc(111);
	assert.equal(desc.name, "Item:CreateMagic");
	const ret = desc.fn(null, a, effect);
	assert.equal(effect.Parameter3, 2, "Parameter3 defaults to the charge count (:3715)");
	assert.equal(effect.Parameter4, 2, "Parameter4 defaults too (:3716)");
	const created = calls.find((c) => c[0] === "setSlotItemRes");
	assert.deepEqual(
		created.slice(1, 4),
		["SW1H01", Inventory.getMagicSlot(), 2],
		"the item goes into Inventory::GetMagicSlot with the charge count",
	);
	const equipped = calls.find((c) => c[0] === "setEquippedSlot");
	assert.deepEqual(
		equipped.slice(1),
		[Inventory.getMagicSlot() - Inventory.getWeaponSlot(), 0, true],
		"SetEquippedSlot(slot - weapon slot, 0, noEquippingFeatures) (:3739)",
	);
	assert.ok(
		ret === FX_RESULT.APPLIED || ret === FX_RESULT.NOT_APPLIED,
		"the return is MaybeTransformTo's",
	);
});

test("op 111 refuses a two-handed item when the shield slot is filled (FXOpcodes.cpp:3720–3728)", () => {
	const calls = [];
	const messages = [];
	const reg = setup({
		gameData: { getItem: () => ({ EquippingFeatureCount: 0 }) },
		displayConstantStringNameString: (...args) => messages.push(args),
	});
	const a = new Actor({});
	a.inventory = recordingBag(calls, { shieldEmpty: false, twoHanded: true });
	const ret = reg
		.getOpcodeDesc(111)
		.fn(null, a, fx({ Opcode: 111, Resource: "STAF01", Parameter1: 1 }));
	assert.equal(
		ret,
		FX_RESULT.NOT_APPLIED,
		"the two-handed + occupied-shield path stops at (:3726)",
	);
	assert.ok(
		calls.some((c) => c[0] === "removeItem"),
		"the just-created item is taken back out of the magic slot",
	);
	assert.equal(messages.length, 1, "SpellFailed / OffhandUsed is shown once");
	assert.ok(
		!calls.some((c) => c[0] === "setEquippedSlot"),
		"nothing is equipped after the refusal",
	);

	// Parameter2 forces it through even when the shield is occupied (:3718 — modders' switch)
	calls.length = 0;
	reg
		.getOpcodeDesc(111)
		.fn(null, a, fx({ Opcode: 111, Resource: "STAF01", Parameter1: 1, Parameter2: 1 }));
	assert.ok(
		calls.some((c) => c[0] === "setEquippedSlot"),
		"Parameter2 != 0 skips the two-handed veto",
	);
});

test("op 111 stops before equipping when the item cannot be loaded (FXOpcodes.cpp:3736–3737)", () => {
	const calls = [];
	const reg = setup({ gameData: { getItem: () => null } });
	const a = new Actor({});
	a.inventory = recordingBag(calls);
	assert.equal(
		reg.getOpcodeDesc(111).fn(null, a, fx({ Opcode: 111, Resource: "MISSING", Parameter1: 1 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.ok(
		!calls.some((c) => c[0] === "setEquippedSlot"),
		"the wild-mage guard returns before equipping",
	);
});

test("op 171 Spell:Add learns with LS_MEMO and the innate book (1 << IE_SPELL_TYPE_INNATE) (FXOpcodes.cpp:5245–5256)", () => {
	const reg = setup();
	const learned = [];
	const a = new Actor({});
	a.learnSpell = (...args) => learned.push(args);
	a.spellbook = { isIWDSpellBook: () => false };
	assert.equal(
		reg.getOpcodeDesc(171).fn(null, a, fx({ Opcode: 171, Resource: "SPIN101", Parameter2: 3 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(
		learned[0],
		["SPIN101", 3 | LS_MEMO, 1 << IE_SPELL_TYPE_INNATE],
		"Parameter2 is OR-ed with LS_MEMO and the BG2 innate book is 1 << 2 (:5247–5253)",
	);

	// IWD2 forces a lookup across the innate and shape books (:5249–5251)
	learned.length = 0;
	a.spellbook = { isIWDSpellBook: () => true };
	reg.getOpcodeDesc(171).fn(null, a, fx({ Opcode: 171, Resource: "SPIN101", Parameter2: 0 }));
	assert.equal(
		learned[0][2],
		(1 << IE_IWD2_SPELL_INNATE) | (1 << IE_IWD2_SPELL_SHAPE),
		"IWD2 learns across innate | shape",
	);
});

test("op 122 Item:CreateInventory picks one of up to three resources by the dice roll (FXOpcodes.cpp:3755–3785)", () => {
	for (const [rollValue, expected] of [
		[1, "AMUL01"],
		[2, "AMUL02"],
		[3, "AMUL03"],
	]) {
		const calls = [];
		const reg = setup({ roll: () => rollValue });
		const a = new Actor({});
		a.inventory = recordingBag(calls);
		a.getBase = () => 0;
		reg.getOpcodeDesc(122).fn(
			null,
			a,
			fx({
				Opcode: 122,
				Resource: "AMUL01",
				Resource2: "AMUL02",
				Resource3: "AMUL03",
				Parameter1: 1,
			}),
		);
		const added = calls.find((c) => c[0] === "addSlotItemRes");
		assert.equal(added[1], expected, `roll ${rollValue} of 3 selects ${expected}`);
		assert.equal(added[2], SLOT_ONLYINVENTORY, "the item lands in the inventory-only slot");
	}
});

test("op 122 hands a familiar's item to the first party member (FXOpcodes.cpp:3767–3770)", () => {
	const calls = [];
	const pcCalls = [];
	const reg = setup({
		roll: () => 1,
		game: { findPC: () => ({ inventory: { addSlotItemRes: (...a) => pcCalls.push(a) } }) },
	});
	const familiar = new Actor({});
	familiar.inventory = recordingBag(calls);
	familiar.getBase = () => IE.EA_FAMILIAR;
	reg.getOpcodeDesc(122).fn(null, familiar, fx({ Opcode: 122, Resource: "AMUL01", Parameter1: 1 }));
	assert.equal(
		calls.filter((c) => c[0] === "addSlotItemRes").length,
		0,
		"the familiar keeps nothing",
	);
	assert.equal(pcCalls.length, 1, "game->FindPC(1) receives the item instead");
});

test("op 28 ColdResistanceModifier writes base on a permanent timing, live otherwise, and sticks (FXOpcodes.cpp:2079–2089)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(28);
	const a = new Actor({});
	a.setBase = (stat, value) => {
		a.BaseStats[stat] = value;
	};
	assert.equal(
		desc.fn(
			null,
			a,
			fx({ Opcode: 28, Parameter1: 20, Parameter2: 0, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
		),
		FX_RESULT.PERMANENT,
		"upstream returns FX_PERMANENT, not APPLIED (:2088)",
	);
	assert.equal(a.getBase(IE.IE_RESISTCOLD), 20, "INSTANT_PERMANENT goes through BASE_MOD (:2083)");

	const b = new Actor({});
	assert.equal(
		desc.fn(
			null,
			b,
			fx({ Opcode: 28, Parameter1: 15, Parameter2: 0, TimingMode: FX_DURATION.INSTANT_LIMITED }),
		),
		FX_RESULT.PERMANENT,
	);
	assert.equal(b.getStat(IE.IE_RESISTCOLD), 15, "any other timing is a live STAT_MOD (:2085)");
});
