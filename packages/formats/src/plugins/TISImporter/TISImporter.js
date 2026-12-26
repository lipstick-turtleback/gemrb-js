// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TISImporter/TISImporter.cpp plugins/TISImporter/TISImporter.h
// Purpose: TISImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): TIS decode folded into this engine plugin ---
// Moved from @grb/core formats/tis.js. Canonical engine Palette (Color-array); the
// AR1700 green-screen fixup mutates palette.colors instead of a flat rgba buffer.

import { ANI_DEFAULT_FRAMERATE, Animation } from "../../core/Animation.js";
import { BinaryFormatError, UnsupportedFormatError } from "../../core/errors.js";
import { GFFlags } from "../../core/globals.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { applyPalette, Palette } from "../../core/Palette.js";
import { Region } from "../../core/Region.js";
import { Sprite2D } from "../../core/Sprite2D.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { Tile } from "../../core/Tile.js";
import { PixelFormat } from "../../core/Video/Pixels.js";
import { decodePvrzRgba } from "../PVRZImporter/PVRZImporter.js";

// BinaryReader->MemoryStream adapters (faithful semantics): checkSignature reads at
// an absolute offset without moving the cursor; readText decodes windows-1252 with no
// NUL handling; slice is a zero-copy bounded window.
const __checkSig = (ms, offset, sig) => {
	if (offset < 0 || offset + sig.length > ms.size) return false;
	for (let i = 0; i < sig.length; i++) if (ms.data[offset + i] !== sig.charCodeAt(i)) return false;
	return true;
};
const __readText = (ms, n) => {
	const b = ms.read(n);
	return b === StreamError ? "" : new TextDecoder("windows-1252").decode(b);
};

// TIS tileset decoder — "TIS V1  " (64×64 paletted tiles, per-tile palette).
// Ported from GemRB plugins/TISImporter/TISImporter.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

const TIS_V1 = "TIS V1  ";

const TILE_PALLETED_SECTION = 1024 + 4096;
const TILE_SIZE = 64;
/** EE PVRZ tiles decode to RGBA with real alpha (PixelFormat::ARGB32Bit semantics). */
const TILE_RGBA = PixelFormat.rgba32Bit();

/**
 * Work around bad data in BG2 AR1700: some tilesets store transparent
 * tiles as a "green screen" color instead of a color key. The first
 * matching palette entry becomes the color key (TISImporter.cpp).
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
function looksLikeGreenScreen(r, g, b) {
	return r <= 4 && b <= 4 && g >= 78;
}

/**
 * A parsed classic TIS tileset.
 */
export class Tis {
	/**
	 * @param {string} name
	 * @param {number} tileCount
	 * @param {number} headerShift Offset of the first tile section.
	 * @param {Uint8Array} data
	 */
	constructor(name, tileCount, headerShift, data, pvr = null) {
		this.name = name;
		this.tileCount = tileCount;
		this.headerShift = headerShift;
		this.data = data;
		/** EE PVRZ-backed tileset (TilesSectionLen == 0xC): 12-byte {page,x,y} refs. */
		this.pvr = pvr ? { tileSize: pvr.tileSize || TILE_SIZE } : null;
		/** @type {Map<number, {format:number,width:number,height:number,data:Uint8Array}|null>} parsed pages, set by the host loader */
		this.pvrPages = new Map();
	}

	/** PVR tile indices already reported: past the file (SOAK-23) or outside their page. */
	#rangeWarned = new Set();

	/** Read the {page,x,y} reference of a PVR tile (TISImporter::GetTilePVR:96–99). */
	pvrRef(index) {
		const pos = this.headerShift + index * 12;
		if (index < 0 || pos + 12 > this.data.length) {
			throw new BinaryFormatError(
				`Tile ${index} (needs offset ${pos + 12}) exceeds file size ${this.data.length}`,
				{
					file: this.name,
					offset: pos,
				},
			);
		}
		const dv = new DataView(this.data.buffer, this.data.byteOffset, this.data.byteLength);
		return {
			page: dv.getUint32(pos, true),
			x: dv.getInt32(pos + 4, true),
			y: dv.getInt32(pos + 8, true),
		};
	}

