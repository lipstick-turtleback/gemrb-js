// Wave 18 W18-S4-01 — the eight IWD2 effect constructions use CreateEffect, not a copy.
//
// `EffectQueue::CreateEffect` builds a default-constructed `Effect` and sets only seven
// fields (EffectQueue.cpp:307–323); `struct Effect`'s member initialisers are all `= 0`
// (Effect.h:88–117), so `Resistance`, `SourceRef`, `PrimaryType`, `Duration`,
// `Parameter3–6` and `RandomValue` start at zero. `CreateEffectCopy` is the deliberate
// opposite (:366–378): `make_unique<Effect>(*oldfx)`, the whole field set.
//
// Five IWD2 handlers used the copy helper for eight constructions
// (IWDOpcodes.cpp:331, :1835/:1838, :1779/:1785, :1391/:1395/:1399, :1236), so the new
// effect inherited the source's `Resistance` — and `checkResistances` rolls magic
// resistance only at `fx.Resistance === 1` (EffectQueue.cpp:1105 ↔ core/EffectQueue.js:1371)
// while `removeLevelEffects` keeps only `fx.Resistance & FX_CAN_DISPEL`. The clone also
// carried `SourceRef`/`PrimaryType`, which flip `check_type`'s source-name and school
// immunity arms (EffectQueue.cpp:789–816).
//
// This pin asserts the law the oracle states — the field set of each created effect — not
// the shape of the patch. `applyDamageNearby` is the one site upstream deliberately
// half-fills: it re-assigns Power/DiceThrown/DiceSides/Resource/SourceRef by hand
// (IWDOpcodes.cpp:331–339) and leaves Resistance/PrimaryType at zero, which is exactly
// the difference the pin measures.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { Effect, FX_DURATION, FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { EffectQueue } from "../src/core/EffectQueue.js";
import { OpcodeRegistry } from "../src/core/OpcodeRegistry.js";
import { Actor, MOD_TYPE } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { DAMAGE } from "../src/includes/damages.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

const SRC = new URL("../src/", import.meta.url).pathname;

/** A registry with every plugin's descs, bound to synthetic opcodes (boot's own wiring). */
function harness(overrides = {}) {
	const registry = new OpcodeRegistry();
	const all = [...buildFxOpcodes({}), ...buildIwdOpcodes({}), ...buildPstOpcodes({})];
	registry.registerOpcodes(all);
	const ids = new Map();
	let next = 1;
	for (const d of all) ids.set(next++, d.name);
	registry.init(ids);

	const queue = new EffectQueue({
		resolveEffect: (ref) => registry.resolveEffect(ref),
		getOpcodeDesc: (op) => registry.getOpcodeDesc(op),
	});
	const applied = [];
	const ctx = {
		resolveEffect: (ref) => registry.resolveEffect(ref),
		createEffect: (op, p1, p2, timing) => queue.createEffect(op, p1, p2, timing),
		createEffectCopy: (fx, op, p1, p2) => queue.createEffectCopy(fx, op, p1, p2),
		applyEffect: (fx) => applied.push(fx),
		roll: (_d, _s, adj) => (adj | 0) + 1, // deterministic, always "successful"
		getGameTime: () => 0,
		roundSec: () => 6,
		turnSec: () => 60,
		defaultTicksPerSec: 15,
		getGame: () => ({ locals: {}, getActorByGlobalID: () => null }),
		getResRefFrom2DA: () => ["", "", ""],
		createUnsummonEffect: () => ({}),
		summonCreature: () => {},
		checkIWDTargeting: () => false,
		...overrides,
	};
	return { table: buildIwdOpcodes(ctx), applied, registry };
}

