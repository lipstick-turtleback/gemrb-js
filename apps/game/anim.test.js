// SPDX-License-Identifier: GPL-2.0-or-later
// Host animation-cycle pin: animFrame advances through a decoded BAM stance cycle
// over time — looping stances wrap, once-plays hold the last frame (STANCE_ONCE,
// CharAnimations.cpp:1030–1056). The frame timing is the interim ANIM_FRAME_MS.
import assert from "node:assert/strict";
import test from "node:test";
import { AreaAnimationFlags, areaAnimStartFrame } from "@grb/engine";
import {
	ANI_DEFAULT_FRAMERATE,
	ANIM_FRAME_MS,
	animFrame,
	areaAnimFrame,
	createAnimation,
	listAreaRefs,
	painterOrder,
	projectileFrame,
} from "./sprites.js";

const cycle = (n, once = false) => ({
	frames: Array.from({ length: n }, (_, i) => ({ image: i, x: 0, y: 0 })),
	once,
	born: 1000,
});

test("animFrame: empty/null cache returns null", () => {
	assert.equal(animFrame(null, 0), null);
	assert.equal(animFrame({}, 0), null);
	assert.equal(animFrame({ frames: [] }, 0), null);
});

test("animFrame: single-frame cycle always returns that frame", () => {
	const c = cycle(1);
	assert.equal(animFrame(c, 1000).image, 0);
	assert.equal(animFrame(c, 99999).image, 0);
});

test("animFrame: looping stance advances one frame per ANIM_FRAME_MS and wraps", () => {
	const c = cycle(4); // born 1000
	assert.equal(animFrame(c, 1000).image, 0);
	assert.equal(animFrame(c, 1000 + ANIM_FRAME_MS).image, 1);
	assert.equal(animFrame(c, 1000 + 2 * ANIM_FRAME_MS).image, 2);
	assert.equal(animFrame(c, 1000 + 3 * ANIM_FRAME_MS).image, 3);
	assert.equal(animFrame(c, 1000 + 4 * ANIM_FRAME_MS).image, 0, "wraps to first");
	assert.equal(animFrame(c, 1000 + 9 * ANIM_FRAME_MS).image, 1);
});

test("animFrame: once-play advances then holds the last frame", () => {
	const c = cycle(4, true);
	assert.equal(animFrame(c, 1000).image, 0);
	assert.equal(animFrame(c, 1000 + 2 * ANIM_FRAME_MS).image, 2);
	assert.equal(animFrame(c, 1000 + 3 * ANIM_FRAME_MS).image, 3);
	assert.equal(animFrame(c, 1000 + 50 * ANIM_FRAME_MS).image, 3, "holds last, no wrap");
});

test("animFrame: time before born clamps to the first frame", () => {
	const c = cycle(4);
	assert.equal(animFrame(c, 0).image, 0);
});

const always = () => true;

test("painterOrder: actors sorted back-to-front by feet Pos.y (Map.cpp:1024–1143)", () => {
	const a = { Pos: { x: 0, y: 300 } };
	const b = { Pos: { x: 0, y: 100 } };
	const c = { Pos: { x: 0, y: 200 } };
	const order = painterOrder([a, b, c], [], always);
	assert.deepEqual(
		order.map((e) => e.y),
		[100, 200, 300],
	);
	assert.equal(order[0].actor, b);
	assert.equal(order[2].actor, a);
});

test("painterOrder: projectiles interleave with actors by Pos.y", () => {
	const actor = { Pos: { x: 0, y: 200 } };
	const proj = { Pos: { x: 0, y: 150 } };
	const order = painterOrder([actor], [proj], always);
	assert.deepEqual(
		order.map((e) => e.y),
		[150, 200],
	);
	assert.equal(order[0].proj, proj);
	assert.equal(order[1].actor, actor);
});

test("painterOrder: area animations join at Pos.y + height; Background draws behind", () => {
	const actor = { Pos: { x: 0, y: 200 } };
	const canopy = { Pos: { x: 0, y: 100 }, getHeight: () => 150 }; // y=250, covers actor south of it
	const background = { Pos: { x: 0, y: 300 }, getHeight: () => -9999 }; // ANI_PRI_BACKGROUND
	const order = painterOrder([actor], [], always, [canopy, background]);
	assert.deepEqual(
		order.map((e) => e.y),
		[-9699, 200, 250],
	);
	assert.equal(order[0].anim, background);
	assert.equal(order[1].actor, actor);
	assert.equal(order[2].anim, canopy);
});

test("painterOrder: culls out-of-view entities and skips Pos-less ones", () => {
	const near = { Pos: { x: 0, y: 50 } };
	const far = { Pos: { x: 0, y: 9000 } };
	const noPos = {};
	const inView = (p) => p.y < 1000;
	const order = painterOrder([near, far, noPos], [], inView);
	assert.equal(order.length, 1);
	assert.equal(order[0].actor, near);
});

test("listAreaRefs: filters KEY keys to the ARE type, sorted", () => {
	const keys = ["AR0602:1010", "SW1H01:1005", "AR0601:1010", "AR0700:1010", "SPWI112:1008"];
	assert.deepEqual(listAreaRefs(keys, 1010), ["AR0601", "AR0602", "AR0700"]);
	assert.deepEqual(listAreaRefs([], 1010), []);
	assert.deepEqual(listAreaRefs(["AR0602:1010"], 9999), [], "wrong type excluded");
});

const projCache = (cycles) => ({ cycles, born: 1000 });
const frames = (n, tag) =>
	Array.from({ length: n }, (_, i) => ({ image: `${tag}${i}`, x: 0, y: 0 }));