	/**
	 * PVRZ resource name for a page (TISImporter.cpp:112–121): the first char of the TIS name,
	 * the four digits of the area code, the optional 'N' from a night tileset, then the
	 * zero-padded page. Upstream takes five chars from index 2
	 * (`ResRef suffix(&str->filename[2], 5)`), drops a trailing '.' when the name is eight chars
	 * long, and formats with `{:.4}` — whose precision **truncates the night suffix away** even
	 * though upstream's own comment (`:112–115`) says the suffix is "the four digits of the area
	 * code, the optional 'N' from night tilesets".
	 *
	 * DELIBERATE DEVIATION (r2208, decisions.md): the 'N' is kept. The BG2:EE install ships
	 * `A0300N00…` beside `A030000…`, so truncating makes every outdoor night tileset read the DAY
	 * page: 5 229 of AR0300N's 5 324 tiles decoded from the wrong image and 95 asked for a region
	 * outside it (measured, grb-tmp/review20/coord/probe-night-pages.mjs). 31/31 night tilesets in
	 * the key carry `…N`-style pages, so there is no game where the truncated name is right. The
	 * day page remains the fallback when a night page is absent (that IS upstream's behaviour),
	 * logged by `resolveTilesetPages`.
	 *
	 * r1704: this comment used to claim the code kept the 'N'; it did not.
	 * @param {number} page
	 */
	pvrzName(page) {
		const base = this.name.toUpperCase().replace(/\.TIS$/, "");
		return `${base[0]}${base.slice(2, 6)}${this.nightSuffix()}${String(page).padStart(2, "0")}`;
	}

	/**
	 * The night marker upstream's comment names but its format string drops: a tileset resref is
	 * `AR` + 4 digits + an optional trailing `N` (TISImporter.cpp:112–115).
	 * @returns {string} "N" for a night tileset, "" otherwise
	 */
	nightSuffix() {
		const base = this.name.toUpperCase().replace(/\.TIS$/, "");
		return base.length === 7 && base[6] === "N" ? "N" : "";
	}

	/**
	 * The page name with the night marker forced away — upstream's literal `{:.4}` result, used only
	 * as the fallback when the install ships no night page for this tileset.
	 * @param {number} page
	 */
	pvrzDayName(page) {
		const base = this.name.toUpperCase().replace(/\.TIS$/, "");
		return `${base[0]}${base.slice(2, 6)}${String(page).padStart(2, "0")}`;
	}

	/** Distinct pages this tileset references (host preloads them as PVRZ resources). */
	pvrPageList() {
		const pages = new Set();
		for (let i = 0; i < this.tileCount; i++) pages.add(this.pvrRef(i).page);
		return [...pages];
	}

