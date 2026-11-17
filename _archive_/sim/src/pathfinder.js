// Movement math port of GemRB core/PathFinder.cpp:
//   ScaleDeltas / NormalizeDeltas (PathFinder.cpp:611-640) verbatim —
//   anisotropic tile-space normalization onto the 16×12 px nav grid.
//   findPath is synchronous A* on searchmap cells (the engine spec's sync
//   model; GemRB master runs Theta* asynchronously, see movement spec §0).
//   GridRayCast (PathFinder.h:370-450) + isVisibleLOS
//   (PathFinder.cpp:816-832 behind Map.cpp:2314-2317): SIDEWALL (and, via
//   the SearchMapFixupTable fixup, DOOR_OPAQUE) blocks line of sight.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	PATH_MAP_FLAGS,
	SEARCHMAP_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
} from "@grb/core";
import { dbg } from "./log.js";
import { circleOffsets } from "./searchmap.js";

const { PASSABLE, DOOR_IMPASSABLE, SIDEWALL, PC, NPC } = PATH_MAP_FLAGS;

/**
 * PathFinder::ScaleDeltas (PathFinder.cpp:611). Returns the scaled deltas;
 * JS has no out-params, so it mirrors `dx *= scale; dy *= scale`.
 * @param {number} dx px along x
 * @param {number} dy px along y
 * @param {number} factor stepTime / walkScale (Movable.cpp:397)
 * @returns {[number, number]}
 */
export function scaleDeltas(dx, dy, factor) {
	const STEP_RADIUS = 2.0; // navpx along x, 1/8 of a searchmap tile
	if (dx === 0 && dy === 0) return [0, 0];
	// measure in tiles: the nav grid is 16 wide × 12 tall, so a constant px
	// step would cover more ground vertically — tile space keeps the speed
	// isotropic and preserves the direction exactly.
	const lengthInTiles = Math.hypot(dx / SEARCHMAP_TILE_WIDTH, dy / SEARCHMAP_TILE_HEIGHT);
	const q = STEP_RADIUS / SEARCHMAP_TILE_WIDTH / lengthInTiles;
	const scale = Math.min(q * factor, 1.0); // never overshoot the aimed node
	return [dx * scale, dy * scale];
}

/**
 * PathFinder::NormalizeDeltas (PathFinder.cpp:633): scale, then snap each
 * component outwards to ±1 px (the P regulator's quantization).
 */
export function normalizeDeltas(dx, dy, factor) {
	const [sx, sy] = scaleDeltas(dx, dy, factor);
	const snap = (v) => (v === 0 ? 0 : Math.sign(v) * Math.ceil(Math.abs(v)));
	return [snap(sx), snap(sy)];
}

const NEIGHBORS = [
	{ dx: 1, dy: 0, cost: SEARCHMAP_TILE_WIDTH },
	{ dx: -1, dy: 0, cost: SEARCHMAP_TILE_WIDTH },
	{ dx: 0, dy: 1, cost: SEARCHMAP_TILE_HEIGHT },
	{ dx: 0, dy: -1, cost: SEARCHMAP_TILE_HEIGHT },
	{ dx: 1, dy: 1, cost: SEARCHMAP_DIAGONAL },
	{ dx: 1, dy: -1, cost: SEARCHMAP_DIAGONAL },
	{ dx: -1, dy: 1, cost: SEARCHMAP_DIAGONAL },
	{ dx: -1, dy: -1, cost: SEARCHMAP_DIAGONAL },
];

/**
 * Octile heuristic in the same cost units (16/12/20 per straight/diag step).
 * @param {number} cx
 * @param {number} cy
 * @param {number} tx
 * @param {number} ty
 */
function heuristic(cx, cy, tx, ty) {
	const ax = Math.abs(cx - tx);
	const ay = Math.abs(cy - ty);
	const diag = Math.min(ax, ay);
	const straight = ax + ay - 2 * diag;
	return (
		diag * SEARCHMAP_DIAGONAL +
		(ax > ay ? straight * SEARCHMAP_TILE_WIDTH : straight * SEARCHMAP_TILE_HEIGHT)
	);
}

/**
 * GetBlockedInRadiusTile + the PASSABLE-clearing fixups (PathFinder.cpp:746-753):
 * a circle containing a closed door / actor / sidewall cannot be entered —
 * unless the caller is approaching, in which case ACTOR bits don't block.
 */
