// r1458 — RNG-law drift fixes: engine randomness goes through the engine RNG
// (core->Roll / RAND), never Math.random.
//  - Actor::GetVerbalConstant(start,count) picks with RAND(0,count-1) (Actor.cpp:3575);
//    the port now rolls via services.roll ?? coreRoll.
//  - ARE RandStart area animations: frame = RAND(0, startFrameRange-1) at import and
//    startFrameRange cleared (AREImporter.cpp:1205–1209); the port now applies that in
//    importArea through the roll dep (was a lazy Math.random helper).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { AreaAnimationFlags } from "../src/core/AreaAnimation.js";
import { Actor } from "../src/index.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";

test("r1458 GetVerbalConstant range pick uses the roll seam, not Math.random (Actor.cpp:3575)", () => {
	const a = new Actor({
		roll: (dice, sides, add) => {
			assert.equal(dice, 1);
			return sides + add; // always the max → index+count-1 of the valid run
		},
	});
	a.StrRefs = [];
	a.StrRefs[9] = 500;
	a.StrRefs[10] = 501;
	// count=2, both valid → RAND(0,1); forced max → picks index 10 → 501
	assert.equal(a.getVerbalConstant(9, 2), 501);
	// gap at 11: count=5 → valid run n=2 → still 501
	a.StrRefs[11] = -1;
	assert.equal(a.getVerbalConstant(9, 5), 501);
	// forced min → picks index 9 → 500
	const b = new Actor({ roll: () => 0 });
	b.StrRefs = [...a.StrRefs];
	assert.equal(b.getVerbalConstant(9, 2), 500);
});

const mkAreaRecord = (anim) => ({
	name: "ARTEST",
	header: {
		areaType: 0,
		songs: [],
		wedResRef: "TESTWED",
	},
	entities: {
		animations: [anim],
		actors: [],
		doors: [],
		containers: [],
		regions: [],
		entrances: [],
		variables: [],
		notes: [],
		spawns: [],
	},
});

test("r1458 ARE import RandStart replaces frame with RAND(0,range-1) and clears range (AREImporter.cpp:1205–1209)", () => {
	const rolls = [];
	const roll = (dice, sides, add) => {
		rolls.push([dice, sides, add]);
		return 7; // RAND(0, 9) → 7
	};
	const rec = mkAreaRecord({
		name: "a1",
		pos: { x: 0, y: 0 },
		bamResRef: "TESTBAM",
		appearance: 0,
		sequence: 0,
		frame: 3,
		flags: AreaAnimationFlags.RandStart,
		height: 0,
		transparency: 0,
		startFrameRange: 10,
		startChance: 100,
		skipCycle: 0,
		paletteRef: "",
	});
	const map = importArea(rec, { roll, hasFeature: () => false, gameData: null, game: null });
	assert.equal(map.animations.length, 1);
	const anim = map.animations[0];
	assert.deepEqual(rolls, [[1, 10, -1]], "RAND(0, range-1) = Roll(1, range, -1)");
	assert.equal(anim.frame, 7, "frame replaced by the roll, not offset");
	assert.equal(anim.startFrameRange, 0, "cleared (never resaved)");
});

test("r1458 ARE import without RandStart keeps frame and clears range", () => {
	let called = 0;
	const roll = () => {
		called++;
		return 0;
	};
	const rec = mkAreaRecord({
		name: "a1",
		pos: { x: 0, y: 0 },
		bamResRef: "TESTBAM",
		appearance: 0,
		sequence: 0,
		frame: 3,
		flags: 0,
		height: 0,
		transparency: 0,
		startFrameRange: 10,
		startChance: 100,
		skipCycle: 0,
		paletteRef: "",
	});
	const map = importArea(rec, { roll, hasFeature: () => false, gameData: null, game: null });
	assert.equal(called, 0, "no roll without RandStart");
	assert.equal(map.animations[0].frame, 3);
	assert.equal(map.animations[0].startFrameRange, 0);
});
