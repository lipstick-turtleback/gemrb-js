// Synthetic pins for Actor::GetNextAnimation/GetPrevAnimation (debug avatar row cycle)
// + SetFistStat, Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor, CFGCache } from "../src/core/Scriptable/Actor.js";

const mk = (row) => ({
	services: { getAvatarsCount: () => 3, getAvatarStruct: (r) => ({ AnimID: 100 + r }) },
	getAnims: () => ({ AvatarsRowNum: row }),
	setBase(i, v) {
		this.anim = v;
	},
});

test("GetNextAnimation: row-1 wrap; GetPrevAnimation: row+1 wrap", () => {
	const n = mk(1);
	Actor.prototype.getNextAnimation.call(n);
	assert.equal(n.anim, 100);
	const p = mk(2);
	Actor.prototype.getPrevAnimation.call(p);
	assert.equal(p.anim, 100, "row 3 wraps to 0");
});

test("SetFistStat: stores CFGCache.fistStat, IE_CLASS by default (Actor.cpp:110, 303–306)", () => {
	const saved = CFGCache.fistStat;
	try {
		assert.equal(saved, IE.IE_CLASS);
		Actor.prototype.setFistStat.call({}, 42);
		assert.equal(CFGCache.fistStat, 42);
	} finally {
		CFGCache.fistStat = saved;
	}
});