function cellBlocked(searchmap, cx, cy, circleSize, allowActors) {
	const offsets = circleOffsets(circleSize);
	let combined = 0;
	let sawInBounds = false;
	for (const { dx, dy } of offsets) {
		const tx = cx + dx;
		const ty = cy + dy;
		if (!searchmap.inBounds(tx, ty)) continue; // GetBlockedTile is 0 (IMPASSABLE) out of bounds
		sawInBounds = true;
		combined |= searchmap.cellFlags(tx, ty);
	}
	if (!sawInBounds) return true;
	if (combined & (DOOR_IMPASSABLE | PC | NPC | SIDEWALL)) combined &= ~PASSABLE; // PathFinder.cpp:749
	if (allowActors && combined & (PC | NPC)) combined |= PASSABLE; // NOTACTOR-style approach gate
	return !(combined & PASSABLE);
}

/** 8-way compass in searchmap space (y down): 0=E 1=SE 2=S 3=SW 4=W 5=NW 6=N 7=NE. */
const DIR8 = Object.freeze([
	{ dx: 1, dy: 0 },
	{ dx: 1, dy: 1 },
	{ dx: 0, dy: 1 },
	{ dx: -1, dy: 1 },
	{ dx: -1, dy: 0 },
	{ dx: -1, dy: -1 },
	{ dx: 0, dy: -1 },
	{ dx: 1, dy: -1 },
]);

/** Coarse the 16 GemRB orient_t values onto 8 for the cone search. */
function orient8(dx, dy) {
	if (dx === 0 && dy === 0) return 4; // degenerate: look "back" along -x
	const deg = Math.atan2(dy, dx) * (180 / Math.PI); // y-down screen space
	return Math.round((((deg % 360) + 360) % 360) / 45) % 8;
}

/**
 * PathFinder::AdjustPositionDirected (PathFinder.cpp:938): the destination
 * circle doesn't fit — look for the best cell in a sparse cone pointing
 * from the goal toward the source (direction, then ±2 and ±1 orientation
 * steps, radii startingRadius-1 … 2·startingRadius-1) and take the one
 * closest to the goal. "Walk to the blocked point" ⇒ walk as close as
 * possible on the side we came from (movement spec §4, GetTargetInPath).
 */
function adjustGoalDirected(searchmap, tx, ty, sx, sy, circleSize, allowActors) {
	const dir = orient8(sx - tx, sy - ty);
	const fits = (x, y) =>
		searchmap.inBounds(x, y) && !cellBlocked(searchmap, x, y, circleSize, allowActors);
	let best = null;
	let bestD2 = Infinity;
	const startR = Math.max(0, circleSize - 1);
	const endR = 2 * Math.max(1, circleSize);
	for (let r = startR; r < endR; r++) {
		for (const bend of [0, 2, -2, 1, -1]) {
			if (r === 0 && bend !== 0) continue;
			const { dx, dy } = DIR8[(dir + bend + 16) % 8];
			const x = tx + dx * r;
			const y = ty + dy * r;
			if (!fits(x, y)) continue;
			const d2 = (dx * r) ** 2 + (dy * r) ** 2;
			if (d2 < bestD2) {
				bestD2 = d2;
				best = [x, y];
			}
		}
	}
	return best;
}

/**
 * GemRB GetNearestMatchingCell (start) / AdjustPosition fallback (goal,
 * PathFinder.cpp:994): spiral outward from an unwalkable anchor to the
 * first cell that fits.
 */
function nearestPassable(searchmap, cx, cy, circleSize, { allowActors = false, limit = 64 } = {}) {
	const fits = (x, y) =>
		searchmap.inBounds(x, y) && !cellBlocked(searchmap, x, y, circleSize, allowActors);
	if (fits(cx, cy)) return [cx, cy];
	for (let r = 1; r <= limit; r++) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
				if (fits(cx + dx, cy + dy)) return [cx + dx, cy + dy];
			}
		}
	}
	return null;
}

