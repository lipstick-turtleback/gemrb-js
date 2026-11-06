// Movable port: GemRB core/Scriptable/Movable.cpp. Sub-pixel navpx walking
// with fraction carry, scaleDeltas-paced ticks, collision lookahead and
// wall abandonment. Bump/backoff (the "actor bump" choreography) is a
// documented stub: blocked movement retries on the next 15-tick WalkTo
// window instead of playing the bump animation.
// SPDX-License-Identifier: GPL-2.0-or-later

import { STATE_CANTMOVE } from "./constants.js";
import { findPath, scaleDeltas } from "./pathfinder.js";

/** IE flags (Scriptable.h); in BG2 rate-mode walking speed is unaffected by
 * IF_RUNNING (Movable.cpp:319 takes walkScale from GetSpeed only) — it only
 * picks the RUN stance animation (Movable.cpp:531-533). */
export const IF_RUNNING = 0x800;

/**
 * GemRB gamedata->GetStepTime() — the INI "StepTime" value (Interface.cpp:1558).
 * BG2 ships 566 (unhardcoded/bg2/gemrb.ini:61); IWD1/IWD2 637, BG1 425.
 */
export const DEFAULT_STEP_TIME = 566;

/** GemRB reissues a lost path every 15 ticks (Movable.cpp WalkTo retry). */
export const PATH_RETRY_TICKS = 15;

/** px per "foot" along y (BG2: 1 ft = 16 px x, 12 px y; Core.cpp:171). */
const PX_PER_FOOT_Y = 12;

export class Movable {
	/**
	 * @param {{
	 *   actor: { pos: {x: number, y: number}, circleSize?: number, blocked?: boolean },
	 *   map: import("./map.js").AreaMap,
	 *   stepTime?: number,
	 * }} opts
	 */
	constructor({ actor, map, stepTime = DEFAULT_STEP_TIME }) {
		this.actor = actor;
		this.map = map;
		this.stepTime = stepTime;
		/** @type {Array<{x: number, y: number}>} pixel waypoints */
		this.path = null;
		this.pathIndex = 0;
		this.destination = null;
		this.requestedGoalDistance = 0;
		/** sub-pixel carry so <1 px/tick walks converge (Movable.cpp:408) */
		this.stepFractionX = 0;
		this.stepFractionY = 0;
		this.pathAbandoned = false;
		/** last actor that stopped the probe (MoveToObject arrival check) */
		this.blockedBy = null;
		this.lastTickStep = -1;
		this.inMove = false;
	}

	/**
	 * Actor::GetSpeed → CalculateSpeedFromRate (Actor.cpp:5343): GemRB turns the
	 * IE movement-rate stat into an inverted per-tick speed, 1500/rate. In BG2
	 * the rate comes from moverate.2da keyed by animation id, falling back to
	 * the south-walk animation's frame count (Actor.cpp:403-427) — reading the
	 * table is phase-6 data work; until then hosts set actor.movementRate.
	 * Encumbrance (GetEncumbranceFactor) is a phase-6 effect modifier.
	 */
	speed() {
		const rate = this.actor.movementRate ?? 9; // Actor.cpp:403 fallback
		return rate > 0 ? Math.floor(1500 / rate) : 0;
	}

	get hasPath() {
		return Array.isArray(this.path) && this.path.length > 0;
	}

	/**
	 * GemRB WalkTo: synchronous findPath (engine spec §4).
	 * @param {{x:number,y:number}} dest
	 * @param {number} [goalDistancePx] stop within this many px of dest
	 */
	walkTo(dest, goalDistancePx = 0) {
		if (!this.map.searchmap) {
			// pathfinding needs the nav grid (movement spec §4); GemRB walks
			// freely in gridless areas — not modeled yet.
			this.pathAbandoned = true;
			return false;
		}
		const goalDistanceCells = Math.round(goalDistancePx / PX_PER_FOOT_Y);
		const path = findPath(this.map.searchmap, this.actor.pos, dest, {
			circleSize: this.actor.circleSize ?? 1,
			goalDistanceCells,
			allowActors: true, // approach actors like GemRB does
		});
		if (!path) {
			this.pathAbandoned = true;
			this.clearPath();
			return false;
		}
		this.pathAbandoned = false;
		this.path = path;
		this.pathIndex = 0;
		this.destination = dest;
		this.requestedGoalDistance = goalDistancePx;
		this.inMove = true;
		return true;
	}

	/** GemRB Stop(): clears path and destination (ResetDestination) — a
	 * cancelled walk must not be resurrected by the retry window. */
	stop() {
		this.clearPath();
		this.inMove = false;
		this.destination = null;
		this.requestedGoalDistance = 0;
	}

	clearPath() {
		this.path = null;
		this.pathIndex = 0;
	}

