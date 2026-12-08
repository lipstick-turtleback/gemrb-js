// Batch 15 wave-6 ScriptedAnimation stage 2 (round 391): the VVC V1.0 parser,
// the UpdatePhase timing machine, UpdateDrawingState and Draw. Pins signature
// validation, field parsing + hold-population, phase expiry, the FACE_FIXED
// orientation lock, and the video-driver draw seam with transparency flags.
// (UpdateSound + palette methods are stage 3.)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AnimationFactory,
	BlitFlags,
	Color,
	CycleEntry,
	IE_VVC,
	IE_VVC_FACE,
	MAX_ORIENT,
	MemoryStream,
	Orient,
	P_HOLD,
	P_ONSET,
	P_RELEASE,
	Region,
	ScriptedAnimation,
	Sprite2D,
} from "../src/index.js";

const frame = () => new Sprite2D(new Region(0, 0, 10, 10));
const makeFactory = (n) => {
	const frames = Array.from({ length: n * 2 }, () => frame());
	const cycles = Array.from({ length: n }, (_, i) => new CycleEntry(2, i * 2));
	const FLTable = Array.from({ length: n * 2 }, (_, i) => i);
	return new AnimationFactory("ANIM", frames, cycles, FLTable);
};

// Build a VVC V1.0 byte buffer (ScriptedAnimation.cpp:196–256 layout).
const buildVVC = (opts = {}) => {
	const bytes = [];
	const str = (s, n) => {
		for (let i = 0; i < n; i++) bytes.push(i < s.length ? s.charCodeAt(i) : 0);
	};
	const u32 = (v) => bytes.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
	const skip = (n) => {
		for (let i = 0; i < n; i++) bytes.push(0);
	};
	str("VVC V1.0", 8);
	str(opts.anim ?? "ANIM", 8);
	skip(8);
	u32(opts.transparency ?? 0);
	skip(4);
	u32(opts.sequenceFlags ?? 0);
	skip(4);
	u32(opts.xOffset ?? 0);
	u32(opts.yOffset ?? 0);
	skip(4);
	u32(opts.frameRate ?? 15);
	u32(opts.numOrientations ?? 0);
	u32(opts.orientation ?? 0);
	u32(opts.orientationFlags ?? 0);
	skip(8);
	u32(opts.zOffset ?? 0);
	u32(opts.lightX ?? 0);
	u32(opts.lightY ?? 0);
	u32(opts.lightZ ?? 0);
	u32(opts.duration ?? 0xffffffff);
	skip(8);
	u32(opts.seq1 ?? 0);
	u32(opts.seq2 ?? 1);
	skip(8);
	str(opts.soundOnset ?? "", 8);
	str(opts.soundHold ?? "", 8);
	skip(8);
	u32(opts.seq3 ?? 0);
	str(opts.soundRelease ?? "", 8);
	return new MemoryStream("test.vvc", Uint8Array.from(bytes));
};

const game = () => ({ isTimestopActive: () => false, gameTime: 0 });

// ── loadVVC ─────────────────────────────────────────────────────────────────

test("loadVVC parses fields and populates the hold phase (ScriptedAnimation.cpp:196–312)", () => {
	const sa = new ScriptedAnimation({ getFactoryResource: () => makeFactory(1), game: game() });
	const ok = sa.loadVVC(
		buildVVC({ sequenceFlags: IE_VVC.BAM, xOffset: 5, yOffset: -3, frameRate: 20 }),
	);
	assert.equal(ok, true);
	assert.equal(sa.FrameRate, 20);
	assert.equal(sa.XOffset, 5);
	assert.equal(sa.YOffset, -3);
	assert.equal(sa.SequenceFlags, IE_VVC.BAM);
	assert.ok(sa.anims[P_HOLD * MAX_ORIENT], "hold populated from seq2");
	assert.equal(sa.anims[P_ONSET * MAX_ORIENT], null, "seq1<0 → no onset");
	assert.equal(sa.Phase, P_ONSET);
});

test("loadVVC clamps FrameRate to 1..30 (ScriptedAnimation.cpp:222–226)", () => {
	const sa = new ScriptedAnimation({ getFactoryResource: () => makeFactory(1) });
	sa.loadVVC(buildVVC({ sequenceFlags: IE_VVC.BAM, frameRate: 99 }));
	assert.equal(sa.FrameRate, 30);
	const sa2 = new ScriptedAnimation({ getFactoryResource: () => makeFactory(1) });
	sa2.loadVVC(buildVVC({ sequenceFlags: IE_VVC.BAM, frameRate: 0 }));
	assert.equal(sa2.FrameRate, 15, "0 → default");
});

test("loadVVC rejects a bad signature (ScriptedAnimation.cpp:201)", () => {
	const bad = new MemoryStream("bad.vvc", Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]));
	assert.equal(new ScriptedAnimation().loadVVC(bad), false);
	assert.equal(new ScriptedAnimation().loadVVC(null), false);
});

