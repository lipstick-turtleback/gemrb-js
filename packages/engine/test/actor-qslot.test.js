// Synthetic pin for Actor::IWD2GemrbQslot (IWD2->GemRB quickslot table, bounds -> 0),
// Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

test("IWD2GemrbQslot: raw without translation; table with; bounds 0", () => {
	const raw = { PCStats: { QSlots: [0, 0, 2] }, svc: () => ({ qSlotTranslation: false }) };
	assert.equal(Actor.prototype.iWD2GemrbQslot.call(raw, 2), 2);
	const tr = { PCStats: { QSlots: [0, 0, 0, 2] }, svc: () => ({ qSlotTranslation: true }) };
	assert.equal(Actor.prototype.iWD2GemrbQslot.call(tr, 3), 20);
	assert.equal(Actor.prototype.iWD2GemrbQslot.call(raw, 9), 0);
});
