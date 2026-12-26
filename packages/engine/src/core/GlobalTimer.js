// GemRB port metadata (generated)
// Upstream: core/GlobalTimer.cpp core/GlobalTimer.h
// Purpose: GlobalTimer implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/GlobalTimer.h + GlobalTimer.cpp (round 317, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The real-time fade/shake/viewport state machine that drives the game tick.
// The host/orchestration reads (GameControl viewport, WindowManager fade color,
// Game/Map update calls, platform milliseconds, TimeStruct) arrive via an
// injected `services` object; the counter/interpolation law is 1:1. The
// fade-alpha math keeps the upstream double-precision expression.

import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { RandomPoint } from "@gemrb-js/formats/core/RNG.js";
import { distance } from "./Core.js";
import { DF_FREEZE_SCRIPTS } from "./GUI/GameControlDefs.js";

export { DF_FREEZE_SCRIPTS };

export class GlobalTimer {
	constructor(services = {}) {
		this.services = services;
		this.startTime = 0; // forcing an update
		this.lastFadeDuration = 0;
		this.fadeToCounter = 0;
		this.fadeToMax = 0;
		this.fadeOutFallback = 0;
		this.fadeFromCounter = 0;
		this.fadeFromMax = 0;
		this.fadeToFactor = 1; // divisor limiting max target opacity
		this.fadeFromFactor = 1; // divisor limiting starting opacity
		this.shakeCounter = 0;
		this.shakeVec = new Point(0, 0);
		this.goal = new Point(-1, -1); // move viewport to this coordinate
		this.speed = 0;
		this.currentVP = new Region();
	}

	/**
	 * `timer = GlobalTimer()` (Interface.cpp:837) — the HandleFlags teardown
	 * constructs a FRESH timer, and `GlobalTimer() noexcept = default`
	 * (GlobalTimer.h:47) is exactly the member-initialiser list above: every
	 * counter back to zero, `fadeToFactor`/`fadeFromFactor` 1, the goal point
	 * invalid, the viewport region empty. That clears a running cutscene's fade,
	 * screen shake and viewport pan before the next game loads.
	 *
	 * Deviation (thin seam): C++ can rebind the `timer` member, so a stale holder
	 * dies with it; JS objects are shared by reference with the script runtime and
	 * the host (`eng.timer`), so the port re-initialises the same instance in place
	 * instead of swapping it. Same observable state, no dangling references.
	 */
	reset() {
		this.startTime = 0; // forcing an update
		this.lastFadeDuration = 0;
		this.fadeToCounter = 0;
		this.fadeToMax = 0;
		this.fadeOutFallback = 0;
		this.fadeFromCounter = 0;
		this.fadeFromMax = 0;
		this.fadeToFactor = 1;
		this.fadeFromFactor = 1;
		this.shakeCounter = 0;
		this.shakeVec = new Point(0, 0);
		this.goal = new Point(-1, -1);
		this.speed = 0;
		this.currentVP = new Region();
	}

	svc() {
		return {
			getMilliseconds: () => 0,
			time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
			gameControl: null,
			windowManager: { fadeColor: { a: 0 } },
			game: null,
			...this.services,
		};
	}

	/** Freeze (GlobalTimer.cpp:18–31). */
	freeze() {
		const { getMilliseconds, game } = this.svc();
		const thisTime = getMilliseconds();
		if (this.updateViewport(thisTime) === false) return;
		this.startTime = thisTime;
		if (!game) return;
		// GlobalTimer.cpp:30 increments an `ieDword` (Game.h:254), so it wraps at 2^32.
		game.realTime = (game.realTime + 1) >>> 0;
	}

	/** IsFading (GlobalTimer.cpp:33–36). */
	isFading() {
		return this.fadeToCounter || this.fadeFromCounter !== this.fadeFromMax;
	}

	/** ViewportIsMoving (GlobalTimer.cpp:38–41). */
	viewportIsMoving() {
		return (
			this.shakeCounter || (!this.goal.isInvalid() && !this.goal.equals(this.currentVP.origin))
		);
	}

	/**
	 * `currentVP = gc->Viewport()` — a Region **copy** (Region's copy ctor,
	 * Region.cpp:110–112). JS must copy explicitly: `gc.viewport` hands back the live
	 * Region, and keeping the reference made `currentVP.origin` track the camera instead
	 * of snapshotting it, so DoStep's own `moveViewportTo(currentVP.origin, false)` was
	 * always a no-op (`differs` false) and took the "clamped" limb below.
	 */
	snapshotViewport(gameControl) {
		return new Region(gameControl.viewport());
	}

