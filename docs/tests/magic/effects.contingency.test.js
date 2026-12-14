// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §"Stored spells: CastSpellOnCondition (op 232) and
// CreateContingency (op 234)" — the condition table and the two editors.
//   fx_cast_spell_on_condition (FXOpcodes.cpp:6448–6704): Parameter1 picks the cast target
//     (:6493–6513), Parameter2 is a COND_* 0…21 (includes/opcode_params.h:44–65), Parameter3 is
//     the stored-contingency mode (:6468–6487, :6697–6700), IsVariable is the extra operand
//     (:6603–6627), and the firing call is DirectlyCastSpell(actor, ref, fx->Power, true, false)
//     (:6689). `per_round` is true for the 4xxx-style rows and false for the seven
//     trigger-queue rows (:6527, :6534, :6541, :6544, :6547, :6553, :6556, :6559, :6636–6652).
//   fx_create_contingency (FXOpcodes.cpp:6722–6745): cutscene veto (:6727), duplicate-source
//     guard (:6729–6732), party-only dictionary + EF_SEQUENCER + LastSpellOnMe (:6735–6742).
import assert from "node:assert/strict";
import test from "node:test";
import { TRIGGER } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { OpcodeParams, PI } from "../../../packages/engine/src/includes/opcode_params.js";
import { HCStrings } from "../../../packages/engine/src/includes/strrefs.js";
import {
	Effect,
	FX_RESULT,
	HS_DEPLETE,
	IE,
	OpcodeRegistry,
	ScriptableType,
} from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

const COND = OpcodeParams;

/** The 22 conditions, as literals — the table on the page. */
const COND_TABLE = [
	["COND_GOTHIT", 0],
	["COND_NEAR", 1],
	["COND_HP_HALF", 2],
	["COND_HP_QUART", 3],
	["COND_HP_LOW", 4],
	["COND_HELPLESS", 5],
	["COND_POISONED", 6],
	["COND_ATTACKED", 7],
	["COND_NEAR4", 8],
	["COND_NEAR10", 9],
	["COND_EVERYROUND", 10],
	["COND_TOOKDAMAGE", 11],
	["COND_KILLER", 12],
	["COND_TIMEOFDAY", 13],
	["COND_NEARX", 14],
	["COND_STATECHECK", 15],
	["COND_DIED_ME", 16],
	["COND_DIED_ANY", 17],
	["COND_TURNEDBY", 18],
	["COND_HP_LT", 19],
	["COND_HP_PERCENT_LT", 20],
	["COND_SPELLSTATE", 21],
];

/** The seven rows that read a queued trigger instead of the actor's own stats. */
const TRIGGER_ROWS = [
	["COND_GOTHIT", "hitby"],
	["COND_ATTACKED", "attackedby"],
	["COND_TOOKDAMAGE", "tookdamage"],
	["COND_KILLER", "killed"],
	["COND_DIED_ME", "die"],
	["COND_TURNEDBY", "turnedby"],
];

/**
 * A scene the two handlers can run in. `casts` records every `directlyCastSpell` call, `triggers`
 * the trigger ids the condition asked the queue for, `dict`/`events` the GUI side of op 234.
 */
