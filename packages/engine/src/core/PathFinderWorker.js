// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PathFinderScheduler.cpp
// Purpose: Portable snapshot-based route calculation for workers.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { clearSearchMapFor, findPath, PF } from "./PathFinder.js";
import { TileProps } from "./TileProps.js";

/** PerformPathCalculation (PathFinderScheduler.cpp:788–819). */
export function calculateRequestedPath(traversability, tileProps, request, options) {
	const context = {
		circleSize: request.actorCircleSize,
		selfBumpable: request.selfBumpable,
	};
	const search = (flags) =>
		findPath(
			traversability,
			tileProps,
			request.source,
			request.destination,
			context,
			request.minDistance,
			flags,
			options,
		);
	let path = search(request.pathfindingFlags);
	if (!path.length && request.canRePathIgnoringActors) {
		request.pathfindingFlags &= ~PF.ACTORS_ARE_BLOCKING;
		path = search(request.pathfindingFlags);
	}
	return path;
}

/** Worker-side search-map repaint (PathFinder.cpp:682–699, PathFinderScheduler.cpp:1021–1030). */
export function calculateQueuedPath(snapshot, request, options) {
	const tileProps = new TileProps(snapshot.terrain);
	if (request.blocksSearchMaps) {
		clearSearchMapFor(
			tileProps,
			snapshot.actors,
			request.instigatorIdentity,
			request.source,
			request.actorSMPos,
			request.actorCircleSize,
		);
	}
	return calculateRequestedPath(snapshot.traversability, tileProps, request, options);
}

/** A worker retains the last snapshot it received. Every calculation paints a private copy. */
export function createPathFinderWorker(options) {
	let snapshot;
	return (job) => {
		snapshot = job.snapshot ?? snapshot;
		return {
			path: calculateQueuedPath(snapshot, job.request, options),
			pathfindingFlags: job.request.pathfindingFlags,
		};
	};
}
