// SPDX-License-Identifier: GPL-2.0-or-later
// The attack spine of mechanics/combat/attack-resolution.md, pinned headlessly:
// swing schedule → hit/fumble gate → typed resistance. Every number here is a
// literal vector written down in the chapter, not a replay of the port's formula.
import assert from "node:assert/strict";
import test from "node:test";
import { bg2TimeStruct } from "../../../packages/engine/src/core/Core.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import {
	Actor,
	DR_IMMUNE,
	UI_MISS,
	UI_NOAURA,
} from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IF } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { DAMAGE } from "../../../packages/engine/src/includes/damages.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

// BG2:EE gametime.2da — ROUND_SECONDS 6 × 15 Hz = 90, ATTACK_ROUND 100.
const TIME = bg2TimeStruct();

/** Effect refs as the boot passes them (numbers), so the stub keys off them directly. */
const REFS = { criticalMiss: 361, eyeSword: 400, puppet: 401, damage: 12, smiteEvil: 262 };

/** A five-line EffectQueue surrogate: the hit law only ever asks "is there such an
 * effect, with these parameters", never what the handler does. */
function fxqueue() {
	const effects = new Map();
	return {
		effects,
		removed: [],
		hasEffect: (ref) => effects.get(ref) ?? null,
		hasEffectWithParam: (ref, param2) => {
			const fx = effects.get(ref);
			return fx && fx.Parameter2 === param2 ? fx : null;
		},
		removeAllEffects(ref) {
			this.removed.push(ref);
			effects.delete(ref);
		},
		// ResetState's sanctuary cure asks the queue for a ref and an effect
		svc: () => ({ resolveEffect: () => -1 }),
		createEffect: () => null,
	};
}

/** A real actor pair plus the services `performAttack` reads; only the weapon chain
 * (`getCombatDetails`) and the effect queue are supplied, the hit law runs for real. */
function scene() {
	const target = new Actor({ getTime: () => TIME, hasFeedback: () => false });
	target.InParty = 0;
	target.area = "area"; // same area as the attacker, so the reach check passes
	target.getDefense = () => 15;
	target.spellbook = {
		removed: [],
		removeSpell(name) {
			this.removed.push(name);
		},
	};
	const fx = fxqueue();
	target.fxqueue = fx;
	const a = new Actor({
		getTime: () => TIME,
		attackRoundSize: TIME.attack_round_size,
		gameData: { getMiscRule: (k) => (k === "ATTACK_ROLL_DICE_SIDES" ? 20 : 0) },
		withinPersonalRange: () => true,
		hasFeedback: () => false,
		fxqueue: fx,
		fxCriticalMissRef: REFS.criticalMiss,
		fxEyeSwordRef: REFS.eyeSword,
		fxPuppetmarkerRef: REFS.puppet,
	});
	a.InParty = 0;
	a.third = false;
	a.PCStats = null;
	a.area = { getActorByGlobalID: (id) => (id === 7 ? target : null) };
	a.objects.LastTarget = 7;
	a.getCurrentArea = () => "area";
	a.setStance = () => {};
	a.playSwingSound = () => {};
	a.getCombatDetails = () => ({ ok: true, toHit: 17, damageBonus: 0, speed: 0, criticalBonus: 0 });
	a.weaponInfo[0] = {
		extHeader: { Speed: 0, DamageType: 0, DiceThrown: 1, DiceSides: 8, DamageBonus: 0 },
		wflags: 0,
		slot: 0,
	};
	a.weaponInfo[1].extHeader = null;
	return { a, target };
}

test("the swing schedule is attack_round_size × sf / (apr × 10), then round_size / apr", () => {
	// attackcount 2, attacksperround 2, BG2:EE round_size 90 → every later swing +45.
	// sf = weapon speed + the speed stat (floored at 0) + the 1d6−4 initiative roll
	// (clamped to 0…10); the first swing waits floor(100 × sf / 20) ticks.
	for (const [speed, stat, initiativeRoll, afterFirst, left, afterSecond] of [
		// sf 0 still swings this tick, then waits 90/2
		[0, 0, 0, 1045, 1, 1090],
		// sf 5 + 2 = 7 → floor(100 × 7 / 20) = 35: the first swing is *delayed*
		[5, 0, 2, 1035, 2, 1080],
		// the clamp at 10: 9 + 2 would be 11
		[9, 0, 2, 1050, 2, 1095],
		// the floor at 0: weapon speed 2 plus a −5 stat is 0, not −3
		[2, -5, 2, 1010, 2, 1055],
	]) {
		const { a, target: _t } = scene();
		a.BaseStats[IE.IE_NUMBEROFATTACKS] = 3; // stored doubled → 1.5 APR
		a.Modified[IE.IE_NUMBEROFATTACKS] = 3; // GetStat reads the modified table
		a.Timers.roundStart = 1000; // suppress InitRound: the round is already running
		a.attackcount = 2;
		a.attacksperround = 2;
		a.Timers.nextAttack = 0;
		a.weaponInfo[0].extHeader.Speed = speed;
		a.getCombatDetails = () => ({
			ok: true,
			toHit: 17,
			damageBonus: 0,
			speed: stat,
			criticalBonus: 0,
		});
		a.luckyRoll = (dice, size) => (size === 6 ? initiativeRoll : 20);
		a.useItem = () => {};
		a.modifyWeaponDamage = (_wi, _t, damage, critical) => ({ damage, critical });
		a.performAttack(1000);
		assert.equal(a.Timers.nextAttack, afterFirst, `speed ${speed}/${stat}`);
		assert.equal(a.attackcount, left, `speed ${speed}/${stat}: swings left`);
		a.performAttack(a.Timers.nextAttack);
		assert.equal(a.Timers.nextAttack, afterSecond, `speed ${speed}/${stat}: next swing`);
	}
});

