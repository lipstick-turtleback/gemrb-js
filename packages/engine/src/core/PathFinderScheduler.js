// SPDX-License-Identifier: GPL-2.0-or-later

import { PATH_MAP_FLAGS } from "@grb/core";
import { squaredDistance } from "./Geometry.js";
import { findPath, PF } from "./PathFinder.js";
import {
	FindPathRequestIds,
	FindPathRequestPriority,
	NULL_PATH_REQUEST_ID,
} from "./PathFinderRequest.js";
import { SEARCHMAP_TILE_WIDTH } from "./Region.js";
import { TileProps } from "./TileProps.js";
import { buildTraversabilitySnapshot } from "./TraversabilityCache.js";

const restoreRadiusSquared = (3 * 3 * SEARCHMAP_TILE_WIDTH) ** 2;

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

function copyTileProps(tileProps) {
	return new TileProps({
		width: tileProps.size.w,
		height: tileProps.size.h,
		flags: tileProps.searchMap,
	});
}

/** Worker-side search-map repaint (PathFinder.cpp:682–699, PathFinderScheduler.cpp:1021–1030). */
function calculateQueuedPath(snapshot, request) {
	const tileProps = copyTileProps(snapshot.tileProps);
	if (request.blocksSearchMaps) {
		const { UNMARKED, PC, NPC } = PATH_MAP_FLAGS;
		tileProps.paintSearchMap(request.actorSMPos, UNMARKED, request.actorCircleSize);
		for (const actor of snapshot.actors) {
			if (actor.identity === request.instigatorIdentity) continue;
			if (squaredDistance(actor.pos, request.source) > restoreRadiusSquared) continue;
			tileProps.paintSearchMap(actor.smPos, actor.isPC ? PC : NPC, actor.circleSize);
		}
	}
	return calculateRequestedPath(snapshot.traversability, tileProps, request, snapshot.options);
}

/** Immediate and zero-worker queued modes (PathFinderScheduler.cpp:181–229,341–468). */
export class PathFinderScheduler {
	#ids = new FindPathRequestIds();
	#incoming = new Map();
	#scheduled = Array.from({ length: FindPathRequestPriority.Immediate }, () => new Map());
	#found = new Map();
	#snapshots = new Map();

	constructor({ mode = "immediate" } = {}) {
		this.mode = mode;
	}

	/** RequestPath (PathFinderScheduler.cpp:65–109). */
	requestPath(request) {
		for (const queue of [this.#incoming, ...this.#scheduled]) {
			for (const [id, entry] of queue) {
				if (entry.request.instigatorIdentity === request.instigatorIdentity) queue.delete(id);
			}
		}

		const id = this.#ids.next();
		if (this.mode === "immediate" || request.priority === FindPathRequestPriority.Immediate) {
			if (request.map && request.instigatorIdentity) {
				const path = request.map.calculateImmediatePath(request);
				request.instigatorIdentity.onPathCalculated(path, request);
			}
			return NULL_PATH_REQUEST_ID;
		}

		this.#incoming.set(id, { request });
		return id;
	}

	/** CancelPath, IsRequestLive and result ownership (PathFinderScheduler.cpp:112–179). */
	cancelPath(id) {
		this.#incoming.delete(id);
		for (const queue of this.#scheduled) queue.delete(id);
		this.#found.delete(id);
	}

	isRequestLive(id) {
		return this.#incoming.has(id) || this.#found.has(id) || this.#scheduled.some((q) => q.has(id));
	}

	takeCompletedPath(id) {
		const result = this.#found.get(id);
		this.#found.delete(id);
		return result;
	}

	/** Sync (PathFinderScheduler.cpp:341–468,558–705). With zero workers, the previous
	 * frame's scheduled work completes here, before this frame's incoming requests are dispatched. */
	sync(maps) {
		if (this.mode === "immediate") return;
		for (const queue of this.#scheduled) {
			// Insertion order is oldest dispatch frame first, within a single priority.
			for (const [id, { request }] of queue) {
				const snapshot = this.#snapshots.get(request.map);
				if (snapshot)
					this.#found.set(id, { path: calculateQueuedPath(snapshot, request), request });
			}
			queue.clear();
		}
		if (!this.#incoming.size) return;

		for (const [id, entry] of this.#incoming) {
			this.#scheduled[entry.request.priority].set(id, entry);
		}
		this.#incoming.clear();

		this.#snapshots.clear();
		for (const map of maps) {
			if (!map.tileProps) continue;
			this.#snapshots.set(map, {
				tileProps: copyTileProps(map.tileProps),
				traversability: buildTraversabilitySnapshot(map.actors, map.tileProps.size, map.game),
				actors: map.actors
					.filter((actor) => actor.blocksSearchMap())
					.map((actor) => ({
						identity: actor,
						pos: { x: actor.Pos.x, y: actor.Pos.y },
						smPos: { x: actor.SMPos.x, y: actor.SMPos.y },
						circleSize: actor.circleSize,
						isPC: actor.isPC(),
					})),
				options: map.pathFinderOptions(),
			});
		}
	}

	/** OnMapDeletion (PathFinderScheduler.cpp:709–764). */
	onMapDeletion(map) {
		for (const queue of [this.#incoming, ...this.#scheduled, this.#found]) {
			for (const [id, { request }] of queue) {
				if (request.map === map) queue.delete(id);
			}
		}
		this.#snapshots.delete(map);
	}
}
