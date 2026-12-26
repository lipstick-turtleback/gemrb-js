// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PathFinderScheduler.cpp
// Purpose: Portable snapshot-based route calculation for workers.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Size } from "@gemrb-js/formats/core/Region.js";
import { clearSearchMapFor, findPath, PF } from "./PathFinder.js";
import { OwningTileProps } from "./TileProps.js";

/** PerformPathCalculation (PathFinderScheduler.cpp:788–819). */
export function calculateRequestedPath(traversability, tileProps, request, options) {
	// PathFinderScheduler.cpp:791–795 — the request's script name feeds FindPath's debug lines
	const context = {
		circleSize: request.actorCircleSize,
		scriptName: request.instigatorScriptName,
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

/**
 * Rebuild the worker's private TileProps from the snapshot's packed copy. Upstream shares one
 * `std::shared_ptr<const OwningTileProps>` with the worker thread
 * (PathFinderScheduler.cpp:657, :906–907); a port worker message carries bytes instead, so the
 * sender serializes the packed buffer (`packedTerrain`) and this side re-materializes it with
 * the upstream empty-props ctor (OwningTileProps::MakeEmpty, TileProps.cpp:182–185).
 * @param {{ width: number, height: number, props: Uint32Array }} terrain
 */
function tilePropsOf(terrain) {
	const tileProps = OwningTileProps.makeEmpty(new Size(terrain.width, terrain.height));
	const dest = tileProps.getPropPtr();
	if (!dest) return tileProps;
	if (!terrain.props) {
		Log(
			LogLevel.ERROR,
			"PathFinderWorker",
			"snapshot terrain carries no packed props: {}",
			terrain,
		);
		return tileProps;
	}
	dest.set(terrain.props.subarray(0, dest.length));
	return tileProps;
}

/** Worker-side search-map repaint (PathFinder.cpp:682–699, PathFinderScheduler.cpp:1021–1030). */
export function calculateQueuedPath(snapshot, request, options) {
	const tileProps = tilePropsOf(snapshot.terrain);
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
