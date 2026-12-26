// r1386 — Actor::Damage's difficulty adjustment (Actor.cpp:4363) is
// `damage += (damage * adjustmentPercent) / 100` on SIGNED ints: the product
// wraps as int32 (Math.imul) and the division truncates toward zero.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

function mkTarget(pct) {
	const t = new Actor({
		damageModActor: () => true,
		difficultyDamageMod: pct,
		noExtraDifficultyDmg: 0,
	});
	t.maximumValues[IE.IE_HITPOINTS] = 0; // lift the 32767 clamp so the raw delta is observable
	t.Modified[IE.IE_HITPOINTS] = 0x7fffffff;
	t.Modified[IE.IE_MAXHITPOINTS] = 0x7fffffff;
	t.Modified[IE.IE_EA] = 200; // enemy: EA > EA_GOODCUTOFF
	return t;
}

test("r1386 difficulty mod wraps the product as signed int32 (Actor.cpp:4363)", () => {
	const t = mkTarget(100);
	// C++ int: 0x08000000 * 100 = 13421772800, mod 2^32 = 536870912, /100 trunc = 5368709
	// -> dmg = 0x08000000 + 5368709 = 139586437
	t.damage(0x08000000, 0, t, 0, 0, 0, 0);
	assert.equal(
		0x7fffffff - t.Modified[IE.IE_HITPOINTS],
		139586437,
		"int32-wrapped product, not 134217728+134217728",
	);
});

test("r1386 difficulty mod normal range unchanged", () => {
	const t = mkTarget(150);
	t.damage(1000, 0, t, 0, 0, 0, 0);
	assert.equal(0x7fffffff - t.Modified[IE.IE_HITPOINTS], 2500); // 1000 * 150 / 100 = 1500
});

test("r1386 negative percent truncates toward zero, not floor", () => {
	const t = mkTarget(-50);
	// C++: 1000 * -50 = -50000, /100 = -500 exactly; use a non-divisible case: 999 * -50 = -49950 /100 = -499 (trunc)
	t.damage(999, 0, t, 0, 0, 0, 0);
	assert.equal(0x7fffffff - t.Modified[IE.IE_HITPOINTS], 999 - 499);
});
