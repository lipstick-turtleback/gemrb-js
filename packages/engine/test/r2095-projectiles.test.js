// SPDX-License-Identifier: GPL-2.0-or-later
// r2095 pins: the round-8 projectile findings.
//
// PROJ-1 — `Map::UpdateProjectiles` (Map.cpp:1610–1621) walks a `std::list` with an iterator
// bound to the node it updated, so a projectile may insert children into that same list
// (`Map::AddProjectile`, Map.cpp:2475–2483, inserts before the first entry whose height is
// >= the new one) without disturbing the walk. The port walked a numeric index instead.
// PROJ-2 — `fx_remove_projectile`'s `HandleProjectile` lambda (FXOpcodes.cpp:7472–7485)
// declares `piter` and never advances it, so every pass re-reads `projectiles.front()`.
import assert from "node:assert/strict";
import test from "node:test";
import { AreaMap } from "../src/core/Map.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

/** A fake projectile whose `update()` may run a hook, like a spawner inserting children. */
function fakeProjectile(id, { intact = true, onUpdate = null } = {}) {
	const pro = {
		id,
		updated: 0,
		update() {
			pro.updated++;
			onUpdate?.(pro);
		},
		isStillIntact() {
			return intact;
		},
		getType: () => pro.type,
		pointInRadius: () => true,
		cleanup() {
			pro.cleaned = true;
			pro.state = "expired";
		},
	};
	return pro;
}

test("PROJ-1a: an expiring spawner erases itself, never the child it just inserted (Map.cpp:1613–1620)", () => {
	const map = Object.create(AreaMap.prototype);
	const log = [];
	const child = fakeProjectile("child");
	const spawner = fakeProjectile("spawner", {
		intact: false,
		onUpdate(pro) {
			if (pro.updated > 1) return;
			// equal height sorts before the spawner, exactly as AddProjectile inserts it
			map.projectiles.unshift(child);
			log.push("spawned");
		},
	});
	map.projectiles = [spawner];
	map.updateProjectiles();
	assert.deepEqual(
		map.projectiles.map((p) => p.id),
		["child"],
		"the expired spawner is gone and the child survives",
	);
	assert.equal(spawner.updated, 1, "the spawner is updated exactly once");
	assert.equal(child.updated, 0, "and the child it inserted ahead of it waits for the next tick");
	assert.deepEqual(log, ["spawned"]);
});

test("PROJ-1b: a surviving spawner is not updated twice by its own insert (:1613–1618)", () => {
	const map = Object.create(AreaMap.prototype);
	const child = fakeProjectile("child");
	const spawner = fakeProjectile("spawner", {
		onUpdate(pro) {
			if (pro.updated > 1) return;
			map.projectiles.unshift(child);
		},
	});
	const tail = fakeProjectile("tail");
	map.projectiles = [spawner, tail];
	map.updateProjectiles();
	assert.equal(spawner.updated, 1, "the spawner runs once (the old numeric walk ran it twice)");
	assert.equal(child.updated, 0, "children sorted ahead of it are the unvisited prefix");
	assert.equal(tail.updated, 1, "the walk still reaches the entry after it");
});

test("PROJ-2: opcode 0x111 only inspects the head, as the oracle's un-advanced piter does (FXOpcodes.cpp:7472–7485)", () => {
	const head = fakeProjectile("head");
	head.type = 99; // a different projectile type
	const behind = fakeProjectile("behind");
	behind.type = 7;
	const area = { projectiles: [head, behind] };
	const owner = { getCurrentArea: () => area };
	const descs = buildFxOpcodes({});
	const desc = descs.find((entry) => entry.name === "RemoveProjectile");
	assert.ok(desc, "the RemoveProjectile row is registered");
	desc.fn(owner, null, { Pos: { x: 0, y: 0 }, Parameter1: 7, Parameter2: 2, Resource: "" });
	assert.equal(head.cleaned, undefined, "the head is a different type and is left alone");
	assert.equal(behind.cleaned, undefined, "a matching projectile behind the head keeps flying");

	// the same effect with the matching projectile at the head cleans it
	const front = fakeProjectile("front");
	front.type = 7;
	area.projectiles = [front, behind];
	desc.fn(owner, null, { Pos: { x: 0, y: 0 }, Parameter1: 7, Parameter2: 2, Resource: "" });
	assert.equal(front.cleaned, true, "the head is cleaned");
});