// ── UpdatePhase ─────────────────────────────────────────────────────────────

test("UpdatePhase (ScriptedAnimation.cpp:435–516) expires when Phase > P_RELEASE", () => {
	const sa = new ScriptedAnimation({ game: game(), getMilliseconds: () => 0 });
	sa.justCreated = false;
	sa.Phase = P_RELEASE + 1;
	assert.equal(sa.updatePhase(), true);
});

test("UpdatePhase skips empty phases and expires (ScriptedAnimation.cpp:478–481)", () => {
	const sa = new ScriptedAnimation({ game: game(), getMilliseconds: () => 0 });
	sa.justCreated = false;
	sa.Phase = P_ONSET; // no anims loaded → increments past release
	assert.equal(sa.updatePhase(), true);
	assert.ok(sa.Phase > P_RELEASE);
});

test("UpdatePhase holds a looping animation (ScriptedAnimation.cpp:483–503)", () => {
	let now = 1000;
	const sa = new ScriptedAnimation({
		game: game(),
		getMilliseconds: () => now,
		getFactoryResource: () => makeFactory(1),
	});
	sa.loadAnimationFactory(makeFactory(1));
	sa.setPhase(P_HOLD);
	sa.justCreated = true;
	sa.updatePhase(); // baseline call establishes starttime (delayed)
	now = 2000; // advance past the frame delta so the delay clears
	assert.equal(sa.updatePhase(), false, "looping hold anim does not expire");
	assert.equal(sa.justCreated, false);
});

test("a timed looping VVC leaves its hold phase on the game clock", () => {
	let now = 1000;
	const clock = game();
	clock.gameTime = 900;
	const sa = new ScriptedAnimation({
		game: clock,
		getMilliseconds: () => now,
		getFactoryResource: () => makeFactory(1),
	});
	sa.loadVVC(buildVVC({ sequenceFlags: IE_VVC.BAM | IE_VVC.LOOP, duration: 3 }));
	assert.equal(sa.updatePhase(), false);
	now += 67;
	assert.equal(sa.updatePhase(), false);
	assert.equal(sa.Phase, P_HOLD);
	assert.equal(sa.Duration, 903);

	now += 1000;
	assert.equal(sa.updatePhase(), false, "wall time advances frames only");
	clock.gameTime = 903;
	assert.equal(sa.updatePhase(), false);
	clock.gameTime++;
	assert.equal(sa.updatePhase(), true, "the hold expires after its final game tick");
});

// ── UpdateDrawingState ──────────────────────────────────────────────────────

test("UpdateDrawingState FACE_FIXED locks orientation (ScriptedAnimation.cpp:550–554)", () => {
	const sa = new ScriptedAnimation({ game: game(), getMilliseconds: () => 0 });
	sa.NumOrientations = 16;
	sa.OrientationFlags = IE_VVC_FACE.FIXED;
	sa.Orientation = Orient.N;
	sa.Phase = P_RELEASE + 1; // expire immediately
	sa.justCreated = false;
	sa.updateDrawingState(Orient.E);
	assert.equal(sa.Orientation, Orient.N, "FACE_FIXED keeps orientation");
});

// ── Draw ────────────────────────────────────────────────────────────────────

test("Draw blits the phase frame through the video driver (ScriptedAnimation.cpp:640–648)", () => {
	const blits = [];
	const sa = new ScriptedAnimation({
		game: game(),
		getMilliseconds: () => 0,
		videoDriver: { blitGameSpriteWithPalette: (...a) => blits.push(a), blitGameSprite: () => {} },
	});
	sa.loadAnimationFactory(makeFactory(1));
	sa.setPhase(P_HOLD);
	sa.justCreated = false;
	sa.draw(new Region(0, 0, 640, 480), new Color(255, 255, 255, 255), 0, BlitFlags.NONE);
	assert.equal(blits.length, 1);
	assert.ok(blits[0][3] & BlitFlags.BLENDED, "always blended");
});

test("Draw applies BLENDED transparency and skips when delayed (ScriptedAnimation.cpp:575–612)", () => {
	const blits = [];
	const sa = new ScriptedAnimation({
		game: game(),
		videoDriver: { blitGameSpriteWithPalette: (...a) => blits.push(a) },
	});
	sa.loadAnimationFactory(makeFactory(1));
	sa.setPhase(P_HOLD);
	sa.justCreated = false;
	sa.Transparency = IE_VVC.BLENDED;
	sa.draw(new Region(0, 0, 640, 480), new Color(255, 255, 255, 255), 0, BlitFlags.NONE);
	assert.ok(blits[0][3] & BlitFlags.ONE_MINUS_DST, "BLENDED → ONE_MINUS_DST");
	sa.justCreated = true;
	sa.draw(new Region(0, 0, 640, 480), new Color(255, 255, 255, 255), 0, BlitFlags.NONE);
	assert.equal(blits.length, 1, "delayed → no extra blit");
});
