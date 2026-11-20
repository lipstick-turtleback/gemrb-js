// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TraversabilityCache.cpp core/TraversabilityCache.h
// Purpose: TraversabilityCache implementation for core engine behavior.
// Readiness: 85% (partial) / 65% (partial)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// TraversabilityCache.cpp:36–61,68–84,305–318 and TraversabilityCache.h:54–78.

import { GA } from "../includes/ie_stats.js";
import { SEARCHMAP_TILE_HEIGHT as H, SearchmapPoint, SEARCHMAP_TILE_WIDTH as W } from "./Region.js";
import { Selectable } from "./Scriptable/Selectable.js";

export const ACTOR_TOKEN = 1;
export const SOLID_ACTOR_TOKEN = 15;

export function computeActorFootprint(pos, circleSize, width, height) {
	const base = Selectable.circleSize2Radius(circleSize);
	const halfW = base * 4;
	const halfH = base * 3;
	const farEdge = circleSize < 2 ? 0 : 1;
	const firstX = Math.max(0, Math.ceil((pos.x - halfW - W / 2) / W));
	const firstY = Math.max(0, Math.ceil((pos.y - halfH - H / 2) / H));
	const lastX = Math.min(width - 1, Math.floor((pos.x + halfW + farEdge - 1 - W / 2) / W));
	const lastY = Math.min(height - 1, Math.floor((pos.y + halfH + farEdge - 1 - H / 2) / H));
	const radius = circleSize - 1;
	return {
		firstX,
		lastX,
		firstY,
		lastY,
		covers(tile) {
			return (
				tile.x >= firstX &&
				tile.x <= lastX &&
				tile.y >= firstY &&
				tile.y <= lastY &&
				(radius < 1 || tile.toNavmapCenter().isWithinEllipse(radius, pos))
			);
		},
	};
}

/** Build the worker-equivalent token snapshot for a synchronous request. */
export function buildTraversabilitySnapshot(actors, size, game) {
	const data = new Uint8Array(size.w * size.h);
	for (const actor of actors) {
		if (!actor.validTarget(GA.NO_DEAD | GA.NO_UNSCHEDULED, null, game)) continue;
		const bumpable = actor.validTarget(GA.ONLY_BUMPABLE, null, game);
		const token = bumpable ? ACTOR_TOKEN : SOLID_ACTOR_TOKEN;
		const footprint = computeActorFootprint(actor.Pos, actor.circleSize, size.w, size.h);
		const tile = new SearchmapPoint();
		for (let y = footprint.firstY; y <= footprint.lastY; y++) {
			tile.y = y;
			for (let x = footprint.firstX; x <= footprint.lastX; x++) {
				tile.x = x;
				if (footprint.covers(tile)) data[y * size.w + x] += token;
			}
		}
	}
	return data;
}

/** TraversabilityCache (TraversabilityCache.cpp) — per-frame token grid.
 * The upstream incremental actor-state diff is a performance optimization; the
 * engine rebuilds the equivalent snapshot once per frame on demand. */
export class TraversabilityCache {
	constructor(map, game) {
		this.map = map;
		this.game = game;
		this.traversabilityData = new Uint8Array(0);
		this.hasBeenUpdatedThisFrame = false;
	}

	/** ValidateTraversabilityCacheSize (TraversabilityCache.cpp) — +1 dumpster cell. */
	validateTraversabilityCacheSize() {
		const size = this.map.tileProps.getSize();
		const expectedSize = size.h * size.w + 1;
		if (this.traversabilityData.length !== expectedSize) {
			this.traversabilityData = new Uint8Array(expectedSize);
		}
	}

	/** Update (TraversabilityCache.cpp) — once per frame, only when requested. */
	update() {
		if (this.hasBeenUpdatedThisFrame) return false;
		this.hasBeenUpdatedThisFrame = true;
		this.validateTraversabilityCacheSize();
		const size = this.map.tileProps.getSize();
		const snapshot = buildTraversabilitySnapshot(this.map.actors, size, this.game ?? this.map.game);
		this.traversabilityData.set(snapshot);
		return true;
	}

	/** HasUpdatedTraversabilityThisFrame (TraversabilityCache.h:95–98). */
	hasUpdatedTraversabilityThisFrame() {
		return this.hasBeenUpdatedThisFrame;
	}

	/** MarkNewFrame (TraversabilityCache.h:100–103) — Map::UpdateScripts calls it each tick. */
	markNewFrame() {
		this.hasBeenUpdatedThisFrame = false;
	}

	/** GetData (TraversabilityCache.h:90–93). */
	getData() {
		return this.traversabilityData;
	}

	/** Read a cell token; out-of-range reads hit the dumpster cell (0). */
	getCell(x, y) {
		const size = this.map.tileProps.getSize();
		if (x < 0 || y < 0 || x >= size.w || y >= size.h) return 0;
		return this.traversabilityData[y * size.w + x];
	}
}
