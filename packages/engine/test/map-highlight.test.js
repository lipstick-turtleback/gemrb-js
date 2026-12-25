// Synthetic pin for Map::DrawHighlightables (piles skipped; closed-door containers
// skipped; highlighted containers draw outline), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("DrawHighlightables: pile skipped; highlighted drawn; closed door skipped", () => {
	let drawn = 0;
	const hlCenter = {};
	const doorCenter = {};
	const hl = {
		containerType: 1,
		Highlight: true,
		BBox: { center: () => hlCenter },
		drawOutline: () => drawn++,
	};
	const pile = { containerType: 4, Highlight: true, drawOutline: () => drawn++ };
	const behindDoor = {
		containerType: 1,
		Highlight: true,
		BBox: { center: () => doorCenter },
		drawOutline: () => drawn++,
	};
	const ctx = {
		tileMap: {
			getContainers: () => [pile, hl, behindDoor],
			getDoor: (p) => (p === doorCenter ? { Flags: 0 } : null),
		},
	};
	AreaMap.prototype.drawHighlightables.call(ctx, { origin: { x: 0, y: 0 } });
	assert.equal(drawn, 1);
});

test("EMPTYCOLOR-1: the switch of the options window decides about grey for an empty container", () => {
	const color = (bits) => {
		const box = {
			containerType: 1,
			BBox: { center: () => ({}) },
			inventory: { getSlotCount: () => 0 },
			drawOutline() {},
		};
		const ctx = {
			debugFlags: 2, // DEBUG_SHOW_CONTAINERS
			tileMap: { getContainers: () => [box], getDoor: () => null },
			services: {
				getDictionaryValue: (_name, otherwise) => bits ?? otherwise,
				displaymsg: { getColor: (c) => c },
			},
		};
		AreaMap.prototype.drawHighlightables.call(ctx, { origin: { x: 0, y: 0 } });
		return box.outlineColor;
	};
	assert.notEqual(color(31), color(30));
	assert.equal(color(undefined), color(31), "on unless turned off");
});
