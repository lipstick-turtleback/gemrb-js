// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileOverlay.cpp core/TileOverlay.h
// Purpose: TileOverlay implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/TileOverlay.h + TileOverlay.cpp
// (round 387, wave 6). A grid of Tiles (64px each) drawn over the area, with
// overlay masks (water etc.) blended on top. Draw computes the visible tile
// range from the viewport and blits each tile's current frame, then the
// overlay layers selected by the tile's om mask.
//
// Deviations: the VideoDriver (BlitGameSprite), the Game global tint and
// core->HasFeature are injected via options; the raster is the host's.

import { GFFlags } from "./globals.js";
import { Point } from "./Region.js";
import { Color } from "./RGBAColor.js";
import { BlitFlags } from "./Sprite2D.js";
import { VideoDriver } from "./Video/Video.js";

/** TileOverlay (TileOverlay.h:14–39). */
export class TileOverlay {
	constructor(size, options = {}) {
		this.size = size; // TileOverlay.h:16
		this.tiles = []; // TileOverlay.h:17
		this._videoDriver = options.videoDriver ?? null;
		this.game = options.game ?? null;
		this.hasFeature = options.hasFeature ?? (() => false);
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
		// :20–23 — the visible tile range (64px tiles).
		const sx = Math.max(Math.trunc(viewport.x / 64), 0);
		const sy = Math.max(Math.trunc(viewport.y / 64), 0);
		const dx = Math.trunc((Math.max(viewport.x, 0) + viewport.w + 63) / 64);
		const dy = Math.trunc((Math.max(viewport.y, 0) + viewport.h + 63) / 64);

		const globalTint = this.game?.getGlobalTint() ?? null; // :27 (the method is called unconditionally, W15-10)
		let blitFlags = flags;
		if (globalTint) blitFlags |= BlitFlags.COLOR_MOD;
		const tintcol = globalTint ?? new Color();

		for (let y = sy; y < dy && y < this.size.h; y++) {
			for (let x = sx; x < dx && x < this.size.w; x++) {
				const tile = this.tiles[y * this.size.w + x];
				const anim = tile.getAnimation(); // :35 — door tiles if any
				const p = new Point(x * 64 - viewport.x, y * 64 - viewport.y); // :39
				this.videoDriver?.blitGameSprite(anim.nextFrame(), p, blitFlags, tintcol);

				if (!tile.om || tile.tileIndex) continue; // :42

				let mask = 2; // :45
				for (let z = 1; z < overlays.length; z++) {
					this.drawOverlay(tile, overlays[z], mask, p, tintcol, blitFlags);
					mask <<= 1;
				}
			}
		}
	}

	/** DrawOverlay (TileOverlay.cpp:63–96). */
	drawOverlay(tile, overlay, mask, p, tintCol, flags) {
		if (!overlay || overlay.tiles.length === 0) return;
		const ovTile = overlay.tiles[0]; // :64 — only 1x1 tiles now
		if (!(tile.om & mask)) return;

		// :68 — half transparent except for BG1.
		const layered = this.hasFeature(GFFlags.LAYERED_WATER_TILES);
		const transFlag = layered ? BlitFlags.HALFTRANS : BlitFlags.NONE;
		this.videoDriver?.blitGameSprite(
			ovTile.getAnimation(0).nextFrame(),
			p,
			flags | transFlag,
			tintCol,
		);

		if (layered) {
			const anim1 = tile.getAnimation(1); // :78
			if (anim1) {
				this.videoDriver?.blitGameSprite(anim1.nextFrame(), p, flags | BlitFlags.BLENDED, tintCol);
			}
		} else {
			// :85 — BG1 blends the terrain tile itself.
			this.videoDriver?.blitGameSprite(
				tile.getAnimation(0).nextFrame(),
				p,
				flags | BlitFlags.BLENDED,
				tintCol,
			);
		}
	}
}
