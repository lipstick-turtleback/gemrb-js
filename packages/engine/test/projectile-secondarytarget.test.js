// Synthetic pin for Projectile::SecondaryTarget (Projectile.cpp): default affected-target
// count is 1 when no DiceCount; radius = ExplosionRadius/16.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { profileFor } from "@gemrb-js/game-profiles";
import { Projectile, withinStrikeLimit } from "../src/core/Projectile.js";

test("SecondaryTarget: default target count 1, no actors -> no crash", () => {
	const ctx = {
		Extension: {
			APFlags: 0,
			AFlags: 0,
			DiceCount: 0,
			DiceSize: 0,
			ExplosionRadius: 48,
			TriggerRadius: 0,
		},
		ExtFlags: 0,
		Pos: { x: 0, y: 0 },
		Caster: 0,
		Orientation: 0,
		area: { getScriptableByGlobalID: () => null, getAllActorsInRadius: () => [] },
		services: { getGame: () => ({ gameTime: 0 }) },
		calculateTargetFlag: () => 0,
	};
	Projectile.prototype.secondaryTarget.call(ctx);
	assert.equal(ctx.extensionTargetCount, 1);
});

test("SecondaryTarget: DiceCount rolls the affected-target count", () => {
	const ctx = {
		Extension: {
			APFlags: 0,
			AFlags: 0,
			DiceCount: 2,
			DiceSize: 4,
			ExplosionRadius: 48,
			TriggerRadius: 0,
		},
		ExtFlags: 0,
		Pos: { x: 0, y: 0 },
		Caster: 0,
		Orientation: 0,
		area: { getScriptableByGlobalID: () => null, getAllActorsInRadius: () => [] },
		services: { getGame: () => ({ gameTime: 0 }), roll: (d, s) => d * s },
		calculateTargetFlag: () => 0,
	};
	Projectile.prototype.secondaryTarget.call(ctx);
	assert.equal(ctx.extensionTargetCount, 8);
});

/** A creature of this level, kind and number of hit points. */
const creature = (name, level, general = 1, hp = 10) => ({
	name,
	getXPLevel: () => level,
	getStat: (stat) => (stat === IE.IE_GENERAL ? general : 0),
	getBase: (stat) => (stat === IE.IE_HITPOINTS ? hp : 0),
	getGlobalID: () => name,
});
const struck = (number, actors, rolled, caster = null) => {
	const rolls = [];
	const roll = (count, sides) => {
		rolls.push([count, sides]);
		return rolled;
	};
	const limit = profileFor("iwd2").strikeLimits[number];
	const names = withinStrikeLimit(actors, limit, caster, roll).map((one) => one.name);
	return [names.join(""), ...rolls];
};

test("STRIKELIMIT-1: Sleep of Icewind Dale II takes 2d4 levels of creatures below level 5", () => {
	const party = ["a", "b", "c", "d", "e"].map((name) => creature(name, 2));
	assert.deepEqual(struck(41, party, 5), ["ab", [2, 4]], "the third needs 2 of the last 1");
	assert.deepEqual(struck(41, party, 8), ["abcd", [2, 4]]);
	// one who does not fit is passed over, and so is one of level 5
	const mixed = [creature("x", 5), creature("y", 3), creature("z", 4), creature("w", 1)];
	assert.deepEqual(struck(41, mixed, 5), ["yw", [2, 4]]);
});

test("STRIKELIMIT-1: the other spells of Icewind Dale II that name a number", () => {
	const [man, beast, ghoul] = [creature("m", 3, 1), creature("b", 3, 2), creature("g", 3, 4)];
	const all = [ghoul, beast, man, beast, man, ghoul];
	assert.deepEqual(struck(189, all, 1), ["m", [1, 4]], "Hold Person");
	assert.deepEqual(struck(248, all, 3), ["bb", [1, 4]], "Hold Animal");
	assert.deepEqual(struck(262, all, 3), ["bmb", [1, 4]], "Hold Monster");
	assert.deepEqual(struck(356, all, 1), ["g", [1, 4]], "Halt Undead");
	// Circle of Death: a die for each level of wizard and sorcerer
	const caster = {
		getStat: (stat) => ({ [IE.IE_LEVELMAGE]: 9, [IE.IE_LEVELSORCERER]: 2 })[stat] ?? 0,
	};
	const high = [creature("t", 10), creature("n", 9), creature("f", 4), creature("o", 1)];
	assert.deepEqual(struck(266, high, 10, caster), ["no", [11, 4]]);
	assert.deepEqual(struck(266, high, 10), ["no", [11, 4]], "a trap casts as level 11");
	// hit points, without dice
	const hurt = [
		creature("p", 9, 1, 101),
		creature("q", 9, 1, 100),
		creature("r", 9, 1, 90),
		creature("s", 9, 1, 20),
	];
	assert.deepEqual(struck(277, hurt), ["qr"], "Power Word: Kill");
	assert.deepEqual(struck(364, hurt), ["ps"], "Symbol of Death");
});

test("STRIKELIMIT-1: the explosion sends its effects to those alone, and in other games to everybody", () => {
	const party = ["a", "b", "c", "d"].map((name) => creature(name, 2));
	const hits = (gameType) => {
		const sent = [];
		const ctx = Object.assign(Object.create(Projectile.prototype), {
			type: 41,
			Extension: { APFlags: 0, AFlags: 0, DiceCount: 0, ExplosionRadius: 256, ExplProjIdx: 0 },
			Pos: { x: 0, y: 0 },
			failedIDS: () => false,
			calculateTargetFlag: () => 0,
			processEffects: () => {},
			area: {
				getScriptableByGlobalID: () => null,
				getAllActorsInRadius: () => party,
				addProjectile: (_pro, _pos, target) => sent.push(target),
			},
			services: {
				gameType,
				roll: () => 4,
				getGame: () => ({ gameTime: 0 }),
				getProjectileByIndex: () => ({
					setEffectsCopy() {},
					setCaster() {},
					moveTo() {},
					setTarget() {},
				}),
			},
		});
		ctx.secondaryTarget();
		return sent.join("");
	};
	assert.equal(hits("iwd2"), "ab");
	assert.equal(hits("bg2ee"), "abcd");
});
