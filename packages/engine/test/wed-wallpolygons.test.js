// WallPolygon occlusion law (Polygon.cpp PointBehind) + WED ReadWallPolygons build.
// Synthetic pointBehind pins; real-disc build against AR0602 (GRB_TEST_DATA=1).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { WallPolygon, WF } from "@gemrb-js/formats/core/Polygon.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { wallPolygonFromRecord } from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("WallPolygon.pointBehind: no baseline -> always behind; disabled -> never", () => {
	const wp = new WallPolygon([
		new Point(0, 0),
		new Point(10, 0),
		new Point(10, 10),
		new Point(0, 10),
	]);
	wp.wallFlag = 0; // no BASELINE
	assert.equal(wp.pointBehind(new Point(5, 5)), true);
	wp.setDisabled(true);
	assert.equal(wp.pointBehind(new Point(5, 5)), false);
});

test("WallPolygon.pointBehind: baseline splits left/right", () => {
	const wp = new WallPolygon([
		new Point(0, 0),
		new Point(10, 0),
		new Point(10, 10),
		new Point(0, 10),
	]);
	wp.wallFlag = WF.BASELINE;
	wp.setBaseline(new Point(0, 5), new Point(10, 5));
	// baseline ordered by x (0->10); left() of (base1,base0,point)
	const a = wp.pointBehind(new Point(5, 0));
	const b = wp.pointBehind(new Point(5, 10));
	assert.notEqual(a, b, "opposite sides of the baseline differ");
});

test("WED hover polygons promote their baseline and PST enables animation coverage", () => {
	const record = {
		flags: WF.HOVER | WF.DITHER,
		rect: { x: -2, y: -2, w: 14, h: 14 },
		base0: { x: 0, y: 5 },
		base1: { x: 10, y: 5 },
		points: [
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ x: 10, y: 10 },
			{ x: 0, y: 10 },
		],
	};
	const bg2 = wallPolygonFromRecord(record);
	assert.deepEqual([bg2.BBox.x, bg2.BBox.y, bg2.BBox.w, bg2.BBox.h], [-2, -2, 14, 14]);
	assert.equal(bg2.wallFlag, WF.BASELINE | WF.DITHER);
	assert.notEqual(bg2.pointBehind(new Point(5, 0)), bg2.pointBehind(new Point(5, 10)));
	assert.equal(
		wallPolygonFromRecord(record, true).wallFlag,
		WF.BASELINE | WF.DITHER | WF.COVERANIMS,
	);
});

test("buildWallPolygons: AR0602 yields wall polygons with baselines", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { buildWallPolygons } = await import(
		"@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js"
	);
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = gameFolder("bg2-demo/game/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const { parseWed } = await import("@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js");
	const { extToType } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const bytes = await eng.scheduler.getBytes("AR0602", extToType("wed"));
	const wed = await parseWed({ name: "AR0602", bytes }, { compression: nodeCompression });
	const walls = buildWallPolygons(wed);
	assert.ok(walls.length > 0, "AR0602 has wall polygons");
	assert.ok(walls.every((w) => typeof w.pointBehind === "function"));
});

test("a 4-vertex HOVER polygon keeps its two real vertices (WEDImporter.cpp:306–320)", () => {
	// countVertex = 4 passes upstream's `< 3` test, then the two baseline vertices are read
	// first and the remaining two become the wall. The port used to drop the whole polygon.
	const record = {
		flags: WF.HOVER,
		rect: { x: 0, y: 0, w: 8, h: 8 },
		base0: { x: 1, y: 4 },
		base1: { x: 7, y: 4 },
		points: [
			{ x: 2, y: 2 },
			{ x: 6, y: 6 },
		],
	};
	const wp = wallPolygonFromRecord(record);
	assert.ok(wp, "the polygon is not dropped");
	assert.equal(wp.vertices.length, 2, "two real vertices remain after the baseline");
	assert.equal(wp.wallFlag, WF.BASELINE, "HOVER is stripped, BASELINE promoted");
	assert.notEqual(wp.pointBehind(new Point(4, 0)), wp.pointBehind(new Point(4, 8)));
});
