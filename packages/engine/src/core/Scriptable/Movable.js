// GemRB port metadata (generated)
// Upstream: core/Scriptable/Movable.cpp core/Scriptable/Movable.h
// Purpose: Actor route requests, movement steps, collision, and orientation.
// Readiness: 99% (partial)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Scriptable/Movable.h + the movement-state
// slice of Movable.cpp (round 322, wave 2).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Movable extends Selectable with the movement state machine. This slice ports
// the state fields + accessors + stance/orientation/clear-path law. The
// pathfinding uses the synchronous AreaMap request. Path nodes remain in
// the array while the current step advances, matching Path's cursor.
//
// The MovementState invariant (Movable.h:24–52): Moving implies a non-empty
// path; FindPathScheduled keeps walking the previous path meanwhile;
// PathSearchFailed survives until the next WalkTo for the same destination.

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { angleFromPoints, squaredDistance } from "@gemrb-js/formats/core/Geometry.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	getNextFace as getNextFaceOrient,
	getOrient,
	Orient,
} from "@gemrb-js/formats/core/Orientation.js";
import {
	SEARCHMAP_TILE_HEIGHT as H,
	Point,
	SearchmapPoint,
	Size,
	SEARCHMAP_TILE_WIDTH as W,
} from "@gemrb-js/formats/core/Region.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
// IE_ANI/MAX_ANIMS canonical home is the MAX_ANIMS block (CharAnimations.h:29–50);
// imported for local use and re-exported for the Scriptable consumers that import
// them from Movable.
import { IE_ANI, MAX_ANIMS } from "../CharAnimations.js";
import { distance, feet2Pixels, personalDistance, ScriptableType } from "../Core.js";
import { logDebugPathfinder, PF, scaleDeltas } from "../PathFinder.js";
import {
	FindPathRequest,
	FindPathRequestPriority,
	FindPathRequestType,
	NULL_PATH_REQUEST_ID,
} from "../PathFinderRequest.js";
import { PATH_MAP_FLAGS } from "./../Searchmap.js";
import { memoSvc } from "../ServiceCache.js";
import { computeActorFootprint } from "../TraversabilityCache.js";
import { IF } from "./Scriptable.js";
import { Selectable } from "./Selectable.js";

export { IE_ANI, MAX_ANIMS };

/**
 * MoveTag (Movable.cpp:21–24) — upstream's diagnostics prefix for every
 * `LogDebugPathfinder` line in this file: `[t=<game ticks>] <script name>`.
 * `core->GetGame()` may be null before a game exists, so the tick reads 0.
 */
export function moveTag(who) {
	const game = who.svc?.().game;
	return `[t=${game?.Ticks ?? 0}] ${who.getScriptName()}`;
}

/**
 * A Point the way upstream's `{}` prints it: GemRB gives `Point` a `fmt` formatter
 * that writes `(x,y)`. The port's placeholder hands a non-string to `safeStringify`,
 * which would print the object's fields, so every trace below formats coordinates here.
 */
function pstr(p) {
	// a trace argument is evaluated even when the channel is off, so a caller with no
	// point yet prints a placeholder instead of throwing inside the diagnostics
	return p ? `(${p.x},${p.y})` : "(?,?)";
}

export const MAX_PATH_TRIES = 8; // Actor.h:80
const MAX_BUMP_BACK_TRIES = 16; // Actor.h:81
const MAX_RAND_WALK = 10; // Actor.h:82
const f = Math.fround;

/** TileDistanceToSegment (Movable.cpp:174–190). */
function tileDistanceToSegment(p, a, b) {
	const ax = f(a.x / W);
	const ay = f(a.y / H);
	const dx = f(f(b.x / W) - ax);
	const dy = f(f(b.y / H) - ay);
	const px = f(f(p.x / W) - ax);
	const py = f(f(p.y / H) - ay);
	const length = f(f(dx * dx) + f(dy * dy));
	const t = length > 0 ? Math.max(0, Math.min(1, f(f(f(px * dx) + f(py * dy)) / length))) : 0;
	return f(Math.hypot(f(px - f(t * dx)), f(py - f(t * dy))));
}

/** MovementState (Movable.h:53–58). */
export const MovementState = Object.freeze({
	NoMovement: 0,
	FindPathScheduled: 1,
	PathSearchFailed: 2,
	Moving: 3,
});

export class Movable extends Selectable {
	constructor(type, services = {}) {
		super(type, services);
		this.StanceID = 0;
		this.Orientation = Orient.S;
		this.NewOrientation = Orient.S;
		this.AttackMovements = [100, 0, 0];
		this.pathRequestId = NULL_PATH_REQUEST_ID;
		this.pathRequestMap = null;
		this.movementState = MovementState.NoMovement;
		this.path = []; // PathNode[] ({ point })
		this.currentStep = 0;
		this.lastFailedDestination = new Point(0, 0);
		this.prevTicks = 0;
		this.bumpBackTries = 0;
		this.pathAbandoned = false;
		this.timeStartStep = 0;
		this.pathTries = 0;
		this.randomBackoff = 0;
		this.oldPos = new Point(this.Pos.x, this.Pos.y);
		this.stepFractionX = 0;
		this.stepFractionY = 0;
		this.bumped = false;
		this.pathfindingDistance = this.circleSize;
		this.requestedGoalDistance = 0;
		this.randomWalkCounter = 0;
		this.Destination = new Point(this.Pos.x, this.Pos.y);
		this.AreaName = "";
		this.HomeLocation = new Point(0, 0);
		this.maxWalkDistance = 0;
	}

	/** Movable::~Movable (Movable.cpp:164–169) — cancels a pending path request. — verified, unit-tested (movable.test.js). */
	dispose() {
		this.cancelPathRequest();
	}

	getMovementState() {
		return this.movementState;
	}

