// Synthetic pins for Map::GetWeather (rain/lightning/snow rolls) + HasWeather
// (outdoor+weather area-type guard), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

test("GetWeather: rain / snow / clear", () => {
	const roll = () => 50;
	assert.equal(
		AreaMap.prototype.getWeather.call({ Rain: 100, Lightning: 0, Snow: 0, services: { roll } }),
		1,
	);
	assert.equal(AreaMap.prototype.getWeather.call({ Rain: 0, Snow: 100, services: { roll } }), 2);
	assert.equal(AreaMap.prototype.getWeather.call({ Rain: 0, Snow: 0, services: { roll } }), 0);
});

test("HasWeather: requires outdoor+weather area type", () => {
	assert.equal(AreaMap.prototype.hasWeather.call({ AreaType: 0 }), false);
	// the map services carry core->GetDictionary() as getDictionaryValue; unset → on
	assert.equal(
		AreaMap.prototype.hasWeather.call({
			AreaType: AREA_TYPE.WEATHER | AREA_TYPE.OUTDOOR,
			services: {},
		}),
		true,
	);
	const outdoor = AREA_TYPE.WEATHER | AREA_TYPE.OUTDOOR;
	assert.equal(
		AreaMap.prototype.hasWeather.call({
			AreaType: outdoor,
			services: { getDictionaryValue: (name, def) => (name === "Weather" ? 0 : def) },
		}),
		false,
	);
	assert.equal(
		AreaMap.prototype.hasWeather.call({
			AreaType: outdoor,
			services: { getDictionaryValue: (name, def) => (name === "Weather" ? 1 : def) },
		}),
		true,
	);
});

test("GetWeather: lightning needs a second roll under Lightning (Map.cpp:3300–3313)", () => {
	const rolls = (...seq) => ({ roll: () => seq.shift() });
	const area = { Rain: 40, Lightning: 10, Snow: 30 };
	const weather = (services) => AreaMap.prototype.getWeather.call({ ...area, services });
	assert.equal(weather(rolls(40, 11)), 1, "WB_RAIN");
	assert.equal(weather(rolls(40, 10)), 0x41, "WB_RARELIGHTNING | WB_RAIN");
	assert.equal(weather(rolls(41, 30)), 2, "WB_SNOW");
	assert.equal(weather(rolls(41, 31)), 0, "WB_NORMAL");
});
