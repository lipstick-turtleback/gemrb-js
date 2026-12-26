// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileProps.cpp core/TileProps.h
// Purpose: TileProps implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Search-map storage and actor footprint painting (TileProps.h / TileProps.cpp).

import { plotCircle } from "@gemrb-js/formats/core/Geometry.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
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

const SEARCH_MAP_MASK = 0xff000000;
const MATERIAL_MAP_MASK = 0x00ff0000;
const HEIGHT_MAP_MASK = 0x0000ff00;
const LIGHT_MAP_MASK = 0x000000ff;
const SEARCH_MAP_SHIFT = 24;
const MATERIAL_MAP_SHIFT = 16;
const HEIGHT_MAP_SHIFT = 8;
const LIGHT_MAP_SHIFT = 0;

/** PixelFormat (TileProps.cpp:20–25) — verified, unit-tested (batch64-tileprops.test.js). */
function makePixelFormat() {
	const format = new PixelFormat(4);
	format.Rshift = SEARCH_MAP_SHIFT;
	format.Gshift = MATERIAL_MAP_SHIFT;
	format.Bshift = HEIGHT_MAP_SHIFT;
	format.Ashift = LIGHT_MAP_SHIFT;
	format.Rmask = SEARCH_MAP_MASK;
	format.Gmask = MATERIAL_MAP_MASK;
	format.Bmask = HEIGHT_MAP_MASK;
	format.Amask = LIGHT_MAP_MASK;
	format.Depth = 32;
	return format;
}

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
	/** TileProps (TileProps.cpp:27–42) — verified, unit-tested (batch64-tileprops.test.js). */
	constructor(props) {
		this.propPtr = null; // TileProps.h:48
		this.size = new Size(); // TileProps.h:49
		this.propImage = null; // TileProps.h:50
		// Port addition: upstream keeps the lightmap palette on the prop IMAGE
		// (`fmt.palette = lightmap->GetPalette()`, AREImporter.cpp:224) and QueryLighting
		// reads it back through propImage->GetPalette() (:115–121). The port's importer
		// packs the same channels into a bare buffer instead of a sprite
		// (AREImporter.makeTileProps), so the palette travels on the props themselves —
		// without it every LIGHTING lookup resolved to Color() and COLOR_MOD painted
		// actors, piles, projectiles and area animations solid black.
		this.propPalette = null;
		if (props === undefined) return;
		// TileProps(Holder<Sprite2D>) is the only ctor upstream has (TileProps.h:76): the
		// packed 32-bit prop image IS the storage, there is no decoded terrain object.
		if (props && typeof props.lockSprite === "function") {
			this.#initSprite(props);
			return;
		}
		Log(LogLevel.WARNING, "TileProps", "Invalid TileProps source: {}", props);
	}

	/** PixelFormat (TileProps.cpp:20–25) — verified, unit-tested (batch64-tileprops.test.js). */
	static pixelFormat = makePixelFormat();
	static searchMapMask = SEARCH_MAP_MASK;
	static materialMapMask = MATERIAL_MAP_MASK;
	static heightMapMask = HEIGHT_MAP_MASK;
	static lightMapMask = LIGHT_MAP_MASK;
	static searchMapShift = SEARCH_MAP_SHIFT;
	static materialMapShift = MATERIAL_MAP_SHIFT;
	static heightMapShift = HEIGHT_MAP_SHIFT;
	static lightMapShift = LIGHT_MAP_SHIFT;
	static defaultSearchMap = IMPASSABLE;
	static defaultMaterial = 0;
	static defaultElevation = 128;
	static defaultLighting = 0;

	#initSprite(props) {
		this.propImage = props;
		const pixels = props.lockSprite();
		const frameSize = props.Frame?.size;
		this.size = new Size(frameSize?.w ?? 0, frameSize?.h ?? 0);
		// TODO(unverified): TileProps.cpp:33–34 — C++ asserts abort on malformed Bpp/pitch; JS logs and refuses the buffer.
		if (props.format?.Bpp !== 4 || props.getPitch?.() !== this.size.w * 4) {
			Log(
				LogLevel.ERROR,
				"TileProps",
				"Sprite storage must be 32-bit and tightly pitched: {}",
				this.size,
			);
			return;
		}
		if (this.size.isInvalid()) return;
		const area = this.size.area();
		let view = null;
		if (pixels instanceof Uint32Array && pixels.length >= area) {
			view = pixels.subarray(0, area);
		} else if (pixels instanceof ArrayBuffer && pixels.byteLength >= area * 4) {
			view = new Uint32Array(pixels, 0, area);
		} else if (ArrayBuffer.isView(pixels) && pixels.byteLength >= area * 4) {
			if (pixels.byteOffset % 4 === 0) {
				view = new Uint32Array(pixels.buffer, pixels.byteOffset, area);
			}
		}
		if (!view) {
			Log(
				LogLevel.ERROR,
				"TileProps",
				"Sprite pixel buffer is not aligned uint32 storage: {}",
				this.size,
			);
			return;
		}
		this.propPtr = view;
	}

	/** GetPropPtr (TileProps.h:89–91) — verified, unit-tested (r1669-wave10-world6-tileprops.test.js). */
	getPropPtr() {
		return this.propPtr;
	}

	/** GetSize (TileProps.cpp:37–40). */
	getSize() {
		return this.size;
	}

	/** QueryTileProp (TileProps.cpp:69–95) — read one packed channel. */
	queryTileProp(point, prop) {
		if (!this.size.pointInside(point) || !this.propPtr) {
			switch (prop) {
				case TileProperty.SEARCH_MAP:
					return TileProps.defaultSearchMap;
				case TileProperty.MATERIAL:
					return TileProps.defaultMaterial;
				case TileProperty.ELEVATION:
					return TileProps.defaultElevation;
				case TileProperty.LIGHTING:
					return TileProps.defaultLighting;
				default:
					return 0xff; // uint8_t(-1), TileProps.cpp:94
			}
		}
		const pixel = this.propPtr[point.y * this.size.w + point.x];
		switch (prop) {
			case TileProperty.SEARCH_MAP:
				return (pixel & SEARCH_MAP_MASK) >>> SEARCH_MAP_SHIFT;
			case TileProperty.MATERIAL:
				return (pixel & MATERIAL_MAP_MASK) >>> MATERIAL_MAP_SHIFT;
			case TileProperty.ELEVATION:
				return (pixel & HEIGHT_MAP_MASK) >>> HEIGHT_MAP_SHIFT;
			case TileProperty.LIGHTING:
				return pixel & LIGHT_MAP_MASK;
			default:
				return 0xff;
		}
	}

	/** QueryMaterial (TileProps.cpp:97–100) — verified, unit-tested (r1828-tileprops-helpers.test.js). */
	queryMaterial(point) {
		return this.queryTileProp(point, TileProperty.MATERIAL);
	}

	/** QueryElevation (TileProps.cpp:102–111) — greyscale heightmap mapped to -7..+7. */
	queryElevation(point) {
		const val = this.queryTileProp(point, TileProperty.ELEVATION);
		return Math.trunc((val * 14) / 255) - 7;
	}

	/** QueryLighting (TileProps.cpp:113–122) — lightmap index resolved via the palette. */
	queryLighting(point) {
		// QueryLighting resolves the LIGHTING index through the prop image's palette; an
		// owning copy carries the pixels but no image, so it has no palette (TileProps.cpp:115–119).
		// The port's packed props stand in for that image, so their lightmap palette is the
		// second source (port addition — see propPalette above).
		const palette = this.propImage?.getPalette?.() ?? this.propPalette ?? null;
		if (!palette) return new Color();
		const val = this.queryTileProp(point, TileProperty.LIGHTING);
		return palette.getColorAt?.(val) ?? new Color();
	}

	/** SetTileProp (TileProps.cpp:42–67) — write one packed channel. */
	setTileProp(point, prop, val) {
		if (!this.size.pointInside(point) || !this.propPtr) return;
		const idx = point.y * this.size.w + point.x;
		let mask;
		let shift;
		switch (prop) {
			case TileProperty.SEARCH_MAP:
				mask = SEARCH_MAP_MASK;
				shift = SEARCH_MAP_SHIFT;
				break;
			case TileProperty.MATERIAL:
				mask = MATERIAL_MAP_MASK;
				shift = MATERIAL_MAP_SHIFT;
				break;
			case TileProperty.ELEVATION:
				mask = HEIGHT_MAP_MASK;
				shift = HEIGHT_MAP_SHIFT;
				break;
			case TileProperty.LIGHTING:
				mask = LIGHT_MAP_MASK;
				shift = LIGHT_MAP_SHIFT;
				break;
			default:
				return;
		}
		this.propPtr[idx] = ((this.propPtr[idx] & ~mask) | ((val & 0xff) << shift)) >>> 0;
	}

	/** QuerySearchMap (TileProps.h:106–120). */
	querySearchMap(point) {
		if (!this.size.pointInside(point) || !this.propPtr) return TileProps.defaultSearchMap;
		return (this.propPtr[point.y * this.size.w + point.x] & SEARCH_MAP_MASK) >>> SEARCH_MAP_SHIFT;
	}

	/** PaintSearchMap overloads (TileProps.cpp:124–175) — verified, unit-tested (batch64-tileprops.test.js). */
	paintSearchMap(point, blockSize, value) {
		if (value === undefined) {
			this.setTileProp(point, TileProperty.SEARCH_MAP, blockSize);
			return;
		}
		const radius = Math.min(MAX_CIRCLESIZE, Math.max(1, blockSize & 0xffff)) - 1;
		const { w, h } = this.size;
		for (const { y, start, end } of circleSpans(point, radius)) {
			if (y < 0 || y >= h) continue;
			for (let x = Math.max(0, start); x <= Math.min(w - 1, end); x++) {
				const pos = new Point(x, y);
				const flags = this.querySearchMap(pos);
				if (flags & (PASSABLE | TRAVEL)) {
					this.setTileProp(pos, TileProperty.SEARCH_MAP, (flags & ~ACTOR) | value);
				}
			}
		}
	}
}

