// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the limbs attack-resolution.md left open in round 1: reach and the
// walk-or-swing decision (GSUtils.cpp:1512–1603, Actor.cpp:7670–7673) and the
// THAC0 assembly in GetCombatDetails (Actor.cpp:6985–7059). The Die limbs live
// in attack-resolution.die.test.js. Literal vectors; the same seams boot injects.
import assert from "node:assert/strict";
import test from "node:test";
import {
	feet2Pixels,
	ScriptableType,
	withinPersonalRange,
} from "../../../packages/engine/src/core/Core.js";
import { attackCore } from "../../../packages/engine/src/core/GameScript/GSUtils.js";
import { Point } from "../../../packages/engine/src/core/Geometry.js";
import { Actor, MOD_TYPE } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE_ANI } from "../../../packages/engine/src/core/Scriptable/Movable.js";
import { IF, TRIGGER } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const pos = (x, y) => new Point(x, y);

/** An actor-shaped fixture with a position, a footprint and a weapon reach. */
function combatant({ at = pos(0, 0), circle = 1, visual = 30, range = 4 } = {}) {
	const calls = [];
	const actor = Object.create(Actor.prototype);
	actor.Type = ScriptableType.ST_ACTOR;
	actor.Modified = new Array(256).fill(0);
	actor.BaseStats = new Array(256).fill(0);
	// ACTIVE|VISIBLE: AttackCore's dead/removed gate (GSUtils.cpp:1545) reads it.
	actor.InternalFlags = IF.ACTIVE | IF.VISIBLE;
	actor.Pos = at;
	actor.SMPos = at;
	actor.Destination = { equals: () => false };
	actor.weaponInfo = [{ range }, { range }];
	// GetWeapon(leftOrRight) hands AttackCore the very header whose Range it reads.
	actor.getWeapon = (leftOrRight) => actor.weaponInfo[leftOrRight ? 1 : 0] ?? null;
	actor.useExit = () => {};
	actor.Timers = { roundStart: 0 };
	actor.CurrentActionTicks = 0;
	actor.objects = { LastTargetPersistent: 0, LastTarget: 0 };
	actor.Inventory = null;
	// The visibility gate (GSUtils.cpp:1515) reads svc(); the svc literal spreads
	// services, so the fixture supplies the two keys Actor.svc and Scriptable.svc
	// dereference (hasFeature, game.gameTime).
	actor.services = { hasFeature: () => false, game: { gameTime: 5 } };
	actor.calls = calls;
	actor.circleSize2Radius = () => circle;
	actor.getVisualRange = () => visual;
	actor.immobile = () => false;
	actor.inMove = () => false;
	actor.getName = () => "TESTER";
	actor.getScriptName = () => "TESTER";
	actor.getGlobalID = () => 7;
	actor.getCurrentArea = () => actor.map ?? null;
	actor.releaseCurrentAction = () => calls.push(["release"]);
	actor.walkTo = (p, flags, dist) => calls.push(["walkTo", p, flags, dist]);
	actor.playWarCry = () => calls.push(["warcry"]);
	actor.faceTarget = (t) => calls.push(["face", t.getGlobalID()]);
	actor.performAttack = (time) => calls.push(["attack", time]);
	return actor;
}

const mapWith = (los = true) => ({ isVisibleLOS: () => los, getScriptRef: () => "AR0602" });

function runtime(msgs = []) {
	return {
		gameControl: { inDialog: () => false, shouldRun: () => false },
		matching: { game: { gameTime: 5 } },
		hasFeature: () => false,
		displaymsg: { displayConstantStringAction: (...args) => msgs.push(["msg", ...args]) },
		log: () => {},
	};
}

test("reach is the header range capped by the visual range, and the swing needs the footprints' distance", () => {
	const a = combatant({ range: 4, visual: 30 });
	assert.equal(a.getWeaponRange(false), 4); // 4 + 1 is already in wi.range (Inventory.cpp:1515)
	const long = combatant({ range: 40, visual: 30 });
	assert.equal(long.getWeaponRange(false), 30); // Actor.cpp:7672 — the min()
	// 100 px apart, both circles 1: 100 - 4 - 4 = 92 personal pixels.
	const here = combatant({ at: pos(0, 0) });
	const there = combatant({ at: pos(100, 0) });
	// 16 px per foot along the x axis; the float32 chain lands a hair under 96,
	// so compare the rounded pixel count rather than the raw float.
	const px = (feet, angle) => Math.round(feet2Pixels(feet, angle));
	assert.equal(px(6, 0), 96);
	assert.equal(px(5, 0), 80);
	assert.equal(withinPersonalRange(here, there, 6), true);
	assert.equal(withinPersonalRange(here, there, 5), false);
	// Along the y axis the pixel-per-foot is 12, so 8 feet reach 96 px and 7 do not.
	const above = combatant({ at: pos(0, 100) });
	assert.equal(px(8, Math.PI / 2), 96);
	assert.equal(px(7, Math.PI / 2), 84);
	assert.equal(withinPersonalRange(here, above, 8), true);
	assert.equal(withinPersonalRange(here, above, 7), false);
});

test("out of reach, AttackCore walks to the reach and does not swing", () => {
	const attacker = combatant({ at: pos(0, 0), range: 4 });
	attacker.map = mapWith();
	const target = combatant({ at: pos(1000, 0) });
	target.map = attacker.map;
	target.getGlobalID = () => 9;
	const msgs = [];
	attackCore(attacker, target, 0, runtime(msgs));
	assert.deepEqual(attacker.calls, [
		["warcry"], // the target changed, so AttackCore announces the attack (:1570–1580)
		["walkTo", pos(1000, 0), IF.NORETICLE, 70], // 16 * 4 reach + 3 + 3 circles
		["release"], // moveNearerToPoint gives up when WalkTo did not start
	]);
	assert.equal(msgs.length, 1);
});

