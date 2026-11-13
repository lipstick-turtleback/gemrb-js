// Wave-2 faithful port pins: Actor::RefreshEffects — the stat-rebuild
// orchestration (Actor.cpp:2740–2888) and pcf_sanctuary (round 335). This is the
// loop that makes the effect queue + PCF system govern an actor each tick, so
// the tests pin the ORDER as much as the effects.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	IE,
	IF,
	MOD_TYPE,
	OpcodeRegistry,
	OVERLAY_COUNT,
	pcf_sanctuary,
	TEF_PROCESSED_EFFECTS,
	TRIGGER,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);

// A fresh actor with its own fxqueue; services injected via `services`.
function mkActor(services = {}, stats = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	for (const [k, v] of Object.entries(stats)) a.BaseStats[k] = v;
	a.Modified = [...a.BaseStats];
	a.fxqueue = new EffectQueue({ rand: (lo) => lo, ...services });
	a.fxqueue.setOwner(a);
	return a;
}

// A registry-backed actor so real opcodes dispatch during ApplyAllEffects.
function fxActor(services = {}, stats = {}) {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init({
		44: "StrengthModifier",
		30: "FireResistanceModifier",
		37: "SaveVsSpellsModifier",
		101: "Protection:Opcode",
		69: "State:NonDetection",
	});
	const a = mkActor(
		{
			...services,
			getOpcodeDesc: (op) => reg.getOpcodeDesc(op),
			opcodeFlags: (op) => reg.getOpcodeFlags(op),
			resolveEffect: (r) => reg.resolveEffect(r),
			getGameTime: () => 0,
		},
		stats,
	);
	return [a, reg];
}

test("RefreshEffects rebuilds Modified from Base + re-applies all queued effects", () => {
	const [a] = fxActor({}, { [IE.IE_STR]: 10 });
	// a queued +4 strength effect (INSTANT_LIMITED so it stays live)
	a.fxqueue.addEffect(
		fx({
			Opcode: 44,
			Parameter1: 4,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			Duration: 100,
		}),
	);
	// the no-arg overload (Actor.cpp:2890) resets Modified from Base first
	a.refreshEffectsNow();
	assert.equal(a.getStat(IE.IE_STR), 14, "base 10 + queued effect's +4");
	// hand-corrupt Modified, then refresh → the effect is re-derived, not kept
	a.Modified[IE.IE_STR] = 999;
	a.refreshEffectsNow();
	assert.equal(a.getStat(IE.IE_STR), 14, "Modified reset from Base then re-applied");
});

test("RefreshEffects releases PrevStats after the puppet check", () => {
	const [a] = fxActor();
	a.PrevStats = [...a.BaseStats];
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.PrevStats, null, "PrevStats = nullptr (Actor.cpp:2781)");
});

test("RefreshEffects marks every trigger processed (TEF_PROCESSED_EFFECTS)", () => {
	const [a] = fxActor();
	a.triggers.push({ triggerID: 0x99, param1: 0, flags: 0 });
	a.triggers.push({ triggerID: TRIGGER.attackedby, param1: 3, flags: 0 });
	a.refreshEffects(false, [...a.BaseStats]);
	for (const t of a.triggers)
		assert.ok(t.flags & TEF_PROCESSED_EFFECTS, `trigger ${t.triggerID} marked`);
});

test("RefreshEffects: 3ed save bonuses apply BEFORE effects (Actor.cpp:2753)", () => {
	// WIS 19 → ability bonus 4; the effect pass must not erase it
	const seen = [];
	const [a] = fxActor({ third: true }, { [IE.IE_WIS]: 19, [IE.IE_SAVEWILL]: 2 });
	// spy: an effect that observes the already-bonused save
	const orig = a.fxqueue.applyAllEffects.bind(a.fxqueue);
	a.fxqueue.applyAllEffects = (t) => {
		seen.push(t.Modified[IE.IE_SAVEWILL]);
		return orig(t);
	};
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(seen[0], 6, "save 2 + WIS bonus 4 present when effects apply");
	assert.equal(a.Modified[IE.IE_SAVEWILL], 6);
});

test("RefreshEffects: 2ed (BG2) adds no ability save bonus", () => {
	const [a] = fxActor({ third: false }, { [IE.IE_WIS]: 19, [IE.IE_SAVEWILL]: 2 });
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.Modified[IE.IE_SAVEWILL], 2, "third=false → untouched");
});

