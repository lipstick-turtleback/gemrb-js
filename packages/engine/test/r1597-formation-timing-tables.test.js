// SPDX-License-Identifier: GPL-2.0-or-later
// r1597 — two constant/behavior pins audited this round:
// 1. GameControl::GetFormationPoint (GameControl.cpp:137–229) — rotation of the
//    formation table, the line-formation overflow branch, isometric 0.75 truncation,
//    the exclude-radius / blocked arc sweep (NextDest), and the maxStep=4 fallback
//    to origin. (GetFormationPoints plural was pinned r1332; the singular sweep was not.)
// 2. The EffectQueue timing tables (EffectQueue.cpp:246–296, 1299) — full 12-entry
//    equality with upstream fx_prepared/fx_removable/fx_live/fx_triggered/fx_relative/
//    fx_equipped plus the out-of-range behavior.

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION, MAX_TIMING_MODE } from "@gemrb-js/formats/core/Effect.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import {
	delayType,
	isEquipped,
	isLive,
	isRemovable,
	needPrepare,
	TimingType,
	triggeredEffect,
} from "../src/core/EffectQueue.js";
import { GameControl } from "../src/core/GUI/GameControl.js";

test("r1597 timing tables: full 12-entry equality with EffectQueue.cpp:246–296,1299", () => {
	assert.equal(MAX_TIMING_MODE, 12);
	const D = FX_DURATION;
	assert.deepEqual(
		Array.from({ length: 12 }, (_, i) => delayType(i)),
		[
			TimingType.Duration,
			TimingType.Permanent,
			TimingType.Permanent, // 0-2
			TimingType.Delayed,
			TimingType.Delayed,
			TimingType.Delayed,
			TimingType.Delayed,
			TimingType.Delayed, // 3-7
			TimingType.Permanent,
			TimingType.Permanent,
			TimingType.Duration,
			TimingType.Permanent, // 8-11
		],
		"fx_prepared",
	);
	assert.deepEqual(
		Array.from({ length: 12 }, (_, i) => isRemovable(i)),
		[true, true, false, true, true, false, true, true, false, false, true, true],
		"fx_removable",
	);
	assert.deepEqual(
		Array.from({ length: 12 }, (_, i) => isLive(i)),
		[true, true, true, false, false, false, false, false, true, true, true, false],
		"fx_live (:1299)",
	);
	assert.deepEqual(
		Array.from({ length: 12 }, (_, i) => triggeredEffect(i)),
		[
			D.JUST_EXPIRED,
			D.INSTANT_PERMANENT, // 0,1
			D.INSTANT_WHILE_EQUIPPED,
			D.INSTANT_LIMITED, // 2,3
			D.INSTANT_PERMANENT,
			D.PERMANENT_UNSAVED, // 4,5
			D.INSTANT_LIMITED,
			D.JUST_EXPIRED,
			D.PERMANENT_UNSAVED, // 6,7,8
			D.INSTANT_PERMANENT_AFTER_BONUSES,
			D.JUST_EXPIRED, // 9,10
			D.JUST_EXPIRED, // 11
		],
		"fx_triggered",
	);
	assert.deepEqual(
		Array.from({ length: 12 }, (_, i) => needPrepare(i)),
		[true, false, false, true, true, true, false, false, false, false, true, false],
		"fx_relative",
	);
	assert.deepEqual(
		Array.from({ length: 12 }, (_, i) => isEquipped(i)),
		[false, false, true, false, false, true, false, false, true, false, false, false],
		"fx_equipped",
	);
	// out-of-range law: >= MAX_TIMING_MODE (:278–296, :1301)
	assert.equal(delayType(12), TimingType.Invalid);
	assert.equal(isRemovable(12), true);
	assert.equal(isLive(12), false);
	assert.equal(triggeredEffect(12), false);
	assert.equal(needPrepare(12), false);
	assert.equal(isEquipped(12), false);
	assert.equal(delayType(99), TimingType.Invalid);
	// isLive/triggeredEffect mask the low byte; delayType/isRemovable/needPrepare/isEquipped do not
	assert.equal(isLive(D.INSTANT_LIMITED | 0x100), true);
	assert.equal(delayType(D.INSTANT_LIMITED | 0x100), TimingType.Invalid);
});

const FORMATION = Array.from({ length: 10 }, (_, i) => new Point(i * 16, 0));

const mkControl = (area) =>
	new GameControl(new Region(), {
		game: { getCurrentArea: () => area, getFormation: () => 0 },
		getFormation: () => FORMATION,
	});

test("r1597 GetFormationPoint: table rotation + isometric 0.75 truncation (:160–175)", () => {
	const area = { isExplored: () => true, getBlocked: () => 1 }; // PASSABLE
	const gc = mkControl(area);
	const origin = new Point(100, 100);
	// pos=1, angle=0 → a=π/2; formation[1]=(16,0) rotates to (0,16); y trunc(16*0.75)=12
	const dest = gc.getFormationPoint(origin, 1, 0, []);
	assert.deepEqual([dest.x, dest.y], [100, 112]);
});

test("r1597 GetFormationPoint: overflow line formation from the last table point, alternating direction (:166–172)", () => {
	const area = { isExplored: () => true, getBlocked: () => 1 };
	const gc = mkControl(area);
	const origin = new Point(100, 100);
	// pos=10 >= FORMATIONSIZE(10): p=formation[9]=(144,0) → (0,144) → y=108; direction=+1 (even)
	const dest = gc.getFormationPoint(origin, 10, 0, []);
	assert.deepEqual([dest.x, dest.y], [100, 208]);
	const dest11 = gc.getFormationPoint(origin, 11, 0, []);
	assert.deepEqual(
		[dest11.x, dest11.y],
		[100, 208],
		"same base point; only stepVec direction differs",
	);
});

test("r1597 GetFormationPoint: blocked/unpassable dest triggers the arc sweep; all-blocked → maxStep=4 → origin (:193–226)", () => {
	const blocked = { isExplored: () => true, getBlocked: () => 0 }; // nothing passable
	const gc = mkControl(blocked);
	const origin = new Point(100, 100);
	const dest = gc.getFormationPoint(origin, 1, 0, []);
	assert.deepEqual([dest.x, dest.y], [100, 100], "4 sweeps found nothing → fall back to origin");

	// one free spot: only the natural dest is blocked, the swept points are passable
	const natural = new Point(100, 112);
	const mixed = {
		isExplored: () => true,
		getBlocked: (p) => (p.x === natural.x && p.y === natural.y ? 0 : 1),
	};
	const gc2 = mkControl(mixed);
	const dest2 = gc2.getFormationPoint(origin, 1, 0, []);
	assert.notDeepEqual([dest2.x, dest2.y], [100, 112], "swept away from the blocked natural point");
	assert.ok(dest2.x !== natural.x || dest2.y !== natural.y);
});

test("r1597 GetFormationPoint: exclude-radius collision sweeps to a free point (:193–199)", () => {
	const area = { isExplored: () => true, getBlocked: () => 1 };
	const gc = mkControl(area);
	const origin = new Point(100, 100);
	const natural = gc.getFormationPoint(origin, 1, 0, []);
	const dest = gc.getFormationPoint(origin, 1, 0, [natural]);
	assert.notDeepEqual([dest.x, dest.y], [natural.x, natural.y], "occupied point skipped");
	const dx = dest.x - natural.x;
	const dy = dest.y - natural.y;
	assert.ok(dx * dx + dy * dy > 18 * 18, "swept outside the 18px exclude radius");
});