/**
 * Synchronous A* on searchmap cells (engine spec §4: sync-first, determinism
 * over GemRB's async Theta*).
 *
 * @param {import("./searchmap.js").Searchmap} searchmap
 * @param {{ x: number, y: number }} start world px
 * @param {{ x: number, y: number }} dest world px
 * @param {{ circleSize?: number, goalDistancePx?: number, allowActors?: boolean, maxExpansions?: number, pfSight?: boolean }} [opts]
 * @returns {Array<{x: number, y: number}> | null} pixel waypoints (GemRB Path-style), or null
 */
export function findPath(
	searchmap,
	start,
	dest,
	{
		circleSize = 1,
		goalDistancePx = 0,
		allowActors = false,
		maxExpansions = 50_000,
		pfSight = true,
	} = {},
) {
	const { cx: sx, cy: sy } = searchmap.cellFromPixels(start.x, start.y);
	const { cx: tx, cy: ty } = searchmap.cellFromPixels(dest.x, dest.y);
	const startCell = nearestPassable(searchmap, sx, sy, circleSize, { allowActors });
	// Goal side follows GemRB's AdjustPositionDirected cone (toward the
	// source), falling back to the regular ring search — never a blind
	// spiral that might hop to the far side of a wall (movement spec §4).
	// Only a goal whose circle footprint doesn't fit gets relocated
	// (PathFinder.cpp:311).
	let goalCell = null;
	if (cellBlocked(searchmap, tx, ty, circleSize, allowActors)) {
		goalCell = adjustGoalDirected(searchmap, tx, ty, sx, sy, circleSize, allowActors);
		if (!goalCell) goalCell = nearestPassable(searchmap, tx, ty, circleSize, { allowActors });
	} else {
		goalCell = [tx, ty];
	}
	if (!startCell || !goalCell) {
		dbg("PathFinder", "no {} cell for {}→{} ({} {})", startCell ? "goal" : "start", sx, sy, tx, ty);
		return null;
	}
	const [scx, scy] = startCell;
	const [gcx, gcy] = goalCell;
	// GemRB's goal test is in PIXELS (PathFinder.cpp:458–466): any popped cell
	// (other than the start) whose NAVMAP CENTER lies strictly within
	// minDistance² px of the destination point becomes the path's end —
	// `smptDest = smptCurrent`. The destination cell itself always ends the
	// search (PathFinder.cpp:453), so goalDistancePx = 0 means "enter the
	// dest cell". When the goal cell had to be relocated (blocked dest), the
	// reference point is that cell's center, mirroring upstream's adjusted
	// nmptDest (PathFinder.cpp:317).
	const goalPx = gcx === tx && gcy === ty ? dest : searchmap.cellCenter(gcx, gcy);
	const goalPx2 = goalDistancePx * goalDistancePx;
	// PathFinder.cpp:308: the PF_SIGHT ray's target is smptDest0 — the RAW
	// destination cell (SearchmapPoint's truncating-int-div ctor,
	// Region.h:96–100), never the adjusted one (upstream keeps the same
	// pre-adjustment variable even inside the goal test, FIXME at :461).
	const destCell0 = {
		x: Math.trunc(dest.x / SEARCHMAP_TILE_WIDTH),
		y: Math.trunc(dest.y / SEARCHMAP_TILE_HEIGHT),
	};

	const idx = (x, y) => y * searchmap.width + x;
	const startIdx = idx(scx, scy);
	const open = [[heuristic(scx, scy, gcx, gcy), startIdx, scx, scy]]; // [f, idx, x, y]
	const gScore = new Map([[startIdx, 0]]);
	const cameFrom = new Map();
	const closed = new Set();
	let expansions = 0;

	while (open.length) {
		// tiny grid: sort-scan is fine (JS has no heap in core); a real heap
		// lands with the perf pass.
		let best = 0;
		for (let i = 1; i < open.length; i++) if (open[i][0] < open[best][0]) best = i;
		const [, ci, cx, cy] = open.splice(best, 1)[0];
		if (closed.has(ci)) continue;
		if (++expansions > maxExpansions) {
			dbg(
				"PathFinder",
				"expansion budget {} exhausted at ({},{}) → ({},{})",
				maxExpansions,
				scx,
				scy,
				gcx,
				gcy,
			);
			return null;
		}
		if (cx === gcx && cy === gcy) {
			return buildPath(searchmap, cameFrom, ci);
		}
		// PathFinder.cpp:458–466: pixel-unit goal acceptance — the start cell
		// (no parent, upstream's `parents[i] != i` guard) never ends the
		// search this way, so even a goal smaller than a cell forces movement.
		// The PF_SIGHT filter (:461) additionally rejects candidate cells that
		// cannot see the raw destination cell (smptDest0); PF_SIGHT is the
		// default (PathFinder.h:268) and Movable::WalkTo ORs it in
		// unconditionally (Movable.cpp:662), so pfSight defaults true here.
		if (goalPx2 > 0 && cameFrom.has(ci)) {
			const c = searchmap.cellCenter(cx, cy);
			const ddx = c.x - goalPx.x;
			const ddy = c.y - goalPx.y;
			if (
				ddx * ddx + ddy * ddy < goalPx2 &&
				(!pfSight || isVisibleLOSFromCells(searchmap, { x: cx, y: cy }, destCell0))
			) {
				return buildPath(searchmap, cameFrom, ci);
			}
		}
		closed.add(ci);
		for (const { dx, dy, cost } of NEIGHBORS) {
			const nx = cx + dx;
			const ny = cy + dy;
			const ni = idx(nx, ny);
			if (closed.has(ni)) continue;
			// GemRB terrain gate: the *circle footprint* must be passable,
			// not just the target cell (PathFinder.cpp:149).
			if (cellBlocked(searchmap, nx, ny, circleSize, allowActors)) continue;
			const g = gScore.get(ci) + cost;
			if (g < (gScore.get(ni) ?? Infinity)) {
				gScore.set(ni, g);
				cameFrom.set(ni, ci);
				open.push([g + heuristic(nx, ny, gcx, gcy), ni, nx, ny]);
			}
		}
	}
	dbg("PathFinder", "unreachable: ({},{}) → ({},{})", scx, scy, gcx, gcy);
	return null;
}

