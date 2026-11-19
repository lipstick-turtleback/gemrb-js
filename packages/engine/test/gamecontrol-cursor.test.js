// Synthetic pins for GameControl::IsDisabledCursor (gray flag) + Scroll (viewport delta
// delegation), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";

test("IsDisabledCursor: gray cursor disables", () => {
	const gray = { services: {}, lastCursor: IE_CURSOR.IE_CURSOR_GRAY };
	assert.equal(GameControl.prototype.isDisabledCursor.call(gray), true);
	const normal = { services: {}, lastCursor: 0 };
	assert.equal(GameControl.prototype.isDisabledCursor.call(normal), false);
});

test("Scroll: moves viewport by delta", () => {
	let move = null;
	const ctx = {
		viewport: { origin: { x: 10, y: 20 } },
		moveViewportTo: (p, f) => {
			move = { p, f };
		},
	};
	GameControl.prototype.scroll.call(ctx, { x: 5, y: 6 });
	assert.deepEqual([move.p.x, move.p.y], [15, 26]);
	assert.equal(move.f, false);
});
