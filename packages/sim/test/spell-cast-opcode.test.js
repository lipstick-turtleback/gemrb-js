// Pass-3 parity recheck (round 256): Spell:Cast (op 146) — cast another spell via
// the ForceSpell / ReallyForceSpell action bridge. fx_cast_spell (FXOpcodes.cpp:4741,
// EFFECT_NO_ACTOR): Parameter2==0 queues ForceSpellRES (no deplete/interrupt,
// caster-or-provided level); ==1 DirectlyCastSpell at fx.CasterLevel (instant);
// ==2 (EE) at Parameter1 (instant). The effect handler is sync and the spellLoader
// async, so the cast rides the SpellCore action system (caster.queueActions). The
// target rides objects as its globalId (resolveObject has no raw-actor passthrough).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	applySpellEffects,
	buildScriptRegistry,
	Game,
	IF_REALLYDIED,
	OPCODE_SPELL_CAST,
	registerTrigger,
	Scriptable,
} from "@grb/sim";

const TRIG_IDS = [
	"0x400F SpellCast(O:OBJECT*,I:SPELL*)",
	"0x4010 SpellCastPriest(O:OBJECT*,I:SPELL*)",
	"0x4011 SpellCastInnate(O:OBJECT*,I:SPELL*)",
	"0x4012 SpellCastOnMe(O:OBJECT*,I:SPELL*)",
].join("\n");
const ACT_IDS = [
	"0x71 ForceSpell(O:OBJECT*,I:SPELL*)",
	"0xB5 ReallyForceSpell(O:OBJECT*,I:SPELL*)",
].join("\n");

/** A SPIN938-like innate damage spell: one op12 effect, 4 magical damage,
 * instant-permanent, castTime 1 (same shape as spell-casting.test.js). */
const damageSpell = () => ({
	name: "SPWI112",
	spellType: 4,
	spellLevel: 0,
	flags: 0,
	extHeaders: [
		{
			form: 1,
			hostile: 0,
			location: 2,
			target: 2,
			targetNumber: 1,
			range: 4,
			requiredLevel: 0,
			castingTime: 1,
			featureCount: 1,
			effects: [
				{
					opcode: 12,
					target: 2,
					power: 0,
					parameter1: 4,
					parameter2: 0x80000, // MOD_ADDITIVE | MAGICAL<<16
					timingMode: 1,
					resistance: 1,
					duration: 0,
					probabilityRangeMax: 100,
					probabilityRangeMin: 0,
					resource: "",
					diceThrown: 0,
					diceSides: 4,
					savingThrowType: 0,
					savingThrowBonus: 0,
					isVariable: 0,
					isSaveForHalfDamage: 0,
				},
			],
		},
	],
});

/** The op-146 carrier spell: one Spell:Cast effect naming the spell to force. */
const carrier = (resource, mode, level = 0) => ({
	name: "SEQCAST",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [
		{
			location: 2,
			target: 2,
			featureCount: 1,
			effects: [
				{
					opcode: OPCODE_SPELL_CAST,
					target: 2,
					parameter1: level,
					parameter2: mode,
					timingMode: 1,
					resistance: 1,
					duration: 0,
					probabilityRangeMin: 0,
					probabilityRangeMax: 100,
					resource,
					diceThrown: 0,
					diceSides: 0,
					savingThrowType: 0,
					savingThrowBonus: 0,
					isVariable: 0,
				},
			],
		},
	],
});

const setup = () => {
	const registry = buildScriptRegistry({ triggerIdsText: TRIG_IDS, actionIdsText: ACT_IDS });
	for (const [name, value] of Object.entries({
		SpellCast: 0x400f,
		SpellCastPriest: 0x4010,
		SpellCastInnate: 0x4011,
		SpellCastOnMe: 0x4012,
	})) {
		registerTrigger(registry, name, () => 0);
		registry.triggersById.set(value & 0x3fff, registry.triggersByName.get(name.toLowerCase()));
	}
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	const map = new AreaMap({ id: "SEQCAST" });
	game.addMap(map);
	const caster = new Scriptable({ type: 1, scriptName: "CASTER" });
	caster.hp = caster.hpMax = 20;
	caster.level = 5;
	const target = new Scriptable({ type: 1, scriptName: "TARGET" });
	target.hp = target.hpMax = 20;
	for (const a of [caster, target]) map.addActor(a, game);
	game.spellLoader = {
		peek: (r) => (r.toUpperCase() === "SPWI112" ? damageSpell() : undefined),
		load: async (r) => (r.toUpperCase() === "SPWI112" ? damageSpell() : null),
	};
	return { game, map, caster, target };
};

test("op 146 mode 1 (instant) forces the spell onto the target via ReallyForceSpell", () => {
	const { game, caster, target } = setup();
	applySpellEffects(caster, carrier("SPWI112", 1), 0, caster.level, target, game);
	assert.ok(caster.actionQueue?.length || caster.currentAction, "a cast action was queued");
	caster.processActions(); // ReallyForceSpell is SC_INSTANT → fires on the first pass
	assert.equal(target.hp, 16, "4 magical damage landed on the forced target");
});

test("op 146 mode 0 holds the casting countdown, then damages (ForceSpell)", () => {
	const { game, caster, target } = setup();
	applySpellEffects(caster, carrier("SPWI112", 0), 0, caster.level, target, game);
	caster.processActions(); // pass 1 arms the countdown (castTime 1 → 6 ticks)
	assert.ok(caster.currentSpell, "cast in progress");
	assert.equal(target.hp, 20, "no damage before cast end");
	for (let i = 0; i < 8 && target.hp === 20; i++) caster.processActions();
	assert.equal(target.hp, 16, "damage lands after the countdown");
});

test("op 146 declines a dead caster (no action queued)", () => {
	const { game, caster, target } = setup();
	caster.internalFlags = IF_REALLYDIED;
	applySpellEffects(caster, carrier("SPWI112", 1), 0, caster.level, target, game);
	assert.equal(caster.actionQueue?.length ?? 0, 0, "no action for a dead caster");
	assert.equal(target.hp, 20);
});

test("op 146 with an empty resource queues nothing", () => {
	const { game, caster, target } = setup();
	applySpellEffects(caster, carrier("", 1), 0, caster.level, target, game);
	assert.equal(caster.actionQueue?.length ?? 0, 0);
	assert.equal(target.hp, 20);
});
