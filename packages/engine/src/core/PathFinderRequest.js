// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PathFinderRequest.h
// Purpose: PathFinderRequest declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Point, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";

/** PathFinderRequest.h:39–59. Lower numbers are served first. */
export const FindPathRequestType = Object.freeze({
	WalkTo: 0,
	WalkToFromNewPath: 1,
	AddWaypoint: 2,
	RunAway: 3,
});
export const FindPathRequestPriority = Object.freeze({
	Highest: 0,
	High: 1,
	Normal: 2,
	Immediate: 3,
});

/** Snapshot the caller's data, retaining map and instigator only on the main side (PathFinderRequest.h:78–174). */
export class FindPathRequest {
	constructor({
		requestType = FindPathRequestType.WalkTo,
		priority = FindPathRequestPriority.Normal,
		instigatorIdentity,
		instigatorScriptName,
		map,
		source,
		destination,
		actorSMPos,
		actorCircleSize,
		minDistance,
		actorSpeed,
		pathfindingFlags,
		canRePathIgnoringActors,
		blocksSearchMaps,
		selfBumpable,
	}) {
		this.requestType = requestType;
		this.priority = priority;
		this.instigatorIdentity = instigatorIdentity;
		this.instigatorScriptName = instigatorScriptName;
		this.map = map;
		this.source = new Point(source.x, source.y);
		this.destination = new Point(destination.x, destination.y);
		this.actorSMPos = new SearchmapPoint(actorSMPos.x, actorSMPos.y);
		this.actorCircleSize = actorCircleSize;
		this.minDistance = minDistance >>> 0;
		this.actorSpeed = actorSpeed;
		this.pathfindingFlags = pathfindingFlags;
		this.canRePathIgnoringActors = canRePathIgnoringActors;
		this.blocksSearchMaps = blocksSearchMaps;
		this.selfBumpable = selfBumpable;
	}
}

/** PathFinderRequest.h:184–247. IDs are numbers and zero is reserved. */
export const NULL_PATH_REQUEST_ID = 0;
export class FindPathRequestIds {
	#last = 1;

	next() {
		if (++this.#last === 0xffff) this.#last = 1;
		return this.#last;
	}
}