	/** HasMovementInProgress (Movable.h:104–107). */
	hasMovementInProgress() {
		return (
			this.movementState === MovementState.Moving ||
			this.movementState === MovementState.FindPathScheduled
		);
	}

	/** SetMovementState (Movable.cpp:141–147). */
	setMovementState(newState) {
		if (this.movementState === newState) return;
		this.movementState = newState;
	}

	getRandomBackoff() {
		return this.randomBackoff;
	}
	/** Backoff (Movable.cpp:154–162). */
	backoff() {
		const { rand } = this.svc();
		this.setStanceDirect(IE_ANI.READY);
		if (this.InternalFlags & IF.RUNNING) {
			this.randomBackoff = rand(
				Math.trunc((MAX_PATH_TRIES * 2) / 3),
				Math.trunc((MAX_PATH_TRIES * 4) / 3),
			);
		} else {
			this.randomBackoff = rand(MAX_PATH_TRIES, MAX_PATH_TRIES * 2);
		}
	}
	decreaseBackoff() {
		this.randomBackoff--;
	}

	impedeBumping() {
		this.oldPos = new Point(this.Pos.x, this.Pos.y);
		this.bumped = false;
	}
	isBumped() {
		return this.bumped;
	}

	getPath() {
		return this.path;
	}
	/** GetNextStep (Movable.h:141 → Path::GetNextStep, PathFinder.h:109–117) — currentStep+offset, zero node past end. — verified, unit-tested (movable-verify.test.js). */
	getNextStep(offset) {
		const next = this.currentStep + offset;
		if (next < this.path.length) return this.path[next];
		return { point: new Point(0, 0), orient: 0, waypoint: false };
	}
	getPathTries() {
		return this.pathTries;
	}
	incrementPathTries() {
		this.pathTries++;
	}
	resetPathTries() {
		this.pathTries = 0;
	}

	isInMovingStance() {
		return this.StanceID === IE_ANI.WALK || this.StanceID === IE_ANI.RUN;
	}

	/** GetNextFace (Movable.cpp:132–139) — slow turning. */
	getNextFace() {
		const { getGameTicks } = this.svc();
		if (this.timeStartStep === getGameTicks()) return this.Orientation;
		return getNextFaceOrient(this.Orientation, this.NewOrientation);
	}

	getOrientation() {
		return this.Orientation;
	}
	getStance() {
		return this.StanceID;
	}

	/** SetStanceDirect (Movable.cpp:44–47). */
	setStanceDirect(arg) {
		this.StanceID = arg & 0xff;
	}

	/** GetRandomWalkCounter (Movable.h:178). */
	getRandomWalkCounter() {
		return this.randomWalkCounter;
	}

	/** SetStance (Movable.cpp:49–93) — death override gate, invalid→AWAKE, conjure sound release, random attack ladder, armor sound. — verified, unit-tested (movable-verify.test.js). */
	setStance(arg) {
		const { rand } = this.svc();
		const before = this.StanceID;
		if (
			(this.StanceID === IE_ANI.TWITCH || this.StanceID === IE_ANI.DIE) &&
			arg !== IE_ANI.TWITCH
		) {
			if (this.getInternalFlag() & IF.REALLYDIED) {
				Log(LogLevel.MESSAGE, "Movable", "Stance overridden by death"); // QUIETLOG-1: upstream warns
				return;
			}
		}
		if (arg >= MAX_ANIMS) {
			this.setStanceDirect(IE_ANI.AWAKE);
			Log(LogLevel.ERROR, "Movable", `Tried to set invalid stance id(${arg})`);
			return;
		}
		const actor = this.Type === ScriptableType.ST_ACTOR;
		if (this.StanceID === IE_ANI.CONJURE && this.StanceID !== arg && this.castingSound) {
			this.castingSound.stop();
			this.castingSound = null;
		}
		this.setStanceDirect(arg);
		if (this.StanceID === IE_ANI.ATTACK) {
			const random = rand(0, 99);
			if (random < this.AttackMovements[0]) this.setStanceDirect(IE_ANI.ATTACK_BACKSLASH);
			else if (random < this.AttackMovements[0] + this.AttackMovements[1])
				this.setStanceDirect(IE_ANI.ATTACK_SLASH);
			else this.setStanceDirect(IE_ANI.ATTACK_JAB);
		}
		if (actor) this.playArmorSound();
		if (actor && this.StanceID !== before) this.playStanceSound?.(); // Port addition (STANCESOUND-1)
	}

	/** SetOrientation (Movable.cpp:95–105) — actors announce orientation changes; slow keeps the old facing until movement. — verified, unit-tested (movable-verify.test.js). */
	setOrientation(value, slow) {
		this.NewOrientation = value;
		if (this.NewOrientation !== this.Orientation && this.Type === ScriptableType.ST_ACTOR) {
			this.playArmorSound();
		}
		if (!slow) this.Orientation = this.NewOrientation;
	}
	/** SetOrientation(const Point&, const Point&, bool) (Movable.cpp:107–110) — the overload the
	 * census pairs to the body above, and an honest merge: upstream's three-argument form is one
	 * line, `SetOrientation(GetOrient(from, to), slow)`. The port cannot overload, so the geometry
	 * form gets its own name and delegates, exactly as `StatePolygon`/`GetWeaponSlot` do. */
	setOrientationFromPoints(from, to, slow) {
		this.setOrientation(getOrient(from, to), slow);
	}

	/** SetAttackMoveChances (Movable.cpp:112–115). */
	setAttackMoveChances(amc) {
		this.AttackMovements = [...amc];
	}

	/** GetMostLikelyPosition (Movable.cpp:26–42) — halfway path node (+8,6) or Destination; Pos without a path. — verified, unit-tested (movable-verify.test.js). */
	getMostLikelyPosition() {
		if (this.path.length === 0) return this.Pos;
		const halfway = Math.trunc(this.path.length / 2);
		const node = this.getNextStep(halfway);
		if (node?.point && !node.point.isZero()) {
			return node.point.add(new Point(8, 6));
		}
		return this.Destination;
	}

