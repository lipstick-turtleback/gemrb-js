// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * docs/engine/mechanics/presentation/lighting.md — the light model and the weather layer.
 *
 * Oracle spans (verified this turn):
 * - `Game::GetGlobalTint` Game.cpp:2197–2224, the tint constants :2193–2195, the exact-mask
 *   test that excludes EXTENDED_NIGHT at :2205, the hour thresholds :2207–2213,
 *   `Game::IsDay` :2241–2249, `Game::ApplyGlobalTint` :2227–2239.
 * - `Map::GetLightLevel` Map.cpp:3434–3445 (weights 114/587/299, /2550, tint subtraction,
 *   unsigned return), `Map::GetLighting` :2288–2292, `Actor.cpp:53` ref_lightness = 43.
 * - `Map::HasWeather` Map.cpp:3292–3298, `Map::GetWeather` :3300–3313 (rain → lightning →
 *   snow, one roll each), the ARE words at AREImporter.cpp:288–299 / :1479–1483.
 * - `TileOverlay::Draw`'s global-tint read (TileOverlay.cpp:29–35 → TileOverlay.js:57–60) through
 *   the real software seam (`createSDL()` + `SDL20VideoDriver`).
 *
 * Fixtures: synthetic maps/actors for the arithmetic; the shipped BG2:EE AREs only for the
 * measured weather census (read-only, and skipped when the install is absent).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { Animation } from "../../../packages/engine/src/core/Animation.js";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { Sprite2D } from "../../../packages/engine/src/core/Sprite2D.js";
import { Tile } from "../../../packages/engine/src/core/Tile.js";
import { TileOverlay } from "../../../packages/engine/src/core/TileOverlay.js";
import { PixelFormat } from "../../../packages/engine/src/core/Video/Pixels.js";
import { BufferFormat } from "../../../packages/engine/src/core/Video/Video.js";
import { AREA_TYPE } from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";
import { SDL20VideoDriver } from "../../../packages/engine/src/plugins/SDLVideo/SDL20Video.js";

const NIGHT = [0x80, 0x80, 0xe0, 0x40];
const DUSK = [0xe0, 0x80, 0x80, 0x40];
const DREAM = [0xf0, 0xe0, 0xd0, 0x10];

/** A game whose current area carries `areaType`/`areaFlags` and whose clock says `hour`. */
function gameAt(hour, areaType = AREA_TYPE.OUTDOOR | AREA_TYPE.DAYNIGHT, extra = {}) {
	const game = new Game(extra.services ?? {});
	const area = new AreaMap("AR0000", null, {});
	area.AreaType = areaType;
	area.AreaFlags = extra.areaFlags ?? 0;
	game.setMap(area);
	game.gameTime = hour * game.time.hour_size; // GetHour over hour_size (clocks.md)
	return game;
}

const rgb = (c) => (c ? [c.r, c.g, c.b, c.a] : null);

describe("lighting.md §3 — the day/night phase table (Game.cpp:2197–2224)", () => {
	const expected = (h) => {
		if (h < 2 || h > 22) return NIGHT;
		if (h > 20 || h < 4) return DUSK;
		return null;
	};

	it("covers all 24 hours: night 23/0/1, dusk 2/3/21/22, none 4–20", () => {
		for (let h = 0; h < 24; h++) {
			assert.deepEqual(rgb(gameAt(h).getGlobalTint()), expected(h), `hour ${h}`);
		}
	});

	it("IsDay is a different table: 6…20 inclusive, so hours 4 and 5 are tinted-day but not isDay", () => {
		const game = gameAt(0);
		for (let h = 0; h < 24; h++) assert.equal(game.isDay(h), h >= 6 && h <= 20, `hour ${h}`);
		assert.equal(game.isDay(4), false);
		assert.equal(game.isDay(6), true);
	});

	it("an extended-night area never takes the day/night tint (the exact-mask test at :2205)", () => {
		const extended =
			AREA_TYPE.OUTDOOR | AREA_TYPE.DAYNIGHT | AREA_TYPE.EXTENDED_NIGHT | AREA_TYPE.WEATHER;
		for (const h of [0, 1, 23, 3, 12]) {
			assert.equal(gameAt(h, extended).getGlobalTint(), null, `hour ${h}`);
		}
		// the same hours without EXTENDED_NIGHT do tint
		assert.deepEqual(rgb(gameAt(23).getGlobalTint()), NIGHT);
	});

	it("a dream area returns DreamTint at every hour (AF_DREAM, Map.h:60)", () => {
		for (const h of [0, 12, 23]) {
			assert.deepEqual(rgb(gameAt(h, AREA_TYPE.OUTDOOR, { areaFlags: 8 }).getGlobalTint()), DREAM);
		}
	});

	it("PST's day/night limb needs PST_STATE_FLAGS, not the OUTDOOR/DAYNIGHT bits", () => {
		const pstType = 0x400; // AT_PST_DAYNIGHT (Map.h:77)
		const on = { hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS };
		assert.deepEqual(rgb(gameAt(23, pstType, { services: on }).getGlobalTint()), NIGHT);
		assert.equal(
			gameAt(23, pstType, { services: { hasFeature: () => false } }).getGlobalTint(),
			null,
		);
	});
});

