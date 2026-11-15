// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/FogRenderer.cpp core/FogRenderer.h
// Purpose: FogRenderer implementation for core engine behavior.
// Readiness: 50% (partial)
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

	/** DrawFog (FogRenderer.cpp:46–108) — the fog cell iteration + horizontal
	 * coalescing. The cell drawing is the host raster seam (stubs below). */
	drawFog(mapData) {
		const fogSize = mapData.fogSize;
		const largeFog = mapData.largeFog;
		this.vp = mapData.vp;
		this.mapSize = mapData.mapSize;
		const fogSizePoint = new FogPoint(fogSize.w, fogSize.h);
		const clampFP = (fp) =>
			new FogPoint(
				Math.min(Math.max(fp.x, 0), fogSizePoint.x),
				Math.min(Math.max(fp.y, 0), fogSizePoint.y),
			);
		this.start = clampFP(FogPoint.fromPoint(this.vp.origin));
		this.end = clampFP(
			FogPoint.fromPoint(this.vp.maximum()).add(new FogPoint(2 + largeFog, 2 + largeFog)),
		);
		this.p0 = new Point(
			this.start.x * CELL_SIZE - this.vp.origin.x - (largeFog * CELL_SIZE) / 2,
			this.start.y * CELL_SIZE - this.vp.origin.y - (largeFog * CELL_SIZE) / 2,
		);
		this.drawVPBorders();
		for (let y = this.start.y; y < this.end.y; y++) {
			let unexploredQueue = 0;
			let shroudedQueue = 0;
			let x = this.start.x;
			for (; x < this.end.x; x++) {
				const cell = new FogPoint(x, y);
				if (this.isUncovered(cell, mapData.exploredMask)) {
					if (unexploredQueue) {
						this.fillFog(
							this.convertFogPointToScreen(cell.x - unexploredQueue, cell.y),
							unexploredQueue,
							OPAQUE_FOG,
						);
						unexploredQueue = 0;
					}
					if (this.isUncovered(cell, mapData.visibleMask)) {
						if (shroudedQueue) {
							this.fillFog(
								this.convertFogPointToScreen(cell.x - shroudedQueue, cell.y),
								shroudedQueue,
								TRANSPARENT_FOG,
							);
							shroudedQueue = 0;
						}
						this.drawVisibleCell(cell, mapData.visibleMask);
					} else {
						// coalesce horizontally adjacent shrouded cells.
						++shroudedQueue;
					}
					this.drawExploredCell(cell, mapData.exploredMask);
				} else {
					// coalesce horizontally adjacent unexplored cells.
					++unexploredQueue;
					if (shroudedQueue) {
						this.fillFog(
							this.convertFogPointToScreen(cell.x - shroudedQueue, cell.y),
							shroudedQueue,
							TRANSPARENT_FOG,
						);
						shroudedQueue = 0;
					}
				}
			}
			if (shroudedQueue) {
				this.fillFog(
					this.convertFogPointToScreen(x - (shroudedQueue + unexploredQueue), y),
					shroudedQueue,
					TRANSPARENT_FOG,
				);
			}
			if (unexploredQueue) {
				this.fillFog(
					this.convertFogPointToScreen(x - unexploredQueue, y),
					unexploredQueue,
					OPAQUE_FOG,
				);
			}
		}
	}

	/** FillFog (FogRenderer.cpp:389–393) — host raster. */
	fillFog(_p, _numRowItems, _flags) {}

	/** DrawVisibleCell (FogRenderer.cpp:152–184) — host raster. */
	drawVisibleCell(_p, _mask) {}

	/** DrawExploredCell (FogRenderer.cpp:118–150) — host raster. */
	drawExploredCell(_p, _mask) {}

	/** DrawVPBorders (FogRenderer.cpp:343–387) — host raster. */
	drawVPBorders() {}

	/** DrawFogCellBAM (FogRenderer.cpp) — STUB, not yet ported. */
	drawFogCellBAM(p, direction, flags) {
		console.warn("not implemented: FogRenderer.DrawFogCellBAM");
	}

	/** DrawFogCellByDirection (FogRenderer.cpp) — STUB, not yet ported. */
	drawFogCellByDirection(p, direction, flags) {
		console.warn("not implemented: FogRenderer.DrawFogCellByDirection");
		return false;
	}

	/** DrawFogCellByDirectionBAMs (FogRenderer.cpp) — STUB, not yet ported. */
	drawFogCellByDirectionBAMs(p, direction, flags) {
		console.warn("not implemented: FogRenderer.DrawFogCellByDirectionBAMs");
		return false;
	}

	/** DrawFogCellVertices (FogRenderer.cpp) — STUB, not yet ported. */
	drawFogCellVertices(p, direction, flags) {
		console.warn("not implemented: FogRenderer.DrawFogCellVertices");
	}

	/** DrawFogSmoothing (FogRenderer.cpp) — STUB, not yet ported. */
	drawFogSmoothing(p, direction, flags, adjacentDir) {
		console.warn("not implemented: FogRenderer.DrawFogSmoothing");
	}

	/** DrawVPBorder (FogRenderer.cpp) — STUB, not yet ported. */
	drawVPBorder(p, direction, r, flags) {
		console.warn("not implemented: FogRenderer.DrawVPBorder");
	}

	/** LoadFogSprites (FogRenderer.cpp) — STUB, not yet ported. */
	loadFogSprites() {
		console.warn("not implemented: FogRenderer.LoadFogSprites");
		return null;
	}

	/** SetFogVerticesByOrigin (FogRenderer.cpp) — STUB, not yet ported. */
	setFogVerticesByOrigin(p) {
		console.warn("not implemented: FogRenderer.SetFogVerticesByOrigin");
	}
}
