// r1388 — signed int*int products wrap as int32 (Math.imul) before the division:
// Interface::Roll's dice>100 average (Interface.cpp:2259, RNG.js roll + the
// StatTriggerLinks rollBones mirror), Game::RestPartyInternal's heal
// (Game.cpp:1865, Math.imul applied in Game.js), GetHPPercent
// (GSUtils.cpp:136).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { roll } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { getHPPercent } from "../src/core/GameScript/GSUtils.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("r1388 Roll dice>100 average wraps int32 (Interface.cpp:2259)", () => {
	// 0x40000000 * 8 = 0x200000000 -> int32 wrap = 0 -> /2 = 0 -> result = add = 5
	assert.equal(roll(0x40000000, 8, 5), 5, "int32-wrapped product, not 4294967301");
});

test("r1388 Roll dice>100 normal range unchanged", () => {
	assert.equal(roll(101, 6, 2), 2 + Math.trunc((101 * 6) / 2)); // 305
	assert.equal(roll(1, 6, 0) >= 1 && roll(1, 6, 0) <= 6, true);
	assert.equal(roll(0, 6, 7), 7, "dice<1 guard");
});

test("r1388 GetHPPercent product wraps int32 (GSUtils.cpp:136)", () => {
	const actor = new Actor({});
	actor.BaseStats[IE.IE_MAXHITPOINTS] = 1;
	actor.Modified[IE.IE_MAXHITPOINTS] = 1;
	actor.BaseStats[IE.IE_HITPOINTS] = 0x40000000; // as int = 1073741824
	actor.Modified[IE.IE_HITPOINTS] = 0x40000000;
	// int: hp2=1073741824, *100 wraps int32 to 0, /1 = 0
	assert.equal(getHPPercent(actor), 0, "int32-wrapped product, not 107374182400");
});

test("r1388 GetHPPercent normal range unchanged", () => {
	const actor = new Actor({});
	actor.BaseStats[IE.IE_MAXHITPOINTS] = 200;
	actor.Modified[IE.IE_MAXHITPOINTS] = 200;
	actor.BaseStats[IE.IE_HITPOINTS] = 50;
	actor.Modified[IE.IE_HITPOINTS] = 50;
	assert.equal(getHPPercent(actor), 25);
});
