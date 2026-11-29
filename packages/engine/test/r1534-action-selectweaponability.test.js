// r1534 — verify SelectWeaponAbility (ActionLinks.js) against upstream
// Actions.cpp:6786–6818: weapon slots map through Inventory::GetWeaponQuickSlot
// into [0, MAX_QUICKWEAPONSLOT=8), the no-op re-select guard (equipped slot AND
// header both equal → no SetEquippedQuickSlot, no EF_ACTION), otherwise
// SetEquippedQuickSlot + SetEventFlag(EF_ACTION=8) (:6797–6805); quick-item slots
// map slot -= Inventory::GetQuickSlot() into [0, MAX_QUICKITEMSLOT=5) and store
// (ieWord)int1 into PCStats.QuickItemHeaders (:6808–6816 — the ieWord cast was
// missing in the port, restored as & 0xffff).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { EventFlags as EF } from "../src/core/Interface.js";
import { Inventory, SLOT } from "../src/core/Inventory.js";
import { ScriptableType } from "../src/index.js";

const { ST_ACTOR } = ScriptableType;
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	pointParameter: { x: 0, y: 0 },
	objects: [],
	...o,
});

// BG2-style slot layout: melee 10..12, ranged 13, quick items 16..20
const SLOT_MELEE = 10;
const SLOT_QUICK = 16;
Inventory.init(() => false);
Inventory.setWeaponSlot(SLOT_MELEE);
Inventory.setRangedSlot(13);
Inventory.setQuickSlot(SLOT_QUICK);

function mkActor({ slotTypes = {}, equipped = 0, equippedHeader = 0, pcstats = true } = {}) {
	const calls = { equippedQuick: [], events: [] };
	return {
		Type: ST_ACTOR,
		PCStats: pcstats ? { QuickItemHeaders: [0, 0, 0, 0, 0] } : null,
		inventory: {
			svc: () => ({ querySlotType: (s) => slotTypes[s] ?? 0 }),
			getEquipped: () => equipped,
			getEquippedHeader: () => equippedHeader,
		},
		setEquippedQuickSlot(slot, header) {
			calls.equippedQuick.push([slot, header]);
		},
		_calls: calls,
	};
}

function rt(actor) {
	return {
		setEventFlag: (f) => actor._calls.events.push(f),
		log() {},
	};
}

test("r1534: weapon path — GetWeaponQuickSlot mapping, no-op guard, EF_ACTION (:6793–6805)", () => {
	const WEAPON = SLOT.WEAPON;
	// melee slot 10 → quick weapon slot 0 → equip + EF_ACTION
	let actor = mkActor({ slotTypes: { [SLOT_MELEE]: WEAPON } });
	h.selectweaponability(actor, act({ int0Parameter: SLOT_MELEE, int1Parameter: 2 }), rt(actor));
	assert.deepEqual(
		actor._calls.equippedQuick,
		[[0, 2]],
		"slot 10 → quick slot 0 (:6794 GetWeaponQuickSlot)",
	);
	assert.deepEqual(actor._calls.events, [EF.ACTION], "SetEventFlag(EF_ACTION) :6804");

	// slot 12 → quick slot 2
	actor = mkActor({ slotTypes: { [SLOT_MELEE + 2]: WEAPON } });
	h.selectweaponability(actor, act({ int0Parameter: SLOT_MELEE + 2, int1Parameter: 0 }), rt(actor));
	assert.deepEqual(actor._calls.equippedQuick, [[2, 0]]);

	// already equipped slot+header → no-op, NO event flag (:6800–6801)
	actor = mkActor({ slotTypes: { [SLOT_MELEE]: WEAPON }, equipped: 0, equippedHeader: 2 });
	h.selectweaponability(actor, act({ int0Parameter: SLOT_MELEE, int1Parameter: 2 }), rt(actor));
	assert.equal(actor._calls.equippedQuick.length, 0, "same slot+header → no re-equip");
	assert.equal(actor._calls.events.length, 0, "no EF_ACTION on the no-op guard");

	// same slot, different header → re-equip happens
	actor = mkActor({ slotTypes: { [SLOT_MELEE]: WEAPON }, equipped: 0, equippedHeader: 1 });
	h.selectweaponability(actor, act({ int0Parameter: SLOT_MELEE, int1Parameter: 2 }), rt(actor));
	assert.deepEqual(actor._calls.equippedQuick, [[0, 2]]);

	// out of range: quick slot >= MAX_QUICKWEAPONSLOT (8) → return, nothing
	actor = mkActor({ slotTypes: { [SLOT_MELEE + 8]: WEAPON } });
	h.selectweaponability(actor, act({ int0Parameter: SLOT_MELEE + 8, int1Parameter: 0 }), rt(actor));
	assert.equal(actor._calls.equippedQuick.length, 0);
	assert.equal(actor._calls.events.length, 0);

	// non-weapon, non-item slot type → nothing
	actor = mkActor({ slotTypes: { 0: SLOT.HELM } });
	h.selectweaponability(actor, act({ int0Parameter: 0, int1Parameter: 1 }), rt(actor));
	assert.equal(actor._calls.equippedQuick.length, 0);

	// non-actor sender → no-op
	h.selectweaponability({ Type: 99 }, act({ int0Parameter: SLOT_MELEE }), rt(mkActor()));
});

test("r1534: quick-item path — slot -= GetQuickSlot(), MAX_QUICKITEMSLOT=5, ieWord cast (:6808–6816)", () => {
	const ITEM = SLOT.ITEM;
	// quick slot 16 → index 0, header = int1 & 0xffff (ieWord cast :6814)
	let actor = mkActor({ slotTypes: { [SLOT_QUICK]: ITEM } });
	h.selectweaponability(
		actor,
		act({ int0Parameter: SLOT_QUICK, int1Parameter: 0x10005 }),
		rt(actor),
	);
	assert.equal(
		actor.PCStats.QuickItemHeaders[0],
		5,
		"int1 0x10005 → (ieWord) 5 — the restored cast",
	);

	// last valid quick item: slot 20 → index 4
	actor = mkActor({ slotTypes: { [SLOT_QUICK + 4]: ITEM } });
	h.selectweaponability(actor, act({ int0Parameter: SLOT_QUICK + 4, int1Parameter: 3 }), rt(actor));
	assert.equal(actor.PCStats.QuickItemHeaders[4], 3);

	// index 5 (slot 21) → out of range, untouched
	actor = mkActor({ slotTypes: { [SLOT_QUICK + 5]: ITEM } });
	h.selectweaponability(actor, act({ int0Parameter: SLOT_QUICK + 5, int1Parameter: 9 }), rt(actor));
	assert.deepEqual(actor.PCStats.QuickItemHeaders, [0, 0, 0, 0, 0]);

	// no PCStats → no crash, no write
	actor = mkActor({ slotTypes: { [SLOT_QUICK]: ITEM }, pcstats: false });
	h.selectweaponability(actor, act({ int0Parameter: SLOT_QUICK, int1Parameter: 1 }), rt(actor));
	assert.equal(actor.PCStats, null);
});