/** OwningTileProps (TileProps.h:129–157) — verified, unit-tested (batch64-tileprops.test.js). */
export class OwningTileProps extends TileProps {
	constructor() {
		super();
		this.ownedProps = new Uint32Array(0); // TileProps.h:147
	}

	/** CopyFrom (TileProps.cpp:177–180) — verified, unit-tested (batch64-tileprops.test.js). */
	static copyFrom(tileProps) {
		const owned = new OwningTileProps();
		const area = tileProps.size.isInvalid() ? 0 : tileProps.size.area();
		owned.ownedProps = tileProps.propPtr
			? new Uint32Array(tileProps.propPtr.subarray(0, area))
			: new Uint32Array(0);
		if (!tileProps.propPtr && area > 0) {
			Log(LogLevel.ERROR, "TileProps", "CopyFrom source has no pixel buffer: {}", tileProps.size);
		}
		owned.size = new Size(tileProps.size.w, tileProps.size.h);
		// upstream's copy carries the pixels of a sprite-backed props image, not the image
		// (so no palette); the port's packed props drop the lightmap palette the same way.
		owned.propImage = null;
		owned.propPalette = null;
		owned.#rebindPropPtr();
		return owned;
	}

	/** MakeEmpty (TileProps.cpp:182–185) — verified, unit-tested (batch64-tileprops.test.js). */
	static makeEmpty(size) {
		const owned = new OwningTileProps();
		const valid = !size.isInvalid();
		owned.ownedProps = new Uint32Array(valid ? size.area() : 0);
		owned.size = valid ? new Size(size.w, size.h) : new Size();
		// upstream's copy carries the pixels of a sprite-backed props image, not the image
		// (so no palette); the port's packed props drop the lightmap palette the same way.
		owned.propImage = null;
		owned.propPalette = null;
		owned.#rebindPropPtr();
		return owned;
	}

	/** RebindPropPtr (TileProps.h:153–155) — verified, unit-tested (r1828-tileprops-helpers.test.js). */
	#rebindPropPtr() {
		this.propPtr = this.ownedProps.length ? this.ownedProps : null;
	}
}
