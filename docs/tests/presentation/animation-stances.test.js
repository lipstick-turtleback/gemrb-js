// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/presentation/animation-stances.md: the stance table
// (CharAnimations.h:31–50), the ONE_FILE block table + cycle formula
// (CharAnimations.cpp:1242,1281) and the compass orientation law (Orientation.h:16–69).
// The Once-stance flag set stays pinned by packages/engine/test/charanimations-load.test.js.

import assert from "node:assert/strict";
import test from "node:test";

import {
	AnimCode,
	CharAnimations,
	IE_ANI,
	MAX_ANIMS,
	Stance,
} from "../../../packages/engine/src/core/CharAnimations.js";
import {
	clampToOrientation,
	getOrient,
	MAX_ORIENT,
	Orient,
	reflectOrientation,
} from "../../../packages/engine/src/core/Orientation.js";
import { Point } from "../../../packages/engine/src/core/Region.js";

test("stance ids are CharAnimations.h:31–50 verbatim, and MAX_ANIMS counts them (CharAnimations.h:29)", () => {
	// The literal oracle table; a renumbering anywhere fails here.
	const table = [
		["ATTACK", 0],
		["AWAKE", 1],
		["CAST", 2],
		["CONJURE", 3],
		["DAMAGE", 4],
		["DIE", 5],
		["HEAD_TURN", 6],
		["READY", 7],
		["SHOOT", 8],
		["TWITCH", 9],
		["WALK", 10],
		["ATTACK_SLASH", 11],
		["ATTACK_BACKSLASH", 12],
		["ATTACK_JAB", 13],
		["EMERGE", 14],
		["HIDE", 15],
		["SLEEP", 16],
		["GET_UP", 17],
		["PST_START", 18],
	];
	for (const [name, id] of table) {
		assert.equal(Stance[name], id, `${name} is ${id}`);
		assert.equal(IE_ANI[name], id, `IE_ANI.${name} is ${id}`);
	}
	assert.equal(MAX_ANIMS, 19);
	assert.equal(table.length, MAX_ANIMS, "every stance fits MAX_ANIMS");
	// IE_ANI_RUN aliases HIDE: PST has no hide cycle (CharAnimations.h:47).
	assert.equal(Stance.RUN, Stance.HIDE);
	assert.equal(Stance.RUN, 15);
});

test("ONE_FILE: cycle = one_file[stance] * 16 + orient, with the oracle's block table (CharAnimations.cpp:1242,1281)", () => {
	// Taken from CharAnimations.cpp:1242 as a literal — this is the vector, not a re-derivation.
	const blocks = [2, 1, 0, 0, 2, 3, 0, 1, 0, 4, 1, 0, 0, 0, 3, 1, 4, 4, 4];
	const oneFile = {
		getAnimType: () => AnimCode.ONE_FILE,
		getAnimationID: () => 0,
	};
	for (let stance = 0; stance < MAX_ANIMS; stance++) {
		// orient 0 gives block*16; the `& 0xff` cast is the ieByte store at :1281.
		const zero = CharAnimations.prototype.getAnimResRef.call(oneFile, stance, 0, {}, 0, 0, {});
		assert.equal(
			zero.cycle,
			(blocks[stance] * 16) & 0xff,
			`stance ${stance} block ${blocks[stance]} at S`,
		);
		const east = CharAnimations.prototype.getAnimResRef.call(
			oneFile,
			stance,
			Orient.E,
			{},
			0,
			0,
			{},
		);
		assert.equal(east.cycle, (blocks[stance] * 16 + 12) & 0xff, `stance ${stance} east +12`);
	}
	// The grouping the page states, read straight off that vector:
	const block = (s) => blocks[s];
	for (const s of [
		Stance.CAST,
		Stance.CONJURE,
		Stance.HEAD_TURN,
		Stance.SHOOT,
		Stance.ATTACK_SLASH,
		Stance.ATTACK_BACKSLASH,
		Stance.ATTACK_JAB,
	]) {
		assert.equal(block(s), 0, `block 0 holds stance ${s}`);
	}
	for (const s of [Stance.AWAKE, Stance.READY, Stance.WALK, Stance.HIDE])
		assert.equal(block(s), 1, `block 1 holds stance ${s}`);
	for (const s of [Stance.ATTACK, Stance.DAMAGE])
		assert.equal(block(s), 2, `block 2 holds stance ${s}`);
	for (const s of [Stance.DIE, Stance.EMERGE])
		assert.equal(block(s), 3, `block 3 holds stance ${s}`);
	for (const s of [Stance.TWITCH, Stance.SLEEP, Stance.GET_UP, Stance.PST_START])
		assert.equal(block(s), 4, `block 4 holds stance ${s}`);
	// The "standing monsters glide on walk art" law: READY and WALK share block 1, so their
	// cycle differs only by the stance entry — both point at the same 16-cycle block.
	assert.equal(block(Stance.READY), block(Stance.WALK));
});

test("compass orientation: S=0 W=4 N=8 E=12 and 16 clockwise sectors (Orientation.h:16–45)", () => {
	const expected = [
		["S", 0],
		["SSW", 1],
		["SW", 2],
		["WSW", 3],
		["W", 4],
		["WNW", 5],
		["NW", 6],
		["NNW", 7],
		["N", 8],
		["NNE", 9],
		["NE", 10],
		["ENE", 11],
		["E", 12],
		["ESE", 13],
		["SE", 14],
		["SSE", 15],
	];
	for (const [name, id] of expected) assert.equal(Orient[name], id, `${name} is ${id}`);
	assert.equal(MAX_ORIENT, 0x10);

	// The four compass points come out of the displacement, not out of a table lookup.
	const from = new Point(0, 0);
	assert.equal(getOrient(from, new Point(0, 10)), Orient.S);
	assert.equal(getOrient(from, new Point(-10, 0)), Orient.W);
	assert.equal(getOrient(from, new Point(0, -10)), Orient.N);
	assert.equal(getOrient(from, new Point(10, 0)), Orient.E);

	// clamp is `& 15`; reflect is `^ 8` (east and west halves mirror each other).
	assert.equal(clampToOrientation(-1), 15);
	assert.equal(clampToOrientation(16), 0);
	assert.equal(clampToOrientation(37), 5);
	// `o ^ 8` flips the sector across the ring's S–N / W–E pairs: S↔N, W↔E, SSW↔NNE.
	assert.equal(reflectOrientation(Orient.S), Orient.N);
	assert.equal(reflectOrientation(Orient.E), Orient.W);
	assert.equal(reflectOrientation(Orient.SSW), Orient.NNE);
	assert.equal(reflectOrientation(Orient.NNW), Orient.SSE);
	// Reflecting twice is the identity, and it never leaves the 16-sector ring.
	for (let o = 0; o < 16; o++) {
		assert.equal(reflectOrientation(reflectOrientation(o)), o);
		assert.ok(reflectOrientation(o) < 16);
	}
});
