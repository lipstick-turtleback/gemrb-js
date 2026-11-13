// Faithful 1:1 port of GemRB core/Scriptable/Movable.h + the movement-state
// slice of Movable.cpp (round 322, wave 2).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Movable extends Selectable with the movement state machine. This slice ports
// the state fields + accessors + stance/orientation/clear-path law. The
// pathfinding behavioral methods (DoStep/WalkTo/ScheduleFindPath/
// OnPathCalculated/BumpAway/RandomWalk) ride on the PathFinder (core
// pathfinder.js) and land in the movement slice. `path` is a PathNode array
// here; the full Path type integrates with the pathfinder later.
//
// The MovementState invariant (Movable.h:24–52): Moving implies a non-empty
// path; FindPathScheduled keeps walking the previous path meanwhile;
// PathSearchFailed survives until the next WalkTo for the same destination.

import { getNextFace as getNextFaceOrient, getOrient, Orient } from "../Orientation.js";
import { Point } from "../Region.js";
import { RAND } from "../RNG.js";
import { IF } from "./Scriptable.js";
import { Selectable } from "./Selectable.js";

/** IE_ANI_* stance IDs (CharAnimations.h:29–50). */
export const MAX_ANIMS = 19;
export const IE_ANI = Object.freeze({
	ATTACK: 0,
	AWAKE: 1,
	CAST: 2,
	CONJURE: 3,
	DAMAGE: 4,
	DIE: 5,
	HEAD_TURN: 6,
	READY: 7,
	SHOOT: 8,
	TWITCH: 9,
	WALK: 10,
	ATTACK_SLASH: 11,
	ATTACK_BACKSLASH: 12,
	ATTACK_JAB: 13,
	EMERGE: 14,
	HIDE: 15,
	RUN: 15,
	SLEEP: 16,
	GET_UP: 17,
	PST_START: 18,
});

export const MAX_PATH_TRIES = 8; // Actor.h:80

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
		this.pathRequestId = null;
		this.movementState = MovementState.NoMovement;
		this.path = []; // PathNode[] ({ point })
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

	setMovementState(newState) {
		if (this.movementState === newState) return;
		this.movementState = newState;
	}

	getRandomBackoff() {
		return this.randomBackoff;
	}
	/** Backoff (Movable.cpp:154–162). */
	backoff() {
		this.setStanceDirect(IE_ANI.READY);
		if (this.InternalFlags & IF.RUNNING) {
			this.randomBackoff = RAND(
				Math.trunc((MAX_PATH_TRIES * 2) / 3),
				Math.trunc((MAX_PATH_TRIES * 4) / 3),
			);
		} else {
			this.randomBackoff = RAND(MAX_PATH_TRIES, MAX_PATH_TRIES * 2);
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

	/** SetStance (Movable.cpp:49–93) — death guard + random attack animation. */
	setStance(arg) {
		const { rand } = this.svc();
		if (
			(this.StanceID === IE_ANI.TWITCH || this.StanceID === IE_ANI.DIE) &&
			arg !== IE_ANI.TWITCH
		) {
			if (this.getInternalFlag() & IF.REALLYDIED) return; // stance overridden by death
		}
		if (arg >= MAX_ANIMS) {
			this.setStanceDirect(IE_ANI.AWAKE);
			return;
		}
		this.setStanceDirect(arg);
		if (this.StanceID === IE_ANI.ATTACK) {
			const random = rand(0, 99);
			if (random < this.AttackMovements[0]) this.setStanceDirect(IE_ANI.ATTACK_BACKSLASH);
			else if (random < this.AttackMovements[0] + this.AttackMovements[1])
				this.setStanceDirect(IE_ANI.ATTACK_SLASH);
			else this.setStanceDirect(IE_ANI.ATTACK_JAB);
		}
	}

	/** SetOrientation (Movable.cpp:95–110). */
	setOrientation(value, slow) {
		this.NewOrientation = value;
		if (!slow) this.Orientation = this.NewOrientation;
	}
	setOrientationFromPoints(from, to, slow) {
		this.setOrientation(getOrient(from, to), slow);
	}

	setAttackMoveChances(amc) {
		this.AttackMovements = [...amc];
	}

	/** GetMostLikelyPosition (Movable.cpp:26–42). */
	getMostLikelyPosition() {
		if (this.path.length === 0) return this.Pos;
		const halfway = Math.trunc(this.path.length / 2);
		const node = this.path[halfway];
		if (node?.point && !node.point.isZero()) {
			return node.point.add(new Point(8, 6));
		}
		return this.Destination;
	}

	/** Stop (Movable.cpp:943–947). */
	stop(flags = 0) {
		super.stop(flags);
		this.clearPath(true);
	}

	/** ClearPath (Movable.cpp:949–975). */
	clearPath(resetDestination = true) {
		this.pathAbandoned = false;
		if (resetDestination) {
			this.Destination = new Point(this.Pos.x, this.Pos.y);
			if (this.StanceID === IE_ANI.WALK || this.StanceID === IE_ANI.RUN) {
				this.setStanceDirect(IE_ANI.AWAKE);
			}
			this.InternalFlags &= ~IF.NORETICLE;
		}
		this.path = [];
		this.stepFractionX = 0;
		this.stepFractionY = 0;
		this.setMovementState(MovementState.NoMovement);
		this.pathRequestId = null;
	}

	svc() {
		return {
			...super.svc(),
			getGameTicks: () => 0,
			rand: (min, max) => RAND(min, max),
			...this.services,
		};
	}
}