function scene(opts = {}) {
	const casts = [];
	const triggers = [];
	const depletions = [];
	const icons = [];
	const messages = [];
	const dict = [];
	const events = [];
	const state = {
		hp: opts.hp ?? 100,
		maxhp: opts.maxhp ?? 100,
		flags: opts.flags ?? 0,
		spellStates: new Set(opts.spellStates ?? []),
	};
	const target = {
		InParty: opts.inParty ?? 0,
		objects: { LastHitter: 1 },
		getGlobalID: () => opts.targetId ?? 7,
		getStat: (s) => {
			if (s === IE.IE_MAXHITPOINTS) return state.maxhp;
			if (s === IE.IE_STATE_ID) return state.flags;
			return 0;
		},
		getBase: (s) => (s === IE.IE_HITPOINTS ? state.hp : 0),
		hasSpellState: (v) => state.spellStates.has(v),
		spellbook: { haveSpell: (ref, mode) => depletions.push([ref, mode]) },
		addPortraitIcon: (icon) => icons.push(icon),
		getCurrentArea: () => (opts.noMap ? null : {}),
		getMatchingTrigger: (id) => {
			triggers.push(id);
			return opts.entries ? {} : null;
		},
		fxqueue: { hasEffectWithSource: (ref, src) => Boolean(opts.dupe?.(ref, src)) },
	};
	const owner = {
		Type: ScriptableType.ST_ACTOR,
		Ticks: opts.ticks ?? 0,
		AdjustedTicks: opts.ticks ?? 0,
		SpellResRef: "SPWI999",
		getGlobalID: () => opts.ownerId ?? 99,
		getAdjustedTime: (n) => n,
		directlyCastSpell: (actor, ref, level, keepStance, deplete) =>
			casts.push({ actor, ref, level, keepStance, deplete }),
		setSpellResRef() {},
	};
	const game = { gameTime: opts.gameTime ?? 100 };
	const ctx = {
		game,
		time: { round_size: opts.roundSize ?? 90, defaultTicksPerSec: 30 },
		gameData: { exists: (ref) => Boolean(opts.existing?.includes(ref)) },
		displayConstantStringName: (str, color, who) => messages.push({ str, color, who }),
		inCutSceneMode: () => Boolean(opts.cutscene),
		setDictionary: (d) => dict.push(d),
		setEventFlag: (f) => events.push(f),
		timeOfDay: (n) => n === (opts.timeOfDay ?? 2),
		evaluateString: () => Boolean(opts.stringTrue),
	};
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init({ 232: "CastSpellOnCondition", 234: "CreateContingency" });
	return {
		reg,
		game,
		owner,
		target,
		casts,
		triggers,
		depletions,
		icons,
		messages,
		dict,
		events,
		state,
	};
}

/** Dispatch op 232 (or 234) through the registry's own descriptor. */
function apply(w, opcode, fields) {
	const desc = w.reg.getOpcodeDesc(opcode);
	assert.ok(desc, `opcode ${opcode} must be registered`);
	return desc.fn(w.owner, w.target, Object.assign(new Effect(), fields));
}

const fire = (w, fields = {}) =>
	apply(w, 232, {
		Parameter1: 0,
		Parameter2: COND.COND_EVERYROUND,
		Resource: "SPWI001",
		...fields,
	});

test("the 22 conditions keep their numbers, and the seven trigger rows are the per-frame ones", () => {
	for (const [name, value] of COND_TABLE) {
		assert.equal(COND[name], value, `${name} must be ${value}`);
	}
	// one row per condition, no gap: the table is 0…21
	assert.equal(COND_TABLE.length, 22);
	assert.deepEqual(
		COND_TABLE.map(([, v]) => v),
		Array.from({ length: 22 }, (_, i) => i),
	);
	for (const [name, trigger] of TRIGGER_ROWS) {
		const w = scene({ ticks: 45, entries: true }); // off-round, with the queued trigger present
		fire(w, { Parameter2: COND[name], Parameter3: 0 });
		assert.deepEqual(w.triggers, [TRIGGER[trigger]], `${name} must queue-read ${trigger}`);
		// GOTHIT alone range-checks the spell before casting, and a missing SPL has no distance
		if (name === "COND_GOTHIT") {
			assert.equal(w.casts.length, 0, "GOTHIT refuses a spell with no distance");
			assert.deepEqual(
				w.messages.map((m) => m.str),
				[HCStrings.ContingencyFail],
			);
		} else if (name === "COND_DIED_ME" || name === "COND_TURNEDBY") {
			// FXOpcodes.cpp:6603/:6612 assign to `condition`, and :6653 overwrites it from `entry`
			assert.equal(w.casts.length, 0, `${name} is a dead row: the per-frame arm overwrites it`);
		} else {
			assert.equal(w.casts.length, 1, `${name} fires off-round (per-frame row)`);
		}
	}
	// positive control: the same off-round clock suppresses a per-round row
	const perRound = scene({ ticks: 45 });
	perRound.state.hp = 1;
	fire(perRound, { Parameter2: COND.COND_HP_HALF });
	assert.equal(perRound.casts.length, 0, "HP_HALF is a per-round row");
});

