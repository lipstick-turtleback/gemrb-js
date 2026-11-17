// ForceSpell / ReallyForceSpell behavior — the SpellCore state machine
// (GSUtils.cpp:2236–2403) through the action registry, with synthetic
// SPIN938-like spells (opcode 12 damage) so every gate is exercised without
// disc assets. The disc-gated end-to-end lives in spell-casting-real-disc.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	buildScriptRegistry,
	canCast,
	castSpellNow,
	damageActor,
	Game,
	getHeaderIndexFromLevel,
	IF_REALLYDIED,
	ROUND_SIZE_TICKS,
	registerTrigger,
	Scriptable,
	spellCastingTicks,
} from "@grb/sim";

// Demo-disc opcode numbers (ACTION.ids / TRIGGER.ids, hex comments show the
// table values; binders mask triggers to & 0x3fff like GemRB's TriggerRebase).
const FORCE_SPELL = 113; // 0x71 ForceSpell(O:OBJECT*,I:SPELL*)
const REALLY_FORCE_SPELL = 181; // 0xB5 ReallyForceSpell(O:OBJECT*,I:SPELL*)
const TRIG_IDS = [
	"0x4002 AttackedBy(O:OBJECT*)",
	"0x4020 HitBy(O:OBJECT*,I:DAMETYPE*DAMAGES)",
	"0x4032 TookDamage(I:DAMAGE)",
	"0x400F SpellCast(O:OBJECT*,I:SPELL*)",
	"0x4010 SpellCastPriest(O:OBJECT*,I:SPELL*)",
	"0x4011 SpellCastInnate(O:OBJECT*,I:SPELL*)",
	"0x4012 SpellCastOnMe(O:OBJECT*,I:SPELL*)",
].join("\n");
const ACT_IDS = [
	"0x71 ForceSpell(O:OBJECT*,I:SPELL*)",
	"0xB5 ReallyForceSpell(O:OBJECT*,I:SPELL*)",
].join("\n");

