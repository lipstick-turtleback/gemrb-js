// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/fog-of-war.md — the parts of the fog law the engine
// suite does not already pin in packages/engine/test/fog.test.js: the closed-form
// ray table (GameData.cpp:1093–1112), the MaxVisibility range cap
// (Map.cpp:3032–3044) and SetVisualRange's strict EA_EVILCUTOFF gate
// (Actions.cpp:3780–3799).
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { Explore, MAX_VISIBILITY } from "../../../packages/engine/src/core/GameData.js";
import { actionLinksBatch } from "../../../packages/engine/src/core/GameScript/ActionLinks.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { SearchmapPoint } from "../../../packages/engine/src/core/Region.js";
import { Scriptable } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "../../../packages/engine/src/core/Searchmap.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** An all-passable area with fog bitmaps and the shared ray table. */
function makeMap(hasFeature = () => false) {
	const tileMap = new TileMap({ XCellCount: 16, YCellCount: 12 });
	const gameData = { Visibility: new Explore(hasFeature) };
	const map = new AreaMap("AR0000", tileMap, { gameData, hasFeature });
	map.tileProps = {
		size: map.fogMapSize(),
		querySearchMap: () => PATH_MAP_FLAGS.PASSABLE,
		paintSearchMap: () => {},
	};
	return map;
}

test("the ray table is 176 endpoints of the (endpoint × i + 15) / 30 law (GameData.cpp:1093–1112)", () => {
	const small = new Explore(() => true); // SMALL_FOG set → no LargeFog shift (:1050)
	small.get();
	assert.equal(small.VisibilityPerimeter, 176, "8 rays × the 22 midpoint-circle rows at r = 30");
	assert.equal(small.LargeFog, 0);
	// AddLOS order (:1104–1111): slot 0 is (x, y) = (30, 0), slot 4 is (y, x) = (0, 30).
	// trunc((30i + 15) / 30) = i and trunc(15 / 30) = 0 for every sample.
	for (let i = 0; i < MAX_VISIBILITY; i++) {
		assert.deepEqual(
			[small.VisibilityMasks[i][0].x, small.VisibilityMasks[i][0].y],
			[i, 0],
			`slot 0, sample ${i}`,
		);
		assert.deepEqual(
			[small.VisibilityMasks[i][4].x, small.VisibilityMasks[i][4].y],
			[0, i],
			`slot 4, sample ${i}`,
		);
	}
	// slot 1 is (-30, 0): C++ int division truncates toward zero, so the first two
	// samples both land on 0 and the rest lag the distance by one.
	const negative = [];
	for (let i = 0; i < MAX_VISIBILITY; i++) negative.push(small.VisibilityMasks[i][1].x);
	assert.deepEqual(
		negative,
		[
			0, 0, -1, -2, -3, -4, -5, -6, -7, -8, -9, -10, -11, -12, -13, -14, -15, -16, -17, -18, -19,
			-20, -21, -22, -23, -24, -25, -26, -27, -28,
		],
		"signed truncation, not floor",
	);
	// LargeFog adds (1, 1) to every offset of every ray (:1106–1109)
	const large = new Explore(() => false);
	large.get();
	assert.equal(large.LargeFog, 1);
	for (let i = 0; i < MAX_VISIBILITY; i++) {
		for (let p = 0; p < large.VisibilityPerimeter; p++) {
			const a = large.VisibilityMasks[i][p];
			const b = small.VisibilityMasks[i][p];
			assert.equal(a.x, b.x + 1);
			assert.equal(a.y, b.y + 1);
			assert.ok(Math.abs(a.x) <= MAX_VISIBILITY + 1 && Math.abs(a.y) <= MAX_VISIBILITY + 1);
		}
	}
});

test("ExploreMapChunk samples at most MaxVisibility cells per ray (Map.cpp:3035–3038)", () => {
	const capped = makeMap();
	const oversized = makeMap();
	const from = new SearchmapPoint(20, 15);
	capped.exploreMapChunk(from, MAX_VISIBILITY, true);
	oversized.exploreMapChunk(from, 9999, true);
	assert.deepEqual(
		oversized.exploredBitmap.data(),
		capped.exploredBitmap.data(),
		"range > 30 is clamped, not honoured",
	);
	assert.notDeepEqual(
		capped.exploredBitmap.data(),
		new Uint8Array(capped.exploredBitmap.getBytes()),
		"the clamp still explored something",
	);
});

test("SetVisualRange enables exploration strictly below EA_EVILCUTOFF (Actions.cpp:3780–3799)", () => {
	const handler = actionLinksBatch.find(([name]) => name === "setvisualrange")?.[1];
	assert.equal(typeof handler, "function", "the action is bound");
	const fogCalls = [];
	const mkSender = (ea) => ({
		Type: ScriptableType.ST_ACTOR,
		stats: {},
		getStat(stat) {
			return stat === IE.IE_EA ? ea : (this.stats[stat] ?? 0);
		},
		setBase(stat, value) {
			this.stats[stat] = value;
		},
		getCurrentArea: () => ({ updateFog: () => fogCalls.push(ea) }),
	});
	for (const [ea, explore] of [
		[IE.EA_EVILCUTOFF - 1, 1],
		[IE.EA_EVILCUTOFF, 0],
	]) {
		const actor = mkSender(ea);
		handler(actor, { int0Parameter: 7 }, {});
		assert.equal(actor.stats[IE.IE_VISUALRANGE], 7, "int0 → IE_VISUALRANGE (:3787)");
		assert.equal(actor.stats[IE.IE_EXPLORE] ?? 0, explore, `EA ${ea} (:3792)`);
	}
	const reset = mkSender(IE.EA_NEUTRAL);
	handler(reset, { int0Parameter: 0 }, {});
	assert.equal(
		reset.stats[IE.IE_VISUALRANGE],
		Scriptable.VOODOO_VISUAL_RANGE,
		"0 resets to the voodoo constant, 28 outside a PST game (Scriptable.cpp:34)",
	);
	assert.deepEqual(fogCalls, [IE.EA_EVILCUTOFF - 1, IE.EA_EVILCUTOFF, IE.EA_NEUTRAL]);
	const before = fogCalls.length;
	handler({ Type: ScriptableType.ST_DOOR }, { int0Parameter: 5 }, {});
	assert.equal(fogCalls.length, before, ":3781–3784 refuses a non-actor before the fog refresh");
});
