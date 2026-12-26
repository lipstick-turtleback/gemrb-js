// r1516 — fx_tint_screen (PSTOpcodes.cpp:447–597, opcode 0xc3 "TintScreen"). PST's screen fade is
// the last PST-only opcode that had no handler; it never tints actors despite the name, it walks
// WindowManager::FadeColor in constant steps and drives GlobalTimer's two fade counters per
// Parameter2 mode. Everything it touches lives outside an actor, so the handler runs entirely on
// injected seams (`getFadeColor`/`setFadeColor`/`addFadeColor`, `setFade*Color`, audio,
// `hasFeature`) — exactly the pattern fx_flash_screen already uses.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { buildPstOpcodes, FX_DURATION, FX_RESULT } from "../src/index.js";

// The handler's ctx is captured by the builder (`wrap` injects it), so each case builds its own.
const desc = (ctx = {}) => buildPstOpcodes(ctx).find((d) => d.name === "TintScreen");

// A recording ctx: every seam the handler may reach, with the fade colour held in a variable.
const makeCtx = ({
	fade = new Color(0, 0, 0, 0),
	eeEffects = false,
	ticks = 15,
	gameTime = 0,
} = {}) => {
	const rec = { fadesTo: [], fadesFrom: [], adds: [], sets: [], calls: [], sounds: 0, fade };
	const ctx = {
		hasFeature: (flag) => (flag === 13 /* GFFlags.HAS_EE_EFFECTS */ ? eeEffects : false),
		getFadeColor: () => rec.fade,
		setFadeColor: (c) => {
			rec.sets.push(c);
			rec.fade = c;
		},
		addFadeColor: (c) => {
			rec.adds.push(c);
			rec.fade = new Color(rec.fade.r + c.r, rec.fade.b + c.b, rec.fade.g + c.g, rec.fade.a + c.a);
		},
		setFadeToColor: (count, factor = 1) => {
			rec.fadesTo.push([count, factor]);
			rec.calls.push(`to ${count} ${factor}`);
		},
		setFadeFromColor: (count, factor = 1) => {
			rec.fadesFrom.push([count, factor]);
			rec.calls.push(`from ${count} ${factor}`);
		},
		defaultTicksPerSec: ticks,
		playScreenAction: () => {
			rec.sounds++;
		},
		getGameTime: () => rec.gameTime ?? gameTime,
	};
	rec.gameTime = gameTime;
	return { ctx, rec };
};

const mkFx = (over = {}) => ({
	FirstApply: 0,
	Parameter1: 0,
	Parameter2: 0,
	Parameter3: 0,
	Parameter4: 0,
	Parameter5: 0,
	Parameter6: 0,
	Duration: 0,
	TimingMode: FX_DURATION.INSTANT_LIMITED,
	IsVariable: 0,
	SourceRef: "SPWI115",
	CasterID: 3,
	...over,
});

const run = (fx, opts) => {
	const { ctx, rec } = makeCtx(opts);
	const result = desc(ctx).fn(null, null, fx);
	return { result, rec, fx };
};

test("r1516: TintScreen is registered like upstream (0xc3, EFFECT_NO_ACTOR)", () => {
	const d = desc();
	assert.ok(d, "TintScreen must be registered");
	assert.equal(d.opcode, -1); // seeded -1 upstream; 0xc3 comes from effects.ids at init
	assert.equal(d.flags, 4 /* EFFECT_NO_ACTOR */);
});

test("r1516: mode 1 fades to dark and straight back (order matters)", () => {
	const { result, rec } = run(mkFx({ Parameter2: 1 }));
	assert.equal(result, FX_RESULT.NOT_APPLIED);
	// SetFadeToColor resets fadeFromCounter, so To must be issued before From (:516–519).
	assert.deepEqual(rec.fadesTo, [[15, 2]]);
	assert.deepEqual(rec.fadesFrom, [[15, 2]]);
	// The two seams are separate state; the law is the *order* across them.
	assert.deepEqual(rec.calls, ["to 15 2", "from 15 2"]);
});

test("r1516: mode 2 fades to dark then snaps back to light", () => {
	const { result, rec } = run(mkFx({ Parameter2: 2 }));
	assert.equal(result, FX_RESULT.NOT_APPLIED);
	assert.deepEqual(rec.fadesTo, [[15, 2]]);
	assert.deepEqual(rec.fadesFrom, [[1, 2]]);
});

test("r1516: mode 9 inverts instantly with half-second fades", () => {
	const { result, rec } = run(mkFx({ Parameter2: 9, Parameter1: 0xffffffff }));
	assert.equal(result, FX_RESULT.NOT_APPLIED);
	assert.equal(rec.sets.length, 1);
	assert.equal(rec.sets[0].packed(), 0x000000ff, "mode 9 sets FadeColor to ColorBlack");
	assert.deepEqual(rec.fadesTo, [[7, 1]]); // defaultTicksPerSec/2 = 15/2, integer division
	assert.deepEqual(rec.fadesFrom, [[7, 1]]);
});

