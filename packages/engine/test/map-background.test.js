// Synthetic pins for Map::SetBackground (image-mgr sprite + duration) +
// DrawOverheadText (engine-side owner walk), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("SetBackground: sprite + duration; missing -> null", () => {
	const ctx = { services: { getImageMgr: () => ({ getSprite2D: () => "BG" }) } };
	AreaMap.prototype.setBackground.call(ctx, "x", 10);
	assert.equal(ctx.Background, "BG");
	assert.equal(ctx.BgDuration, 10);
	const none = { services: { getImageMgr: () => null } };
	AreaMap.prototype.setBackground.call(none, "x", 5);
	assert.equal(none.Background, null);
});

test("DrawOverheadText walks every owner in upstream order (:1183–1201)", () => {
	const drawn = [];
	const oh = (name) => ({ draw: () => drawn.push(name) });
	const ctx = {
		tileMap: {
			getInfoPoints: () => [{ overHead: oh("ip") }],
			getContainers: () => [{ overHead: oh("cont") }],
			getDoors: () => [{ overHead: oh("door") }],
		},
		actors: [{ overHead: oh("a0") }, { overHead: oh("a1") }],
	};
	AreaMap.prototype.drawOverheadText.call(ctx);
	assert.deepEqual(
		drawn,
		["ip", "cont", "door", "a1", "a0"],
		"actors walk in reverse (:1197–1199)",
	);
	const lists = [];
	const at = (y) => ({ Pos: { x: 0, y }, overHead: { draw: (taken) => lists.push([y, taken]) } });
	AreaMap.prototype.drawOverheadText.call({ actors: [at(10), at(30), at(20)] });
	assert.deepEqual(
		lists.map(([y]) => y),
		[30, 20, 10],
		"the lower one keeps its place (OVERHEAD-1)",
	);
	assert.ok(lists.every(([, taken]) => taken === lists[0][1]));
});