/** A normal on-hit item/spell effect: Resistance 1 = FX_CAN_RESIST_CAN_DISPEL (Effect.h:51). */
function onHitEffect() {
	const fx = new Effect();
	fx.Opcode = 0x11c;
	fx.Target = FX_TARGET.PRESET;
	fx.Power = 5;
	fx.Resistance = 1;
	fx.Duration = 30;
	fx.Parameter1 = 0;
	fx.Parameter2 = 0;
	fx.Parameter3 = 7;
	fx.Parameter4 = 9;
	fx.SourceRef = "SPWI123";
	fx.PrimaryType = 3;
	fx.RandomValue = 42;
	fx.ProbabilityRangeMax = 100;
	fx.TimingMode = FX_DURATION.DELAY_PERMANENT;
	return fx;
}

/** The fresh-Effect law: everything CreateEffect does not set is 0 (Effect.h:88–117). */
function assertFresh(fx, label, duration = 0) {
	assert.equal(fx.Resistance, 0, `${label}: Resistance stays FX_NO_RESIST_NO_DISPEL`);
	assert.equal(fx.PrimaryType, 0, `${label}: PrimaryType stays 0 (no school-immunity arm)`);
	assert.equal(fx.Duration, duration, `${label}: Duration = ${duration}`);
	assert.equal(fx.Parameter3, 0, `${label}: Parameter3 stays 0`);
	assert.equal(fx.Parameter4, 0, `${label}: Parameter4 stays 0`);
	assert.equal(fx.RandomValue, 0, `${label}: RandomValue stays 0`);
	assert.equal(fx.IsVariable, 0, `${label}: IsVariable stays 0`);
	assert.equal(fx.SavingThrowType, 0, `${label}: SavingThrowType stays 0`);
	assert.equal(fx.ProbabilityRangeMax, 100, `${label}: CreateEffect sets ProbabilityRangeMax 100`);
}

const opcodeOf = (registry, name) => registry.findEffect(name).opcode;

test("MaceOfDisruption builds both effects fresh (IWDOpcodes.cpp:1779/1785)", () => {
	const { table, applied, registry } = harness();
	const desc = table.find((d) => d.name === "MaceOfDisruption");
	assert.ok(desc, "MaceOfDisruption is registered");
	// Ghoul (race 108) at level 3 → chance 100, so the roll always passes.
	const target = { getStat: (stat) => (stat === IE.IE_LEVEL ? 3 : 108), Pos: { x: 1, y: 1 } };
	desc.fn({ getGlobalID: () => 1 }, target, onHitEffect());

	assert.equal(applied.length, 2, "the visual hit and the Death effect are both applied");
	const [visual, death] = applied;
	assert.equal(visual.Opcode, opcodeOf(registry, "IWDVisualSpellHit"));
	assert.equal(death.Opcode, opcodeOf(registry, "Death"));
	for (const [label, fx] of [
		["IWDVisualSpellHit", visual],
		["Death", death],
	]) {
		assertFresh(fx, `MaceOfDisruption/${label}`);
		assert.equal(fx.SourceRef, "", `${label}: SourceRef stays empty (no Spell2 immunity arm)`);
		assert.equal(fx.Target, FX_TARGET.PRESET, `${label}: Target = FX_TARGET_PRESET`);
		assert.equal(fx.Power, 5, `${label}: Power is copied by hand`);
		assert.equal(fx.TimingMode, FX_DURATION.INSTANT_PERMANENT, `${label}: instant-permanent`);
		assert.equal(fx.Parameter1, 0, `${label}: p1 = 0`);
		assert.equal(fx.Parameter2, 8, `${label}: p2 = 8`);
	}
});

