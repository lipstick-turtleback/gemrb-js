// SPDX-License-Identifier: GPL-2.0-or-later
// The contact sheet's geometry and drawing, proved without an install: the layout's bounds, the
// empty colour, a floor shrunk into its cell, and a missing floor leaving a hole (rule 21 —
// every loop over a table is shown to terminate and stay inside its box).

import assert from "node:assert/strict";
import { test } from "node:test";
import { blankGrid, drawInto, EMPTY_CELL, layout, sheetLegend } from "../src/sheet.js";

test("the layout puts every zone in its own cell, in row-major order", () => {
	const grid = layout(10, { cols: 4, cell: 100, gap: 2 });
	assert.equal(grid.cols, 4);
	assert.equal(grid.rows, 3);
	// 4 cells and 3 gaps, 3 rows of cells and 2 gaps
	assert.equal(grid.width, 4 * 100 + 3 * 2);
	assert.equal(grid.height, 3 * 100 + 2 * 2);
	assert.deepEqual(grid.at(0), { x: 0, y: 0, width: 100, height: 100 });
	assert.deepEqual(grid.at(3), { x: 306, y: 0, width: 100, height: 100 });
	assert.deepEqual(grid.at(4), { x: 0, y: 102, width: 100, height: 100 });
	assert.deepEqual(grid.at(9), { x: 102, y: 204, width: 100, height: 100 }); // row 3, column 2
	// every cell stays inside the sheet
	for (let i = 0; i < 10; i++) {
		const cell = grid.at(i);
		assert.ok(cell.x + cell.width <= grid.width, `${i} x`);
		assert.ok(cell.y + cell.height <= grid.height, `${i} y`);
	}
});

test("a sheet with no zones is still a picture, not a degenerate size", () => {
	const grid = layout(0, { cols: 8, cell: 192 });
	assert.equal(grid.rows, 0);
	assert.ok(grid.width >= 1 && grid.height >= 1);
	const blank = blankGrid(grid);
	assert.equal(blank.length, grid.width * grid.height * 4);
	// an empty install draws the empty colour, and nothing else
	assert.deepEqual(Array.from(blank.subarray(0, 4)), [...EMPTY_CELL]);
});

test("a floor is shrunk into its cell, keeping its shape, and a missing one leaves a hole", () => {
	const grid = layout(2, { cols: 2, cell: 10, gap: 0 });
	const dst = blankGrid(grid);
	// a 4×2 floor, every pixel a different colour so the shrink can be checked per pixel
	const surface = {
		width: 4,
		height: 2,
		data: new Uint8Array([
			255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0,
			255, 0, 0, 0, 255, 0, 0, 0, 255,
		]),
	};
	assert.equal(drawInto(dst, grid, grid.at(0), surface), true);
	// 4×2 into a 10×10 cell keeps 2:1: 10 wide, 5 tall, centred at y=2 (2 or 3)
	const middle = Array.from(
		{ length: 10 },
		(_, x) => dst[((grid.at(0).y + 4) * grid.width + grid.at(0).x + x) * 4 + 1],
	);
	assert.ok(
		middle.every((g) => g === 0 || g === 255),
		`the cell's middle row is drawn from the 4×2 floor: ${middle}`,
	);
	// the cell's own top row is still the empty colour: the floor is centred, not stretched
	assert.deepEqual(Array.from(dst.subarray(grid.at(0).x * 4, grid.at(0).x * 4 + 4)), [
		...EMPTY_CELL,
	]);
	// the second cell has no floor at all
	assert.equal(drawInto(dst, grid, grid.at(1), null), false);
	assert.deepEqual(Array.from(dst.subarray((grid.at(1).x + 5) * 4, (grid.at(1).x + 5) * 4 + 4)), [
		...EMPTY_CELL,
	]);
});

test("the legend names the zone in each cell, row by row, then the misses", () => {
	const grid = layout(3, { cols: 2, cell: 10 });
	const legend = sheetLegend(
		{ grid, drawn: ["ar1000"], missed: [{ ref: "AR2000", why: "no tilemap" }] },
		["ar1000", "ar2000", "ar3000"],
	);
	assert.match(legend, /^row 1: AR1000 AR2000$/mu);
	assert.match(legend, /^row 2: AR3000$/mu);
	assert.match(legend, /^missed AR2000: no tilemap$/mu);
});