test("InitRound doubles, alternates and floors: doubled APR 3 swings 2 then 1", () => {
	const { a } = scene();
	a.BaseStats[IE.IE_NUMBEROFATTACKS] = 3;
	a.Modified[IE.IE_NUMBEROFATTACKS] = 3;
	const seen = [];
	for (const time of [0, 1000, 2000]) {
		a.initRound(time);
		seen.push([a.attackcount, a.attacksperround, a.Timers.roundStart]);
	}
	// the first round takes the extra half-attack, the next one does not
	assert.deepEqual(seen, [
		[2, 2, 0],
		[1, 1, 1000],
		[2, 2, 2000],
	]);
	// a true zero-APR actor gets no swings at all, and the floor never invents one
	const { a: rat } = scene();
	rat.BaseStats[IE.IE_NUMBEROFATTACKS] = 0;
	rat.Modified[IE.IE_NUMBEROFATTACKS] = 0;
	rat.initRound(0);
	assert.equal(rat.attackcount, 0);
});

// The Boundary vectors table of the chapter, row for row:
// [mode, H, D, R, extra]. H = effective attack value (reverse: defense; normal:
// THAC0), D = target defense, R = the d20; `extra.hit` is the expected branch.
const VECTORS = [
	["Reverse", 17, 5, 11, {}],
	["Reverse", 17, 5, 12, { hit: true }], // the number needed, exactly (TIEHITS-1)
	["Reverse", 17, 5, 13, { hit: true }],
	["Normal", 5, 15, 10, {}],
	["Normal", 5, 15, 11, { hit: true }],
	["Normal", 50, 15, 1, { asleep: true }], // autohit, then the fumble
	["Normal", 50, 15, 1, { asleep: true, critMiss: -1, hit: true }],
	["Reverse", 17, 5, 20, { eye: true, critMiss: 1 }], // critical, Eye, then the fumble
	["Normal", 1, 30, 4, { third: true, critrange: 19, second: 19, hit: true }],
	// the attacker's SPECF_CRITIMMUNITY degrades the threat die to 1: no critical,
	// and 4 + 1 stays under defense 30
	["Normal", 1, 30, 4, { third: true, critrange: 19, second: 19, critImmune: true }],
];

