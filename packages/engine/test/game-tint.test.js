// Synthetic pin for Game::GetGlobalTint (Game.cpp:2197–2224): outdoor day/night area ->
// night/dusk tint by hour; midday -> null; indoor -> null.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/core/Game.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

// Game.cpp:2209 reads `core->Time.GetHour(GameTime)`, so the port reads the injected
// time seam (`this.time.getHour(this.gameTime)`); the services bag never carried it.
const mk = (hour, areaType) => ({
	getCurrentArea: () => ({ AreaFlags: 0, AreaType: areaType }),
	time: { getHour: () => hour },
	gameTime: 0,
	svc: () => ({ hasFeature: () => false }),
	weatherBits: 0,
});
const OUTDN = AREA_TYPE.OUTDOOR | AREA_TYPE.DAYNIGHT;
/** NightTint (Game.cpp:2194) / DuskTint (Game.cpp:2195) — the Color RGBA the port returns. */
const pick = (color) => [color?.r, color?.g, color?.b, color?.a];

test("GetGlobalTint: night/dusk tinted, midday clear, indoor clear", () => {
	assert.ok(Game.prototype.getGlobalTint.call(mk(23, OUTDN)), "night tint");
	assert.ok(Game.prototype.getGlobalTint.call(mk(21, OUTDN)), "dusk tint");
	assert.deepEqual(
		pick(Game.prototype.getGlobalTint.call(mk(23, OUTDN))),
		[0x80, 0x80, 0xe0, 0x40],
	);
	assert.deepEqual(
		pick(Game.prototype.getGlobalTint.call(mk(21, OUTDN))),
		[0xe0, 0x80, 0x80, 0x40],
	);
	assert.deepEqual(pick(Game.prototype.getGlobalTint.call(mk(3, OUTDN))), [0xe0, 0x80, 0x80, 0x40]);
	assert.equal(Game.prototype.getGlobalTint.call(mk(12, OUTDN)), null, "midday clear");
	assert.equal(Game.prototype.getGlobalTint.call(mk(23, 0)), null, "indoor clear");
});