function buildPath(searchmap, cameFrom, endIdx) {
	const cells = [];
	let cur = endIdx;
	while (cur !== undefined) {
		cells.push(cur);
		cur = cameFrom.get(cur);
	}
	cells.reverse();
	// GemRB Path starts at the actor's next step, not its current cell.
	if (cells.length > 1) cells.shift();
	return cells.map((i) =>
		searchmap.cellCenter(i % searchmap.width, Math.floor(i / searchmap.width)),
	);
}

const { TRAVEL, DOOR_OPAQUE, ACTOR } = PATH_MAP_FLAGS;

/**
 * SearchMapFixupTable (PathFinder.h:162–176): the fixup GetBlockedTile runs
 * on every raw searchmap byte — TRAVEL implies PASSABLE, DOOR_IMPASSABLE or
 * an ACTOR stamp (our PC|NPC bits) clear it, and DOOR_OPAQUE collapses the
 * cell to pure SIDEWALL. That last rule is what makes opaque doors block
 * line of sight (the raycast only tests SIDEWALL, Map.cpp:2313), while
 * IMPASSABLE terrain and actors do not. Built once at load ≡ constexpr.
 */
const SEARCH_MAP_FIXUP = (() => {
	const table = new Uint8Array(256);
	for (let i = 0; i < 256; i++) {
		let f = i;
		if (f & TRAVEL) f |= PASSABLE;
		if (f & (DOOR_IMPASSABLE | ACTOR)) f &= ~PASSABLE;
		if (f & DOOR_OPAQUE) f = SIDEWALL;
		table[i] = f;
	}
	return table;
})();

/**
 * PathFinder::GridRayCast (PathFinder.h:370–450) — branchless Amanatides &
 * Woo DDA over the nav grid. The constructor takes RAW coordinates in the
 * ray's own units (px in px mode; half-tiles — (2x+1, 2y+1), step 2 — in
 * SearchmapPoint mode, so a cell centre is an exact integer) and floors them
 * toward zero into cells, exactly like C++ int division.
 */
export class GridRayCast {
	/** px mode: GridRayCast(from, to) (PathFinder.h:372–374). */
	static fromPixels(from, to) {
		return new GridRayCast(from.x, from.y, to.x, to.y, SEARCHMAP_TILE_WIDTH, SEARCHMAP_TILE_HEIGHT);
	}

	/** SearchmapPoint mode: half-tiles, tile centres exact (PathFinder.h:377–379). */
	static fromCells(from, to) {
		return new GridRayCast(2 * from.x + 1, 2 * from.y + 1, 2 * to.x + 1, 2 * to.y + 1, 2, 2);
	}

