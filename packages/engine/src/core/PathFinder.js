// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PathFinder.cpp core/PathFinder.h
// Purpose: PathFinder implementation for core engine behavior.
// Readiness: 85% (partial) / 80% (partial)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// PathFinder.h / PathFinder.cpp search-map queries, sight and position adjustment.

import { GA } from "../includes/ie_stats.js";
import { BucketPriorityQueue } from "./BucketPriorityQueue.js";
import { distance, withinRange } from "./Core.js";
import { area2, squaredDistance } from "./Geometry.js";
import {
	getOrient,
	nextOrientation,
	orientedOffset,
	prevOrientation,
	reflectOrientation,
} from "./Orientation.js";
import {
	Point,
	SEARCHMAP_TILE_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
	SearchmapPoint,
	Size,
} from "./Region.js";
import { RAND, RandomFlip } from "./RNG.js";
import { PATH_MAP_FLAGS } from "./Searchmap.js";
import { circleSpans, MAX_CIRCLESIZE } from "./TileProps.js";
import { ACTOR_TOKEN, computeActorFootprint, SOLID_ACTOR_TOKEN } from "./TraversabilityCache.js";

export const PF = Object.freeze({ SIGHT: 1, BACKAWAY: 2, ACTORS_ARE_BLOCKING: 4 }); // PathFinder.h:150–154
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

/** ScaleDeltas and NormalizeDeltas (PathFinder.cpp:612–637). */
export function scaleDeltas(dx, dy, factor) {
	if (!dx && !dy) return [0, 0];
	const length = f(Math.hypot(f(dx / SEARCHMAP_TILE_WIDTH), f(dy / SEARCHMAP_TILE_HEIGHT)));
	const scale = Math.min(f(f(2 / SEARCHMAP_TILE_WIDTH / length) * factor), 1);
	return [f(dx * scale), f(dy * scale)];
}

function normalizeDeltas(dx, dy, factor) {
	return scaleDeltas(dx, dy, factor).map((value) => Math.sign(value) * Math.ceil(Math.abs(value)));
}

const limitSquared = (length) => {
	const pixels = Math.imul(length, SEARCHMAP_TILE_DIAGONAL);
	return Math.imul(pixels, pixels) >>> 0;
};
const roundAway = (value) => Math.sign(value) * Math.round(Math.abs(value));
const pathNode = (point, orient) => ({ point, orient, waypoint: false });

/** CalculateRunAwayPoint (PathFinder.cpp:133–166). null is failure, including zero speed. */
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
	if (!dx && !dy) return null;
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
	if (!speed || !stepTime) return null; // Avoid GemRB's unbounded zero-delta loop.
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
	// A wholly blocked ray otherwise retreats forever after leaving the map.
	const retreatLimit =
		tileProps.size.w * SEARCHMAP_TILE_WIDTH + tileProps.size.h * SEARCHMAP_TILE_HEIGHT + 2;
	let retreat = 0;
	while (!(ahead() & (PASSABLE | ACTOR))) {
		if (++retreat > retreatLimit) return null;
		point.x -= dx;
		point.y -= dy;
	}
	return pathNode(clampLinePoint(tileProps, point), getOrient(source, point));
}

/** CalculateLinePath (PathFinder.cpp:212–259). */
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

/** CalculateLineEnd (PathFinder.cpp:261–272). */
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

function fixedDistance(a, b, weight = 1) {
	const dx = a.x - b.x;
	const dy = a.y - b.y;
	return Math.floor(f(f(f(weight * f(Math.sqrt(f(dx * dx + dy * dy)))) * COST_SCALE) + 0.5));
}

