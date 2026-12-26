// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileOverlay.cpp core/TileOverlay.h
// Purpose: TileOverlay implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/TileOverlay.h + TileOverlay.cpp
// (round 387, wave 6). A grid of Tiles (64px each) drawn over the area, with
// overlay masks (water etc.) blended on top. Draw computes the visible tile
// range from the viewport and blits each tile's current frame, then the
// overlay layers selected by the tile's om mask.
//
// Deviations: the VideoDriver (BlitGameSprite), the Game global tint and
// core->HasFeature are injected via options; the raster is the host's.

// Interface::HasFeature (Interface.cpp:1397–1400) — the canonical store, the default for an unset seam (UE-UA-5)
import { hasFeature as coreHasFeature, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { VideoDriver } from "./Video/Video.js";

/** TileOverlay (TileOverlay.h:16–36). */
export class TileOverlay {
	constructor(size, options = {}) {
		this.size = size; // TileOverlay.h:16
		this.tiles = []; // TileOverlay.h:17
		this._videoDriver = options.videoDriver ?? null;
		this.game = options.game ?? null;
		this.hasFeature = options.hasFeature ?? coreHasFeature;
	}

	/** The video driver: an injected one (tests), else the engine-wide VideoDriver (Video.h:206). */
	get videoDriver() {
		return this._videoDriver ?? VideoDriver;
	}

	set videoDriver(v) {
		this._videoDriver = v;
	}

	/** AddTile (TileOverlay.cpp:16–19). */
	addTile(tile) {
		this.tiles.push(tile);
	}

	/** Draw (TileOverlay.cpp:21–60). */
	draw(viewport, overlays, flags) {
		// :23–27 — the visible tile range (64px tiles).
		const sx = Math.max(Math.trunc(viewport.x / 64), 0);
		const sy = Math.max(Math.trunc(viewport.y / 64), 0);
		const dx = Math.trunc((Math.max(viewport.x, 0) + viewport.w + 63) / 64);
		const dy = Math.trunc((Math.max(viewport.y, 0) + viewport.h + 63) / 64);

		const globalTint = this.game?.getGlobalTint() ?? null; // :29–35 (the method is called unconditionally, W15-10)
		let blitFlags = flags;
		if (globalTint) blitFlags |= BlitFlags.COLOR_MOD;
		const tintcol = globalTint ?? new Color();
		// `Point p` is a stack value per tile (:46): one Point refilled per tile, which every
		// blit below reads and none keeps (ALC-5 A5-6).
		const p = new Point(0, 0);

		for (let y = sy; y < dy && y < this.size.h; y++) {
			for (let x = sx; x < dx && x < this.size.w; x++) {
				const tile = this.tiles[y * this.size.w + x];
				const anim = tile.getAnimation(); // :41–42 — door tiles if any
				p.x = x * 64 - viewport.x; // :46
				p.y = y * 64 - viewport.y;
				const frame = anim.nextFrame();

				// Port deviation (owner directive 2026-12-12, WATER-1): EE water cells are
				// composed, not stacked (see eeWaterCell / drawEEWaterOverlay).
				if (tile.om && !tile.tileIndex && this.eeWaterCell(tile, frame)) {
					let drew = false;
					let eeMask = 2;
					for (let z = 1; z < overlays.length; z++) {
						if (
							this.drawEEWaterOverlay(
								tile,
								overlays[z],
								eeMask,
								p,
								frame,
								tintcol,
								blitFlags,
								!drew,
							)
						) {
							drew = true;
						}
						eeMask <<= 1;
					}
					if (!drew) this.videoDriver?.blitGameSprite(frame, p, blitFlags, tintcol);
					continue;
				}

				this.videoDriver?.blitGameSprite(frame, p, blitFlags, tintcol);

				if (!tile.om || tile.tileIndex) continue; // :49

				let mask = 2; // :53
				for (let z = 1; z < overlays.length; z++) {
					this.drawOverlay(tile, overlays[z], mask, p, tintcol, blitFlags);
					mask <<= 1;
				}
			}
		}
	}

	/**
	 * Port deviation (owner directive 2026-12-12, WATER-1; not in GemRB): an EE (PVRZ)
	 * layered-water cell. BG2:EE swaps the roles of a water cell's two tiles: the primary
	 * is the terrain with transparent holes where the water shows, and the secondary is
	 * opaque only inside those holes. Upstream's DrawOverlay order (primary, water at
	 * HALFTRANS over the whole square, secondary BLENDED) was made for classic paletted
	 * tiles, where the secondary is the terrain mask; on EE data it leaves water over the
	 * terrain as 64-pixel squares. Classic tiles are 8-bit, so `Bpp > 1` picks EE data.
	 * @returns {boolean}
	 */
	eeWaterCell(tile, frame) {
		return (
			(frame?.format?.Bpp ?? 1) > 1 &&
			Boolean(tile.getAnimation(1)) &&
			this.hasFeature(GFFlags.LAYERED_WATER_TILES)
		);
	}

	/**
	 * Port deviation (WATER-1): compose one EE water cell the way NearInfinity's
	 * TilesetRenderer.drawTileBlended does per pixel. Where the primary is opaque, only the
	 * terrain shows. Where both tiles are transparent, the water shows. Where the secondary
	 * is opaque, it blends half and half with the water. As draw calls: the water
	 * (opaque on the first overlay, half over earlier passes), then the secondary at half
	 * alpha, then the primary blended over everything.
	 * @returns {boolean} whether this overlay applied to the cell
	 */
	drawEEWaterOverlay(tile, overlay, mask, p, primary, tintCol, flags, first) {
		if (!overlay || overlay.tiles.length === 0) return false;
		if (!(tile.om & mask)) return false;
		const water = overlay.tiles[0].getAnimation(0).nextFrame();
		const waterFlags = first ? flags : flags | BlitFlags.BLENDED | BlitFlags.HALFTRANS;
		this.videoDriver?.blitGameSprite(water, p, waterFlags, tintCol);
		const secondary = tile.getAnimation(1).nextFrame();
		this.videoDriver?.blitGameSprite(
			secondary,
			p,
			flags | BlitFlags.BLENDED | BlitFlags.HALFTRANS,
			tintCol,
		);
		this.videoDriver?.blitGameSprite(primary, p, flags | BlitFlags.BLENDED, tintCol);
		return true;
	}

	/** DrawOverlay (TileOverlay.cpp:63–93). */
	drawOverlay(tile, overlay, mask, p, tintCol, flags) {
		if (!overlay || overlay.tiles.length === 0) return;
		const ovTile = overlay.tiles[0]; // :69 — only 1x1 tiles now
		if (!(tile.om & mask)) return;

		// :75 — half transparent except for BG1.
		const layered = this.hasFeature(GFFlags.LAYERED_WATER_TILES);
		const transFlag = layered ? BlitFlags.HALFTRANS : BlitFlags.NONE;
		this.videoDriver?.blitGameSprite(
			ovTile.getAnimation(0).nextFrame(),
			p,
			flags | transFlag,
			tintCol,
		);

		if (layered) {
			const anim1 = tile.getAnimation(1); // :82
			if (anim1) {
				this.videoDriver?.blitGameSprite(anim1.nextFrame(), p, flags | BlitFlags.BLENDED, tintCol);
			}
		} else {
			// :90 — BG1 blends the terrain tile itself.
			this.videoDriver?.blitGameSprite(
				tile.getAnimation(0).nextFrame(),
				p,
				flags | BlitFlags.BLENDED,
				tintCol,
			);
		}
	}
}