test("in reach, AttackCore faces the target, records it and swings once", () => {
	const attacker = combatant({ at: pos(0, 0), range: 4 });
	attacker.map = mapWith();
	const target = combatant({ at: pos(10, 0) });
	target.map = attacker.map;
	target.getGlobalID = () => 9;
	target.validTarget = () => true;
	// The fallback table is not the point here; the swing branch is.
	const msgs = [];
	attackCore(attacker, target, 0, runtime(msgs));
	assert.deepEqual(attacker.calls, [["warcry"], ["face", 9], ["attack", 5]]);
	assert.equal(attacker.objects.LastTarget, 9);
	assert.equal(attacker.objects.LastTargetPersistent, 9);
	assert.equal(msgs.length, 1);
	// Re-attacking the same persistent target is silent and screams no war cry.
	attackCore(attacker, target, 0, runtime(msgs));
	assert.deepEqual(attacker.calls, [
		["warcry"],
		["face", 9],
		["attack", 5],
		["face", 9],
		["attack", 5],
	]);
	assert.equal(msgs.length, 1);
});

test("a door target gets ten extra feet of reach (GSUtils.cpp:1568–1571)", () => {
	const map = mapWith();
	const attacker = combatant({ at: pos(0, 0), range: 4 });
	attacker.map = map;
	const door = {
		Type: ScriptableType.ST_DOOR,
		Pos: pos(1000, 0),
		getGlobalID: () => 21,
		getCurrentArea: () => map,
	};
	attackCore(attacker, door, 0, runtime());
	// 14 feet * 16 px = 224 px of reach plus the attacker's own 3-px footprint.
	// Without the door bonus the walk would stop at 4 * 16 + 3 = 67.
	assert.deepEqual(attacker.calls, [
		["warcry"],
		["walkTo", pos(1000, 0), IF.NORETICLE, 227],
		["release"],
	]);
});

/** GetCombatDetails reads these seams; the weapon header is the literal table below. */
function swinger(over = {}) {
	const writes = [];
	const actor = Object.create(Actor.prototype);
	actor.Modified = new Array(256).fill(0);
	actor.BaseStats = new Array(256).fill(0);
	actor.ReverseToHit = true;
	actor.third = false;
	actor.weaponInfo = [
		{
			extHeader: { THAC0Bonus: 2, DamageBonus: 5 },
			launcherTHAC0Bonus: 1,
			launcherDmgBonus: 2,
			prof: 0,
			wflags: 0,
		},
	];
	actor.ToHit = {
		SetWeaponBonus: (v) => writes.push(["weapon", v]),
		SetProficiencyBonus: (v) => writes.push(["prof", v]),
	};
	actor.inventory = { magicSlotEquipped: () => false };
	actor.setBaseAPRandAB = () => {};
	actor.isDualWielding = () => false;
	actor.getStat = (id) => (id === IE.IE_PHYSICALSPEED ? 2 : id === IE.IE_DAMAGEBONUS ? 3 : 0);
	actor.getProficiency = () => 2;
	actor.hasSpellState = () => false;
	actor.getRacialEnemyBonus = () => 4;
	actor.getRangerLevel = () => 1;
	actor.getNonProficiencyPenalty = () => 4;
	actor.getActiveClass = () => 0;
	actor.getClassName = () => "FIGHTER";
	actor.getKitName = () => "KITX";
	actor.getToHit = () => 7;
	actor.svc = () => ({ pstflags: false });
	actor.services = {
		gameData: {
			getWSpecialBonus: (column) => (column === 1 ? 2 : 1),
			loadTable: (ref) =>
				ref === "clasthac" ? { queryFieldSigned: (col, row) => (row === "KITX" ? 1 : 2) } : null,
		},
	};
	actor.getProficiencyBonus = (_style, _lr, dmg, spd) => ({
		prof: 1,
		style: 3,
		damageBonus: dmg,
		speedBonus: spd,
		criticalBonus: 0,
	});
	return { actor, writes, ...over };
}

test("GetCombatDetails assembles THAC0, damage, speed and proficiency in order", () => {
	const { actor, writes } = swinger();
	const details = actor.getCombatDetails(0, false, 0, 0, 0, 0, null);
	assert.deepEqual(details, {
		ok: true,
		toHit: 7,
		damageBonus: 16,
		speed: -1,
		criticalBonus: 0,
		style: 3,
	});
	// Header 2 + launcher 1, negated for the BG2 reverse-to-hit form.
	assert.deepEqual(writes[0], ["weapon", -3]);
	// 4 - 0 (non-proficiency) + 1 (proficiency) = 5, negated to -5, then clasthac
	// rows are added after the inversion: kit 1 + class 2 → -2.
	assert.deepEqual(writes[1], ["prof", -2]);
	// A slot without a hitting header fails and leaves the out-params alone.
	const { actor: bare } = swinger();
	bare.weaponInfo = [{ launcherTHAC0Bonus: 0, launcherDmgBonus: 0, prof: 0, wflags: 0 }];
	assert.deepEqual(bare.getCombatDetails(99, false, 1, 2, 3, 4, null), {
		ok: false,
		toHit: 99,
		damageBonus: 1,
		speed: 2,
		criticalBonus: 3,
		style: 4,
	});
});