	/** WalkTo (Movable.cpp:768–832) — verified, unit-tested (r1595-movable-movement-cluster.test.js). */
	walkTo(destination, minDistance = 0, repath = false) {
		if (this.movementState === MovementState.FindPathScheduled) {
			// Movable.cpp:781–783 — a request in flight is never reissued on top of
			logDebugPathfinder(
				"Movable::WalkTo",
				"{}: skipped, request {} still in flight (dest={})",
				moveTag(this),
				this.pathRequestId,
				pstr(destination),
			);
			return;
		}
		if (
			this.movementState === MovementState.Moving &&
			this.prevTicks &&
			this.Ticks < this.prevTicks + 2
		)
			return;
		const dest = new Point(destination.x, destination.y);
		if (this.movementState === MovementState.PathSearchFailed) {
			this.setMovementState(MovementState.NoMovement);
			if (dest.equals(this.lastFailedDestination)) {
				// Movable.cpp:801–804
				logDebugPathfinder(
					"Movable::WalkTo",
					"{}: reporting earlier search failure for dest={}, filing nothing",
					moveTag(this),
					pstr(dest),
				);
				this.Destination = dest;
				return;
			}
		}
		this.prevTicks = this.Ticks;
		this.Destination = dest;
		// Movable.cpp:809–831 — two separate refusals, each with its own trace. The old
		// `pathAbandoned || SMPos == Des` merge could not say which one fired (r2228).
		if (this.pathAbandoned) {
			logDebugPathfinder(
				"Movable::WalkTo",
				"{}: refusing dest={} minDist={}, path was abandoned last step (at {}, dist={}, previous requestedDist={}, actionID={})",
				moveTag(this),
				pstr(dest),
				minDistance,
				pstr(this.Pos),
				distance(dest, this),
				this.requestedGoalDistance,
				this.CurrentAction ? this.CurrentAction.actionID : -1,
			);
			Log(LogLevel.DEBUG, "WalkTo", "{}: Path was just abandoned", this.getShortName?.() ?? "");
			this.clearPath(true);
			return;
		}
		if (this.SMPos.equals(new SearchmapPoint(dest))) {
			logDebugPathfinder(
				"Movable::WalkTo",
				"{}: SAME-CELL STOP, already on dest={} cell (at {}, minDist={}), filing nothing",
				moveTag(this),
				pstr(dest),
				pstr(this.Pos),
				minDistance,
			);
			this.clearPath(true);
			this.setStance(IE_ANI.HEAD_TURN);
			return;
		}

		const type = repath ? FindPathRequestType.WalkToFromNewPath : FindPathRequestType.WalkTo;
		this.scheduleFindPath(type, this.Pos, dest, minDistance);
	}

	/** AddWayPoint (Movable.cpp:602–627). */
	addWayPoint(destination) {
		if (!this.path.length) {
			if (this.movementState === MovementState.PathSearchFailed)
				this.setMovementState(MovementState.NoMovement);
			Movable.prototype.walkTo.call(this, destination);
			return;
		}
		this.Destination = new Point(destination.x, destination.y);
		this.scheduleFindPath(FindPathRequestType.AddWaypoint, this.path.at(-1).point, destination, 0);
	}

	/** RunAwayFrom (Movable.cpp:834–838). */
	runAwayFrom(threat, length, noBackAway = false) {
		this.clearPath(true);
		this.getCurrentArea()?.runAway(this, threat, length, !noBackAway);
	}

	/** GetFindPathRequestPriority (Movable.cpp:149–152). */
	getFindPathRequestPriority() {
		return FindPathRequestPriority.Normal;
	}

	/** ScheduleFindPath (Movable.cpp:629–682) — cancel-then-file: request data is
	 * read on the main thread; WalkTo adds PF_ACTORS_ARE_BLOCKING + the CAN_BUMP
	 * repath privilege; state becomes FindPathScheduled. Map.runAway migrated to
	 * the upstream call shape (Map.cpp:2686) — the legacy fifth-slot flags shim is gone.
	 * — verified, unit-tested (movable-verify.test.js). */
	scheduleFindPath(
		requestType,
		source,
		destination,
		minDistance,
		optionalMap = null,
		extraFlags = 0,
	) {
		const map = optionalMap ?? this.getCurrentArea();
		const walking = requestType === FindPathRequestType.WalkTo;
		const actor = this.Type === ScriptableType.ST_ACTOR;
		this.cancelPathRequest();
		const request = new FindPathRequest({
			requestType,
			priority: this.getFindPathRequestPriority(),
			instigatorIdentity: this,
			instigatorScriptName: this.getScriptName(),
			map,
			source,
			destination,
			actorSMPos: this.SMPos,
			actorCircleSize: this.circleSize,
			minDistance,
			actorSpeed: actor ? (this.getSpeed?.() ?? 0) : 0,
			pathfindingFlags: PF.SIGHT | extraFlags | (walking ? PF.ACTORS_ARE_BLOCKING : 0),
			canRePathIgnoringActors: walking && actor && this.validTarget(GA.CAN_BUMP, null, map?.game),
			blocksSearchMaps: this.blocksSearchMap(),
			selfBumpable: !actor || this.validTarget(GA.ONLY_BUMPABLE, null, map?.game),
		});
		this.pathRequestMap = map;
		this.setMovementState(MovementState.FindPathScheduled);
		if (map) {
			this.pathRequestId = map.getPathFinderScheduler().requestPath(request);
			// Movable.cpp:678–682 — filed: the id, the resolved flags and the privilege
			logDebugPathfinder(
				"Movable::ScheduleFindPath",
				"{}: filed request ID={} type={} from {} to {} minDist={} flags={} canRepathIgnoringActors={}",
				moveTag(this),
				this.pathRequestId,
				requestType,
				pstr(source),
				pstr(destination),
				minDistance,
				request.pathfindingFlags,
				request.canRePathIgnoringActors,
			);
		} else this.onPathCalculated([], request);
	}