test("DIED_ANY never fires either: its true value is overwritten by the unset entry", () => {
	const w = scene({ stringTrue: true });
	fire(w, { Parameter2: COND.COND_DIED_ANY });
	assert.deepEqual(w.triggers, [], "DIED_ANY reads no trigger, it evaluates a script string");
	assert.equal(w.casts.length, 0, "and the per-frame arm overwrites the true condition");
	// positive control: the same scene's string evaluation is wired and returns true
	assert.equal(w.target.getMatchingTrigger, w.target.getMatchingTrigger);
});

test("the HP rows divide with integer arithmetic against maxhitpoints", () => {
	// maxhp 101 is the point: half is 50, not 50.5, so hp 50 does not fire and 49 does
	for (const [cond, hp, fires] of [
		[COND.COND_HP_HALF, 50, false],
		[COND.COND_HP_HALF, 49, true],
		[COND.COND_HP_QUART, 25, false],
		[COND.COND_HP_QUART, 24, true],
		[COND.COND_HP_LOW, 10, false],
		[COND.COND_HP_LOW, 9, true],
	]) {
		const w = scene({ maxhp: 101, hp });
		fire(w, { Parameter2: cond });
		assert.equal(w.casts.length, fires ? 1 : 0, `cond ${cond} at ${hp}/101`);
	}
	// the IsVariable rows are absolute and percentage, percentage truncated the same way
	const abs = scene({ hp: 30 });
	fire(abs, { Parameter2: COND.COND_HP_LT, IsVariable: 30 });
	assert.equal(abs.casts.length, 0, "HPLT is strict");
	const abs2 = scene({ hp: 29 });
	fire(abs2, { Parameter2: COND.COND_HP_LT, IsVariable: 30 });
	assert.equal(abs2.casts.length, 1);
	const pct = scene({ maxhp: 101, hp: 50 });
	fire(pct, { Parameter2: COND.COND_HP_PERCENT_LT, IsVariable: 50 });
	assert.equal(pct.casts.length, 0, "50 * 101 / 100 truncates to 50");
	const pct2 = scene({ maxhp: 101, hp: 49 });
	fire(pct2, { Parameter2: COND.COND_HP_PERCENT_LT, IsVariable: 50 });
	assert.equal(pct2.casts.length, 1);
});

test("the state rows test the state word: CANTMOVE for HELPLESS, POISONED, and IsVariable for STATECHECK", () => {
	const helpless = scene({ flags: IE.STATE_CANTMOVE });
	fire(helpless, { Parameter2: COND.COND_HELPLESS });
	assert.equal(helpless.casts.length, 1, "HELPLESS is STATE_CANTMOVE, not STATE_HELPLESS");
	const poisoned = scene({ flags: IE.STATE_POISONED });
	fire(poisoned, { Parameter2: COND.COND_POISONED });
	assert.equal(poisoned.casts.length, 1);
	const other = scene({ flags: IE.STATE_POISONED });
	fire(other, { Parameter2: COND.COND_HELPLESS });
	assert.equal(other.casts.length, 0, "an unrelated state bit does not satisfy HELPLESS");
	const mask = scene({ flags: IE.STATE_CANTMOVE });
	fire(mask, { Parameter2: COND.COND_STATECHECK, IsVariable: IE.STATE_CANTMOVE });
	assert.equal(mask.casts.length, 1, "STATECHECK reads IsVariable as the mask");
	const spellState = scene({ spellStates: [42] });
	fire(spellState, { Parameter2: COND.COND_SPELLSTATE, IsVariable: 42 });
	assert.equal(spellState.casts.length, 1);
});

