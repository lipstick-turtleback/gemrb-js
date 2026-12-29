// ScriptedAnimation's three load-bearing bodies, second slice of §7.2 item 5 (r1868):
// UpdatePhase (ScriptedAnimation.cpp:434–520, the `goto retry` state machine),
// UpdateDrawingState (:550–585) and Draw (:586–649, the flag/tint chain).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Orient } from "@gemrb-js/formats/core/Orientation.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import {
	IE_VVC,
	IE_VVC_FACE,
	P_HOLD,
	P_NOTINITED,
	P_ONSET,
	P_RELEASE,
	ScriptedAnimation,
} from "../src/core/ScriptedAnimation.js";

// ── UpdatePhase (:435) ──────────────────────────────────────────────────────

/**
 * A VVC mid-life. `anim` is the entry at the current phase/orientation; `frame` what NextFrame gives.
 * `phases` records incrementPhase calls so the retry loop is observable.
 */
const phaseCtx = (over = {}) => {
	const phases = [];
	const endAt = new Set(
		over.endReachedPhases ?? (over.endReached ? [P_ONSET, P_HOLD, P_RELEASE] : []),
	);
	const anim = {
		// the same Animation serves every phase, so "finished" has to ask the CURRENT phase
		get endReached() {
			return endAt.has(ctx.Phase);
		},
		nextFrame: () => (over.noFrame ? null : (over.frame ?? { f: 1 })),
	};
	const ctx = {
		phases,
		justCreated: Boolean(over.justCreated),
		Phase: over.phase ?? P_ONSET,
		Orientation: over.orientation ?? 0,
		FrameRate: over.fps ?? 10,
		Delay: over.delay ?? 0,
		Duration: over.duration ?? 1000,
		SequenceFlags: over.flags ?? 0,
		Transparency: 0,
		effect_owned: false,
		active: false,
		starttime: over.starttime ?? 0,
		Fade: 0,
		Tint: new Color(255, 255, 255, 255),
		game: { gameTime: over.gameTime ?? 500, isTimestopActive: () => Boolean(over.timestop) },
		getMilliseconds: () => over.time ?? 0,
		light: null,
		anims: {},
		incrementPhase() {
			phases.push(this.Phase);
			this.Phase++;
		},
		playOnce() {
			phases.push("playOnce");
		},
	};
	// default: every phase has the anim; an `empty` set makes those entries missing instead
	const empty = new Set(over.empty ?? []);
	for (let p = P_ONSET; p <= P_RELEASE; p++) {
		for (let o = 0; o < 16; o++) {
			ctx.anims[p * 16 + o] = empty.has(p) ? null : anim;
		}
	}
	return { ctx, anim };
};

test("REF096-4: a VVC skips zero brightness and passes byte intensity to its light", () => {
	for (const lightZ of [0, 0x180]) {
		const { ctx } = phaseCtx({
			justCreated: true,
			flags: IE_VVC.LIGHTSPOT,
			time: 350,
			starttime: 50,
		});
		let calls = 0;
		Object.assign(ctx, {
			LightX: 20,
			LightY: 10,
			LightZ: lightZ,
			videoDriver: {
				createSprite(_region, pixels) {
					calls++;
					return { pixels };
				},
			},
		});
		ScriptedAnimation.prototype.updatePhase.call(ctx);
		assert.equal(ctx.justCreated, false);
		assert.equal(calls, lightZ ? 1 : 0);
		if (lightZ) assert.equal(ctx.light.pixels[115], 0x40ffffff);
		else assert.equal(ctx.light, null);
	}
});

test("UpdatePhase: an uninitialised VVC logs and reports itself expired (:439–441)", () => {
	const { ctx } = phaseCtx({ justCreated: true, phase: P_NOTINITED });
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ctx), true);
});

test("UpdatePhase: the delay is counted in whole frames and starttime advances by them (:443–460)", () => {
	// 10 fps → a frame is 100 ms. starttime is preset, because the first call only seeds it
	// (`if (starttime == 0) starttime = time`, :445).
	const waiting = phaseCtx({ justCreated: true, delay: 500, time: 350, starttime: 50 });
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(waiting.ctx), false);
	assert.equal(waiting.ctx.justCreated, true, "still delayed");
	assert.equal(waiting.ctx.Delay, 497, "Delay -= inc, and Delay is counted in FRAMES (:456)");
	assert.equal(waiting.ctx.starttime, 350, "starttime += inc*1000/FrameRate = 50 + 300");

	// a delay shorter than the elapsed frames is consumed in full
	const ready = phaseCtx({ justCreated: true, delay: 2, time: 350, starttime: 50 });
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ready.ctx), false);
	assert.equal(ready.ctx.Delay, 0);
	assert.equal(ready.ctx.justCreated, false, "the creation block runs once");
});

