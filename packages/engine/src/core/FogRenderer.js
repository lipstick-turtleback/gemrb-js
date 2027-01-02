// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/FogRenderer.cpp core/FogRenderer.h
// Purpose: FogRenderer implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the data shapes + coordinate/mask logic of GemRB
// core/FogRenderer.h + FogRenderer.cpp (round 429, wave 6 — partial). FogMapData,
// FogPoint (32px fog cells), the Direction bitmask enum, BAM_FLAGS, and
// ConvertFogPointToScreen / IsUncovered.
//
// Fog selection, geometry and BAM edge drawing live here; raster output goes
// through the injected video driver.
//
// Deviations: the Bitmap mask is injected (getAt); EnumArray<Direction, T>
// becomes a plain array indexed by the Direction value.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { BasePoint, Point, Region, SearchmapPoint, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";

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

// Size of the fog-of-war shadow tile (FogRenderer.h:88).
export const CELL_SIZE = 32;

/** FogPoint (FogRenderer.h:44–60) — a fog cell coordinate. Built from (x, y),
 * from a Point (C++ integer division by CELL_SIZE, truncating toward zero), or
 * from a SearchmapPoint through its navmap origin. */
export class FogPoint extends BasePoint {
	constructor(x = 0, y = 0) {
		if (x !== null && typeof x === "object") {
			const pixel = x instanceof SearchmapPoint ? x.toNavmapOrigin() : x;
			super((pixel.x / CELL_SIZE) | 0, (pixel.y / CELL_SIZE) | 0); // C++ int division
		} else {
			super(x, y);
		}
	}

	/** FogPoint(const Point&) (FogRenderer.h:48–52). */
	static fromPoint(p) {
		return new FogPoint(p);
	}

	/** operator+ (FogRenderer.h:56–59). */
	add(p) {
		return new FogPoint(this.x + p.x, this.y + p.y);
	}
}

/** Direction (FogRenderer.h:74–85) — a compass bitmask. */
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

/** BAM_FLAGS (FogRenderer.cpp:15, FogRenderer.h:89–94) — per-direction mirror. */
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

export const OPAQUE_FOG = BlitFlags.NONE; // FogRenderer.h:96
export const TRANSPARENT_FOG = BlitFlags.HALFTRANS | BlitFlags.BLENDED; // FogRenderer.h:97

