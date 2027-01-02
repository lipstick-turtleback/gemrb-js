// Synthetic pin for Game::GetGlobalTint (Game.cpp:2281–2308): outdoor day/night area ->
// night/dusk tint by hour; midday -> null; indoor -> null.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/core/Game.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

// Game.cpp:2293 reads `core->Time.GetHour(GameTime)`, so the port reads the injected
// time seam (`this.time.getHour(this.gameTime)`); the services bag never carried it.
const mk = (hour, areaType) => ({
	getCurrentArea: () => ({ AreaFlags: 0, AreaType: areaType }),
	time: { getHour: () => hour },
	gameTime: 0,
	svc: () => ({ hasFeature: () => false }),
	weatherBits: 0,
});
const OUTDN = AREA_TYPE.OUTDOOR | AREA_TYPE.DAYNIGHT;
/** NightTint (Game.cpp:2278) / DuskTint (Game.cpp:2279) — the Color RGBA the port returns. */
const pick = (color) => [color?.r, color?.g, color?.b, color?.a];

test("the tint of the stealth law: upstream's table of hours (Game.cpp:2292–2297)", () => {
	const tint = (hour, type) => Game.prototype.getStealthTint.call(mk(hour, type));
	assert.deepEqual(pick(tint(23, OUTDN)), [0x80, 0x80, 0xe0, 0x40]);
	for (const hour of [21, 3]) assert.deepEqual(pick(tint(hour, OUTDN)), [0xe0, 0x80, 0x80, 0x40]);
	assert.equal(tint(12, OUTDN), null, "midday clear");
	assert.equal(tint(23, 0), null, "indoor clear");
});

test("DAYLIGHT-1: the light fades from 6 to 7 and from 21 to 22, and the night lasts until 6", () => {
	const SIZE = 4500;
	const at = (hour, minutes = 0, type = OUTDN) => {
		const game = mk(hour, type);
		game.time.hour_size = SIZE;
		game.gameTime = hour * SIZE + Math.trunc((minutes * SIZE) / 60);
		return Game.prototype.getGlobalTint.call(game);
	};
	const rgb = (tint) => tint && [tint.r, tint.g, tint.b];
	for (const hour of [22, 23, 0, 1, 2, 3, 4, 5])
		assert.deepEqual(rgb(at(hour, 30)), [128, 128, 224], `night at ${hour}`);
	for (let hour = 7; hour <= 20; hour++) assert.equal(at(hour, 59), null, `day at ${hour}`);
	assert.deepEqual(rgb(at(6)), [128, 128, 224], "dawn begins with the night");
	assert.deepEqual(rgb(at(6, 30)), [180, 200, 255], "a cool morning");
	assert.deepEqual(rgb(at(21)), [255, 255, 255], "dusk begins with the day");
	assert.deepEqual(rgb(at(21, 15)), [255, 228, 228]);
	assert.deepEqual(rgb(at(21, 30)), [255, 200, 200], "a rosy evening");
	assert.equal(at(23, 0, 0), null, "indoor clear");
	// No jump anywhere, and no more than 64 lights in the hour: each one shades every picture anew.
	for (const hour of [6, 21]) {
		const seen = new Set();
		let before = at(hour);
		for (let tick = 0; tick < SIZE; tick += 9) {
			const now = at(hour, (tick * 60) / SIZE);
			for (const part of ["r", "g", "b"]) assert.ok(Math.abs(now[part] - before[part]) <= 6);
			seen.add(rgb(now).join());
			before = now;
		}
		assert.ok(seen.size <= 64, `${seen.size} lights`);
	}
});
