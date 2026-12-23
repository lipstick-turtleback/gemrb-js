// Map::DeleteActor (Map.cpp:1773–1795) canonical pin — stop, LeaveParty,
// search-map footprint, area reference, stencil, splice.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("deleteActor tears the actor down and drops it from the area (:1773–1795)", () => {
	const calls = [];
	const actor = {
		AreaName: "ar0601",
		stop: () => calls.push("stop"),
		setMap: (m) => calls.push(`setMap:${m}`),
	};
	const ctx = {
		actors: [actor],
		objectStencils: new Map([[actor, ["stencil"]]]),
		forgetStencil: AreaMap.prototype.forgetStencil,
		videoDriver: () => ({ destroyBuffer: (b) => calls.push(`free:${b}`) }),
		services: {
			game: { leaveParty: (a) => calls.push(`leaveParty:${a.AreaName}`) },
			clearSearchMapFor: () => calls.push("clearSearch"),
		},
		clearSearchMapFor: () => calls.push("clearSearch"),
	};
	AreaMap.prototype.deleteActor.call(ctx, 0);
	assert.deepEqual(calls, [
		"stop",
		"leaveParty:ar0601",
		"clearSearch",
		"setMap:null",
		"free:stencil",
	]);
	assert.equal(actor.AreaName, "", "AreaName.Reset (:1785)");
	assert.equal(ctx.objectStencils.has(actor), false, ":1786");
	assert.equal(ctx.actors.length, 0, ":1793");
});

test("deleteActor honours the injected leaveParty seam", () => {
	const actor = { AreaName: "x", stop: () => {}, setMap: () => {} };
	const ctx = {
		actors: [actor],
		objectStencils: new Map(),
		forgetStencil: AreaMap.prototype.forgetStencil,
		services: {
			leaveParty: (a, g) => assert.equal(g, ctx.services.game),
			game: { id: 1 },
			clearSearchMapFor: () => {},
		},
		clearSearchMapFor: () => {},
	};
	AreaMap.prototype.deleteActor.call(ctx, 0);
	assert.equal(ctx.actors.length, 0);
});
