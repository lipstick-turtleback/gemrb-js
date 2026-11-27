// SPDX-License-Identifier: GPL-2.0-or-later
// Game's weather particles: Game::Game builds Particles(200) over the screen
// (Game.cpp:72–73); StartRainOrSnow picks snow/rain/fade, its colour and sounds
// (:2311–2358); DrawWeather draws, fades and re-rolls (:2278–2308).

import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/core/Game.js";
import { setAudioPlayback } from "../src/core/Interface.js";
import { P_FADE, P_GROW, SP_PATH, SP_SPAWN, SP_TYPE, SPARK_COLOR } from "../src/core/Particles.js";

test("Game owns a 200-spark weather system", () => {
	const game = new Game();
	assert.equal(game.weather.size, 200);
	assert.deepEqual([game.weather.pos.x, game.weather.pos.y], [0, 0]);
});

test("StartRainOrSnow: snow is white flitting points, rain is lines tinted by the hour", () => {
	const sounds = [];
	setAudioPlayback({ playDefaultSound: (ds, channel) => sounds.push([ds, channel]) });
	try {
		const game = new Game();
		game.startRainOrSnow(false, 2 /* WB_SNOW */);
		assert.deepEqual(
			[game.weather.type, game.weather.path, game.weather.spawn_type, game.weather.phase],
			[SP_TYPE.POINT, SP_PATH.FLIT, SP_SPAWN.SOME, P_GROW],
		);
		assert.equal(game.weather.colorIdx, SPARK_COLOR.WHITE);
		assert.deepEqual(sounds.at(-1), [21 /* DS_SNOW */, 1 /* MainAmbient */]);

		const hourColor = (hour) => {
			game.gameTime = hour * game.time.hour_size;
			game.startRainOrSnow(false, 1 /* WB_RAIN */);
			const { r, g, b } = game.weather.color;
			return [r, g, b];
		};
		assert.deepEqual(hourColor(12), [110, 110, 110], "day");
		assert.deepEqual(hourColor(6), [90, 90, 100], "dawn");
		assert.deepEqual(hourColor(21), [90, 90, 100], "dusk");
		assert.deepEqual(hourColor(2), [70, 70, 90], "night");
		assert.equal(game.weather.type, SP_TYPE.LINE);
		assert.equal(game.weather.path, SP_PATH.RAIN);
		assert.deepEqual(sounds.at(-1), [20 /* DS_RAIN */, 1]);

		// lightning: far thunder first, then alternating near thunder once storming
		sounds.length = 0;
		game.startRainOrSnow(false, 0x41);
		game.weatherBits |= 0x100; // WB_INCREASESTORM
		game.gameTime = 3;
		game.startRainOrSnow(false, 0x41 | 0x100);
		assert.deepEqual(
			sounds.map(([ds]) => ds),
			[24, 20, 22, 20],
		);

		game.startRainOrSnow(false, 0); // WB_NORMAL
		assert.equal(game.weather.phase, P_FADE);
		assert.equal(game.weatherBits, 0x200);
	} finally {
		setAudioPlayback(null);
	}
});

test("DrawWeather fades finished weather and asks the area for new weather once", () => {
	const game = new Game();
	const draws = [];
	let weather = 0;
	const area = { hasWeather: () => true, getWeather: () => weather };
	game.getCurrentArea = () => area;
	game.weather.draw = (p) => draws.push([p.x, p.y]);
	game.weather.update = () => 0;
	game.weather.setPhase(P_GROW);
	game.drawWeather({ w: 320, h: 200 }, true);
	assert.deepEqual(draws, [[0, 0]]);
	assert.deepEqual([game.weather.pos.w, game.weather.pos.h], [320, 200]);
	assert.equal(game.weather.phase, P_FADE, "no rain/snow bits: the grow phase fades");
	assert.equal(game.weatherBits, 0x200, "StartRainOrSnow(true, area weather) ran");
	weather = 1;
	game.drawWeather({ w: 320, h: 200 }, true);
	assert.equal(game.weatherBits & 1, 0, "HASWEATHER: no re-roll until the hour changes");
	game.drawWeather({ w: 320, h: 200 }, false);
	assert.equal(draws.length, 3, "paused: still drawn");
});