	/**
	 * One world tick of Movable::DoStep.
	 * @param {number} ticks game tick
	 */
	doStep(ticks) {
		const a = this.actor;
		this.blockedBy = null;
		if (a.immobile || !this.hasPath) {
			// pathless window: re-issue the lost walk every PATH_RETRY_TICKS
			// (our documented stand-in for GemRB's scheduler retry; see header)
			if (!this.hasPath && this.destination && !a.immobile && ticks % PATH_RETRY_TICKS === 0) {
				this.walkTo(this.destination, this.requestedGoalDistance);
			}
			return;
		}
		const speed = this.speed();
		if (!speed) {
			// GemRB zero-speed early-out (Movable.cpp:330): stand, keep the path.
			return;
		}
		while (
			this.hasPath &&
			a.pos.x === this.path[this.pathIndex].x &&
			a.pos.y === this.path[this.pathIndex].y
		) {
			this.advancePastStep();
			if (!this.hasPath) return;
		}
		const step = this.path[this.pathIndex];
		const remainingX = step.x - (a.pos.x + this.stepFractionX);
		const remainingY = step.y - (a.pos.y + this.stepFractionY);
		const [dx, dy] = scaleDeltas(remainingX, remainingY, this.stepTime / speed);

		// fold the fraction so 1-px legs can finish (Movable.cpp:404-410)
		const exactX = a.pos.x + this.stepFractionX + dx;
		const exactY = a.pos.y + this.stepFractionY + dy;
		const moveX = Math.floor(exactX) - a.pos.x;
		const moveY = Math.floor(exactY) - a.pos.y;
		this.stepFractionX = exactX - (a.pos.x + moveX);
		this.stepFractionY = exactY - (a.pos.y + moveY);
		if (dx === 0 && dy === 0) {
			this.clearPath();
			this.pathAbandoned = true;
			return;
		}

		// Collision hold (documented stub of GemRB's BumpAway/Backoff,
		// Movable.cpp:473-495): drop the path and let the PATH_RETRY_TICKS
		// window re-issue the walk instead of playing bump choreography.
		if (this.blockerAhead(exactX, exactY, dx, dy)) {
			this.clearPath();
			this.pathAbandoned = true;
			return;
		}
		if (this.insideWall(exactX, exactY)) {
			this.clearPath();
			this.pathAbandoned = true;
			this.inMove = false;
			return;
		}

		// stamp bookkeeping around the move (Map.cpp:701-708)
		this.unstamp();
		a.oldPos = { ...a.pos };
		a.pos = { x: a.pos.x + moveX, y: a.pos.y + moveY };
		this.stamp();
		this.inMove = true;

		if (a.pos.x === step.x && a.pos.y === step.y) this.advancePastStep();
		if (!this.hasPath) {
			const d = Math.hypot(this.destination.x - a.pos.x, this.destination.y - a.pos.y);
			if (d > this.requestedGoalDistance) {
				this.walkTo(this.destination, this.requestedGoalDistance);
			} else {
				this.stop();
			}
		}
	}

	advancePastStep() {
		// a new leg has its own direction; carrying the old leg's leftover
		// fraction into it would bias it (Movable.cpp AdvancePastStep)
		this.stepFractionX = 0;
		this.stepFractionY = 0;
		this.pathIndex++;
		if (this.pathIndex >= this.path.length) this.clearPath();
	}

	/**
	 * Collision lookahead (Movable.cpp:441-455): probe along the step
	 * vector; if a blocking actor sits on the line, hold this tick.
	 */
	blockerAhead(exactX, exactY, dx, dy) {
		const a = this.actor;
		const circleSize = a.circleSize ?? 1;
		let radius = (circleSize < 3 ? 3 : circleSize - 1) * 3;
		const lastLeg = this.pathIndex + 1 >= this.path.length;
		if (lastLeg) {
			const stepLength = Math.hypot(dx, dy);
			const legLeft = Math.hypot(exactX - a.pos.x, exactY - a.pos.y);
			if (stepLength > 0) radius = Math.min(radius, Math.floor(legLeft / stepLength));
		}
		for (let r = radius; r > 0; r--) {
			const other = this.map.blockingActorAt(a.pos.x + dx * r, a.pos.y + dy * r, a);
			if (other && other.blocksSearchMap !== false && a.blocksSearchMap !== false) {
				this.blockedBy = other;
				return true;
			}
		}
		return false;
	}

	/**
	 * Four-corner wall probe (Movable.cpp:486-495): an actor is in a wall
	 * only when all four unit-square corners are SIDEWALL.
	 */
	insideWall(exactX, exactY) {
		if (this.actor.blocksSearchMap === false) return false; // ghosts/effects
		const loX = Math.floor(exactX);
		const loY = Math.floor(exactY);
		const { SIDEWALL } = this.map.searchmapFlags;
		return (
			this.map.wallFaceAt(loX, loY, SIDEWALL) &&
			this.map.wallFaceAt(loX + 1, loY, SIDEWALL) &&
			this.map.wallFaceAt(loX, loY + 1, SIDEWALL) &&
			this.map.wallFaceAt(loX + 1, loY + 1, SIDEWALL)
		);
	}

	stamp() {
		if (!this.map.searchmap) return; // no nav grid (host hasn't attached one)
		const a = this.actor;
		const { cx, cy } = this.map.searchmap.cellFromPixels(a.pos.x, a.pos.y);
		this.map.searchmap.stampCircle(
			cx,
			cy,
			a.circleSize ?? 1,
			a.isPC ? this.map.searchmapFlags.PC : this.map.searchmapFlags.NPC,
			a.globalId,
		);
	}

	unstamp() {
		if (!this.map.searchmap) return;
		const a = this.actor;
		const { cx, cy } = this.map.searchmap.cellFromPixels(a.oldPos ?? a.pos);
		this.map.searchmap.clearCircle(cx, cy, a.circleSize ?? 1, a.globalId);
	}
}

/**
 * Map::DoStepForActor (Map.cpp:678): dedupe by tick, skip immobile/dead,
 * updatePath (phase 4+ hook), then DoStep.
 * @param {object} actor
 * @param {number} ticks
 */
export function doStepForActor(actor, ticks) {
	const mv = actor.movable;
	if (!mv || mv.lastTickStep === ticks) return;
	mv.lastTickStep = ticks;
	if (actor.immobile || ((actor.state ?? 0) & STATE_CANTMOVE) !== 0) return; // STATE_CANTMOVE (ie_stats.h:137)
	mv.doStep(ticks);
}