	/**
	 * Decode one tile to palette indices plus its (possibly color-keyed) palette.
	 * @param {number} index
	 * @returns {{indices: Uint8Array, palette: Palette, colorKey: number, keyed: boolean}}
	 */
	decodeTileIndices(index) {
		const pos = this.headerShift + index * TILE_PALLETED_SECTION;
		const end = pos + TILE_PALLETED_SECTION;
		if (index < 0 || end > this.data.length) {
			throw new BinaryFormatError(
				`Tile ${index} (needs offset ${end}) exceeds file size ${this.data.length}`,
				{ file: this.name, offset: pos },
			);
		}
		const palette = Palette.fromBGRX(this.data.subarray(pos, pos + 1024));
		let indices = this.data.slice(pos + 1024, end);

		// AR1700 workaround: detect the green-screen entry, replace it with
		// pure green, and key it out.
		// TISImporter.cpp:168–176 — `if (ck == 0 && ckTest(c))`: a first match at
		// index 0 leaves ck == 0, so a later green entry re-triggers and wins; the
		// keyed entry is set to ColorGreen with alpha 255.
		let colorKey = 0;
		let keyed = false;
		for (let c = 0; c < 256; c++) {
			const col = palette.colors[c];
			if (colorKey === 0 && looksLikeGreenScreen(col.r, col.g, col.b)) {
				col.r = 0;
				col.g = 255;
				col.b = 0;
				col.a = 255;
				colorKey = c;
				keyed = true;
			}
		}
		if (keyed) {
			indices = indices.slice(); // do not mutate the shared stream buffer
			for (let i = 0; i < indices.length; i++) {
				const col = palette.colors[indices[i]];
				if (looksLikeGreenScreen(col.r, col.g, col.b)) {
					indices[i] = colorKey;
				}
			}
		}
		return { indices, palette, colorKey, keyed };
	}

	/**
	 * GetTile(int) (TISImporter.cpp:81–85): one tile as a Sprite2D — a 64×64 Paletted8Bit
	 * sprite over the tile's own palette (GetTilePaletted, :144–200; HasColorKey only when
	 * the AR1700 green key was found), or the 32-bit PVRZ region on EE (GetTilePVR). A tile
	 * beyond the data is one shared blank tile ("Corrupt WED file", :147–166).
	 * @param {number} index
	 */
	getTileSprite(index) {
		if (this.pvr) {
			if (this.#isBlack(index)) {
				this.blackTile ??= this.#pvrSprite(index);
				return this.blackTile;
			}
			return this.#pvrSprite(index);
		}
		const end = this.headerShift + (index + 1) * TILE_PALLETED_SECTION;
		if (index < 0 || end > this.data.length) {
			// TISImporter.cpp:156–162 — "try to only report error once per file": upstream keeps a
			// static last_corrupt pointer per importer instance and logs only the transition.
			if (!this.corruptReported) {
				this.corruptReported = true;
				Log(
					LogLevel.ERROR,
					"TISImporter",
					"Corrupt WED file encountered; couldn't find any more tiles at tile {}",
					index,
				); // TISImporter.cpp:160
			}
			this.badTile ??= new Sprite2D(
				new Region(0, 0, TILE_SIZE, TILE_SIZE),
				new Uint8Array(TILE_SIZE * TILE_SIZE),
				PixelFormat.paletted8Bit(new Palette()),
				TILE_SIZE,
			);
			return this.badTile;
		}
		const { indices, palette, colorKey, keyed } = this.decodeTileIndices(index);
		return new Sprite2D(
			new Region(0, 0, TILE_SIZE, TILE_SIZE),
			indices,
			PixelFormat.paletted8Bit(palette, keyed, colorKey),
			TILE_SIZE,
		);
	}

	/**
	 * GetTile(indexes, secondary) (TISImporter.cpp:54–79): a Tile whose first animation
	 * cycles the given tiles and whose second (when `secondary` is given) the secondary
	 * ones — door alternate states and animated/water cells. Both pause with the game.
	 * @param {ArrayLike<number>} indexes
	 * @param {ArrayLike<number> | null} [secondary]
	 * @param {{ getMilliseconds?: () => number }} [options]
	 */
	getTile(indexes, secondary = null, options = {}) {
		const opts = options.getMilliseconds ? { getMilliseconds: options.getMilliseconds } : {};
		const frames = Array.from(indexes, (i) => this.getTileSprite(i));
		const ani = new Animation(frames, ANI_DEFAULT_FRAMERATE, opts);
		ani.gameAnimation = true; // pause key stops animation
		ani.frameIdx = 0; // the turning crystal in ar3202 (bg1) requires synced animations
		if (secondary) {
			const sec = new Animation(
				Array.from({ length: indexes.length }, (_, i) => this.getTileSprite(secondary[i])),
				ANI_DEFAULT_FRAMERATE,
				opts,
			);
			return new Tile(ani, sec);
		}
		return new Tile(ani);
	}