test("UpdatePhase: an absolute Duration is shifted onto the game clock unless it is forever (:463–467)", () => {
	// `Delay >= inc` returns before the Duration shift, so the delay has to be beaten too
	const finite = phaseCtx({
		justCreated: true,
		duration: 1000,
		gameTime: 500,
		starttime: 50,
		time: 350,
	});
	ScriptedAnimation.prototype.updatePhase.call(finite.ctx);
	assert.equal(finite.ctx.Duration, 1500, "Duration += GameTime");

	const forever = phaseCtx({
		justCreated: true,
		duration: 0xffffffff,
		gameTime: 500,
		starttime: 50,
		time: 350,
	});
	ScriptedAnimation.prototype.updatePhase.call(forever.ctx);
	assert.equal(forever.ctx.Duration, 0xffffffff, "0xffffffff stays forever");
});

test("UpdatePhase: past the release phase the animation is expired (:474–477)", () => {
	const { ctx } = phaseCtx({ phase: P_RELEASE + 1 });
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ctx), true);
});

test("UpdatePhase: a missing phase entry is skipped, not drawn (:479–484)", () => {
	const { ctx } = phaseCtx({ empty: [P_ONSET] });
	// P_ONSET has no anim → incrementPhase, retry → P_HOLD draws
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ctx), false);
	assert.deepEqual(ctx.phases, [P_ONSET], "the missing phase was skipped");
	assert.equal(ctx.Phase, P_HOLD);
});

test("UpdatePhase: a timestop freezes the animation where it is (:487)", () => {
	const { ctx } = phaseCtx({ timestop: true });
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ctx), false);
	assert.deepEqual(ctx.phases, [], "nothing advanced");
});

test("UpdatePhase: the explicit HOLD duration retires the hold phase (:490–495)", () => {
	const { ctx } = phaseCtx({ phase: P_HOLD, duration: 100, gameTime: 500 });
	// Duration was absolute 100 and justCreated is false → already shifted? No: 100 < gameTime
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ctx), false);
	assert.equal(ctx.Phase, P_HOLD + 1, "past its duration → release");
});

test("UpdatePhase: IE_VVC_FREEZE holds the phase whatever the frame does (:497–499)", () => {
	const { ctx } = phaseCtx({ flags: IE_VVC.FREEZE, endReached: true, noFrame: true });
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ctx), false);
	assert.deepEqual(ctx.phases, []);
});

test("UpdatePhase: a finished frame retires the phase, and the fade-out runs on HOLD (:502–514)", () => {
	const { ctx } = phaseCtx({ phase: P_ONSET, endReachedPhases: [P_ONSET] });
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ctx), false);
	assert.equal(ctx.Phase, P_HOLD, "onset finished → hold");
	assert.equal(ctx.anims[P_HOLD * 16].endReached, false, "the hold still has frames");

	// the ice-dagger fade: on HOLD with a Fade and a tint alpha, alpha steps down and the
	// animation keeps living; when alpha is already <= Fade it reports expired
	const fading = phaseCtx({ phase: P_HOLD, endReached: true, noFrame: false });
	fading.ctx.Fade = 10;
	fading.ctx.Tint = new Color(255, 255, 255, 40);
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(fading.ctx), false);
	assert.equal(fading.ctx.Tint.a, 30, "Tint.a -= Fade");
	assert.equal(fading.ctx.Phase, P_HOLD, "the hold is not retired while it fades");

	const spent = phaseCtx({ phase: P_HOLD, endReached: true });
	spent.ctx.Fade = 10;
	spent.ctx.Tint = new Color(255, 255, 255, 10);
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(spent.ctx), true, "expired");
});

test("UpdatePhase: a live frame keeps the phase and answers false (:516)", () => {
	const { ctx } = phaseCtx({ phase: P_ONSET });
	assert.equal(ScriptedAnimation.prototype.updatePhase.call(ctx), false);
	assert.equal(ctx.Phase, P_ONSET);
});

test("UpdatePhase: a looping, effect-owned, forever sequence is bumped back to life (:470–472)", () => {
	const { ctx } = phaseCtx({ flags: IE_VVC.LOOP, duration: 0xffffffff });
	ctx.effect_owned = true;
	ctx.active = false;
	ScriptedAnimation.prototype.updatePhase.call(ctx);
	assert.deepEqual(ctx.phases, ["playOnce"], "PlayOnce() re-activates it");
});

// ── UpdateDrawingState (:550) ───────────────────────────────────────────────

