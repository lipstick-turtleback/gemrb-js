// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/conditions.md, the Op 5 charm limb. Driven through the
// real FXOpcodes registry (`State:Charmed` = op 5) against real Actors, so every
// assertion is a state bit, a stat or a return code the port must produce.
// Oracle: FXOpcodes.cpp:1145–1259 (`fx_set_charmed_state`): the blood-rage and
// protection-from-evil refusals (:1149–1159), the `Parameter1` general filter
// (:1161), Eye of the Mind (:1164), the newest-charm suppression (:1172–1175),
// `ClearActions` on FirstApply only (:1181), the caster-enemy cutoff
// `IE_EA > EA_GOODCUTOFF` (:1186), the Parameter2 switch (:1197–1252) and the
// final STATE_CHARMED + EA matrix (:1253–1258).
import assert from "node:assert/strict";
import test from "node:test";
import { Effect } from "../../../packages/engine/src/core/Effect.js";
import { EffectQueue, FX_RESULT } from "../../../packages/engine/src/core/EffectQueue.js";
import { OpcodeRegistry } from "../../../packages/engine/src/core/OpcodeRegistry.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IF } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { OpcodeParams } from "../../../packages/engine/src/includes/opcode_params.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

const CHARM = 5; // effects.ids: State:Charmed / ControlCreature

function actor(fields = {}) {
	const a = new Actor({ rand: () => 1, hasFeedback: () => false, ...fields });
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED; // SetStat runs the PCFs
	a.fxqueue = new EffectQueue({ resolveEffect: (ref) => reg.resolveEffect(ref) });
	a.fxqueue.setOwner(a);
	return a;
}

const ctx = {
	hasFeature: () => false,
	inCutSceneMode: () => false,
	roll: (dice) => dice,
	time: { round_size: 90 },
	resolveEffect: (ref) => reg.resolveEffect(ref),
	getCasterObject: () => state.caster,
	displayConstantStringName: (...args) => state.shown.push(args),
};
const reg = new OpcodeRegistry();
const state = { caster: null, shown: [] };
reg.registerOpcodes(buildFxOpcodes(ctx));
reg.init(new Map([[CHARM, "State:Charmed"]]));

/** Dispatch op 5 exactly as EffectQueue does: desc.fn(owner, target, fx). */
function charm(target, fields = {}) {
	reg.getOpcodeDesc(CHARM).init?.(ctx);
	const fx = Object.assign(new Effect(), {
		Opcode: CHARM,
		Parameter1: 0,
		Parameter2: 0,
		FirstApply: true,
	});
	Object.assign(fx, fields);
	return reg.getOpcodeDesc(CHARM).fn(null, target, fx);
}

/** A target with the spied seams; `cleared` counts ClearActions. */
function victim({ inParty = 0, general = IE.GEN_HUMANOID } = {}) {
	const t = actor();
	t.InParty = inParty;
	t.BaseStats[IE.IE_GENERAL] = general;
	t.Modified[IE.IE_GENERAL] = general;
	t.cleared = 0;
	t.clearActions = () => t.cleared++;
	return t;
}

function caster(ea) {
	const c = actor();
	c.BaseStats[IE.IE_EA] = ea;
	c.Modified[IE.IE_EA] = ea;
	return c;
}

test("blood rage and protection from evil refuse the charm before any other gate (FXOpcodes.cpp:1149–1159)", () => {
	for (const ss of [OpcodeParams.SS_BLOODRAGE, OpcodeParams.SS_PROTFROMEVIL]) {
		const t = victim();
		t.setSpellState(ss);
		state.caster = caster(IE.EA_ENEMY);
		assert.equal(charm(t), FX_RESULT.NOT_APPLIED);
		assert.equal(t.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED, 0);
		assert.equal(t.cleared, 0, "a refused charm must not clear the target's actions");
	}
});

test("Parameter1 filters on IE_GENERAL and a mismatch is NOT_APPLIED (:1161)", () => {
	const t = victim({ general: IE.GEN_HUMANOID });
	state.caster = caster(IE.EA_ENEMY);
	assert.equal(charm(t, { Parameter1: IE.GEN_UNDEAD }), FX_RESULT.NOT_APPLIED);
	assert.equal(t.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED, 0);
	assert.equal(charm(t, { Parameter1: IE.GEN_HUMANOID }), FX_RESULT.PERMANENT);
	assert.ok(t.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED);
	// Parameter1 0 means "any"
	const any = victim({ general: IE.GEN_UNDEAD });
	assert.equal(charm(any, { Parameter1: 0 }), FX_RESULT.PERMANENT);
});

test("the EA matrix follows the caster's side and the target's party bit (:1253–1258)", () => {
	const enemy = caster(IE.EA_ENEMY); // EA 255 > EA_GOODCUTOFF
	const ally = caster(IE.EA_GOODCUTOFF); // 30 is not > 30
	for (const [who, inParty, expected] of [
		["enemy casts on a party member", 1, IE.EA_CHARMEDPC],
		["ally casts on a party member", 1, IE.EA_CHARMED],
		["enemy casts on a monster", 0, IE.EA_ENEMY],
		["ally casts on a monster", 0, IE.EA_CHARMED],
	]) {
		state.caster = who.startsWith("enemy") ? enemy : ally;
		const t = victim({ inParty });
		assert.equal(charm(t), FX_RESULT.PERMANENT, who);
		assert.equal(t.getStat(IE.IE_EA), expected, who);
		assert.ok(t.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED, who);
		assert.equal(t.cleared, 1, `${who}: FirstApply clears the action list`);
	}
});

