// Synthetic pins for Map::SpawnsAlive (any live spawned actor) + SelectActors
// (EA < EA_CONTROLLABLE -> select), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { AreaMap } from "../src/core/Map.js";

test("SpawnsAlive: live spawned actor -> true; none -> false", () => {
	const yes = { actors: [{ validTarget: () => true, Spawned: true }] };
	assert.equal(AreaMap.prototype.spawnsAlive.call(yes), true);
	const no = { actors: [{ validTarget: () => true, Spawned: false }] };
	assert.equal(AreaMap.prototype.spawnsAlive.call(no), false);
	const dead = { actors: [{ validTarget: () => false, Spawned: true }] };
	assert.equal(AreaMap.prototype.spawnsAlive.call(dead), false);
});

test("SelectActors: controllable EA selected", () => {
	const selected = [];
	const pc = { Modified: { [IE.IE_EA]: 2 } };
	const ctx = { actors: [pc], services: { game: { selectActor: (a) => selected.push(a) } } };
	AreaMap.prototype.selectActors.call(ctx);
	assert.deepEqual(selected, [pc]);
});
