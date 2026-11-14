// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileProps.cpp core/TileProps.h
// Purpose: TileProps implementation for core engine behavior.
// Readiness: partial, unmeasured
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Search-map storage and actor footprint painting (TileProps.h / TileProps.cpp).

import { PATH_MAP_FLAGS } from "@grb/core";
import { plotCircle } from "./Geometry.js";
import { Point, Size } from "./Region.js";

export const MAX_CIRCLESIZE = 8; // TileProps.h:22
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
	constructor({ width, height, flags }) {
		this.size = new Size(width, height);
		this.searchMap = Uint8Array.from(flags);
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
