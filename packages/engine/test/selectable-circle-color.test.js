// SPDX-License-Identifier: GPL-2.0-or-later
// Pins Selectable::DrawCircle's colors (Selectable.cpp:32–59): hovered circles blend
// through GlobalColorCycle (:45); PCs dim only the exact base EA colors (:48).

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorGreen } from "@gemrb-js/formats/core/RGBAColor.js";
import { ScriptableType } from "../src/core/Core.js";
import { globalColorCycle } from "../src/core/GUI/GUIAnimation.js";
import { Selectable } from "../src/core/Scriptable/Selectable.js";

function circle(drawn) {
	const s = new Selectable(ScriptableType.ST_ACTOR, {
		videoDriver: { drawEllipse: (_r, col) => drawn.push(col), blitSprite: () => {} },
	});
	s.circleSize = 1;
	s.sizeFactor = 1;
	s.circleSize2Radius = () => 1;
	s.Pos = new Point(10, 10);
	return s;
}

test("DrawCircle: a hovered circle follows GlobalColorCycle.Blend", () => {
	const drawn = [];
	const s = circle(drawn);
	s.Over = true;
	s.overColor = new Color(0xff, 0xff, 0xff, 0xff);
	s.selectedColor = new Color(0, 0, 0, 0xff);
	const saved = globalColorCycle.step;
	try {
		for (const step of [0, 4, 8]) {
			globalColorCycle.step = step;
			s.drawCircle(new Point());
		}
	} finally {
		globalColorCycle.step = saved;
	}
	assert.deepEqual(
		drawn.map((c) => c.r),
		[0, 0x7f, 0xff],
		"step/8 of the over color (was a fixed midpoint)",
	);
});

test("DrawCircle: a PC dims only exact base colors (alpha included)", () => {
	const drawn = [];
	const s = circle(drawn);
	s.isPC = () => true;
	s.overColor = new Color(1, 2, 3, 0xff);
	s.selectedColor = new Color(ColorGreen.r, ColorGreen.g, ColorGreen.b, ColorGreen.a);
	s.drawCircle(new Point());
	s.selectedColor = new Color(0, 0xff, 0, 0x80); // same RGB, other alpha
	s.drawCircle(new Point());
	assert.equal(drawn[0].r, 1, "base green dims to the over color");
	assert.equal(drawn[1].a, 0x80, "different alpha is not ColorGreen: no dimming");
});
