// Synthetic pins for Actor::SetDefaultActions (DefaultButtons) + Untargetable
// (SF_TARGETS_INVISIBLE bypass), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

test("SetDefaultActions: stores the three button slots", () => {
	const svc = {};
	const ctx = { svc: () => svc };
	Actor.prototype.setDefaultActions.call(ctx, 7, 1, 2, 3);
	assert.deepEqual(ctx.DefaultButtons, [1, 2, 3]);
	assert.equal(svc.qSlotTranslation, 7);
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