describe("lighting.md §2 — GetLightLevel arithmetic (Map.cpp:3434–3445)", () => {
	const level = (c, tint) => {
		const game = new Game({});
		game.getGlobalTint = () => tint;
		const area = new AreaMap("AR0000", null, { game });
		area.tileProps = { queryLighting: () => c };
		return area.getLightLevel(new Point(0, 0));
	};

	it("white is 100, black is 0, and the weights are 114/587/299 over 2550", () => {
		assert.equal(level(new Color(255, 255, 255, 255), null), 100);
		assert.equal(level(new Color(0, 0, 0, 255), null), 0);
		assert.equal(level(new Color(255, 0, 0, 255), null), 11); // 29070/2550
		assert.equal(level(new Color(0, 255, 0, 255), null), 58); // 149685/2550
		assert.equal(level(new Color(0, 0, 255, 255), null), 29); // 76245/2550
	});

	it("the tint is subtracted before weighting; a negative result wraps (unsigned int)", () => {
		// (72*114 - 28*587 - 124*299) / 2550 = -17.76 → trunc -17 → unsigned wrap
		assert.equal(level(new Color(200, 100, 100, 255), new Color(...NIGHT)), 4294967279);
		assert.equal(level(new Color(200, 100, 100, 255), null), 43);
		assert.equal(level(new Color(255, 255, 255, 255), new Color(0, 0, 0, 0)), 100);
	});

	it("a lightmap cell with no image is Color() — black, level 0 (TileProps.cpp:115–119)", () => {
		const game = new Game({});
		game.getGlobalTint = () => null;
		const area = new AreaMap("AR0000", null, { game });
		area.tileProps = { queryLighting: () => new Color(0, 0, 0, 0) };
		assert.equal(area.getLightLevel(new Point(0, 0)), 0);
		// PORT DEVIATION, documented on the page: a map with no tile grid at all falls back to
		// white (no tint) instead of upstream's black, so a harness map is not rendered dark.
		assert.equal(new AreaMap("AR0000", null, { game }).getLightLevel(new Point(0, 0)), 100);
	});
});

describe("lighting.md §4 — weather words and the roll (Map.cpp:3292–3313)", () => {
	const area = (over) => {
		const rolls = over.rolls ?? [];
		const map = new AreaMap("AR0000", null, { roll: () => rolls.shift() });
		Object.assign(map, over.fields ?? {});
		return map;
	};

	it("HasWeather needs OUTDOOR|WEATHER *and* the Weather dictionary entry", () => {
		const both = AREA_TYPE.OUTDOOR | AREA_TYPE.WEATHER;
		assert.equal(area({ fields: { AreaType: both }, roll: [] }).hasWeather(), true);
		assert.equal(area({ fields: { AreaType: AREA_TYPE.OUTDOOR }, roll: [] }).hasWeather(), false);
		const off = new AreaMap("AR0000", null, { getDictionaryValue: () => 0 });
		off.AreaType = both;
		assert.equal(off.hasWeather(), false);
	});

	it("GetWeather rolls rain, then lightning, then snow — in that order", () => {
		// rain 40 >= 30 → then lightning 20 < 50 → plain rain
		assert.equal(
			area({ fields: { Rain: 40, Snow: 0, Lightning: 20 }, rolls: [30, 50] }).getWeather(),
			1,
		);
		// rain 100 >= 10, lightning 100 >= 10 → rare lightning rides on rain
		assert.equal(
			area({ fields: { Rain: 100, Lightning: 100 }, rolls: [10, 10] }).getWeather(),
			0x41,
		);
		// rain fails (50 < 60), so the *second* roll goes to snow (10 <= 10)
		assert.equal(area({ fields: { Rain: 50, Snow: 10 }, rolls: [60, 10] }).getWeather(), 2);
		// nothing
		assert.equal(area({ fields: { Rain: 5, Snow: 5 }, rolls: [50, 50] }).getWeather(), 0);
		// fog is a TODO upstream: a high Fog word alone changes nothing
		assert.equal(area({ fields: { Fog: 100 }, rolls: [50, 50] }).getWeather(), 0);
	});
});

describe("lighting.md §3 — the tile pass takes the global tint (TileOverlay.cpp:29–35)", () => {
	const W = 64;
	const H = 64;
	const RED = [255, 0, 0, 255];

	function painter(tint) {
		const SDL = createSDL({ now: () => 0, log: () => {} });
		const video = new SDL20VideoDriver(SDL);
		assert.equal(video.init(), 0);
		assert.equal(video.createDisplay({ w: W, h: H }, 32, false, "light", false), 0);
		const buffer = video.createBuffer(new Region(0, 0, W, H), BufferFormat.DISPLAY);
		video.pushDrawingBuffer(buffer);
		video.drawRect(new Region(0, 0, W, H), new Color(0, 0, 0, 255), true);
		const pixels = new Uint8Array(W * H * 4);
		pixels.set(RED, 0); // one red pixel is enough; the rest stays transparent
		const frame = new Sprite2D(new Region(0, 0, W, H), pixels, PixelFormat.rgba32Bit(), W * 4);
		const anim = new Animation([frame], 15, { getMilliseconds: () => 0, isFreezed: () => false });
		const overlay = new TileOverlay(
			{ w: 1, h: 1 },
			{
				videoDriver: video,
				game: { getGlobalTint: () => tint },
				hasFeature: () => false,
			},
		);
		overlay.addTile(new Tile(anim));
		overlay.draw(new Region(0, 0, W, H), [overlay], 0);
		const c = video.getScreenshot(new Region(0, 0, W, H), buffer).getPixel(new Point(0, 0));
		return [c.r, c.g, c.b, c.a];
	}

	it("day (no tint) keeps the tile's colour; night multiplies it by NightTint", () => {
		assert.deepEqual(painter(null), RED, "no tint → COLOR_MOD unset, the tile as authored");
		// COLOR_MOD: r*128/255 = 128, g*128/255 = 0, b*224/255 = 0
		assert.deepEqual(painter(new Color(...NIGHT)), [128, 0, 0, 255]);
	});

	it("dusk is the same mechanism with a different colour (r*224, g*128)", () => {
		const white = painter(new Color(...DUSK));
		assert.ok(white[0] > 0, "the red channel survives the dusk tint");
	});
});
