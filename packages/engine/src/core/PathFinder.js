// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PathFinder.cpp core/PathFinder.h
// Purpose: PathFinder implementation for core engine behavior.
// Readiness: 99% (partial)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// PathFinder.h / PathFinder.cpp search-map queries, sight and position adjustment.

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { area2, squaredDistance } from "@gemrb-js/formats/core/Geometry.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log, logData } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	getOrient,
	nextOrientation,
	orientedOffset,
	prevOrientation,
	reflectOrientation,
} from "@gemrb-js/formats/core/Orientation.js";
import {
	Point,
	SEARCHMAP_TILE_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
	SearchmapPoint,
	Size,
} from "@gemrb-js/formats/core/Region.js";
import { RAND, RandomFlip } from "@gemrb-js/formats/core/RNG.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { BucketPriorityQueue } from "./BucketPriorityQueue.js";
import { distance, withinRange } from "./Core.js";
import { PATH_MAP_FLAGS } from "./Searchmap.js";
import { circleSpans, MAX_CIRCLESIZE } from "./TileProps.js";

/**
 * LogDebugPathfinder (PathFinder.h:33–40) — a DEBUG line gated on the PATHFINDER
 * debug bit, shared by the pathfinder and its scheduler so neither spams a plain
 * debug build with per-request output. `owner` names the caller ("Actor::NewPath",
 * "FindPath"), `message` is the format string, and the remaining arguments are the
 * values it interpolates (the port's `log` takes them variadic, as upstream's
 * template does).
 */
export function logDebugPathfinder(owner, message, ...args) {
	if (inDebugMode(DebugMode.PATHFINDER)) log(LogLevel.DEBUG, owner, message, ...args);
}

/** Interface.h:196 — `#define MAX_CIRCLE_SIZE 3` (ground-circle slots), NOT
 * TileProps.h's MAX_CIRCLESIZE (8, the searchmap paint radius cap). ClearSearchMapFor
 * measures its neighbour-restore radius in MAX_CIRCLE_SIZE feet (PathFinder.cpp:660, 686). */
const MAX_CIRCLE_SIZE = 3;

import {
	ACTOR_TOKEN,
	computeActorFootprint,
	EMPTY_ACTOR_TOKEN,
	SOLID_ACTOR_TOKEN,
} from "./TraversabilityCache.js";

export const PF = Object.freeze({ SIGHT: 1, BACKAWAY: 2, ACTORS_ARE_BLOCKING: 4 }); // PathFinder.h:150–154

/** LineActorBlockingData (PathFinder.cpp:274) — verified, unit-tested (batch74-line-queries.test.js). */
export class LineActorBlockingData {
	constructor(
		cache,
		footprint,
		threshold = EMPTY_ACTOR_TOKEN,
		selfToken = ACTOR_TOKEN,
		mapWidth = 0,
	) {
		this.cache = cache;
		this.footprint = footprint;
		this.threshold = threshold;
		this.selfToken = selfToken;
		this.mapWidth = mapWidth;
	}

	/** ActorSearchMapData::blocks (PathFinder.cpp:281–286) — the per-actor block test. */
	blocks(point) {
		const cell = this.cache[point.y * this.mapWidth + point.x];
		return (
			cell >= this.threshold &&
			(!this.footprint.covers(point) || cell - this.selfToken >= this.threshold)
		);
	}
}

const neighbors = [
	[1, 0],
	[0, 1],
	[-1, 0],
	[0, -1],
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1],
];
const COST_SCALE = 256; // PathFinder.cpp:42–50
const f = Math.fround;
// biome-ignore lint/suspicious/noApproximativeNumericConstant: GemRB stores the rounded component (PathFinder.cpp:53–54).
const DIAGONAL_COMPONENT = 0.707;
const randomX = [
	0,
	-0.383,
	-DIAGONAL_COMPONENT,
	-0.924,
	-1,
	-0.924,
	-DIAGONAL_COMPONENT,
	-0.383,
	0,
	0.383,
	DIAGONAL_COMPONENT,
	0.924,
	1,
	0.924,
	DIAGONAL_COMPONENT,
	0.383,
];
const randomY = [
	1,
	0.924,
	DIAGONAL_COMPONENT,
	0.383,
	0,
	-0.383,
	-DIAGONAL_COMPONENT,
	-0.924,
	-1,
	-0.924,
	-DIAGONAL_COMPONENT,
	-0.383,
	0,
	0.383,
	DIAGONAL_COMPONENT,
	0.924,
];
export const GL = Object.freeze({ NORMAL: 0, PASS: 1, REBOUND: 2 }); // Map.h:111–114

/** STEP_RADIUS (PathFinder.cpp:613) — navmap pixels along x, an eighth of a tile. */
const STEP_RADIUS = 2.0;

/**
 * ScaleDeltas (PathFinder.cpp:612–622) — verified, unit-tested (r1828-pathfinder-helpers.test.js).
 *
 * `Math.hypot` is deliberate and upstream's own: this function measures in tile space with
 * `std::hypotf` (:623–624) because the navmap is anisotropic (16 px wide, 12 tall). Do **not**
 * "unify" it with the `Math.sqrt` in `fixedDistance` above — upstream keeps `std::hypotf` out of
 * the cost path on purpose (the `getHeuristic` comment at :414–417 explains why) while using it
 * here. Two square roots, two laws.
 */
