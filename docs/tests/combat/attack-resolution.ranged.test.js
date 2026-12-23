// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/combat/attack-resolution.md §"Damage, ranged attacks, and
// recovery": the swing is resolved BEFORE the launch, and a ranged miss or fumble
// still launches with `UseItem(slot, −2, target, UI_MISS | UI_NOAURA)` while a melee
// miss launches nothing (Actor.cpp:7610–7643, Actor.js:8432,8447).
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	UI_CRITICAL,
	UI_MISS,
	UI_NOAURA,
	WEAPON,
} from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const pos = { x: 0, y: 0 };

/** A weapon slot carrying the fields PerformAttack reads before the roll. */
const slot = (wflags, r = 3) => ({
	slot: 3,
	wflags,
	prof: 0,
	critrange: 20,
	extHeader: { DamageType: 0, DiceThrown: 1, DiceSides: 6, DamageBonus: 0, Speed: 0 },
	r,
	ext: 0,
});

/**
 * PerformAttack resolves its target through the area by global ID, so the fixture
 * builds the target first, then an actor whose `objects.LastTarget` is 9.
 */
function scene({ wflags = WEAPON.RANGED, roll = 3, gameTime = 1, lastAttack = 0 } = {}) {
	const used = [];
	const map = { getScriptRef: () => "AR0602" };
	const target = {
		Type: 0,
		Pos: pos,
		Modified: new Array(256).fill(0),
		BaseStats: new Array(256).fill(0),
		InternalFlags: 0,
		getStat: () => 0,
		getSafeStat: () => 0,
		getDefense: () => 30,
		getResistance: () => 0,
		getCurrentArea: () => map,
		getScriptName: () => "TARGET",
		getDefaultName: () => "TARGET",
		getGlobalID: () => 9,
		isInvisibleTo: () => false,
		isInExtendedParty: () => false,
		immobile: () => false,
		attackedBy: () => {},
	};
	const a = Object.create(Actor.prototype);
	a.Modified = new Array(256).fill(0);
	a.BaseStats = new Array(256).fill(0);
	a.InParty = 0;
	a.third = false;
	a.usedLeftHand = false;
	a.attackcount = 1;
	a.attacksperround = 1;
	a.AttackStance = 4;
	a.Timers = { nextAttack: 0, lastAttack, roundStart: 1 };
	a.Pos = pos;
	a.objects = { LastTarget: 9, LastTargetPersistent: 9 };
	a.area = { getActorByGlobalID: (id) => (id === 9 ? target : null) };
	a.map = map;
	a.weaponInfo = [slot(wflags)];
	a.fxqueue = {
		hasEffect: () => null,
		hasEffectWithParam: () => false,
		removeAllEffects: () => {},
	};
	a.getCombatDetails = () => ({ ok: true, toHit: 0, damageBonus: 0, speed: 0, criticalBonus: 0 });
	a.getWeaponRange = () => 30;
	a.getCurrentArea = () => map;
	a.getScriptName = () => "ARCHER";
	a.getShortName = () => "ARCHER";
	a.shouldStopAttack = () => false;
	a.setStance = () => {};
	a.playSwingSound = () => {};
	a.resetState = () => used.push(["reset"]);
	a.hasSpellState = () => false;
	a.hasFeat = () => false;
	a.verbalConstant = () => false;
	a.getStat = () => 0;
	a.useItem = (...args) => used.push(args);
	a.services = {
		attackRoundSize: 100,
		withinPersonalRange: () => true,
		hasFeature: () => false,
		hasFeedback: () => false,
		getHCString: () => "",
		displaymsg: {
			displayStringName: () => {},
			displayConstantStringName: () => {},
			displayMsgAtLocation: () => {},
		},
	};
	// LuckyRoll returns roll + add, so the initiative 1d6−4 nets zero and the
	// speed factor stays 0 (a nonzero one would push nextAttack past gameTime
	// and PerformAttack would return before the roll). The attack die is the
	// first 1d20 draw; only the hit/miss gate varies between cases.
	let d20 = 0;
	a.luckyRoll = (dice, size, add) => {
		if (size === 6) return add + 4;
		if (size === 20) return d20++ === 0 ? roll : 0;
		return 0;
	};
	a.performAttack(gameTime);
	return { a, target, used, launch: used.find((entry) => typeof entry[0] === "number") };
}

/**
 * FLAKE-1 (found-issues): one full-suite run once failed here with a bare `undefined !== -2`.
 * The numeric assertions cannot say *why* no swing launched, so name the calls the fixture saw
 * before comparing them: the next sighting diagnoses itself instead of needing a rerun.
 */
function requireLaunch(launch, used) {
	assert.ok(launch, `no ranged launch recorded; useItem/reset calls: ${JSON.stringify(used)}`);
}

test("a ranged miss still launches: header −2, UI_MISS | UI_NOAURA, no HP written", () => {
	const { target, used, launch } = scene({ wflags: WEAPON.RANGED, roll: 3 });
	requireLaunch(launch, used);
	assert.deepEqual(launch?.slice(0, 2), [3, -2]);
	assert.equal(launch?.[2], target);
	assert.equal(launch?.[3], UI_MISS | UI_NOAURA);
	assert.equal(launch?.[4], undefined); // a miss carries no damage payload
	// The payload applies damage at impact; the attack itself wrote no HP.
	assert.equal(target.BaseStats[IE.IE_HITPOINTS], 0);
	// A miss still spends the swing and resets the state.
	assert.equal(used.filter(Array.isArray).length, 2);
});

test("a melee miss launches nothing at all", () => {
	const { used, launch } = scene({ wflags: WEAPON.MELEE, roll: 3 });
	assert.equal(launch, undefined);
	assert.deepEqual(used, [["reset"]]);
});

test("a critical miss launches the same miss projectile without effect", () => {
	const { target, used, launch } = scene({ wflags: WEAPON.RANGED, roll: 1 });
	requireLaunch(launch, used);
	assert.equal(launch?.[1], -2);
	assert.equal(launch?.[2], target);
	assert.equal(launch?.[3], UI_MISS | UI_NOAURA);
	assert.ok(!(launch?.[3] & UI_CRITICAL), "a fumble is not a critical hit");
});

test("a call in the same gameTime tick returns before the roll (the FLAKE-1 signature)", () => {
	// Actor.cpp:7388 — `Timers.nextAttack > gameTime || gameTime == Timers.lastAttack`
	// returns silently: nothing is launched and nothing is reset. This is the one
	// pre-roll gate whose fixture value yields the bare `undefined !== -2` that
	// FLAKE-1 recorded for the fumble case above, so its recurrence points at the
	// tick the fixture passed rather than at the launch path.
	const { a, used, launch } = scene({ wflags: WEAPON.RANGED, roll: 1, lastAttack: 1 });
	assert.equal(launch, undefined);
	assert.deepEqual(used, []);
	assert.equal(a.Timers.lastAttack, 1, "the gated call still stamps lastAttack");
	// The gate is the equality, not the weapon: one tick later the same actor launches.
	a.performAttack(2);
	const launched = used.filter((entry) => typeof entry[0] === "number");
	assert.equal(launched.length, 1);
	assert.equal(launched[0][1], -2);
});