	/** SetMoveViewPort (GlobalTimer.cpp:43–60). */
	setMoveViewPort(p, spd, center) {
		const { gameControl } = this.svc();
		this.currentVP = this.snapshotViewport(gameControl);
		const target = new Point(p.x, p.y);
		if (center) {
			target.x -= Math.trunc(this.currentVP.w / 2);
			target.y -= Math.trunc(this.currentVP.h / 2);
		}
		if (this.goal.equals(target)) return;
		this.goal = target;
		this.speed = spd;
		if (this.speed === 0) {
			gameControl.moveViewportTo(this.goal, false);
			this.currentVP = this.snapshotViewport(gameControl);
		}
	}

	/** DoStep (GlobalTimer.cpp:63–105) — pan + shake interpolation. */
	doStep(count) {
		if (!this.viewportIsMoving()) {
			this.goal.invalidate();
			return;
		}
		const { gameControl } = this.svc();
		let p = new Point(this.currentVP.origin.x, this.currentVP.origin.y);
		if (!p.equals(this.goal) && !this.goal.isInvalid()) {
			const d = distance(this.goal, p);
			const magnitude = count * this.speed;
			if (d <= magnitude) {
				p = new Point(this.goal.x, this.goal.y);
			} else {
				const r = magnitude / d;
				p.x = Math.trunc((1 - r) * p.x + r * this.goal.x);
				p.y = Math.trunc((1 - r) * p.y + r * this.goal.y);
			}
		}
		if (!gameControl.moveViewportTo(p, false)) {
			// we have moved as close to the goal as possible
			// something must have set a goal beyond the map
			// update the goal just in case we are in a shake
			//
			// `goal = gc->Viewport().origin` (GlobalTimer.cpp:88) is a Point **copy** in
			// C++. Assigning the Region's live origin made `goal` an alias of the camera
			// position, so the `goal.Invalidate()` at the top of the next DoStep wrote the
			// invalid sentinel (-1,-1) straight into the viewport: the world raster drew
			// nothing (black screen) until something re-centred the camera. A critical hit
			// is enough to reach it — its shake sends `MoveViewportTo(p == origin)` here.
			const v = gameControl.viewport().origin;
			this.goal = new Point(v.x, v.y);
		}
		// shake is unbounded by map boundaries, additive to the pan
		if (this.shakeCounter > 0) {
			this.shakeCounter = Math.max(0, this.shakeCounter - count);
			if (this.shakeCounter) {
				// `Point shakeP = gc->Viewport().origin` (GlobalTimer.cpp:99) — a copy. The
				// port mutated the live origin in place, which moved the camera outside
				// MoveViewportUnlockedTo (no listener update, and `currentVP` saw it move).
				const o = gameControl.viewport().origin;
				const shakeP = new Point(o.x, o.y);
				const rnd = RandomPoint(
					-this.shakeVec.x,
					this.shakeVec.x,
					-this.shakeVec.y,
					this.shakeVec.y,
				);
				shakeP.x += rnd.x;
				shakeP.y += rnd.y;
				gameControl.moveViewportUnlockedTo(shakeP, false);
			}
		}
		this.currentVP = this.snapshotViewport(gameControl);
	}

	/** UpdateViewport (GlobalTimer.cpp:108–119). */
	updateViewport(thisTime) {
		const { time } = this.svc();
		const advance = thisTime - this.startTime;
		const interval = Math.trunc(1000 / time.ticksPerSec); // ms per tick
		if (advance < interval) return false;
		const count = Math.trunc(advance / interval);
		this.doStep(count);
		this.doFadeStep(count);
		return true;
	}

	/** Update (GlobalTimer.cpp:122–187) — the real-time game tick. */
	update() {
		const { getMilliseconds, gameControl, game, time } = this.svc();
		const thisTime = getMilliseconds();
		if (!this.startTime) {
			this.startTime = thisTime;
			return true;
		}
		if (!gameControl) {
			this.startTime = thisTime;
			return true;
		}
		if (this.lastFadeDuration === 0) {
			this.lastFadeDuration = time.fade_default;
		}
		if (this.updateViewport(thisTime) === false) return false;
		if (!game) {
			this.startTime = thisTime;
			return true;
		}
		const map = game.getCurrentArea();
		if (!map) {
			this.startTime = thisTime;
			return true;
		}
		// don't update scripts while fading/shaking
		if (this.isFading() || this.shakeCounter) {
			if (!this.fadeToCounter) map.updateFog();
			if (this.shakeCounter) map.updateProjectiles();
			// GlobalTimer.cpp:161 — `ieDword`, so the increment wraps at 2^32.
			if (thisTime) game.realTime = (game.realTime + 1) >>> 0;
			// upstream ab58a6bd9 (FADETIME-1): without this every frame counts all ticks since the fade began
			this.#settle(thisTime);
			return false;
		}
		if (!gameControl.inDialog() || !(gameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS)) {
			map.updateFog();
			map.updateEffects();
			map.updateProjectiles();
			if (thisTime) {
				game.advanceTime(1);
				if (!game.checkPartyBanter()) game.checkAreaComment();
				game.checkBored();
			}
		}
		// GlobalTimer.cpp:186 — `ieDword`, so the increment wraps at 2^32.
		if (thisTime) game.realTime = (game.realTime + 1) >>> 0;
		// GlobalTimer.cpp:183 resets startTime to "now", which quantises the tick rate to whole
		// multiples of the frame time (a 29 ms frame needs 3 frames per 66 ms tick ⇒ 11.5 tps, so
		// the game ran slow at 34 fps). Keep the remainder so the tick rate is independent of fps.
		// Documented deviation (docs/engine/decisions.md 2026-11-18).
		this.#settle(thisTime);
		return true;
	}

