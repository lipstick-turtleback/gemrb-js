// SPDX-License-Identifier: GPL-2.0-or-later
// The crowd-control handlers of mechanics/characters/conditions.md, driven through the
// real opcode registry: the opcode numbers come from the vendored BG2:EE `effects.ids`,
// the handlers from FXOpcodes' own registration table, and the targets are real Actors.
// Nothing here restates the chapter's pseudocode — each assertion is a state bit, a
// stat, a spell state or a return code that the port must produce.
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_DURATION } from "../../../packages/engine/src/core/Effect.js";
import { EffectQueue, FX_RESULT, matchIds } from "../../../packages/engine/src/core/EffectQueue.js";
import { OpcodeRegistry } from "../../../packages/engine/src/core/OpcodeRegistry.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { OpcodeParams } from "../../../packages/engine/src/includes/opcode_params.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

const fxOf = (fields) => Object.assign(new Effect(), fields);
const IDS = parseIds(UNHARDCODED_BG2EE["effects.ids"], "effects.ids");
/** The opcode number BG2:EE's own `effects.ids` gives a symbol. */
const op = (symbol) => IDS.symbolToValue.get(symbol.toUpperCase());

const CONDITION_OPS = [
	"State:Stun",
	"Cure:Stun",
	"State:Hold",
	"State:Hold2",
	"State:HoldNoIcon",
	"Cure:Hold",
	"State:Panic",
	"State:Feeblemind",
	"Cure:Feeblemind",
	"Overlay:Web",
	"Icon:Display",
];