	constructor(sx, sy, dx, dy, w, h) {
		this.current = { x: Math.trunc(sx / w), y: Math.trunc(sy / h) };
		this.target = { x: Math.trunc(dx / w), y: Math.trunc(dy / h) };
		this.stepX = dx >= sx ? 1 : -1;
		this.stepY = dy >= sy ? 1 : -1;
		const ax = Math.abs(dx - sx);
		const ay = Math.abs(dy - sy);
		// the paper's initial tMax as a distance: how far the start lies
		// from the first grid line it will cross on each axis
		const errX = this.stepX > 0 ? (this.current.x + 1) * w - sx : sx - this.current.x * w;
		const errY = this.stepY > 0 ? (this.current.y + 1) * h - sy : sy - this.current.y * h;
		this.err = errX * ay - errY * ax;
		this.errStepX = w * ay;
		this.errStepY = h * ax;
	}

	/**
	 * Step() (PathFinder.h:384–410): advance onto the next cell on the
	 * segment; false ONCE THE LAST ONE HAS BEEN HANDED OUT — i.e. the start
	 * cell is never yielded, but the target cell is: the final true lands
	 * `current` on the target, and the caller tests it before the next call
	 * sees current === target. A tie (err === 0) takes BOTH axes.
	 */
	step() {
		if (this.current.x === this.target.x && this.current.y === this.target.y) return false;
		const pendingX = this.current.x !== this.target.x ? 1 : 0;
		const pendingY = this.current.y !== this.target.y ? 1 : 0;
		const takeX = pendingX & ((1 - pendingY) | (this.err <= 0 ? 1 : 0));
		const takeY = pendingY & ((1 - pendingX) | (this.err >= 0 ? 1 : 0));
		this.current.x += this.stepX * takeX;
		this.current.y += this.stepY * takeY;
		// upstream folds the mask with `& -takeX`; JS bitwise ops are 32-bit
		// and the steps can exceed that, but for a 0/1 mask `x & -m === x * m`
		// exactly — same result, no truncation (documented deviation).
		this.err += this.errStepX * takeX - this.errStepY * takeY;
		return true;
	}
}

/**
 * IsNoOpaqueBlockerOnTheLine (PathFinder.cpp:816–824): the shared ray body
 * behind BOTH IsVisibleLOS overloads (PathFinder.cpp:826–837) — px mode
 * (actor Pos, via Map::IsVisibleLOS) and cell mode (SearchmapPoint, used by
 * the PF_SIGHT goal filter, PathFinder.cpp:461). SIDEWALL obstructs LOS while
 * IMPASSABLE does not — and via the fixup table, so does DOOR_OPAQUE, while
 * DOOR_IMPASSABLE and stamped actors do not. Cells outside the map are
 * unmarked ground (never SIDEWALL), matching TileProps' out-of-range answer.
 */
function noOpaqueBlocker(searchmap, ray) {
	while (ray.step()) {
		if (SEARCH_MAP_FIXUP[searchmap.cellFlags(ray.current.x, ray.current.y)] & SIDEWALL) {
			return false;
		}
	}
	return true;
}

/**
 * PathFinder::IsVisibleLOS (Point overload, PathFinder.cpp:826–830) behind
 * Map::IsVisibleLOS (Map.cpp:2314–2317): s, d are world px (the actor Pos the
 * engine passes).
 * @param {{ cellFlags(cx:number,cy:number): number }} searchmap
 * @param {{ x: number, y: number }} s source px
 * @param {{ x: number, y: number }} d destination px
 */
export function isVisibleLOS(searchmap, s, d) {
	return noOpaqueBlocker(searchmap, GridRayCast.fromPixels(s, d));
}

/**
 * PathFinder::IsVisibleLOS (SearchmapPoint overload, PathFinder.cpp:832–837):
 * the half-tile-ray mode the pathfinder's PF_SIGHT filter calls. s, d are
 * searchmap cells.
 * @param {{ cellFlags(cx:number,cy:number): number }} searchmap
 * @param {{ x: number, y: number }} s source cell
 * @param {{ x: number, y: number }} d destination cell
 */
export function isVisibleLOSFromCells(searchmap, s, d) {
	return noOpaqueBlocker(searchmap, GridRayCast.fromCells(s, d));
}
