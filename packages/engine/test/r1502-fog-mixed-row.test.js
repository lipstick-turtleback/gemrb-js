// SPDX-License-Identifier: GPL-2.0-or-later
// DrawFog's mixed-row case (FogRenderer.cpp:46–108): a single fog row can hold an
// unexplored run, then explored+visible and explored+shrouded cells, then another
// unexplored run. Each run's queued fill must start where the run started — the
// `x - (shroudedQueue + unexploredQueue)` flush at :176–183 — and the row-end flush
// must not slide the shrouded run into the trailing unexplored one.
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { FogMapData, FogRenderer, OPAQUE_FOG, TRANSPARENT_FOG } from "../src/core/FogRenderer.js";

/** 4×1 fog cells of 32 px over a 128×32 viewport, cell kinds given per column. */
function oneRow(exploredAt, visibleAt) {
	return new FogMapData(
		{ getAt: (p) => exploredAt.includes(p.x) },
		{ getAt: (p) => visibleAt.includes(p.x) },
		new Region(0, 0, 128, 32),
		{ w: 128, h: 32 },
		{ w: 4, h: 1 },
		0,
	);
}

test("DrawFog flushes each mixed row run at its own start (FogRenderer.cpp:46–108)", () => {
	const fog = new FogRenderer();
	const fills = [];
	fog.fillFog = (p, n, flags) => fills.push([p.x, p.y, n * 32, flags]);
	const visibleDrawn = [];
	const exploredDrawn = [];
	fog.drawVisibleCell = (p) => visibleDrawn.push(p.x);
	fog.drawExploredCell = (p) => exploredDrawn.push(p.x);

	// x=0 unexplored · x=1 explored+visible · x=2 explored+shrouded · x=3 unexplored
	fog.drawFog(oneRow([1, 2], [1]));

	assert.deepEqual(fills, [
		[0, 0, 32, OPAQUE_FOG], // the leading unexplored run, flushed once x=1 is explored
		[64, 0, 32, TRANSPARENT_FOG], // the shrouded cell, flushed when x=3 turns out unexplored
		[96, 0, 32, OPAQUE_FOG], // the trailing unexplored run at the row end
	]);
	assert.deepEqual(visibleDrawn, [1], "only the visible cell draws its border");
	assert.deepEqual(exploredDrawn, [1, 2], "explored cells draw their shroud border");
});

test("DrawFog keeps a shrouded run that ends the row separate from no unexplored run", () => {
	const fog = new FogRenderer();
	const fills = [];
	fog.fillFog = (p, n, flags) => fills.push([p.x, p.y, n * 32, flags]);
	fog.drawVisibleCell = () => {};
	fog.drawExploredCell = () => {};
	// x=0 explored+visible · x=1,2 explored+shrouded · x=3 explored+visible
	fog.drawFog(oneRow([0, 1, 2, 3], [0, 3]));
	assert.deepEqual(fills, [[32, 0, 64, TRANSPARENT_FOG]], "one coalesced shrouded run");
});

test("DrawFog's row-end flush starts at the whole trailing unexplored run, not one cell", () => {
	const fog = new FogRenderer();
	const fills = [];
	fog.fillFog = (p, n, flags) => fills.push([p.x, p.y, n * 32, flags]);
	fog.drawVisibleCell = () => {};
	fog.drawExploredCell = () => {};
	// x=0 explored+visible · x=1 explored+shrouded · x=2,3 unexplored
	fog.drawFog(oneRow([0, 1], [0]));
	assert.deepEqual(fills, [
		[32, 0, 32, TRANSPARENT_FOG], // the shrouded cell, flushed when x=2 turns out unexplored
		[64, 0, 64, OPAQUE_FOG], // both trailing unexplored cells in one fill, from x=2
	]);
});