function harness({ cutscene = false, features = [], game = null, panicFlee = null } = {}) {
	const reg = new OpcodeRegistry();
	const reg2 = { resolveEffect: (ref) => reg.resolveEffect(ref) };
	const ctx = {
		hasFeature: (flag) => features.includes(flag),
		inCutSceneMode: () => cutscene,
		resolveEffect: reg2.resolveEffect,
		roll: (dice) => dice,
		time: { round_size: 90 },
		game,
		gameData: null,
		panicFlee,
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(new Map(CONDITION_OPS.map((name) => [op(name), name])));
	return {
		reg,
		/** Dispatch exactly as EffectQueue does: desc.fn(owner, target, fx). */
		run: (symbol, target, fields = {}) =>
			reg
				.getOpcodeDesc(op(symbol))
				.fn(null, target, fxOf({ Opcode: op(symbol), Parameter1: 0, Parameter2: 0, ...fields })),
	};
}

/** The opcodes a queue still holds live; a removal only tombstones (JUST_EXPIRED). */
const liveOps = (q) =>
	q.effects.filter((fx) => fx.TimingMode !== FX_DURATION.JUST_EXPIRED).map((fx) => fx.Opcode);

function actor(fields = {}) {
	const a = new Actor({ rand: () => 1, hasFeedback: () => false, ...fields });
	a.registerDefaultPCFs();
	a.InternalFlags |= 0x40; // IF.INITIALIZED — SetStat runs the PCFs
	a.fxqueue = new EffectQueue({ resolveEffect: (ref) => (typeof ref === "number" ? ref : -1) });
	a.fxqueue.setOwner(a);
	a.fxqueue.services.resolveEffect = (ref) => {
		if (typeof ref === "number") return ref;
		if (typeof ref === "string") return op(ref) ?? -1;
		return ref?.name ? (op(ref.name) ?? -1) : -1;
	};
	return a;
}

test("State:Stun is skipped for a dead or cutscene target and otherwise only stuns", () => {
	const h = harness();
	const live = actor();
	assert.equal(h.run("State:Stun", live), FX_RESULT.APPLIED);
	assert.ok(live.stateGet(IE.STATE_STUNNED));
	// STATE_STILL = STUNNED|FROZEN|PETRIFIED, so the immobility machinery picks it up...
	assert.ok(live.immobile());
	// ...but a stun is not helpless, so its scripts keep ticking (Map.cpp:509)
	assert.equal(live.stateGet(IE.STATE_HELPLESS), 0);

	const dead = actor();
	dead.BaseStats[IE.IE_STATE_ID] = IE.STATE_DEAD;
	dead.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(h.run("State:Stun", dead), FX_RESULT.NOT_APPLIED);
	assert.equal(dead.stateGet(IE.STATE_STUNNED), 0);

	const cut = harness({ cutscene: true });
	assert.equal(cut.run("State:Stun", actor()), FX_RESULT.NOT_APPLIED);
});

test("Cure:Stun base-cures the bit and removes both hold-effect families", () => {
	const h = harness();
	const a = actor();
	a.stateSet(IE.STATE_STUNNED);
	a.BaseStats[IE.IE_STATE_ID] = IE.STATE_STUNNED;
	a.fxqueue.addEffect(fxOf({ Opcode: op("State:Stun"), TimingMode: FX_DURATION.INSTANT_LIMITED }));
	a.fxqueue.addEffect(
		fxOf({ Opcode: op("State:HoldNoIcon"), TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	// a third effect of an unrelated opcode must survive
	a.fxqueue.addEffect(
		fxOf({ Opcode: op("State:Feeblemind"), TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	assert.equal(h.run("Cure:Stun", a), FX_RESULT.NOT_APPLIED);
	assert.equal(a.BaseStats[IE.IE_STATE_ID] & IE.STATE_STUNNED, 0, "base bit cleared");
	assert.deepEqual(liveOps(a.fxqueue), [op("State:Feeblemind")]);
});

test("State:Hold honours match_ids and holds without helpness; the cure spares Hold2", () => {
	const h = harness();
	const a = actor();
	a.BaseStats[IE.IE_EA] = IE.EA_ENEMY;
	a.Modified[IE.IE_EA] = IE.EA_ENEMY;
	// table 2 is EA, value 51 matches nothing here
	assert.equal(h.run("State:Hold", a, { Parameter2: 2, Parameter1: 51 }), FX_RESULT.NOT_APPLIED);
	assert.equal(a.getStat(IE.IE_HELD), 0, "a rejected hold writes nothing");
	assert.ok(!a.hasSpellState(OpcodeParams.SS_HELD));
	// Parameter1 0 disables the IDS gate entirely
	assert.equal(h.run("State:Hold", a, { Parameter2: 2, Parameter1: 0 }), FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_HELD), 1);
	assert.ok(a.hasSpellState(OpcodeParams.SS_HELD));
	assert.ok(a.immobile());
	// like Stun, a hold is not helpless: the HELPLESS script skip does not apply
	assert.equal(a.stateGet(IE.STATE_HELPLESS), 0);

	// the documented quirk: Cure:Hold removes State:Hold and State:HoldNoIcon, never Hold2
	const held = actor();
	for (const symbol of ["State:Hold", "State:Hold2", "State:HoldNoIcon"]) {
		held.fxqueue.addEffect(fxOf({ Opcode: op(symbol), TimingMode: FX_DURATION.INSTANT_LIMITED }));
	}
	assert.equal(h.run("Cure:Hold", held), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(
		liveOps(held.fxqueue),
		[op("State:Hold2")],
		"State:Hold2 (op 185) survives Cure:Hold",
	);
});

test("Overlay:Web adds helplessness on top of the hold, and FreeAction is IWD-only", () => {
	const h = harness();
	const a = actor();
	assert.equal(h.run("Overlay:Web", a), FX_RESULT.APPLIED);
	assert.ok(a.hasSpellState(OpcodeParams.SS_WEB));
	assert.equal(a.getStat(IE.IE_WEB), 1);
	assert.equal(a.getStat(IE.IE_HELD), 1);
	// the one crowd-control setter that also sets HELPLESS, so scripts are skipped
	assert.ok(a.stateGet(IE.STATE_HELPLESS));
	// SS_FREEACTION is written by the IWD2 opcodes only (IWDOpcodes.cpp:2482), so on a
	// BG2 profile this gate can never fire — the chapter calls it dead on BG2
	const freed = actor();
	freed.setSpellState(OpcodeParams.SS_FREEACTION);
	assert.equal(h.run("Overlay:Web", freed), FX_RESULT.NOT_APPLIED);
	assert.equal(freed.getStat(IE.IE_HELD), 0);
	assert.ok(!freed.stateGet(IE.STATE_HELPLESS));
});

test("State:Feeblemind is always stored and pins INT at 3; the cure reverses both", () => {
	const h = harness({ features: [] }); // EE portrait icons are a presentation no-op here
	const a = actor();
	a.BaseStats[IE.IE_INT] = 18;
	a.Modified[IE.IE_INT] = 18;
	// always FX_APPLIED: the INT write must stay queued, or curing could not undo it
	assert.equal(h.run("State:Feeblemind", a), FX_RESULT.APPLIED);
	assert.ok(a.stateGet(IE.STATE_FEEBLE));
	assert.equal(a.getStat(IE.IE_INT), 3);
	a.fxqueue.addEffect(
		fxOf({ Opcode: op("State:Feeblemind"), TimingMode: FX_DURATION.INSTANT_PERMANENT }),
	);
	assert.equal(h.run("Cure:Feeblemind", a), FX_RESULT.NOT_APPLIED);
	assert.equal(a.BaseStats[IE.IE_STATE_ID] & IE.STATE_FEEBLE, 0);
	assert.deepEqual(
		liveOps(a.fxqueue),
		[],
		"the source effect is tombstoned, so INT reverts on refresh",
	);
});

test("State:Panic is a base bit only when permanent, and re-arms the flee each round", () => {
	const fled = [];
	const h = harness({ panicFlee: (_owner, target) => fled.push(target.Ticks) });
	const lasting = actor();
	lasting.Ticks = 7; // not a round boundary, so only FirstApply flees
	assert.equal(
		h.run("State:Panic", lasting, { FirstApply: 1, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
		FX_RESULT.PERMANENT,
	);
	// INSTANT_PERMANENT writes the *base* bit, so it survives the next stat refresh
	assert.ok(lasting.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC);
	assert.deepEqual(fled, [7]);
	// a re-processed effect off a round boundary does not queue another flight
	h.run("State:Panic", lasting, { FirstApply: 0, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	assert.deepEqual(fled, [7]);
	// ... but the round boundary (Ticks % round_size == 0) does
	lasting.Ticks = 90;
	h.run("State:Panic", lasting, { FirstApply: 0, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	assert.deepEqual(fled, [7, 90]);

	// a timed panic only sets the modified bit: it expires with the effect
	const timed = actor();
	timed.Ticks = 91;
	h.run("State:Panic", timed, { FirstApply: 0, TimingMode: FX_DURATION.INSTANT_LIMITED });
	assert.ok(timed.stateGet(IE.STATE_PANIC));
	assert.equal(timed.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC, 0);
	assert.deepEqual(fled, [7, 90], "no flight queued off the round boundary");
});

test("match_ids: value 0 matches anything, and each table reads one stat", () => {
	const target = {
		getStat: (stat) =>
			({
				[IE.IE_FACTION]: 11,
				[IE.IE_TEAM]: 12,
				[IE.IE_EA]: IE.EA_ENEMY,
				[IE.IE_GENERAL]: 13,
				[IE.IE_RACE]: 14,
				[IE.IE_CLASS]: 15,
				[IE.IE_SPECIFIC]: 16,
				[IE.IE_SEX]: 17,
				[IE.IE_ALIGNMENT]: 0x12,
			})[stat] ?? 0,
		getActiveClass: () => 15,
		getClassMask: () => 0b1010,
	};
	// value 0 is "no restriction" for every table, including an unknown one
	for (let table = 0; table <= 9; table++) assert.equal(matchIds(target, table, 0), true);
	for (const [table, value] of [
		[0, 11],
		[1, 12],
		[3, 13],
		[4, 14],
		[5, 15],
		[6, 16],
		[7, 17],
	]) {
		assert.equal(matchIds(target, table, value), true, `table ${table} matches`);
		assert.equal(matchIds(target, table, value + 1), false, `table ${table} rejects a neighbour`);
	}
	// 8 is the two alignment nibbles: both non-zero bands must match
	assert.equal(matchIds(target, 8, 0x02), true);
	assert.equal(matchIds(target, 8, 0x10), true);
	assert.equal(matchIds(target, 8, 0x12), true, "both bands at once");
	assert.equal(matchIds(target, 8, 0x13), false, "one wrong nibble is enough to reject");
	assert.equal(matchIds(target, 8, 0x22), false);
	// 9 is a mask intersection, not equality
	assert.equal(matchIds(target, 9, 0b0010), true);
	assert.equal(matchIds(target, 9, 0b0100), false);
});