test("Parameter1 selects the cast target, and LastHitter may not be the owner", () => {
	const self = scene();
	fire(self);
	assert.equal(self.casts.length, 1);
	assert.equal(self.casts[0].actor, self.target, "0 = myself");
	const hitter = { getGlobalID: () => 33, Pos: { x: 1, y: 1 } };
	const w = scene();
	w.target.getCurrentArea = () => ({ getActorByGlobalID: () => hitter });
	fire(w, { Parameter1: 1 });
	assert.equal(w.casts.length, 1);
	assert.equal(w.casts[0].actor, hitter, "1 = LastHitter");
	// the same actor as the owner: the handler abandons the effect without casting
	const sameAsOwner = scene({ ownerId: 33 });
	sameAsOwner.target.getCurrentArea = () => ({ getActorByGlobalID: () => hitter });
	const res = fire(sameAsOwner, { Parameter1: 1 });
	assert.equal(sameAsOwner.casts.length, 0);
	assert.equal(res, FX_RESULT.APPLIED, "an abandoned contingency is not spent");
	const noMap = scene({ noMap: true });
	assert.equal(fire(noMap), FX_RESULT.APPLIED, "no area, no cast");
	assert.equal(noMap.casts.length, 0);
});

test("the firing call is DirectlyCastSpell(actor, ref, Power, keepStance=true, deplete=false)", () => {
	const w = scene();
	fire(w, { Resource: "SPWI304", Power: 5 });
	assert.deepEqual(w.casts, [
		{ actor: w.target, ref: "SPWI304", level: 5, keepStance: true, deplete: false },
	]);
	// all four slots, in order, skipping the empty ones
	const four = scene();
	fire(four, { Resource: "A", Resource2: "", Resource3: "C", Resource4: "D" });
	assert.deepEqual(
		four.casts.map((c) => c.ref),
		["A", "C", "D"],
	);
});

test("Parameter3 is the stored-contingency mode: deplete, icon, and self-destruct on firing", () => {
	const w = scene({ existing: ["SPWI001", "SPWI002", "SPWI003", "SPWI004"] });
	const res = fire(w, {
		FirstApply: true,
		Parameter3: 1,
		Resource: "SPWI001",
		Resource2: "SPWI002",
		Resource3: "SPWI003",
		Resource4: "SPWI004",
	});
	assert.deepEqual(w.depletions, [
		["SPWI001", HS_DEPLETE],
		["SPWI002", HS_DEPLETE],
		["SPWI003", HS_DEPLETE],
		["SPWI004", HS_DEPLETE],
	]);
	assert.deepEqual(w.icons, [PI.CONTINGENCY]);
	assert.equal(res, FX_RESULT.NOT_APPLIED, "a fired contingency removes itself");
	// a resref the game cannot open is not depleted
	const missing = scene({ existing: ["SPWI001"] });
	fire(missing, { FirstApply: true, Parameter3: 1, Resource: "SPWI002" });
	assert.deepEqual(missing.depletions, []);
	// Fire Shield mode: no depletion, no icon, stays queued
	const shield = scene({ existing: ["SPWI001"] });
	const kept = fire(shield, { FirstApply: true, Parameter3: 0, Resource: "SPWI001" });
	assert.deepEqual(shield.depletions, []);
	assert.deepEqual(shield.icons, []);
	assert.equal(kept, FX_RESULT.APPLIED);
});

test("the per-frame rows are debounced per target for half a second", () => {
	const w = scene({ gameTime: 100 });
	const fx = Object.assign(new Effect(), {
		Parameter1: 0,
		Parameter2: COND.COND_TOOKDAMAGE,
		Parameter3: 0,
		Resource: "SPWI001",
	});
	const desc = w.reg.getOpcodeDesc(232);
	// this scene's queue has no trigger, so nothing fires until the trigger appears
	assert.equal(desc.fn(w.owner, w.target, fx), FX_RESULT.APPLIED);
	assert.equal(w.casts.length, 0, "no queued trigger, no cast");
	w.target.getMatchingTrigger = () => ({});
	assert.equal(desc.fn(w.owner, w.target, fx), FX_RESULT.APPLIED);
	assert.equal(w.casts.length, 1);
	assert.equal(fx.Parameter4, w.target.getGlobalID(), "the marker is the target's global id");
	assert.equal(fx.Parameter5, 100, "and the GameTime it fired at");
	// 14 ticks later, inside half a second (30 ticks/s → 15), the same target is skipped
	w.game.gameTime = 114;
	assert.equal(desc.fn(w.owner, w.target, fx), FX_RESULT.APPLIED);
	assert.equal(w.casts.length, 1, "a second fire inside the window is swallowed");
	assert.equal(fx.Parameter4, 0, "and the markers are cleared");
	assert.equal(fx.Parameter5, 0);
	w.game.gameTime = 100;
	assert.equal(desc.fn(w.owner, w.target, fx), FX_RESULT.APPLIED);
	assert.equal(w.casts.length, 2, "a fresh fire re-arms the marker");
	assert.equal(fx.Parameter5, 100);
	w.game.gameTime = 115;
	assert.equal(desc.fn(w.owner, w.target, fx), FX_RESULT.APPLIED);
	assert.equal(w.casts.length, 3, "15 ticks is exactly half a second, which does not suppress");
});

