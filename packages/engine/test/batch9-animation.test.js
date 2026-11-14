// Batch 9 wave-6 animation foundation (round 385): Sprite2D (BlitFlags + data
// shape), Animation (fps-driven frame playback), AnimationFactory (BAM cycle
// store). Pins the frame-delta advance, Once vs looping, reversed index,
// synced phase, mirroring, and the factory's FLTable cycle/frame lookup.
// Time and freeze are injected; RAND is seeded for the random start frame.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Animation,
	AnimationFactory,
	AnimationFlags,
	BlitFlags,
	CycleEntry,
	RAND,
	Region,
	Sprite2D,
	seedInstance,
} from "../src/index.js";

const frame = (x = 0, y = 0, w = 10, h = 10) => new Sprite2D(new Region(x, y, w, h));

// ── Sprite2D / BlitFlags ────────────────────────────────────────────────────

test("BlitFlags values (Sprite2D.h:27–52)", () => {
	assert.equal(BlitFlags.NONE, 0);
	assert.equal(BlitFlags.MIRRORX, 0x10000);
	assert.equal(BlitFlags.MIRRORY, 0x20000);
	assert.equal(BlitFlags.BLENDED, 8);
	assert.equal(BlitFlags.BLEND_MASK & BlitFlags.BLENDED, BlitFlags.BLENDED);
});

test("Sprite2D copy clones Frame and carries renderFlags (Sprite2D.h:85–94)", () => {
	const s = new Sprite2D(new Region(1, 2, 3, 4), null, null, 16);
	s.renderFlags = BlitFlags.MIRRORX;
	const c = s.copy();
	assert.equal(c.getPitch(), 16);
	assert.equal(c.renderFlags, BlitFlags.MIRRORX);
	assert.deepEqual([c.Frame.x, c.Frame.y, c.Frame.w, c.Frame.h], [1, 2, 3, 4]);
	c.Frame.x = 99;
	assert.equal(s.Frame.x, 1, "Frame is cloned, not shared");
});

// ── Animation construction ──────────────────────────────────────────────────

test("Animation constructor: Active, custom fps, random start frame (Animation.cpp:16–32)", () => {
	seedInstance(1);
	const expected = RAND(0, 2);
	seedInstance(1);
	const a = new Animation([frame(), frame(), frame()], 20, { getMilliseconds: () => 0 });
	assert.equal(a.frameIdx, expected);
	assert.equal(a.flags, AnimationFlags.Active);
	assert.equal(a.fps, 20);
	assert.equal(a.getFrameCount(), 3);
	assert.equal(a.isActive(), true);
});

test("Animation SetFrame resets index/starttime/endReached (Animation.cpp:34–41)", () => {
	const a = new Animation([frame(), frame(), frame()], 15, { getMilliseconds: () => 0 });
	a.setFrame(2);
	assert.equal(a.frameIdx, 2);
	assert.equal(a.starttime, 0);
	assert.equal(a.endReached, false);
	a.setFrame(99); // out of range → ignored
	assert.equal(a.frameIdx, 2);
});

test("Animation GetCurrentFrameIndex reverses (Animation.cpp:43–48)", () => {
	const a = new Animation([frame(), frame(), frame()], 15, { getMilliseconds: () => 0 });
	a.setFrame(0);
	assert.equal(a.getCurrentFrameIndex(), 0);
	a.playReversed = true;
	assert.equal(a.getCurrentFrameIndex(), 2);
});

// ── Animation.NextFrame timing ──────────────────────────────────────────────

test("NextFrame advances by whole frame deltas and loops (Animation.cpp:71–124)", () => {
	// Start at a non-zero time: starttime==0 is the upstream "unset" sentinel.
	let now = 1000;
	const f0 = frame(),
		f1 = frame(),
		f2 = frame();
	const a = new Animation([f0, f1, f2], 10, { getMilliseconds: () => now }); // delta 100ms
	a.setFrame(0);
	assert.equal(a.nextFrame(), f0); // baseline call sets starttime, no advance
	now = 1100;
	assert.equal(a.nextFrame(), f0); // returns current, advances to 1
	assert.equal(a.frameIdx, 1);
	now = 1200;
	assert.equal(a.nextFrame(), f1);
	now = 1300;
	assert.equal(a.nextFrame(), f2);
	assert.equal(a.frameIdx, 0, "looped back");
	assert.equal(a.endReached, false);
});

test("NextFrame skips frames on slow renders (Animation.cpp:107–111)", () => {
	let now = 1000;
	const a = new Animation([frame(), frame(), frame(), frame()], 10, { getMilliseconds: () => now });
	a.setFrame(0);
	a.nextFrame(); // baseline
	now = 1250; // 2.5 deltas → skip 2 frames
	a.nextFrame();
	assert.equal(a.frameIdx, 2);
});

