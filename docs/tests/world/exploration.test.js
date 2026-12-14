// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/exploration.md — "Movement takes world coordinates through an
// area searchmap with 16×12-pixel cells": the grid constants (Region.h:88–90) and the two
// conversions the rest of the page leans on, `SearchmapPoint(const Point&)` (Region.h:96–100,
// C++ int division, so negative coordinates truncate toward zero) and the navmap origin/centre
// (Region.h:103–116). The engine suite uses both everywhere but never pins their arithmetic.
import assert from "node:assert/strict";
import test from "node:test";
import {
	Point,
	SEARCHMAP_TILE_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
	SearchmapPoint,
} from "../../../packages/engine/src/core/Region.js";

test("the navmap cell is 16×12 px with a 20 px diagonal (Region.h:88–90)", () => {
	assert.equal(SEARCHMAP_TILE_WIDTH, 16);
	assert.equal(SEARCHMAP_TILE_HEIGHT, 12);
	// 20 is `sqrt(16*16 + 12*12)` to the last bit, so the constant is exact, not rounded.
	assert.equal(Math.hypot(SEARCHMAP_TILE_WIDTH, SEARCHMAP_TILE_HEIGHT), 20);
	assert.equal(SEARCHMAP_TILE_DIAGONAL, 20);
});

test("a world point becomes a cell by C int division, truncating toward zero", () => {
	const cell = (x, y) => {
		const c = new SearchmapPoint(new Point(x, y));
		return [c.x, c.y];
	};
	assert.deepEqual(cell(0, 0), [0, 0]);
	assert.deepEqual(cell(15, 11), [0, 0], "last pixel of cell 0");
	assert.deepEqual(cell(16, 12), [1, 1], "first pixel of cell 1");
	assert.deepEqual(cell(1, 12), [0, 1], "the axes divide apart");
	// The quirk the port keeps: in C++, -1/16 is 0, not -1.
	assert.deepEqual(cell(-1, -13), [0, -1]);
	assert.deepEqual(cell(-16, -12), [-1, -1]);
});

test("a cell maps back to its top-left pixel and to its centre, where the path nodes sit", () => {
	assert.deepEqual(new SearchmapPoint(5, 5).toNavmapOrigin(), new Point(80, 60));
	assert.deepEqual(new SearchmapPoint(5, 5).toNavmapCenter(), new Point(88, 66));
	assert.deepEqual(new SearchmapPoint(0, 0).toNavmapCenter(), new Point(8, 6), "integer halves");
	// Round trip: every pixel of a cell maps into that cell and back to the same centre.
	// bound: 16 × 12 authored cells, no input-dependent growth.
	for (let x = 0; x < SEARCHMAP_TILE_WIDTH; x++) {
		for (let y = 0; y < SEARCHMAP_TILE_HEIGHT; y++) {
			const here = new SearchmapPoint(new Point(x, y));
			assert.deepEqual([here.x, here.y], [0, 0], `pixel (${x},${y}) is in cell 0,0`);
			assert.deepEqual(here.toNavmapCenter(), new Point(8, 6));
		}
	}
});

test("the actor's own cell (SMPos) follows Pos: 16 px along x, 12 px along y, not pixels", () => {
	const cellOf = (x, y) => {
		const c = new SearchmapPoint(new Point(x, y));
		return [c.x, c.y];
	};
	// AR0602's authored start (3741, 2801) lands in cell (233, 233).
	assert.deepEqual(cellOf(3741, 2801), [233, 233]);
	// 3741 = 233×16 + 13 and 2801 = 233×12 + 5, so +2/+6 px stay inside the cell.
	assert.deepEqual(cellOf(3741 + 2, 2801 + 6), [233, 233], "inside the cell");
	assert.deepEqual(cellOf(3741 + 16, 2801), [234, 233], "one cell east");
	assert.deepEqual(cellOf(3741, 2801 + 12), [233, 234], "one cell south");
});
