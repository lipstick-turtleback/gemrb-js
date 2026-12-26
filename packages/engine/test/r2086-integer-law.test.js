// The integer law (r2086) — pinned so the three mechanisms cannot rot:
//
//   1. STORAGE. `BaseStats`/`Modified` are `Uint32Array`s (`stat_t` = ieDword,
//      Actor.h:448–452), so a write C++ would wrap is stored as its bit pattern
//      and a consumer's `<= 0` becomes C++'s `== 0` for free.
//   2. BOUNDARY. A port function mirroring a C++ *signed* parameter casts at
//      entry (`signedStat`), so an effect author's -4 (0xFFFFFFFC on disk) is -4
//      again — the ATTR-1 shape (`CombatInfo.h:42,95` `HandleFxBonus(int mod,…)`,
//      `FXOpcodes.cpp:900` `int bonus`, `:3617` `int gold`).
//   3. DISPLAY. A label prints through the narrowing accessor, i.e.
//      `GemRB.GetPlayerStat`'s rule (GUIScript.cpp:6132–6136), so a downed
//      member shows "-10" and never "4294967286".
//
// Every case feeds the two's-complement value of a negative number, which is what
// the file on disk actually contains.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { signedStat, statArray, toStat } from "@gemrb-js/formats/core/ie_types.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { FX_RESULT } from "../src/core/EffectQueue.js";
import { Actor, applyMaximumValues } from "../src/core/Scriptable/Actor.js";
import { ArmorClass, ToHitStats } from "../src/core/Scriptable/CombatInfo.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { getPlayerStat } from "../src/plugins/GUIScript/GUIScript.js";

applyMaximumValues({ maximumAbility: 25, reverseToHit: true });

test("law 1: a stat array stores the ieDword bit pattern, never a negative number", () => {
	const stats = statArray(4, [-1, -10, 0xffffffff, 7]);
	assert.deepEqual(Array.from(stats), [0xffffffff, 0xfffffff6, 0xffffffff, 7]);
	assert.equal(signedStat(stats[1]), -10);
	// the conversion helpers agree with each other
	assert.equal(toStat(-1), 0xffffffff);
	assert.equal(signedStat(toStat(-4)), -4);

	// the actor's own arrays obey it on every write path, including the ones that
	// bypass the setters (`pcf_hitpoint` writes the clamped `hp | 0`).
	const actor = new Actor({});
	actor.setBase(IE.IE_MAXHITPOINTS, 60);
	actor.setBaseHP(-10);
	actor.Modified[IE.IE_HITPOINTS] = -10;
	assert.equal(actor.getBase(IE.IE_HITPOINTS), 0xfffffff6);
	assert.equal(actor.getStat(IE.IE_HITPOINTS), 0xfffffff6);
	// …and therefore C++'s unsigned comparisons for free (the SIGN-5 family):
	assert.equal(0xfffffff6 <= 0, false); // `HP <= 0` is only true at exactly 0
	assert.equal(0xfffffff6 > 0, true); // `GetBase(IE_HITPOINTS) > 0` still fires
});

test("law 1: unsigned consumers of a downed actor agree with C++", () => {
	// The four SIGN-5 sites and the four the second audit added are one shape:
	// a stat compared as `ieDword`. Storage makes them right without folds.
	const actor = new Actor({});
	actor.setBase(IE.IE_MAXHITPOINTS, 60);
	actor.setBaseHP(-10);
	actor.Modified[IE.IE_HITPOINTS] = -10;
	// Actors damaging a downed member rank it as the most damaged (Objects.cpp:759)
	const dmg = signedStat(
		(actor.getStat(IE.IE_MAXHITPOINTS) - actor.getBase(IE.IE_HITPOINTS)) >>> 0,
	);
	assert.equal(dmg, 70);
	// HP swap (FXOpcodes.cpp:8625): `hpA <= hpB` with hpA downed is false
	const hpA = actor.getStat(IE.IE_HITPOINTS);
	const hpB = 30;
	assert.equal(hpA <= hpB, false);
});

