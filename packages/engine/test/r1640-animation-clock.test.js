// r1640 pins (reports: docs/engine/archive/audits/audit-wave7-report.md, docs/engine/archive/audits/audit-wave9-report.md):
//  - wave-7 F13 / w9-scriptable residual: `Animation` defaulted its time source to a fresh
//    `Date.now()` closure, a second clock beside the engine's (Animation.cpp:64,89
//    `GetMilliseconds()`);
//  - wave-7 F14 / w9-scriptable residual: no guards on the degenerate fps cases — pinned
//    here as *terminating* rather than changed (upstream has no bound either, rule 21);
//  - wave-7 W7-13: the AreaAnimation header claimed its ERROR logs were omitted.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Animation, AnimationFlags, setAnimationClock } from "@gemrb-js/formats/core/Animation.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { setTimerClock } from "../src/core/Interface.js";

/** A Sprite2D stand-in: Frame region + renderFlags (Animation.cpp:26–30 reads Frame). */
function frame() {
	return { Frame: new Region(0, 0, 1, 1), renderFlags: 0 };
}

test("r1640 wave-7 F13: an Animation without a clock follows the engine clock", () => {
	let now = 1000;
	setTimerClock(() => now); // Interface::SetTimerClock is the one host clock
	try {
		const anim = new Animation([frame(), frame()], 10); // 100 ms per frame
		anim.flags = AnimationFlags.Active;
		anim.starttime = 0;
		anim.nextFrame();
		assert.equal(anim.starttime, 1000, "NextFrame read the installed clock, not Date.now");
		now = 1200; // 200 ms later: two frames of 100 ms elapsed
		anim.nextFrame();
		assert.equal(anim.starttime, 1200, "the clock advanced and the frame budget was spent");
	} finally {
		setTimerClock(null);
	}
});

test("r1640 wave-7 F13: an explicit option still wins over the installed clock", () => {
	let installed = 0;
	setAnimationClock(() => {
		installed += 1;
		return 5000;
	});
	try {
		const anim = new Animation([frame()], 10, { getMilliseconds: () => 42 });
		anim.flags = AnimationFlags.Active;
		anim.nextFrame();
		assert.equal(anim.starttime, 42);
		assert.equal(installed, 0, "the per-instance clock is not consulted");
	} finally {
		setAnimationClock(null);
	}
});

test("r1640 wave-7 F14: degenerate fps values terminate (no hang, no NaN-freeze on the 0 case)", () => {
	let now = 0;
	setAnimationClock(() => now);
	try {
		// fps > 1000 → delta 0 → the division yields Infinity; ToInt32(Infinity) is 0, so
		// the frame index advances by 0 and the call returns a frame (Animation.cpp:107–111
		// has no guard either — the port keeps upstream's arithmetic, rule 11).
		const fast = new Animation([frame(), frame(), frame()], 5000);
		fast.flags = AnimationFlags.Active;
		for (let i = 0; i < 5; i++) {
			now += 1;
			assert.doesNotThrow(() => fast.nextFrame());
		}
		assert.ok(fast.frameIdx >= 0 && fast.frameIdx < fast.getFrameCount());

		// fps 0 → delta Infinity → `time - starttime >= delta` is never true, so the frame
		// never advances: frozen, not looping. The loop still terminates.
		const frozen = new Animation([frame(), frame()], 0);
		frozen.flags = AnimationFlags.Active;
		for (let i = 0; i < 5; i++) {
			now += 1000;
			assert.doesNotThrow(() => frozen.nextFrame());
		}
		assert.equal(frozen.frameIdx < frozen.getFrameCount(), true);

		// zero frames: getFrameCount() is 0, the modulo would be NaN — the empty-frame branch
		// resets to 0 and marks the end (Animation.cpp:114–122).
		const empty = new Animation([], 10);
		empty.flags = AnimationFlags.Active;
		now += 500;
		assert.doesNotThrow(() => empty.nextFrame());
		assert.equal(empty.frameIdx, 0);

		// a synced slave with no frames must not divide by zero into a hang
		const master = new Animation([frame()], 10);
		master.flags = AnimationFlags.Active;
		assert.doesNotThrow(() => empty.getSyncedNextFrame(master));
	} finally {
		setAnimationClock(null);
	}
});
