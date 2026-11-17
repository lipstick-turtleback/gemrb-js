// Pass-3 parity recheck (round 257): Spell:CastPoint (op 148) — the point-target
// twin of Spell:Cast, via the ForceSpellPoint / ReallyForceSpellPoint action bridge.
// fx_cast_spell_point (FXOpcodes.cpp:4799): Parameter2==0 queues ForceSpellPointRES
// at fx.Pos; ==1 DirectlyCastSpellPoint at fx.CasterLevel (instant); ==2 at
// Parameter1 (instant). Unlike op 146 there is NO dead-caster gate (upstream
// asymmetry). The level rides int1 (SpellPointCore's resref form reads int1, not
// int0 — the genuine upstream asymmetry). With no projectile server the payload
// follows Projectile::Payload()'s caster-fallback (Projectile.cpp:436–441).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	applySpellEffects,
	buildScriptRegistry,
	Game,
	OPCODE_SPELL_CAST_POINT,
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
	"114 ForceSpellPoint(P:Target,I:Spell*Spell)",
	"262 ReallyForceSpellPoint(P:Target,I:Spell*Spell)",
].join("\n");

/** A SPIN938-like innate damage spell (same shape as spell-cast-opcode.test.js). */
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
					parameter2: 0x80000,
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

/** The op-148 carrier spell: one Spell:CastPoint effect naming the spell to force. */
const carrier = (resource, mode, level = 0) => ({
	name: "SEQCASTPT",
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
					opcode: OPCODE_SPELL_CAST_POINT,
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
	const map = new AreaMap({ id: "SEQPT" });
	game.addMap(map);
	const caster = new Scriptable({ type: 1, scriptName: "CASTER" });
	caster.hp = caster.hpMax = 20;
	caster.level = 5;
	for (const a of [caster]) map.addActor(a, game);
	game.spellLoader = {
		peek: (r) => (r.toUpperCase() === "SPWI112" ? damageSpell() : undefined),
		load: async (r) => (r.toUpperCase() === "SPWI112" ? damageSpell() : null),
	};
	return { game, map, caster };
};

test("op 148 mode 1 (instant) forces a point cast; payload caster-fallback damages", () => {
	const { game, caster } = setup();
	applySpellEffects(caster, carrier("SPWI112", 1), 0, caster.level, caster, game, {
		position: { x: 120, y: 200 },
	});
	assert.ok(caster.actionQueue?.length || caster.currentAction, "a point-cast action was queued");
	caster.processActions(); // ReallyForceSpellPoint is SC_INSTANT → fires on the first pass
	assert.deepEqual(caster.lastTargetPos, { x: 120, y: 200 }, "LastTargetPos = the point");
	assert.equal(caster.hp, 16, "4 magical damage via the caster-fallback payload");
});

test("op 148 mode 0 holds the casting countdown, then fires (ForceSpellPoint)", () => {
	const { game, caster } = setup();
	applySpellEffects(caster, carrier("SPWI112", 0), 0, caster.level, caster, game, {
		position: { x: 30, y: 40 },
	});
	caster.processActions(); // pass 1 arms the countdown (castTime 1 → 6 ticks)
	assert.ok(caster.currentSpell, "cast in progress");
	assert.deepEqual(caster.lastTargetPos, { x: 30, y: 40 });
	assert.equal(caster.hp, 20, "no damage before cast end");
	for (let i = 0; i < 8 && caster.hp === 20; i++) caster.processActions();
	assert.equal(caster.hp, 16, "damage lands after the countdown");
});

test("op 148 with an empty resource queues nothing", () => {
	const { game, caster } = setup();
	applySpellEffects(caster, carrier("", 1), 0, caster.level, caster, game, {
		position: { x: 1, y: 2 },
	});
	assert.equal(caster.actionQueue?.length ?? 0, 0);
	assert.equal(caster.hp, 20);
});
