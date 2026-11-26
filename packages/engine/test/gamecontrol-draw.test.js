// Synthetic pins for GameControl::DrawFormation (reticle at formation point minus
// viewport) + DisplayString (empty overHead skip; else display), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("DrawFormation: reticle at formation point minus viewport origin", () => {
	let pt = null;
	const ctx = {
		getFormationPoints: () => [{ x: 10, y: 20 }],
		viewport: { origin: { x: 1, y: 2 } },
		// canonical DrawTargetReticle (Movable overload) — GameControl.cpp:382–388
		drawTargetReticleForActor: (_actor, p) => {
			pt = p;
		},
	};
	GameControl.prototype.drawFormation.call(ctx, [{}], { x: 0, y: 0 }, 0);
	assert.equal(pt.x, 9);
	assert.equal(pt.y, 18);
});

test("DisplayString: empty overHead skips; else displays", () => {
	let disp = null;
	const empty = { overHead: { empty: () => true } };
	GameControl.prototype.displayString.call({ services: {} }, empty);
	assert.equal(disp, null);
	const target = {
		overHead: {
			empty: () => false,
			isDisplaying: () => false,
			getText: () => "hi",
			display: (b) => {
				disp = b;
			},
		},
	};
	GameControl.prototype.displayString.call({ services: { getDictionary: () => 0 } }, target);
	assert.equal(disp, true);
});
