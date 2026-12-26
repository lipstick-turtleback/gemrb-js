// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GUIAnimation.cpp core/GUI/GUIAnimation.h
// Purpose: GUIAnimation implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/GUI/GUIAnimation.h/.cpp (round 1018).
//
// DEVIATION (documented in decisions.md r1018): upstream GUIAnimation's default
// constructor reads the global clock (GUIAnimation.h:28 `GetMilliseconds()`); the
// port has no global core/TimeStruct, so the clock is INJECTED as the `now`
// parameter (defaults to 0). Callers that construct timed animations (Button,
// GUIScript) pass `manager.services.getMilliseconds()`.
//
// DEVIATION: upstream exposes the current value via `Current()` and plays-state via
// `explicit operator bool()`; JS has no operator overloading, so the protected
// `current` field is public and `isPlaying()` ports operator bool (GUIAnimation.h:32–35).

import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";

/** GUIAnimation<T> (GUIAnimation.h:17–52) — value animation driven by absolute time. */
export class GUIAnimation {
	constructor(begintime = 0) {
		this.begintime = begintime; // GUIAnimation.h:19
		this.current = undefined; // GUIAnimation.h:20 (T default-constructed upstream)
	}

	/** explicit operator bool (GUIAnimation.h:32–35) — "still playing". */
	isPlaying() {
		return !this.hasEnded();
	}

	/** Next (GUIAnimation.h:41–46): once ended, GenerateNext is never called again. */
	next(time) {
		if (this.hasEnded() === false) {
			this.current = this.generateNext(time);
		}
		return this.current;
	}

	/** Current (GUIAnimation.h:48–51) — ported as the public `current` field. */

	/** GenerateNext / HasEnded (GUIAnimation.h:53–54) — pure virtual. */
	generateNext(_time) {
		throw new Error("GUIAnimation::GenerateNext is abstract");
	}
	hasEnded() {
		throw new Error("GUIAnimation::HasEnded is abstract");
	}
}

/** ColorCycle (GUIAnimation.h:80–92, GUIAnimation.cpp:10–27) — the 8-step "selected" shimmer. */
export class ColorCycle {
	/** ColorCycleSteps (GUIAnimation.cpp:10): "so far everything we need uses this cycle". */
	static steps = [6, 4, 2, 0, 2, 4, 6, 8];

	constructor(speed) {
		this.step = 0; // GUIAnimation.h:75
		this.speed = speed ?? 0; // GUIAnimation.h:76
	}

	/** AdvanceTime (GUIAnimation.cpp:13–16). tick_t is `unsigned long`
	 * (globals.h:160) — 64-bit on LP64, NOT 32-bit, so this is an unsigned 64-bit
	 * shift: `Math.floor(time / 2**speed)` keeps every millisecond the host clock
	 * reports instead of truncating to 2^32. A negative operand (ColorAnimation
	 * advances with `time - timeOffset`) shifts the same low three bits as the
	 * unsigned wrap, so the `& 7` phase stays right either way.
	 * r1680 W10-UIC-8: `>>>` truncated to uint32 on a false "GetMilliseconds() is
	 * already 32-bit" claim. */
	advanceTime(time) {
		this.step = ColorCycle.steps[(Math.floor(time / 2 ** this.speed) & 7) >>> 0];
	}

	/** Blend (GUIAnimation.cpp:18–27) — weighted mix; "we dont waste our time with the alpha". */
	blend(c1, c2) {
		const step = this.step;
		return new Color(
			(c1.r * step + c2.r * (8 - step)) >> 3,
			(c1.g * step + c2.g * (8 - step)) >> 3,
			(c1.b * step + c2.b * (8 - step)) >> 3,
			c1.a,
		);
	}

	/** Step (GUIAnimation.h:86–89). */
	stepValue() {
		return this.step;
	}
}

/**
 * GlobalColorCycle (GUIAnimation.cpp:11) — "used to synchronize the various
 * 'selected' Actor color animations" (GUIAnimation.h:88–89). Upstream advances it
 * once per frame from the main loop (Interface.cpp:1061 `GlobalColorCycle.AdvanceTime(time)`);
 * consumers: Button::DrawSelf pulsating border (Button.cpp:234),
 * GameControl.cpp:319/401 and Selectable.cpp:45.
 */
export const globalColorCycle = new ColorCycle(7);

/** PointAnimation (GUIAnimation.h:64–81, GUIAnimation.cpp:29–53) — linear lerp of a Point. */
export class PointAnimation extends GUIAnimation {
	constructor(begin, end, duration, now = 0) {
		super(now); // GUIAnimation() default: begintime = GetMilliseconds() — injected
		this.begin = begin ?? new Point();
		this.end = end ?? new Point();
		this.endtime = this.begintime + duration; // GUIAnimation.h:65 (declared :59)
		this.next(this.begintime); // GUIAnimation.h:67
	}