export function scaleDeltas(dx, dy, factor = 1) {
	if (!dx && !dy) return [dx, dy];
	const length = f(Math.hypot(f(dx / SEARCHMAP_TILE_WIDTH), f(dy / SEARCHMAP_TILE_HEIGHT)));
	const scale = Math.min(f(f(STEP_RADIUS / SEARCHMAP_TILE_WIDTH / length) * factor), 1);
	return [f(dx * scale), f(dy * scale)];
}

/** NormalizeDeltas (PathFinder.cpp:633–638) — verified, unit-tested (r1828-pathfinder-helpers.test.js). */
export function normalizeDeltas(dx, dy, factor = 1) {
	return scaleDeltas(dx, dy, factor).map((value) => Math.sign(value) * Math.ceil(Math.abs(value)));
}

const limitSquared = (length) => {
	const pixels = Math.imul(length, SEARCHMAP_TILE_DIAGONAL);
	return Math.imul(pixels, pixels) >>> 0;
};
const roundAway = (value) => Math.sign(value) * Math.round(Math.abs(value));
const pathNode = (point, orient) => ({ point, orient, waypoint: false });

/** CalculateRunAwayPoint (PathFinder.cpp:137–164). null is failure, including zero speed. */
export function calculateRunAwayPoint(
	tileProps,
	source,
	threat,
	length,
	speed,
	circleSize,
	stepTime,
	flip = RandomFlip,
) {
	if (!speed) return null;
	const [dx, dy] = normalizeDeltas(source.x - threat.x, source.y - threat.y, f(stepTime / speed));
	// PathFinder.cpp:145 — `if (std::abs(dx) <= 0.333 && std::abs(dy) <= 0.333) return false;`
	// This is the loop's termination argument, not just a zero-vector test: the only progress
	// the loop makes is the probe moving, and `3 * delta` px only rounds away from the current
	// point while a delta survives normalization. Keep upstream's own test verbatim.
	if (Math.abs(dx) <= 0.333 && Math.abs(dy) <= 0.333) return null;
	let point = new Point(source.x, source.y);
	let sx = 1;
	let sy = 1;
	let tries = 0;
	const limit = limitSquared(length);
	while (squaredDistance(point, source) < limit) {
		const probe = new Point(roundAway(point.x + 3 * sx * dx), roundAway(point.y + 3 * sy * dy));
		if (getBlockedInRadiusTile(tileProps, new SearchmapPoint(probe), circleSize) & PASSABLE)
			point = probe;
		else {
			if (++tries > 16) break;
			sx = flip() ? -1 : 1;
			sy = flip() ? -1 : 1;
		}
	}
	return point;
}

function clampLinePoint(tileProps, point) {
	const last = new SearchmapPoint(tileProps.size.w - 1, tileProps.size.h - 1).toNavmapOrigin();
	return new Point(Math.max(1, Math.min(point.x, last.x)), Math.max(1, Math.min(point.y, last.y)));
}

/** CalculateRandomWalkPoint (PathFinder.cpp:170–210). */
export function calculateRandomWalkPoint(
	tileProps,
	source,
	size,
	radius,
	speed,
	stepTime,
	rand = RAND,
) {
	if (!speed) return null;
	// TODO(unverified): zero stepTime returns null instead of upstream's unbounded zero-delta loop (PathFinder.cpp:170–210).
	if (!stepTime) {
		log(LogLevel.WARNING, "PathFinder", "Random walk rejected: zero stepTime would not advance");
		return null;
	}
	const factor = f(stepTime / speed);
	const choose = () => {
		const i = rand(0, 15);
		return normalizeDeltas(f(3 * f(randomX[i])), f(3 * f(randomY[i])), factor);
	};
	let [dx, dy] = choose();
	let point = new Point(source.x, source.y);
	let tries = 0;
	const limit = limitSquared(radius);
	const ahead = () =>
		getBlockedInRadiusTile(
			tileProps,
			new SearchmapPoint(new Point(point.x + dx, point.y + dy)),
			size,
		);
	while (squaredDistance(point, source) < limit) {
		if (ahead() & PASSABLE) {
			point.x += dx;
			point.y += dy;
		} else {
			if (++tries > 16) return null;
			[dx, dy] = choose();
			point = new Point(source.x, source.y);
		}
	}
	// TODO(unverified): the retreat safety cap prevents an unbounded loop when a wholly blocked ray leaves the map (PathFinder.cpp:170–210).
	const retreatLimit =
		tileProps.size.w * SEARCHMAP_TILE_WIDTH + tileProps.size.h * SEARCHMAP_TILE_HEIGHT + 2;
	let retreat = 0;
	while (!(ahead() & (PASSABLE | ACTOR))) {
		if (++retreat > retreatLimit) {
			log(LogLevel.WARNING, "PathFinder", "Random walk retreat failed to find passable space");
			return null;
		}
		point.x -= dx;
		point.y -= dy;
	}
	return pathNode(clampLinePoint(tileProps, point), getOrient(source, point));
}