test("Parameter2 1 and 3 pin the hostile EA on the base stats but never on a party member (:1204–1230)", () => {
	for (const mode of [1, 3, 1001, 1003]) {
		state.caster = caster(IE.EA_GOODCUTOFF); // ally -> EA_CHARMED otherwise
		const monster = victim();
		assert.equal(charm(monster, { Parameter2: mode }), FX_RESULT.PERMANENT);
		assert.equal(monster.getBase(IE.IE_EA), IE.EA_ENEMY, `mode ${mode} writes the base EA`);
		const member = victim({ inParty: 1 });
		assert.equal(charm(member, { Parameter2: mode }), FX_RESULT.PERMANENT);
		assert.equal(member.getBase(IE.IE_EA), 0, `mode ${mode} spares a party member`);
		assert.equal(member.getStat(IE.IE_EA), IE.EA_CHARMED);
	}
});

test("domination (4/1004) is SS_DOMINATION, thrall (5/1005) is THRULLCHARM without STATE_CHARMED (:1236–1252)", () => {
	state.caster = caster(IE.EA_GOODCUTOFF);
	for (const mode of [4, 1004]) {
		const t = victim();
		assert.equal(charm(t, { Parameter2: mode }), FX_RESULT.PERMANENT);
		assert.ok(t.hasSpellState(OpcodeParams.SS_DOMINATION), `mode ${mode}`);
		assert.ok(t.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED);
	}
	for (const mode of [5, 1005]) {
		const t = victim();
		assert.equal(charm(t, { Parameter2: mode }), FX_RESULT.PERMANENT, `mode ${mode}`);
		// STAT_SET is SetStat(..., 0) (EffectQueue.h:91), so thrall writes Modified and
		// leaves Base alone — unlike modes 1/3's SetBaseNoPCF above.
		assert.equal(t.getStat(IE.IE_EA), IE.EA_ENEMY, "thrall writes EA_ENEMY without a party check");
		assert.equal(t.getBase(IE.IE_EA), 0, "and not the base stat");
		assert.equal(t.Modified[IE.IE_THRULLCHARM], 1);
		assert.equal(
			t.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED,
			0,
			"the case returns before STATE_SET",
		);
		assert.equal(t.hasSpellState(OpcodeParams.SS_DOMINATION), false);
	}
});

test("only the newest charm applies; an older one returns PERMANENT untouched (:1172–1175)", () => {
	const t = victim();
	t.fxqueue.countEffects = () => 2;
	t.fxqueue.getEffectOrder = () => 1; // an older charm than the newest
	state.caster = caster(IE.EA_ENEMY);
	assert.equal(charm(t), FX_RESULT.PERMANENT);
	assert.equal(t.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED, 0, "suppressed: no state write");
	assert.equal(t.getStat(IE.IE_EA), 0, "suppressed: no EA write");
	assert.equal(t.cleared, 0);
	t.fxqueue.getEffectOrder = () => 2; // the newest
	assert.equal(charm(t), FX_RESULT.PERMANENT);
	assert.ok(t.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED, "the newest charm applies");
});

test("a re-apply without FirstApply keeps the cached side bits and does not clear actions (:1181, :1196)", () => {
	const t = victim({ inParty: 1 });
	state.caster = caster(IE.EA_ENEMY);
	// The side bits live on the effect (`fx->DiceThrown`/`DiceSides`, :1189–1196), so a
	// re-apply reuses the same fx with FirstApply cleared — and a *different* caster.
	const fx = Object.assign(new Effect(), {
		Opcode: CHARM,
		Parameter1: 0,
		Parameter2: 0,
		FirstApply: true,
	});
	assert.equal(reg.getOpcodeDesc(CHARM).fn(null, t, fx), FX_RESULT.PERMANENT);
	assert.equal(t.cleared, 1, "FirstApply clears the action list");
	assert.equal(t.getStat(IE.IE_EA), IE.EA_CHARMEDPC);
	assert.equal(fx.DiceThrown, 1, "casterenemy cached on the effect");
	assert.equal(fx.DiceSides, 1, "playercharmed cached on the effect");
	state.caster = caster(IE.EA_GOODCUTOFF); // would give EA_CHARMED on a fresh FirstApply
	fx.FirstApply = false;
	assert.equal(reg.getOpcodeDesc(CHARM).fn(null, t, fx), FX_RESULT.PERMANENT);
	assert.equal(t.cleared, 1, "a re-apply does not clear the action list again");
	assert.equal(
		t.getStat(IE.IE_EA),
		IE.EA_CHARMEDPC,
		"the cached casterenemy/playercharmed reproduce",
	);
});

test("a caster that is not an actor counts as an enemy (:1186–1189)", () => {
	state.caster = { Type: "trigger" }; // not ST_ACTOR
	const t = victim();
	assert.equal(charm(t), FX_RESULT.PERMANENT);
	assert.equal(t.getStat(IE.IE_EA), IE.EA_ENEMY, "non-actor caster -> casterenemy true");
});