test("NextFrame Once stops at the last frame (Animation.cpp:113–118)", () => {
	let now = 1000;
	const f0 = frame(),
		f1 = frame(),
		f2 = frame();
	const a = new Animation([f0, f1, f2], 10, { getMilliseconds: () => now });
	a.flags = AnimationFlags.Active | AnimationFlags.Once;
	a.setFrame(0);
	a.nextFrame(); // baseline
	now = 1100;
	a.nextFrame(); // → 1
	now = 1200;
	a.nextFrame(); // → 2
	now = 1300;
	assert.equal(a.nextFrame(), f2); // advance past end → clamp to 2
	assert.equal(a.frameIdx, 2);
	assert.equal(a.endReached, true);
	now = 1400;
	assert.equal(a.nextFrame(), f2, "endReached + Once returns last frame");
	assert.equal(a.frameIdx, 2);
});

test("NextFrame pauses a frozen game animation (Animation.cpp:86–89)", () => {
	let now = 0;
	const a = new Animation([frame(), frame()], 10, {
		getMilliseconds: () => now,
		isFreezed: () => true,
	});
	a.gameAnimation = true;
	a.setFrame(0);
	a.lastTime = 50;
	now = 1000;
	a.nextFrame();
	assert.equal(a.paused, true);
	assert.equal(a.isActive(), false);
});

test("GetSyncedNextFrame locks to the master phase (Animation.cpp:126–143)", () => {
	const master = new Animation([frame(), frame(), frame(), frame()], 10, {
		getMilliseconds: () => 0,
	});
	master.setFrame(3);
	const slave = new Animation([frame(), frame()], 10, { getMilliseconds: () => 0 });
	slave.setFrame(0);
	slave.getSyncedNextFrame(master);
	assert.equal(slave.frameIdx, 3 % 2, "master index modulo slave count");
	assert.equal(slave.starttime, master.starttime);
});

test("GetFrame bounds-checks (Animation.cpp:145–151)", () => {
	const f0 = frame();
	const a = new Animation([f0], 15, { getMilliseconds: () => 0 });
	assert.equal(a.getFrame(0), f0);
	assert.equal(a.getFrame(1), null);
});

// ── Animation.MirrorAnimation ───────────────────────────────────────────────

test("MirrorAnimation flips Frame.x and renderFlags (Animation.cpp:153–182)", () => {
	const a = new Animation([frame(2, 3, 10, 10)], 15, { getMilliseconds: () => 0 });
	a.mirrorAnimation(BlitFlags.MIRRORX);
	const s = a.getFrame(0);
	assert.equal(s.Frame.x, 10 - 2, "x = w - x");
	assert.equal(s.renderFlags & BlitFlags.MIRRORX, BlitFlags.MIRRORX);
	a.mirrorAnimation(BlitFlags.NONE); // no-op
});

// ── AnimationFactory ────────────────────────────────────────────────────────

const makeFactory = () => {
	const frames = [frame(), frame(), frame(), frame()];
	const cycles = [new CycleEntry(2, 0), new CycleEntry(2, 2)];
	const FLTable = [0, 1, 2, 3];
	return { factory: new AnimationFactory("ANIM", frames, cycles, FLTable), frames };
};

test("AnimationFactory GetCycle builds an Animation via FLTable (AnimationFactory.cpp:26–41)", () => {
	const { factory, frames } = makeFactory();
	const c0 = factory.getCycle(0);
	assert.ok(c0 instanceof Animation);
	assert.equal(c0.getFrameCount(), 2);
	assert.equal(c0.getFrame(0), frames[0]);
	assert.equal(c0.getFrame(1), frames[1]);
	assert.equal(factory.getCycle(1).getFrame(0), frames[2]);
	assert.equal(factory.getCycle(5), null, "invalid cycle");
});

test("AnimationFactory frame/cycle accessors (AnimationFactory.cpp:44–70)", () => {
	const { factory, frames } = makeFactory();
	assert.equal(factory.getFrame(1, 0), frames[1]);
	assert.equal(factory.getFrame(0, 1), frames[2]);
	assert.equal(factory.getFrame(5, 0), null, "index out of cycle");
	assert.equal(factory.getFrame(0, 9), null, "invalid cycle");
	assert.equal(factory.getFrameWithoutCycle(2), frames[2]);
	assert.equal(factory.getFrameWithoutCycle(9), null);
	assert.equal(factory.getCycleCount(), 2);
	assert.equal(factory.getFrameCount(), 4);
	assert.equal(factory.getCycleSize(0), 2);
	assert.equal(factory.getCycleSize(9), 0);
});