/** CalculateLinePath (PathFinder.cpp:209–259). */
export function calculateLinePath(
	tileProps,
	source,
	destination,
	speed,
	orientation,
	flags = GL.NORMAL,
) {
	const path = [pathNode(new Point(source.x, source.y), orientation)];
	const max = distance(source, destination);
	const { w, h } = tileProps.size;
	const dx = destination.x - source.x;
	const dy = destination.y - source.y;
	let count = 0;
	let facing = orientation;
	for (let i = 0; i < max; i++) {
		const p = new Point(
			source.x + Math.trunc((dx * i) / max),
			source.y + Math.trunc((dy * i) / max),
		);
		if (p.x < 0 || p.y < 0 || p.x > w * SEARCHMAP_TILE_WIDTH || p.y > h * SEARCHMAP_TILE_HEIGHT)
			break;
		const next = pathNode(p, facing);
		if (!count) {
			path.push(next);
			count = speed;
		} else {
			count--;
			path[path.length - 1] = next;
		}
		if (getBlockedTile(tileProps, new SearchmapPoint(p)) & (DOOR_IMPASSABLE | SIDEWALL)) {
			if (flags === GL.REBOUND) facing = reflectOrientation(facing);
			else if (flags !== GL.PASS) break;
		}
	}
	return path;
}

/** CalculateLineEnd (PathFinder.cpp:262–272) — the far end of a straight run from
 * `source` along `orientation`, `steps` tiles out. */
export function calculateLineEnd(tileProps, source, steps, orientation) {
	const length = steps * SEARCHMAP_TILE_DIAGONAL;
	const point = clampLinePoint(
		tileProps,
		new Point(
			Math.trunc(f(source.x + f(length * f(randomX[orientation])))),
			Math.trunc(f(source.y + f(length * f(randomY[orientation])))),
		),
	);
	return pathNode(point, getOrient(source, point));
}

/** The A* heuristic weight (PathFinder.cpp:390 `constexpr float_t HEURISTIC_WEIGHT = 1.5`).
 * Named rather than inlined because it is the one number in the search that is a *choice*:
 * weight 1 makes A* optimal, 1.5 makes it cheaper and slightly suboptimal, which is what
 * upstream ships. */
const HEURISTIC_WEIGHT = 1.5;

function fixedDistance(a, b, weight = 1) {
	const dx = a.x - b.x;
	const dy = a.y - b.y;
	return Math.floor(f(f(f(weight * f(Math.sqrt(f(dx * dx + dy * dy)))) * COST_SCALE) + 0.5));
}

/** Parent-chain reconstruction and pixel-based straightening (PathFinder.cpp:550–603). */
function buildPath(parents, width, start, source, end, walkableFromPixel, flags) {
	const waypoints = [];
	for (let index = end; index !== start; index = parents[index])
		waypoints.push(new SearchmapPoint(index % width, Math.trunc(index / width)));
	waypoints.reverse();
	const sourceCenter = new SearchmapPoint(source).toNavmapCenter();
	if (!sourceCenter.equals(source)) waypoints.unshift(new SearchmapPoint(source));
	let anchor = source;
	const points = [];
	for (let i = 0; i + 1 < waypoints.length; i++) {
		if (!walkableFromPixel(anchor, waypoints[i + 1])) {
			anchor = waypoints[i].toNavmapCenter();
			points.push(anchor);
		}
	}
	points.push(waypoints.at(-1).toNavmapCenter());
	return points.map((point, i) => {
		const previous = points[i - 1] ?? source;
		const next = points[i + 1];
		const backwards = flags & PF.BACKAWAY && next && Math.abs(area2(point, next, previous)) < 300;
		return {
			point,
			orient: backwards ? getOrient(point, previous) : getOrient(previous, point),
			waypoint: false,
		};
	});
}

/**
 * FindPath's scratch storage (PathFinder.cpp:101–131). Upstream keeps it in a per-thread
 * `SearchState` "so a search allocates nothing": the open set, the three per-cell arrays and a
 * generation stamp per cell, kept across calls and only resized when the map changes. Each call
 * bumps `searchGen`, and a cell whose stamp is stale reads as its default (unvisited, infinite
 * distance, no parent) — that is what replaced the three memsets a search used to do. JS has no
 * engine threads to keep apart, so one module-scope object is the faithful shape; the law that
 * matters is "no allocation and no clear on the hot path".
 */
const searchState = {
	open: null, // BucketPriorityQueue (has its own generation-stamped Clear, :151–161)
	isClosed: null, // Uint8Array — 1 = closed
	parents: null, // Int32Array — cell index of the parent (the port stores indices, not points)
	distFromStart: null, // Uint32Array — COST_SCALE-ths, see fixedDistance()
	genOf: null, // Uint32Array — per-cell generation stamp
	searchGen: 0, // bumped per call; 0 is never live (the bump can wrap)
};

/**
 * `GetSearchState()` (PathFinder.cpp:128–132) — the scratch storage, reached through an
 * accessor rather than referenced directly. Upstream needs the function so the optimiser
 * resolves the thread-local address once per search instead of at every use site; the port
 * keeps it because it is the seam that lets a test observe that a search reused the storage.
 */
export function getSearchState() {
	return searchState;
}

/** FindPath (PathFinder.cpp:293–610) over the reusable generation-stamped `searchState`
 * (PathFinder.cpp:100–131) — no per-call allocation and no array clearing. */
