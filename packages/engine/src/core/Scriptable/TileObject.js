// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/TileObject.cpp core/Scriptable/TileObject.h
// Purpose: TileObject implementation for world entities and their state.
// Readiness: 100% (verified)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Scriptable/TileObject.h + TileObject.cpp
// (round 377, wave 2).
//
// A tiled map object (the upstream comment notes these are "most closer to a
// door and probably obsoleted by it"). It owns two tile-index arrays — the
// tiles shown when open and when closed. GemRB free()s the previous array on
// each Set*Tiles call; JS garbage-collects the replaced array, so the port is
// a plain assignment. The arrays are unsigned-short tile indices.

/** TileObject (TileObject.h:18–33). */
export class TileObject {
	constructor() {
		this.name = ""; // TileObject.h:26 (ieVariable)
		this.tileset = ""; // TileObject.h:27 (ResRef — "or wed door ID?")
		this.flags = 0; // TileObject.h:28
		this.openTiles = null; // TileObject.h:29
		this.openCount = 0; // TileObject.h:30
		this.closedTiles = null; // TileObject.h:31
		this.closedCount = 0; // TileObject.h:32
	}

	/** SetOpenTiles (TileObject.cpp:19–26) — replace the open tile indices. */
	setOpenTiles(tiles, count) {
		this.openTiles = tiles;
		this.openCount = count;
	}

	/** SetClosedTiles (TileObject.cpp:28–35) — replace the closed tile indices. */
	setClosedTiles(tiles, count) {
		this.closedTiles = tiles;
		this.closedCount = count;
	}
}
