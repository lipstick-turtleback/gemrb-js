// Synthetic pin for FogRenderer::DrawVisibleCell/DrawExploredCell edge-direction law
// (FogRenderer.cpp:118–184): north-neighbour uncovered -> N border; all covered -> none.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { FogDirection, FogRenderer, TRANSPARENT_FOG } from "../src/core/FogRenderer.js";

const mk = (visible) => {
	const calls = [];
	return {
		calls,
		ctx: {
			isUncovered: (p) => visible.has(`${p.x},${p.y}`),
			// the per-cell scratch forms the cell draws use (ALC-1, r2190)
			isUncoveredAt: (x, y) => visible.has(`${x},${y}`),
			convertFogPointToScreen: (x, y) => ({ x, y }),
			cellToScreen: (x, y) => ({ x, y }),
			drawFogCellByDirection: (sp, dirs, flags) => {
				calls.push({ dirs, flags });
				return true;
			},
			fillFog: () => {
				calls.push({ fill: true });
			},
			videoCanRenderGeometry: false,
		},
	};
};

test("DrawVisibleCell: uncovered north neighbour -> N transparent border", () => {
	// cell (1,1) visible; (1,0) not; west/south/east visible
	const t = mk(new Set(["1,1", "0,1", "1,2", "2,1"]));
	FogRenderer.prototype.drawVisibleCell.call(t.ctx, { x: 1, y: 1 }, {});
	assert.equal(t.calls.length, 1);
	assert.equal(t.calls[0].dirs, FogDirection.N);
	assert.equal(t.calls[0].flags, TRANSPARENT_FOG);
});

test("DrawVisibleCell: all neighbours visible -> no border", () => {
	const t = mk(new Set(["1,1", "1,0", "0,1", "1,2", "2,1"]));
	FogRenderer.prototype.drawVisibleCell.call(t.ctx, { x: 1, y: 1 }, {});
	assert.equal(t.calls.length, 0);
});

test("DrawExploredCell: uncovered west+south -> W|S blended border", () => {
	const t = mk(new Set(["1,1", "1,0", "2,1"])); // west(0,1), south(1,2) uncovered
	FogRenderer.prototype.drawExploredCell.call(t.ctx, { x: 1, y: 1 }, {});
	assert.equal(t.calls[0].dirs, FogDirection.W | FogDirection.S);
});