test("RodOfSmithing builds a fresh Death (IWDOpcodes.cpp:1835) and Damage (:1838)", () => {
	const golem = (owner, _target, _p1, type) => type === 27;
	// roll(1,100,0) = 1 → the 5% arm; golem → instant death.
	const death = harness({ checkIWDTargeting: golem });
	const deathDesc = death.table.find((d) => d.name === "RodOfSmithing");
	deathDesc.fn({}, { Pos: { x: 0, y: 0 } }, onHitEffect());
	assert.equal(death.applied.length, 1);
	assert.equal(death.applied[0].Opcode, opcodeOf(death.registry, "Death"));
	assertFresh(death.applied[0], "RodOfSmithing/Death");
	assert.equal(death.applied[0].Parameter2, 8);
	assert.equal(death.applied[0].TimingMode, FX_DURATION.INSTANT_PERMANENT);

	// roll(1,100,0) = 50 → not the 5% arm; golem → 1d8+3, built as a fresh Damage.
	const damage = harness({
		checkIWDTargeting: golem,
		roll: (d, sides, adj) => (sides === 100 ? 50 : (adj | 0) + 1),
	});
	const damageDesc = damage.table.find((d) => d.name === "RodOfSmithing");
	damageDesc.fn({}, { Pos: { x: 0, y: 0 } }, onHitEffect());
	assert.equal(damage.applied.length, 1);
	const dmg = damage.applied[0];
	assert.equal(dmg.Opcode, opcodeOf(damage.registry, "Damage"));
	assertFresh(dmg, "RodOfSmithing/Damage");
	assert.equal(dmg.Parameter1, 4, "damage = roll(1, 8, 3) = 3 + 1");
	assert.equal(dmg.Parameter2, 0, "blunt, p2 = 0 (IWDOpcodes.cpp:1838)");
	assert.equal(dmg.SourceRef, "", "SourceRef stays empty");
});

test("CloakOfFear builds a fresh UmberHulkGaze (IWDOpcodes.cpp:1236)", () => {
	const { table, applied, registry } = harness();
	const desc = table.find((d) => d.name === "CloakOfFear");
	assert.ok(desc, "CloakOfFear is registered");
	const target = {
		Pos: { x: 0, y: 0 },
		stateGet: () => 0,
		getStat: () => 0,
		getCurrentArea: () => ({
			getActorCount: () => 2,
			getActor: (i) => (i === 0 ? target : { Pos: { x: 1, y: 1 } }),
		}),
	};
	const fx = onHitEffect();
	fx.Parameter1 = 3; // a live gaze counter (IWDOpcodes.cpp:1205)
	desc.fn({}, target, fx);

	assert.equal(applied.length, 1, "one victim → one gaze effect");
	const gaze = applied[0];
	assert.equal(gaze.Opcode, opcodeOf(registry, "UmberHulkGaze"));
	assertFresh(gaze, "CloakOfFear/UmberHulkGaze");
	assert.equal(gaze.SourceRef, "", "SourceRef stays empty");
	assert.equal(gaze.Target, FX_TARGET.SELF, "upstream sets no Target — CreateEffect's default");
	assert.equal(gaze.Power, 5, "Power is copied by hand");
	assert.equal(gaze.Parameter2, 8);
	assert.equal(gaze.TimingMode, FX_DURATION.INSTANT_PERMANENT);
});

