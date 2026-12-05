// Wave-2 faithful port pins: CombatInfo.{h,cpp} (ArmorClass + ToHitStats) and
// Actor::GetDefense / ConvertDamageType (round 336). These are the combat-stat
// objects that decompose AC and to-hit into named bonuses, mirror the totals
// into the actor's stat arrays, and compute the armor class for one hit.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Actor,
	ArmorClass,
	buildFxOpcodes,
	DAMAGE,
	Effect,
	EffectQueue,
	FX_DURATION,
	GFFlags,
	IE,
	IF,
	ITEM_AT,
	OpcodeRegistry,
	setBonusInternal,
	ToHitStats,
	WEAPON,
	WS,
	WSB,
} from "../src/index.js";

// ---------------------------------------------------------------------------
// SetBonusInternal (CombatInfo.cpp:20–61)
// ---------------------------------------------------------------------------

test("setBonusInternal mod 0 — cumulative on 2ed", () => {
	const st = { v: 5 };
	setBonusInternal(st, "v", 3, 0, false);
	assert.equal(st.v, 8, "5 + 3");
	setBonusInternal(st, "v", -10, 0, false);
	assert.equal(st.v, -2, "8 - 10");
});

test("setBonusInternal mod 0 — 3ed highest-wins, no stacking (CombatInfo.cpp:26–50)", () => {
	// same sign: the larger magnitude wins
	let st = { v: 3 };
	setBonusInternal(st, "v", 5, 0, true);
	assert.equal(st.v, 5, "5 beats 3");
	setBonusInternal(st, "v", 2, 0, true);
	assert.equal(st.v, 5, "2 does not replace 5");
	// cumulative=true (the generic/iwd2-dodge bonus) always stacks even on 3ed
	st = { v: 3 };
	setBonusInternal(st, "v", 2, 0, true, true);
	assert.equal(st.v, 5, "cumulative flag stacks");
});

test("setBonusInternal mod 0 — 3ed cancel-out with opposite signs", () => {
	// current -2, bonus +3 → tmp = 1, tmp !== bonus so we compare 1 > -2 → take 1
	let st = { v: -2 };
	setBonusInternal(st, "v", 3, 0, true);
	assert.equal(st.v, 1, "(-2 + 3) cancels then takes the positive sum");
	// current +5, bonus -2 → tmp = 3, tmp !== -2, 3 > 5 false → leave at 5
	st = { v: 5 };
	setBonusInternal(st, "v", -2, 0, true);
	assert.equal(st.v, 5, "a small malus does not beat a big positive");
	// current +2, bonus -5 → tmp = -3 !== -5, -3 > 2 false → keep 2 (abs check skipped)
	st = { v: 2 };
	setBonusInternal(st, "v", -5, 0, true);
	assert.equal(st.v, 2);
	// same-sign magnitude path: tmp === bonus → abs compare
	st = { v: -4 };
	setBonusInternal(st, "v", -2, 0, true);
	assert.equal(st.v, -4, "abs(-2) < abs(-4) → keep -4");
	st = { v: -2 };
	setBonusInternal(st, "v", -4, 0, true);
	assert.equal(st.v, -4, "abs(-4) > abs(-2) → take -4");
});

test("setBonusInternal mod 1 flat / mod 2 percent / bad mod throws", () => {
	const st = { v: 10 };
	setBonusInternal(st, "v", 4, 1, false);
	assert.equal(st.v, 4, "flat replaces");
	setBonusInternal(st, "v", 50, 2, false);
	assert.equal(st.v, 2, "4 * 50 / 100 (truncating)");
	// CombatInfo.cpp:56 — error("CombatInfo", "Bad bonus mod type: {}", mod): a FATAL
	// log and a throw here (Logging.h:39–43); pinned fully in r1499.
	assert.throws(() => setBonusInternal({ v: 0 }, "v", 1, 9, false), /Bad bonus mod type: 9/);
});

// ---------------------------------------------------------------------------
// ArmorClass (CombatInfo.cpp:68–183)
// ---------------------------------------------------------------------------

function mkActor(services = {}, stats = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	for (const [k, v] of Object.entries(stats)) a.BaseStats[k] = v;
	a.Modified = [...a.BaseStats];
	a.fxqueue = new EffectQueue({ rand: (lo) => lo, ...services });
	return a;
}

test("ArmorClass mirrors natural → BaseStats and total → Modified (Actor.cpp wiring)", () => {
	const a = mkActor();
	a.AC.SetNatural(5);
	assert.equal(a.AC.GetNatural(), 5);
	assert.equal(a.BaseStats[IE.IE_ARMORCLASS], 5, "natural writes the base");
	a.AC.SetArmorBonus(3, 1);
	a.AC.SetDexterityBonus(2, 1);
	a.AC.SetShieldBonus(1, 1);
	assert.equal(a.AC.GetTotal(), 5 + 3 + 2 + 1);
	assert.equal(a.Modified[IE.IE_ARMORCLASS], 11, "RefreshTotal mirrors into Modified");
});

