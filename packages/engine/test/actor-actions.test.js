// Synthetic pins for Actor::SetDefaultActions (DefaultButtons) + Untargetable
// (SF_TARGETS_INVISIBLE bypass), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor, CFGCache, DefaultButtons } from "../src/core/Scriptable/Actor.js";

test("SetDefaultActions: rewrites the static DefaultButtons and CFGCache (Actor.cpp:308–314)", () => {
	const savedRow = [...DefaultButtons];
	const savedQ = CFGCache.qSlotTranslation;
	try {
		Actor.prototype.setDefaultActions.call({}, 7, 1, 2, 3);
		assert.deepEqual(DefaultButtons.slice(0, 3), [1, 2, 3]);
		assert.deepEqual(DefaultButtons.slice(3), savedRow.slice(3), "the rest is untouched");
		assert.equal(CFGCache.qSlotTranslation, 7);
	} finally {
		DefaultButtons.splice(0, DefaultButtons.length, ...savedRow);
		CFGCache.qSlotTranslation = savedQ;
	}
});

test("Untargetable: targets-invisible spell bypasses invisibility", () => {
	const ctx = {
		services: { gameData: { getSpell: () => ({ Flags: 0x1000000 }) } },
		isInvisibleTo: () => true,
	};
	assert.equal(Actor.prototype.untargetable.call(ctx, "x", {}), false);
	const noSpell = { services: { gameData: { getSpell: () => null } }, isInvisibleTo: () => true };
	assert.equal(Actor.prototype.untargetable.call(noSpell, "x", {}), true);
});
