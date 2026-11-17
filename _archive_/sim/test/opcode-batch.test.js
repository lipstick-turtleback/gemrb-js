// Opcode batch A (gap review P1): op 1 AttacksPerRoundModifier, op 17
// CurrentHPModifier (instant heal/harm), op 193 InvisibleDetection — the
// handlers that make haste items, cure potions/spells and true-seeing gear
// actually do something through the shared effect queue.
// FXOpcodes.cpp:1039 (01), :1609 (11), :5718 (c1).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applyEquipEffects,
	DAMAGE_TYPE,
	damageActor,
	FX_DURATION,
	isInvisibleTo,
	refreshActorEffects,
	STAT,
	STATE,
	StatTable,
} from "@grb/sim";

const TPS = 15;
const game = () => ({ gameTime: 0, time: { ticksPerSec: TPS } });

const eq = (o) => ({
	opcode: 0,
	target: 1,
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED,
	resistance: 1,
	duration: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	resource: "",
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	isSaveForHalfDamage: 0,
	...o,
});

const makeActor = ({ hp = 10, hpMax = 10 } = {}) => {
	const a = { hp, hpMax };
	a.stats = new StatTable();
	a.stats.setBase(STAT.APR, 2); // doubled APR 2 = 1 swing/round
	return a;
};

test("op 1 APR modifier folds into the doubled encoding and raises swings", () => {
	const a = makeActor();
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 1, parameter1: 1 })],
		resref: "ITEM",
		slot: 0,
		game: game(),
	});
	refreshActorEffects(a, game());
	// +1 APR → doubled +2 → base 2 + 2 = 4 (2 swings/round)
	assert.equal(a.stats.getStat(STAT.APR), 4);
});

test("op 17 CurrentHPModifier heals additively and clamps to max", () => {
	const a = makeActor({ hp: 3, hpMax: 10 });
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 17, parameter1: 5, timingMode: FX_DURATION.INSTANT_PERMANENT })],
		resref: "POTN",
		slot: 0,
		game: game(),
	});
	assert.equal(a.hp, 8);
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 17, parameter1: 50, timingMode: FX_DURATION.INSTANT_PERMANENT })],
		resref: "POTN",
		slot: 0,
		game: game(),
	});
	assert.equal(a.hp, 10, "heal clamps to max");
});

test("op 17 percent heals relative to max HP; harm lowers HP", () => {
	const a = makeActor({ hp: 2, hpMax: 20 });
	applyEquipEffects({
		owner: a,
		effects: [
			eq({ opcode: 17, parameter1: 50, parameter2: 2, timingMode: FX_DURATION.INSTANT_PERMANENT }),
		],
		resref: "SPL",
		slot: 0,
		game: game(),
	});
	assert.equal(a.hp, 10, "50% of max 20");
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 17, parameter1: -4, timingMode: FX_DURATION.INSTANT_PERMANENT })],
		resref: "SPL",
		slot: 0,
		game: game(),
	});
	assert.equal(a.hp, 6, "harm subtracts");
});

test("op 50/51 global RGB emit a screen-color seam (brief flash / darken tint)", () => {
	const seen = [];
	const world = { onScreenColor: (c) => seen.push(c) };
	const a = makeActor();
	applyEquipEffects({
		owner: a,
		effects: [
			eq({
				opcode: 50,
				parameter1: 0xff0000,
				parameter2: 0x10 << 16,
				timingMode: FX_DURATION.INSTANT_PERMANENT,
			}),
		],
		resref: "SPL",
		slot: 0,
		game: { ...game(), ...world },
	});
	applyEquipEffects({
		owner: a,
		effects: [
			eq({
				opcode: 51,
				parameter1: 0x000000,
				parameter2: 0xff,
				timingMode: FX_DURATION.INSTANT_PERMANENT,
			}),
		],
		resref: "SPL",
		slot: 0,
		game: { ...game(), ...world },
	});
	assert.equal(seen.length, 2);
	assert.equal(seen[0].mode, "add");
	assert.equal(seen[1].mode, "tint");
});