/** Parent-chain reconstruction and pixel-based straightening (PathFinder.cpp:550–603). */
function buildPath(parents, width, start, source, end, walkable, flags) {
	const waypoints = [];
	for (let index = end; index !== start; index = parents[index])
		waypoints.push(new SearchmapPoint(index % width, Math.trunc(index / width)).toNavmapCenter());
	waypoints.reverse();
	const sourceCenter = new SearchmapPoint(source).toNavmapCenter();
	if (!sourceCenter.equals(source)) waypoints.unshift(sourceCenter);
	let anchor = source;
	const points = [];
	for (let i = 0; i + 1 < waypoints.length; i++) {
		if (!walkable(anchor, waypoints[i + 1])) {
			anchor = waypoints[i];
			points.push(anchor);
		}
	}
	points.push(waypoints.at(-1));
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

/** FindPath (PathFinder.cpp:293–610), using request-local search arrays. */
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
	const { circleSize, selfBumpable = true } = actorContext;
	const actorsBlock = Boolean(flags & PF.ACTORS_ARE_BLOCKING);
	const threshold = actorsBlock ? ACTOR_TOKEN : SOLID_ACTOR_TOKEN;
	const selfToken = selfBumpable ? ACTOR_TOKEN : SOLID_ACTOR_TOKEN;
	const src = new Point(source.x, source.y);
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

	const start = new SearchmapPoint(src);
	const goal = new SearchmapPoint(dst);
	if (start.equals(goal) || !tileProps.size.pointInside(start)) return [];
	if (
		minDistance < circleSize &&
		!(getBlockedInRadiusTile(tileProps, goal, circleSize) & (PASSABLE | ACTOR))
	)
		return [];

	const { w, h } = tileProps.size;
	const footprint = computeActorFootprint(src, circleSize, w, h);
	const indexOf = (tile) => tile.y * w + tile.x;
	const occupied = (tile) => {
		const token = traversability[indexOf(tile)];
		return token >= threshold && (!footprint.covers(tile) || token - selfToken >= threshold);
	};
	const walkable = (from, to) =>
		isWalkableTo(tileProps, from, to, actorsBlock, circleSize, actorsBlock ? undefined : occupied);

	const startIndex = indexOf(start);
	const open = new BucketPriorityQueue();
	const closed = new Uint8Array(w * h);
	const parents = new Int32Array(w * h);
	const distances = new Uint32Array(w * h).fill(0xffffffff);
	distances[startIndex] = 0;
	parents[startIndex] = startIndex;
	open.push(startIndex, 0);
	const minDistanceSquared = Math.imul(minDistance, minDistance) >>> 0;
	const startTime = getMilliseconds?.();
	let iterations = 0;

	while (open.size) {
		if (getMilliseconds && ++iterations % 25 === 0 && getMilliseconds() - startTime > 15000)
			return [];
		const index = open.pop();
		const current = new SearchmapPoint(index % w, Math.trunc(index / w));
		if (
			current.equals(goal) ||
			(minDistance &&
				index !== startIndex &&
				squaredDistance(current.toNavmapCenter(), dst) < minDistanceSquared &&
				(!(flags & PF.SIGHT) || isVisibleLOS(tileProps, current, originalGoal)))
		)
			return buildPath(parents, w, startIndex, src, index, walkable, flags);

		closed[index] = 1;
		const parentIndex = parents[index];
		const parent = new SearchmapPoint(parentIndex % w, Math.trunc(parentIndex / w));
		for (const [dx, dy] of neighbors) {
			const child = new SearchmapPoint(current.x + dx, current.y + dy);
			if (!tileProps.size.pointInside(child)) continue;
			const childIndex = indexOf(child);
			if (closed[childIndex]) continue;
			const block = getBlockedTile(tileProps, child, circleSize > 2 ? circleSize : -1);
			if (!(block & (PASSABLE | ACTOR)) || occupied(child)) continue;
			const oldDistance = distances[childIndex];
			let bestDistance = (distances[parentIndex] + fixedDistance(parent, child)) >>> 0;
			if (bestDistance >= oldDistance) continue;
			let bestParent = parentIndex;
			if (!walkable(parent, child)) {
				bestDistance = 0xffffffff;
				for (const [vx, vy] of neighbors) {
					const visited = new SearchmapPoint(child.x + vx, child.y + vy);
					if (!tileProps.size.pointInside(visited)) continue;
					const visitedIndex = indexOf(visited);
					if (!closed[visitedIndex] || (vx && vy && !walkable(visited, child))) continue;
					const distance = (distances[visitedIndex] + fixedDistance(visited, child)) >>> 0;
					if (distance < bestDistance) {
						bestDistance = distance;
						bestParent = visitedIndex;
					}
				}
				if (bestDistance >= oldDistance) continue;
			}
			parents[childIndex] = bestParent;
			distances[childIndex] = bestDistance;
			open.push(childIndex, (bestDistance + fixedDistance(child, goal, 1.5)) >>> 0);
		}
	}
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

/** GetBlockedTile / GetBlockedInRadiusTile (PathFinder.h:296–303, PathFinder.cpp:703–762). */
export function getBlockedTile(tileProps, point, size = -1) {
	if (size === -1) return fixup[tileProps.querySearchMap(point)];
	return getBlockedInRadiusTile(tileProps, point, size);
}

export function getBlockedInRadiusTile(tileProps, point, size, stopOnImpassable = true) {
	const radius = Math.min(MAX_CIRCLESIZE, Math.max(2, size & 0xffff)) - 2;
	let result = IMPASSABLE;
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
	if (result & (DOOR_IMPASSABLE | ACTOR | SIDEWALL)) result &= ~PASSABLE;
	return result;
}

/** GridRayCast (PathFinder.h:370–437). Skip the source tile and take both axes at exact corners. */
export function* gridRayCast(from, to) {
	const tiles = from instanceof SearchmapPoint && to instanceof SearchmapPoint;
	const w = tiles ? 2 : SEARCHMAP_TILE_WIDTH;
	const h = tiles ? 2 : SEARCHMAP_TILE_HEIGHT;
	const sx = tiles ? 2 * from.x + 1 : from.x;
	const sy = tiles ? 2 * from.y + 1 : from.y;
	const dx = tiles ? 2 * to.x + 1 : to.x;
	const dy = tiles ? 2 * to.y + 1 : to.y;
	// port safety: the C++ walk on garbage coords is UB; here a non-finite
	// input would spin the while-loop forever (NaN !== NaN), so yield nothing.
	if (
		!Number.isFinite(sx) ||
		!Number.isFinite(sy) ||
		!Number.isFinite(dx) ||
		!Number.isFinite(dy)
	) {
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
		yield new SearchmapPoint(x, y);
	}
}

/** IsVisibleLOS (PathFinder.cpp:816–834). */
export function isVisibleLOS(tileProps, from, to) {
	for (const tile of gridRayCast(from, to)) {
		if (getBlockedTile(tileProps, tile) & SIDEWALL) return false;
	}
	return true;
}

/**
 * GetBlockedInLine / GetBlockedInLineTile (PathFinder.cpp:796–814) — both are
 * AccumulateAlongTheLine (:766–795) over a GridRayCast; the engine raycast
 * dispatches on point type, so the tile overload is the same walk.
 * `occupied` stands in for upstream's LineActorBlockingData: a solid occupant
 * blocks the line like a wall (walkability only; sight lines pass null).
 * The size<=2 RadiusFixupTable fast path (PathFinder.h:245–251) folds into
 * getBlockedInRadiusTile's single-tile radius-0 case plus its final fixup.
 */
export function getBlockedInLine(
	tileProps,
	s,
	d,
	stopOnImpassable,
	circleSize = 0,
	occupied = null,
) {
	let ret = IMPASSABLE;
	// do a wider check for bigger actors (for the common case it's the same)
	const useBigSize = stopOnImpassable && circleSize;
	for (const tile of gridRayCast(s, d)) {
		const flags =
			stopOnImpassable && occupied?.(tile)
				? IMPASSABLE
				: useBigSize
					? getBlockedInRadiusTile(tileProps, tile, circleSize)
					: getBlockedTile(tileProps, tile);
		if (stopOnImpassable && flags === IMPASSABLE) return IMPASSABLE;
		ret |= flags;
	}
	if (ret & (DOOR_IMPASSABLE | ACTOR | SIDEWALL)) ret &= ~PASSABLE;
	if (ret & DOOR_OPAQUE) ret = SIDEWALL;
	return ret;
}

/** GetBlockedInLineTile (PathFinder.cpp:806–814) — searchmap-point endpoints. */
export function getBlockedInLineTile(
	tileProps,
	s,
	d,
	stopOnImpassable,
	circleSize = 0,
	occupied = null,
) {
	return getBlockedInLine(tileProps, s, d, stopOnImpassable, circleSize, occupied);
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

/** IsWalkableTo (PathFinder.cpp:851–867) — accumulate the line, then judge it. */
export function isWalkableTo(tileProps, from, to, actorsAreBlocking, circleSize = 0, occupied) {
	const flags = getBlockedInLine(tileProps, from, to, true, circleSize, occupied);
	return isLineWalkable(flags, actorsAreBlocking);
}

/** BlockSearchMapFor / ClearSearchMapFor (PathFinder.cpp:640–680). */
export function blockSearchMapFor(tileProps, actor) {
	tileProps.paintSearchMap(actor.SMPos, actor.isPC() ? PC : NPC, actor.circleSize);
}

export function clearSearchMapFor(tileProps, actors, actor, game) {
	const flags = GA.NO_DEAD | GA.NO_LOS | GA.NO_UNSCHEDULED;
	const radiusFeet = 3 * 3; // MAX_CIRCLE_SIZE (Interface.h:194) × 3.
	const nearby = actors.filter(
		(other) => withinRange(other, actor.Pos, radiusFeet) && other.validTarget(flags, null, game),
	);
	tileProps.paintSearchMap(actor.SMPos, UNMARKED, actor.circleSize);
	for (const other of nearby) {
		if (other !== actor && other.blocksSearchMap()) blockSearchMapFor(tileProps, other);
	}
}

/** AdjustPositionX / AdjustPositionY (PathFinder.cpp:869–936). */
function scanEdges(tileProps, goal, radius, size, alongX) {
	const { w, h } = tileProps.size;
	const start = alongX ? goal.x : goal.y;
	const spread = alongX ? radius.w : radius.h;
	const across = alongX ? goal.y : goal.x;
	const depth = alongX ? radius.h : radius.w;
	const limit = alongX ? h : w;
	const low = across - depth;
	const high = across + depth;
	const edges = [low, high];
	const point = new SearchmapPoint();
	for (
		let offset = Math.max(0, start - spread);
		offset < Math.min(alongX ? w : h, start + spread + 1);
		offset++
	) {
		for (const edge of edges) {
			if (edge < 0 || edge >= limit) continue;
			point.x = alongX ? offset : edge;
			point.y = alongX ? edge : offset;
			if (getBlockedTile(tileProps, point, size) & PASSABLE) {
				goal.x = point.x;
				goal.y = point.y;
				return true;
			}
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
			scanEdges(tileProps, goal, radius, size, alongX) ||
			scanEdges(tileProps, goal, radius, size, !alongX)
		)
			return;
		if (radius.w < w) radius.w++;
		if (radius.h < h) radius.h++;
	}
}
