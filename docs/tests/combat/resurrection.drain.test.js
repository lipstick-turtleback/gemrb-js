// SPDX-License-Identifier: GPL-2.0-or-later
// Pins resurrection.md's missing limb: what a level drain does to the corpse
// that is later raised, and what resurrection does (and does not) write back.
// Oracle: FXOpcodes.cpp:6197–6230 (LevelDrainModifier), 6351–6361
// (Cure:LevelDrain), Actor.cpp:5455–5508 (Actor::Resurrect). Neither function
// touches XP or a class level — the drain is a stat effect, the raise is a
// hit-point write — so the two laws are independent and are pinned that way.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE_ANI } from "../../../packages/engine/src/core/Scriptable/Movable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { PI } from "../../../packages/engine/src/includes/opcode_params.js";
import { FX_RESULT, GFFlags, IF } from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

const OP = { LevelDrainModifier: 216, "Cure:LevelDrain": 224 };
const resolveEffect = (ref) => (typeof ref === "number" ? ref : (OP[ref?.name ?? ref] ?? -1));

/** A stat bag with GemRB's four stat seams and nothing else. */
function body({ maxHp = 30, hp = 30, dead = false, levelDrain = 0 } = {}) {
	const stats = new Map([
		[IE.IE_MAXHITPOINTS, maxHp],
		[IE.IE_HITPOINTS, hp],
		[IE.IE_LEVELDRAIN, levelDrain],
		[IE.IE_SAVEVSDEATH, 10],
		[IE.IE_SAVEVSWANDS, 11],
		[IE.IE_SAVEVSPOLY, 12],
		[IE.IE_SAVEVSBREATH, 13],
		[IE.IE_SAVEVSSPELL, 14],
		[IE.IE_TOHIT, 5],
		[IE.IE_STEALTH, 40],
		[IE.IE_TRAPS, 45],
		[IE.IE_PICKPOCKET, 50],
		[IE.IE_HIDEINSHADOWS, 55],
		[IE.IE_DETECTILLUSIONS, 60],
		[IE.IE_SETTRAPS, 65],
		[IE.IE_LORE, 20],
		[IE.IE_XP, 50000],
	]);
	const icons = [];
	const removed = [];
	const actor = {
		stats,
		icons,
		removed,
		getStat: (stat) => stats.get(stat) ?? 0,
		// The real Actor clamps a stat write at zero (stat_t is unsigned); the
		// clamp is not the law under test, but the 20 × mod skill limb needs it.
		setStat: (stat, value) => stats.set(stat, Math.max(0, value | 0)),
		getBase: (stat) => stats.get(stat) ?? 0,
		setBase: (stat, value) => stats.set(stat, value | 0),
		stateGet: (bit) => (dead && bit === IE.STATE_DEAD ? bit : 0),
		addPortraitIcon: (icon) => icons.push(icon),
		fxqueue: { removeAllEffects: (opcode) => removed.push(opcode) },
	};
	return actor;
}

const handler = (name, ctx = {}) => {
	const desc = buildFxOpcodes({ resolveEffect, hasFeature: () => true, ...ctx }).find(
		(d) => d.name === name,
	);
	assert.ok(desc, `${name} is registered`);
	return desc.fn;
};
const drain = (actor, { parameter1 = 1, firstApply = true } = {}) =>
	handler("LevelDrainModifier")(null, actor, {
		Parameter1: parameter1,
		TimingMode: 9,
		FirstApply: firstApply,
	});

test("a one-level drain takes min(mod × 4, max − 1) hit points from max and current hp", () => {
	const actor = body({ maxHp: 30, hp: 30 });
	assert.equal(drain(actor), FX_RESULT.APPLIED);
	// x = min(1 × 4, 30 − 1) = 4
	assert.equal(actor.stats.get(IE.IE_MAXHITPOINTS), 26);
	assert.equal(actor.stats.get(IE.IE_HITPOINTS), 26, "first apply drops current hp too");
	assert.equal(actor.stats.get(IE.IE_LEVELDRAIN), 1);
	// handleBonus runs through the REVERSE_TOHIT arm: a drained level costs a
	// point of each save (the stats descend, so +1 is worse).
	assert.deepEqual(
		[
			IE.IE_SAVEVSDEATH,
			IE.IE_SAVEVSWANDS,
			IE.IE_SAVEVSPOLY,
			IE.IE_SAVEVSBREATH,
			IE.IE_SAVEVSSPELL,
		].map((stat) => actor.stats.get(stat)),
		[11, 12, 13, 14, 15],
	);
	assert.equal(actor.stats.get(IE.IE_TOHIT), 5, "trunc(mod / 2) is zero at mod 1");
	assert.equal(actor.stats.get(IE.IE_STEALTH), 20, "20 × mod off each skill");
	assert.equal(actor.stats.get(IE.IE_SETTRAPS), 45);
	assert.equal(actor.stats.get(IE.IE_LORE), 19);
	assert.deepEqual(actor.icons, [PI.LEVELDRAIN], "PI::LEVELDRAIN");
	assert.equal(PI.LEVELDRAIN, 53);

	// A later reapplication stacks the stat but not the current hit points.
	const again = body({ maxHp: 26, hp: 22, levelDrain: 1 });
	drain(again, { firstApply: false });
	assert.equal(again.stats.get(IE.IE_MAXHITPOINTS), 22);
	assert.equal(again.stats.get(IE.IE_HITPOINTS), 22, "no current-hp drop without FirstApply");
	assert.equal(again.stats.get(IE.IE_LEVELDRAIN), 2);
});