test("op 193 InvisibleDetection sets see-invisible so invisibility is pierced", () => {
	const a = makeActor();
	assert.equal(a.stats.getStat(STAT.SEEINVISIBLE), 0);
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 193, parameter2: 1 })],
		resref: "ITEM",
		slot: 0,
		game: game(),
	});
	refreshActorEffects(a, game());
	assert.equal(a.stats.getStat(STAT.SEEINVISIBLE), 1);
});

test("op 218 stoneskin absorbs physical hits but not magic", () => {
	const a = makeActor({ hp: 10, hpMax: 10 });
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 218, parameter1: 2, timingMode: FX_DURATION.INSTANT_PERMANENT })],
		resref: "SPL",
		slot: 0,
		game: game(),
	});
	refreshActorEffects(a, game());
	assert.equal(a.stats.getStat(STAT.STONESKINS), 2);
	const dealt = damageActor(a, 5, DAMAGE_TYPE.PIERCING, null, 0, game());
	assert.equal(dealt, 0, "physical hit absorbed");
	assert.equal(a.hp, 10);
	assert.equal(a.stats.getStat(STAT.STONESKINS), 1);
	damageActor(a, 5, DAMAGE_TYPE.MAGIC, null, 0, game());
	assert.equal(a.hp, 5, "magic bypasses stoneskin");
});

test("op 119 mirror image pops an image instead of the body (rng != 1)", () => {
	const a = makeActor({ hp: 10, hpMax: 10 });
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 119, parameter1: 3, timingMode: FX_DURATION.INSTANT_PERMANENT })],
		resref: "SPL",
		slot: 0,
		game: game(),
	});
	refreshActorEffects(a, game());
	assert.equal(a.stats.getStat(STAT.MIRRORIMAGES), 3);
	const g = { ...game(), rng: () => 0.99 }; // roll = 4 != 1 → image absorbs
	const dealt = damageActor(a, 5, DAMAGE_TYPE.CRUSHING, null, 0, g);
	assert.equal(dealt, 0, "image absorbs the hit");
	assert.equal(a.hp, 10);
	assert.equal(a.stats.getStat(STAT.MIRRORIMAGES), 2);
});

test("op 20 invisibility hides from observers; op 193 sees through; op 47 cures", () => {
	const a = makeActor();
	const watcher = makeActor();
	const seer = makeActor();
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 20, parameter2: 0 })],
		resref: "SPL",
		slot: 0,
		game: game(),
	});
	applyEquipEffects({
		owner: seer,
		effects: [eq({ opcode: 193, parameter2: 1 })],
		resref: "ITEM",
		slot: 0,
		game: game(),
	});
	refreshActorEffects(a, game());
	refreshActorEffects(seer, game());
	assert.equal(isInvisibleTo(a, watcher), true, "invisible to a normal observer");
	assert.equal(isInvisibleTo(a, seer), false, "see-invisible pierces");
	applyEquipEffects({
		owner: a,
		effects: [eq({ opcode: 47, timingMode: FX_DURATION.INSTANT_PERMANENT })],
		resref: "SPL",
		slot: 0,
		game: game(),
	});
	refreshActorEffects(a, game());
	assert.equal(isInvisibleTo(a, watcher), false, "cure invisibility reveals");
});

test("condition cures clear their state bit (stun/sleep/hold/panic)", () => {
	const a = makeActor();
	a.stats.stateSet(STATE.STUNNED | STATE.SLEEP | STATE.HELPLESS | STATE.PANIC);
	const cure = (opcode) =>
		applyEquipEffects({
			owner: a,
			effects: [eq({ opcode, timingMode: FX_DURATION.INSTANT_PERMANENT })],
			resref: "SPL",
			slot: 0,
			game: game(),
		});
	cure(46); // Cure:Stun
	assert.equal(a.stats.stateGet(STATE.STUNNED), 0, "stun cured");
	assert.ok(a.stats.stateGet(STATE.SLEEP), "sleep untouched");
	cure(2); // Cure:Sleep
	cure(162); // Cure:Hold
	cure(161); // Cure:Panic
	refreshActorEffects(a, game());
	assert.equal(a.stats.stateGet(STATE.SLEEP | STATE.HELPLESS | STATE.PANIC), 0, "all cured");
});