	/**
	 * Decode one tile to a 64×64 RGBA image.
	 * @param {number} index
	 * @returns {{size: number, rgba: Uint8Array}}
	 */
	decodeTile(index) {
		if (this.pvr) return this.#decodeTilePvr(index);
		const { indices, palette, colorKey } = this.decodeTileIndices(index);
		return { size: TILE_SIZE, rgba: applyPalette(indices, palette, colorKey) };
	}

	/**
	 * Port deviation (owner directive 2026-12-12, rule 25; BLACKTILE-1): page -1 stands for a tile that is all
	 * black (NearInfinity, TisV2Decoder.java:233-242). Upstream leaves such a tile see-through, so that whatever
	 * is added to it, a flame or a cloud, is lost when the world is put on the screen.
	 */
	#isBlack(index) {
		return (
			index >= 0 &&
			this.headerShift + (index + 1) * 12 <= this.data.length &&
			this.pvrRef(index).page === 0xffffffff
		);
	}

	#pvrSprite(index) {
		const { size, rgba } = this.#decodeTilePvr(index);
		return new Sprite2D(new Region(0, 0, size, size), rgba, TILE_RGBA, size * 4);
	}

	/** TISImporter::GetTilePVR + Blit (:88–135): copy the tile's region out of its PVRZ page; missing page ⇒ transparent. */
	#decodeTilePvr(index) {
		const size = this.pvr.tileSize;
		if (index < 0 || this.headerShift + (index + 1) * 12 > this.data.length) {
			// SOAK-23 (r2289): BG:EE AR4006's WED asks for tile 70 of a 70-tile TIS. Upstream's
			// Seek past the end fails and the three reads fail with it (:93–98), so Blit gets
			// no usable block and the zero-filled image (:89–91) stays: a transparent tile.
			// Throwing here lost the whole area. Port addition (rule 12): log it once.
			// bound: one entry per distinct bad index of this tileset (a WED has finitely many)
			if (!this.#rangeWarned.has(index)) {
				this.#rangeWarned.add(index);
				Log(
					LogLevel.WARNING,
					"TISImporter",
					"{}: tile {} is past the {} tiles in the file; drawn transparent",
					this.name,
					index,
					Math.floor((this.data.length - this.headerShift) / 12),
				);
			}
			return { size, rgba: new Uint8Array(size * size * 4) };
		}
		if (this.#isBlack(index)) {
			const rgba = new Uint8Array(size * size * 4);
			for (let alpha = 3; alpha < rgba.length; alpha += 4) rgba[alpha] = 255;
			return { size, rgba };
		}
		const { page, x, y } = this.pvrRef(index);
		const pvrz = this.pvrPages.get(page);
		if (pvrz && (x < 0 || y < 0 || x + size > pvrz.width || y + size > pvrz.height)) {
			// PVRZImporter.cpp:107–110 logs "Out-of-bounds access" and returns no sprite; Blit then
			// returns (TISImporter.cpp:125–128) and the zero-filled tile stays: transparent.
			// Throwing here would lose the whole tileset. Logged once per bad tile (rule 12).
			// bound: one entry per distinct bad index of this tileset (a WED has finitely many)
			if (!this.#rangeWarned.has(index)) {
				this.#rangeWarned.add(index);
				Log(
					LogLevel.ERROR,
					"PVRZImporter",
					"Out-of-bounds access: {} tile {} reads {}x{} at ({},{}) from a {}x{} page; drawn transparent",
					this.name,
					index,
					size,
					size,
					x,
					y,
					pvrz.width,
					pvrz.height,
				);
			}
			return { size, rgba: new Uint8Array(size * size * 4) };
		}
		const rgba = pvrz
			? decodePvrzRgba(pvrz, { x, y, w: size, h: size })
			: new Uint8Array(size * size * 4);
		return { size, rgba };
	}
}