test("applyDamageNearby half-fills a fresh Damage: SourceRef by hand, Resistance 0 (IWDOpcodes.cpp:331–339)", () => {
	const { table, applied, registry } = harness();
	// VitriolicSphere is the shortest path into applyDamageNearby (:1703–1718).
	const desc = table.find((d) => d.name === "VitriolicSphere");
	assert.ok(desc, "VitriolicSphere is registered");
	const target = {
		Pos: { x: 0, y: 0 },
		damage: () => {},
		getCurrentArea: () => ({
			getActorCount: () => 2,
			getActor: (i) => (i === 0 ? target : { Pos: { x: 2, y: 2 } }),
		}),
	};
	const fx = onHitEffect();
	fx.DiceThrown = 4; // survives the -2
	fx.Parameter1 = 7;
	desc.fn({}, target, fx);

	assert.equal(applied.length, 1, "one neighbour → one Damage effect");
	const spread = applied[0];
	assert.equal(spread.Opcode, opcodeOf(registry, "Damage"));
	assertFresh(spread, "applyDamageNearby/Damage");
	assert.equal(spread.SourceRef, "SPWI123", "upstream re-assigns SourceRef by hand (:339)");
	assert.equal(spread.PrimaryType, 0, "PrimaryType is NOT copied — no school-immunity arm");
	assert.equal(spread.Target, FX_TARGET.PRESET);
	assert.equal(spread.Parameter1, 7, "p1 = the source's Parameter1");
	assert.equal(spread.Parameter2, DAMAGE.DAMAGE_ACID << 16, "p2 = damagetype << 16");
	assert.equal(spread.Power, 5, "Power copied by hand");
	// The handler decrements DiceThrown by 2 before the spread (IWDOpcodes.cpp:1708) and
	// the effect copies the decremented field — upstream does the same.
	assert.equal(spread.DiceThrown, 2, "DiceThrown copied by hand after the -2");
	assert.equal(spread.DiceSides, 0, "DiceSides copied by hand (the source's 0)");
	assert.equal(spread.TimingMode, FX_DURATION.INSTANT_PERMANENT);
});

test("SoulEater's three stat bonuses are created fresh (IWDOpcodes.cpp:1391/1395/1399)", () => {
	const { table, applied, registry } = harness();
	const desc = table.find((d) => d.name === "SoulEater");
	assert.ok(desc, "SoulEater is registered");
	const target = {
		Pos: { x: 0, y: 0 },
		getStat: () => 0,
		damage: () => {},
		getInternalFlag: () => IF.REALLYDIED,
	};
	// `Scriptable::As<Actor>(Owner)` — a real Actor, so the bonus arm runs.
	desc.fn(new Actor({}), target, onHitEffect());

	assert.equal(applied.length, 3, "Str, Dex and Con each get one effect");
	const names = ["StrengthModifier", "DexterityModifier", "ConstitutionModifier"];
	for (let i = 0; i < 3; i++) {
		const bonus = applied[i];
		assert.equal(bonus.Opcode, opcodeOf(registry, names[i]), `${names[i]} is applied`);
		assertFresh(bonus, `SoulEater/${names[i]}`, 60);
		assert.equal(bonus.SourceRef, "", `${names[i]}: SourceRef stays empty`);
		assert.equal(bonus.Parameter1, 1, `${names[i]}: p1 = 1`);
		assert.equal(bonus.Parameter2, MOD_TYPE.ADDITIVE, `${names[i]}: p2 = MOD_ADDITIVE`);
		assert.equal(bonus.TimingMode, FX_DURATION.INSTANT_LIMITED, `${names[i]}: instant-limited`);
		assert.equal(bonus.Duration, 60, `${names[i]}: Duration = Time.turn_sec, set by hand`);
	}
});

test("no handler that upstream builds with CreateEffect still calls the copy helper", () => {
	const text = readFileSync(join(SRC, "plugins/IWDOpcodes/IWDOpcodes.js"), "utf8");
	for (const fn of [
		"applyDamageNearby",
		"fx_rod_of_smithing",
		"fx_mace_of_disruption",
		"fx_soul_eater",
		"fx_cloak_of_fear",
	]) {
		const start = text.indexOf(`function ${fn}(`);
		assert.ok(start >= 0, `${fn} exists`);
		const end = text.indexOf("\n}\n", start);
		const body = text.slice(start, end);
		assert.ok(
			!body.includes("createEffectCopy("),
			`${fn} must build with CreateEffect (a copy inherits Resistance/SourceRef/PrimaryType)`,
		);
	}
	// The four genuine CreateEffectCopy sites (IWDOpcodes.cpp:955/959/1013/1017) stay.
	assert.equal(
		text.match(/createEffectCopy\(/g).length,
		4,
		"the four deliberate copies (IWDOpcodes.cpp:955/959/1013/1017) must not be swept away",
	);
});
