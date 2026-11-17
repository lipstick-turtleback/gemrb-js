// Round 306: ChangeWeather (op 320, FXOpcodes.cpp:8057) + Game::StartRainOrSnow.
// The weather bitfield (0 normal / 1 rain / 2 snow / 3 fog, WB_TYPEMASK=3) is set
// with WB_HASWEATHER; the conditional arm skips a rain/snow request when already
// raining/snowing. The lightning/audio is the onWeatherChange host seam (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ensureFxqueue,
	FX_DURATION,
	FX_RESULT,
	Game,
	Scriptable,
	StatTable,
	WB_FOG,
	WB_HASWEATHER,
	WB_RAIN,
	WB_SNOW,
} from "@grb/sim";

const weatherFx = (type) => ({
	opcode: 320,
	target: 2,
	parameter1: type,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	duration: 0,
	resistance: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
});

test("op 320 sets the weather to rain", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	const res = ensureFxqueue(a).applyEffectOnTarget(weatherFx(WB_RAIN), a, g);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(g.weatherBits, WB_RAIN | WB_HASWEATHER);
});

test("op 320 masks the weather type (Parameter1 & WB_TYPEMASK)", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	ensureFxqueue(a).applyEffectOnTarget(weatherFx(0xff), a, g); // 0xff & 3 = 3 (fog)
	assert.equal(g.weatherBits, WB_FOG | WB_HASWEATHER);
});

test("startRainOrSnow sets WB_HASWEATHER and fires the seam", () => {
	const g = new Game({ rng: () => 0.5 });
	const events = [];
	g.onWeatherChange = (e) => events.push(e.weather);
	g.startRainOrSnow(false, WB_SNOW);
	assert.equal(g.weatherBits, WB_SNOW | WB_HASWEATHER);
	assert.deepEqual(events, [WB_SNOW]);
});

test("the conditional arm skips rain when already raining", () => {
	const g = new Game({ rng: () => 0.5 });
	g.startRainOrSnow(false, WB_RAIN);
	const events = [];
	g.onWeatherChange = (e) => events.push(e.weather);
	g.startRainOrSnow(true, WB_SNOW); // already raining → skip
	assert.equal(g.weatherBits, WB_RAIN | WB_HASWEATHER);
	assert.deepEqual(events, []);
});

test("the conditional arm skips fog too (fog=3 carries the rain/snow bits)", () => {
	const g = new Game({ rng: () => 0.5 });
	g.startRainOrSnow(false, WB_RAIN);
	// WB_FOG=3 = WB_RAIN|WB_SNOW, so the conditional `w & (RAIN|SNOW)` is truthy
	// and the already-raining guard skips it (GemRB parity).
	g.startRainOrSnow(true, WB_FOG);
	assert.equal(g.weatherBits, WB_RAIN | WB_HASWEATHER);
});

test("the unconditional arm always applies fog", () => {
	const g = new Game({ rng: () => 0.5 });
	g.startRainOrSnow(false, WB_RAIN);
	g.startRainOrSnow(false, WB_FOG); // unconditional → applies
	assert.equal(g.weatherBits, WB_FOG | WB_HASWEATHER);
});
