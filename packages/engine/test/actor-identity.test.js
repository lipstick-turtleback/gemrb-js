// Synthetic pins for Actor::DestroySelf (CLEANUP + removalTime), GetClassID (IWD2 class
// table), SetName (strref overload), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";

test("DestroySelf: CLEANUP flag + removalTime 0", () => {
	const ctx = { InternalFlags: 0, Timers: {}, area: null };
	Actor.prototype.destroySelf.call(ctx);
	assert.ok(ctx.InternalFlags & IF.CLEANUP);
	assert.equal(ctx.Timers.removalTime, 0);
});

test("GetClassID: IWD2 class table lookup", () => {
	const ctx = { services: { classesiwd2: [5, 7] } };
	assert.equal(Actor.prototype.getClassID.call(ctx, 1), 7);
	assert.equal(Actor.prototype.getClassID.call(ctx, 99), 0);
});

test("SetName: strref overload records Long/ShortStrRef", () => {
	const ctx = { services: { getString: () => "Bob" } };
	Actor.prototype.setName.call(ctx, 123, 0);
	assert.equal(ctx.LongStrRef, 123);
	assert.equal(ctx.ShortStrRef, 123);
});
