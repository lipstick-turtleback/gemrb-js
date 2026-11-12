// Movable port: GemRB core/Scriptable/Movable.cpp. Sub-pixel navpx walking
// with fraction carry, scaleDeltas-paced ticks, collision lookahead and
// wall abandonment. Bump/backoff (the "actor bump" choreography) is a
// documented stub: blocked movement retries on the next 15-tick WalkTo
// window instead of playing the bump animation.
// SPDX-License-Identifier: GPL-2.0-or-later

import { SEARCHMAP_DIAGONAL } from "@grb/core";

import { STATE_CANTMOVE } from "./constants.js";
import { describeActor } from "./debug-label.js";
import { dbg, dbgEnabled } from "./log.js";
import { getOrient } from "./orientation.js";
import { findPath, normalizeDeltas, scaleDeltas } from "./pathfinder.js";
import { isImmobile, STAT } from "./stats.js";

/** doStep runs per actor per tick; dbg() gates the label work behind DEBUG. */
function mvdbg(fmt, ...args) {
	dbg("Movable", fmt, ...args);
}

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
		this.stampedCell = null;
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
		// Actor-owned stats first: Haste/Slow rewrite Modified[IE_MOVEMENTRATE]
		// every tick (stat-mods spec), so effects move walk speed for real.
		const rate = this.actor.stats
			? this.actor.stats.getStat(STAT.MOVEMENTRATE)
			: (this.actor.movementRate ?? 9); // Actor.cpp:403 fallback
		return rate > 0 ? Math.floor(1500 / rate) : 0;
	}

	/**
	 * Movable::RunAwayFrom (Movable.cpp:849) → Map::RunAway (Map.cpp:2686) →
	 * PathFinder::CalculateRunAwayPoint (PathFinder.cpp:137). Flee directly away
	 * from `source`: normalize the away-vector by stepTime/speed, then extend it
	 * up to `maxDistance` tile-diagonals, checking passability and randomly
	 * rotating when blocked (the upstream corner-backoff, RAND_DEGREES_OF_FREEDOM
	 * = 16). ClearPath(true) then walk to the flee point. Returns walkTo's result.
	 * Deviation: the upstream ScheduleFindPath(RunAway) async request is the
	 * port's synchronous walkTo (movement spec §0); noBackAway is always false
	 * here (the fear caller passes false).
	 * @param {{x:number,y:number}} source the threat to flee from
	 * @param {number} maxDistance flee distance in tile-diagonals
	 * @param {() => number} [rng] random source for the blocked-rotation
	 */
	runAwayFrom(source, maxDistance, rng = null) {
		const sm = this.map?.searchmap;
		const speed = this.speed();
		if (!sm || !speed) return false; // Map.cpp:2688 !caller->GetSpeed()
		const pos = this.actor.pos;
		let dx = pos.x - source.x;
		let dy = pos.y - source.y;
		[dx, dy] = normalizeDeltas(dx, dy, this.stepTime / speed); // :145
		if (dx === 0 && dy === 0) return false; // :146 no away-direction
		const flip = typeof rng === "function" ? rng : () => 0.5;
		let p = { x: pos.x, y: pos.y };
		let xSign = 1;
		let ySign = 1;
		let tries = 0;
		const limit = maxDistance * SEARCHMAP_DIAGONAL; // :147 squared-distance bound
		while ((p.x - pos.x) ** 2 + (p.y - pos.y) ** 2 < limit * limit) {
			const rad = {
				x: Math.round(p.x + 3 * xSign * dx),
				y: Math.round(p.y + 3 * ySign * dy),
			};
			if (sm.isBlocked(rad.x, rad.y, { allowActors: true })) {
				if (++tries > 16) break; // backed into a corner, PathFinder.cpp:45/153
				xSign = flip() < 0.5 ? -1 : 1;
				ySign = flip() < 0.5 ? -1 : 1;
				continue;
			}
			p = rad;
		}
		this.clearPath(); // ClearPath(true)
		return this.walkTo(p);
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
			mvdbg(
				"{} walkTo({},{}) abandoned: no searchmap (nav grid unported)",
				describeActor(this.actor),
				dest.x,
				dest.y,
			);
			return false;
		}
		// Movable.cpp:838–843 SAME-CELL STOP: if the destination already sits
		// in the cell underfoot, WalkTo files nothing — ClearPath(true) drops
		// path *and* destination (our clearPath resets both) and InMove stays
		// false, so the move actions' `if (!InMove()) give up` limb releases
		// the action in the very same script pass. Without this limb a
		// re-issued MoveToPoint after arrival would re-arm a one-node path and
		// hold one extra tick per pass. (Upstream also turns the head here —
		// SetStance(IE_ANI_HEAD_TURN) — presentation, not modeled.)
		const { cx: ax, cy: ay } = this.map.searchmap.cellFromPixels(
			this.actor.pos.x,
			this.actor.pos.y,
		);
		const { cx: dx, cy: dy } = this.map.searchmap.cellFromPixels(dest.x, dest.y);
		if (ax === dx && ay === dy) {
			this.clearPath();
			this.destination = null; // ClearPath(true) — ResetDestination
			this.requestedGoalDistance = 0;
			this.inMove = false;
			mvdbg(
				"{} walkTo({},{}) same-cell stop: already on the dest cell, filing nothing",
				describeActor(this.actor),
				dest.x,
				dest.y,
			);
			return false;
		}
		const path = findPath(this.map.searchmap, this.actor.pos, dest, {
			circleSize: this.actor.circleSize ?? 1,
			goalDistancePx, // px-units verbatim: Movable::WalkTo passes the
			// distance straight through to PathFinder (Movable.cpp:845
			// ScheduleFindPath, PathFinder.cpp:458–466 px goal test)
			allowActors: true, // approach actors like GemRB does
		});
		if (!path) {
			this.pathAbandoned = true;
			this.clearPath();
			mvdbg(
				"{} walkTo({},{}) → no path found, path dropped",
				describeActor(this.actor),
				dest.x,
				dest.y,
			);
			return false;
		}
		this.pathAbandoned = false;
		this.path = path;
		this.pathIndex = 0;
		// a fresh destination starts a clean goal-approach attempt log;
		// re-issues of the same goal keep it (evaluateArrival no-progress guard)
		if (this.destination?.x !== dest.x || this.destination?.y !== dest.y) {
			this._lastGoalAttempt = null;
		}
		this.destination = dest;
		this.requestedGoalDistance = goalDistancePx;
		this.inMove = true;
		mvdbg(
			"{} walkTo({},{}) → {} path legs (goal within {} px)",
			describeActor(this.actor),
			dest.x,
			dest.y,
			path.length,
			goalDistancePx,
		);
		return true;
	}

	/** GemRB Stop(): clears path and destination (ResetDestination) — a
	 * cancelled walk must not be resurrected by the retry window. */
	stop(reason = "stopped") {
		if (this.destination) {
			mvdbg(
				"{} walk to ({},{}) {}",
				describeActor(this.actor),
				this.destination.x,
				this.destination.y,
				reason,
			);
		}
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
			// A path that starts and ends on our own cell (goal already in
			// reach when rounded to the pathfinder's grid) must still run the
			// arrival evaluation below — GemRB's scheduler reports the walk
			// finished and OnMove->moveToDone fires; returning here left
			// destination set forever (walk-then-act never executed).
			if (!this.hasPath) break;
		}
		if (!this.hasPath) {
			this.evaluateArrival();
			return;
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
			mvdbg(
				"{} stalled short of ({},{}) (zero step), path dropped",
				describeActor(a),
				step.x,
				step.y,
			);
			return;
		}

		// Collision hold (documented stub of GemRB's BumpAway/Backoff,
		// Movable.cpp:473-495): an idle NPC squatting on our path is
		// nudged aside (MoveAway stand-in); anything else drops the path
		// and lets the PATH_RETRY_TICKS window re-issue the walk.
		if (this.blockerAhead(exactX, exactY)) {
			if (!this.bumpAway(this.blockedBy)) {
				this.clearPath();
				this.pathAbandoned = true;
				mvdbg(
					"{} blocked by {} — bump failed, path dropped",
					describeActor(a),
					describeActor(this.blockedBy),
				);
			} else {
				mvdbg("{} blocked by {} — nudged aside", describeActor(a), describeActor(this.blockedBy));
			}
			return;
		}
		if (this.insideWall(exactX, exactY)) {
			this.clearPath();
			this.pathAbandoned = true;
			this.inMove = false;
			mvdbg(
				"{} walked into wall at ({},{}) — walk to ({},{}) dropped",
				describeActor(a),
				exactX,
				exactY,
				this.destination?.x,
				this.destination?.y,
			);
			return;
		}

		// stamp bookkeeping around the move (Map.cpp:701-708)
		this.unstamp();
		a.oldPos = { ...a.pos };
		a.pos = { x: a.pos.x + moveX, y: a.pos.y + moveY };
		this.stamp();
		this.inMove = true;
		// Movable.cpp:540 DoStep: every committed step turns the actor along
		// the step's direction, SetOrientation(step.orient, false) — without
		// it an actor walks whatever way its spawn/entrance byte says, i.e.
		// enemies shuffle backwards into combat (the 180°-back report).
		// Upstream stores a per-leg orient on the path node (WalkLastToPath);
		// the same 22.5° quantization falls out of GetOrient on the committed
		// delta (Orientation.h:99–109, orientation.js). Slow turning
		// (NewOrientation/GetNextFace, Movable.cpp:95–139) is unmodelled —
		// every caller here passes slow=false like the walk site does.
		if (moveX !== 0 || moveY !== 0) {
			const o = getOrient(a.oldPos.x, a.oldPos.y, a.pos.x, a.pos.y);
			if (a.facing !== o) {
				if (dbgEnabled()) {
					mvdbg("{} facing → {} after step to ({},{})", describeActor(a), o, a.pos.x, a.pos.y);
				}
				a.facing = o;
			}
		}

		if (a.pos.x === step.x && a.pos.y === step.y) this.advancePastStep();
		if (!this.hasPath) this.evaluateArrival();
	}

	/**
	 * Path exhausted: either park at the goal (GemRB Stop()/moveToDone) or
	 * re-plan a closer approach. The goal test is px-exact (our
	 * PathFinder.cpp:458–466 port), but it can only stop at cell centers, so
	 * the last node's center may still sit short by up to half a cell — allow
	 * one foot of slack before re-planning, and stop re-planning once we stop
	 * making progress, else a goal slightly outside the px radius loops
	 * forever (destination never clears, walk-then-act never fires).
	 */
	evaluateArrival() {
		const a = this.actor;
		if (!this.destination) return;
		const slack = PX_PER_FOOT_Y; // cell-granular goal rounding tolerance
		const d = Math.hypot(this.destination.x - a.pos.x, this.destination.y - a.pos.y);
		if (d > this.requestedGoalDistance + slack) {
			const key = `${a.pos.x},${a.pos.y}`;
			if (key === this._lastGoalAttempt) {
				// no progress since the last re-plan: the grid cannot get us
				// closer — stop short (GemRB reports the walk done anyway).
				this._lastGoalAttempt = null;
				this.stop("goal-reached");
			} else {
				this._lastGoalAttempt = key;
				this.walkTo(this.destination, this.requestedGoalDistance);
			}
		} else {
			this.stop("arrived");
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
	blockerAhead(exactX, exactY) {
		const a = this.actor;
		// GemRB probes exactly the next movement point (IsActorCollision on
		// Mov1, Movable.cpp) — not a multi-step corridor. Actors collide,
		// hold (walkers) or move away (idle NPCs, see bumpAway), then retry.
		const other = this.map.blockingActorAt(exactX, exactY, a);
		if (other && other.blocksSearchMap !== false && a.blocksSearchMap !== false) {
			this.blockedBy = other;
			return true;
		}
		return false;
	}

	/**
	 * MoveAway stand-in (Actor::MoveAway, Movable.cpp:441-466): nudge an
	 * idle NPC one search-cell toward free space so our step is no longer
	 * blocked. GemRB plays scripted bump choreography; relocating the
	 * blocker is the behavioral minimum. The PC, walking actors, and
	 * non-blocking ghosts are never pushed.
	 * @param {object|null} other the blocking actor
	 * @returns {boolean} true if the way was cleared for a retry
	 */
	bumpAway(other) {
		if (
			!other ||
			other === this.actor ||
			other.isPC ||
			other.blocksSearchMap === false ||
			!other.movable ||
			other.movable.inMove ||
			other.movable.hasPath
		) {
			return false;
		}
		const sm = this.map.searchmap;
		if (!sm) return false;
		const mv = other.movable;
		mv.unstamp();
		const { cx, cy } = sm.cellFromPixels(other.pos.x, other.pos.y);
		const startPos = other.pos; // reference-compared below: success replaces it
		const mx = this.actor.pos.x;
		const my = this.actor.pos.y;
		const startDist = Math.hypot(other.pos.x - mx, other.pos.y - my);
		try {
			for (let r = 1; r <= 4; r++) {
				for (let dy = -r; dy <= r; dy++) {
					for (let dx = -r; dx <= r; dx++) {
						if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
						if (!sm.inBounds(cx + dx, cy + dy)) continue;
						const { x: nx, y: ny } = sm.cellCenter(cx + dx, cy + dy);
						if (sm.isBlocked(nx, ny)) continue;
						// only ever farther from the mover: prevents ping-pong
						if (Math.hypot(nx - mx, ny - my) <= startDist) continue;
						other.pos = { x: nx, y: ny };
						other.oldPos = { ...other.pos };
						mv.stamp();
						return true;
					}
				}
			}
			return false; // nowhere to go: hold (retry window handles it)
		} finally {
			// if we failed to move it, the unstamp must be undone
			if (other.pos === startPos) mv.stamp();
		}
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
		this.unstamp();
		const a = this.actor;
		const cell = this.map.searchmap.cellFromPixels(a.pos.x, a.pos.y);
		const size = a.circleSize ?? 1;
		this.stampedCell = { ...cell, size, id: a.globalId };
		this.map.searchmap.stampCircle(
			cell.cx,
			cell.cy,
			size,
			a.isPC ? this.map.searchmapFlags.PC : this.map.searchmapFlags.NPC,
			a.globalId,
		);
	}

	unstamp() {
		if (!this.stampedCell) return;
		// ClearSearchMapFor (Map.cpp:2594–2595) removes the actual footprint.
		// oldPos records the previous step, so it can point to a different cell.
		const { cx, cy, size, id } = this.stampedCell;
		this.map.searchmap?.clearCircle(cx, cy, size, id);
		this.stampedCell = null;
	}
}

/**
 * The movable-layer view of Actor::SetPosition(pos, true) as used by
 * GameScript::JumpToPoint (Actions.cpp:581–596): clear the walk, move, and
 * re-stamp the searchmap at the new spot. Deviations: no searchmap-fit
 * AdjustPosition (the sim stamps best-effort like every other placement,
 * Actor.cpp never snaps), no MoveFamiliars follower drag (party follow
 * subsystem absent), and the protagonist branch of JumpToPoint is skipped.
 */
export function teleportActor(actor, x, y) {
	const mv = actor.movable;
	mv?.unstamp();
	actor.x = x;
	actor.y = y;
	mv?.stop(); // GemRB's SetPosition abandons the walk (ResetDestination)
	mv?.stamp();
	mvdbg("teleport {} → ({},{})", describeActor(actor), x, y);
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
	if (actor.immobile || isImmobile(actor) || ((actor.state ?? 0) & STATE_CANTMOVE) !== 0) return;
	mv.doStep(ticks);
}