	/** Did the route finder leave this pixel free of a creature that stands still? (WEDGE-1) */
	#routePasses(blocker, x, y, area) {
		if (!area.tileProps) return false;
		const next = new Point(x, y);
		const { w, h } = area.tileProps.size;
		const ground = computeActorFootprint(blocker.Pos, blocker.circleSize, w, h);
		if (!ground.covers(new SearchmapPoint(next))) return true;
		// who already stands too close may step back
		return squaredDistance(next, blocker.Pos) > squaredDistance(this.Pos, blocker.Pos);
	}

	cancelPathRequest() {
		if (this.pathRequestId) {
			this.pathRequestMap?.getPathFinderScheduler().cancelPath(this.pathRequestId);
		}
		this.pathRequestId = NULL_PATH_REQUEST_ID;
		this.pathRequestMap = null;
	}

	/** TrimStaleLeadingSteps (Movable.cpp:570–600). */
	#trimStaleLeadingSteps(path, source) {
		if (this.Pos.equals(source)) return path;
		let dropped = 0;
		while (path.length - dropped >= 2) {
			const first = path[dropped].point;
			const second = path[dropped + 1].point;
			const dot =
				(first.x - this.Pos.x) * (second.x - first.x) +
				(first.y - this.Pos.y) * (second.y - first.y);
			if (dot >= 0 || !this.getCurrentArea().isWalkableTo(this.Pos, second, false, this)) break;
			dropped++;
		}
		if (!dropped) return path;
		// Movable.cpp:593–596
		logDebugPathfinder(
			"Movable::OnPathCalculated",
			"{}: dropping {} stale leading node(s) behind me (first was {}, now {}), I'm at {}, requested source={}",
			moveTag(this),
			dropped,
			pstr(path[0].point),
			pstr(path[dropped].point),
			pstr(this.Pos),
			pstr(source),
		);
		const remaining = path.slice(dropped);
		remaining[0].orient = getOrient(this.Pos, remaining[0].point);
		return remaining;
	}

	/** OnPathCalculated (Movable.cpp:684–764) — verified, unit-tested (r1595-movable-movement-cluster.test.js, r1606-movable-stale-trim.test.js). */
	onPathCalculated(next, request) {
		// Movable.cpp:686–691 — logged before the entry is dropped, so it can name the id
		logDebugPathfinder(
			"Movable::OnPathCalculated",
			"{}: request ID={} type={} came back with {} nodes (first={}, last={}), I'm at {}, requested source={} dest={}",
			moveTag(this),
			this.pathRequestId,
			request.requestType,
			next.length,
			next.length ? pstr(next[0].point) : "(0,0)",
			next.length ? pstr(next.at(-1).point) : "(0,0)",
			pstr(this.Pos),
			pstr(request.source),
			pstr(request.destination),
		);
		// Movable.cpp:692 — the scheduler entry is dropped once consumed
		this.pathRequestMap?.getPathFinderScheduler?.()?.removeFoundPath?.(this.pathRequestId);
		this.pathRequestId = NULL_PATH_REQUEST_ID;
		this.pathRequestMap = null;
		const { requestType, minDistance, source, destination } = request;
		if (requestType === FindPathRequestType.RunAway) {
			this.path = next;
			this.requestedGoalDistance = 0;
			this.handleAnkhegStance(false);
			this.setMovementState(next.length ? MovementState.Moving : MovementState.NoMovement);
			return;
		}
		if (requestType === FindPathRequestType.AddWaypoint) {
			if (next.length) {
				const last = this.path.at(-1);
				if (last) last.waypoint = true;
				this.path.push(...next);
				this.requestedGoalDistance = minDistance;
			}
			this.setMovementState(this.path.length ? MovementState.Moving : MovementState.NoMovement);
			return;
		}

		const path = this.#trimStaleLeadingSteps(next, source);
		this.pathfindingDistance = Math.max(this.circleSize, minDistance | 0);
		const samePath =
			path.length === this.path.length &&
			this.currentStep === 0 &&
			path.every(
				(node, i) => node.point.equals(this.path[i].point) && node.orient === this.path[i].orient,
			);
		if (path.length && !samePath) {
			this.clearPath(false);
			this.path = path;
			if (requestType === FindPathRequestType.WalkTo) this.requestedGoalDistance = minDistance;
			this.setMovementState(MovementState.Moving);
			this.handleAnkhegStance(false);
		} else if (this.path.length) this.setMovementState(MovementState.Moving);
		else {
			this.setMovementState(MovementState.PathSearchFailed);
			this.lastFailedDestination = destination;
			if (requestType === FindPathRequestType.WalkToFromNewPath) this.incrementPathTries();
		}
	}

	/** MoveLine (Movable.cpp:118–130). */
	moveLine(steps, orientation) {
		if (this.hasMovementInProgress() || !steps) return;
		const step = this.getCurrentArea()?.getLineEnd(this.Pos, steps, orientation);
		if (!step) return;
		this.path.push(step);
		this.setMovementState(MovementState.Moving);
	}

	/** RandomWalk (Movable.cpp:840–913) — verified, unit-tested (r1595-movable-movement-cluster.test.js). */
	randomWalk(canStop, run, runtime) {
		const area = this.getCurrentArea();
		// rule-12 hardening: upstream dereferences the area unconditionally (UB);
		// log instead of returning silently (audit-missing-scriptable F2).
		if (!area) {
			Log(
				LogLevel.ERROR,
				"Movable",
				"randomWalk: {} has no current area",
				this.scriptName ?? this.getGlobalID(),
			);
			return;
		}
		if (this.hasMovementInProgress()) return;
		const { defaultTicksPerSec, rand: actorRand } = this.svc();
		const rand = runtime.rand ?? actorRand;
		if (canStop) {
			const control = area.services.gameControl ?? area.game?.services.gameControl;
			const viewport = control?.viewport?.();
			if (viewport && !viewport.pointInside(this.Pos)) {
				this.setWait(defaultTicksPerSec * rand(1, 40));
				return;
			}
			if (rand(0, 1)) {
				// ExecuteAction has already resolved any ActionOverride.
				const action = { ...this.CurrentAction, flags: 0 };
				const turn = runtime.generateAction?.("RandomTurn()");
				if (turn) {
					turn.int0Parameter = 3;
					this.releaseCurrentAction();
					this.clearPath(false);
					this.addActionInFront(action);
					this.addActionInFront(turn);
				}
				return;
			}
		}
		const action = this.CurrentAction;
		if (action.int0Parameter && !action.int1Parameter) {
			action.int1Parameter = 1;
			action.int0Parameter++;
		}
		if (action.int0Parameter) action.int0Parameter--;
		if (action.int1Parameter && !action.int0Parameter) {
			this.releaseCurrentAction();
			return;
		}
		if (++this.randomWalkCounter <= MAX_RAND_WALK) {
			if (run) this.InternalFlags |= IF.RUNNING;
			const step = area.randomWalkStep(this, this.maxWalkDistance || 5, rand);
			if (step) {
				this.Destination = step.point;
				this.path.unshift(step);
				this.requestedGoalDistance = 0;
				this.setMovementState(MovementState.Moving);
				return;
			}
		}
		this.randomWalkCounter = 0;
		Movable.prototype.walkTo.call(this, this.HomeLocation);
	}

	/** DoStep (Movable.cpp:324–531) — verified, unit-tested (r1595-movable-movement-cluster.test.js). */
	doStep(walkScale, tick, game) {
		if (!this.hasMovementInProgress()) {
			if (this.bumped) this.bumpBack(game);
			return;
		}
		const time = tick || game?.Ticks || this.svc().getGameTicks();
		if (!walkScale) {
			this.setStanceDirect(IE_ANI.READY);
			this.timeStartStep = time;
			return;
		}
		const area = this.getCurrentArea();
		if (time <= this.timeStartStep || !area) return;
		if (this.movementState === MovementState.FindPathScheduled) {
			const scheduler = area.getPathFinderScheduler();
			// Movable.cpp:346–360 — IsPathCalculated first, then take both halves
			if (scheduler.isPathCalculated(this.pathRequestId)) {
				// Movable.cpp:347–349
				logDebugPathfinder(
					"Movable::DoStep",
					"{}: request ID={} completed, taking calculated path from the scheduler",
					moveTag(this),
					this.pathRequestId,
				);
				const newPath = scheduler.takeCalculatedPath(this.pathRequestId);
				const pathRequest = scheduler.takeCompletedRequest(this.pathRequestId);
				this.onPathCalculated(newPath, pathRequest);
			} else if (!scheduler.isRequestLive(this.pathRequestId)) {
				// Movable.cpp:353–355
				logDebugPathfinder(
					"Movable::DoStep",
					"{}: request ID={} vanished from the scheduler without a result",
					moveTag(this),
					this.pathRequestId,
				);
				this.pathRequestId = NULL_PATH_REQUEST_ID;
				this.pathRequestMap = null;
				this.setMovementState(this.path.length ? MovementState.Moving : MovementState.NoMovement);
			}
		}
		if (!this.path.length) return;
		// Movable.cpp:374–379 — skip nodes we already stand on (common with async paths)
		while (this.Pos.equals(this.path[this.currentStep].point)) {
			logDebugPathfinder(
				"Movable::DoStep",
				"{}: already on node {} (step {}/{}), advancing",
				moveTag(this),
				pstr(this.Pos),
				this.currentStep,
				this.path.length,
			);
			if (!this.#advancePastReachedStep()) return;
		}
		const step = this.path[this.currentStep];
		const stepTime = area.getStepTime(this, game);
		const startX = f(this.Pos.x + this.stepFractionX);
		const startY = f(this.Pos.y + this.stepFractionY);
		const remainingX = f(step.point.x - startX);
		const remainingY = f(step.point.y - startY);
		const [dx, dy] = scaleDeltas(remainingX, remainingY, f(stepTime / walkScale));
		const exactX = f(startX + dx);
		const exactY = f(startY + dy);
		const x = Math.floor(exactX);
		const y = Math.floor(exactY);
		this.stepFractionX = f(exactX - x);
		this.stepFractionY = f(exactY - y);
		if (!dx && !dy) {
			// Movable.cpp:409–413 — the ZERO-DELTA trace, before the abandon. Upstream
			// names the step target `nmptStep`; here it is the loop's `step`. The three
			// `{:.3f}` specs upstream uses are dropped: the port's placeholder has no
			// spec support (Format.js), and raw floats are what it prints.
			logDebugPathfinder(
				"Movable::DoStep",
				"{}: ZERO-DELTA ABANDON at Pos={} step={} step {}/{} dest={} remaining=({},{}) fraction=({},{}) walkScale={} stepTime={} requestedDist={}",
				moveTag(this),
				pstr(this.Pos),
				pstr(step.point),
				this.currentStep,
				this.path.length,
				pstr(this.Destination),
				remainingX,
				remainingY,
				this.stepFractionX,
				this.stepFractionY,
				walkScale,
				stepTime,
				this.requestedGoalDistance,
			);
			this.clearPath(true);
			Log(LogLevel.DEBUG, "PathFinder", "Abandoning because I'm exactly at the goal"); // Movable.cpp:415
			this.pathAbandoned = true;
			return;
		}
		// Movable.cpp:419–424: "trying to move should break the current modal action if a special
		// effect is in place" — Scriptable::As<Actor>(this) then SetModal(Modal::None).
		if (this.fxqueue?.hasEffect?.({ name: "ModalStateCheck", opcode: -1 }))
			if (typeof this.setModal === "function") this.setModal(0 /* Modal::None */);

		// Movable.cpp:427–431 — probe the same whole pixel this step would commit.
		const flags = GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_SELF;
		const blocker = area.getActorAt(new Point(x, y), flags, this, game);
		const blocks = this.blocksSearchMap();
		const control = area.services.gameControl ?? game?.services.gameControl;
		const inScene = Boolean(control?.inCutSceneMode?.() ?? control?.inCutscene?.());
		const canPush = () =>
			this.validTarget(GA.CAN_BUMP, null, game) &&
			blocker.validTarget(GA.ONLY_BUMPABLE, null, game);
		// Port deviation (rule 25; SCENEWEDGE-1): a cut scene waits for its actors, so one that stands wedged between two
		// that never move hangs the game: Torak of Shaengarne between his kegs. Walls do not hold them either (:505).
		const fixed = blocker && !blocker.hasMovementInProgress?.() && !canPush();
		// Port deviation (rule 25; WEDGE-1): the route leads around whoever stands still by whole tiles, this probe asks for
		// a pixel in an ellipse around another centre. A route that brushed a keg was refused at each step, for ever.
		const through = fixed && (inScene || this.#routePasses(blocker, x, y, area));
		if (blocks && !through && blocker?.blocksSearchMap()) {
			// Movable.cpp:432–464 — distance to the destination and personal distance
			// to the step are separate checks. Path.Size() counts already-reached nodes.
			const distToDest = distance(this.Destination, this);
			const withinRequestedRange =
				this.requestedGoalDistance === 0 || distToDest <= this.requestedGoalDistance;
			const stepPersonalDist = personalDistance(step.point, this);
			const nearGoalCutoff = feet2Pixels(1, angleFromPoints(this.Pos, step.point));
			const nearStep = stepPersonalDist <= nearGoalCutoff;
			const lastNode = this.path.length === 1;
			const trace = inDebugMode(DebugMode.PATHFINDER);
			if (trace && lastNode && nearStep && !withinRequestedRange) {
				logDebugPathfinder(
					"Movable::DoStep",
					"{}: NEAR-GOAL HELD (out of requested range) at Pos={} step={} dest={} distToDest={} > requestedDist={} stepPersonalDist={} cutoff={} blocker={} at {}",
					moveTag(this),
					pstr(this.Pos),
					pstr(step.point),
					pstr(this.Destination),
					distToDest,
					this.requestedGoalDistance,
					stepPersonalDist,
					nearGoalCutoff.toFixed(1),
					blocker.getScriptName(),
					pstr(blocker.Pos),
				);
			}
			if (lastNode && withinRequestedRange && nearStep) {
				if (trace) {
					logDebugPathfinder(
						"Movable::DoStep",
						"{}: NEAR-GOAL ABANDON at Pos={} step={} dest={} pathSize={} distToDest={} requestedDist={} (withinRequested={}) stepPersonalDist={} <= cutoff={} myRadius={} blocker={} at {} blockerRadius={} rawDistToBlocker={}",
						moveTag(this),
						pstr(this.Pos),
						pstr(step.point),
						pstr(this.Destination),
						this.path.length,
						distToDest,
						this.requestedGoalDistance,
						withinRequestedRange,
						stepPersonalDist,
						nearGoalCutoff.toFixed(1),
						this.Type === ScriptableType.ST_ACTOR ? this.circleSize2Radius() * 4 : 0,
						blocker.getScriptName(),
						pstr(blocker.Pos),
						blocker.circleSize2Radius() * 4,
						distance(blocker, this),
					);
				}
				this.clearPath(true);
				this.NewOrientation = this.Orientation;
				Log(LogLevel.DEBUG, "PathFinder", "Abandoning because I'm close to the goal"); // Movable.cpp:463
				this.pathAbandoned = true;
				return;
			}
			if (canPush()) {
				// Movable.cpp:468–470
				logDebugPathfinder(
					"Movable::DoStep",
					"{}: bumping {} away from {} (I'm at {}, step {}/{})",
					moveTag(this),
					blocker.getScriptName?.() ?? "",
					pstr(blocker.Pos),
					pstr(this.Pos),
					this.currentStep,
					this.path.length,
				);
				blocker.bumpAway(this, dx, dy);
			} else {
				this.backoff();
				// Movable.cpp:474–481 — read the rolled wait and both capabilities after backoff.
				if (trace) {
					logDebugPathfinder(
						"Movable::DoStep",
						"{}: backing off for {} ticks, {} at {} blocks me at {} (step {}/{}, dest={} distToDest={} requestedDist={} iCanBump={} blockerBumpable={} lastNode={} nearStep={})",
						moveTag(this),
						this.randomBackoff,
						blocker.getScriptName(),
						pstr(blocker.Pos),
						pstr(this.Pos),
						this.currentStep,
						this.path.length,
						pstr(this.Destination),
						distToDest,
						this.requestedGoalDistance,
						this.Type === ScriptableType.ST_ACTOR && this.validTarget(GA.CAN_BUMP, null, game),
						blocker.validTarget(GA.ONLY_BUMPABLE, null, game),
						lastNode,
						nearStep,
					);
				}
				return;
			}
		}
		const wall = (px, py) => area.getBlocked(new Point(px, py)) & PATH_MAP_FLAGS.SIDEWALL;
		if (
			blocks &&
			!inScene &&
			wall(x, y) &&
			wall(x + 1, y) &&
			wall(x, y + 1) &&
			wall(x + 1, y + 1)
		) {
			// Movable.cpp:495–504 — the radius probe only supplies the debug trace.
			if (inDebugMode(DebugMode.PATHFINDER)) {
				const wallProbe = new Point(x, y);
				logDebugPathfinder(
					"Movable::DoStep",
					"{}: WALL ABANDON at Pos={} SM={} probe={} probeFlags={} stepTarget={} delta=({},{}) step {}/{} dest={} bumped={} probeRadiusFlags={} posFlags={} distToDest={} requestedDist={} releasingActionID={}",
					moveTag(this),
					pstr(this.Pos),
					pstr(this.SMPos),
					pstr(wallProbe),
					area.getBlocked(wallProbe) & 0xff,
					pstr(step.point),
					dx,
					dy,
					this.currentStep,
					this.path.length,
					pstr(this.Destination),
					this.bumped,
					area.getBlockedInRadius(wallProbe, this.circleSize) & 0xff,
					area.getBlocked(this.Pos) & 0xff,
					distance(this.Destination, this),
					this.requestedGoalDistance,
					this.CurrentAction?.actionID ?? -1,
				);
			}
			Log(LogLevel.DEBUG, "PathFinder", "Abandoning because I'm in front of a wall"); // Movable.cpp:505
			this.clearPath(true);
			this.releaseCurrentAction(); // otherwise MoveToPoint and others that keep retrying will loop
			this.NewOrientation = this.Orientation;
			return;
		}
		if (blocks) area.clearSearchMapFor(this);
		this.setStanceDirect(this.InternalFlags & IF.RUNNING ? IE_ANI.RUN : IE_ANI.WALK);
		this.setPos(new Point(x, y));
		this.oldPos = this.Pos;
		// Movable.cpp:520 — `if (actor && blocksSearch)`: only real actors paint the map
		if (blocks && this.Type === ScriptableType.ST_ACTOR)
			area.tileProps?.paintSearchMap(
				this.SMPos,
				this.circleSize,
				this.isInExtendedParty() ? PATH_MAP_FLAGS.PC : PATH_MAP_FLAGS.NPC,
			);
		this.setOrientation(step.orient, false);
		this.timeStartStep = time;
		if (this.Pos.equals(step.point)) this.#advancePastReachedStep();
	}

	/** AdvancePastReachedStep (Movable.cpp:533–559). */
	#advancePastReachedStep() {
		this.stepFractionX = this.stepFractionY = 0;
		this.path[this.currentStep++].waypoint = false;
		if (this.currentStep < this.path.length) return true;
		if (this.movementState === MovementState.FindPathScheduled) {
			this.path = [];
			this.currentStep = 0;
		} else this.clearPath(true);
		this.NewOrientation = this.Orientation;
		this.pathfindingDistance = this.circleSize;
		return false;
	}

	/** HandleAnkhegStance (Movable.cpp:964–977). Animation type arrives from the avatar data. */
	handleAnkhegStance(emerge) {
		const stance = emerge ? IE_ANI.EMERGE : IE_ANI.HIDE;
		if (
			this.path.length &&
			this.StanceID !== stance &&
			// actor->GetAnims()->GetAnimType() == IE_ANI_TWO_PIECE (:972); was an unset service
			this.getAnims?.()?.getAnimType?.() === 17
		) {
			this.setStance(stance);
			this.setWait(15);
		}
	}

	/** BumpAway (Movable.cpp:251–273), FindBumpSpot (Movable.cpp:206–249), IsOutOfTheWayOf (Movable.cpp:191–203) — verified, unit-tested (r1612-movable-bumpaway.test.js). */
	bumpAway(bumper, dx, dy) {
		const area = this.getCurrentArea();
		area.clearSearchMapFor(this);
		if (!this.bumped) this.oldPos = this.Pos;
		this.bumped = true;
		this.bumpBackTries = 0;
		const beforeBump = this.Pos; // Movable.cpp:259 — logged as the "from" half
		let next = this.#findBumpSpot(area, bumper, dx, dy);
		const foundSpotAside = Boolean(next); // Movable.cpp:261
		if (!next) {
			const tile = new SearchmapPoint(this.Pos);
			area.adjustPosition(tile, new Size(1, 1));
			next = tile.toNavmapCenter();
		}
		this.setPos(next);
		if (this.blocksSearchMap()) area.blockSearchMapFor(this);
		// Movable.cpp:269–272
		logDebugPathfinder(
			"Movable::BumpAway",
			"{}: bumped away {} -> {} by {} ({}) (oldPos={}, landed on flags={})",
			moveTag(this),
			pstr(beforeBump),
			pstr(this.Pos),
			bumper.getScriptName?.() ?? "",
			foundSpotAside ? "aside" : "fallback",
			pstr(this.oldPos),
			area.getBlocked(this.Pos) & 0xff,
		);
	}

	/** FindBumpSpot (Movable.cpp:206–249). */
	#findBumpSpot(area, bumper, dx, dy) {
		const tileX = f(dx / W);
		const tileY = f(dy / H);
		const length = f(Math.hypot(tileX, tileY));
		if (!length) return null;
		const hx = f(tileX / length);
		const hy = f(tileY / length);
		const bx = f((this.Pos.x - bumper.Pos.x) / W);
		const by = f((this.Pos.y - bumper.Pos.y) / H);
		const side = f(f(hx * by) - f(hy * bx));
		let best = null;
		let bestScore = Infinity;
		for (let y = -2; y <= 2; y++) {
			for (let x = -2; x <= 2; x++) {
				if (!x && !y) continue;
				const point = new SearchmapPoint(this.SMPos.x + x, this.SMPos.y + y).toNavmapCenter();
				if (
					!(area.getBlockedInRadius(point, this.circleSize) & PATH_MAP_FLAGS.PASSABLE) ||
					!this.#isOutOfTheWayOf(bumper, point) ||
					!area.isWalkableTo(this.Pos, point, false, this)
				)
					continue;
				const ahead = f(f(x * hx) + f(y * hy));
				const cellSide = f(f(hx * y) - f(hy * x));
				let score = f(f(Math.hypot(x, y)) + Math.max(ahead, 0));
				if (cellSide * side < 0) score = f(score + 0.25);
				if (score < bestScore) {
					bestScore = score;
					best = point;
				}
			}
		}
		return best;
	}

	/** IsOutOfTheWayOf (Movable.cpp:191–202). */
	#isOutOfTheWayOf(bumper, point) {
		const clearance = Math.max(1, this.circleSize - 1);
		let from = bumper.Pos;
		for (let i = bumper.currentStep; i < bumper.path.length; i++) {
			const to = bumper.path[i].point;
			if (tileDistanceToSegment(point, from, to) <= clearance) return false;
			from = to;
		}
		return tileDistanceToSegment(point, bumper.Destination, bumper.Destination) > clearance;
	}

	/** BumpBack (Movable.cpp:275–314) — the blocked-spot retreat: un-bump when the
	 * old position is passable again (or blocked only by this same actor), else
	 * re-block and give up after MAX_BUMP_BACK_TRIES near the destination. The
	 * non-actor/no-area guards are rule-12 additions (upstream :276 is silent).
	 * — verified, unit-tested (movable-verify.test.js). */
	bumpBack(game = this.services.game) {
		if (this.Type !== ScriptableType.ST_ACTOR) {
			Log(LogLevel.WARNING, "Movable", `BumpBack called on non-actor type ${this.Type}`);
			return;
		}
		const area = this.getCurrentArea();
		if (!area) {
			Log(LogLevel.WARNING, "Movable", `BumpBack ${this.getScriptName()}: no current area`);
			return;
		}
		area.clearSearchMapFor(this);
		const flags = area.getBlocked(this.oldPos);
		const { PASSABLE, ACTOR } = PATH_MAP_FLAGS;
		if (
			flags & PASSABLE ||
			((flags & ACTOR) === ACTOR &&
				area.getActorAt(this.oldPos, GA.NO_DEAD | GA.NO_UNSCHEDULED, null, game) === this)
		) {
			this.bumped = false;
			this.moveTo(this.oldPos);
			this.bumpBackTries = 0;
			return;
		}
		area.blockSearchMapFor(this);
		const limit = (this.circleSize * 32) ** 2;
		if (
			this.getStat(IE.IE_EA) < IE.EA_GOODCUTOFF &&
			++this.bumpBackTries > MAX_BUMP_BACK_TRIES &&
			squaredDistance(this.Pos, this.oldPos) < limit
		) {
			this.oldPos = this.Pos;
			this.bumped = false;
			this.bumpBackTries = 0;
			if (squaredDistance(this.Pos, this.Destination) < limit) {
				// Movable.cpp:305–310 — report abandoning the path only when we clear it.
				logDebugPathfinder(
					"Movable::BumpBack",
					"{}: BUMP-BACK ABANDON after {} tries at {} (dest={} dist={} < cutoff={}), original spot still blocked (flags={})",
					moveTag(this),
					MAX_BUMP_BACK_TRIES,
					pstr(this.Pos),
					pstr(this.Destination),
					distance(this.Destination, this),
					this.circleSize * 32,
					flags & 0xff,
				);
				this.clearPath(true);
			}
		}
	}

	/** MoveTo (Movable.cpp:917–926). */
	moveTo(point) {
		const area = this.getCurrentArea();
		// rule-12 hardening: upstream dereferences the area unconditionally (audit F2)
		if (!area)
			Log(
				LogLevel.ERROR,
				"Movable",
				"moveTo: {} has no current area",
				this.scriptName ?? this.getGlobalID(),
			);
		area?.clearSearchMapFor(this);
		this.setPos(point);
		this.oldPos = this.Pos;
		this.Destination = this.Pos;
		if (this.blocksSearchMap()) area?.blockSearchMapFor(this);
	}

	/** Stop (Movable.cpp:928–932). */
	stop(flags = 0) {
		super.stop(flags);
		this.clearPath(true);
	}

	/** ClearPath (Movable.cpp:934–960). */
	clearPath(resetDestination = true) {
		// Movable.cpp:936–938 — only a path in progress is worth a trace
		if (this.hasMovementInProgress())
			logDebugPathfinder(
				"Movable::ClearPath",
				"{}: dropping movement (state={}, {} path nodes left, request ID={}, at {} heading for {})",
				moveTag(this),
				this.movementState,
				this.path.length,
				this.pathRequestId,
				pstr(this.Pos),
				pstr(this.Destination),
			);
		this.pathAbandoned = false;
		if (resetDestination) {
			this.Destination = new Point(this.Pos.x, this.Pos.y);
			if (this.StanceID === IE_ANI.WALK || this.StanceID === IE_ANI.RUN) {
				this.setStanceDirect(IE_ANI.AWAKE);
			}
			this.handleAnkhegStance(true);
			this.InternalFlags &= ~IF.NORETICLE;
		}
		this.path = [];
		this.currentStep = 0;
		this.stepFractionX = 0;
		this.stepFractionY = 0;
		this.setMovementState(MovementState.NoMovement);
		this.cancelPathRequest();
	}

	svc() {
		const base = super.svc();
		return memoSvc(this, "_svcMovable", base, () => ({
			...base,
			getGameTicks: () => this.getCurrentArea()?.game?.Ticks ?? this.services.game?.Ticks ?? 0,
			rand: (min, max) => RAND(min, max),
			...this.services,
		}));
	}

	// AdvancePastReachedStep / BumpBack / FindBumpSpot / IsOutOfTheWayOf /
	// TrimStaleLeadingSteps are ported as the private #helpers above (private
	// upstream, Movable.h); the round-650 public duplicate stubs were removed
	// (round 659).
}
