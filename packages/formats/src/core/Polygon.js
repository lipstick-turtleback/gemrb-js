// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Polygon.cpp core/Polygon.h
// Purpose: Polygon implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Gem_Polygon and WallPolygon (Polygon.cpp, Polygon.h).

import { intersectSegmentScanline, intersectSegments, left } from "./Geometry.js";
import { Point, Region } from "./Region.js";

/** RecalcBBox (Polygon.cpp:95–120). */
function bounds(vertices) {
	let minX = vertices[0].x;
	let maxX = minX;
	let minY = vertices[0].y;
	let maxY = minY;
	for (const { x, y } of vertices) {
		minX = Math.min(minX, x);
		maxX = Math.max(maxX, x);
		minY = Math.min(minY, y);
		maxY = Math.max(maxY, y);
	}
	return new Region(minX, minY, maxX - minX, maxY - minY);
}

function rasterX(a, b, y) {
	return Math.trunc((b.x * (y - a.y) + a.x * (b.y - y)) / (b.y - a.y));
}

export class GemPolygon {
	/**
	 * @param {Array<{x: number, y: number}>} vertices
	 * @param {object|null} [bbox]
	 * @param {{ rasterize?: boolean }} [options] `rasterize: false` is the release-build shape:
	 *   upstream only asserts `vertices.size() >= 3` in debug builds (Polygon.cpp:18), and a
	 *   4-vertex HOVER WED polygon legitimately decomposes to its two real vertices
	 *   (WEDImporter.cpp:314–320). Such a wall is used through its baseline only, so it needs
	 *   no trapezoids; every other caller keeps the guard.
	 */
	constructor(vertices, bbox = null, { rasterize = true } = {}) {
		if (vertices.length < 3 && rasterize) {
			throw new RangeError("A polygon needs at least three vertices");
		}
		this.vertices = vertices;
		this.BBox = bbox ? new Region(bbox) : bounds(vertices);
		if (this.BBox.size.isInvalid()) throw new RangeError("Invalid polygon bounds");
		this.rasterData = rasterize ? Array.from({ length: this.BBox.h - 1 }, () => []) : [];
		if (rasterize) this.#rasterize();
	}

	/** ComputeTrapezoids (Polygon.cpp:212–328). */
	#computeTrapezoids() {
		const edges = this.vertices.map((a, index, vertices) => ({
			a,
			b: vertices[(index + 1) % vertices.length],
			index,
		}));
		const levels = new Set(this.vertices.map(({ y }) => y));
		for (const { a, b, index } of edges) {
			if (a.y === b.y) continue;
			for (let j = index + 2; j < edges.length; j++) {
				const { a: c, b: d } = edges[j];
				if (c.y === d.y) continue;
				const hit = intersectSegments(a, b, c, d);
				if (hit) levels.add(hit.y);
			}
		}
		const scanlines = Array.from(levels).sort((a, b) => a - b);
		const trapezoids = [];
		for (let i = 1; i < scanlines.length; i++) {
			const y1 = scanlines[i - 1];
			const y2 = scanlines[i];
			const intersections = [];
			for (const edge of edges) {
				const { a, b } = edge;
				// The scanline samples the upper side of y2.
				if (Math.min(a.y, b.y) >= y2 || Math.max(a.y, b.y) < y2) continue;
				const x = a.y === y2 ? a.x : b.y === y2 ? b.x : intersectSegmentScanline(a, b, y2);
				const dy = Math.abs(a.y - b.y);
				const dx = a.y > b.y ? a.x - b.x : b.x - a.x;
				intersections.push({ x, dx, dy, edge });
			}
			intersections.sort((a, b) => a.x - b.x || b.dx * a.dy - a.dx * b.dy);
			for (let j = 0; j + 1 < intersections.length; j += 2) {
				const left = intersections[j].edge;
				const right = intersections[j + 1].edge;
				const previous = trapezoids.find(
					(t) => t.y2 === y1 && t.left === left && t.right === right,
				);
				if (previous) previous.y2 = y2;
				else trapezoids.push({ y1, y2, left, right });
			}
		}
		return trapezoids;
	}

	/** Rasterize (Polygon.cpp:33–89). */
	#rasterize() {
		const { x, y, w, h } = this.BBox;
		for (const { y1, y2, left, right } of this.#computeTrapezoids()) {
			for (let py = Math.max(y1, y); py < Math.min(y2, y + h - 1); py++) {
				const start = Math.max(0, rasterX(left.a, left.b, py) - x);
				const end = Math.min(w - 1, rasterX(right.a, right.b, py) + 1 - x);
				if (start >= end) continue;
				const segments = this.rasterData[py - y];
				const overlapping = segments.find((seg) => end >= seg.start && start <= seg.end);
				if (overlapping) {
					overlapping.start = Math.min(overlapping.start, start);
					overlapping.end = Math.max(overlapping.end, end);
				} else segments.push({ start, end });
			}
		}
		for (const segments of this.rasterData) segments.sort((a, b) => a.start - b.start);
	}

	/** PointIn (Polygon.cpp:119–139). The first segment starting before x decides the result. */
	pointIn(pointOrX, y) {
		// `Point relative = p - BBox.origin` is a stack value upstream (Polygon.cpp:123): plain
		// locals here, no Point or closure per call (ALC-5 A5-1, door hover runs it per frame).
		const px = typeof pointOrX === "number" ? pointOrX : pointOrX.x;
		const py = typeof pointOrX === "number" ? y : pointOrX.y;
		const rx = px - this.BBox.x;
		const ry = py - this.BBox.y;
		// :125–127
		if (ry < 0 || ry >= this.rasterData.length) return false;
		// :129–133 — the first segment starting at or left of x decides
		const row = this.rasterData[ry];
		for (let i = 0; i < row.length; i++) {
			if (rx >= row[i].start) return rx <= row[i].end;
		}
		return false;
	}

	/** IntersectsRect (Polygon.cpp:141–171). */
	intersectsRect(rect) {
		if (
			this.pointIn(rect.origin) ||
			this.pointIn(rect.x + rect.w, rect.y) ||
			this.pointIn(rect.x, rect.y + rect.h) ||
			this.pointIn(rect.maximum())
		)
			return true;
		const relative = rect.origin.sub(this.BBox.origin);
		if (relative.y < 0 || relative.y + rect.h >= this.rasterData.length) return false;
		for (let y = relative.y; y < relative.y + rect.h; y++) {
			if (
				this.rasterData[y].some((seg) => relative.x + rect.w >= seg.start && relative.x <= seg.end)
			)
				return true;
		}
		return false;
	}
}

export const WF = Object.freeze({
	BASELINE: 1,
	DITHER: 2,
	HOVER: 4,
	COVERANIMS: 8,
	DISABLED: 0x80,
});

/** WallPolygon (Polygon.cpp:334–368, Polygon.h:52–82). */
export class WallPolygon extends GemPolygon {
	wallFlag = 0;
	base0 = new Point();
	base1 = new Point();

	setBaseline(a, b) {
		const aFirst = a.x < b.x || (a.x === b.x && a.y < b.y);
		this.base0 = aFirst ? a : b;
		this.base1 = aFirst ? b : a;
	}

	pointBehind(point) {
		if (this.wallFlag & WF.DISABLED) return false;
		if (!(this.wallFlag & WF.BASELINE)) return true;
		return this.base0.x > this.base1.x
			? left(this.base0, this.base1, point)
			: left(this.base1, this.base0, point);
	}

	setDisabled(disabled) {
		if (disabled) this.wallFlag |= WF.DISABLED;
		else this.wallFlag &= ~WF.DISABLED;
	}
}