export function findPath(
	traversability,
	tileProps,
	source,
	destination,
	actorContext,
	minDistance = 0,
	flags = PF.SIGHT,
	{ randomFlip, getMilliseconds } = {},
) {
	const { circleSize: bodySize, selfBumpable = true } = actorContext;
	const src = new Point(source.x, source.y);
	const start = new SearchmapPoint(src);
	// Port deviation (rule 25; NARROW-1): the designers stood some large creatures where they do not fit, as a harpy among
	// the rocks of AR2100. Upstream finds no way out for them, ever. In the original engine a creature of size three needs
	// only its own tile, so who stands too narrow is led as a small one.
	const ground = bodySize > 2 ? getBlockedInRadiusTile(tileProps, start, bodySize) : PASSABLE;
	const pinned = ground === IMPASSABLE || Boolean(ground & (SIDEWALL | DOOR_IMPASSABLE));
	const circleSize = pinned ? 2 : bodySize;
	logDebugPathfinder(
		"FindPath",
		"caller = {}, source = {}, destination = {}, dist = {}, actorCircleSize = {}",
		actorContext.scriptName,
		source,
		destination,
		minDistance,
		circleSize,
	);
	const actorsBlock = Boolean(flags & PF.ACTORS_ARE_BLOCKING);
	const threshold = actorsBlock ? ACTOR_TOKEN : SOLID_ACTOR_TOKEN;
	const selfToken = selfBumpable ? ACTOR_TOKEN : SOLID_ACTOR_TOKEN;
	const dst = new Point(destination.x, destination.y);
	const originalGoal = new SearchmapPoint(dst);
	if (!(getBlockedInRadiusTile(tileProps, originalGoal, circleSize) & PASSABLE))
		adjustPositionDirected(
			tileProps,
			dst,
			getOrient(dst, src),
			circleSize,
			minDistance,
			randomFlip,
		);

	const goal = new SearchmapPoint(dst);
	if (start.equals(goal)) return [];
	// PathFinder.cpp:326–335 — the "can't fit in destination" log comes **before** the off-map
	// source return; the port had them in the other order (and merged with the start==goal
	// test), so an off-map source skipped the DEBUG line (LANEB-F2, r2110).
	if (
		minDistance < circleSize &&
		!(getBlockedInRadiusTile(tileProps, goal, circleSize) & (PASSABLE | ACTOR))
	) {
		logDebugPathfinder("FindPath", "{} can't fit in destination", actorContext.scriptName);
		return [];
	}
	if (!tileProps.size.pointInside(start)) return [];

	const { w, h } = tileProps.size;
	const footprint = computeActorFootprint(src, bodySize, w, h);
	const indexOf = (tile) => tile.y * w + tile.x;
	const actorBlockingData = new LineActorBlockingData(
		traversability,
		footprint,
		threshold,
		selfToken,
		w,
	);
	const actorView = actorsBlock ? null : actorBlockingData;
	const walkableLine = (walk) =>
		isLineWalkable(
			accumulateAlongTheLine(tileProps, walk, true, circleSize, actorView),
			actorsBlock,
		);
	// One scratch point for every walk in this expansion (w10 WORLD-16): the walks never
	// nest, and each consumer reads the tile before the next yield overwrites it.
	const walkScratch = new SearchmapPoint(0, 0);
	const walkableTo = (from, to) => walkableLine(gridRayCast(from, to, walkScratch));
	const walkableFromPixel = (from, to) =>
		walkableLine(gridRayCast(from, to.toNavmapCenter(), walkScratch));

	// PathFinder.cpp:347–366 — reuse the scratch storage. resize is a no-op when the size
	// already matches, so this only costs anything on a map change; the generation bump below
	// is what makes every cell read as fresh, replacing the old per-call fill.
	const cells = w * h;
	if (!searchState.genOf || searchState.genOf.length !== cells) {
		searchState.isClosed = new Uint8Array(cells);
		searchState.parents = new Int32Array(cells);
		searchState.distFromStart = new Uint32Array(cells);
		searchState.genOf = new Uint32Array(cells);
	}
	const state = getSearchState();
	if (!state.open) state.open = new BucketPriorityQueue();
	const open = state.open;
	open.clear(); // PathFinder.cpp:370–376
	open.reserve(cells); // BucketPriorityQueue.h:48–79 — no-op when unchanged
	let searchGen = (state.searchGen + 1) >>> 0;
	if (searchGen === 0) {
		// The wrap: stale stamps could otherwise masquerade as current (:370–376).
		state.genOf.fill(0);
		searchGen = 1;
	}
	state.searchGen = searchGen;
	const closed = state.isClosed;
	const parents = state.parents;
	const distances = state.distFromStart;
	const genOf = state.genOf;
	const startIndex = indexOf(start);
	genOf[startIndex] = searchGen;
	closed[startIndex] = 0;
	distances[startIndex] = 0;
	parents[startIndex] = startIndex;
	open.push(start, startIndex, 0);
	const minDistanceSquared = Math.imul(minDistance, minDistance) >>> 0;
	const startTime = getMilliseconds?.();
	if (startTime === undefined) {
		// Port addition (rule 12): upstream's `GetMilliseconds()` is unconditional, so the
		// 15 s guard cannot vanish. The counter below still advances (LANEB-F1), and the loop
		// stays finite because every popped cell is marked closed.
		log(LogLevel.WARNING, "PathFinder", "FindPath: no clock seam; the 15s path guard is inert");
	}
	let iterations = 0;

	while (!open.isEmpty()) {
		// PathFinder.cpp:432–442 — every 25 iterations, abandon past the 15s threshold. The
		// counter advances unconditionally: gating it on the clock made the bound inert on a
		// host without one, where the port then explored the queue with no abort at all
		// (LANEB-F1, r2110).
		iterations++;
		let elapsed = -1;
		if (iterations >= 25) {
			iterations = 0;
			if (startTime !== undefined) elapsed = getMilliseconds() - startTime;
		}
		if (elapsed > 15000) {
			// verbatim message/level/owner; scriptName + elapsed ms
			logData(
				LogLevel.DEBUG,
				"FindPath",
				{
					source: { x: source.x, y: source.y },
					destination: { x: destination.x, y: destination.y },
				},
				"Abandoning path of {}, it was executing for {}ms which exceeds the threshold.",
				actorContext.scriptName,
				elapsed,
			);
			return [];
		}
		const current = open.pop(); // Pop returns the SearchmapPoint (:110–139)
		if (!current) break;
		const index = indexOf(current);
		// A stale-stamped cell reads as unvisited (:437–439).
		if (genOf[index] !== searchGen) continue;
		if (
			current.equals(goal) ||
			(minDistance &&
				index !== startIndex &&
				squaredDistance(current.toNavmapCenter(), dst) < minDistanceSquared &&
				(!(flags & PF.SIGHT) || isVisibleLOS(tileProps, current, originalGoal)))
		)
			return buildPath(parents, w, startIndex, src, index, walkableFromPixel, flags);

		closed[index] = 1;
		const parentIndex = parents[index];
		const parent = new SearchmapPoint(parentIndex % w, Math.trunc(parentIndex / w));
		for (const [dx, dy] of neighbors) {
			const child = new SearchmapPoint(current.x + dx, current.y + dy);
			if (!tileProps.size.pointInside(child)) continue;
			const childIndex = indexOf(child);
			// Fresh cells read as open; a stamped cell reads its real flag (:488–489).
			if (genOf[childIndex] === searchGen && closed[childIndex]) continue;
			const block = getBlockedTile(tileProps, child, circleSize > 2 ? circleSize : -1);
			if (!(block & (PASSABLE | ACTOR)) || actorBlockingData.blocks(child)) continue;
			// A fresh cell reads as infinitely far (:500).
			const oldDistance = genOf[childIndex] === searchGen ? distances[childIndex] : 0xffffffff;
			let bestDistance = (distances[parentIndex] + fixedDistance(parent, child)) >>> 0;
			if (bestDistance >= oldDistance) continue;
			let bestParent = parentIndex;
			if (!walkableTo(parent, child)) {
				bestDistance = 0xffffffff;
				for (const [vx, vy] of neighbors) {
					const visited = new SearchmapPoint(child.x + vx, child.y + vy);
					if (!tileProps.size.pointInside(visited)) continue;
					const visitedIndex = indexOf(visited);
					if (
						genOf[visitedIndex] !== searchGen ||
						!closed[visitedIndex] ||
						(vx && vy && !walkableTo(visited, child))
					)
						continue;
					const distance = (distances[visitedIndex] + fixedDistance(visited, child)) >>> 0;
					if (distance < bestDistance) {
						bestDistance = distance;
						bestParent = visitedIndex;
					}
				}
				if (bestDistance >= oldDistance) continue;
			}
			// Commit: stamp the cell before writing any field (:544–548).
			genOf[childIndex] = searchGen;
			closed[childIndex] = 0;
			parents[childIndex] = bestParent;
			distances[childIndex] = bestDistance;
			open.push(
				child,
				childIndex,
				(bestDistance + fixedDistance(child, goal, HEURISTIC_WEIGHT)) >>> 0,
			);
		}
	}
	logDebugPathfinder("FindPath", "Pathing failed for {}", actorContext.scriptName);
	return [];
}

