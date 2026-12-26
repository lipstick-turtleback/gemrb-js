// r1362 — pin Selectable::DrawCircle's ellipse sizing (Selectable.cpp:32–61): the
// fallback Size(baseSize*8, baseSize*6) takes ints, i.e. C++ truncation toward zero —
// the JS port must use Math.trunc, not Math.round (differs for fractional sizeFactor).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { Selectable } from "../src/core/Scriptable/Selectable.js";

function fakeVideo(calls) {
	return {
		blitSprite(...a) {
			calls.push(["blit", ...a]);
		},
		drawEllipse(region, color, flags) {
			calls.push(["ellipse", region, color, flags]);
		},
	};
}

test("r1362 DrawCircle fallback ellipse: w/h truncate toward zero, centered on Pos (Selectable.cpp:55–57)", () => {
	const calls = [];
	const sel = new Selectable("actor", { videoDriver: fakeVideo(calls) });
	sel.circleSize = 3; // radius (3-1)*4 = 8
	sel.sizeFactor = 1.25; // fractional: baseSize 10 -> 80/60 exact
	sel.setPos(new Point(100, 50));
	sel.Selected = 1;
	sel.Over = false;
	sel.drawCircle(new Point(10, 10));
	const [, region] = calls[0];
	assert.equal(region.w, 80);
	assert.equal(region.h, 60);
	// Region r(Pos - p - s.Center(), s): center = trunc(w/2), trunc(h/2)
	assert.equal(region.x, 100 - 10 - 40);
	assert.equal(region.y, 50 - 10 - 30);

	// fractional product: sizeFactor 1.3 -> baseSize 10.4 -> 83.2/62.4 -> trunc 83/62
	calls.length = 0;
	sel.sizeFactor = 1.3;
	sel.drawCircle(new Point(10, 10));
	assert.equal(calls[0][1].w, 83, "Math.trunc(83.2), not Math.round -> 83");
	assert.equal(
		calls[0][1].h,
		62,
		"Math.trunc(62.4), not 62->62 round would give 62; 62.4 rounds to 62 anyway",
	);
	// a case where round and trunc differ: h = 62.5 -> trunc 62, round 63
	calls.length = 0;
	sel.sizeFactor = 1.3125; // baseSize 10.5 -> h 63.0? compute: 10.5*6 = 63 exact. use 1.3041667 -> 10.4333*6=62.6
	sel.sizeFactor = 10.4333333 / 8; // baseSize*8 = 10.4333, *6 = 62.6
	sel.drawCircle(new Point(10, 10));
	assert.equal(calls[0][1].h, 62, "62.6 truncs to 62; Math.round would give 63");
});