test("RefreshEffects: paladin level adds CHA bonus to all three saves (3ed)", () => {
	// WIS/DEX/CON at 10 → ability bonus 0, so only the paladin CHR bonus shows
	const [a] = fxActor(
		{ third: true, getPaladinLevel: () => 5 },
		{
			[IE.IE_WIS]: 10,
			[IE.IE_DEX]: 10,
			[IE.IE_CON]: 10,
			[IE.IE_CHR]: 18,
			[IE.IE_SAVEWILL]: 0,
			[IE.IE_SAVEREFLEX]: 0,
			[IE.IE_SAVEFORTITUDE]: 0,
		},
	);
	a.refreshEffects(false, [...a.BaseStats]);
	// CHR 18 → ability bonus 4, applied to will/reflex/fortitude
	assert.equal(a.Modified[IE.IE_SAVEWILL], 4);
	assert.equal(a.Modified[IE.IE_SAVEREFLEX], 4);
	assert.equal(a.Modified[IE.IE_SAVEFORTITUDE], 4);
});

test("RefreshEffects: haste APR tail runs last (Actor.cpp:2837)", () => {
	// STATE_HASTED + 3 APR (odd) → normal haste (+1, round down) → 4
	const [a] = fxActor(
		{},
		{ [IE.IE_STATE_ID]: 0x8000 /* STATE_HASTED */, [IE.IE_NUMBEROFATTACKS]: 3 },
	);
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.getStat(IE.IE_NUMBEROFATTACKS), 4, "3 → +1 rounded down");
	// improved haste doubles
	const b = fxActor(
		{},
		{ [IE.IE_STATE_ID]: 0x8000, [IE.IE_NUMBEROFATTACKS]: 2, [IE.IE_IMPROVEDHASTE]: 1 },
	)[0];
	b.refreshEffects(false, [...b.BaseStats]);
	assert.equal(b.getStat(IE.IE_NUMBEROFATTACKS), 4, "improved ×2");
});

test("RefreshEffects: delayed HP hack fires once per game-time change", () => {
	// checkHP armed (by pcf_maxhitpoint) at an older tick → the hack re-runs pcf_hitpoint
	const [a] = fxActor({}, { [IE.IE_HITPOINTS]: 20, [IE.IE_MAXHITPOINTS]: 30 });
	a.Timers.checkHP = 1;
	a.Timers.checkHPTime = 5;
	a.services.gameTime = 9;
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.Timers.checkHP, 0, "disarmed after the pass");
	assert.equal(a.getStat(IE.IE_HITPOINTS), 20, "HP re-asserted from base");
	// same game time → no re-run
	a.Timers.checkHP = 1;
	a.Timers.checkHPTime = 9;
	a.services.gameTime = 9;
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.Timers.checkHP, 1, "still armed — game time unchanged");
});

test("RefreshEffects: fresh-out-of-chargen adds the CON bonus", () => {
	// max HP must sit above the healed value or pcf_hitpoint re-clamps it
	const [a] = fxActor({}, { [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 20 });
	a.Timers.checkHP = 1;
	a.Timers.checkHPTime = 1;
	a.Timers.lastConBonus = 3;
	a.services.realTime = 500; // < 1000 → chargen window
	a.services.gameTime = 7;
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 13, "10 + lastConBonus 3");
});

test("RefreshEffects: charm snaps out when the charmer attacks (Actor.cpp:2785)", () => {
	const [a] = fxActor({}, { [IE.IE_EA]: IE.EA_CHARMED });
	a.objects.LastAttacker = 42;
	// a live "State:Charmed" effect with param2 == 1 is what gets removed
	const charm = fx({
		Opcode: 5,
		Parameter2: 1,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		Duration: 100,
	});
	a.fxqueue.addEffect(charm);
	// the registry must know "State:Charmed" (op 5) for the ref to resolve
	const reg = new OpcodeRegistry();
	reg.registerOpcodes([
		...buildFxOpcodes(),
		{ name: "State:Charmed", fn: () => 0, flags: 0, opcode: -1, strref: -1 },
	]);
	reg.init({ 5: "State:Charmed" });
	a.services.resolveEffect = (r) => reg.resolveEffect(r);
	a.fxqueue.services = { ...a.fxqueue.services, resolveEffect: (r) => reg.resolveEffect(r) };
	// attacker at global 42 is good (EA <= EA_GOODCUTOFF)
	const attacker = { getStat: (s) => (s === IE.IE_EA ? 10 : 0) };
	a.services.gameActorByGlobalID = (id) => (id === 42 ? attacker : null);
	a.triggers.push({ triggerID: TRIGGER.attackedby, param1: 42, flags: 0 });
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.getStat(IE.IE_EA), IE.EA_ENEMY, "reverted to hostile");
	// RemoveEffect erases from the queue (Actor.cpp:2802 → EffectQueue.cpp:418),
	// it does not tombstone with JUST_EXPIRED
	assert.ok(!a.fxqueue.effects.includes(charm), "charm effect erased from the queue");
});