test("ArmorClass.ResetAll clears boni but keeps natural (CombatInfo.cpp:97)", () => {
	const ac = new ArmorClass();
	ac.SetNatural(4);
	ac.SetArmorBonus(6, 1);
	ac.SetGenericBonus(2, 1);
	ac.ResetAll();
	assert.equal(ac.GetNatural(), 4, "natural is skipped — it holds the base");
	assert.equal(ac.GetArmorBonus(), 0);
	assert.equal(ac.GetGenericBonus(), 0);
	assert.equal(ac.GetTotal(), 4);
});

test("ArmorClass generic bonus stacks even on 3ed (iwd2 dodge)", () => {
	const ac = new ArmorClass({ hasFeature: (f) => f === GFFlags.RULES_3ED });
	// confirm third actually latched
	assert.equal(ac.third, true);
	ac.SetGenericBonus(2, 0);
	ac.SetGenericBonus(3, 0);
	assert.equal(ac.GetGenericBonus(), 5, "cumulative — 2 + 3");
	// a deflection bonus is non-cumulative → highest wins
	ac.SetDeflectionBonus(1, 0);
	ac.SetDeflectionBonus(4, 0);
	assert.equal(ac.GetDeflectionBonus(), 4);
});

test("ArmorClass.HandleFxBonus — ReverseToHit negates, permanent writes natural (CombatInfo.cpp:154)", () => {
	// BG2: REVERSE_TOHIT on
	const rev = mkActor({ hasFeature: (f) => f === GFFlags.REVERSE_TOHIT });
	rev.AC.SetNatural(10);
	rev.AC.HandleFxBonus(2, true); // permanent → natural -= 2 (better AC under reverse)
	assert.equal(rev.AC.GetNatural(), 8);
	rev.AC.HandleFxBonus(3, false); // timed → generic += -3
	assert.equal(rev.AC.GetGenericBonus(), -3);
	// not-reverse (iwd2): the arms flip sign
	const plain = mkActor({ hasFeature: () => false });
	plain.AC.SetNatural(10);
	plain.AC.HandleFxBonus(2, true);
	assert.equal(plain.AC.GetNatural(), 12);
	plain.AC.HandleFxBonus(3, false);
	assert.equal(plain.AC.GetGenericBonus(), 3);
});

// ---------------------------------------------------------------------------
// ToHitStats (CombatInfo.cpp:188–323)
// ---------------------------------------------------------------------------

test("ToHitStats total = base + all boni, mirrored into Modified[IE_TOHIT]", () => {
	const a = mkActor();
	a.ToHit.SetBase(20);
	assert.equal(a.BaseStats[IE.IE_TOHIT], 20);
	a.ToHit.SetAbilityBonus(3, 1);
	a.ToHit.SetWeaponBonus(2, 1);
	a.ToHit.SetProficiencyBonus(1, 1);
	a.ToHit.SetFxBonus(-1, 1);
	assert.equal(a.ToHit.GetTotal(), 20 + 3 + 2 + 1 - 1);
	assert.equal(a.Modified[IE.IE_TOHIT], 25);
});

test("ToHitStats.GetTotalForAttackNum cascades babDecrement (CombatInfo.cpp:301)", () => {
	const th = new ToHitStats();
	th.SetBase(10);
	th.SetBABDecrement(2);
	assert.equal(th.GetTotalForAttackNum(0), 10, "out of combat → total");
	assert.equal(th.GetTotalForAttackNum(1), 10, "first attack → total");
	assert.equal(th.GetTotalForAttackNum(2), 8, "second → 10 - 2");
	assert.equal(th.GetTotalForAttackNum(4), 4, "fourth → 10 - 3*2");
});

test("ToHitStats.HandleFxBonus — the opcode-40 arm (CombatInfo.cpp:278)", () => {
	const a = mkActor({ hasFeature: (f) => f === GFFlags.REVERSE_TOHIT });
	a.ToHit.SetBase(15);
	a.ToHit.HandleFxBonus(4, true); // ReverseToHit → base -= 4
	assert.equal(a.ToHit.GetBase(), 11);
	a.ToHit.HandleFxBonus(2, false); // timed → fxBonus -= 2
	assert.equal(a.ToHit.GetFxBonus(), -2);
});

// ---------------------------------------------------------------------------
// ConvertDamageType (Actor.cpp:4729–4781)
// ---------------------------------------------------------------------------

// A minimal damageInfo map so the resistance-comparing types (6/7/8) resolve.
function dmgInfoMap(pairs) {
	return new Map(pairs);
}
const INFO = { iwdModType: 0, reduction: 0, chunking: 0, strref: 0 };