test("every boundary vector produces the chapter's branch and consumes the same draws", () => {
	for (const [mode, H, D, R, row] of VECTORS) {
		const { a, target } = scene();
		a.ReverseToHit = mode === "Reverse" ? 1 : 0;
		a.third = Boolean(row.third);
		a.getCombatDetails = () => ({
			ok: true,
			toHit: H,
			damageBonus: 0,
			speed: 0,
			criticalBonus: 0,
		});
		target.getDefense = () => D;
		if (row.asleep) target.Modified[IE.IE_STATE_ID] = IE.STATE_SLEEP;
		a.weaponInfo[0].critrange = row.critrange ?? 20;
		if (row.critMiss !== undefined)
			a.fxqueue.effects.set(REFS.criticalMiss, { Parameter1: row.critMiss });
		if (row.eye) target.Modified[IE.IE_EXTSTATE_ID] = IE.EXTSTATE_EYE_SWORD;
		if (row.critImmune) a.Modified[IE.IE_SPECFLAGS] = IE.SPECF_CRITIMMUNITY;
		// The chapter's draw order: initiative 1d6, attack die, the 3ed threat die,
		// then the damage dice — the last consumed even on a miss.
		const draws = [];
		let threatDice = 0;
		a.luckyRoll = (dice, size, add, flags) => {
			draws.push([dice, size, add, flags]);
			if (size === 6) return 0; // the initiative 1d6−4 nets zero
			if (size !== 20) return 4; // the damage die, consumed even on a miss
			threatDice++;
			return threatDice === 1 ? R : row.second;
		};
		const used = [];
		a.useItem = (...args) => used.push(args);
		a.modifyWeaponDamage = (_wi, _t, damage, critical) => ({ damage, critical });
		a.Timers.roundStart = 1;
		a.attackcount = 1;
		a.attacksperround = 1;
		a.Timers.nextAttack = 0;
		const before = target.BaseStats[IE.IE_HITPOINTS];

		a.performAttack(1);

		const damageDraws = draws.filter(([, size, , flags]) => flags === 4).length;
		assert.equal(damageDraws, 1, `${mode} R=${R}: damage dice are rolled once`);
		assert.deepEqual(
			draws.slice(1, 2 + (row.third ? 1 : 0)).map(([, size]) => size),
			[20, ...(row.third ? [20] : [])],
		);
		if (row.hit) {
			assert.equal(used.length, 1, `${mode} H=${H} D=${D} R=${R}`);
			const [slot, header, tgt, uiFlags, damage] = used[0];
			assert.deepEqual([slot, header, tgt], [0, -1, target]);
			assert.equal(uiFlags & UI_NOAURA, UI_NOAURA);
			assert.ok(!(uiFlags & UI_MISS), "a resolved hit is not a UI_MISS launch");
			assert.equal(damage, 4, "the preliminary roll is reused, never re-rolled");
		} else {
			assert.deepEqual(used, [], `${mode} H=${H} R=${R} → ${row.hit ? "hit" : "miss"}`);
		}
		if (row.eye) {
			assert.deepEqual(a.fxqueue.removed, [REFS.eyeSword]);
			assert.deepEqual(target.spellbook.removed, ["spin127"]);
			assert.equal(target.Modified[IE.IE_EXTSTATE_ID] & IE.EXTSTATE_EYE_SWORD, 0);
		}
		// no HP is written here at all: the payload does that, at impact
		assert.equal(target.BaseStats[IE.IE_HITPOINTS], before);
		assert.equal(a.attackcount, 0, "the swing was spent either way");
	}
});

test("typed resistance absorbs at 100%, heals above it, and the dead take nothing", () => {
	const info = new Map([[DAMAGE.DAMAGE_FIRE, { resistStat: IE.IE_RESISTFIRE, iwdModType: 0 }]]);
	// BG2's profile sets HEAL_ON_100PLUS (globals.js:95 names bg1/bg2/pst); IWD leaves it
	// off, so the same line clamps instead of healing. The profile is the input.
	const mk = (features = []) => {
		const { a } = scene();
		a.services.hasFeature = (flag) => features.includes(flag);
		const base = a.svc.bind(a);
		a.svc = () => ({ ...base(), damageInfo: () => info });
		a.Modified[IE.IE_RESISTFIRE] = 40;
		return a;
	};
	// 40% of 10 floors to 4, so 6 lands
	let a = mk();
	assert.deepEqual(a.modifyDamage(null, 10, DAMAGE.DAMAGE_FIRE), { damage: 6, resisted: 4 });
	// 100% absorbs everything and reads as an immunity
	a = mk();
	a.Modified[IE.IE_RESISTFIRE] = 100;
	assert.deepEqual(a.modifyDamage(null, 10, DAMAGE.DAMAGE_FIRE), {
		damage: 0,
		resisted: DR_IMMUNE,
	});
	// over 100% heals where the feature is on: 10 − trunc(10 × 120 / 100) = −2
	a = mk([GFFlags.HEAL_ON_100PLUS]);
	a.Modified[IE.IE_RESISTFIRE] = 120;
	assert.deepEqual(a.modifyDamage(null, 10, DAMAGE.DAMAGE_FIRE), {
		damage: -2,
		resisted: DR_IMMUNE,
	});
	// ... and clamps to zero where it is off, even though the subtraction cancels
	a = mk();
	a.Modified[IE.IE_RESISTFIRE] = 120;
	assert.equal(a.modifyDamage(null, 10, DAMAGE.DAMAGE_FIRE).damage, 0);
	// a resistance above the stat's maximum is bad data and is ignored, not applied
	a = mk();
	a.Modified[IE.IE_RESISTFIRE] = 0x7fffffff;
	assert.equal(a.modifyDamage(null, 10, DAMAGE.DAMAGE_FIRE).damage, 10);
	// once REALLYDIED, ordinary damage returns 0 without touching the stats
	a = mk();
	a.InternalFlags |= IF.REALLYDIED;
	assert.equal(a.damage(10, DAMAGE.DAMAGE_FIRE, null), 0);
});