test("RefreshEffects: no charm snap when the attacker is not good-aligned", () => {
	const [a] = fxActor({}, { [IE.IE_EA]: IE.EA_CHARMED });
	a.objects.LastAttacker = 42;
	const charm = fx({
		Opcode: 5,
		Parameter2: 1,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		Duration: 100,
	});
	a.fxqueue.addEffect(charm);
	const reg = new OpcodeRegistry();
	reg.registerOpcodes([
		...buildFxOpcodes(),
		{ name: "State:Charmed", fn: () => 0, flags: 0, opcode: -1, strref: -1 },
	]);
	reg.init({ 5: "State:Charmed" });
	a.services.resolveEffect = (r) => reg.resolveEffect(r);
	a.fxqueue.services = { ...a.fxqueue.services, resolveEffect: (r) => reg.resolveEffect(r) };
	const attacker = { getStat: (s) => (s === IE.IE_EA ? 100 : 0) }; // not <= GOODCUTOFF(30)
	a.services.gameActorByGlobalID = () => attacker;
	a.triggers.push({ triggerID: TRIGGER.attackedby, param1: 42, flags: 0 });
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.getStat(IE.IE_EA), IE.EA_CHARMED, "stays charmed");
	assert.equal(charm.TimingMode, FX_DURATION.INSTANT_LIMITED, "charm effect kept");
});

test("RefreshEffects: AC wisdom/dexterity bonuses recomputed (Actor.cpp:2815)", () => {
	// real ArmorClass owned by the actor (round 336) — the totals mirror into it
	const [a] = fxActor({ getWisdomAC: () => 2, getDexterityAC: () => 1 }, {});
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.AC.GetWisdomBonus(), 2, "wisdom AC bonus set");
	assert.equal(a.AC.GetDexterityBonus(), 1, "dexterity AC bonus set");
	// AC.GetTotal() reflects natural + the two bonuses (ResetAll cleared the rest)
	assert.equal(a.AC.GetTotal(), 3);
});

test("RefreshEffects: Immobile actor resets its step timer", () => {
	const [a] = fxActor({ immobile: () => true, ticks: 777 }, {});
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.timeStartStep, 777, "timeStartStep = game->Ticks");
});

test("RefreshEffects: iwd2 barbarian gets +1 movement rate", () => {
	const [a] = fxActor({ third: true, getBarbarianLevel: () => 3 }, { [IE.IE_MOVEMENTRATE]: 12 });
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.Modified[IE.IE_MOVEMENTRATE], 13, "12 + 1");
	// not on 2ed
	const b = fxActor({ third: false, getBarbarianLevel: () => 3 }, { [IE.IE_MOVEMENTRATE]: 12 })[0];
	b.refreshEffects(false, [...b.BaseStats]);
	assert.equal(b.Modified[IE.IE_MOVEMENTRATE], 12);
});

test("pcf_sanctuary walks changed bits over OVERLAY_COUNT (Actor.cpp:1367)", () => {
	assert.equal(OVERLAY_COUNT, 32, "overlays.h:14");
	const events = [];
	const [a] = fxActor({ onOverlayChange: (e) => events.push(e) });
	// add sanctuary (bit 0) and minor globe (bit 6)
	pcf_sanctuary(a, 0b0000000, 0b01000001);
	assert.deepEqual(
		events.map((e) => [e.overlay, e.active]),
		[
			[0, true],
			[6, true],
		],
	);
	// remove bit 0 only
	events.length = 0;
	pcf_sanctuary(a, 0b01000001, 0b01000000);
	assert.deepEqual(
		events.map((e) => [e.overlay, e.active]),
		[[0, false]],
	);
	// no change → no events
	events.length = 0;
	pcf_sanctuary(a, 0b01000000, 0b01000000);
	assert.equal(events.length, 0, "unchanged → nothing");
});

test("RefreshEffects re-asserts sanctuary overlays manually (no PCF)", () => {
	const events = [];
	const [a] = fxActor({ onOverlayChange: (e) => events.push(e) }, { [IE.IE_SANCTUARY]: 0 });
	// an effect bumps Modified[IE_SANCTUARY] (bit 0 = sanctuary)
	a.Modified[IE.IE_SANCTUARY] = 1;
	a.refreshEffects(false, [...a.BaseStats]);
	assert.deepEqual(
		events.map((e) => [e.overlay, e.active]),
		[[0, true]],
		"modified ≠ base → re-asserted",
	);
});