const {
	ACTOR,
	DOOR_IMPASSABLE,
	DOOR_OPAQUE,
	IMPASSABLE,
	NPC,
	PASSABLE,
	PC,
	SIDEWALL,
	TRAVEL,
	UNMARKED,
} = PATH_MAP_FLAGS;

/** SearchMapFixupEntry (PathFinder.h:164–177). */
const fixup = Uint8Array.from({ length: 256 }, (_, raw) => {
	let flags = raw;
	if (flags & TRAVEL) flags |= PASSABLE;
	if (flags & (DOOR_IMPASSABLE | ACTOR)) flags &= ~PASSABLE;
	return flags & DOOR_OPAQUE ? SIDEWALL : flags;
});

/** RadiusFixupEntry (PathFinder.h:200–224) — composed onto SearchMapFixupEntry. */
const radiusFixup = Uint8Array.from({ length: 256 }, (_, raw) => {
	let flags = fixup[raw];
	if (flags & (DOOR_IMPASSABLE | ACTOR | SIDEWALL)) flags &= ~PASSABLE;
	if (flags & DOOR_OPAQUE) flags = SIDEWALL;
	return flags;
});

/** GetChildBlockedStatusForBigSize (PathFinder.h:245–251) — verified, unit-tested (r1828-pathfinder-helpers.test.js). */
export function getChildBlockedStatusForBigSize(tileProps, smptChild, size) {
	if (size <= 2) return radiusFixup[tileProps.querySearchMap(smptChild)];
	return getBlockedInRadiusTile(tileProps, smptChild, size);
}

