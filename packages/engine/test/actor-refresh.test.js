// Wave-2 faithful port pins: Actor::RefreshEffects — the stat-rebuild
// orchestration (Actor.cpp:2743–2898) and pcf_sanctuary (round 335). This is the
// loop that makes the effect queue + PCF system govern an actor each tick, so
// the tests pin the ORDER as much as the effects.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { handle_overlay, loadOverlayTables, overrideVVC } from "../src/core/Scriptable/Actor.js";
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
	// the no-arg overload (Actor.cpp:2900) resets Modified from Base first
	a.refreshEffectsNow();
	assert.equal(a.getStat(IE.IE_STR), 14, "base 10 + queued effect's +4");
	// GUIScript.cpp:9412,9618 — drag and swap use the no-argument overload.
	a.refreshEffects();
	a.refreshEffects();
	assert.equal(a.getStat(IE.IE_STR), 14, "refreshing twice does not stack the same +4");
	// hand-corrupt Modified, then refresh → the effect is re-derived, not kept
	a.Modified[IE.IE_STR] = 999;
	a.refreshEffectsNow();
	assert.equal(a.getStat(IE.IE_STR), 14, "Modified reset from Base then re-applied");
});

test("RefreshEffects releases PrevStats after the puppet check", () => {
	const [a] = fxActor();
	a.PrevStats = [...a.BaseStats];
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.PrevStats, null, "PrevStats = nullptr (Actor.cpp:2784)");
});

test("RefreshEffects marks every trigger processed (TEF_PROCESSED_EFFECTS)", () => {
	const [a] = fxActor();
	a.triggers.push({ triggerID: 0x99, param1: 0, flags: 0 });
	a.triggers.push({ triggerID: TRIGGER.attackedby, param1: 3, flags: 0 });
	a.refreshEffects(false, [...a.BaseStats]);
	for (const t of a.triggers)
		assert.ok(t.flags & TEF_PROCESSED_EFFECTS, `trigger ${t.triggerID} marked`);
});

test("RefreshEffects: 3ed save bonuses apply BEFORE effects (Actor.cpp:2756)", () => {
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

test("RefreshEffects: haste APR tail runs last (Actor.cpp:2842)", () => {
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
	a.InParty = 1;
	a.services.startingTicks = 6; // Actor.cpp:2835 — the first tick of the game's clock
	a.services.gameTime = 7;
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 13, "10 + lastConBonus 3");

	a.Timers.checkHP = 1;
	a.services.gameTime = 8;
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 13, "no more from the next tick on (CONHP-1)");
});

test("RefreshEffects: whom the first area has keeps the penalty it was loaded with, once (CONHP-1)", () => {
	const [a] = fxActor({}, { [IE.IE_HITPOINTS]: 4, [IE.IE_MAXHITPOINTS]: 5 });
	a.Timers.checkHP = 1;
	a.Timers.checkHPTime = 1;
	a.Timers.lastConBonus = -1;
	a.services.startingTicks = 6;
	a.services.gameTime = 7;
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 4);
});

