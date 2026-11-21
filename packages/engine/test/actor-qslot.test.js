// Synthetic pin for Actor::IWD2GemrbQslot (IWD2->GemRB quickslot table, bounds -> 0),
// Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor, CFGCache } from "../src/core/Scriptable/Actor.js";

test("IWD2GemrbQslot: raw without translation; table with; bounds 0", () => {
	const saved = CFGCache.qSlotTranslation;
	try {
		CFGCache.qSlotTranslation = false; // CFGCache.qSlotTranslation (Actor.cpp:114)
		const raw = { PCStats: { QSlots: [0, 0, 2] } };
		assert.equal(Actor.prototype.iWD2GemrbQslot.call(raw, 2), 2);
		assert.equal(Actor.prototype.iWD2GemrbQslot.call(raw, 9), 0);
		CFGCache.qSlotTranslation = true;
		const tr = { PCStats: { QSlots: [0, 0, 0, 2] } };
		assert.equal(Actor.prototype.iWD2GemrbQslot.call(tr, 3), 20);
	} finally {
		CFGCache.qSlotTranslation = saved;
	}
});
