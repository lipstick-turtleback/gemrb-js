// Synthetic pin for Actor::SetLeader (Actor.cpp): records LastFollowed + FollowOffset.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

test("SetLeader: LastFollowed + FollowOffset", () => {
	const ctx = { objects: {} };
	Actor.prototype.setLeader.call(ctx, { getGlobalID: () => 7 }, 3);
	assert.equal(ctx.objects.LastFollowed, 7);
	assert.deepEqual([ctx.FollowOffset.x, ctx.FollowOffset.y], [3, 3]); // a Point (Actor.h:502)
});
