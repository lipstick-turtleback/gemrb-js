// Round 671 (Batch 294): GameData color palette.
// Faithful pins for PreloadColors (GameData.cpp:999–1008), GetColor
// (GameData.cpp:1010–1017) and ModifyColor (GameData.cpp:1019–1022).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Color, ColorRed, GameData, Table } from "../src/index.js";

// colors.2da: row name → packed RGBA (r<<24 | g<<16 | b<<8 | a).
const colors = new Table("2DA V1.0\n0\nVALUE\nCOLOR1 305419896\nRED 4278190335");
const gdWith = (table, services = {}) =>
	new GameData({ loadTable: (name) => (name === "colors" ? table : null), ...services });

test("PreloadColors: colors.2da into the name → Color map (GameData.cpp:999–1008)", () => {
	const gd = gdWith(colors);
	assert.equal(gd.colors.size, 0);
	gd.preloadColors();
	assert.equal(gd.colors.size, 2);
	const c = gd.colors.get("COLOR1");
	assert.equal(c.r, 0x12);
	assert.equal(c.g, 0x34);
	assert.equal(c.b, 0x56);
	assert.equal(c.a, 0x78);
});

test("PreloadColors: missing table is a no-op (GameData.cpp:1001)", () => {
	const gd = gdWith(null);
	gd.preloadColors();
	assert.equal(gd.colors.size, 0);
});

test("GetColor: named color, default red (GameData.cpp:1010–1017)", () => {
	const gd = gdWith(colors);
	gd.preloadColors();
	assert.equal(gd.getColor("COLOR1").r, 0x12);
	assert.equal(gd.getColor("RED").r, 0xff);
	assert.equal(gd.getColor("UNKNOWN"), ColorRed, "missing name → ColorRed");
	// before preload everything is the default
	const fresh = gdWith(colors);
	assert.equal(fresh.getColor("COLOR1"), ColorRed);
});

test("ModifyColor: override a GUI color by index via GetColorName (GameData.cpp:1019–1022)", () => {
	const gd = gdWith(colors, { getColorName: (idx) => (idx === 5 ? "COLOR1" : "") });
	gd.preloadColors();
	const replacement = new Color(0xaabbccdd);
	gd.modifyColor(5, replacement);
	assert.equal(gd.getColor("COLOR1"), replacement);
	assert.equal(gd.getColor("COLOR1").r, 0xaa);
});
