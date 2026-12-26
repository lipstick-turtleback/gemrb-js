// Actor's last un-pinned prose claims, part 3 (r1865): the two stealth/attack checks.
// TouchAttack (Actor.cpp:11853–11897) and TryToHideIWD2 (:11171–11243).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Geometry.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";

// ── TouchAttack (:11853) ────────────────────────────────────────────────────

const PEF_TOUCH = 0x1000000;

/**
 * `this` is the defender, `caster` the projectile's caster. `roll` is what LuckyRoll answers and
 * `toHitTypes` records the WEAPON_* argument GetToHit is asked for.
 */
const touchCtx = (over = {}) => {
	const toHitTypes = [];
	const caster = {
		luckyRoll: () => over.roll ?? 10,
		getStat: (s) => (s === IE.IE_CRITICALHITBONUS ? (over.critBonus ?? 0) : (over.casterStat ?? 0)),
		getToHit: (type) => {
			toHitTypes.push(type);
			return over.toHit ?? 10;
		},
	};
	const ctx = {
		toHitTypes,
		services: {
			game: { getActorByGlobalID: () => (over.noCaster ? null : caster) },
			gameData: { getMiscRule: () => over.sides ?? 20 },
		},
		getStat: (s) => (s === IE.IE_STATE_ID ? (over.defenderState ?? 0) : 0),
		getDefense: () => over.defense ?? 10,
		isReverseToHit: () => Boolean(over.reverse),
	};
	return { ctx, caster };
};

const pro = (over = {}) => ({
	ExtFlags: "ExtFlags" in over ? over.ExtFlags : PEF_TOUCH,
	form: over.form ?? 0,
	getCaster: () => 7,
});

test("TouchAttack: no PEF_TOUCH or no caster answers false (:11855–11863)", () => {
	const { ctx } = touchCtx();
	assert.equal(Actor.prototype.touchAttack.call(ctx, pro({ ExtFlags: 0 })), false);
	assert.equal(Actor.prototype.touchAttack.call(touchCtx({ noCaster: true }).ctx, pro()), false);
});

test("TouchAttack: a natural 1 is a critical failure even at an unbeatable to-hit (:11866–11869)", () => {
	const { ctx } = touchCtx({ roll: 1, toHit: 100, defense: -100 });
	assert.equal(Actor.prototype.touchAttack.call(ctx, pro()), false);
});

test("TouchAttack: the crit-success window is sides - CRITICALHITBONUS, unless CRIT_PROT (:11871–11875)", () => {
	// sides 20, bonus 2 → a 18+ is an automatic hit
	const hit = touchCtx({ roll: 18, sides: 20, critBonus: 2, toHit: -99, defense: 99 });
	assert.equal(Actor.prototype.touchAttack.call(hit.ctx, pro()), true);
	const short = touchCtx({ roll: 17, sides: 20, critBonus: 2, toHit: -99, defense: 99 });
	assert.equal(
		Actor.prototype.touchAttack.call(short.ctx, pro()),
		false,
		"17 misses on the normal arithmetic when it is not in the crit window",
	);
	const protectedCtx = touchCtx({
		roll: 20,
		sides: 20,
		critBonus: 0,
		toHit: -99,
		defense: 99,
		defenderState: IE.STATE_CRIT_PROT,
	});
	assert.equal(
		Actor.prototype.touchAttack.call(protectedCtx.ctx, pro()),
		false,
		"STATE_CRIT_PROT closes the automatic-hit path",
	);
});

test("TouchAttack: the attack type follows pro.form — MELEE 1, even 2 (ranged), else 0 (fist) (:11878–11885)", () => {
	const melee = touchCtx({ form: 1 /* ITEM_AT.MELEE */ });
	Actor.prototype.touchAttack.call(melee.ctx, pro({ form: 1 }));
	const ranged = touchCtx();
	Actor.prototype.touchAttack.call(ranged.ctx, pro({ form: 4 }));
	const fist = touchCtx();
	Actor.prototype.touchAttack.call(fist.ctx, pro({ form: 3 }));
	assert.deepEqual(
		[melee.ctx.toHitTypes[0], ranged.ctx.toHitTypes[0], fist.ctx.toHitTypes[0]],
		[1, 2, 0],
	);
});

