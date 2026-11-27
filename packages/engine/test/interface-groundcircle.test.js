// LoadSprites ground-circle block (Interface.cpp:1226–1243): empty refs stay
// inert, a bad cycle count throws, six frames land in GroundCircles[size][i]
// with VideoDriver::SpriteScaleDown applied when scaled.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { getGroundCircle, loadSprites, setGroundCircle } from "../src/core/Interface.js";
import { setVideoDriver } from "../src/core/Video/Video.js";

test("empty GroundCircleBam stays inert (:1228)", () => {
	loadSprites({
		cursorResref: "cursors",
		bamFactory: () => ({ getCycleCount: () => 46, getFrame: (_f, i) => ({ i }) }),
	});
	assert.equal(getGroundCircle(0, 0), null);
});

test("a circle anim with a wrong cycle count throws (:1230–1234)", () => {
	setGroundCircle(1, "circ1", 0);
	assert.throws(
		() =>
			loadSprites({
				cursorResref: "cursors",
				bamFactory: (ref) =>
					ref === "circ1"
						? { getCycleCount: () => 4, getFrame: (_f, i) => ({ i }) }
						: { getCycleCount: () => 46, getFrame: (_f, i) => ({ i }) },
			}),
		/Failed Loading Ground circle bitmaps/,
	);
	setGroundCircle(1, null);
});

test("six frames land scaled by the video driver (:1236–1240)", () => {
	setGroundCircle(2, "circ2", 2);
	setVideoDriver({ spriteScaleDown: (sprite, scale) => ({ ...sprite, scale }) });
	loadSprites({
		cursorResref: "cursors",
		bamFactory: (ref) =>
			ref === "circ2"
				? { getCycleCount: () => 6, getFrame: (_f, i) => ({ frame: i }) }
				: { getCycleCount: () => 46, getFrame: (_f, i) => ({ frame: i }) },
	});
	assert.deepEqual(getGroundCircle(2, 3), { frame: 3, scale: 2 });
	setGroundCircle(2, null);
	setVideoDriver(null);
});