/**
 * Parse a TIS (classic paletted, or EE PVRZ-backed).
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @param {{ pvr?: boolean }} [options] force/forbid PVRZ interpretation of headerless data
 * @returns {Tis}
 */
export function parseTis(resource, options = {}) {
	const { name, bytes } = resource;
	const reader = new MemoryStream(name, bytes);
	if (!__checkSig(reader, 0, TIS_V1)) {
		// TISImporter.cpp:31–34 — a stream whose first three bytes are "TIS" must carry the
		// exact "TIS V1  " signature; any other TIS marker is a corrupt/mislabeled file that
		// upstream logs and refuses. Only a stream with NO TIS marker is a headerless tile
		// slice (:43–49), so the two must not share a branch (r1705: a "TIS V2  " file used to
		// be decoded as raw tiles).
		const marker = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0);
		if (marker === "TIS") {
			Log(LogLevel.ERROR, "TISImporter", "Not a Valid TIS file!");
			throw new BinaryFormatError(
				`Not a Valid TIS file (signature ${JSON.stringify(__readText(reader, 8))})`,
				{
					file: name,
				},
			);
		}
		// KEY'd archives store TISs as BIF *tile entries*, which slice out the
		// tile array without the 24-byte header (BIFImporter::GetStream:
		// tileSize * tilesCount from dataOffset). GemRB reads headerless data
		// fine because GetTilePaletted ignores the header fields and seeks by
		// the fixed 1024+4096 stride; mirror that here. A buffer smaller than
		// one tile can't be a tile array either way.
		// EE hack (TISImporter::Open:44–48): headerless data in an EE game is PVRZ refs and the section
		// length is forced to 0xc. Callers pass the gemrb.ini feature table; only when they do not
		// (a standalone decode) does this fall back to guessing from 12-byte records that cannot be a
		// whole number of palette tiles — a marked port inference, not upstream law.
		const looksPvr = bytes.length % 12 === 0 && bytes.length % TILE_PALLETED_SECTION !== 0;
		const eePvr =
			typeof options.hasFeature === "function" ? options.hasFeature(GFFlags.HAS_EE_EFFECTS) : null;
		if (options.pvr ?? eePvr ?? (bytes.length >= 12 && looksPvr)) {
			return new Tis(name, bytes.length / 12, 0, bytes, { tileSize: TILE_SIZE });
		}
		if (bytes.length < TILE_PALLETED_SECTION) {
			throw new BinaryFormatError(
				`Not a TIS file (signature ${JSON.stringify(__readText(reader, 8))})`,
				{ file: name },
			);
		}
		return new Tis(name, Math.floor(bytes.length / TILE_PALLETED_SECTION), 0, bytes);
	}
	reader.seek(8, GEM_STREAM_START);
	const tileCount = reader.readDword();
	const tilesSectionLen = reader.readDword();
	const headerShift = reader.readDword();
	const tileSize = reader.readDword(); // TileSize (EE PVR variant only)
	if (tilesSectionLen === 0xc) {
		return new Tis(name, tileCount, headerShift, bytes, { tileSize });
	}
	// TISImporter.cpp:39–41 reads TilesSectionLen only to detect the PVR variant (0xc); every
	// other value is a paletted file, strided by 1024 + 4096 (GetTilePaletted, :144). The port
	// used to refuse a non-0x1400 length upstream loads (wave-16 W16-S2-05); it now loads it and
	// names the odd header (port addition, rule 12).
	if (tilesSectionLen !== TILE_PALLETED_SECTION) {
		Log(
			LogLevel.WARNING,
			"TISImporter",
			"{}: TilesSectionLen {} is not 0x1400; reading paletted tiles anyway",
			name,
			tilesSectionLen,
		);
	}
	return new Tis(name, tileCount, headerShift, bytes);
}