	/** HasEnded (GUIAnimation.cpp:29–32). */
	hasEnded() {
		return this.current?.equals?.(this.end) ?? false;
	}

	/** GenerateNext (GUIAnimation.cpp:34–48) — lerp; truncation at the Point assignment kept. */
	generateNext(curTime) {
		if (curTime < this.endtime) {
			const deltax = this.end.x - this.begin.x;
			const deltay = this.end.y - this.begin.y;
			const deltaT = this.endtime - this.begintime;
			const p = new Point();
			p.x = Math.trunc((deltax * (curTime - this.begintime)) / deltaT);
			p.y = Math.trunc((deltay * (curTime - this.begintime)) / deltaT);
			return this.begin.add ? this.begin.add(p) : new Point(this.begin.x + p.x, this.begin.y + p.y);
		} else {
			return this.end;
		}
	}
}

/**
 * ColorAnimation (GUIAnimation.h:97–112, GUIAnimation.cpp:50–59) — "fast optionally
 * infinitely repeating transition between 2 colors" via the 7-speed ColorCycle.
 * Default-constructed (no args) mirrors `ColorAnimation() = default` (GUIAnimation.h:100):
 * ended immediately (current == end == Color()), so Button's default overlayAnim
 * behaves as a no-op tint (GUIAnimation.cpp:52).
 */
export class ColorAnimation extends GUIAnimation {
	constructor(begin, end, repeat, now = 0) {
		super(now); // GUIAnimation() default: begintime = GetMilliseconds() — injected
		if (begin === undefined) {
			// ColorAnimation() = default — every member keeps its default initializer.
			this.begin = new Color();
			this.end = new Color();
			this.repeat = false;
			this.cycle = new ColorCycle(0); // ColorCycle cycle { 0 } (GUIAnimation.h:102)
			this.timeOffset = 0;
			this.current = new Color();
			return;
		}
		this.begin = new Color(begin.r, begin.g, begin.b, begin.a);
		this.end = new Color(end.r, end.g, end.b, end.a);
		this.repeat = repeat ?? false;
		this.cycle = new ColorCycle(7); // the cycle(7) initialiser, GUIAnimation.h:109
		// "we don't handle alpha, if we need it revisit this." (GUIAnimation.h:105–107)
		this.begin.a = 0xff;
		this.end.a = 0xff;
		// timeOffset = (GetMilliseconds() >> 7) & 7; "we want to start at the frame that is 0"
		// (GUIAnimation.h:116) over the 64-bit unsigned tick_t (globals.h:160) — the
		// host clock's full value, not a uint32 truncation (r1680 W10-UIC-8).
		this.timeOffset = (Math.floor(now / 128) & 7) >>> 0;
		// Port deviation (rule 25; PORTRAIT-FLASH-1): upstream leaves `current` at Color() until the
		// first DidDraw, so a portrait was painted black for one frame at every loss of hit points.
		this.current = new Color(begin.r, begin.g, begin.b, 0xff);
	}

	/** GenerateNext (GUIAnimation.cpp:50–54) — note the reversed Blend(end, begin). */
	generateNext(time) {
		this.cycle.advanceTime(time - this.timeOffset);
		return this.cycle.blend(this.end, this.begin);
	}

	/** HasEnded (GUIAnimation.cpp:56–59) — repeating never ends. */
	hasEnded() {
		return this.repeat ? false : (this.current?.equals?.(this.end) ?? false);
	}
}

/** SpriteAnimation (GUIAnimation.h:124, GUIAnimation.cpp:61–82) — a BAM Animation wrapper. */
export class SpriteAnimation extends GUIAnimation {
	constructor(anim) {
		super(0); // GUIAnimation(/*anim->starttime*/ 0) — GUIAnimation.cpp:62
		if (!anim) throw new Error("SpriteAnimation: null animation (GUIAnimation.cpp:64 assert)");
		this.anim = anim;
		this.current = anim.currentFrame(); // GUIAnimation.cpp:65
	}

	/** Animation::Flags& flags + gameAnimation reference members (GUIAnimation.h:125–126) — getters. */
	get flags() {
		return this.anim.flags;
	}
	get gameAnimation() {
		return this.anim.gameAnimation;
	}

	/** GenerateNext (GUIAnimation.cpp:68–72): null frame keeps the current sprite. */
	generateNext(_time) {
		const frame = this.anim.nextFrame();
		return frame ?? this.current;
	}

	/** HasEnded (GUIAnimation.cpp:74–77). */
	hasEnded() {
		return this.anim.endReached;
	}

	/** IsActive (GUIAnimation.cpp:79–82). */
	isActive() {
		return this.anim ? this.anim.isActive() : false;
	}
}