	/** The ticks up to now are done; what is left of the last one counts for the next. */
	#settle(thisTime) {
		const interval = Math.trunc(1000 / this.svc().time.ticksPerSec);
		this.startTime = thisTime ? thisTime - ((thisTime - this.startTime) % interval) : thisTime;
	}

	/** DoFadeStep (GlobalTimer.cpp:193–234). */
	doFadeStep(count) {
		const { windowManager } = this.svc();
		if (this.fadeOutFallback > 0) {
			--this.fadeOutFallback;
			if (this.fadeOutFallback === 0) {
				windowManager.fadeColor.a = 0;
				return;
			}
		}
		if (this.fadeToCounter) {
			if (this.fadeOutFallback > 0) ++this.fadeOutFallback;
			if (count > this.fadeToCounter) {
				this.fadeToCounter = 0;
				this.fadeToFactor = 1;
			} else {
				this.fadeToCounter -= count;
			}
			windowManager.fadeColor.a = Math.trunc(
				255 * ((this.fadeToMax - this.fadeToCounter) / this.fadeToMax / this.fadeToFactor),
			);
		} else if (this.fadeFromCounter !== this.fadeFromMax) {
			if (this.fadeFromCounter > this.fadeFromMax) {
				this.fadeFromCounter -= count;
				if (this.fadeFromCounter < this.fadeFromMax) {
					this.fadeFromCounter = this.fadeFromMax;
					this.fadeFromFactor = 1;
				}
			} else {
				this.fadeFromCounter += count;
				if (this.fadeToCounter > this.fadeFromMax) {
					this.fadeToCounter = this.fadeFromMax;
					this.fadeToFactor = 1;
				}
			}
			windowManager.fadeColor.a = Math.trunc(
				255 * ((this.fadeFromMax - this.fadeFromCounter) / this.fadeFromMax / this.fadeFromFactor),
			);
		}
	}

	/** SetFadeToColor (GlobalTimer.cpp:236–250) — 0 reuses last duration. */
	setFadeToColor(count, factor = 1) {
		const { time } = this.svc();
		let c = count;
		if (c) this.lastFadeDuration = c;
		else c = this.lastFadeDuration;
		this.fadeToCounter = c;
		this.fadeToMax = this.fadeToCounter;
		this.fadeOutFallback = time.fade_reset;
		this.fadeFromCounter = 0;
		this.fadeFromMax = 0;
		this.fadeToFactor = factor;
	}

	/** SetFadeFromColor (GlobalTimer.cpp:253–264). */
	setFadeFromColor(count, factor = 1) {
		let c = count;
		if (c) this.lastFadeDuration = c;
		else c = this.lastFadeDuration;
		this.fadeOutFallback = 0;
		this.fadeFromCounter = 0;
		this.fadeFromMax = c;
		this.fadeFromFactor = factor;
	}

	/** SetScreenShake (GlobalTimer.cpp:266–278). */
	setScreenShake(shake, count) {
		this.shakeVec.x = Math.abs(shake.x);
		this.shakeVec.y = Math.abs(shake.y);
		this.shakeCounter = Math.max(0, count + 1);
		if (this.goal.isInvalid()) {
			const { gameControl } = this.svc();
			// `currentVP = gc->Viewport(); goal = currentVP.origin;` (GlobalTimer.cpp:266–268)
			// — both copies upstream; the goal is a Point off the snapshot, never the
			// camera's own origin object (see snapshotViewport).
			this.currentVP = this.snapshotViewport(gameControl);
			this.goal = new Point(this.currentVP.origin.x, this.currentVP.origin.y);
			this.speed = 1000;
		}
	}
}
