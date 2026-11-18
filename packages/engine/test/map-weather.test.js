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
	const outdoor = AREA_TYPE.WEATHER | AREA_TYPE.OUTDOOR;
	assert.equal(
		AreaMap.prototype.hasWeather.call({
			AreaType: outdoor,
			services: { getDictionary: () => false },
		}),
		false,
	);
	assert.equal(
		AreaMap.prototype.hasWeather.call({
			AreaType: outdoor,
			services: { getDictionary: () => true },
		}),
		true,
	);
});
