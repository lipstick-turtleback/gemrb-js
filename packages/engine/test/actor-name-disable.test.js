// Synthetic pins for Actor::GetActorNameByID (null -> "<NULL>") + Disabled (no
// cant-use effect -> ieStrRef::INVALID, the unsigned all-ones word — see r2140/INV-8:
// Actor.cpp:10245–10262 returns `ieStrRef::INVALID` and Interface.cpp:2957 tests it).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("GetActorNameByID: missing -> <NULL>; present -> script name", () => {
	assert.equal(Actor.prototype.getActorNameByID.call({ getCurrentArea: () => null }, 1), "<NULL>");
	const ctx = {
		getCurrentArea: () => ({ getActorByGlobalID: () => ({ getScriptName: () => "Bob" }) }),
	};
	assert.equal(Actor.prototype.getActorNameByID.call(ctx, 1), "Bob");
});

test("Disabled: no cant-use effect -> ieStrRef::INVALID (0xffffffff)", () => {
	const ctx = {
		fxqueue: {
			hasEffectWithResource: () => null,
			hasEffectWithParam: () => null,
			hasEffectWithSource: () => null,
		},
		services: {},
	};
	assert.equal(Actor.prototype.disabled.call(ctx, "x", 0), ieStrRef.INVALID);
	assert.equal(Actor.prototype.disabled.call(ctx, "x", 0) >>> 0, 0xffffffff);
});