test("RefreshEffects: charm snaps out when the charmer attacks (Actor.cpp:2788)", () => {
	const [a] = fxActor({}, { [IE.IE_EA]: IE.EA_CHARMED });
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
	// a party member attacks: the record is made by the attack itself (LASTATTACKER-1)
	const attacker = { getStat: (s) => (s === IE.IE_EA ? IE.EA_PC : 0), getGlobalID: () => 42 };
	a.services.gameActorByGlobalID = (id) => (id === 42 ? attacker : null);
	a.attackedBy(attacker);
	a.refreshEffects(false, [...a.BaseStats]);
	assert.equal(a.getStat(IE.IE_EA), IE.EA_ENEMY, "reverted to hostile");
	// RemoveEffect erases from the queue (Actor.cpp:2805 → EffectQueue.cpp:418),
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

test("RefreshEffects: AC wisdom/dexterity bonuses recomputed from the actor's own methods (Actor.cpp:2806–2809)", () => {
	// real ArmorClass owned by the actor (round 336) — the totals mirror into it.
	// w7 V3: upstream calls GetWisdomAC()/GetDexterityAC() on the actor itself, not a
	// svc seam, so the test overrides the actor methods directly.
	const [a] = fxActor({}, {});
	a.getWisdomAC = () => 2;
	a.getDexterityAC = () => 1;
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

/** Overlay services: overlay.2da rows via loadOverlayTables + a VVC factory. */
function overlaySvc(made = []) {
	const rows = [
		["SANCTRY", 0, 0],
		["SPENTACI", 0, 0],
		["SPMAGGLO", 0, 0],
		["SPSHIELD", 0, 0],
		["GREASED", 1, 0],
	];
	const table = {
		queryField: (r, c) => String(rows[r]?.[c] ?? (c ? 0 : `OV${r}`)),
		queryFieldSigned: (r, c) => Number(rows[r]?.[c] ?? 0),
	};
	return {
		...loadOverlayTables({ loadTable: () => table }),
		gameData: {
			getScriptedAnimation: (ref) => {
				const sca = {
					ResName: ref,
					ZOffset: 0,
					blended: false,
					phase: 0,
					setBlend() {
						this.blended = true;
					},
					setPhase(p) {
						this.phase = p;
					},
				};
				made.push(sca);
				return sca;
			},
		},
	};
}

test("loadOverlayTables reads overlay.2da: bam, UNDER → hcLocations, FLAGS — InitActorTables (Actor.cpp:1808–1817)", () => {
	const { hcOverlays, hcLocations } = overlaySvc();
	assert.equal(OVERLAY_COUNT, 32, "overlays.h:14");
	assert.equal(hcOverlays[0].bam, "SANCTRY");
	assert.equal(hcOverlays[4].bam, "GREASED");
	assert.equal(hcLocations, 1 << 4, "only GREASED is drawn under the actor");
});

test("pcf_sanctuary adds/removes each changed overlay's VVC (Actor.cpp:1326–1384)", () => {
	const made = [];
	const [a] = fxActor(overlaySvc(made));
	a.InParty = 1;
	pcf_sanctuary(a, 0, 0b10001);
	assert.deepEqual(
		made.map((v) => v.ResName),
		["SANCTRY", "GREASED"],
	);
	assert.ok(
		made.every((v) => v.blended),
		"handle_overlay SetBlend()s every overlay",
	);
	assert.equal(a.findOverlay(4).ZOffset, -1, "UNDER overlays draw below the actor");
	assert.equal(a.findOverlay(0).ZOffset, 0);
	// already present → FindOverlay guard, no duplicate
	pcf_sanctuary(a, 0, 1);
	assert.equal(made.length, 2);
	// remove bit 0 → RemoveVVCells releases it
	pcf_sanctuary(a, 0b10001, 0b10000);
	assert.equal(made[0].phase, 2, "P_RELEASE");
	assert.equal(made[1].phase, 0);
});

test("handle_overlay skips invisible non-party actors; OverrideVVC honours EE Overlay:* effects", () => {
	const made = [];
	const [a] = fxActor(overlaySvc(made));
	a.Modified[IE.IE_STATE_ID] = IE.STATE_INVISIBLE;
	handle_overlay(a, 0);
	assert.equal(a.findOverlay(0), null, "invisible, not in party, no HC_INVISIBLE flag");
	assert.equal(overrideVVC(a, 10), "OV10");
	a.circleSize = 3;
	assert.equal(overrideVVC(a, 10), "ORSPHEB", "the big resilient sphere");
	a.fxqueue.hasEffectWithParam = (ref, p2) =>
		ref === "Overlay:Sanctuary" && p2 === 1 ? { Resource: "MYSANC" } : null;
	assert.equal(overrideVVC(a, 0), "MYSANC");
	assert.equal(overrideVVC(a, 2), "SPMAGGLO", "spelltrap is never overridden");
});

test("overlay PCFs are registered and run on SetStat (post_change_functions, Actor.cpp:1536)", () => {
	const made = [];
	const [a] = fxActor(overlaySvc(made));
	a.InParty = 1;
	a.setStat(IE.IE_ENTANGLE, 1, 1);
	assert.equal(made[0]?.ResName, "SPENTACI");
	a.setStat(IE.IE_ENTANGLE, 0, 1);
	assert.equal(made[0].phase, 2);
	a.setStat(IE.IE_SHIELDGLOBE, 1, 1);
	assert.equal(made[1]?.ResName, "SPSHIELD");
});

test("RefreshEffects re-asserts sanctuary overlays manually (no PCF)", () => {
	const made = [];
	const [a] = fxActor(overlaySvc(made), { [IE.IE_SANCTUARY]: 0 });
	a.InParty = 1;
	// an effect bumps Modified[IE_SANCTUARY] (bit 0 = sanctuary)
	a.Modified[IE.IE_SANCTUARY] = 1;
	a.refreshEffects(false, [...a.BaseStats]);
	assert.deepEqual(
		made.map((v) => v.ResName),
		["SANCTRY"],
		"modified ≠ base → re-asserted",
	);
});
