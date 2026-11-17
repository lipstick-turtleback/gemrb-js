// Sim-side nav grid: the per-area searchmap (from core's parseSearchmap)
// plus the actor stamping GemRB does in PathFinder.cpp BlockSearchMapFor /
// ClearSearchMapFor (Map.cpp:701-708). Cells are 16×12 px (Region.h:88-90);
// a stamped cell carries the actor's PC/NPC flag on top of the base
// terrain — the pathfinder decides whether stamped cells count as blocked
// (they do, unless the caller allows actors, i.e. approaching).
// SPDX-License-Identifier: GPL-2.0-or-later

import { PATH_MAP_FLAGS, SEARCHMAP_TILE_HEIGHT, SEARCHMAP_TILE_WIDTH } from "@grb/core";

const { PASSABLE, DOOR_OPAQUE, DOOR_IMPASSABLE, PC, NPC } = PATH_MAP_FLAGS;
/** Bits that block movement unless explicitly allowed (PathFinder.cpp:485). */
export const BLOCKING_MASK = PASSABLE;

/**
 * PathFinder gate footprint: `GetBlockedInRadiusTile` checks the circle of
 * radius `size - 2` (size clamped ≥ 2, so a radius-0 "circle" is the tile
 * itself) — PathFinder.cpp:719-722. Placeholder disks until CIRCLES.2DA
 * templates are wired (GemRB plots exact per-size circles, PathFinder.cpp:71).
 * @param {number} circleSize
 * @returns {Array<{dx: number, dy: number}>}
 */
export function circleOffsets(circleSize) {
	return diskOffsets(Math.max(0, circleSize - 2));
}

/** Stamping footprint (Map::BlockSearchMapFor paints the actor's full circle). */
export function actorFootprintOffsets(size) {
	return diskOffsets(Math.max(0, size));
}

const diskCache = new Map();
function diskOffsets(r) {
	const cached = diskCache.get(r);
	if (cached) return cached;
	const cells = [];
	for (let dy = -r; dy <= r; dy++) {
		for (let dx = -r; dx <= r; dx++) {
			if (dx * dx + dy * dy <= r * r + r) cells.push({ dx: dx || 0, dy: dy || 0 }); // +r softens the octant bias; ||0 kills -0
		}
	}
	diskCache.set(r, cells);
	return cells;
}

export class Searchmap {
	/** @param {{ width: number, height: number, flags: Uint8Array }} parsed */
	constructor({ width, height, flags }) {
		this.width = width;
		this.height = height;
		/** base terrain flags, immutable after load (doors edit `current`) */
		this.base = Uint8Array.from(flags);
		/** live flags = base | door bits | actor stamp flags */
		this.current = Uint8Array.from(flags);
		/** cell index → Map(actorKey → flag) */
		this.stamps = new Map();
	}

	inBounds(cx, cy) {
		return cx >= 0 && cy >= 0 && cx < this.width && cy < this.height;
	}

	/** World px → cell. */
	cellFromPixels(x, y) {
		return { cx: Math.floor(x / SEARCHMAP_TILE_WIDTH), cy: Math.floor(y / SEARCHMAP_TILE_HEIGHT) };
	}

	/** Cell → the center pixel GemRB's GetSearchMapToPixel semantics. */
	cellCenter(cx, cy) {
		return {
			x: cx * SEARCHMAP_TILE_WIDTH + SEARCHMAP_TILE_WIDTH / 2,
			y: cy * SEARCHMAP_TILE_HEIGHT + SEARCHMAP_TILE_HEIGHT / 2,
		};
	}

	/** GemRB GetSearchMapValue — flags of one cell. */
	cellFlags(cx, cy) {
		if (!this.inBounds(cx, cy)) return 0; // outside the map blocks like unmarked ground
		return this.current[cy * this.width + cx];
	}

	/** GemRB Map::IsBlocked(px, py) — impassable terrain at a pixel. */
	isBlocked(x, y, { allowActors = false } = {}) {
		const { cx, cy } = this.cellFromPixels(x, y);
		const flags = this.cellFlags(cx, cy);
		const ok =
			flags & PASSABLE && !(flags & DOOR_IMPASSABLE) && (allowActors || !(flags & (PC | NPC)));
		return !ok;
	}

	/**
	 * GemRB BlockSearchMapFor — stamp an actor's circle.
	 * @param {number} cx circle center cell
	 * @param {number} cy
	 * @param {number} circleSize
	 * @param {number} flag PC or NPC
	 * @param {number} actorKey unique per actor
	 */
	stampCircle(cx, cy, circleSize, flag, actorKey) {
		for (const { dx, dy } of actorFootprintOffsets(circleSize)) {
			const x = cx + dx;
			const y = cy + dy;
			if (!this.inBounds(x, y)) continue;
			const i = y * this.width + x;
			let byActor = this.stamps.get(i);
			if (!byActor) {
				byActor = new Map();
				this.stamps.set(i, byActor);
			}
			byActor.set(actorKey, flag);
			this.current[i] |= flag;
		}
	}

	/** GemRB ClearSearchMapFor — remove and rebuild stamped cells. */
	clearCircle(cx, cy, circleSize, actorKey) {
		for (const { dx, dy } of actorFootprintOffsets(circleSize)) {
			const x = cx + dx;
			const y = cy + dy;
			if (!this.inBounds(x, y)) continue;
			const i = y * this.width + x;
			const byActor = this.stamps.get(i);
			if (!byActor?.delete(actorKey)) continue;
			let bits = 0;
			for (const f of byActor.values()) bits |= f;
			if (byActor.size === 0) this.stamps.delete(i);
			// rebuild from base + door bits + remaining stamps (doors live in `base`
			// after Door.SetOpen toggles them, see doorBits below)
			this.current[i] = (this.base[i] | bits) & 0xff;
		}
	}

	/**
	 * Door::ImpedeBlocks (Door.cpp:57–63): `tmp = GetSearchMapPointType(p)
	 * & NOTDOOR; PaintSearchMapPointType(p, tmp | value)` — the two door
	 * bits (DOOR_OPAQUE 16 | DOOR_IMPASSABLE 32 = 0x30) are the only ones
	 * ever written; every other bit of the cell is preserved (NOTDOOR =
	 * ACTOR|AREAMASK = 0xcf). Passing value = 0 ("open") clears only the
	 * door bits; terrain bits stay.
	 */
	paintDoor(cx, cy, value) {
		if (!this.inBounds(cx, cy)) return;
		const i = cy * this.width + cx;
		this.base[i] = (this.base[i] & ~(DOOR_OPAQUE | DOOR_IMPASSABLE)) | value; // & NOTDOOR, then paint
		let stamps = 0;
		for (const bits of this.stamps.get(i)?.values() ?? []) stamps |= bits;
		this.current[i] = (this.base[i] | stamps) & 0xff;
	}
}
