// r1589 — verify AddSlotEffects (Inventory.cpp:173–200), CacheAllWeaponInfo
// (:1406–1417) and UpdateWeaponAnimation (:1936–1988) in Inventory.js against upstream.
// AddSlotEffects: missing item → ERROR "Invalid item equipped..."; ItemExcl |= itm;
// ItemTypes bit set when ItemType/32 < 8; wielded gradient != 0xffff → SetBase(IE_COLORS);
// always AddEffects(GetEffectBlock(Owner, Pos, -1, index, 0)); InParty → EF_UPDATEANIM.
// CacheAllWeaponInfo: CacheWeaponInfo(false) always; dual-wielding → also (true), else
// clear weaponInfo[1] (extHeader/item/wflags). UpdateWeaponAnimation: equipped slot,
// MISSILE → FindRangedWeapon; missing item → return; TWOHANDED flag → WEAPON_2H, else
// shield-slot weapon → 2W, else 1H (INVALID→1H); meleeAnimation from weapon header
// (GetDamagePotential(false, header) ⇒ GetWeaponHeader(false)); SetUsedWeapon.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import {
	CREItem,
	IE,
	IE_INV_ITEM,
	Inventory,
	ITEM_LOC,
	ITMExtHeader,
	Item,
	SLOT,
	SLOT_EFFECT,
} from "../src/index.js";

const cre = (o) => Object.assign(new CREItem(), o);
const hdr = (o) => Object.assign(new ITMExtHeader(), { Location: ITEM_LOC.WEAPON, ...o });

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.level} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

function mkInv({
	items = {},
	slotEffects = {},
	slots = {},
	equipped = 1000,
	iwd2 = false,
	inParty = 0,
} = {}) {
	Inventory.init(() => iwd2);
	Inventory.setWeaponSlot(9);
	Inventory.setRangedSlot(12);
	Inventory.setFistSlot(33);
	Inventory.setHeadSlot(0);
	Inventory.setMagicSlot(-1);
	Inventory.setShieldSlot(11); // SLOT_LEFT
	const events = [];
	const owner = new Actor({});
	owner.weaponInfo = [{}, {}];
	owner.InParty = inParty;
	owner.Pos = { x: 1, y: 2 };
	const calls = { effects: [], base: [], usedWeapon: [], cacheWI: [] };
	owner.addEffects = (q) => calls.effects.push(q);
	owner.setBase = (st, v) => calls.base.push([st, v]);
	owner.setUsedWeapon = (...a) => calls.usedWeapon.push(a);
	const inv = new Inventory({
		getItem: (ref) => items[ref] ?? null,
		querySlotEffects: (slot) => slotEffects[slot] ?? 0,
		checkItemType: (it, type) =>
			it.ItemType === type || (type === SLOT.WEAPON && it.ItemType === 99),
		setEventFlag: (f) => events.push(f),
	});
	inv.setOwner(owner);
	inv.setSlotCount(40);
	for (const [s, c] of Object.entries(slots)) inv.Slots[Number(s)] = c;
	inv.Equipped = equipped;
	inv.EquippedHeader = 0;
	inv.getEquippedSlot = () => Inventory.getWeaponSlotFromQuick(equipped === 1000 ? -1 : equipped);
	inv.cacheWeaponInfo = (lor) => calls.cacheWI.push(lor);
	return { inv, owner, calls, events };
}

test("r1589: AddSlotEffects — item excl/types bit, gradient, effect block, EF_UPDATEANIM (:175–199)", () => {
	const itm = new Item();
	itm.ItemExcl = 0x40;
	itm.ItemType = 37; // pos 1, bit 5
	itm.getWieldedGradient = () => 0x1234;
	itm.getEffectBlock = (...a) => ({ block: a });
	const { inv, owner, calls, events } = mkInv({
		items: { RING: itm },
		slots: { 20: cre({ ItemResRef: "RING" }) },
		inParty: 1,
	});
	inv.addSlotEffects(20);
	assert.equal(inv.ItemExcl & 0x40, 0x40, "ItemExcl |= itm.ItemExcl (:183)");
	assert.equal(inv.ItemTypes[1] & (1 << 5), 1 << 5, "ItemTypes[pos] |= 1<<bit (:184–187)");
	assert.deepEqual(calls.base, [[IE.IE_COLORS, 0x1234]], "SetBase(IE_COLORS, gradient) (:189–191)");
	assert.equal(calls.effects.length, 1);
	assert.deepEqual(
		calls.effects[0].block.slice(0, 5),
		[owner, owner.Pos, -1, 20, 0],
		"GetEffectBlock(Owner, Pos, -1, index, 0) (:195)",
	);
	assert.deepEqual(events, [16], "InParty → EF_UPDATEANIM (:198–199)");

	// gradient 0xffff → no SetBase; not InParty → no event
	const itm2 = new Item();
	itm2.ItemExcl = 0;
	itm2.ItemType = 200; // pos 6 < 8 ok... 200/32=6
	itm2.getWieldedGradient = () => 0xffff;
	itm2.getEffectBlock = () => null;
	const n = mkInv({ items: { R2: itm2 }, slots: { 21: cre({ ItemResRef: "R2" }) }, inParty: 0 });
	n.inv.addSlotEffects(21);
	assert.equal(n.calls.base.length, 0, "gradient 0xffff → no SetBase (:189)");
	assert.equal(n.events.length, 0, "!InParty → no EF_UPDATEANIM (:198)");
	assert.equal(n.inv.ItemTypes[6] & (1 << 8), 1 << 8, "bit 200%32=8");

	// ItemType >= 256 → pos >= 8 → no bit set
	const itm3 = new Item();
	itm3.ItemType = 300;
	itm3.getWieldedGradient = () => 0xffff;
	itm3.getEffectBlock = () => null;
	const o = mkInv({ items: { R3: itm3 }, slots: { 22: cre({ ItemResRef: "R3" }) } });
	o.inv.addSlotEffects(22);
	assert.equal(
		o.inv.ItemTypes.reduce((a, b) => a | b, 0),
		0,
		"pos >= 8 → skipped (:186)",
	);

	// missing item → ERROR log
	const bad = mkInv({});
	const lines = captureLogs(() => bad.inv.addSlotEffects(25));
	assert.ok(
		lines.some((l) => l.includes("Invalid item equipped")),
		`ERROR log (:178–180): ${lines}`,
	);
});

