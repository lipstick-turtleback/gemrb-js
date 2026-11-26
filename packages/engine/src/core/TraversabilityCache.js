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
import {
	SEARCHMAP_TILE_HEIGHT as H,
	Point,
	SearchmapPoint,
	SEARCHMAP_TILE_WIDTH as W,
} from "./Region.js";
import { Selectable } from "./Scriptable/Selectable.js";

export const EMPTY_ACTOR_TOKEN = 0; // TraversabilityCache.h:54
export const ACTOR_TOKEN = 1;
export const SOLID_ACTOR_TOKEN = 15;

/** ComputeActorFootprint (TraversabilityCache.cpp:36–61) — unverified, mechanically translated. */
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
	const centre = new Point(pos.x, pos.y);
	return {
		firstX,
		lastX,
		firstY,
		lastY,
		centre,
		ellipseR: radius,
		covers(tile) {
			return (
				tile.x >= this.firstX &&
				tile.x <= this.lastX &&
				tile.y >= this.firstY &&
				tile.y <= this.lastY &&
				(this.ellipseR < 1 || tile.toNavmapCenter().isWithinEllipse(this.ellipseR, this.centre))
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
		const footprint = computeActorFootprint(
			actor.Pos,
			actor.getSizeCategory?.() ?? actor.circleSize,
			size.w,
			size.h,
		);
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

// TODO(unverified): deferred performance-only divergence: full snapshot rebuild replaces the incremental cached-actor diff (TraversabilityCache.cpp:141–260).
/** TraversabilityCache (TraversabilityCache.cpp) — per-frame token grid. */
export class TraversabilityCache {
	constructor(map, game) {
		this.map = map;
		this.game = game;
		this.traversabilityData = new Uint8Array(0);
		this.hasBeenUpdatedThisFrame = false;
		// GemRB's ctor only RESERVES capacity for the actor-state cache (TraversabilityCache.cpp
		// CachedActorsState(reserve)); it starts EMPTY, so the first Update() sees every map
		// actor as new and rebuilds the grid.
		this.cachedActorsState = new Map();
	}

	captureActorStates() {
		const actors = this.map.actors ?? [];
		const game = this.game ?? this.map.game;
		const state = new Map();
		for (const actor of actors) {
			state.set(actor, {
				pos: new Point(actor.Pos.x, actor.Pos.y),
				size: actor.getSizeCategory?.() ?? actor.circleSize,
				alive: actor.validTarget(GA.NO_DEAD | GA.NO_UNSCHEDULED, null, game),
				bumpable: actor.validTarget(GA.ONLY_BUMPABLE, null, game),
			});
		}
		return state;
	}

	actorStateMatches(nextState) {
		if (this.cachedActorsState.size !== nextState.size) return false;
		for (const [actor, next] of nextState) {
			const previous = this.cachedActorsState.get(actor);
			if (
				!previous ||
				previous.pos.x !== next.pos.x ||
				previous.pos.y !== next.pos.y ||
				previous.size !== next.size ||
				previous.alive !== next.alive ||
				previous.bumpable !== next.bumpable
			) {
				return false;
			}
		}
		return true;
	}

	/** ValidateTraversabilityCacheSize (TraversabilityCache.cpp) — +1 dumpster cell. */
	validateTraversabilityCacheSize() {
		const size = this.map.tileProps.getSize();
		const expectedSize = size.h * size.w + 1;
		if (this.traversabilityData.length !== expectedSize) {
			this.traversabilityData = new Uint8Array(expectedSize);
		}
	}

	/** Update (TraversabilityCache.cpp:141–260) — unverified, mechanically translated. */
	update() {
		if (this.hasBeenUpdatedThisFrame) return false;
		this.hasBeenUpdatedThisFrame = true;
		const nextState = this.captureActorStates();
		if (this.actorStateMatches(nextState)) return false;
		this.validateTraversabilityCacheSize();
		const size = this.map.tileProps.getSize();
		const snapshot = buildTraversabilitySnapshot(this.map.actors, size, this.game ?? this.map.game);
		this.traversabilityData.fill(EMPTY_ACTOR_TOKEN);
		this.traversabilityData.set(snapshot);
		this.cachedActorsState = nextState;
		return true;
	}

	/** Size (TraversabilityCache.h:105–108) — unverified, mechanically translated. */
	size() {
		return this.traversabilityData.length;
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
		if (x < 0 || y < 0 || x >= size.w || y >= size.h) return EMPTY_ACTOR_TOKEN;
		return this.traversabilityData[y * size.w + x];
	}
}
