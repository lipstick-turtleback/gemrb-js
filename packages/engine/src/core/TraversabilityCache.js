// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TraversabilityCache.cpp core/TraversabilityCache.h
// Purpose: TraversabilityCache implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// TraversabilityCache.cpp:36–332 and TraversabilityCache.h:53–205.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	SEARCHMAP_TILE_HEIGHT as H,
	Point,
	SearchmapPoint,
	SEARCHMAP_TILE_WIDTH as W,
} from "@gemrb-js/formats/core/Region.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { Selectable } from "./Scriptable/Selectable.js";

export const EMPTY_ACTOR_TOKEN = 0; // TraversabilityCache.h:54
export const ACTOR_TOKEN = 1;
export const SOLID_ACTOR_TOKEN = 15;
const CELL_STATES = [EMPTY_ACTOR_TOKEN, SOLID_ACTOR_TOKEN, ACTOR_TOKEN]; // TraversabilityCache.cpp:304–308
const FLAG_BUMPABLE = 1; // TraversabilityCache.h:133
const FLAG_ALIVE = 2; // TraversabilityCache.h:134

/** ComputeActorFootprint (TraversabilityCache.cpp:36–61) — verified, unit-tested (batch68-traversability.test.js). */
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
				(tile.x - this.firstX) >>> 0 <= (this.lastX - this.firstX) >>> 0 &&
				(tile.y - this.firstY) >>> 0 <= (this.lastY - this.firstY) >>> 0 &&
				(this.ellipseR < 1 || tile.toNavmapCenter().isWithinEllipse(this.ellipseR, this.centre))
			);
		},
	};
}

/** CachedActorsState (TraversabilityCache.h:132) — parallel actor-state vectors. */
class CachedActorsState {
	constructor() {
		this.actor = [];
		this.pos = [];
		this.flags = [];
		this.sizeCategory = [];
	}

	// TraversabilityCache.h:159–177 — verified, unit-tested (batch68-traversability.test.js).
	setIsBumpable(index, value) {
		this.flags[index] =
			(this.flags[index] & ~(1 << FLAG_BUMPABLE)) | (Number(value) << FLAG_BUMPABLE);
	}

	setIsAlive(index, value) {
		this.flags[index] = (this.flags[index] & ~(1 << FLAG_ALIVE)) | (Number(value) << FLAG_ALIVE);
	}

	getIsBumpable(index) {
		return Boolean(this.flags[index] & (1 << FLAG_BUMPABLE));
	}

	getIsAlive(index) {
		return Boolean(this.flags[index] & (1 << FLAG_ALIVE));
	}

	/** AddCachedActorState (TraversabilityCache.cpp:68–84) — verified, unit-tested (r1844-traversability-state.test.js). */
	addCachedActorState(actor, game) {
		if (!actor) {
			Log(LogLevel.ERROR, "TraversabilityCache", "Cannot cache a null actor");
			return -1;
		}
		const index = this.actor.length;
		this.actor.push(actor);
		this.pos.push(new Point(actor.Pos.x, actor.Pos.y));
		this.sizeCategory.push(actor.getSizeCategory());
		this.flags.push(0);
		this.setIsBumpable(index, actor.validTarget(GA.ONLY_BUMPABLE, null, game));
		this.setIsAlive(index, actor.validTarget(GA.NO_DEAD | GA.NO_UNSCHEDULED, null, game));
		return index;
	}

	/** ClearOldPosition (TraversabilityCache.cpp:86–102) — verified, unit-tested (r1844-traversability-state.test.js). */
	clearOldPosition(index, data, width) {
		const token = this.getCellStateFromFlags(index);
		const height = Math.trunc((data.length - 1) / width);
		const footprint = computeActorFootprint(
			this.pos[index],
			this.sizeCategory[index],
			width,
			height,
		);
		for (let y = footprint.firstY; y <= footprint.lastY; y++) {
			const rowBase = y * width;
			for (let x = footprint.firstX; x <= footprint.lastX; x++) {
				const tile = new SearchmapPoint(x, y);
				if (!footprint.covers(tile)) continue;
				data[rowBase + x] = data[rowBase + x] - token;
			}
		}
	}