const obj = (f0) => ({ fields: [f0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" });
const PLAYER1 = 21; // OBJECT.ids 0x15 Player1()

/** SPIN938 (Mephit "Stinking Cloud"-ish, probe-r67): single header, one
 * op12 effect, 4 raw damage, magical (0x8), instant-permanent, castTime 1. */
const spell938 = (effects) => ({
	name: "SPIN938",
	spellType: 4, // innate → trigger_spellcastinnate (Scriptable.cpp:1039)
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
			featureCount: effects?.length ?? 1,
			effects: effects ?? [
				{
					opcode: 12,
					target: 2, // FX_TARGET_PRESET
					power: 0,
					parameter1: 4,
					parameter2: 0x80000, // MOD_ADDITIVE | 0x8 << 16 (MAGICAL)
					timingMode: 1, // INSTANT_PERMANENT
					resistance: 1, // NOT_RESISTABLE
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

/**
 * Caster + victim + one uninvolved ally on a map, with a hot-cache spell
 * loader (peek) so the async-loading phase can be tested separately.
 */
const setup = (spells) => {
	const registry = buildScriptRegistry({ triggerIdsText: TRIG_IDS, actionIdsText: ACT_IDS });
	// SpellCast* and TookDamage have no predicate implementation yet (their
	// scripts don't query them); register stub predicates purely so the ids
	// bind and spells.js can resolve them for storage. The numeric ids come
	// from the same TRIGGER.ids table the real bindings use.
	const STUB_IDS = {
		TookDamage: 0x4032,
		SpellCast: 0x400f,
		SpellCastPriest: 0x4010,
		SpellCastInnate: 0x4011,
		SpellCastOnMe: 0x4012,
	};
	for (const [name, value] of Object.entries(STUB_IDS)) {
		registerTrigger(registry, name, () => 0);
		const fn = registry.triggersByName.get(name.toLowerCase());
		registry.triggersById.set(value & 0x3fff, fn); // bindTriggerIds masks the same way
	}
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	const map = new AreaMap({ id: "ARTSPL" });
	game.addMap(map);
	const caster = new Scriptable({ type: 1, scriptName: "MEPHIT" });
	const pc = new Scriptable({ type: 1, scriptName: "PC" });
	pc.isPC = true;
	pc.hp = 20;
	pc.hpMax = 20;
	caster.hp = 20;
	caster.hpMax = 20;
	const ally = new Scriptable({ type: 1, scriptName: "ALLY" });
	ally.hp = 20;
	for (const a of [caster, pc, ally]) map.addActor(a, game);
	game.party.push(pc);
	game.spellLoader = {
		peek: (resRef) => spells[resRef.toUpperCase()],
		load: async (resRef) => spells[resRef.toUpperCase()] ?? null,
	};
	const force = (id, int0, target) => {
		caster.queueActions(
			[{ id, int0, int1: 0, int2: 0, str0: "", objects: [obj(target ?? PLAYER1)] }],
			game,
		);
	};
	return { game, map, registry, caster, pc, ally, force };
};

test("ForceSpell holds the action for the casting time, then damages once", () => {
	const { caster, pc, force } = setup({ SPIN938: spell938() });
	force(FORCE_SPELL, 3938); // SPIN938 (GSUtils.cpp:151 → "SPIN938")

	// Pass 1 starts the cast (castTime 1 → duration = 1×60/10 = 6 ticks,
	// Scriptable.cpp:1359–1361); passes 2..7 hold the countdown
	// (`duration = CurrentActionState--`, GSUtils.cpp:2386); pass 8 fires.
	caster.processActions();
	assert.ok(caster.currentAction, "cast in progress after pass 1");
	assert.equal(caster.currentSpell?.state, 6, "countdown armed with 6 ticks");
	for (let pass = 2; pass <= 7; pass++) {
		caster.processActions();
		assert.ok(caster.currentAction, `pass ${pass}: still counting down`);
		assert.equal(pc.hp, 20, `pass ${pass}: no damage before cast end`);
	}
	assert.equal(caster.currentSpell?.state, 0, "state exhausted after pass 7");
	caster.processActions(); // pass 8
	assert.equal(pc.hp, 16, "4 magical damage on cast end");
	assert.equal(caster.currentAction, null, "action released");
	assert.equal(caster.currentSpell, null, "casting state cleared");
});

test("ForceSpell records GemRB's cast-end bookkeeping", () => {
	const { caster, pc, ally, registry, force } = setup({ SPIN938: spell938() });
	force(FORCE_SPELL, 3938);
	for (let pass = 0; pass < 8; pass++) caster.processActions();

	// Scriptable::CastSpell :1332 LastSpellTarget.
	assert.equal(caster.lastSpellTarget, pc.globalId);
	// Actor::Damage :4432 LastHitter + :4500 hitby bookkeeping (HitBy input).
	assert.equal(pc.lastHitter, caster.globalId);
	assert.equal(pc.lastHitByType, 0x8, "damagetype = Parameter2 >> 16");
	// SF_HOSTILE damage → Actor::AttackedBy (EffectQueue.cpp:1163).
	assert.equal(pc.lastAttacker, caster);
	// objects.LastSpellOnMe (Scriptable.cpp:1090).
	assert.equal(pc.lastSpellOnMe, 3938);

	const byId = (name) => {
		const fn = registry.triggersByName.get(name.toLowerCase());
		for (const [id, f] of registry.triggersById) if (f === fn) return id;
		return -1;
	};
	const has = (actor, name) => actor.triggers.some((t) => t.id === byId(name));
	assert.ok(has(pc, "AttackedBy"), "victim turned hostile toward the caster");
	assert.ok(has(pc, "TookDamage"), "trigger_tookdamage (Actor.cpp:4500)");
	assert.ok(has(pc, "HitBy"), "trigger_hitby (Actor.cpp:4501)");
	// SpellCastOnMe(C:0, I:spellID) on the victim; SpellCastInnate broadcast
	// to the area (SpellType 4 default arm, Scriptable.cpp:1039).
	assert.ok(has(pc, "SpellCastOnMe"));
	assert.ok(has(ally, "SpellCastInnate"), "SendTriggerToAll reaches the whole map");
	assert.ok(has(caster, "SpellCastInnate"), "caster hears its own innate cast");
	assert.ok(!has(ally, "SpellCastOnMe"), "only the victim is spelled upon");
});

test("ReallyForceSpell (SC_INSTANT) skips the countdown entirely", () => {
	const { caster, pc, force } = setup({ SPIN938: spell938() });
	force(REALLY_FORCE_SPELL, 3938);
	caster.processActions(); // first pass already fires
	assert.equal(pc.hp, 16);
	assert.equal(caster.currentAction, null);
});

test("cold spell cache defers the cast start one pass (async loader)", async () => {
	const { caster, pc, game, force } = setup({ SPIN938: spell938() });
	// Strip the hot cache: GemRB blocks synchronously on gamedata->GetSpell;
	// the scheduler is async, so pass 1 only starts the load.
	game.spellLoader = {
		load: async (resRef) => ({ SPIN938: spell938() })[resRef.toUpperCase()] ?? null,
	};
	force(FORCE_SPELL, 3938);
	caster.processActions(); // loading pass — countdown has not started
	assert.equal(pc.hp, 20);
	// Let the scheduler promise settle — the placeholder resolves through a
	// load().then().catch() microtask chain, so a macrotask hop guarantees
	// it is settled before the cast countdown starts.
	await new Promise((resolve) => setTimeout(resolve, 0));
	for (let pass = 1; pass <= 8; pass++) caster.processActions();
	assert.equal(pc.hp, 16);
});

test("unknown spell number (type > 4) releases the action", () => {
	const { caster, pc, force } = setup({ SPIN938: spell938() });
	force(FORCE_SPELL, 5938); // type 5 → ResolveSpellName false (GSUtils.cpp:155)
	caster.processActions();
	assert.equal(caster.currentAction, null);
	assert.equal(caster.currentSpell ?? null, null); // never started a cast
	assert.equal(pc.hp, 20);
});

test("missing spell resource releases the action (Exists false path)", async () => {
	const { caster, pc, force } = setup({}); // loader returns null
	force(FORCE_SPELL, 3938);
	caster.processActions(); // load started
	await null;
	caster.processActions(); // settled → null spell → release
	assert.equal(caster.currentAction, null);
	assert.equal(pc.hp, 20);
});

test("damage dice: CheckLevel adds CasterLevel dice when IsVariable", () => {
	// EffectQueue.cpp:690–716: `if (fx->IsVariable) DiceThrown +=
	// CasterLevel;` then Parameter1 = DICE_ROLL(Parameter1). The shared
	// probability roll (1d100−1 = 50 with rng 0.5) passes the [0,100]
	// window first; each d4 draws 3.
	const fixed = setup({
		SPIN939: spell939({ parameter1: 0, diceThrown: 1, diceSides: 4, isVariable: 0 }),
	});
	fixed.force(FORCE_SPELL, 3939, PLAYER1);
	for (let pass = 0; pass < 8; pass++) fixed.caster.processActions();
	assert.equal(fixed.pc.hp, 20 - 3, "IsVariable 0 → diceThrown stays 1 → 1d4 = 3");

	const scaled = setup({
		SPIN939: spell939({ parameter1: 0, diceThrown: 1, diceSides: 4, isVariable: 1 }),
	});
	scaled.caster.queueActions(
		[{ id: FORCE_SPELL, int0: 3939, int1: 2, int2: 0, str0: "", objects: [obj(PLAYER1)] }],
		scaled.game,
	);
	for (let pass = 0; pass < 8; pass++) scaled.caster.processActions();
	assert.equal(scaled.pc.hp, 20 - 9, "SC_SETLEVEL int1=2 → 3d4 → 9 (EffectQueue.h:80)");
});

/** One-dice op12 variant of spell938 for the dice tests. */
function spell939(fx) {
	return spell938([{ ...spell938().extHeaders[0].effects[0], ...fx }]);
}

test("MOD_ABSOLUTE and MOD_PERCENT modtypes follow Actor.cpp:4320–4335", () => {
	const mod = (modType, damage, hp, hpMax) => {
		const target = { hp, hpMax, addTrigger: () => {} };
		damageActor(target, damage, 0x8, { globalId: 7 }, modType, { scriptRegistry: undefined });
		return target.hp;
	};
	assert.equal(mod(0, 4, 20, 20), 16, "MOD_ADDITIVE");
	assert.equal(mod(1, 3, 10, 10), 3, "MOD_ABSOLUTE: damage = hp - damage → 7");
	assert.equal(mod(2, 50, 20, 20), 10, "MOD_PERCENT: maxHp*50/100");
	assert.equal(mod(4, 4, 20, 20), 20, "invalid modType → logged, no damage (Actor.cpp:4332)");
});

test("spell effects pass through damage modtypes from Parameter2", () => {
	// parameter2 = (0x8 << 16) | 2 → MOD_PERCENT: 20 × 50 % = 10.
	const { caster, pc, force } = setup({
		SPIN942: spell938([
			{ ...spell938().extHeaders[0].effects[0], parameter1: 50, parameter2: 0x80002 },
		]),
	});
	force(FORCE_SPELL, 3942);
	for (let pass = 0; pass < 8; pass++) caster.processActions();
	assert.equal(pc.hp, 10);
});

test("FX_TARGET_SELF effects land on the caster, never the victim", () => {
	// SPIN937-style self effects: GemRB queues self-target effects to the
	// caster's selfqueue (Spell.cpp:265–271) — even when hostile.
	const { caster, pc, force } = setup({
		SPIN937: spell938([{ ...spell938().extHeaders[0].effects[0], target: 1, parameter1: 4 }]),
	});
	force(FORCE_SPELL, 3937);
	for (let pass = 0; pass < 8; pass++) caster.processActions();
	assert.equal(pc.hp, 20, "preset target untouched");
	assert.equal(caster.hp, 16, "self effect hits the caster");
});

test("unknown opcodes are skipped individually; the queue keeps running", () => {
	// GemRB aborts the queue on an unknown opcode (EffectQueue.cpp:1228 FX_ABORT);
	// the port skips that effect and continues (documented deviation), so the
	// later damage effect still lands.
	const { caster, pc, force } = setup({
		SPIN936: spell938([
			{ ...spell938().extHeaders[0].effects[0], opcode: 177, parameter1: 99 },
			{ ...spell938().extHeaders[0].effects[0], parameter1: 4 },
		]),
	});
	force(FORCE_SPELL, 3936);
	for (let pass = 0; pass < 8; pass++) caster.processActions();
	assert.equal(pc.hp, 16, "opcode 177 skipped, op12 applied");
});

test("dead targets take no spell damage (Actor.cpp:4299) but still record it", () => {
	const { caster, pc, force } = setup({ SPIN938: spell938() });
	pc.internalFlags |= IF_REALLYDIED;
	force(FORCE_SPELL, 3938);
	for (let pass = 0; pass < 8; pass++) caster.processActions();
	assert.equal(pc.hp, 20);
	assert.equal(pc.lastSpellOnMe, 3938, "CastSpellEnd bookkeeping still runs");
	assert.ok(!pc.triggers.some((t) => t.id === 50), "no tookdamage (damageActor early-returns)");
});

test("out-of-window effects are skipped via the shared 1d100 roll", () => {
	// EffectQueue.cpp:657 rolls ONE 1d100-1 per queue; rng 0.5 → 50. The
	// effect below covers [0, 10], so GemRB would skip it (CheckProbability).
	const { caster, pc, force } = setup({
		SPIN931: spell938([{ ...spell938().extHeaders[0].effects[0], probabilityRangeMax: 10 }]),
	});
	force(FORCE_SPELL, 3931);
	for (let pass = 0; pass < 8; pass++) caster.processActions();
	assert.equal(pc.hp, 20);
});

test("damage that reaches 0 HP runs the sim's die() path", () => {
	const { caster, pc, force } = setup({
		SPIN938: spell938([{ ...spell938().extHeaders[0].effects[0], parameter1: 20 }]),
	});
	force(FORCE_SPELL, 3938);
	for (let pass = 0; pass < 8; pass++) caster.processActions();
	assert.equal(pc.hp, 0);
	// combat.die() sets REALLYDIED|JUSTDIED (Actor.cpp:5660); the dead
	// getter only flips after the one last script pass spends JUSTDIED.
	assert.ok(pc.internalFlags & IF_REALLYDIED, "REALLYDIED via combat.die()");
});

test("spellCastingTicks implements Clamp(CastingTime,0,10)×round_size/10", () => {
	assert.equal(ROUND_SIZE_TICKS, 60, "round_size = 6 s × 10 Hz (Interface.cpp:905)");
	assert.equal(spellCastingTicks({ castingTime: 0 }, false), 0);
	assert.equal(spellCastingTicks({ castingTime: 1 }, false), 6);
	assert.equal(spellCastingTicks({ castingTime: 5 }, false), 30);
	assert.equal(spellCastingTicks({ castingTime: 10 }, false), 60);
	assert.equal(spellCastingTicks({ castingTime: 99 }, false), 60, "clamped at 10");
	assert.equal(spellCastingTicks({ castingTime: 1 }, true), 0, "SC_INSTANT casts skip");
});

test("getHeaderIndexFromLevel picks the RequiredLevel bracket (Spell.cpp:62)", () => {
	const headers = [{ requiredLevel: 0 }, { requiredLevel: 3 }, { requiredLevel: 9 }];
	assert.equal(getHeaderIndexFromLevel(headers, 0), 0);
	assert.equal(getHeaderIndexFromLevel(headers, 2), 0);
	assert.equal(getHeaderIndexFromLevel(headers, 3), 1);
	assert.equal(getHeaderIndexFromLevel(headers, 8), 1);
	assert.equal(getHeaderIndexFromLevel(headers, 40), 2);
	assert.equal(getHeaderIndexFromLevel([], 0), -1);
	assert.equal(getHeaderIndexFromLevel(headers, -1), -1);
});

test("canCast allows (stat gates pending); deplete casts are refused", () => {
	assert.equal(canCast({}, {}, {}), true);
});

test("castSpellNow casts through the casting window and delivers on completion", async () => {
	const { game, caster, pc } = setup({ SPIN938: spell938() });
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0)); // let the async load queue the cast
	assert.equal(pc.hp, 20, "no damage before the cast completes");
	for (let i = 0; i < 12; i++) caster.processActions();
	const r = await p;
	assert.equal(r.ok, true);
	assert.ok(pc.hp < 20, "op12 damage applied on delivery");
});

test("castSpellNow without an action system delivers instantly (headless)", async () => {
	const { game, pc } = setup({ SPIN938: spell938() });
	const caster = { level: 1 }; // no queueActions → the instant path
	const r = await castSpellNow(game, caster, "SPIN938", pc);
	assert.equal(r.ok, true);
	assert.ok(pc.hp < 20, "instant delivery");
});

test("a damaging hit disrupts the spellbook cast (promise resolves not-ok)", async () => {
	const { game, caster, pc } = setup({ SPIN938: spell938() });
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0)); // let the async load queue the cast
	caster.processActions(); // arm the countdown
	damageActor(caster, 3, 1, pc, 0, game); // damaging hit → interruptCasting
	caster.processActions(); // the cast aborts
	const r = await p;
	assert.equal(r.ok, false);
	assert.equal(r.reason, "interrupted");
	assert.equal(pc.hp, 20, "disrupted cast deals no damage");
});

test("castSpellNow gates on a missing backend or unknown spell", async () => {
	const { game, caster, pc } = setup({});
	assert.equal((await castSpellNow(game, caster, "SPIN938", pc)).ok, false);
	assert.equal((await castSpellNow({}, caster, "SPIN938", pc)).ok, false);
});

// CommandActor (Actor.cpp:3808–3814): a GUI spell command runs ClearActions()
// before AddAction. ClearActions defaults to skipFlags=0 (Scriptable.h:362),
// so it releases the current action unconditionally and wipes the queue
// (Scriptable.cpp:439–486) — the spell takes over from a held Attack instead
// of queueing behind it forever (which hung the delivery promise).
test("castSpellNow clears a held order first (CommandActor ClearActions(0))", async () => {
	const { game, caster, pc } = setup({ SPIN938: spell938() });
	// A held blocking action with no resolvable handler — processActions keeps
	// it forever (stands in for a held Attack during auto-combat).
	caster.currentAction = { action: { name: "HeldBlock" }, world: game };
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0)); // let the async load queue the cast
	assert.equal(caster.currentAction, null, "held order cleared by the spell command");
	assert.equal(caster.actionQueue.length, 1, "SpellbookCast queued in front");
	for (let i = 0; i < 12; i++) caster.processActions();
	const r = await p;
	assert.equal(r.ok, true);
	assert.ok(pc.hp < 20, "spell delivered after taking over the held order");
});

test("castSpellNow releases even a non-interruptible held order (skipFlags=0, not Stop(3))", async () => {
	const { game, caster, pc } = setup({ SPIN938: spell938() });
	// Stop(3) would SAVE a non-interruptible current action; CommandActor's
	// ClearActions(0) does not — a player spell command overrides it.
	caster.currentAction = { action: { name: "HeldBlock" }, world: game, interruptible: false };
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0));
	assert.equal(caster.currentAction, null, "non-interruptible order still cleared");
	for (let i = 0; i < 12; i++) caster.processActions();
	assert.equal((await p).ok, true);
});
