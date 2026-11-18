// Synthetic pins for Actor::SetPortrait (S/M suffix termination) + CopyPortrait
// ("none" fallback -> null), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

test("SetPortrait: both portraits get S/M suffix when which=0", () => {
	const ctx = { InParty: 0, services: {} };
	Actor.prototype.setPortrait.call(ctx, "ABCDEFGH", 0);
	assert.equal(ctx.SmallPortrait, "ABCDEFGS");
	assert.equal(ctx.LargePortrait, "ABCDEFGM");
});

test("CopyPortrait: none fallback -> null", () => {
	assert.equal(Actor.prototype.copyPortrait.call({ SmallPortrait: "none" }, 1), null);
});
