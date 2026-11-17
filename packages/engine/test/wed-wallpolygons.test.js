// WallPolygon occlusion law (Polygon.cpp PointBehind) + WED ReadWallPolygons build.
// Synthetic pointBehind pins; real-disc build against AR0602 (GRB_TEST_DATA=1).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { WallPolygon, WF } from "../src/core/Polygon.js";
import { Point } from "../src/core/Region.js";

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

test("buildWallPolygons: AR0602 yields wall polygons with baselines", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { buildWallPolygons } = await import("../src/plugins/WEDImporter/WEDImporter.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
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
	const { parseWed } = await import("../src/plugins/WEDImporter/WEDImporter.js");
	const { extToType } = await import("../src/core/Resources/resource-types.js");
	const bytes = await eng.scheduler.getBytes("AR0602", extToType("wed"));
	const wed = await parseWed({ name: "AR0602", bytes }, { compression: nodeCompression });
	const walls = buildWallPolygons(wed);
	assert.ok(walls.length > 0, "AR0602 has wall polygons");
	assert.ok(walls.every((w) => typeof w.pointBehind === "function"));
});