test("projectileFrame: single-cycle BAM loops its frames regardless of orientation", () => {
	const c = projCache([frames(6, "f")]);
	assert.equal(projectileFrame(c, 12, 1000).image, "f0");
	assert.equal(projectileFrame(c, 12, 1000 + 3 * ANIM_FRAME_MS).image, "f3");
	assert.equal(projectileFrame(c, 12, 1000 + 6 * ANIM_FRAME_MS).image, "f0", "loops");
	assert.equal(projectileFrame(c, 0, 1000).image, "f0");
});

test("projectileFrame: 16-cycle BAM picks the orientation cycle (CreateOrientedAnimations)", () => {
	const c = projCache(Array.from({ length: 16 }, (_, i) => frames(2, `o${i}_`)));
	assert.equal(projectileFrame(c, 0, 1000).image, "o0_0");
	assert.equal(projectileFrame(c, 5, 1000).image, "o5_0");
	assert.equal(projectileFrame(c, 15, 1000).image, "o15_0");
	assert.equal(projectileFrame(c, 5, 1000 + ANIM_FRAME_MS).image, "o5_1");
});

test("projectileFrame: 9-cycle BAM folds via SixteenToNine and mirrors past south", () => {
	const c = projCache(Array.from({ length: 9 }, (_, i) => frames(1, `n${i}_`)));
	assert.equal(projectileFrame(c, 0, 1000).image, "n0_0");
	assert.equal(projectileFrame(c, 8, 1000).image, "n8_0");
	assert.equal(projectileFrame(c, 10, 1000).image, "n6_0", "SixteenToNine[10]=6");
	assert.equal(projectileFrame(c, 10, 1000).mirrored, true, "mirrorX past south");
	assert.equal(projectileFrame(c, 3, 1000).mirrored, undefined, "no mirror before south");
});

test("projectileFrame: non-5/9/16 cycle count uses the single seq cycle 0", () => {
	const c = projCache([frames(2, "a"), frames(2, "b"), frames(2, "c")]);
	assert.equal(projectileFrame(c, 0, 1000).image, "a0");
	assert.equal(projectileFrame(c, 2, 1000).image, "a0", "default seq cycle 0");
});

test("projectileFrame: empty/null cache returns null", () => {
	assert.equal(projectileFrame(null, 0, 0), null);
	assert.equal(projectileFrame({ cycles: [] }, 0, 0), null);
	assert.equal(projectileFrame({ cycles: [[]] }, 0, 0), null);
});

test("animFrame: faithful anim state advances at the cycle fps (Animation.cpp)", () => {
	const delta = Math.floor(1000 / ANI_DEFAULT_FRAMERATE); // 66ms at 15fps
	const c = {
		frames: Array.from({ length: 4 }, (_, i) => ({ image: i, x: 0, y: 0 })),
		anim: createAnimation({ count: 4, fps: ANI_DEFAULT_FRAMERATE }),
	};
	assert.equal(animFrame(c, 1000).image, 0);
	assert.equal(animFrame(c, 1000 + delta).image, 1);
	assert.equal(animFrame(c, 1000 + 2 * delta).image, 2);
	assert.equal(animFrame(c, 1000 + 4 * delta).image, 0, "loops at fps, not ANIM_FRAME_MS");
});

test("animFrame: faithful once-play holds the last frame", () => {
	const delta = Math.floor(1000 / ANI_DEFAULT_FRAMERATE);
	const c = {
		frames: Array.from({ length: 3 }, (_, i) => ({ image: i, x: 0, y: 0 })),
		anim: createAnimation({ count: 3, fps: ANI_DEFAULT_FRAMERATE, once: true }),
	};
	assert.equal(animFrame(c, 1000).image, 0);
	assert.equal(animFrame(c, 1000 + 5 * delta).image, 2, "holds last");
	assert.equal(animFrame(c, 1000 + 50 * delta).image, 2, "still holds");
});

const areaCache = {
	cycles: [Array.from({ length: 4 }, (_, i) => ({ image: i, x: 0, y: 0 }))],
	born: 1000,
};

test("areaAnimFrame: inactive animation is invisible", () => {
	assert.equal(areaAnimFrame(areaCache, { flags: 0, sequence: 0 }, 1000), null);
	assert.ok(areaAnimFrame(areaCache, { flags: AreaAnimationFlags.Active, sequence: 0 }, 1000));
});

test("areaAnimFrame: Mirror and BlendBlack flags surface on the frame", () => {
	const f = areaAnimFrame(
		areaCache,
		{
			flags: AreaAnimationFlags.Active | AreaAnimationFlags.Mirror | AreaAnimationFlags.BlendBlack,
			sequence: 0,
		},
		1000,
	);
	assert.equal(f.mirrored, true);
	assert.equal(f.blend, true);
});

test("areaAnimFrame: stored start frame offsets the cycle", () => {
	const f = areaAnimFrame(
		areaCache,
		{ flags: AreaAnimationFlags.Active, sequence: 0, frame: 2 },
		1000,
	);
	assert.equal(f.image, 2, "starts at stored frame");
});

test("areaAnimStartFrame: RandStart picks within range and memoises", () => {
	const anim = { flags: AreaAnimationFlags.RandStart, frame: 1, startFrameRange: 4 };
	const a = areaAnimStartFrame(anim, () => 0.5);
	assert.equal(a, 3, "1 + floor(0.5*4)");
	assert.equal(
		areaAnimStartFrame(anim, () => 0.9),
		3,
		"memoised, not re-rolled",
	);
	const fixed = { flags: 0, frame: 5, startFrameRange: 4 };
	assert.equal(areaAnimStartFrame(fixed), 5, "no RandStart uses stored frame");
});