	/** MarkNewPosition (TraversabilityCache.cpp:104–130) — verified, unit-tested (r1844-traversability-state.test.js). */
	markNewPosition(index, data, width, updateSelf = false, game) {
		const addedIndex = this.addCachedActorState(this.actor[index], game);
		const token = this.getCellStateFromFlags(addedIndex);
		const height = Math.trunc((data.length - 1) / width);
		const footprint = computeActorFootprint(
			this.actor[index].Pos,
			this.sizeCategory[addedIndex],
			width,
			height,
		);
		for (let y = footprint.firstY; y <= footprint.lastY; y++) {
			const rowBase = y * width;
			for (let x = footprint.firstX; x <= footprint.lastX; x++) {
				const tile = new SearchmapPoint(x, y);
				if (!footprint.covers(tile)) continue;
				data[rowBase + x] = data[rowBase + x] + token;
			}
		}
		if (updateSelf) {
			this.flags[index] = this.flags[addedIndex];
			this.pos[index] = this.pos[addedIndex];
			this.sizeCategory[index] = this.sizeCategory[addedIndex];
		}
		this.erase(addedIndex);
	}

	/** UpdateNewState (TraversabilityCache.cpp:132–139) — verified, unit-tested (r1844-traversability-state.test.js). */
	updateNewState(index, game) {
		const addedIndex = this.addCachedActorState(this.actor[index], game);
		this.flags[index] = this.flags[addedIndex];
		this.pos[index] = this.pos[addedIndex];
		this.sizeCategory[index] = this.sizeCategory[addedIndex];
		this.erase(addedIndex);
	}

	/** CachedActorsState::clear (TraversabilityCache.cpp:277–283) — verified, unit-tested (r1844-traversability-state.test.js). */
	clear() {
		this.actor.length = 0;
		this.pos.length = 0;
		this.flags.length = 0;
		this.sizeCategory.length = 0;
	}

	/** CachedActorsState::erase (TraversabilityCache.cpp:285–291) — verified, unit-tested (r1844-traversability-state.test.js). */
	erase(index) {
		this.actor.splice(index, 1);
		this.pos.splice(index, 1);
		this.flags.splice(index, 1);
		this.sizeCategory.splice(index, 1);
	}

	/** CachedActorsState::emplace_back (TraversabilityCache.cpp:293–300) — verified, unit-tested (r1844-traversability-state.test.js). */
	emplaceBack(other) {
		for (const actor of other.actor) this.actor.push(actor);
		for (const pos of other.pos) this.pos.push(pos);
		for (const flags of other.flags) this.flags.push(flags);
		for (const size of other.sizeCategory) this.sizeCategory.push(size);
	}

	/** GetCellStateFromFlags (TraversabilityCache.cpp:302–320) — verified, unit-tested (r1844-traversability-state.test.js). */
	getCellStateFromFlags(index) {
		return CELL_STATES[Number(this.getIsAlive(index)) * (Number(this.getIsBumpable(index)) + 1)];
	}
}

// Lists of one update, kept to be used again. They are emptied after it: a character in them would hold its whole game.
const actorsRemoved = [];
const actorsUpdated = [];
const actorsNew = new CachedActorsState();

/** TraversabilityCache (TraversabilityCache.cpp) — per-frame token grid. */
export class TraversabilityCache {
	constructor(map, game) {
		this.map = map;
		this.game = game;
		this.traversabilityData = new Uint8Array(0);
		this.hasBeenUpdatedThisFrame = false;
		this.cachedActorsState = new CachedActorsState();
	}

	/** ValidateTraversabilityCacheSize (TraversabilityCache.cpp:322–332) — +1 dumpster cell; verified, unit-tested (batch68-traversability.test.js). */
	validateTraversabilityCacheSize() {
		const size = this.map.tileProps.getSize();
		const expectedSize = size.h * size.w + 1;
		if (this.traversabilityData.length !== expectedSize) {
			this.traversabilityData = new Uint8Array(expectedSize);
		}
	}

