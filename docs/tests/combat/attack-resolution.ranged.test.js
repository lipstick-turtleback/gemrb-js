// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/combat/attack-resolution.md §"Damage, ranged attacks, and
// recovery": the swing is resolved BEFORE the launch, and a ranged miss or fumble
// still launches with `UseItem(slot, −2, target, UI_MISS | UI_NOAURA)` while a melee
// miss launches nothing (Actor.cpp:7611–7643, Actor.js:8415–8432).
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
function scene({ wflags = WEAPON.RANGED, roll = 3 } = {}) {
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
	a.Timers = { nextAttack: 0, lastAttack: 0, roundStart: 1 };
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
	a.performAttack(1);
	return { a, target, used, launch: used.find((entry) => typeof entry[0] === "number") };
}

test("a ranged miss still launches: header −2, UI_MISS | UI_NOAURA, no HP written", () => {
	const { target, used, launch } = scene({ wflags: WEAPON.RANGED, roll: 3 });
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
	const { target, launch } = scene({ wflags: WEAPON.RANGED, roll: 1 });
	assert.equal(launch?.[1], -2);
	assert.equal(launch?.[2], target);
	assert.equal(launch?.[3], UI_MISS | UI_NOAURA);
	assert.ok(!(launch?.[3] & UI_CRITICAL), "a fumble is not a critical hit");
});
