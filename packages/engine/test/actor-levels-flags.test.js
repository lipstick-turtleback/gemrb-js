// Synthetic pins for Actor::ListLevels (IWD2 multi-class levels) + SetRunFlags
// (RUNFLAGS mask), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";

test("ListLevels: non-IWD2 -> []; IWD2 collects nonzero class levels", () => {
	assert.deepEqual(Actor.prototype.listLevels.call({ third: false }), []);
	const ctx = { third: true, getClassLevel: (i) => (i === 0 ? 5 : i === 3 ? 2 : 0) };
	assert.deepEqual(Actor.prototype.listLevels.call(ctx), [5, 2]);
});

test("SetRunFlags: replaces only RUNFLAGS bits", () => {
	const ctx = { InternalFlags: 0xffff };
	Actor.prototype.setRunFlags.call(ctx, IF.RUNNING);
	assert.equal(ctx.InternalFlags & IF.RUNFLAGS, IF.RUNNING & IF.RUNFLAGS);
	assert.equal(ctx.InternalFlags & ~IF.RUNFLAGS, 0xffff & ~IF.RUNFLAGS);
});