const drawingCtx = (over = {}) => {
	const calls = [];
	const ctx = {
		OrientationFlags: over.fixed ? IE_VVC_FACE.FIXED : 0,
		twin: over.twin ?? null,
		justCreated: Boolean(over.justCreated),
		updatePhase: () => {
			calls.push("updatePhase");
			return Boolean(over.expired);
		},
		updateSound: () => calls.push("updateSound"),
		setOrientation: (o) => calls.push(["setOrientation", o]),
	};
	return { ctx, calls };
};

test("UpdateDrawingState: the orientation follows the caller unless the VVC is face-fixed (:552–554)", () => {
	const free = drawingCtx();
	ScriptedAnimation.prototype.updateDrawingState.call(free.ctx, 7);
	assert.deepEqual(free.calls[0], ["setOrientation", 7]);
	const fixed = drawingCtx({ fixed: true });
	ScriptedAnimation.prototype.updateDrawingState.call(fixed.ctx, 7);
	assert.deepEqual(fixed.calls, ["updatePhase", "updateSound"], "no re-orientation");
});

test("UpdateDrawingState: expired wins, then the just-created delay, then the sound (:556–566)", () => {
	const expired = drawingCtx({ expired: true });
	assert.equal(ScriptedAnimation.prototype.updateDrawingState.call(expired.ctx, 0), true);
	assert.deepEqual(expired.calls.at(-1), "updatePhase", "returns before updateSound");

	const delayed = drawingCtx({ justCreated: true });
	assert.equal(ScriptedAnimation.prototype.updateDrawingState.call(delayed.ctx, 0), false);
	assert.ok(!delayed.calls.includes("updateSound"), "a delayed VVC does not update its sound");

	const live = drawingCtx();
	assert.equal(ScriptedAnimation.prototype.updateDrawingState.call(live.ctx, 0), false);
	assert.equal(live.calls.at(-1), "updateSound");
});

test("UpdateDrawingState: the twin is re-oriented recursively (:556–558)", () => {
	const seen = [];
	const twin = { updateDrawingState: (o) => seen.push(o) };
	const { ctx } = drawingCtx({ twin });
	ScriptedAnimation.prototype.updateDrawingState.call(ctx, 5);
	assert.deepEqual(seen, [5]);
});

// ── Draw (:586) ─────────────────────────────────────────────────────────────

const drawCtx = (over = {}) => {
	const blits = [];
	const ctx = {
		blits,
		Pos: new Point(100, 200),
		XOffset: 3,
		YOffset: 5,
		ZOffset: 7,
		Phase: P_ONSET,
		Orientation: over.orientation ?? 0,
		SequenceFlags: over.sequenceFlags ?? 0,
		Transparency: over.transparency ?? 0,
		Tint: new Color(128, 64, 32, 255),
		palette: "PAL",
		light: over.light ?? null,
		justCreated: Boolean(over.justCreated),
		twin: over.twin ?? null,
		anims: { [P_ONSET * 16 + (over.orientation ?? 0)]: { currentFrame: () => "FRAME" } },
		videoDriver: {
			blitGameSpriteWithPalette: (...a) => blits.push(["sprite", ...a]),
			blitGameSprite: (...a) => blits.push(["light", ...a]),
		},
	};
	return ctx;
};

const WHITE = new Color(255, 255, 255, 255);

test("Draw: a just-created VVC only forwards to its twin (:592–596)", () => {
	const seen = [];
	const twin = { draw: (...a) => seen.push(a) };
	const ctx = drawCtx({ justCreated: true, twin });
	ScriptedAnimation.prototype.draw.call(ctx, new Point(0, 0), WHITE, 0, 0);
	assert.deepEqual(ctx.blits, [], "nothing of its own is drawn");
	assert.equal(seen.length, 1);
	assert.notEqual(seen[0][1], WHITE, "the twin gets a copy of the tint, not the caller's object");
});

test("Draw: the Transparency bits map one-to-one onto blit flags (:598–619)", () => {
	const cases = [
		[IE_VVC.TRANSPARENT, BlitFlags.HALFTRANS],
		[IE_VVC.SEPIA, BlitFlags.SEPIA],
		[IE_VVC.TINT, BlitFlags.COLOR_MOD | BlitFlags.ALPHA_MOD],
		[IE_VVC.BLENDED, BlitFlags.ONE_MINUS_DST],
		[IE_VVC.GREYSCALE, BlitFlags.GREY],
	];
	for (const [bit, flag] of cases) {
		const ctx = drawCtx({ transparency: bit });
		ScriptedAnimation.prototype.draw.call(ctx, new Point(0, 0), WHITE, 0, 0);
		assert.ok(ctx.blits[0][4] & flag, `bit ${bit} → flag ${flag}`);
	}
	// NO_TIMESTOP beats GREYSCALE, and NO_SEPIA clears SEPIA
	const noGrey = drawCtx({ transparency: IE_VVC.NO_TIMESTOP | IE_VVC.GREYSCALE });
	ScriptedAnimation.prototype.draw.call(noGrey, new Point(0, 0), WHITE, 0, BlitFlags.GREY);
	assert.equal(noGrey.blits[0][5] & BlitFlags.GREY, 0, "NO_TIMESTOP clears GREY");
	const noSepia = drawCtx({ transparency: IE_VVC.SEPIA | IE_VVC.NO_SEPIA });
	ScriptedAnimation.prototype.draw.call(noSepia, new Point(0, 0), WHITE, 0, 0);
	assert.equal(noSepia.blits[0][5] & BlitFlags.SEPIA, 0, "NO_SEPIA clears SEPIA");
});