test("r1516: mode 10 goes black and only arms the fade-in on first apply", () => {
	const first = run(mkFx({ Parameter2: 10, FirstApply: 1 }));
	assert.equal(first.result, FX_RESULT.APPLIED);
	assert.deepEqual(first.rec.fadesTo, [[1, 1]]);

	const later = run(mkFx({ Parameter2: 10 }));
	assert.deepEqual(later.rec.fadesTo, [], "the fade to colour is FirstApply-only");
	assert.deepEqual(later.rec.fadesFrom, [[1, 1]]);
});

test("r1516: mode 100 clears the tint, mode 200 kills the fade, mode 8 does nothing", () => {
	assert.equal(run(mkFx({ Parameter2: 100 })).rec.sets[0].packed(), 0x00000000);
	const m200 = run(mkFx({ Parameter2: 200 }));
	assert.equal(m200.result, FX_RESULT.NOT_APPLIED);
	assert.deepEqual(m200.rec.fadesTo, [[1, 1]]);
	assert.deepEqual(m200.rec.fadesFrom, [[1, 1]]);
	const m8 = run(mkFx({ Parameter2: 8 }));
	assert.equal(m8.result, FX_RESULT.NOT_APPLIED);
	assert.equal(m8.rec.fadesTo.length + m8.rec.fadesFrom.length, 0);
});

test("r1516: mode 101 stops early for a permanent duration unless it IS the start tint", () => {
	// tintMax != tintNone (the fade colour is not transparent) → permanent bails after arming the fade.
	const permanent = run(
		mkFx({
			Parameter2: 101,
			Parameter1: 0x40,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
			FirstApply: 1,
		}),
	);
	assert.equal(permanent.result, FX_RESULT.NOT_APPLIED);
	assert.deepEqual(permanent.rec.fadesTo, [[1, 1]]);
	assert.deepEqual(permanent.rec.fadesFrom, []);
});

test("r1516: an unknown mode logs and does nothing", () => {
	// 999 has neither bit 8 (so the step path runs) nor a case of its own.
	const { result, rec } = run(mkFx({ Parameter2: 999, FirstApply: 1, Duration: 10 }));
	assert.equal(result, FX_RESULT.NOT_APPLIED);
	assert.equal(rec.fadesTo.length + rec.fadesFrom.length, 0);
});

test("r1516: the fade colour is forced to half-alpha black without EE effects", () => {
	// FirstApply with a 10-tick duration: Parameter4 = Duration - GameTime = 10 steps, and
	// Parameter3 starts at the same count, so exactly one step is applied this tick.
	const fx = mkFx({ Parameter2: 5, FirstApply: 1, Duration: 10 });
	const { result, rec } = run(fx);
	assert.equal(result, FX_RESULT.APPLIED);
	assert.equal(fx.Parameter4, 10, "the step count is estimated from the remaining duration");
	assert.equal(fx.Parameter3, 9, "one step was walked");
	assert.equal(rec.adds.length, 1);
	// Upstream replaces the spell's light grey with ColorBlack at alpha 0x80 unless the game has EE
	// effects (:454–460); the step is (that colour - start) / 10, so its alpha is 0x80/10 = 12.
	assert.equal(rec.adds[0].a, 12, "non-EE forces black at alpha 0x80");
	assert.equal(fx.Parameter6, 16, "mode 5 arms toTime+1 ticks of fade-in on first apply");
	assert.deepEqual(rec.fadesTo, [[15, 2]]);
});

test("r1516: with EE effects the passed colour is used, not the forced black", () => {
	// Parameter1 packs through Color::FromABGR, so 0x0000ff00 gives alpha 0 — a step with alpha 0.
	const fx = mkFx({ Parameter2: 5, FirstApply: 1, Duration: 10, Parameter1: 0x0000ff00 });
	const { rec } = run(fx, { eeEffects: true });
	assert.equal(rec.adds.length, 1);
	assert.equal(rec.adds[0].a, 0, "EE keeps the spell's own colour");
});

test("r1516: the constant step stops at the bounds (ColorBoundInfringed)", () => {
	// Start at white, target black: zip() (r*77 + b*154 + g*25) puts the start above tintMax from the
	// first tick, so ColorBoundInfringed returns 2 and no step is applied (:483–487).
	const fx = mkFx({ Parameter2: 5, FirstApply: 1, Duration: 10 });
	const { rec } = run(fx, { fade: new Color(255, 255, 255, 255) });
	assert.equal(rec.adds.length, 0, "the tint is already past the target bound");
	assert.equal(fx.Parameter3, 10, "so the step counter is untouched");
});

test("r1516: mode 5 holds the colour once the fade-in counter runs out", () => {
	// Not a first apply and Parameter6 already 0 → the hold branch writes FadeColor (:545–548).
	const fx = mkFx({ Parameter2: 5, Parameter5: 0x00000040, Parameter6: 0, Duration: 0 });
	const { rec } = run(fx);
	assert.equal(rec.sets.length, 1, "the hold branch sets FadeColor to the target");
	assert.deepEqual(rec.fadesFrom, [[15, 2]], "and fades back when the duration has expired");
});