	/** Update (TraversabilityCache.cpp:141–260) — verified, unit-tested (batch68-traversability.test.js). */
	update() {
		if (this.hasBeenUpdatedThisFrame) return false;
		this.hasBeenUpdatedThisFrame = true;
		actorsRemoved.length = 0;
		actorsUpdated.length = 0;
		actorsNew.clear();
		const cached = this.cachedActorsState;
		const game = this.game ?? this.map.game;

		for (const actor of this.map.actors) {
			const cachedIndex = cached.actor.indexOf(actor);
			if (cachedIndex === -1) {
				actorsNew.addCachedActorState(actor, game);
				continue;
			}
			if (
				cached.pos[cachedIndex].x !== actor.Pos.x ||
				cached.pos[cachedIndex].y !== actor.Pos.y ||
				cached.getIsAlive(cachedIndex) !==
					actor.validTarget(GA.NO_DEAD | GA.NO_UNSCHEDULED, null, game) ||
				cached.getIsBumpable(cachedIndex) !== actor.validTarget(GA.ONLY_BUMPABLE, null, game) ||
				cached.sizeCategory[cachedIndex] !== actor.getSizeCategory()
			) {
				actorsUpdated.push(cachedIndex);
			}
		}

		for (let index = 0; index < cached.actor.length; index++) {
			if (!this.map.actors.includes(cached.actor[index])) actorsRemoved.push(index);
		}
		if (actorsNew.actor.length === 0 && actorsRemoved.length === 0 && actorsUpdated.length === 0)
			return false;

		this.validateTraversabilityCacheSize();
		const width = this.map.tileProps.getSize().w;
		for (const index of actorsRemoved)
			cached.clearOldPosition(index, this.traversabilityData, width);

		for (const index of actorsUpdated) {
			const actor = cached.actor[index];
			if (
				cached.pos[index].x !== actor.Pos.x ||
				cached.pos[index].y !== actor.Pos.y ||
				cached.sizeCategory[index] !== actor.getSizeCategory()
			) {
				cached.clearOldPosition(index, this.traversabilityData, width);
				cached.markNewPosition(index, this.traversabilityData, width, true, game);
				continue;
			}

			const wasAlive = cached.getIsAlive(index);
			const alive = actor.validTarget(GA.NO_DEAD | GA.NO_UNSCHEDULED, null, game);
			if (!wasAlive && alive) {
				cached.markNewPosition(index, this.traversabilityData, width, true, game);
			} else if (wasAlive && !alive) {
				cached.clearOldPosition(index, this.traversabilityData, width);
				cached.updateNewState(index, game);
			}

			if (cached.getIsBumpable(index) !== actor.validTarget(GA.ONLY_BUMPABLE, null, game)) {
				cached.clearOldPosition(index, this.traversabilityData, width);
				cached.markNewPosition(index, this.traversabilityData, width, true, game);
			}
		}

		for (let index = 0; index < actorsNew.actor.length; index++) {
			actorsNew.markNewPosition(index, this.traversabilityData, width, false, game);
		}
		for (let index = actorsRemoved.length - 1; index >= 0; index--)
			cached.erase(actorsRemoved[index]);
		cached.emplaceBack(actorsNew);
		actorsNew.clear();
		return true;
	}

	/** Size (TraversabilityCache.h:105–108) — verified, unit-tested (batch68-traversability.test.js). */
	size() {
		return this.traversabilityData.length;
	}

	/** HasUpdatedTraversabilityThisFrame (TraversabilityCache.h:95–98) — verified, unit-tested (batch68-traversability.test.js). */
	hasUpdatedTraversabilityThisFrame() {
		return this.hasBeenUpdatedThisFrame;
	}

	/** MarkNewFrame (TraversabilityCache.h:100–103) — Map::UpdateScripts calls it each tick; verified, unit-tested (batch68-traversability.test.js). */
	markNewFrame() {
		this.hasBeenUpdatedThisFrame = false;
	}

	/** GetData (TraversabilityCache.h:90–93) — verified, unit-tested (batch68-traversability.test.js). */
	getData() {
		return this.traversabilityData;
	}

	/** Read a cell token; out-of-range reads are empty (0). */
	getCell(x, y) {
		const size = this.map.tileProps.getSize();
		if (x < 0 || y < 0 || x >= size.w || y >= size.h) return EMPTY_ACTOR_TOKEN;
		return this.traversabilityData[y * size.w + x];
	}
}