test("TouchAttack: the comparison flips with IsReverseToHit (:11888–11892)", () => {
	// normal: fail = toHit + roll < defense
	const normalMiss = touchCtx({ roll: 5, toHit: 4, defense: 20 });
	assert.equal(Actor.prototype.touchAttack.call(normalMiss.ctx, pro()), false);
	const normalHit = touchCtx({ roll: 5, toHit: 16, defense: 20 });
	assert.equal(Actor.prototype.touchAttack.call(normalHit.ctx, pro()), true);
	// reverse: fail = roll + defense < toHit
	const revMiss = touchCtx({ roll: 5, toHit: 20, defense: 4, reverse: true });
	assert.equal(Actor.prototype.touchAttack.call(revMiss.ctx, pro()), false);
	const revHit = touchCtx({ roll: 5, toHit: 8, defense: 4, reverse: true });
	assert.equal(Actor.prototype.touchAttack.call(revHit.ctx, pro()), true);
});

// ── TryToHideIWD2 (:11171) ──────────────────────────────────────────────────

/**
 * A hiding actor with `neighbours` around it. `flagsSeen`/`radiusSeen` record the query, `rolls` the
 * display strings, `failed` every HideFailed call — the two checks upstream performs in order.
 */
const hideCtx = (over = {}) => {
	const failed = [];
	const displays = [];
	const flagsSeen = [];
	const radiusSeen = [];
	const ctx = {
		third: Boolean(over.third), // 3rd-edition messages come from hideFailed
		displayCalls: displays,
		flagsSeen,
		radiusSeen,
		Pos: new Point(100, 100),
		area: {
			getAllActorsInRadius: (pos, flags, radius) => {
				flagsSeen.push(flags);
				radiusSeen.push(radius);
				return over.neighbours ?? [];
			},
		},
		getSafeStat: () => over.ea ?? 100,
		getVisualRange: () => over.visualRange ?? 30,
		luckyRoll: () => over.roll ?? 10,
		getArmorSkillPenalty: () => 0,
		getSkill: (s) => (s === IE.IE_HIDEINSHADOWS ? (over.hide ?? 50) : (over.stealth ?? 50)),
		inMove: () => Boolean(over.moving),
		services: {
			displaymsg: {
				displayRollStringName: (...a) => displays.push(a),
			},
		},
	};
	return ctx;
};

const neighbour = (over = {}) => ({
	// withinRange() reads the observer's own Pos (Core.cpp:203)
	Pos: over.pos ?? new Point(100, 100),
	getStat: (s) => {
		if (s === IE.IE_STATE_ID) return over.state ?? 0;
		if (s === IE.IE_CLASSLEVELSUM) return over.levels ?? 1;
		if (s === IE.IE_SEARCH) return over.search ?? 0;
		return 0;
	},
	getAbilityBonus: () => over.wis ?? 0,
	getVisualRange: () => over.visualRange ?? 30,
	hasSpellState: (s) => s === OpcodeParams.SS_DEAF && Boolean(over.deaf),
});

test("TryToHideIWD2: the neighbour query is GA_NO_{DEAD,NEUTRAL,SELF,UNSCHEDULED} plus the EA side (:11173–11182)", () => {
	const base = GA.NO_DEAD | GA.NO_NEUTRAL | GA.NO_SELF | GA.NO_UNSCHEDULED;
	const hostile = hideCtx({ ea: 200 });
	Actor.prototype.tryToHideIWD2.call(hostile);
	assert.equal(hostile.flagsSeen[0], base | GA.NO_ENEMY, "EA >= EA_EVILCUTOFF skips enemies");
	const ally = hideCtx({ ea: IE.EA_GOODCUTOFF });
	Actor.prototype.tryToHideIWD2.call(ally);
	assert.equal(ally.flagsSeen[0], base | GA.NO_ALLY, "EA <= EA_GOODCUTOFF skips allies");
	const neutral = hideCtx({ ea: 100 });
	Actor.prototype.tryToHideIWD2.call(neutral);
	assert.equal(neutral.flagsSeen[0], base, "a neutral EA gets neither side bit");
	assert.equal(hostile.radiusSeen[0], 15, "GetVisualRange() / 2, truncated");
});

