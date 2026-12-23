// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	Effect,
	EffectQueue,
	FX_RESULT,
	GFFlags,
	IE,
	IF,
} from "../../../packages/engine/src/index.js";

const drop = FX_RESULT.NOT_APPLIED;
const effect = (fields) =>
	Object.assign(new Effect(), { Opcode: 12, SavingThrowType: 1, ProbabilityRangeMax: 99 }, fields);
const queue = (services = {}) =>
	new EffectQueue({ resolveEffect: ({ name }) => (name === "Damage" ? 12 : -1), ...services });
function scene(dice) {
	const shown = [],
		draws = [];
	const actor = new Actor({
		rand: (lo, hi) => {
			draws.push([lo, hi]);
			return dice[draws.length - 1] ?? 1;
		},
		hasFeedback: () => true,
		getHCString: () => "Save",
		displaymsg: { displayStringName: (msg) => shown.push(msg) },
	});
	actor.fxqueue = queue();
	return { actor, draws, shown };
}

test("all low masks and outcome combinations stop at the first successful category", () => {
	const q = queue();
	for (let mask = 0; mask < 32; mask++)
		for (let wins = 0; wins < 32; wins++) {
			const visited = [];
			const target = {
				getSavingThrow(i) {
					visited.push(i);
					return Boolean(wins & (1 << i));
				},
			};
			const matched = mask & wins;
			const last = matched ? Math.log2(matched & -matched) : 4;
			const result = q.checkSaves(target, effect({ SavingThrowType: mask | 0x10003e0 }));
			assert.deepEqual(
				visited,
				[0, 1, 2, 3, 4].filter((i) => i <= last && mask & (1 << i)),
			);
			assert.equal(result, matched ? drop : -1);
		}
});

test("a harder second save can rescue a failed easier one, with no mid-block reroll", () => {
	const { actor: a, draws, shown } = scene([3, 18, 5, 6, 7, 10, 11, 12, 13, 14]);
	a.Modified[IE.IE_SAVEVSSPELL] = 5;
	a.Modified[IE.IE_SAVEVSBREATH] = 18;
	const q = queue();
	a.rollSaves();
	assert.deepEqual(draws, Array(5).fill([1, 20]));
	assert.equal(q.checkSaves(a, effect({ SavingThrowType: 3 })), drop);
	assert.equal(a.lastSave.prevType, 1);
	assert.equal(q.checkSaves(a, effect({ SavingThrowType: 2 })), drop);
	assert.deepEqual(shown, ["Save 18"]);
	assert.equal(draws.length, 5);
	a.rollSaves();
	assert.equal(draws.length, 10);
	assert.deepEqual([...a.lastSave.savingThrow], [10, 11, 12, 13, 14]);
	a.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(a.getSavingThrow(0, 100), false);
	assert.ok(a.InternalFlags & IF.USEDSAVE);
	assert.equal(a.lastSave.prevType, 1);
});

test("raw 1 and 20 have no automatic outcome and a failed total can suppress later feedback", () => {
	const { actor: a, shown } = scene([1, 20, 1, 1, 1]);
	a.Modified[IE.IE_SAVEVSSPELL] = 2;
	a.Modified[IE.IE_SAVEVSBREATH] = 21;
	assert.equal(a.getSavingThrow(1, 0), false);
	assert.equal(a.getSavingThrow(0, 0), false);
	a.Modified[IE.IE_SAVEVSSPELL] = 1;
	assert.equal(a.getSavingThrow(0, 0), true);
	assert.deepEqual(shown, []);
	a.Modified[IE.IE_LUCK] = 3;
	assert.equal(queue().checkSaves(a, effect({ SavingThrowBonus: 0xfffffffe })), drop);
	assert.deepEqual(shown, ["Save 2"]);
});

test("probability and resistance use one shared percentile with different equality rules", () => {
	const { actor: a } = scene([1, 1, 1, 1, 1]);
	a.Modified[IE.IE_RESISTMAGIC] = 40;
	let attempted = 0;
	const q = queue({
		opcodeFlags: () => 0,
		checkSaves: () => {
			attempted++;
			return -1;
		},
	});
	for (const resistance of [0, 1, 2, 3]) {
		const passed = [];
		for (let roll = 0; roll < 100; roll++) {
			const fx = effect({
				RandomValue: roll,
				ProbabilityRangeMin: 20,
				ProbabilityRangeMax: 49,
				Resistance: resistance,
				Target: 1,
			});
			if (q.checkResistances(fx, a) === -1) passed.push(roll);
		}
		const first = resistance === 1 ? 40 : 20;
		assert.deepEqual(
			passed,
			Array.from({ length: 50 - first }, (_, i) => first + i),
		);
	}
	assert.equal(attempted, 100);
});

test("an antimagic spell state exits resistance checks with the continue sentinel", () => {
	const q = queue({ opcodeFlags: () => 0, checkSaves: () => assert.fail("unexpected save") });
	assert.equal(q.checkResistances(effect({ Target: 1 }), { hasSpellState: () => true }), -1);
});

test("school bonuses, caster terms and the IWD druid gate combine before the category loop", () => {
	const caster = { fxqueue: { bonusForParam2: () => 4 }, getSpecialistSaveBonus: () => 2 };
	const target = {
		fxqueue: { bonusForParam2: () => 3, bonusAgainstCreature: () => 2 },
		getDruidLevel: () => 1,
		getSpecialistSaveBonus: () => 0,
	};
	for (const enabled of [false, true]) {
		const q = queue({
			hasFeature: (f) => enabled && f === GFFlags.IWD_REST_SPAWNS,
			getCasterObject: () => caster,
		});
		const seen = [];
		target.getSavingThrow = (i, m) => {
			seen.push([i, m]);
			return false;
		};
		q.checkSaves(
			target,
			effect({
				SavingThrowType: 5,
				PrimaryType: 3,
				SavingThrowBonus: 0xfffffffe,
				Parameter2: 0x80000,
			}),
		);
		const modifier = enabled ? -1 : -3;
		assert.deepEqual(seen, [
			[0, modifier],
			[2, modifier],
		]);
	}
});

test("half damage takes the unsigned floor, including failure without a selected save", () => {
	const q = queue();
	for (const [mask, flags, marker, win, expected] of [
		[1, 0x100, 0, true, 0x7fffffff],
		[1, 0x200, 0, false, 0x7fffffff],
		[0, 0x200, 0, false, 0x7fffffff],
		[1, 0, 1, true, 0x7fffffff],
		[1, 0x100, 0, false, 0xffffffff],
	]) {
		const fx = effect({
			Parameter1: 0xffffffff,
			IsVariable: flags,
			IsSaveForHalfDamage: marker,
			SavingThrowType: mask,
		});
		assert.equal(q.checkSaves({ getSavingThrow: () => win }, fx), -1);
		assert.equal(fx.Parameter1, expected);
	}
});
