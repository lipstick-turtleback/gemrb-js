// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SpriteSheet.h
// Purpose: SpriteSheet declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/SpriteSheet.h (round 387, wave 6).
//
// A sprite atlas: maps keys to sub-regions of a sheet sprite. MapSheetSegment
// clips a region to the sheet bounds and caches it; Draw blits a cached
// segment. The C++ template KeyType becomes a JS Map key.
//
// Deviation: the VideoDriver (BlitSprite) is injected via options; the raster
// is the host's.

import { Region } from "@gemrb-js/formats/core/Region.js";
import { VideoDriver } from "./Video/Video.js";

// SpriteSheet.h:48 — the null region returned for an invalid/occupied segment.
const NULL_REGION = new Region(0, 0, -1, -1);

/** SpriteSheet (SpriteSheet.h:18). */
export class SpriteSheet {
	constructor(sheet = null, options = {}) {
		this.Sheet = sheet; // SpriteSheet.h:21
		this.RegionMap = new Map(); // SpriteSheet.h:18
		this.SheetRegion = sheet ? sheet.Frame : new Region(); // SpriteSheet.h:16, :26
		this._videoDriver = options.videoDriver ?? null;
	}

	/** The video driver: an injected one (tests), else the engine-wide VideoDriver (Video.h:206). */
	get videoDriver() {
		return this._videoDriver ?? VideoDriver;
	}

	set videoDriver(v) {
		this._videoDriver = v;
	}

	/** operator[] (SpriteSheet.h:33–36) — default-inserts an empty Region. */
	get(key) {
		if (!this.RegionMap.has(key)) this.RegionMap.set(key, new Region());
		return this.RegionMap.get(key);
	}

	/** MapSheetSegment (SpriteSheet.h:43–55) — clip to the sheet, cache once. */
	mapSheetSegment(key, rgn) {
		const intersection = rgn.intersect(this.SheetRegion);
		if (!intersection.size.isInvalid()) {
			// :43 — emplace inserts only if the key is absent.
			if (!this.RegionMap.has(key)) {
				this.RegionMap.set(key, intersection);
				return this.RegionMap.get(key);
			}
		}
		return NULL_REGION;
	}

	/** Draw (SpriteSheet.h:57–64) — the Region,Region BlitSprite overload. */
	draw(key, dest, flags, tint) {
		const i = this.RegionMap.get(key);
		if (i !== undefined) {
			this.videoDriver?.blitSpriteRegion(this.Sheet, i, dest, flags, tint);
		}
	}
}