test("convertDamageType maps header types to damage bits", () => {
	const a = mkActor({ damageInfo: () => dmgInfoMap([]) });
	assert.equal(a.convertDamageType(0), DAMAGE.DAMAGE_CRUSHING);
	assert.equal(a.convertDamageType(1), DAMAGE.DAMAGE_PIERCING);
	assert.equal(a.convertDamageType(2), DAMAGE.DAMAGE_CRUSHING); // explicit default
	assert.equal(a.convertDamageType(3), DAMAGE.DAMAGE_SLASHING);
	assert.equal(a.convertDamageType(4), DAMAGE.DAMAGE_MISSILE); // 2ed
	assert.equal(a.convertDamageType(5), DAMAGE.DAMAGE_STUNNING);
	assert.equal(a.convertDamageType(9), DAMAGE.DAMAGE_CRUSHINGMISSILE);
	// 3ed turns type 4 into piercing-missile
	const t = mkActor({ third: true, damageInfo: () => dmgInfoMap([]) });
	assert.equal(t.convertDamageType(4), DAMAGE.DAMAGE_PIERCINGMISSILE);
});

test("convertDamageType 6/7/8 pick the WORSE type by resistance", () => {
	// the map is keyed by damage bit → { resistStat }; the actor's stats decide
	const map = dmgInfoMap([
		[DAMAGE.DAMAGE_CRUSHING, { ...INFO, resistStat: IE.IE_RESISTCRUSHING }],
		[DAMAGE.DAMAGE_PIERCING, { ...INFO, resistStat: IE.IE_RESISTPIERCING }],
		[DAMAGE.DAMAGE_SLASHING, { ...INFO, resistStat: IE.IE_RESISTSLASHING }],
	]);
	// type 6 = crushing-or-piercing: piercing when CRUSHING resist > PIERCING resist
	const a = mkActor(
		{ damageInfo: () => map },
		{ [IE.IE_RESISTCRUSHING]: 50, [IE.IE_RESISTPIERCING]: 10 },
	);
	assert.equal(a.convertDamageType(6), DAMAGE.DAMAGE_PIERCING, "50 > 10 → pierce");
	const b = mkActor(
		{ damageInfo: () => map },
		{ [IE.IE_RESISTCRUSHING]: 10, [IE.IE_RESISTPIERCING]: 50 },
	);
	assert.equal(b.convertDamageType(6), DAMAGE.DAMAGE_CRUSHING, "10 ≤ 50 → stay crushing");
	// type 7 = slashing default, piercing when SLASH resist > PIERCE resist
	const c = mkActor(
		{ damageInfo: () => map },
		{ [IE.IE_RESISTSLASHING]: 80, [IE.IE_RESISTPIERCING]: 20 },
	);
	assert.equal(c.convertDamageType(7), DAMAGE.DAMAGE_PIERCING);
	const d = mkActor(
		{ damageInfo: () => map },
		{ [IE.IE_RESISTSLASHING]: 5, [IE.IE_RESISTPIERCING]: 5 },
	);
	assert.equal(d.convertDamageType(7), DAMAGE.DAMAGE_SLASHING);
	// type 8 = crushing default, slashing when CRUSH resist > SLASH resist
	const e = mkActor(
		{ damageInfo: () => map },
		{ [IE.IE_RESISTCRUSHING]: 90, [IE.IE_RESISTSLASHING]: 30 },
	);
	assert.equal(e.convertDamageType(8), DAMAGE.DAMAGE_SLASHING);
});

// ---------------------------------------------------------------------------
// GetDefense (Actor.cpp:7219–7318)
// ---------------------------------------------------------------------------

test("getDefense adds the per-damage-type AC modifier stat", () => {
	const a = mkActor(
		{ damageInfo: () => dmgInfoMap([]) },
		{
			[IE.IE_ACCRUSHINGMOD]: 0,
			[IE.IE_ACPIERCINGMOD]: 0,
			[IE.IE_ACSLASHINGMOD]: 0,
			[IE.IE_ACMISSILEMOD]: 0,
		},
	);
	a.AC.SetNatural(10);
	// under ReverseToHit these are "lower is better"; the stat just sums in
	a.Modified[IE.IE_ACPIERCINGMOD] = -3;
	a.Modified[IE.IE_ACSLASHINGMOD] = 2;
	a.Modified[IE.IE_ACMISSILEMOD] = 4;
	assert.equal(a.getDefense(1), 10 - 3, "piercing: natural + ACPIERCINGMOD");
	assert.equal(a.getDefense(3), 10 + 2, "slashing");
	assert.equal(a.getDefense(4), 10 + 4, "missile");
	assert.equal(a.getDefense(0), 10, "crushing has no modifier set");
});