test("r1589: CacheAllWeaponInfo — both hands when dual-wielding, else clear offhand (:1406–1417)", () => {
	const d = mkInv({});
	d.owner.isDualWielding = () => true;
	d.inv.cacheAllWeaponInfo();
	assert.deepEqual(d.calls.cacheWI, [false, true], "dual → CacheWeaponInfo(false) + (true)");

	const s = mkInv({});
	s.owner.isDualWielding = () => false;
	s.owner.weaponInfo[1] = { extHeader: hdr({}), item: cre({}), wflags: 7 };
	s.inv.cacheAllWeaponInfo();
	assert.deepEqual(s.calls.cacheWI, [false]);
	assert.deepEqual(
		s.owner.weaponInfo[1],
		{ extHeader: null, item: null, wflags: 0 },
		"offhand cleared (:1413–1416)",
	);
});

test("r1589: UpdateWeaponAnimation — missile→launcher, 2H flag, shield 2W, header melee anim (:1938–1987)", () => {
	// plain 1H sword equipped (slotcode 0 → slot 9)
	const sword = new Item();
	sword.AnimationType = "4C";
	sword.getWeaponHeader = () => hdr({ MeleeAnimation: [11, 12, 13] });
	const w = mkInv({
		items: { SWORD: sword },
		slots: { 9: cre({ ItemResRef: "SWORD", Flags: 0 }) },
		slotEffects: { 9: SLOT_EFFECT.MELEE },
		equipped: 0,
	});
	w.inv.updateWeaponAnimation();
	assert.deepEqual(
		w.calls.usedWeapon[0],
		["4C", [11, 12, 13], 0],
		"SetUsedWeapon(AnimationType, header.MeleeAnimation, 1H) (:1985–1987)",
	);

	// twohanded flag → 2H, no shield check
	const axe = new Item();
	axe.AnimationType = "5A";
	axe.getWeaponHeader = () => hdr({ MeleeAnimation: [1, 2, 3] });
	const t = mkInv({
		items: { AXE: axe },
		slots: { 9: cre({ ItemResRef: "AXE", Flags: IE_INV_ITEM.TWOHANDED }) },
		slotEffects: { 9: SLOT_EFFECT.MELEE },
		equipped: 0,
	});
	t.inv.updateWeaponAnimation();
	assert.deepEqual(
		t.calls.usedWeapon[0],
		["5A", [1, 2, 3], 1],
		"TWOHANDED → WEAPON_2H (:1955–1956)",
	);

	// shield slot holds a weapon → 2W
	const dagger = new Item();
	dagger.AnimationType = "4C";
	dagger.getWeaponHeader = () => null;
	const shiW = new Item();
	shiW.ItemType = 99; // counts as SLOT_WEAPON via the harness checkItemType
	const dw = mkInv({
		items: { DAGGER: dagger, SHIW: shiW },
		slots: { 9: cre({ ItemResRef: "DAGGER", Flags: 0 }), 11: cre({ ItemResRef: "SHIW" }) },
		slotEffects: { 9: SLOT_EFFECT.MELEE },
		equipped: 0,
	});
	dw.inv.getShieldSlot = () => 11;
	dw.inv.updateWeaponAnimation();
	assert.deepEqual(
		dw.calls.usedWeapon[0],
		["4C", [100, 0, 0], 2],
		"shield-slot weapon → 2W, default melee anim (:1968–1970, :1984)",
	);

	// missile equipped → FindRangedWeapon launcher used
	const bow = new Item();
	bow.AnimationType = "6B";
	bow.getWeaponHeader = () => hdr({ MeleeAnimation: [7, 8, 9] });
	const r = mkInv({
		items: { BOW: bow, ARROW: new Item() },
		slots: { 9: cre({ ItemResRef: "BOW" }), 13: cre({ ItemResRef: "ARROW" }) },
		slotEffects: { 13: SLOT_EFFECT.MISSILE },
		equipped: 13 - 9,
	});
	r.inv.findRangedWeapon = () => 9;
	r.inv.updateWeaponAnimation();
	assert.deepEqual(
		r.calls.usedWeapon[0],
		["6B", [7, 8, 9], 0],
		"MISSILE equipped → launcher slot (:1940–1942)",
	);

	// missing item → no SetUsedWeapon
	const m = mkInv({ equipped: 0 });
	m.inv.updateWeaponAnimation();
	assert.equal(m.calls.usedWeapon.length, 0, "no item → return (:1952–1954)");
});
