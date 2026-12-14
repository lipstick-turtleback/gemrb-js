// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/runtime/clocks.md §"Viewport, fades and shake" — the fade-alpha
// half of the paragraph that used to end "the alpha values are not pinned". The step count
// is passed in here instead of sampled, so the whole law below the millisecond channel is
// arithmetic on the counters:
//   GlobalTimer.cpp:193–234  DoFadeStep (count) — the fallback limb, the fade-to ramp and
//                            the reverse ramp.
//   GlobalTimer.cpp:215      `wm->FadeColor.a = 255 * (double(fadeToMax - fadeToCounter) /
//                            fadeToMax / fadeToFactor)` — a double expression assigned to an
//                            `unsigned char` (RGBAColor.h:15), so the low end truncates.
//   GlobalTimer.h:24–25      fadeToFactor is a "divisor to limit maximum target opacity by",
//                            fadeFromFactor the same for the starting opacity: a bigger
//                            factor dims the ramp, it does not shorten it.
//   GlobalTimer.cpp:208–213  `if (count > fadeToCounter) … fadeToFactor = 1;` — an overshoot
//                            resets the divisor, equality (`count == fadeToCounter`) does not.
//   GlobalTimer.cpp:196–206  fadeOutFallback: decremented once per call, clears alpha and
//                            returns at zero, and is incremented back while a fade-to runs.
//   GlobalTimer.cpp:218–232  the reverse ramp; its up-arm clamp tests fadeToCounter, which is
//                            zero in this arm, so the clamp is dead and the divisor survives.
//   GlobalTimer.cpp:236–250  SetFadeToColor: a zero duration reuses the last one, which
//                            Update seeds from Time.fade_default (GlobalTimer.cpp:139–140).
import assert from "node:assert/strict";
import test from "node:test";
import { GlobalTimer } from "../../../packages/engine/src/core/GlobalTimer.js";
import { Region } from "../../../packages/engine/src/core/Region.js";
import { SDL_SetRenderDrawColor } from "../../../packages/sdl/src/SDL_render.js";

/** The engine's own fade state; every call below supplies the step count explicitly. */
function fadeTimer({ fadeReset = 150, fadeDefault = 20, services = {} } = {}) {
	const fadeColor = { a: 0 };
	const timer = new GlobalTimer({
		time: { ticksPerSec: 15, fade_default: fadeDefault, fade_reset: fadeReset },
		windowManager: { fadeColor },
		...services,
	});
	return { timer, fadeColor };
}

test("a fade-to ramps alpha as trunc(255 × elapsed / max), one row per step", () => {
	const { timer, fadeColor } = fadeTimer();
	timer.setFadeToColor(20, 1); // GlobalTimer.cpp:245–250 — max = remaining = 20, divisor 1
	const alphas = [];
	for (let i = 0; i < 20; i++) {
		timer.doFadeStep(1);
		alphas.push(fadeColor.a);
	}
	// The literal ramp 255·k/20 truncated; 12.75 is 12, 25.5 is 25, 63.75 is 63, …
	assert.deepEqual(
		alphas,
		[12, 25, 38, 51, 63, 76, 89, 102, 114, 127, 140, 153, 165, 178, 191, 204, 216, 229, 242, 255],
	);
	// The ramp is done: the divisor is untouched by the completing step (equality, :208–212).
	assert.deepEqual([timer.fadeToCounter, timer.fadeToFactor], [0, 1]);
	assert.equal(timer.isFading(), false);
});

test("fadeToFactor is a target-opacity divisor: 2 stops the fade at 127, not at half time", () => {
	const { timer, fadeColor } = fadeTimer();
	timer.setFadeToColor(20, 2);
	const seen = {};
	for (let i = 1; i <= 20; i++) {
		timer.doFadeStep(1);
		if (i === 1 || i === 8 || i === 20) seen[i] = fadeColor.a;
	}
	// 255·1/20/2 = 6.375 → 6; 255·8/20/2 = 51; the completed fade only reaches 127.5 → 127.
	assert.deepEqual(seen, { 1: 6, 8: 51, 20: 127 });
	assert.equal(timer.fadeToFactor, 2, "a step that lands exactly on zero keeps the divisor");

	// An overshoot resets the divisor to one (:208–213), so the same fade reaches full alpha.
	const second = fadeTimer();
	second.timer.setFadeToColor(2, 2);
	second.timer.doFadeStep(3); // 3 > 2 → remaining 0, factor 1
	assert.deepEqual([second.timer.fadeToCounter, second.timer.fadeToFactor], [0, 1]);
	assert.equal(second.fadeColor.a, 255);
});

