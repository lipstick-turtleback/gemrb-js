// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileProps.cpp core/TileProps.h
// Purpose: TileProps implementation for core engine behavior.
// Readiness: 70% (partial)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Search-map storage and actor footprint painting (TileProps.h / TileProps.cpp).

import { plotCircle } from "./Geometry.js";
import { Point, Size } from "./Region.js";
import { Color } from "./RGBAColor.js";
import { PATH_MAP_FLAGS } from "./Searchmap.js";

export const MAX_CIRCLESIZE = 8; // TileProps.h:22
// TileProps.h Property enum — the packed per-tile channels.
export const TileProperty = Object.freeze({
	SEARCH_MAP: 0,
	MATERIAL: 1,
	ELEVATION: 2,
	LIGHTING: 3,
});
const { ACTOR, IMPASSABLE, PASSABLE, TRAVEL } = PATH_MAP_FLAGS;

// PlotCircle emits right/left pairs for each row (Geometry.cpp:132–194).
const circles = Array.from({ length: MAX_CIRCLESIZE }, (_, r) => plotCircle(new Point(), r));

export function* circleSpans(point, radius) {
	const offsets = circles[radius];
	for (let i = 0; i < offsets.length; i += 2) {
		yield {
			y: point.y + offsets[i].y,
			start: point.x + offsets[i + 1].x,
			end: point.x + offsets[i].x,
		};
	}
}

export class TileProps {
	/** Own the mutable flags while retaining the decoded terrain data for reuse. */
	constructor({ width, height, flags, elevation, lighting, material, lightPalette }) {
		this.size = new Size(width, height);
		this.searchMap = Uint8Array.from(flags);
		this.elevation = elevation ? Uint8Array.from(elevation) : null;
		this.lighting = lighting ? Uint8Array.from(lighting) : null;
		this.material = material ? Uint8Array.from(material) : null;
		this.palette = lightPalette ?? null; // lightmap palette resolves lighting indices
	}

	/** GetSize (TileProps.cpp). */
	getSize() {
		return this.size;
	}

	/** QueryTileProp (TileProps.h) — read one packed channel. */
	queryTileProp(point, prop) {
		if (!this.size.pointInside(point)) return 0;
		const idx = point.y * this.size.w + point.x;
		switch (prop) {
			case TileProperty.SEARCH_MAP:
				return this.searchMap[idx];
			case TileProperty.MATERIAL:
				return this.material?.[idx] ?? 0;
			case TileProperty.ELEVATION:
				return this.elevation?.[idx] ?? 0;
			case TileProperty.LIGHTING:
				return this.lighting?.[idx] ?? 0;
			default:
				return 0;
		}
	}

	/** QueryElevation (TileProps.cpp) — greyscale heightmap mapped to -7..+7. */
	queryElevation(point) {
		const val = this.queryTileProp(point, TileProperty.ELEVATION);
		return Math.floor((val * 14) / 255) - 7;
	}

	/** QueryLighting (TileProps.cpp) — lightmap index resolved via the palette. */
	queryLighting(point) {
		const val = this.queryTileProp(point, TileProperty.LIGHTING);
		if (this.palette) return this.palette.getColorAt?.(val) ?? new Color();
		return new Color(val, val, val, 255); // greyscale fallback (no palette)
	}

	/** SetTileProp (TileProps.cpp) — write one packed channel. */
	setTileProp(point, prop, val) {
		if (!this.size.pointInside(point)) return;
		const idx = point.y * this.size.w + point.x;
		switch (prop) {
			case TileProperty.SEARCH_MAP:
				this.searchMap[idx] = val;
				break;
			case TileProperty.MATERIAL:
				if (this.material) this.material[idx] = val;
				break;
			case TileProperty.ELEVATION:
				if (this.elevation) this.elevation[idx] = val;
				break;
			case TileProperty.LIGHTING:
				if (this.lighting) this.lighting[idx] = val;
				break;
			default:
				break;
		}
	}

	/** QuerySearchMap (TileProps.h:103–121). */
	querySearchMap(point) {
		if (!this.size.pointInside(point)) return IMPASSABLE;
		return this.searchMap[point.y * this.size.w + point.x];
	}

	/** PaintSearchMap (TileProps.cpp:124–175), single cell or actor footprint. */
	paintSearchMap(point, value, blockSize) {
		if (blockSize === undefined) {
			if (this.size.pointInside(point)) this.searchMap[point.y * this.size.w + point.x] = value;
			return;
		}
		const radius = Math.min(MAX_CIRCLESIZE, Math.max(1, blockSize & 0xffff)) - 1;
		const { w, h } = this.size;
		for (const { y, start, end } of circleSpans(point, radius)) {
			if (y < 0 || y >= h) continue;
			const row = y * w;
			for (let x = Math.max(0, start); x <= Math.min(w - 1, end); x++) {
				const flags = this.searchMap[row + x];
				if (flags & (PASSABLE | TRAVEL)) this.searchMap[row + x] = (flags & ~ACTOR) | value;
			}
		}
	}
}
