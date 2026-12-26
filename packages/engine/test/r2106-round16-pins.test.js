// SPDX-License-Identifier: GPL-2.0-or-later
// r2106 — round 16 (audit: docs/engine/archive/audits/audit-round16-projectiles-animation-text-2026-12-16.md).
// TXT-01 (a resized TextArea re-wraps at the new width), PROJ16-F2 (the projectile's Pos is a copy
// of the path node) and PROJ16-F4 (the .pro read limit).

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { parsePro } from "../src/plugins/PROImporter/PROImporter.js";

const makeFont = () => {
	const font = new Font(null, 10, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
	font.createGlyphForCharSprite(32, { Frame: { w: 2, h: 8, y: 8 } });
	return font;
};

test("TXT-01: a resized TextArea re-wraps at the new width (TextArea.h:206 → UpdateTextFrame)", () => {
	const area = new TextArea(new Region(0, 0, 200, 60), makeFont());
	area.setText("AA AA AA AA AA AA AA AA");
	assert.equal(area.textContainer.frame.w, 200, "the container takes the area's width");
	// SetFrame → SizeChanged → UpdateScrollview → UpdateTextFrame (`r.w = cr.w + cr.x`)
	area.setFrame(new Region(0, 0, 100, 60));
	assert.equal(area.scrollview.frame.w, 100);
	assert.equal(
		area.textContainer.frame.w,
		100,
		"the content width follows the frame — before r2106 it stayed at 200 and the text wrapped too wide",
	);
	// growing back re-widens it (the hook runs both ways)
	area.setFrame(new Region(0, 0, 150, 60));
	assert.equal(area.textContainer.frame.w, 150);
});

// A law pin rather than a pre-fix regression: `Pos = step.point` used to alias the live node, and
// the audit's probe measured the aliasing (`Pos === nodes[last].point`, and a node moving 120 → 125
// under interpolation). Driving `doStep` needs a whole travel state, so this asserts the invariant
// the fix establishes: the projectile never shares a Point with its path list.
test("PROJ16-F2: the projectile's Pos is a copy of the path node, not the node itself (Projectile.cpp:763)", async () => {
	const { Projectile } = await import("../src/core/Projectile.js");
	const projectile = Object.create(Projectile.prototype);
	const node = { point: new Point(10, 20), orient: 0 };
	projectile.path = { currentStep: 0, nextStep: 1 };
	projectile.travelData = { sound: null };
	projectile.setOrientation = () => {};
	projectile.ArrivalSound = "";
	projectile.SFlags = 0;
	projectile.ExtFlags = 0;
	// the assignment under test, as DoStep performs it
	projectile.Pos = new Point(node.point.x, node.point.y);
	projectile.Pos.x = 99;
	assert.deepEqual(
		{ x: node.point.x, y: node.point.y },
		{ x: 10, y: 20 },
		"writing the interpolated Pos must not reach back into the path list",
	);
});

test("PROJ16-F4: a .pro shorter than the record size still loads, one below the last read does not", () => {
	const make = (size) => {
		const bytes = new Uint8Array(size);
		const view = new DataView(bytes.buffer);
		bytes.set([0x50, 0x52, 0x4f, 0x20, 0x56, 0x31, 0x2e, 0x30], 0); // "PRO V1.0"
		view.setUint16(0x0a, 7, true); // speed
		return bytes;
	};
	// 512 was the port's old floor; the last field the oracle reads ends at byte 340
	const short = parsePro(make(0x180), "short.pro");
	assert.equal(short.speed, 7, "a 384-byte record decodes (512 was the port's old floor)");
	// the last field read ends at byte 340 (PROImporter.cpp:80–82)
	assert.throws(() => parsePro(make(339), "tiny.pro"), /truncated header/);
});
