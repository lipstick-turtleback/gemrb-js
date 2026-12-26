// SPDX-License-Identifier: GPL-2.0-or-later
// Pins GameControl's debug helpers: DebugPaint (GameControl.cpp:1501–1521) converts the
// game point to a searchmap tile before touching tile props; DumpActorInfo (:842–873)
// prints the padded animation labels with 0x-prefixed hex.

import assert from "node:assert/strict";
import test from "node:test";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { ActorDump, GameControl } from "../src/core/GUI/GameControl.js";
import { TileProperty } from "../src/core/TileProps.js";

test("DebugPaint: samples and paints at the searchmap tile, picking the shown map", () => {
	const calls = [];
	const gc = new GameControl();
	gc.currentArea = () => ({
		tileProps: {
			queryTileProp: (tile, prop) => {
				calls.push(["query", tile, prop]);
				return 9;
			},
			setTileProp: (tile, prop, value) => calls.push(["set", tile, prop, value]),
		},
	});
	const saved = GameControl.DebugFlags;
	try {
		GameControl.DebugFlags = 0x40; // DEBUG_SHOW_MATERIALMAP
		gc.debugPaint(new Point(40, 50), true);
		gc.debugPaint(new Point(40, 50), false);
		const tile = new SearchmapPoint(new Point(40, 50));
		assert.deepEqual(calls, [
			["query", tile, TileProperty.MATERIAL],
			["set", tile, TileProperty.MATERIAL, 9],
		]);
		assert.equal(GameControl.DebugPropVal, 9);

		calls.length = 0;
		GameControl.DebugFlags = 0;
		gc.debugPaint(new Point(1, 1), true);
		assert.equal(calls.length, 0, "no debug map shown: nothing happens");
	} finally {
		GameControl.DebugFlags = saved;
		GameControl.DebugPropVal = 0;
	}
});

test("DumpActorInfo: animation dump uses width-10 labels and hex values", () => {
	toggleLogging(true);
	const logs = [];
	addLogWriter({
		writeLogMessage: (m) => logs.push(typeof m === "string" ? m : (m.message ?? "")),
		flush: () => {},
	});
	const gc = new GameControl();
	gc.gameMousePos = () => new Point(5, 5);
	const actor = {
		getAnims: () => ({ getAnimationID: () => 0x6001, getBloodColor: () => 12, getFlags: () => 0 }),
	};
	gc.dumpActorInfo(ActorDump.Anims, {
		getActorByGlobalID: () => null,
		getActorAt: () => actor,
	});
	assert.ok(logs.includes("Anim ID   : 0x6001"), logs.join("|"));
	assert.ok(logs.includes("BloodColor: 12"));
	assert.ok(logs.includes("Flags     : 0x0"));
});
