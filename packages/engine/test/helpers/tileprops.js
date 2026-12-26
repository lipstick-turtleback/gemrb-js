// SPDX-License-Identifier: GPL-2.0-or-later
// Test helper: build and mutate area terrain the way the engine does.
//
// The packed 32-bit prop image is the only terrain representation (TileProps.h:42–127): the
// ARE importer makes it (MakeTileProps, AREImporter.cpp:192–269) and everything else reads it
// through QueryTileProp/QuerySearchMap or writes single cells through SetTileProp
// (TileProps.cpp:42–67). Tests therefore never hand a map a decoded grid — they pack channels
// with `makeTileProps` and rewrite cells with `fillSearchMap`.

export { makeTileProps } from "../../src/plugins/AREImporter/AREImporter.js";

import { SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { TileProperty } from "../../src/core/TileProps.js";

/**
 * Paint one value into every cell's SEARCH_MAP channel — the upstream loop
 * (`PaintSearchMap(p, value)` per tile, TileProps.cpp:124–131) without the per-cell call.
 * @param {import("../../src/core/TileProps.js").TileProps} tileProps
 * @param {number} value PathMapFlags value
 */
export function fillSearchMap(tileProps, value) {
	const { w, h } = tileProps.size;
	const pos = new SearchmapPoint(0, 0);
	for (let y = 0; y < h; y++) {
		pos.y = y;
		for (let x = 0; x < w; x++) {
			pos.x = x;
			tileProps.setTileProp(pos, TileProperty.SEARCH_MAP, value);
		}
	}
}

/**
 * Unpack the SEARCH_MAP channel of a packed terrain buffer, row-major — the read side of the
 * same representation (`QuerySearchMap`, TileProps.h:106–120).
 * @param {import("../../src/core/TileProps.js").TileProps} tileProps
 * @returns {Uint8Array}
 */
export function readSearchMap(tileProps) {
	const { w, h } = tileProps.size;
	const out = new Uint8Array(w * h);
	const pos = new SearchmapPoint(0, 0);
	for (let y = 0; y < h; y++) {
		pos.y = y;
		for (let x = 0; x < w; x++) {
			pos.x = x;
			out[y * w + x] = tileProps.querySearchMap(pos);
		}
	}
	return out;
}
