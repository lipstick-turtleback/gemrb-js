// Synthetic pins for Actor::GetActorNameByID (null -> "<NULL>") + Disabled (no
// cant-use effect -> -1), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

test("GetActorNameByID: missing -> <NULL>; present -> script name", () => {
	assert.equal(Actor.prototype.getActorNameByID.call({ getCurrentArea: () => null }, 1), "<NULL>");
	const ctx = {
		getCurrentArea: () => ({ getActorByGlobalID: () => ({ getScriptName: () => "Bob" }) }),
	};
	assert.equal(Actor.prototype.getActorNameByID.call(ctx, 1), "Bob");
});

test("Disabled: no cant-use effect -> -1", () => {
	const ctx = {
		fxqueue: {
			hasEffectWithResource: () => null,
			hasEffectWithParam: () => null,
			hasEffectWithSource: () => null,
		},
		services: {},
	};
	assert.equal(Actor.prototype.disabled.call(ctx, "x", 0), -1);
});