test("getDefense uses the full AC total normally, strips armor/shield on BYPASS", () => {
	const a = mkActor({
		hasFeature: (f) => f === GFFlags.REVERSE_TOHIT,
		damageInfo: () => dmgInfoMap([]),
	});
	a.AC.SetNatural(5);
	a.AC.SetArmorBonus(4, 1);
	a.AC.SetShieldBonus(3, 1);
	a.AC.SetDexterityBonus(2, 1);
	// total = 5 + 4 + 3 + 2 = 14
	assert.equal(a.getDefense(0), 14, "no bypass → full total");
	// BG2 is ReverseToHit: the bypass arm strips ONLY deflection (0 here) → 14
	assert.equal(a.getDefense(0, WEAPON.BYPASS), 14, "reverse: total - deflection(0)");
	// non-reverse bypass strips armor + shield
	const plain = mkActor({ hasFeature: () => false, damageInfo: () => dmgInfoMap([]) });
	plain.AC.SetNatural(5);
	plain.AC.SetArmorBonus(4, 1);
	plain.AC.SetShieldBonus(3, 1);
	plain.AC.SetDexterityBonus(2, 1);
	assert.equal(plain.getDefense(0, WEAPON.BYPASS), 14 - 4 - 3, "14 - armor - shield");
});

test("getDefense: a single melee weapon's style bonus is applied via seams", () => {
	// exercise the injected weapon-style limb faithfully
	const a = mkActor({
		damageInfo: () => dmgInfoMap([]),
		isDualWielding: () => false,
		getWeapon: () => ({ AttackType: ITEM_AT.MELEE }),
		usedWeaponPresent: () => false, // empty → single-weapon style, all AC
		getStars: () => 2,
		getWeaponStyleBonus: (ws, _stars, wsb) =>
			ws === WS.SingleWeapon && wsb === WSB.ACBase ? 3 : 0,
	});
	a.AC.SetNatural(10);
	assert.equal(a.getDefense(0), 13, "natural 10 + single-weapon style 3");
});

test("getDefense subtracts the attacker's BonusAgainstCreature (ACVsCreatureType)", () => {
	// this path runs the round-332 bonusAgainstCreature through GetDefense
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init({ 0: "ACVsDamageTypeModifier", 219: "ACVsCreatureType" });
	const a = mkActor({
		damageInfo: () => dmgInfoMap([]),
		resolveEffect: (r) => reg.resolveEffect(r),
	});
	a.AC.SetNatural(10);
	// an ACVsCreatureType effect matching the attacker's EA (ids table 2) worth +4
	a.fxqueue.addEffect(
		Object.assign(new Effect(), {
			Opcode: 219,
			Parameter1: 100,
			Parameter2: 2,
			Parameter3: 4,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	const attacker = { getStat: (s) => (s === IE.IE_EA ? 100 : 0), fxqueue: null };
	// ids table 2 = IE_EA, attacker EA=100 matches Parameter1 → +4 subtracted
	assert.equal(a.getDefense(0, 0, attacker), 10 - 4, "AC vs creature type lowers defense");
});

test("getDefense: no attacker short-circuits after the AC total", () => {
	const a = mkActor({ damageInfo: () => dmgInfoMap([]) });
	a.AC.SetNatural(9);
	assert.equal(a.getDefense(0, WEAPON.BYPASS, null), 9);
});

// r1742 (wave-13 S3-11): the two debugger dumps were unported.
test("ArmorClass::dump and ToHitStats::dump print the breakdown and log at DEBUG (CombatInfo.cpp:172–182, 312–322)", () => {
	const owner = { getName: () => "Keldorn", Modified: [], BaseStats: [] };
	const ac = new ArmorClass({ hasFeature: () => false });
	ac.setOwner(owner);
	ac.natural = 2;
	ac.SetDeflectionBonus(1, 1);
	ac.RefreshTotal();
	const acDump = ac.dump();
	assert.match(acDump, /^Debugdump of ArmorClass of Keldorn:\n/);
	assert.match(acDump, /TOTAL: 3\n/);
	assert.match(acDump, /Natural: 2\tGeneric: 0\tDeflection: 1\n/);
	assert.match(acDump, /Armor: 0\tShield: 0\n/);
	assert.match(acDump, /Dexterity: 0\tWisdom: 0\n\n$/);

	const th = new ToHitStats({ hasFeature: () => false });
	th.setOwner({ getName: () => "Keldorn", Modified: [], BaseStats: [] });
	th.SetBase(9);
	th.SetWeaponBonus(4, 1);
	th.RefreshTotal();
	const thDump = th.dump();
	assert.match(thDump, /^Debugdump of ToHit of Keldorn:\n/);
	assert.match(thDump, /Base: {2}9\t/, "the base field is width-2 ({:2d})");
	assert.match(thDump, /Weapon: 4\tProficiency: 0\tAbility: 0\n\n$/);
});
