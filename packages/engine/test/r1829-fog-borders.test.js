// SPDX-License-Identifier: GPL-2.0-or-later
// r1829 (plan §7.1 step 2): FogRenderer::DrawVPBorders (FogRenderer.cpp:343–387) carried a
// `verified, unit-tested` marker and no test exercised it — the other seven fog laws are pinned
// (fog-vertices.test.js / fog-bam.test.js), the viewport-overscan borders were not.
//
// The law: when the viewport pokes past the map, each overhanging side is filled black and then
// fuzzed with an 8-pixel strip of edge BAMs, one per fog cell (CELL_SIZE). The strip keeps the
// upstream loop bound (`x < r.w` / `y < r.h`), which scans the *whole* map side, not the strip.

import assert from "node:assert/strict";
import test from "node:test";
import { ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { BAM_FLAGS, CELL_SIZE, FogDirection, FogRenderer } from "../src/core/FogRenderer.js";

/** A context for one drawVPBorders call: the four viewport fields plus capture seams. */
function ctx({ vp, mapSize, p0 = { x: 0, y: 0 }, videoDriver = true }) {
	const rects = [];
	const borders = [];
	const self = {
		vp,
		mapSize,
		p0,
		drawVPBorder(point, direction, region, flags) {
			borders.push({
				point: { x: point.x, y: point.y },
				direction,
				region: { x: region.origin.x, y: region.origin.y, w: region.size.w, h: region.size.h },
				flags,
			});
		},
	};
	if (videoDriver) {
		self.videoDriver = {
			drawRect(r, color, fill) {
				rects.push({
					region: { x: r.origin.x, y: r.origin.y, w: r.size.w, h: r.size.h },
					color,
					fill,
				});
			},
			blitGameSprite() {},
		};
	}
	return { self, rects, borders };
}

const run = (self) => FogRenderer.prototype.drawVPBorders.call(self);

test("DrawVPBorders is a no-op when the viewport fits the map (FogRenderer.cpp:343–347)", () => {
	const { self, rects, borders } = ctx({
		vp: { x: 0, y: 0, w: 640, h: 480 },
		mapSize: { w: 640, h: 480 },
	});
	run(self);
	assert.deepEqual(rects, []);
	assert.deepEqual(borders, []);
});

test("DrawVPBorders fills and fuzzes the north overscan (FogRenderer.cpp:348–355)", () => {
	const { self, rects, borders } = ctx({
		vp: { x: 0, y: -32, w: 64, h: 32 },
		mapSize: { w: 64, h: 64 },
	});
	run(self);
	// One black fill for the whole overhang, then the fuzz strip is drawn with border BAMs.
	assert.deepEqual(rects, [
		{ region: { x: 0, y: 0, w: 64, h: 32 }, color: ColorBlack, fill: true },
	]);
	// r.y += r.h (32) then r.h = FUZZ_AMT; the loop runs over the map width.
	assert.deepEqual(
		borders.map((b) => [b.point, b.direction]),
		[
			[{ x: 0, y: 32 }, FogDirection.N],
			[{ x: CELL_SIZE, y: 32 }, FogDirection.N],
		],
	);
	assert.equal(borders[0].flags, BAM_FLAGS[FogDirection.N]);
	assert.deepEqual(borders[0].region, { x: 0, y: 32, w: 64, h: 8 }, "the strip is FUZZ_AMT tall");
});

test("DrawVPBorders fills and fuzzes the south overscan (FogRenderer.cpp:357–364)", () => {
	const { self, rects, borders } = ctx({
		vp: { x: 0, y: 48, w: 64, h: 32 },
		mapSize: { w: 64, h: 64 },
	});
	run(self);
	// The south overhang: mapSize.h - vp.y = 16, height vp.y + vp.h - mapSize.h = 16.
	assert.deepEqual(rects, [
		{ region: { x: 0, y: 16, w: 64, h: 16 }, color: ColorBlack, fill: true },
	]);
	assert.deepEqual(
		borders.map((b) => [b.point, b.direction]),
		[
			[{ x: 0, y: 8 }, FogDirection.S],
			[{ x: CELL_SIZE, y: 8 }, FogDirection.S],
		],
	);
	assert.equal(borders[0].flags, BAM_FLAGS[FogDirection.S]);
	assert.deepEqual(borders[0].region, { x: 0, y: 8, w: 64, h: 8 });
});

test("DrawVPBorders fills and fuzzes the west overscan (FogRenderer.cpp:366–373)", () => {
	const { self, rects, borders } = ctx({
		vp: { x: -16, y: 0, w: 16, h: 64 },
		mapSize: { w: 64, h: 64 },
	});
	run(self);
	assert.deepEqual(rects, [
		{ region: { x: 0, y: 0, w: 16, h: 64 }, color: ColorBlack, fill: true },
	]);
	assert.deepEqual(
		borders.map((b) => [b.point, b.direction]),
		[
			[{ x: 16, y: 0 }, FogDirection.W],
			[{ x: 16, y: CELL_SIZE }, FogDirection.W],
		],
	);
	assert.equal(borders[0].flags, BAM_FLAGS[FogDirection.W]);
	assert.deepEqual(borders[0].region, { x: 16, y: 0, w: 8, h: 64 }, "the strip is FUZZ_AMT wide");
});

test("DrawVPBorders fills and fuzzes the east overscan (FogRenderer.cpp:375–386)", () => {
	const { self, rects, borders } = ctx({
		vp: { x: 48, y: 0, w: 32, h: 64 },
		mapSize: { w: 64, h: 64 },
	});
	run(self);
	assert.deepEqual(rects, [
		{ region: { x: 16, y: 0, w: 16, h: 64 }, color: ColorBlack, fill: true },
	]);
	assert.deepEqual(
		borders.map((b) => [b.point, b.direction]),
		[
			[{ x: 8, y: 0 }, FogDirection.E],
			[{ x: 8, y: CELL_SIZE }, FogDirection.E],
		],
	);
	assert.equal(borders[0].flags, BAM_FLAGS[FogDirection.E]);
	assert.deepEqual(borders[0].region, { x: 8, y: 0, w: 8, h: 64 });
});

test("DrawVPBorders logs and skips the border raster without a video seam (rule 12)", () => {
	const { self, rects, borders } = ctx({
		vp: { x: 0, y: -32, w: 64, h: 32 },
		mapSize: { w: 64, h: 64 },
		videoDriver: false,
	});
	assert.doesNotThrow(() => run(self));
	assert.deepEqual(rects, [], "no video driver means no fill — this is the port's marked addition");
	assert.deepEqual(borders, []);
});