test("the drain's skill loop is the six-stat skillStats[] list, not every thief skill", () => {
	// FXOpcodes.cpp:6223–6226 names exactly IE_STEALTH, IE_TRAPS, IE_PICKPOCKET,
	// IE_HIDEINSHADOWS, IE_DETECTILLUSIONS, IE_SETTRAPS. IE_OPENLOCKS is a real
	// thief skill and is deliberately absent, so a drain never touches it.
	const actor = body();
	actor.stats.set(IE.IE_OPENLOCKS, 70);
	drain(actor);
	const skills = [
		IE.IE_STEALTH,
		IE.IE_TRAPS,
		IE.IE_PICKPOCKET,
		IE.IE_HIDEINSHADOWS,
		IE.IE_DETECTILLUSIONS,
		IE.IE_SETTRAPS,
	];
	assert.deepEqual(
		skills.map((stat) => actor.stats.get(stat)),
		[20, 25, 30, 35, 40, 45],
		"20 × mod off each of the six",
	);
	assert.equal(actor.stats.get(IE.IE_OPENLOCKS), 70, "lockpicking is not in the list");
	assert.equal(actor.stats.get(IE.IE_LORE), 19, "lore is a separate Parameter1 line (:6227)");
});

test("the drain never subtracts more than max − 1, and a corpse is not drained", () => {
	const big = body({ maxHp: 30, hp: 30 });
	drain(big, { parameter1: 10 });
	assert.equal(big.stats.get(IE.IE_MAXHITPOINTS), 1, "min(40, 29)");
	assert.equal(big.stats.get(IE.IE_HITPOINTS), 1);
	assert.equal(big.stats.get(IE.IE_TOHIT), 0, "5 − trunc(10 / 2)");
	assert.equal(big.stats.get(IE.IE_STEALTH), 0, "40 − 200 clamps at the stat write");

	const corpse = body({ dead: true });
	assert.equal(drain(corpse), FX_RESULT.NOT_APPLIED);
	assert.equal(corpse.stats.get(IE.IE_MAXHITPOINTS), 30);
	assert.equal(corpse.stats.get(IE.IE_LEVELDRAIN), 0);
	assert.deepEqual(corpse.icons, []);
});

test("Cure:LevelDrain removes the drain records by opcode and never sticks", () => {
	const actor = body();
	assert.equal(handler("Cure:LevelDrain")(null, actor, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(actor.removed, [OP.LevelDrainModifier]);
	assert.equal(actor.stats.get(IE.IE_MAXHITPOINTS), 30, "the cure writes no stat itself");
});

test("resurrection writes no max hit points, no XP and removes no effect", () => {
	// A 30-hp creature at 0 hp, drained to 1 modified hp by a live op-216 record:
	// the base stats still say 30, which is what the writer and the 2DA-based
	// recompute read. Actor::Resurrect (Actor.cpp:5455–5508) writes none of them.
	const base = new Array(256).fill(0);
	base[IE.IE_MAXHITPOINTS] = 30;
	base[IE.IE_HITPOINTS] = 0;
	base[IE.IE_GENERAL] = 7;
	base[IE.IE_AVATARREMOVAL] = 4;
	base[IE.IE_MORALE] = 2;
	base[IE.IE_XP] = 50000;
	base[IE.IE_LEVELDRAIN] = 1;
	const calls = [];
	const removed = [];
	const seams = {
		BaseStats: base,
		Modified: { [IE.IE_STATE_ID]: IE.STATE_DEAD },
		InternalFlags: IF.FROMGAME,
		AppearanceFlags: 0,
		deadArea: "AR0602",
		svc: () => ({ hasFeature: () => true, game: null }),
		services: { game: null },
		fxqueue: { removeAllEffects: (opcode) => removed.push(opcode) },
		getCurrentArea: () => null,
		getScriptName: () => "DRAINED",
		setBase: (stat, value) => {
			calls.push(["setBase", stat, value]);
			base[stat] = value;
		},
		setBaseBit: (stat, bit, on) => {
			calls.push(["setBaseBit", stat, bit, on]);
			base[stat] = on ? base[stat] | bit : base[stat] & ~bit;
		},
		setPosition: (point, forced) => calls.push(["setPosition", point, forced]),
		shouldModifyMorale: () => true,
		stop: () => calls.push(["stop"]),
		setStance: (stance) => calls.push(["setStance", stance]),
		resetCommentTime: () => calls.push(["resetCommentTime"]),
	};
	Actor.prototype.resurrect.call(seams, { x: 0, y: 0, isZero: () => true });
	assert.equal(base[IE.IE_HITPOINTS], 1, "raise dead leaves 1 hp");
	assert.equal(base[IE.IE_MAXHITPOINTS], 30, "the drain is not undone by the raise");
	assert.equal(base[IE.IE_LEVELDRAIN], 1);
	assert.equal(base[IE.IE_XP], 50000, "resurrection writes no XP");
	assert.deepEqual(removed, [], "the drain effect survives the raise (Actor.cpp:5505–5509)");
	assert.deepEqual(
		calls.filter(([name]) => name === "setStance"),
		[["setStance", IE_ANI.EMERGE]],
	);
});

test("the two handlers are registered with their GemRB flags", () => {
	const table = buildFxOpcodes({ resolveEffect });
	const flags = (name) => table.find((d) => d.name === name).flags;
	assert.equal(flags("LevelDrainModifier"), 0);
	assert.equal(flags("Cure:LevelDrain"), 0);
	assert.equal(new Set(Object.values(GFFlags)).size > 0, true);
});
