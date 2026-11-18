// Synthetic pins for GameControl::MakeSelection (deselect-then-select highlighted) +
// SelectionRect (1x1 when not dragging), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("MakeSelection: clears then selects highlighted", () => {
	const calls = [];
	const act = { setOver: () => {} };
	const ctx = {
		highlighted: [act],
		services: { game: { selectActor: (a, b) => calls.push([a, b]) } },
	};
	GameControl.prototype.makeSelection.call(ctx, false);
	assert.deepEqual(calls, [
		[null, false],
		[act, true],
	]);
});

test("SelectionRect: 1x1 at mouse when not dragging", () => {
	const ctx = { gameMousePos: () => ({ x: 5, y: 6 }), isSelectionRect: false };
	const r = GameControl.prototype.selectionRect.call(ctx);
	assert.equal(r.w, 1);
	assert.equal(r.x, 5);
});
