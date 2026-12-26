// SPDX-License-Identifier: GPL-2.0-or-later
// r1685 W10-WORLD-5 pins: `grb area` renders through the ported terrain chain
// (WEDImporter::GetTileMap → TileMap::DrawOverlays → TileOverlay::Draw, i.e.
// WEDImporter.cpp:151–190, TileMap.cpp:143–146, TileOverlay.cpp:18–95) over the engine
// SDL 2 driver, instead of the AreaView compositor's own raster loop.
//
// What is pinned here: the shared tileset loader both paths read through
// (core/Resources/tilesets.js) and the fact that the engine chain, driven exactly as
// apps/cli/index.js drives it, paints the palette colours at the tile positions.
import assert from "node:assert/strict";
import test from "node:test";
import { createTilesetLoader } from "@gemrb-js/engine/core/Resources/tilesets.js";
import { TileMap } from "@gemrb-js/engine/core/TileMap.js";
import { TileOverlay } from "@gemrb-js/engine/core/TileOverlay.js";
import { BufferFormat } from "@gemrb-js/engine/core/Video/Video.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { parseTis } from "@gemrb-js/formats/plugins/TISImporter/TISImporter.js";
import { getTileMap, parseWed } from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { createSDL } from "@gemrb-js/sdl";

/** A headerless paletted TIS with `n` tiles; tile i paints palette entry 1 = (i, 0, 0). */
function tisBytes(n) {
	const bytes = new Uint8Array(n * (1024 + 4096));
	for (let i = 0; i < n; i++) {
		const o = i * (1024 + 4096);
		bytes[o + 4 * 1 + 2] = i * 40; // BGRX: red channel of entry 1
		bytes.fill(1, o + 1024, o + 1024 + 4096);
	}
	return bytes;
}

/** A minimal WED: one overlay of `cells`, 10 bytes per cell (WEDImporter.cpp:194–215). */
function wedBytes({ w, h, tileset, indices }) {
	const HEADER = 0x20;
	const OVERLAY = 0x18;
	const SECONDARY = 0x14;
	const ovOff = HEADER;
	const secOff = ovOff + OVERLAY;
	const tilemapOffset = secOff + SECONDARY;
	const tilOffset = tilemapOffset + indices.length * 10;
	const bytes = new Uint8Array(tilOffset + indices.length * 2 + 16);
	const dv = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("WED V1.3"), 0);
	dv.setUint32(8, 1, true); // overlays
	dv.setUint32(12, 0, true); // doors
	dv.setUint32(16, ovOff, true);
	dv.setUint32(20, secOff, true);
	dv.setUint32(24, tilOffset + indices.length * 2, true);
	dv.setUint32(28, tilOffset + indices.length * 2, true);
	dv.setUint16(ovOff, w, true);
	dv.setUint16(ovOff + 2, h, true);
	bytes.set(new TextEncoder().encode(tileset), ovOff + 4);
	dv.setUint32(ovOff + 0x10, tilemapOffset, true);
	dv.setUint32(ovOff + 0x14, tilOffset, true);
	indices.forEach((ix, k) => {
		const t = tilemapOffset + k * 10;
		dv.setUint16(t, k, true);
		dv.setUint16(t + 2, 1, true); // one index per cell
		dv.setUint16(t + 4, 0xffff, true); // no secondary
		dv.setUint16(tilOffset + k * 2, ix, true);
	});
	return bytes;
}

/** A scheduler stand-in serving the given bytes by resref. */
function schedulerWith(files) {
	const asked = [];
	return {
		asked,
		async getBytes(ref) {
			const key = String(ref).toUpperCase();
			asked.push(key);
			return files[key] ?? null;
		},
	};
}

test("W10-WORLD-5: one tileset loader parses a TIS once and reports the misses", async () => {
	const scheduler = schedulerWith({ AR9999: tisBytes(2) });
	const logged = [];
	const logger = {
		once: (_key, _level, owner, msg, ...args) => logged.push(`${owner} ${msg} ${args.join(" ")}`),
		warning: (owner, msg, ...args) => logged.push(`${owner} ${msg} ${args.join(" ")}`),
		error: (owner, msg, ...args) => logged.push(`${owner} ${msg} ${args.join(" ")}`),
	};
	const loader = createTilesetLoader({ scheduler, logger });
	const first = await loader.getTis("ar9999");
	assert.ok(first, "the tileset parses through TISImporter::Open");
	assert.equal(first.tileCount, 2);
	assert.equal(await loader.existsTis("AR9999"), true);
	const second = await loader.getTis("AR9999");
	assert.equal(second, first, "parsed once per resref");
	assert.equal(scheduler.asked.length, 1, "and only fetched once");

	assert.equal(await loader.getTis("NOPE"), null);
	assert.match(
		logged.join("\n"),
		/tileset \{\} not found NOPE|tileset NOPE not found/,
		"a missing tileset is named",
	);
	assert.equal(await loader.existsTis("NOPE"), false);
});

test("W10-WORLD-5: the engine chain paints a WED's tiles at their cells", () => {
	// Drive it exactly as `grb area` does: getTileMap over a TileMap whose overlays are
	// TileOverlays bound to the engine SDL driver, then TileMap::DrawOverlays.
	const tis = parseTis({ name: "AR9999.TIS", bytes: tisBytes(2) });
	const wed = parseWed({
		name: "AR9999.WED",
		bytes: wedBytes({ w: 2, h: 1, tileset: "AR9999", indices: [0, 1] }),
	});
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: 128, h: 64 }, 32, false, "pin", false), 0);
	const buf = video.createBuffer(new Region(0, 0, 128, 64), BufferFormat.DISPLAY_ALPHA);
	video.pushDrawingBuffer(buf);
	buf.clear();

	const tm = new TileMap({});
	const built = getTileMap(wed, tm, {
		getTis: (ref) => (ref.toUpperCase() === "AR9999" ? tis : null),
		existsTis: (ref) => ref.toUpperCase() === "AR9999",
		makeOverlay: (size) => new TileOverlay(size, { videoDriver: video }),
	});
	assert.ok(built, "the base tileset resolves, so GetTileMap succeeds");
	tm.drawOverlays(new Region(0, 0, 128, 64), 0, BlitFlags.NONE);

	const shot = video.getScreenshot(new Region(0, 0, 128, 64), buf);
	// BGR24 readback: tile 0 is palette entry 1 of tileset tile 0 (red 0), tile 1 is
	// red 40 — i.e. the right cell has the brighter red, and both are opaque-ish.
	const at = (x, y) => {
		const s = y * shot.pitch + x * 3;
		return [shot.pixels[s + 2], shot.pixels[s + 1], shot.pixels[s]];
	};
	assert.deepEqual(at(5, 5), [0, 0, 0], "left cell: tile 0's palette");
	assert.deepEqual(at(70, 5), [40, 0, 0], "right cell: tile 1's palette");
});