/** GetChildBlockedStatusForSmallSize (PathFinder.h:253–256) — verified, unit-tested (r1828-pathfinder-helpers.test.js). */
export function getChildBlockedStatusForSmallSize(tileProps, smptChild, _size) {
	return getBlockedTile(tileProps, smptChild);
}

/** GetBlockedTile / GetBlockedInRadiusTile (PathFinder.h:296–303, PathFinder.cpp:703–762). */
export function getBlockedTile(tileProps, point, size = -1) {
	if (size === -1) return fixup[tileProps.querySearchMap(point)];
	return getBlockedInRadiusTile(tileProps, point, size);
}

export function getBlockedInRadiusTile(tileProps, point, size, stopOnImpassable = true) {
	const radius = Math.min(MAX_CIRCLESIZE, Math.max(2, size & 0xffff)) - 2;
	let result = IMPASSABLE;
	// A radius-0 circle is the tile itself (PathFinder.cpp:721–728). Mirrored as its
	// own branch, not left to `circleSpans(…, 0)` — PlotCircle at r=0 emits the same
	// point in all eight octants, so the generic path would read the one tile four
	// times on the pathfinder's hottest query.
	if (radius === 0) {
		const flags = getBlockedTile(tileProps, point);
		if (stopOnImpassable && flags === IMPASSABLE) return IMPASSABLE;
		result |= flags;
		return postProcessRadiusFlags(result);
	}
	const sample = new SearchmapPoint();
	for (const { y, start, end } of circleSpans(point, radius)) {
		sample.y = y;
		for (let x = start; x <= end; x++) {
			sample.x = x;
			const flags = getBlockedTile(tileProps, sample);
			if (stopOnImpassable && flags === IMPASSABLE) return IMPASSABLE;
			result |= flags;
		}
	}
	return postProcessRadiusFlags(result);
}

/** The radius scan's tail (PathFinder.cpp:753–759) — shared by the r=0 short path. */
function postProcessRadiusFlags(result) {
	let ret = result;
	if (ret & (DOOR_IMPASSABLE | ACTOR | SIDEWALL)) ret &= ~PASSABLE;
	if (ret & DOOR_OPAQUE) ret = SIDEWALL;
	return ret;
}

/**
 * GridRayCast (PathFinder.h:370–434, PathFinder.cpp:766–794): skip the source tile and take
 * both axes at exact corners. — the tile sequence from `from` to `to`.
 *
 * Upstream's `GridRayCast::Current()` hands out `const SearchmapPoint&` to ONE `current`
 * member (PathFinder.h:406), so a walk allocates nothing per tile. The generator keeps
 * distinct points by default (callers may collect them), while the hot internal paths pass
 * `out` and receive that one reused point — one allocation per walk instead of per tile,
 * which matters because every line-of-sight/walkability query walks this (w10 WORLD-16,
 * rule 21).
 */
export function* gridRayCast(from, to, out = null) {
	const tiles = from instanceof SearchmapPoint && to instanceof SearchmapPoint;
	const w = tiles ? 2 : SEARCHMAP_TILE_WIDTH;
	const h = tiles ? 2 : SEARCHMAP_TILE_HEIGHT;
	const sx = tiles ? 2 * from.x + 1 : from.x;
	const sy = tiles ? 2 * from.y + 1 : from.y;
	const dx = tiles ? 2 * to.x + 1 : to.x;
	const dy = tiles ? 2 * to.y + 1 : to.y;
	// TODO(unverified): non-finite coordinates yield nothing; the C++ walk on garbage coordinates is undefined (PathFinder.cpp:774–795).
	if (
		!Number.isFinite(sx) ||
		!Number.isFinite(sy) ||
		!Number.isFinite(dx) ||
		!Number.isFinite(dy)
	) {
		log(LogLevel.WARNING, "PathFinder", "Grid ray cast rejected non-finite coordinates");
		return;
	}
	let x = Math.trunc(sx / w);
	let y = Math.trunc(sy / h);
	const targetX = Math.trunc(dx / w);
	const targetY = Math.trunc(dy / h);
	const stepX = dx >= sx ? 1 : -1;
	const stepY = dy >= sy ? 1 : -1;
	const ax = Math.abs(dx - sx);
	const ay = Math.abs(dy - sy);
	const errX = stepX > 0 ? (x + 1) * w - sx : sx - x * w;
	const errY = stepY > 0 ? (y + 1) * h - sy : sy - y * h;
	let err = errX * ay - errY * ax;
	while (x !== targetX || y !== targetY) {
		const takeX = x !== targetX && (y === targetY || err <= 0);
		const takeY = y !== targetY && (x === targetX || err >= 0);
		if (takeX) {
			x += stepX;
			err += w * ay;
		}
		if (takeY) {
			y += stepY;
			err -= h * ax;
		}
		if (out) {
			out.x = x;
			out.y = y;
			yield out;
		} else {
			yield new SearchmapPoint(x, y);
		}
	}
}

/** IsVisibleLOS — the pixel overload (PathFinder.cpp:826–829) and the search-map
 * overload (PathFinder.cpp:831–834): a SIDEWALL anywhere on the ray blocks sight. */
