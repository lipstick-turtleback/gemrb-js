// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/rest-encounters.md §"Encounter decision and state transitions" —
// the interrupt roll's chance arithmetic with literals, and the three script actions that rewrite
// the chance at runtime. Oracle: `RAND(0, 99) < chance` and the zero-field gate
// (Map.cpp:2946–2957), SetRestEncounterProbabilityDay/Night (Actions.cpp:4855–4866),
// SetRestEncounterChance (Actions.cpp:4868–4874). Port: core/Map.js:1757–1769,
// core/GameScript/ActionLinks.js:3431–3438,4347–4361.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { actionLinksBatch } from "../../../packages/engine/src/core/GameScript/ActionLinks.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";

const HEADER = (over = {}) => ({
	creatureNum: 2,
	maximum: 3,
	enabled: 1,
	difficulty: 3,
	dayChance: 30,
	nightChance: 80,
	creatureRefs: ["POWER2", "MISSING"],
	strrefs: [410, 411],
	randomWalkDistance: 22,
	...over,
});

function fixture({ header = HEADER(), draws = [] } = {}) {
	const remaining = [...draws];
	const rand = () => {
		assert.ok(remaining.length, "the roll drew past the scripted sequence");
		return remaining.shift();
	};
	const messages = [];
	const placements = [];
	const advances = [];
	const game = new Game({ guiScriptEngine: { runFunction: () => null } });
	game.changeSong = () => {};
	game.pcs.push({
		getXPLevel: () => 1,
		getStat: () => 0,
		heal() {},
		resetCommentTime() {},
		getConHealAmount: () => 0,
	});
	const advance = game.advanceTime.bind(game);
	game.advanceTime = (ticks) => {
		advances.push(ticks);
		advance(ticks);
	};
	const map = new AreaMap("AR0001", new TileMap({ XCellCount: 4, YCellCount: 4 }), {
		restHeader: header,
		rand,
		gameData: { getCreature: (ref) => (ref === "POWER2" ? { power: 1 } : null) },
		displaymsg: { displayStringRef: (strref) => messages.push(strref) },
		hasFeature: () => false,
	});
	map.spawnCreature = (pos, ref, radius, walk, budget) => {
		placements.push(ref);
		if (budget) {
			budget.count++;
			budget.difficulty--;
		}
		return 1;
	};
	const run = (day) => map.checkRestInterruptsAndPassTime({ x: 4, y: 4 }, 8, day, game);
	return { run, map, game, messages, placements, advances, remaining };
}

test("a zero chance still consumes one draw and advances eight hours in one call (Map.cpp:2952–2957)", () => {
	const f = fixture({ header: HEADER({ dayChance: 0 }), draws: [0] });
	assert.equal(f.run(true), 0, "no interrupt");
	assert.deepEqual(f.remaining, [], "the chance roll happened exactly once");
	assert.deepEqual(f.advances, [8 * f.game.time.hour_size], "one advance of H hours");
	assert.deepEqual(f.messages, [], "no slot was drawn, so nothing was announced");
	assert.deepEqual(f.placements, []);
});

test("the gate is `draw < chance`: 29 passes 30, and 30 does not (Map.cpp:2953)", () => {
	const pass = fixture({ header: HEADER({ dayChance: 30 }), draws: [29, 0] });
	assert.equal(pass.run(true), 8, "29 < 30, slot 0 (POWER2) placed, nothing left to sleep");
	assert.deepEqual(pass.messages, [410], "the paired strref of slot 0");
	assert.equal(pass.placements.length, 3, "budget 3, one power per creature");

	const fail = fixture({ header: HEADER({ dayChance: 30 }), draws: [30] });
	assert.equal(fail.run(true), 0, "30 is not < 30");
	assert.deepEqual(fail.remaining, [], "the failed gate consumed the only draw");
	assert.deepEqual(fail.messages, []);
});

test("chance 100 always interrupts, even on the top of the 0–99 range (Map.cpp:2953)", () => {
	const f = fixture({ header: HEADER({ nightChance: 100 }), draws: [99, 0] });
	assert.equal(f.run(false), 8, "99 < 100, so the night chance interrupts");
	assert.deepEqual(f.messages, [410]);
});

test("the two probability actions rewrite one chance each and SetRestEncounterChance rewrites both (Actions.cpp:4855–4874)", () => {
	const f = fixture({ header: HEADER({ dayChance: 30, nightChance: 80 }) });
	const handlers = new Map(actionLinksBatch);
	const sender = { getCurrentArea: () => f.map };

	handlers.get("setrestencounterprobabilityday")(sender, { int0Parameter: 0 });
	assert.equal(f.map.restHeader.dayChance, 0, "day chance replaced");
	assert.equal(f.map.restHeader.nightChance, 80, "night chance untouched");

	handlers.get("setrestencounterprobabilitynight")(sender, { int0Parameter: 100 });
	assert.equal(f.map.restHeader.nightChance, 100, "night chance replaced");

	handlers.get("setrestencounterchance")(sender, { int0Parameter: 45, int1Parameter: 5 });
	assert.equal(f.map.restHeader.dayChance, 45, "both chances from one action");
	assert.equal(f.map.restHeader.nightChance, 5);

	// The word cast: Actions.cpp stores `(ieWord) parameters->int0Parameter`.
	handlers.get("setrestencounterchance")(sender, {
		int0Parameter: 0x1_0040,
		int1Parameter: 0x2_0001,
	});
	assert.equal(f.map.restHeader.dayChance, 0x40, "high half dropped by the (ieWord) cast");
	assert.equal(f.map.restHeader.nightChance, 0x0001);

	// A script that zeroes the chance disables the interruption without touching the three gates.
	handlers.get("setrestencounterprobabilityday")(sender, { int0Parameter: 0 });
	const run = fixture({ header: f.map.restHeader, draws: [0] });
	assert.equal(run.run(true), 0, "the rewritten chance is what the roll reads");
	assert.deepEqual(run.messages, []);
});