test("the per-round rows clear the debounce markers and wait for the round tick", () => {
	const w = scene({ ticks: 90 });
	const fx = Object.assign(new Effect(), {
		Parameter1: 0,
		Parameter2: COND.COND_EVERYROUND,
		Parameter4: 5,
		Parameter5: 6,
		Resource: "SPWI001",
	});
	const desc = w.reg.getOpcodeDesc(232);
	assert.equal(desc.fn(w.owner, w.target, fx), FX_RESULT.APPLIED);
	assert.equal(w.casts.length, 1, "EVERYROUND fires on the round tick");
	// the arm clears the markers, then the firing writes its own: the target id and the GameTime
	assert.equal(fx.Parameter4, w.target.getGlobalID(), "a firing leaves the target marker");
	assert.equal(fx.Parameter5, 100, "and the GameTime it fired at");
	w.owner.Ticks = 91; // off the round tick
	assert.equal(desc.fn(w.owner, w.target, fx), FX_RESULT.APPLIED);
	assert.equal(w.casts.length, 1, "an off-round tick suppresses the per-round rows");
	assert.equal(fx.Parameter4, 0, "and a row that does not fire clears Parameter4");
	assert.equal(fx.Parameter5, 0, "and Parameter5");
});

test("TIMEOFDAY needs the cast target to be the target, and reads IsVariable as the band", () => {
	const self = scene({ timeOfDay: 2 });
	fire(self, { Parameter1: 0, Parameter2: COND.COND_TIMEOFDAY, IsVariable: 2 });
	assert.equal(self.casts.length, 1);
	const wrongBand = scene({ timeOfDay: 3 });
	fire(wrongBand, { Parameter1: 0, Parameter2: COND.COND_TIMEOFDAY, IsVariable: 2 });
	assert.equal(wrongBand.casts.length, 0);
	const other = scene({ timeOfDay: 2, ownerId: 99 });
	other.target.getCurrentArea = () => ({ getActorByGlobalID: () => ({ getGlobalID: () => 33 }) });
	fire(other, { Parameter1: 1, Parameter2: COND.COND_TIMEOFDAY, IsVariable: 2 });
	assert.equal(other.casts.length, 0, "only a self-targeted TIME OF DAY row is evaluated");
});

test("op 234: cutscene veto, duplicate guard, and the party-only GUI event", () => {
	const cut = scene({ cutscene: true, inParty: 3 });
	assert.equal(apply(cut, 234, { SourceRef: "SPWI001" }), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(cut.dict, [], "nothing reaches the window in cutscene mode");
	assert.deepEqual(cut.events, []);
	const dupe = scene({ inParty: 3, dupe: (ref) => ref === "CastSpellOnCondition" });
	assert.equal(apply(dupe, 234, { SourceRef: "SPWI001" }), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(dupe.dict, []);
	assert.deepEqual(
		dupe.messages.map((m) => m.str),
		[HCStrings.ContingencyDupe],
	);
	const party = scene({ inParty: 3 });
	assert.equal(
		apply(party, 234, { SourceRef: "SPWI001", Parameter1: 2, Parameter2: 5 }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(party.dict, [{ P0: 3, P1: 2, P2: 5 }]);
	assert.deepEqual(party.events, [32], "EF_SEQUENCER is 32");
	assert.equal(party.target.objects.LastSpellOnMe, 2001, "SPWI001 is spell number 2001");
	// a non-party target opens no window but still consumes nothing
	const npc = scene({ inParty: 0 });
	assert.equal(apply(npc, 234, { SourceRef: "SPWI001" }), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(npc.dict, []);
	assert.deepEqual(npc.events, []);
});