test("Draw: COLOR_MOD multiplies the two tints into a fresh Color and leaves the caller's alone (:621–631)", () => {
	const ctx = drawCtx({ transparency: IE_VVC.TINT });
	const callerTint = new Color(200, 100, 50, 90);
	ScriptedAnimation.prototype.draw.call(ctx, new Point(0, 0), callerTint, 0, 0);
	const useTint = ctx.blits[0][5];
	assert.deepEqual(
		[useTint.r, useTint.g, useTint.b, useTint.a],
		[
			(128 * 200) >> 8,
			(64 * 100) >> 8,
			(32 * 50) >> 8,
			90, // alpha untouched (Pixels.h:120–125)
		],
	);
	assert.deepEqual([callerTint.r, callerTint.g, callerTint.b, callerTint.a], [200, 100, 50, 90]);
});

test("Draw: the blit position is Pos - viewport + offsets, with ZOffset and the HEIGHT shift (:633–635)", () => {
	const plain = drawCtx();
	ScriptedAnimation.prototype.draw.call(plain, new Point(10, 20), WHITE, 0, 0);
	assert.deepEqual([plain.blits[0][3].x, plain.blits[0][3].y], [93, 178], "100-10+3, 200-20-7+5");

	const tall = drawCtx({ sequenceFlags: IE_VVC.HEIGHT });
	ScriptedAnimation.prototype.draw.call(tall, new Point(0, 0), WHITE, 30, 0);
	assert.equal(tall.blits[0][3].y, 200 - 7 + 5 - 30, "height lifts the sprite");
});

test("Draw: NOCOVER clears the stencil mask, and the mirror flags respect the orientation windows (:636–644)", () => {
	const cover = drawCtx({
		sequenceFlags: IE_VVC.NOCOVER,
		orientation: Orient.S,
	});
	ScriptedAnimation.prototype.draw.call(cover, new Point(0, 0), WHITE, 0, BlitFlags.STENCIL_MASK);
	assert.equal(cover.blits[0][5] & BlitFlags.STENCIL_MASK, 0);

	// MIRRORX needs Transparency AND Orientation >= N
	const mirrored = drawCtx({ transparency: IE_VVC.MIRRORX, orientation: Orient.N });
	ScriptedAnimation.prototype.draw.call(mirrored, new Point(0, 0), WHITE, 0, 0);
	assert.ok(mirrored.blits[0][4] & BlitFlags.MIRRORX);
	const west = drawCtx({ transparency: IE_VVC.MIRRORX, orientation: Orient.W });
	ScriptedAnimation.prototype.draw.call(west, new Point(0, 0), WHITE, 0, 0);
	assert.equal(west.blits[0][4] & BlitFlags.MIRRORX, 0, "the west half is not mirrored on X");

	// MIRRORY only inside [WNW, E)
	for (const [o, expected] of [
		[Orient.WNW, true],
		[Orient.NW, true],
		[Orient.E, false],
		[Orient.S, false],
	]) {
		const ctx = drawCtx({ transparency: IE_VVC.MIRRORY, orientation: o });
		ScriptedAnimation.prototype.draw.call(ctx, new Point(0, 0), WHITE, 0, 0);
		assert.equal(Boolean(ctx.blits[0][4] & BlitFlags.MIRRORY), expected, `orientation ${o}`);
	}
});

test("Draw: the sprite blit carries the palette and BLENDED, and a light blits after it (:646–653)", () => {
	const ctx = drawCtx({ light: "LIGHT" });
	ScriptedAnimation.prototype.draw.call(ctx, new Point(0, 0), WHITE, 0, 0);
	assert.equal(ctx.blits.length, 2);
	const [kind, frame, pal, , flags] = ctx.blits[0];
	assert.equal(kind, "sprite");
	assert.equal(frame, "FRAME");
	assert.equal(pal, "PAL");
	assert.ok(flags & BlitFlags.BLENDED, "always ORed in");
	assert.equal(ctx.blits[1][0], "light");
	assert.equal(ctx.blits[1][1], "LIGHT");
});