export function isVisibleLOS(tileProps, from, to) {
	// one reused point per walk, like GridRayCast::Current() (w10 WORLD-16)
	const scratch = new SearchmapPoint(0, 0);
	for (const tile of gridRayCast(from, to, scratch)) {
		if (getBlockedTile(tileProps, tile) & SIDEWALL) return false;
	}
	return true;
}

/** AccumulateAlongTheLine (PathFinder.cpp:766–795). */
function accumulateAlongTheLine(
	tileProps,
	walk,
	stopOnImpassable,
	actorCircleSize,
	actorBlockingData = null,
) {
	let ret = IMPASSABLE;
	const useBigSize = stopOnImpassable && actorCircleSize;
	for (const tile of walk) {
		const flags =
			stopOnImpassable && actorBlockingData?.blocks(tile)
				? IMPASSABLE
				: useBigSize
					? getChildBlockedStatusForBigSize(tileProps, tile, actorCircleSize)
					: getChildBlockedStatusForSmallSize(tileProps, tile, actorCircleSize);
		if (stopOnImpassable && flags === IMPASSABLE) return IMPASSABLE;
		ret |= flags;
	}
	if (ret & (DOOR_IMPASSABLE | ACTOR | SIDEWALL)) ret &= ~PASSABLE;
	if (ret & DOOR_OPAQUE) ret = SIDEWALL;
	return ret;
}

/** GetBlockedInLine — the caller overload (PathFinder.cpp:796–799) and the explicit
 * circle-size overload (PathFinder.cpp:801–804) share this body; pixel or
 * search-map endpoints are told apart by the point type. */
export function getBlockedInLine(tileProps, s, d, stopOnImpassable, callerOrSize = 0) {
	const circleSize =
		typeof callerOrSize === "object" && callerOrSize !== null
			? callerOrSize.circleSize
			: callerOrSize;
	const scratch = new SearchmapPoint(0, 0);
	return accumulateAlongTheLine(
		tileProps,
		gridRayCast(s, d, scratch),
		stopOnImpassable,
		circleSize,
	);
}

/** GetBlockedInLineTile — the caller overload (PathFinder.cpp:806–809) and the
 * circle-size overload (PathFinder.cpp:811–814); searchmap-point endpoints. */
export function getBlockedInLineTile(tileProps, s, d, stopOnImpassable, circleSize = 0) {
	return getBlockedInLine(tileProps, s, d, stopOnImpassable, circleSize);
}

/**
 * IsLineWalkable (PathFinder.cpp:837–849) — geometry first: SIDEWALL or
 * DOOR_IMPASSABLE anywhere on the line kills it (ignoring actors must not
 * ignore walls). Then PASSABLE must survive, with ACTOR tolerated only when
 * actors are not blocking.
 */
export function isLineWalkable(accumulatedFlags, areActorsBlocking) {
	if (accumulatedFlags & (SIDEWALL | DOOR_IMPASSABLE)) return false;
	const mask = PASSABLE | (areActorsBlocking ? UNMARKED : ACTOR);
	return Boolean(accumulatedFlags & mask);
}

/** IsWalkableTo — the three overloads (PathFinder.cpp:851–855, PathFinder.cpp:857–861,
 * PathFinder.cpp:863–867): accumulate the line, then judge it. */
export function isWalkableTo(tileProps, from, to, actorsAreBlocking, circleSize = 0) {
	const flags = getBlockedInLine(tileProps, from, to, true, circleSize);
	return isLineWalkable(flags, actorsAreBlocking);
}

/** ActorSearchMapData (PathFinder.h:44–51) — verified, unit-tested (search-map-runtime.test.js). */
export class ActorSearchMapData {
	constructor() {
		this.identity = null;
		this.pos = new Point();
		this.smPos = new SearchmapPoint();
		this.circleSize = 0;
		this.isPC = false;
		this.blocksSearchMap = false;
	}
}

/** BlockSearchMapFor (PathFinder.cpp:640–644) — verified, unit-tested (search-map-runtime.test.js). */
export function blockSearchMapFor(tileProps, actor) {
	tileProps.paintSearchMap(actor.SMPos, actor.circleSize, actor.isPC() ? PC : NPC);
}

/** ClearSearchMapFor overloads (PathFinder.cpp:647–700) — verified, unit-tested (search-map-runtime.test.js, upstream-pathfinder-pins.test.js). */
export function clearSearchMapFor(
	tileProps,
	actors,
	actorOrIdentity,
	gameOrActorPos,
	actorSMPos,
	actorCircleSize,
) {
	if (actorSMPos === undefined) {
		const actor = actorOrIdentity;
		const game = gameOrActorPos;
		const flags = GA.NO_DEAD | GA.NO_LOS | GA.NO_UNSCHEDULED;
		const radiusFeet = MAX_CIRCLE_SIZE * 3; // PathFinder.cpp:660 — MAX_CIRCLE_SIZE (3) × 3 feet
		const nearby = actors.filter(
			(other) => withinRange(other, actor.Pos, radiusFeet) && other.validTarget(flags, null, game),
		);
		tileProps.paintSearchMap(actor.SMPos, actor.circleSize, UNMARKED);
		for (const other of nearby) {
			if (other !== actor && other.blocksSearchMap()) blockSearchMapFor(tileProps, other);
		}
		return;
	}

	const actorPos = gameOrActorPos;
	const radius = MAX_CIRCLE_SIZE * 3 * SEARCHMAP_TILE_WIDTH; // PathFinder.cpp:686
	const radiusSquared = radius * radius;
	tileProps.paintSearchMap(actorSMPos, actorCircleSize, UNMARKED);
	for (const other of actors) {
		if (
			!other.blocksSearchMap ||
			other.identity === actorOrIdentity ||
			squaredDistance(other.pos, actorPos) > radiusSquared
		) {
			continue;
		}
		tileProps.paintSearchMap(other.smPos, other.circleSize, other.isPC ? PC : NPC);
	}
}

