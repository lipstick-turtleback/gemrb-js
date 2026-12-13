// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/rest-encounters.md §"Enhanced Edition extension" — "the GemRB loop
// never reads these masks … it draws a uniform slot even if the weight bytes are present". The
// weights live at block +174..183 and the flag word at +172 (NearInfinity's RestSpawn); GemRB's
// reader stops at NightChance (+170) and the loop's slot draw is `RAND(0, CreatureNum - 1)`
// (Map.cpp:2967, 2989). This file runs the loop on a record whose weight bytes are set.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";
import {
	parseAre,
	parseAreEntities,
} from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";

const R = 320;
const STRIDE = 228;

/** An ARE whose only content is the rest block; `weights` fills +174..183, `flags` +172. */
function restHeader({ weights = [], flags = 0, creatureNum = 2, dayChance = 100 } = {}) {
	const bytes = new Uint8Array(R + STRIDE);
	bytes.set(new TextEncoder().encode("AREAV1.0"), 0);
	const view = new DataView(bytes.buffer);
	view.setUint32(0xc0, R, true);
	for (let i = 0; i < 10; i++) view.setUint32(R + 32 + 4 * i, 410 + i, true);
	bytes.set(new TextEncoder().encode("SPAWN1"), R + 72);
	bytes.set(new TextEncoder().encode("SPAWN2"), R + 80);
	view.setUint16(R + 0x98, creatureNum, true);
	view.setUint16(R + 0xa4, 1, true); // Maximum
	view.setUint16(R + 0xa6, 1, true); // Enabled
	view.setUint16(R + 0xa8, dayChance, true);
	view.setUint16(R + 0xac, flags, true);
	for (let i = 0; i < 10; i++) bytes[R + 0xae + i] = weights[i] ?? 0;
	return parseAreEntities(bytes, parseAre({ name: "AR0001", bytes })).restHeader;
}

/** Runs the loop with a scripted RNG and one creature present for each slot. */
function run(header) {
	const calls = [];
	const placements = [];
	const game = new Game({ guiScriptEngine: { runFunction: () => null } });
	game.changeSong = () => {};
	for (let i = 0; i < 2; i++) {
		game.pcs.push({
			getXPLevel: () => 1,
			getStat: () => 0,
			resetCommentTime() {},
			getConHealAmount: () => 0,
			heal() {},
		});
	}
	const map = new AreaMap("AR0001", new TileMap({ XCellCount: 4, YCellCount: 4 }), {
		restHeader: header,
		rand: (low, high) => {
			calls.push([low, high]);
			return low; // always slot 0, always below the chance
		},
		gameData: { getCreature: (ref) => ({ ref, getStat: () => 1 }) },
		displaymsg: { displayStringRef() {} },
		hasFeature: () => false,
	});
	map.spawnCreature = (pos, ref, radius, walk, budget) => {
		placements.push(ref);
		if (budget) {
			budget.count++;
			budget.difficulty -= 1;
		}
		return 1;
	};
	const left = map.checkRestInterruptsAndPassTime({ x: 1, y: 1 }, 8, true, game);
	return { calls, placements, left };
}

test("the parsed block carries no weight or flag field (the reader stops at NightChance)", () => {
	const header = restHeader({ weights: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], flags: 0x0400 });
	assert.deepEqual(Object.keys(header).sort(), [
		"creatureNum",
		"creatureRefs",
		"dayChance",
		"difficulty",
		"duration",
		"enabled",
		"followDistance",
		"maximum",
		"nightChance",
		"randomWalkDistance",
		"strrefs",
	]);
	assert.equal(header.dayChance, 100);
});

test("the slot draw is uniform over 0..CreatureNum−1 whatever the weight bytes hold", () => {
	const shapes = [
		restHeader({ weights: [] }),
		restHeader({ weights: [255, 255, 255, 255, 255, 255, 255, 255, 255, 255], flags: 0x0420 }),
		restHeader({ weights: [0, 0, 0, 0, 0, 0, 0, 0, 0, 255] }),
	];
	for (const header of shapes) {
		const { calls, placements, left } = run(header);
		assert.deepEqual(
			calls,
			[
				[0, 99],
				[0, 1],
			],
			"one chance roll (Map.cpp:2953) then a uniform slot draw (:2967)",
		);
		assert.equal(left, 8);
		assert.deepEqual(placements, ["SPAWN1"], "slot 0 is SPAWN1; no weighted pick");
	}
});

test("CreatureNum narrows the draw range, still without a weight fallback", () => {
	const header = restHeader({ creatureNum: 1, weights: [0, 255, 0, 0, 0, 0, 0, 0, 0, 0] });
	assert.deepEqual(run(header).calls, [
		[0, 99],
		[0, 0],
	]);
});
