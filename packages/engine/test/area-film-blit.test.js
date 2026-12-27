// SPDX-License-Identifier: GPL-2.0-or-later
// AREAFILM-1: the scaled blit cuts whole pixels only

import assert from "node:assert/strict";
import { test } from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { SDLVideoDriver } from "../src/plugins/SDLVideo/SDLVideo.js";

function blit(dst, clip) {
	const calls = [];
	const driver = Object.create(SDLVideoDriver.prototype);
	driver.clippedDrawingRect = () => clip;
	driver.blitSpriteNativeClipped = (_sprite, src, to) => calls.push([src, to]);
	driver.blitSpriteScaled({ Frame: new Region(0, 0, 100, 50) }, { x: 2, y: 2 }, dst, 0, null);
	return calls.map(([a, b]) => [a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h]);
}

test("a film that is all in view is drawn whole, and without its filling", () => {
	const dst = new Region(10, 20, 200, 100);
	assert.deepEqual(blit(dst, dst), [[0, 0, 100, 50, 10, 20, 200, 100]]);
	const cut = new Region(10, 20, 180, 90);
	assert.deepEqual(blit(cut, cut), [[0, 0, 90, 45, 10, 20, 180, 90]]);
});

test("while the view moves by one, each pixel of the film stays on its place of the map", () => {
	for (let x = -31; x > -40; x--) {
		const [[left, , , , at]] = blit(new Region(x, 0, 200, 100), new Region(0, 0, 80, 100));
		assert.equal(at - left * 2, x, "pixel 0 would be at x");
		assert.ok(at <= 0 && at > -2, "no gap at the edge of the view");
	}
});

test("a film out of view is not drawn", () => {
	assert.deepEqual(blit(new Region(900, 0, 200, 100), new Region(900, 0, 0, 0)), []);
});
