// SPDX-License-Identifier: GPL-2.0-or-later
// The shared engine must run on the running game's own clock, not on BG2's (AGENTS.md rule 15).
//
// `gametime.2da` gives a game its round, turn, attack round and fade lengths. The boot reads that
// file from the game's own resources (Interface.cpp:896–917), so a game whose table differs from
// BG2's — IWD2 and PST:EE vendor none at all — must not inherit BG2's numbers through a default.
// The one live leak was the area animation, which kept whatever struct it was built with
// (AreaAnimation.cpp:46–49) and was built with nothing.

import assert from "node:assert/strict";
import test from "node:test";
import { TimeStruct } from "../src/core/Core.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";

/** A game time struct with numbers no shipped table has, so a fallback cannot copy them by luck. */
function oddClock() {
	const time = new TimeStruct();
	time.round_sec = 7;
	time.turn_sec = 71;
	time.attack_round_size = 111;
	time.fade_reset = 151;
	time.fade_default = 21;
	return time;
}

/** An area whose only content is one animation `animations` records. */
function areaWithAnimation() {
	const entities = {
		actors: [],
		infoPoints: [],
		doors: [],
		containers: [],
		animations: [
			{
				name: "Churn",
				bamResRef: "CHURN",
				paletteRef: "",
				pos: { x: 120, y: 240 },
				appearance: 0,
				sequence: 0,
				frame: 0,
				flags: 0,
				height: 0,
				transparency: 0,
				startFrameRange: 0,
			},
		],
		entrances: [],
		variables: [],
		notes: [],
		regions: [],
		spawns: [],
		ambients: [],
	};
	const header = { lastSave: 0, areaType: 1, wedResRef: "SYN" };
	return { name: "SYN0001", header, entities };
}

test("an imported area's animation keeps the game's own clock, not BG2's", () => {
	const clock = oddClock();
	const map = importArea(areaWithAnimation(), { mapServices: { timeStruct: clock } });
	assert.equal(map.animations.length, 1);
	const [animation] = map.animations;
	// The struct itself, so a later part of the game that reads the animation's clock sees
	// exactly what the boot read from the game's `gametime.2da`.
	assert.equal(animation.timeStruct, clock, "the animation carries the booted struct itself");
	assert.equal(animation.timeStruct.round_sec, 7);
	assert.equal(animation.timeStruct.turn_sec, 71);
	assert.equal(animation.timeStruct.attack_round_size, 111);
});

test("with no clock handed in, the animation still gets a fresh BG2 struct rather than nothing", () => {
	// A harness that mounts an area without a game (tests, tools) must not crash; the fallback
	// stays, it is simply no longer the path a booted game takes.
	const map = importArea(areaWithAnimation(), { mapServices: {} });
	const [animation] = map.animations;
	assert.ok(animation.timeStruct, "an animation always has a clock");
	assert.equal(typeof animation.timeStruct.round_sec, "number");
	assert.notEqual(animation.timeStruct.round_sec, 7, "the odd clock was not handed in");
});

test("the same area read twice does not share one clock between its animations", () => {
	// AreaAnimation.cpp:46–49 copies the struct it is given. Two imports with two different
	// games' clocks must not end up pointing at the first one.
	const first = oddClock();
	const second = oddClock();
	second.round_sec = 9;
	const a = importArea(areaWithAnimation(), { mapServices: { timeStruct: first } });
	const b = importArea(areaWithAnimation(), { mapServices: { timeStruct: second } });
	assert.equal(a.animations[0].timeStruct.round_sec, 7);
	assert.equal(b.animations[0].timeStruct.round_sec, 9);
});