/** FogRenderer (FogRenderer.h:62–120) — the coordinate/mask slice. */
export class FogRenderer {
	constructor(doBAMRendering = false, services = {}) {
		this.services = services;
		// the engine Video driver (upstream's global VideoDriver); null in headless tests
		this.videoDriver = services.videoDriver ?? null;
		// FogRenderer.cpp:38–44: geometry only when the driver can draw raw geometry.
		// No driver injected -> geometry stays false (the header default).
		if (!this.videoDriver && !doBAMRendering) {
			log(
				LogLevel.WARNING,
				"FogRenderer",
				"No video driver injected; fog geometry rendering stays disabled",
			);
		}
		// FogRenderer.cpp:39 — the flag comes from the driver. With no driver injected
		// we keep the header default false (FogRenderer.h:64); a headless host that
		// wants geometry must inject a videoDriver.
		this.videoCanRenderGeometry =
			!doBAMRendering && Boolean(this.videoDriver?.canDrawRawGeometry?.());
		this.fogVertices = new Array(24);
		this.fogColors = Array.from({ length: 12 }, () => new Color(0, 0, 0, 255));
		this.vp = new Region();
		this.mapSize = new Size();
		this.start = new FogPoint(0, 0);
		this.end = new FogPoint(0, 0);
		this.p0 = new Point(0, 0);
		// Per-cell scratch values (ALC-1, audit-render-perf-2026-12-19): upstream's cell,
		// neighbour and screen points are stack values (FogRenderer.cpp:70, 118–184), so a
		// frame allocates nothing per fog cell. Each is rewritten before use and read only
		// within the call that receives it: Bitmap.getAt reads x/y, setFogVerticesByOrigin
		// copies into fogVertices, and the BAM blit builds its own region from the point.
		this.cell = new FogPoint(0, 0);
		this.probe = new FogPoint(0, 0);
		this.cellScreen = new Point(0, 0);
		// FogRenderer.cpp:43 — upstream loads the fogowar sprites unconditionally.
		this.fogSprites = this.loadFogSprites();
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

	/** IsUncovered for the cell at (x, y), through the scratch probe (no allocation). */
	isUncoveredAt(x, y, mask) {
		if (!mask) return true;
		this.probe.x = x;
		this.probe.y = y;
		return mask.getAt(this.probe, false);
	}

	/** ConvertFogPointToScreen into the per-cell scratch point (read before the next cell). */
	cellToScreen(x, y) {
		const sp = this.cellScreen;
		sp.x = (x - this.start.x) * CELL_SIZE + this.p0.x;
		sp.y = (y - this.start.y) * CELL_SIZE + this.p0.y;
		return sp;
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
				// FogRenderer.cpp:70 `FogPoint cell { x, y }` is a stack value: one scratch here
				const cell = this.cell;
				cell.x = x;
				cell.y = y;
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

	/** FillFog (FogRenderer.cpp:389–393): one black rect over `numRowItems` cells. */
	fillFog(p, numRowItems, flags) {
		if (!this.videoDriver) {
			// Port addition (rule 12): missing video seam logs and skips the upstream raster operation (FogRenderer.cpp:389–393).
			log(LogLevel.WARNING, "FogRenderer", "Cannot fill fog: no video driver injected");
			return false;
		}
		const r = new Region(p.x, p.y, CELL_SIZE * numRowItems, CELL_SIZE);
		this.videoDriver.drawRect(r, new Color(0, 0, 0, 255), true, flags);
		return true;
	}

	/** DrawVisibleCell (FogRenderer.cpp:152–184) — edge/corner fog direction from the
	 * visible mask; BAM/geometry border + smoothing, else half-black fill. */
	drawVisibleCell(p, visibleMask) {
		// the IsVisible lambda (FogRenderer.cpp:154–156), inlined: no closure per cell
		const sp = this.cellToScreen(p.x, p.y);
		const D = FogDirection;
		let dirs = this.isUncoveredAt(p.x, p.y - 1, visibleMask) ? D.O : D.N;
		if (!this.isUncoveredAt(p.x - 1, p.y, visibleMask)) dirs |= D.W;
		if (!this.isUncoveredAt(p.x, p.y + 1, visibleMask)) dirs |= D.S;
		if (!this.isUncoveredAt(p.x + 1, p.y, visibleMask)) dirs |= D.E;
		if (dirs !== D.O && !this.drawFogCellByDirection(sp, dirs, TRANSPARENT_FOG)) {
			this.fillFog(sp, 1, TRANSPARENT_FOG);
		}
		if (this.videoCanRenderGeometry) {
			let smoothDirs = D.O;
			if (!this.isUncoveredAt(p.x - 1, p.y - 1, visibleMask)) smoothDirs |= D.NW;
			if (!this.isUncoveredAt(p.x + 1, p.y - 1, visibleMask)) smoothDirs |= D.NE;
			if (smoothDirs !== D.O) this.drawFogSmoothing(sp, smoothDirs, TRANSPARENT_FOG, dirs);
			smoothDirs = D.O;
			if (!this.isUncoveredAt(p.x - 1, p.y + 1, visibleMask)) smoothDirs |= D.SW;
			if (!this.isUncoveredAt(p.x + 1, p.y + 1, visibleMask)) smoothDirs |= D.SE;
			if (smoothDirs !== D.O) this.drawFogSmoothing(sp, smoothDirs, TRANSPARENT_FOG, dirs);
		}
	}

	/** DrawExploredCell (FogRenderer.cpp:118–150) — edge/corner shroud direction from
	 * the explored mask; blended BAM/geometry border + smoothing, else opaque fill. */
	drawExploredCell(p, exploredMask) {
		// the IsExplored lambda (FogRenderer.cpp:120–122), inlined: no closure per cell
		const sp = this.cellToScreen(p.x, p.y);
		const D = FogDirection;
		let dirs = this.isUncoveredAt(p.x, p.y - 1, exploredMask) ? D.O : D.N;
		if (!this.isUncoveredAt(p.x - 1, p.y, exploredMask)) dirs |= D.W;
		if (!this.isUncoveredAt(p.x, p.y + 1, exploredMask)) dirs |= D.S;
		if (!this.isUncoveredAt(p.x + 1, p.y, exploredMask)) dirs |= D.E;
		if (dirs !== D.O && !this.drawFogCellByDirection(sp, dirs, BlitFlags.BLENDED)) {
			this.fillFog(sp, 1, OPAQUE_FOG);
		}
		if (this.videoCanRenderGeometry) {
			dirs = D.O;
			if (!this.isUncoveredAt(p.x - 1, p.y - 1, exploredMask)) dirs |= D.NW;
			if (!this.isUncoveredAt(p.x + 1, p.y - 1, exploredMask)) dirs |= D.NE;
			if (dirs !== D.O) this.drawFogSmoothing(sp, dirs, OPAQUE_FOG, D.O);
			dirs = D.O;
			if (!this.isUncoveredAt(p.x - 1, p.y + 1, exploredMask)) dirs |= D.SW;
			if (!this.isUncoveredAt(p.x + 1, p.y + 1, exploredMask)) dirs |= D.SE;
			if (dirs !== D.O) this.drawFogSmoothing(sp, dirs, OPAQUE_FOG, D.O);
		}
	}

	/** DrawVPBorders (FogRenderer.cpp:343–387) — verified, unit-tested (r1829-fog-borders.test.js). */
	drawVPBorders() {
		const { vp, mapSize, p0 } = this;
		const needsBorder = vp.y < 0 || vp.y + vp.h > mapSize.h || vp.x < 0 || vp.x + vp.w > mapSize.w;
		if (!needsBorder) return;
		if (!this.videoDriver) {
			// Port addition (rule 12): missing video seam logs and skips the upstream border raster (FogRenderer.cpp:343–387).
			log(
				LogLevel.WARNING,
				"FogRenderer",
				"Cannot draw viewport borders: no video driver injected",
			);
			return;
		}
		const FUZZ_AMT = 8;
		if (vp.y < 0) {
			const r = new Region(0, 0, vp.w, -vp.y);
			this.videoDriver.drawRect(r, ColorBlack, true);
			r.y += r.h;
			r.h = FUZZ_AMT;
			for (let x = r.x + p0.x; x < r.w; x += CELL_SIZE) {
				this.drawVPBorder(new Point(x, r.y), FogDirection.N, r, BAM_FLAGS[FogDirection.N]);
			}
		}

		if (vp.y + vp.h > mapSize.h) {
			const r = new Region(0, mapSize.h - vp.y, vp.w, vp.y + vp.h - mapSize.h);
			this.videoDriver.drawRect(r, ColorBlack, true);
			r.y -= FUZZ_AMT;
			r.h = FUZZ_AMT;
			for (let x = r.x + p0.x; x < r.w; x += CELL_SIZE) {
				this.drawVPBorder(new Point(x, r.y), FogDirection.S, r, BAM_FLAGS[FogDirection.S]);
			}
		}

		if (vp.x < 0) {
			const r = new Region(0, Math.max(0, -vp.y), -vp.x, mapSize.h);
			this.videoDriver.drawRect(r, ColorBlack, true);
			r.x += r.w;
			r.w = FUZZ_AMT;
			for (let y = r.y + p0.y; y < r.h; y += CELL_SIZE) {
				this.drawVPBorder(new Point(r.x, y), FogDirection.W, r, BAM_FLAGS[FogDirection.W]);
			}
		}

		if (vp.x + vp.w > mapSize.w) {
			const r = new Region(
				mapSize.w - vp.x,
				Math.max(0, -vp.y),
				vp.x + vp.w - mapSize.w,
				mapSize.h,
			);
			this.videoDriver.drawRect(r, ColorBlack, true);
			r.x -= FUZZ_AMT;
			r.w = FUZZ_AMT;
			for (let y = r.y + p0.y; y < r.h; y += CELL_SIZE) {
				this.drawVPBorder(new Point(r.x, y), FogDirection.E, r, BAM_FLAGS[FogDirection.E]);
			}
		}
	}

	/** DrawFogCellBAM (FogRenderer.cpp:186–189). */
	drawFogCellBAM(p, direction, flags) {
		const spr = this.fogSprites?.[direction];
		const f = flags | BAM_FLAGS[direction];
		// Port addition (rule 12): a missing BAM sprite or blit seam logs and skips the upstream raster (FogRenderer.cpp:186–189).
		if (!spr || !(this.videoDriver || this.services.blitGameSprite)) {
			log(
				LogLevel.WARNING,
				"FogRenderer",
				"Cannot draw fog BAM cell: sprite or blit service missing",
				{
					direction,
				},
			);
			return false;
		}
		if (this.videoDriver) this.videoDriver.blitGameSprite(spr, p, f);
		else this.services.blitGameSprite(spr, p, f);
		return true;
	}

	/** DrawFogCellByDirection (FogRenderer.cpp:280–289) — geometry takes any direction set; else the BAM pairs. Port addition (rule 12): with neither renderer it logs and returns false so the caller fills. — verified, unit-tested (fog-vertices.test.js). */
	drawFogCellByDirection(p, direction, flags) {
		if (this.videoCanRenderGeometry) {
			// accepts any adjacent-direction setup in one call (FogRenderer.cpp:282–285)
			this.drawFogCellVertices(p, direction, flags);
			return true;
		}
		// no fog BAM / blit service loaded -> let the caller fill the cell instead
		if (!this.fogSprites?.length || !(this.videoDriver || this.services?.blitGameSprite)) {
			// Port addition (rule 12): unavailable BAM/geometry host paths log and request the canonical fill fallback (FogRenderer.cpp:280–289).
			log(
				LogLevel.WARNING,
				"FogRenderer",
				"Cannot draw directional fog cell: no renderer available",
				{
					direction,
				},
			);
			return false;
		}
		return this.drawFogCellByDirectionBAMs(p, direction, flags);
	}

	/** DrawFogCellByDirectionBAMs (FogRenderer.cpp:291–332) — single edges/corners and the six opposite pairs blit; anything else is filled by the caller. — verified, unit-tested (fog-vertices.test.js). */
	drawFogCellByDirectionBAMs(p, direction, flags) {
		const D = FogDirection;
		switch (direction & 0xf) {
			case D.N:
			case D.W:
			case D.NW:
			case D.S:
			case D.SW:
			case D.E:
			case D.NE:
			case D.SE:
				this.drawFogCellBAM(p, direction, flags);
				return true;
			case D.N | D.S:
				this.drawFogCellBAM(p, D.N, flags);
				this.drawFogCellBAM(p, D.S, flags);
				return true;
			case D.NW | D.SW:
				this.drawFogCellBAM(p, D.NW, flags);
				this.drawFogCellBAM(p, D.SW, flags);
				return true;
			case D.W | D.E:
				this.drawFogCellBAM(p, D.W, flags);
				this.drawFogCellBAM(p, D.E, flags);
				return true;
			case D.NW | D.NE:
				this.drawFogCellBAM(p, D.NW, flags);
				this.drawFogCellBAM(p, D.NE, flags);
				return true;
			case D.NE | D.SE:
				this.drawFogCellBAM(p, D.NE, flags);
				this.drawFogCellBAM(p, D.SE, flags);
				return true;
			case D.SW | D.SE:
				this.drawFogCellBAM(p, D.SW, flags);
				this.drawFogCellBAM(p, D.SE, flags);
				return true;
			default: // a fully surrounded tile is filled
				return false;
		}
	}

	renderFogGeometry() {
		// FogRenderer.cpp:231,277: geometry is sent through the same VideoDriver
		// whose CanDrawRawGeometry result selects this path.
		if (typeof this.videoDriver?.drawRawGeometry !== "function") {
			log(LogLevel.WARNING, "FogRenderer", "Cannot draw fog geometry: video driver method missing");
			return false;
		}
		this.videoDriver.drawRawGeometry(this.fogVertices, this.fogColors, BlitFlags.BLENDED);
		return true;
	}

	/** DrawFogCellVertices (FogRenderer.cpp:191–232) — per-side fill bits, center vertices halved along a single edge, HALFTRANS halves the base alpha. — verified, unit-tested (fog-vertices.test.js). */
	drawFogCellVertices(p, direction, flags) {
		this.setFogVerticesByOrigin(p);
		this.fogColors ??= Array.from({ length: 12 }, () => new Color(0, 0, 0, 255));
		const halvingBits = 1 | (1 << 3) | (1 << 6) | (1 << 9);
		let fillBits = halvingBits;
		const D = FogDirection;
		if ((direction & D.N) !== D.O) fillBits |= (3 << 1) | (1 << 4) | (1 << 11);
		if ((direction & D.S) !== D.O) fillBits |= (3 << 7) | (1 << 5) | (1 << 10);
		if ((direction & D.E) !== D.O) fillBits |= (3 << 4) | (1 << 2) | (1 << 7);
		if ((direction & D.W) !== D.O) fillBits |= (3 << 10) | (1 << 1) | (1 << 8);
		// Port deviation (rule 25; FOGTEETH-1): upstream means to halve the centre too, "as it would be too dark", but starts
		// fillBits with the centre bits, so it never does (FogRenderer.cpp:196–226) and a straight edge gets a tooth in each
		// cell. Along one edge the centre lies halfway down the slope; at a corner it lies on the dark diagonal.
		const edges = direction & 0xf;
		const oneEdge = edges !== 0 && (edges & (edges - 1)) === 0;
		const baseAlpha = flags & BlitFlags.HALFTRANS ? 128 : 255; // baseColor is black
		for (let i = 0; i < this.fogColors.length; i++) {
			// FogRenderer.cpp:218 `fogColors[i] = baseColor` copies into the vector's slot
			const c = this.fogColors[i];
			c.r = 0;
			c.g = 0;
			c.b = 0;
			c.a = baseAlpha;
			if ((fillBits & (1 << i)) === 0) {
				c.a = 0;
			} else if (oneEdge && halvingBits & (1 << i)) {
				c.a = Math.floor(baseAlpha / 2);
			}
		}
		return this.renderFogGeometry();
	}

	/** DrawFogSmoothing (FogRenderer.cpp:234–278) — darken only the corner pairs not already covered by the adjacent pass. — verified, unit-tested (fog-vertices.test.js). */
	drawFogSmoothing(p, direction, flags, adjacentDir) {
		this.setFogVerticesByOrigin(p);
		this.fogColors ??= Array.from({ length: 12 }, () => new Color(0, 0, 0, 255));
		let fillBits = 0;
		const D = FogDirection;
		// adjacentDir checks whether corners were used in the last edge-adjacent pass,
		// preventing over-blending when a cell has one edge and one corner cover
		if ((direction & D.NW) === D.NW && !(adjacentDir & D.NW)) fillBits |= (1 << 1) | (1 << 11);
		if ((direction & D.NE) === D.NE && !(adjacentDir & D.NE)) fillBits |= (1 << 2) | (1 << 4);
		if ((direction & D.SE) === D.SE && !(adjacentDir & D.SE)) fillBits |= (1 << 5) | (1 << 7);
		if ((direction & D.SW) === D.SW && !(adjacentDir & D.SW)) fillBits |= (1 << 8) | (1 << 10);
		const baseAlpha = flags & BlitFlags.HALFTRANS ? 128 : 255; // baseColor is black
		for (let i = 0; i < this.fogColors.length; i++) {
			// FogRenderer.cpp:270 copies baseColor into the vector's slot
			const c = this.fogColors[i];
			c.r = 0;
			c.g = 0;
			c.b = 0;
			c.a = (fillBits & (1 << i)) === 0 ? 0 : baseAlpha;
		}
		return this.renderFogGeometry();
	}

	/** DrawVPBorder (FogRenderer.cpp:334–341) — opaque geometry cell, or the clipped direction sprite. — verified, unit-tested (fog-vertices.test.js). */
	drawVPBorder(p, direction, r, flags) {
		if (this.videoCanRenderGeometry) {
			this.drawFogCellVertices(p, direction, OPAQUE_FOG);
			return;
		}
		const spr = this.fogSprites?.[direction];
		// Port addition (rule 12): a missing viewport-border BAM/blit seam logs and skips the upstream raster (FogRenderer.cpp:334–341).
		if (!spr || !(this.videoDriver || this.services.blitSprite)) {
			log(
				LogLevel.WARNING,
				"FogRenderer",
				"Cannot draw fog viewport border: sprite or blit service missing",
				{
					direction,
				},
			);
			return;
		}
		if (this.videoDriver) this.videoDriver.blitSprite(spr, p, r, flags);
		else this.services.blitSprite(spr, p, r, flags);
	}

	/** LoadFogSprites (FogRenderer.cpp:17–35) — fogowar frames 0/1/2 as N/W/NW, the rest mirrored. — verified, unit-tested (fog-bam.test.js). */
	loadFogSprites() {
		const getResource = this.services.getFactoryResource;
		// Port addition (rule 12): an unavailable BAM factory logs and yields no sprites instead of dereferencing the upstream resource (FogRenderer.cpp:17–35).
		if (!getResource) {
			log(LogLevel.WARNING, "FogRenderer", "Cannot load fog sprites: BAM factory service missing");
			return [];
		}
		// GetFactoryResourceAs<AnimationFactory>("fogowar", IE_BAM_CLASS_ID, silent) (:19)
		const anim = getResource.call(this.services, "fogowar", SClassID.IE_BAM_CLASS_ID, true);
		if (!anim) {
			log(LogLevel.WARNING, "FogRenderer", "Cannot load fog sprites: fogowar BAM missing");
			return [];
		}
		const sprites = [];
		sprites[FogDirection.N] = anim.getFrame?.(0, 0); // horizontal edge
		sprites[FogDirection.W] = anim.getFrame?.(1, 0); // vertical edge
		sprites[FogDirection.NW] = anim.getFrame?.(2, 0); // corner
		sprites[FogDirection.S] = sprites[FogDirection.N];
		sprites[FogDirection.SW] = sprites[FogDirection.NW];
		sprites[FogDirection.E] = sprites[FogDirection.W];
		sprites[FogDirection.NE] = sprites[FogDirection.NW];
		sprites[FogDirection.SE] = sprites[FogDirection.NE];
		return sprites;
	}

	/** SetFogVerticesByOrigin (FogRenderer.cpp:402–428) — four-triangle fan around the cell center. — verified, unit-tested (fog-vertices.test.js). */
	setFogVerticesByOrigin(p) {
		this.fogVertices ??= new Array(24);
		const v = this.fogVertices;
		// triangle fan of 4: center
		v[0] = v[6] = v[12] = v[18] = p.x + CELL_SIZE / 2;
		v[1] = v[7] = v[13] = v[19] = p.y + CELL_SIZE / 2;
		// top (l, r)
		v[2] = p.x;
		v[3] = p.y;
		v[4] = p.x + CELL_SIZE;
		v[5] = p.y;
		// right (t, b)
		v[8] = p.x + CELL_SIZE;
		v[9] = p.y;
		v[10] = p.x + CELL_SIZE;
		v[11] = p.y + CELL_SIZE;
		// bottom (r, l)
		v[14] = p.x + CELL_SIZE;
		v[15] = p.y + CELL_SIZE;
		v[16] = p.x;
		v[17] = p.y + CELL_SIZE;
		// left (b, t)
		v[20] = p.x;
		v[21] = p.y + CELL_SIZE;
		v[22] = p.x;
		v[23] = p.y;
	}
}
