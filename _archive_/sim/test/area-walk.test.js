// M2 integration: the exact wiring of the apps/web walk sim, driven
// headlessly against the REAL BG2 demo searchmap (AR0601SR). Synthetic
// mazes in movable.test.js pin DoStep pacing; this pins the *composition* —
// core parseSearchmap → sim Searchmap → AreaMap → Game.addMap → PC spawn →
// walkTo → advanceTicks — over the engine's actual nav data. Gated like the
// other real-disc checks (GRB_TEST_DATA=1).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createGameSources, parseSearchmap, TYPE_BY_EXT } from "@grb/core";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

import { AreaMap, createRng, Game, Movable, Scriptable, Searchmap, TYPE } from "../src/index.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

/** First PASSABLE cell near (x, y) — same spiral the viewer uses. */
function nearestPassable(sm, x, y) {
	const { cx, cy } = sm.cellFromPixels(x, y);
	for (let r = 0; r < 64; r++) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
				if (sm.inBounds(cx + dx, cy + dy) && sm.cellFlags(cx + dx, cy + dy) & 1) {
					return { x: (cx + dx) * 16 + 8, y: (cy + dy) * 12 + 6 };
				}
			}
		}
	}
	return null;
}

test("AR0601: viewer-style wiring walks the PC across the real searchmap", { skip }, async () => {
	const gamePath = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const { scheduler } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const parsed = parseSearchmap({
		name: "AR0601SR",
		bytes: await scheduler.getBytes("AR0601SR", TYPE_BY_EXT.bmp),
	});
	assert.equal(parsed.width, 160);
	assert.equal(parsed.height, 160);

	// --- startSim() mirror ---
	const grid = new Searchmap(parsed);
	const game = new Game({ rng: createRng(0xc0ffee) });
	const map = new AreaMap({ id: "AR0601", searchmap: grid });
	game.addMap(map);
	const pc = new Scriptable({ type: TYPE.ACTOR, scriptName: "pc" });
	pc.isPC = true;
	pc.pos = nearestPassable(grid, 160 * 16 * 0.5, 160 * 12 * 0.5); // map center
	pc.oldPos = { ...pc.pos };
	pc.movementRate = 15;
	pc.circleSize = 1;
	pc.movable = new Movable({ actor: pc, map });
	map.addActor(pc, game); // stamps the searchmap

	// --- a click: walkTo a passable target ~150 px away, then tick ---
	const target = nearestPassable(grid, pc.pos.x + 150, pc.pos.y);
	assert.ok(target, "AR0601 center region should have walkable ground 150 px east");
	assert.ok(pc.movable.walkTo(target), "A* must find a path on the real grid");
	const start = { ...pc.pos };
	game.advanceTicks(50); // 5 s wall — ~56 px at BG2 rate 15

	const moved = Math.hypot(pc.pos.x - start.x, pc.pos.y - start.y);
	assert.ok(moved > 30, `PC should have covered ground, moved ${moved.toFixed(1)} px`);
	const remaining = Math.hypot(target.x - pc.pos.x, target.y - pc.pos.y);
	assert.ok(
		remaining < Math.hypot(target.x - start.x, target.y - start.y),
		"net progress toward target",
	);

	// Determinism: the same script run twice lands byte-identical.
	const grid2 = new Searchmap(parsed);
	const game2 = new Game({ rng: createRng(0xc0ffee) });
	const map2 = new AreaMap({ id: "AR0601", searchmap: grid2 });
	game2.addMap(map2);
	const pc2 = new Scriptable({ type: TYPE.ACTOR, scriptName: "pc" });
	pc2.isPC = true;
	pc2.pos = { ...pc.pos }; // identical state: start from run 1's stop point
	pc2.oldPos = { ...pc.pos };
	pc2.movementRate = 15;
	pc2.circleSize = 1;
	pc2.movable = new Movable({ actor: pc2, map: map2 });
	map2.addActor(pc2, game2);
	pc2.movable.walkTo(target);
	game2.advanceTicks(50);
	assert.deepEqual(pc2.pos, pc.pos, "same seed + same ticks ⇒ identical position");
});