test("the FADE_RESET fallback clears a stuck fade only once the ramp has finished", () => {
	const { timer, fadeColor } = fadeTimer({ fadeReset: 3 });
	timer.setFadeToColor(5, 1); // :247 — fallback starts at Time.fade_reset
	assert.equal(timer.fadeOutFallback, 3);
	const trace = [];
	for (let i = 0; i < 8; i++) {
		timer.doFadeStep(1);
		trace.push([timer.fadeOutFallback, timer.fadeToCounter, fadeColor.a]);
	}
	// While the fade-to runs, :206 increments the fallback back: it stays 3 for the whole ramp.
	assert.deepEqual(trace, [
		[3, 4, 51],
		[3, 3, 102],
		[3, 2, 153],
		[3, 1, 204],
		[3, 0, 255],
		// The ramp is over; now the fallback counts down and only the third call clears alpha.
		[2, 0, 255],
		[1, 0, 255],
		[0, 0, 0],
	]);
	assert.equal(timer.isFading(), false, "the fallback alone never blocks the world (:35)");
});

test("the reverse ramp dims from 255/factor to 0, and its up-arm clamp is dead code", () => {
	const { timer, fadeColor } = fadeTimer();
	timer.setFadeFromColor(20, 2); // :253–264 — fallback cleared, max 20, divisor 2
	const alphas = [];
	for (let i = 0; i < 20; i++) {
		timer.doFadeStep(1);
		alphas.push(fadeColor.a);
	}
	// 255·(20−k)/20/2, truncated: 121.125 → 121 … 6.375 → 6 … 0.
	assert.deepEqual([alphas[0], alphas[10], alphas[18], alphas[19]], [121, 57, 6, 0]);
	assert.equal(alphas.length, 20);
	// :227 clamps `fadeToCounter`, which is zero whenever this arm runs — so the divisor is
	// never reset and the starting opacity stays limited for the whole ramp.
	assert.deepEqual([timer.fadeToCounter, timer.fadeFromCounter], [0, 20]);
	assert.equal(timer.fadeFromFactor, 2);
});

test("a reverse overshoot clamps back to the maximum and leaves a signed alpha in the port", () => {
	const { timer, fadeColor } = fadeTimer();
	timer.setFadeFromColor(5, 1);
	timer.doFadeStep(8); // 0 + 8 overshoots the maximum of 5
	// :232 — 255·(5−8)/5 is −153: upstream assigns that double to an `unsigned char`
	// (RGBAColor.h:15), a conversion C++ leaves undefined; the port's fadeColor.a keeps the
	// signed value and the SDL seam is what masks it (`a & 0xff`, SDL_render.js:411).
	assert.equal(fadeColor.a, -153);
	assert.equal(timer.fadeFromCounter, 8);
	timer.doFadeStep(1); // :219–221 — the down-arm subtracts
	assert.deepEqual([timer.fadeFromCounter, fadeColor.a], [7, -102]);
	timer.doFadeStep(3); // 7 − 3 = 4 crosses the maximum → clamped, divisor reset
	assert.deepEqual([timer.fadeFromCounter, timer.fadeFromFactor, fadeColor.a], [5, 1, 0]);
	// The seam masks the signed channel into the byte the usual C++ conversion yields:
	// SDL_render.js:411 `a & 0xff` — −153 becomes 103, the same byte C++ would store.
	const renderer = {};
	SDL_SetRenderDrawColor(renderer, 0, 0, 0, -153);
	assert.equal(renderer.drawColor.a, 103);
});

test("SetFadeToColor(0) reuses the last duration, seeded from Time.fade_default", () => {
	// Update reaches its `lastFadeDuration == 0` seed (:139–140) only with a control present.
	const timer = new GlobalTimer({
		getMilliseconds: () => 500,
		gameControl: {
			viewport: () => new Region(0, 0, 640, 480),
			inDialog: () => false,
			getDialogueFlags: () => 0,
		},
	});
	timer.update(); // startTime = 0 → baseline 500, no seed yet
	timer.update(); // the seed runs before the viewport check
	assert.equal(timer.lastFadeDuration, 20, "fade_default from the injected TimeStruct");
	timer.setFadeToColor(0);
	assert.deepEqual([timer.fadeToCounter, timer.fadeToMax], [20, 20]);
	// A nonzero duration is remembered and reused by both fades (:238–243, :255–259).
	timer.setFadeToColor(7);
	timer.setFadeToColor(0);
	assert.equal(timer.fadeToCounter, 7);
	timer.setFadeFromColor(0);
	assert.deepEqual([timer.fadeFromMax, timer.lastFadeDuration], [7, 7]);
});
