// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/FogRenderer.cpp core/FogRenderer.h
// Purpose: FogRenderer implementation for core engine behavior.
// Readiness: 30% (partial)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the data shapes + coordinate/mask logic of GemRB
// core/FogRenderer.h + FogRenderer.cpp (round 429, wave 6 — partial). FogMapData,
// FogPoint (32px fog cells), the Direction bitmask enum, BAM_FLAGS, and
// ConvertFogPointToScreen / IsUncovered.
//
// Stage: the data shapes + coordinate/mask logic are ported. The fog drawing
// (DrawFog/DrawExploredCell/DrawVisibleCell/DrawFogCellVertices/smoothing) is
// the host raster seam.
//
// Deviations: the Bitmap mask is injected (getAt); EnumArray<Direction, T>
// becomes a plain array indexed by the Direction value.

import { BasePoint, Point } from "./Region.js";
import { BlitFlags } from "./Sprite2D.js";

/** FogMapData (FogRenderer.h:20–42). */
export class FogMapData {
	constructor(exploredMask, visibleMask, vp, mapSize, fogSize, largeFog) {
		this.exploredMask = exploredMask;
		this.visibleMask = visibleMask;
		this.vp = vp;
		this.mapSize = mapSize;
		this.fogSize = fogSize;
		this.largeFog = largeFog;
	}
}

// Size of the fog-of-war shadow tile (FogRenderer.h:82).
export const CELL_SIZE = 32;

/** FogPoint (FogRenderer.h:44–60) — a fog cell coordinate. */
export class FogPoint extends BasePoint {
	/** FogPoint(const Point&) — divide by CELL_SIZE. */
	static fromPoint(p) {
		return new FogPoint(Math.floor(p.x / CELL_SIZE), Math.floor(p.y / CELL_SIZE));
	}

	/** operator+ (FogRenderer.h:55–58). */
	add(p) {
		return new FogPoint(this.x + p.x, this.y + p.y);
	}
}

/** Direction (FogRenderer.h:71–83) — a compass bitmask. */
export const FogDirection = Object.freeze({
	O: 0,
	N: 1,
	W: 2,
	NW: 3,
	S: 4,
	SW: 6,
	E: 8,
	NE: 9,
	SE: 12,
	count: 13,
});

/** BAM_FLAGS (FogRenderer.cpp:15, FogRenderer.h:84–89) — per-direction mirror. */
export const BAM_FLAGS = Object.freeze([
	BlitFlags.NONE,
	BlitFlags.NONE,
	BlitFlags.NONE,
	BlitFlags.NONE,
	BlitFlags.MIRRORY,
	BlitFlags.NONE,
	BlitFlags.MIRRORY,
	BlitFlags.NONE,
	BlitFlags.MIRRORX,
	BlitFlags.MIRRORX,
	BlitFlags.NONE,
	BlitFlags.NONE,
	BlitFlags.MIRRORX | BlitFlags.MIRRORY,
]);

export const OPAQUE_FOG = BlitFlags.NONE; // FogRenderer.h:91
export const TRANSPARENT_FOG = BlitFlags.HALFTRANS | BlitFlags.BLENDED; // FogRenderer.h:92

/** FogRenderer (FogRenderer.h:62–120) — the coordinate/mask slice. */
export class FogRenderer {
	constructor(doBAMRendering = false) {
		this.videoCanRenderGeometry = !doBAMRendering; // FogRenderer.cpp:38–44
		this.start = new FogPoint(0, 0);
		this.p0 = new Point(0, 0);
	}

	/** ConvertFogPointToScreen (FogRenderer.cpp:110–116). */
	convertFogPointToScreen(x, y) {
		return new Point(
			(x - this.start.x) * CELL_SIZE + this.p0.x,
			(y - this.start.y) * CELL_SIZE + this.p0.y,
		);
	}

	/** IsUncovered (FogRenderer.cpp:395–400). */
	isUncovered(p, mask) {
		if (!mask) return true;
		return mask.getAt(p, false);
	}
}
