// Synthetic pins for the last ported laws: Map::SetTileMapProps, Projectile::CreateAnimations
// (no BAM -> null orientations), Game::DrawWeather (no weather -> noop).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/core/Game.js";
import { AreaMap } from "../src/core/Map.js";
import { Projectile } from "../src/core/Projectile.js";

test("SetTileMapProps: stores props", () => {
	const ctx = {};
	AreaMap.prototype.setTileMapProps.call(ctx, "P");
	assert.equal(ctx.tileProps, "P");
});

test("CreateAnimations: missing BAM -> null orientation array", () => {
	const ctx = { services: { getFactoryResource: () => null }, ExtFlags: 0 };
	const a = Projectile.prototype.createAnimations.call(ctx, "X", 0);
	assert.ok(Array.isArray(a));
	assert.ok(a.every((x) => x === null));
});

test("DrawWeather: no weather -> noop", () => {
	assert.equal(Game.prototype.drawWeather.call({ weather: null }, {}, false), undefined);
});