/** AdjustPositionX (PathFinder.cpp:869–905) — verified, unit-tested (r1828-pathfinder-helpers.test.js). */
export function adjustPositionX(tileProps, goal, radius, size = -1) {
	const { w, h } = tileProps.size;
	const minx = goal.x > radius.w ? goal.x - radius.w : 0;
	const maxx = Math.min(goal.x + radius.w + 1, w);
	const point = new SearchmapPoint();
	for (let scanx = minx; scanx < maxx; scanx++) {
		point.x = scanx;
		point.y = goal.y - radius.h;
		if (point.y >= 0 && point.y < h && getBlockedTile(tileProps, point, size) & PASSABLE) {
			goal.x = point.x;
			goal.y = point.y;
			return true;
		}
		point.y = goal.y + radius.h;
		if (point.y >= 0 && point.y < h && getBlockedTile(tileProps, point, size) & PASSABLE) {
			goal.x = point.x;
			goal.y = point.y;
			return true;
		}
	}
	return false;
}

/** AdjustPositionY (PathFinder.cpp:903–933) — verified, unit-tested (r1828-pathfinder-helpers.test.js). */
export function adjustPositionY(tileProps, goal, radius, size = -1) {
	const { w, h } = tileProps.size;
	const miny = goal.y > radius.h ? goal.y - radius.h : 0;
	const maxy = Math.min(goal.y + radius.h + 1, h);
	const point = new SearchmapPoint();
	for (let scany = miny; scany < maxy; scany++) {
		point.y = scany;
		point.x = goal.x - radius.w;
		if (point.x >= 0 && point.x < w && getBlockedTile(tileProps, point, size) & PASSABLE) {
			goal.x = point.x;
			goal.y = point.y;
			return true;
		}
		point.x = goal.x + radius.w;
		if (point.x >= 0 && point.x < w && getBlockedTile(tileProps, point, size) & PASSABLE) {
			goal.x = point.x;
			goal.y = point.y;
			return true;
		}
	}
	return false;
}

/** AdjustPositionDirected (PathFinder.cpp:938–995). Mutates a navmap pixel goal. */
export function adjustPositionDirected(
	tileProps,
	goal,
	direction,
	size,
	minDistance,
	flip = RandomFlip,
) {
	const tile = new SearchmapPoint(goal);
	tile.x = Math.min(tile.x, tileProps.size.w);
	tile.y = Math.min(tile.y, tileProps.size.h);
	const offsets = [
		direction,
		nextOrientation(direction, 2),
		prevOrientation(direction, 2),
		nextOrientation(direction),
		prevOrientation(direction),
	]
		.map((face) => orientedOffset(face, 1))
		.sort((a, b) => a.x - b.x || a.y - b.y)
		.filter((offset, index, list) => index === 0 || !offset.equals(list[index - 1]));
	const candidates = new Map();
	for (let radius = size - 1; radius < 2 * size; radius++) {
		for (const offset of offsets) {
			const candidate = new SearchmapPoint(tile.x + offset.x * radius, tile.y + offset.y * radius);
			if (getBlockedTile(tileProps, candidate, size) & PASSABLE)
				candidates.set(squaredDistance(candidate.toNavmapCenter(), goal), candidate);
		}
	}
	let chosen = tile;
	if (candidates.size === 0) adjustPosition(tileProps, chosen, undefined, -1, flip);
	else {
		const distances = [...candidates.keys()].sort((a, b) => b - a);
		const limit = Math.imul(minDistance, minDistance) >>> 0;
		chosen = candidates.get(distances.find((distance) => distance <= limit) ?? distances.at(-1));
	}
	const center = chosen.toNavmapCenter();
	goal.x = center.x;
	goal.y = center.y;
}

/** AdjustPosition (PathFinder.cpp:997–1034). An exhausted search leaves the clamped goal. */
export function adjustPosition(
	tileProps,
	goal,
	startingRadius = new Size(),
	size = -1,
	flip = RandomFlip,
) {
	const { w, h } = tileProps.size;
	goal.x = Math.min(goal.x, w);
	goal.y = Math.min(goal.y, h);
	const radius = new Size(startingRadius.w, startingRadius.h);
	while (radius.w < w || radius.h < h) {
		const alongX = flip();
		if (
			(alongX && adjustPositionX(tileProps, goal, radius, size)) ||
			(!alongX && adjustPositionY(tileProps, goal, radius, size)) ||
			(alongX && adjustPositionY(tileProps, goal, radius, size)) ||
			(!alongX && adjustPositionX(tileProps, goal, radius, size))
		)
			return;
		if (radius.w < w) radius.w++;
		if (radius.h < h) radius.h++;
	}
}
