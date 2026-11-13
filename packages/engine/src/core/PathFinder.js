// SPDX-License-Identifier: GPL-2.0-or-later
// PathFinder.h / PathFinder.cpp search-map queries, sight and position adjustment.

import { PATH_MAP_FLAGS } from "@grb/core";
import { GA } from "../includes/ie_stats.js";
import { withinRange } from "./Core.js";
import { squaredDistance } from "./Geometry.js";
import { nextOrientation, orientedOffset, prevOrientation } from "./Orientation.js";
import { SEARCHMAP_TILE_HEIGHT, SEARCHMAP_TILE_WIDTH, SearchmapPoint, Size } from "./Region.js";
import { RandomFlip } from "./RNG.js";
import { circleSpans, MAX_CIRCLESIZE } from "./TileProps.js";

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

/** IsWalkableTo and line accumulation (PathFinder.cpp:766–795,837–867). */
export function isWalkableTo(tileProps, from, to, actorsAreBlocking, circleSize = 0) {
	let result = IMPASSABLE;
	for (const tile of gridRayCast(from, to)) {
		const flags = circleSize
			? getBlockedInRadiusTile(tileProps, tile, circleSize)
			: getBlockedTile(tileProps, tile);
		if (flags === IMPASSABLE) return false;
		result |= flags;
	}
	if (result & (SIDEWALL | DOOR_IMPASSABLE)) return false;
	if (result & ACTOR) result &= ~PASSABLE;
	return Boolean(result & (PASSABLE | (actorsAreBlocking ? 0 : ACTOR)));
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
