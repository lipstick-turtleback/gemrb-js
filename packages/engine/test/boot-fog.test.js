// SPDX-License-Identifier: GPL-2.0-or-later
// Boot fog-of-war pins: Map.updateFog explores around exploring actors
// (Map.cpp:3086–3118) and FogRenderer.drawFog fills unexplored cells opaque and
// explored-but-not-visible cells translucent (FogRenderer.cpp:46–108).

import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { Bitmap } from "../src/core/Bitmap.js";
import {
	CELL_SIZE,
	FogMapData,
	FogRenderer,
	OPAQUE_FOG,
	TRANSPARENT_FOG,
} from "../src/core/FogRenderer.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

test("updateFog explores around the party, far tiles stay unexplored (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18, con: 16 },
	});
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	assert.equal(pc.getStat(IE.IE_EXPLORE), 1, "PCs explore");
	assert.ok(map.exploredBitmap && map.visibleBitmap, "fog masks exist");
	for (let t = 0; t < 30; t++) {
		clock += 66;
		eng.game.updateScripts();
		eng.timer.update();
	}
	assert.ok(map.isVisible(pc.Pos), "PC position visible");
	assert.ok(map.isExplored(pc.Pos), "PC position explored");
	assert.ok(!map.isExplored({ x: 1000, y: 1000 }), "far tile unexplored");
	const exploredCount = map.exploredBitmap.data().reduce((a, b) => a + (b ? 1 : 0), 0);
	assert.ok(exploredCount > 0, "explored mask populated");
});

test("importArea loads area animations height-ordered (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	assert.ok(map.animations.length >= 30, "AR0602 area animations loaded");
	const bubbles = map.animations.filter((a) => a.BAM === "BUBBLES2");
	assert.ok(bubbles.length >= 10, "water bubble animations present");
	assert.ok(
		bubbles.every((a) => a.getHeight() === -9999),
		"Background flag → ANI_PRI_BACKGROUND",
	);
	assert.ok(
		map.animations.some((a) => a.BAM === "FLAME2S"),
		"torch flame animations present",
	);
	// height-ordered insertion (Map.AddAnimation)
	const heights = map.animations.map((a) => a.getHeight());
	assert.deepEqual(
		heights,
		[...heights].sort((a, b) => a - b),
		"animations height-ordered",
	);
});

test("FogRenderer.drawFog: unexplored opaque, shrouded translucent, visible clear", () => {
	const fogSize = { w: 4, h: 1 };
	const explored = new Bitmap(fogSize);
	const visible = new Bitmap(fogSize);
	explored.setPoint({ x: 0, y: 0 }, true);
	explored.setPoint({ x: 1, y: 0 }, true);
	visible.setPoint({ x: 0, y: 0 }, true); // cell 1 explored but not visible
	const fills = [];
	const renderer = new (class extends FogRenderer {
		fillFog(p, n, flags) {
			fills.push({ x: p.x, y: p.y, n, flags });
		}
	})();
	const vp = { origin: { x: 0, y: 0 }, maximum: () => ({ x: 4 * CELL_SIZE, y: CELL_SIZE }) };
	renderer.drawFog(new FogMapData(explored, visible, vp, { w: 128, h: 32 }, fogSize, 0));
	const opaque = fills.filter((f) => f.flags === OPAQUE_FOG);
	const shrouded = fills.filter((f) => f.flags === TRANSPARENT_FOG);
	// GemRB fills the run AND the per-cell edge fallbacks (FogRenderer.cpp:153–157
	// DrawVisibleCell, :127–130 DrawExploredCell): cell 0 is visible but has an
	// unexplored/unvisible neighbour, so its edge is fogged too.
	assert.deepEqual(
		shrouded.map((f) => [f.x, f.n]),
		[
			[0, 1],
			[CELL_SIZE, 1],
		],
		"visible-edge fill at cell 0 + shrouded run at cell 1",
	);
	assert.deepEqual(
		opaque.map((f) => [f.x, f.n]),
		[
			[0, 1],
			[CELL_SIZE, 1],
			[2 * CELL_SIZE, 2],
		],
		"explored-edge fills at cells 0-1 + opaque run at cells 2-3",
	);
});