test("TryToHideIWD2: CANTSEE and out-of-range observers are skipped (:11186–11191)", () => {
	const cantSee = hideCtx({
		neighbours: [neighbour({ state: IE.STATE_CANTSEE })],
		roll: 1,
		hide: 0,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(cantSee), true);
	assert.deepEqual(cantSee.displayCalls, [], "a skipped observer prints nothing");
	assert.deepEqual(cantSee.flagsSeen.length, 1, "the query still happened");
	// the observer's own half-range gate
	const far = hideCtx({
		// same point would pass a 0-range check; move the observer away to test the gate
		neighbours: [neighbour({ visualRange: 0, pos: new Point(500, 500) })],
		roll: 1,
		hide: 0,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(far), true);
	assert.deepEqual(far.displayCalls, [], "an out-of-range observer is skipped");
});

test("TryToHideIWD2: seen → HideFailed(reason 1) and false (:11195–11199)", () => {
	// hideFailed() is module-private, so it is observed through its 3rd-edition message:
	// ~Failed hide in shadows because you were seen by creature!~ (ROLL8) with skill/DC/roll.
	const ctx = hideCtx({
		neighbours: [neighbour({ levels: 4, wis: 2, search: 1 })],
		hide: 3,
		roll: 1,
		third: true,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(ctx), false);
	assert.equal(ctx.displayCalls.length, 1);
	assert.deepEqual(
		ctx.displayCalls[0].slice(0, 3),
		[ieStrRef.ROLL8, GUIColors.LIGHTGREY, ctx],
		"the DC is CLASSLEVELSUM + WIS bonus + SEARCH",
	);
	assert.deepEqual(ctx.displayCalls[0].slice(3), [3, 7, 1], "skill, targetDC, roll");
});

test("TryToHideIWD2: a hidden mover prints ROLL2 in LIGHTGREY and then checks silently (:11201–11212)", () => {
	const ctx = hideCtx({
		neighbours: [neighbour({ levels: 1, wis: 0, search: 0 })],
		hide: 90,
		stealth: 90,
		roll: 10,
		moving: true,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(ctx), true);
	assert.equal(ctx.displayCalls.length, 2, "one line per observer, per check");
	assert.deepEqual(ctx.displayCalls[0].slice(0, 2), [ieStrRef.ROLL2, GUIColors.LIGHTGREY]);
	assert.deepEqual(
		ctx.displayCalls[1].slice(0, 2),
		[ieStrRef.ROLL0, GUIColors.LIGHTGREY],
		"the move-silently line (:11230)",
	);
});

test("TryToHideIWD2: a stationary hider never runs the move-silently check (:11215–11217)", () => {
	const ctx = hideCtx({
		neighbours: [neighbour()],
		hide: 90,
		stealth: 90,
		roll: 10,
		moving: false,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(ctx), true);
	assert.equal(ctx.displayCalls.length, 1, "only the visibility line");
});

test("STH-3: IWD2 narrows the observer's DC before applying the roll (Actor.cpp:11194–11204)", () => {
	const ctx = hideCtx({
		neighbours: [neighbour({ levels: 1, search: 0xffffffff })],
		hide: 5,
		roll: 5,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(ctx), true);
	assert.deepEqual(ctx.displayCalls[0].slice(3), [5, 0, 5]);
});

test("STH-3: IWD2 compares the hiding skill as unsigned (Actor.cpp:11185–11204)", () => {
	const ctx = hideCtx({ neighbours: [neighbour()], hide: -2 });
	assert.equal(Actor.prototype.tryToHideIWD2.call(ctx), true);
	assert.equal(ctx.displayCalls[0][3], 0xfffffffe);
});

test("STH-3: IWD2 compares the hearing total as unsigned (Actor.cpp:11213–11231)", () => {
	const ctx = hideCtx({
		neighbours: [neighbour({ visualRange: 0, pos: new Point(105, 100), wis: -8 })],
		stealth: 5,
		roll: 5,
		moving: true,
		third: true,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(ctx), false);
	assert.equal(ctx.displayCalls[0][0], ieStrRef.ROLL7);
	assert.deepEqual(ctx.displayCalls[0].slice(3), [5, -7, 5]);
});

test("TryToHideIWD2: a deaf or CANTLISTEN observer is skipped by the second check (:11221–11224)", () => {
	const deaf = hideCtx({
		neighbours: [neighbour({ deaf: true, levels: 9, wis: 9, search: 9 })],
		hide: 90,
		stealth: 0, // would be heard if the observer were listening
		roll: 1,
		moving: true,
	});
	assert.equal(
		Actor.prototype.tryToHideIWD2.call(deaf),
		true,
		"a deaf observer cannot hear the move",
	);
	const cantListen = hideCtx({
		neighbours: [neighbour({ state: IE.STATE_CANTLISTEN, levels: 9, wis: 9, search: 9 })],
		hide: 90,
		stealth: 0,
		roll: 1,
		moving: true,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(cantListen), true);
});

test("TryToHideIWD2: heard → HideFailed(reason 2) and false (:11229–11233)", () => {
	const ctx = hideCtx({
		neighbours: [neighbour({ levels: 4, wis: 2, search: 1 })],
		hide: 90,
		stealth: 3,
		roll: 1,
		moving: true,
		third: true,
	});
	assert.equal(Actor.prototype.tryToHideIWD2.call(ctx), false);
	const last = ctx.displayCalls.at(-1);
	assert.deepEqual(
		last.slice(0, 3),
		[ieStrRef.ROLL7, GUIColors.LIGHTGREY, ctx],
		"~you were heard~",
	);
	assert.deepEqual(last.slice(3), [3, 7, 1]);
});