test("law 2: HandleFxBonus takes C++'s signed `int mod`", () => {
	// ATTR-1: BLUN20/SW2H08/MEPICE author a -4 penalty as 0xFFFFFFFC. Under
	// ReverseToHit (BG2) that is +4 to the total, not ±4.29e9.
	// Actor::IsReverseToHit reads the static, i.e. the owner's flag in the port.
	const owner = {
		BaseStats: new Uint32Array(256),
		Modified: new Uint32Array(256),
		svc: () => ({ hasFeature: () => true }), // Actor::IsReverseToHit (BG2 = 1)
	};

	const ac = new ArmorClass({ hasFeature: () => true });
	ac.setOwner(owner);
	ac.SetNatural(10);
	ac.HandleFxBonus(0xfffffffc, false);
	assert.equal(ac.GetTotal(), 14);

	const toHit = new ToHitStats({ hasFeature: () => true });
	toHit.setOwner(owner);
	toHit.SetBase(10);
	toHit.HandleFxBonus(0xfffffffc, false);
	assert.equal(toHit.GetTotal(), 14);

	// a positive payload keeps its sign
	const plus = new ArmorClass({ hasFeature: () => true });
	plus.setOwner(owner);
	plus.SetNatural(10);
	plus.HandleFxBonus(2, false);
	assert.equal(plus.GetTotal(), 8);
});

test("law 2: MaximumHPModifier's percent arm wraps the product like ieDword*ieDword", () => {
	const desc = buildFxOpcodes({}).find((d) => d.name === "MaximumHPModifier");
	const actor = new Actor({});
	actor.setBase(IE.IE_MAXHITPOINTS, 100);
	actor.setBaseHP(100);
	actor.Modified[IE.IE_HITPOINTS] = 100;
	// Parameter2 == 2 is the percent arm (FXOpcodes.cpp:1700)
	const fx = { Parameter1: 0xfffffffb, Parameter2: 2, TimingMode: 0, IsVariable: 0, FirstApply: 0 };
	desc.fn(null, actor, fx);
	// 100 * 0xFFFFFFFB wraps to 4294966796, /100 = 42949667 (unsigned division) —
	// C++'s number, not the exact 4294967291 — and ClampStat then caps the stat at
	// its maximum (Actor.cpp:2505–2522), exactly as upstream does.
	assert.equal(actor.getStat(IE.IE_MAXHITPOINTS), 32767);
});

test("law 3: a display read narrows above INT32_MAX like GemRB.GetPlayerStat", () => {
	const actor = new Actor({});
	actor.services = { ...actor.services };
	actor.Modified[IE.IE_HITPOINTS] = -10;
	actor.BaseStats[IE.IE_HITPOINTS] = -10;
	// Actor::HasVisibleHP answers true for a party member; hidden is a claim
	actor.hasVisibleHP = () => true;
	assert.equal(getPlayerStat(actor, IE.IE_HITPOINTS), -10);
	// the hidden-HP arm sits AFTER the narrowing arm (GUIScript.cpp:6132–6147), so
	// it only answers "?" for a value that did not wrap
	actor.Modified[IE.IE_HITPOINTS] = 40;
	actor.hasVisibleHP = () => false;
	assert.equal(getPlayerStat(actor, IE.IE_HITPOINTS), "?");
	// the boundary is strict `>`, exactly like GUIScript.cpp:6132
	const stub = (value) => ({
		getStat: () => value,
		getBase: () => value,
		hasVisibleHP: () => true,
	});
	assert.equal(getPlayerStat(stub(0x80000000), IE.IE_STR), 0x80000000);
	assert.equal(getPlayerStat(stub(0x80000001), IE.IE_STR), -2147483647);
});

void FX_RESULT;

test("law 2: every bonus setter of ArmorClass and ToHitStats takes C++'s signed `int`", () => {
	const services = { hasFeature: () => false };
	const names = (stats) =>
		Object.getOwnPropertyNames(Object.getPrototypeOf(stats)).filter((n) => /^Set.*Bonus$/.test(n));
	for (const [Stats, count] of [
		[ArmorClass, 6],
		[ToHitStats, 7],
	]) {
		assert.equal(names(new Stats(services)).length, count);
		for (const name of names(new Stats(services))) {
			const stats = new Stats(services);
			stats[name](0xfffffffc);
			assert.equal(stats.GetTotal(), -4, `${Stats.name}.${name}`);
		}
	}
	const ac = new ArmorClass(services);
	ac.SetNatural(0xfffffffb);
	assert.equal(ac.GetNatural(), -5);
	const toHit = new ToHitStats(services);
	toHit.SetBase(0xfffffffb);
	assert.equal(toHit.GetBase(), -5);
});
