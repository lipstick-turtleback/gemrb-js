// SPDX-License-Identifier: GPL-2.0-or-later
// Map's small list accessors and sparkle/VVC queries (Map.cpp:244–251,
// 720–726, 777–918, 1588–1600, 2210–2220, 2503–2557, 3315–3328).

import assert from "node:assert/strict";
import test from "node:test";
import { AreaMap } from "../src/core/Map.js";
import { P_EMPTY, P_FADE } from "../src/core/Particles.js";
import { Point } from "../src/core/Region.js";
import { IE_CONTAINER_PILE } from "../src/core/Scriptable/Container.js";

/** A bare map: the accessors only read the fields they are given. */
const bareMap = (fields = {}, services = {}) =>
	Object.assign(Object.create(AreaMap.prototype), { services, ...fields });

test("FadeSparkle fades or empties only the first matching particle (Map.cpp:3315–3328)", () => {
	const particle = (x) => ({
		phase: -1,
		matchPos: (p) => p.x === x,
		setPhase(v) {
			this.phase = v;
		},
	});
	const particles = [particle(1), particle(2), particle(2)];
	const map = bareMap({ particles });
	map.fadeSparkle(new Point(2, 0), false);
	assert.deepEqual(
		particles.map((p) => p.phase),
		[-1, P_FADE, -1],
	);
	map.fadeSparkle(new Point(1, 0), true);
	assert.equal(particles[0].phase, P_EMPTY);
});

test("GetNextPile skips non-pile containers and advances the index (Map.cpp:777–788)", () => {
	const containers = [
		{ containerType: 1 },
		{ containerType: IE_CONTAINER_PILE },
		{ containerType: 2 },
	];
	const map = bareMap({ tileMap: { getContainers: () => containers } });
	const first = map.getNextPile(0);
	assert.equal(first.pile, containers[1]);
	assert.equal(first.index, 2);
	assert.equal(map.getNextPile(first.index).pile, null);
});

test("GetNextTrap / GetTrapCount count dormant traps; flags 1 finds AOE clouds (Map.cpp:874–907)", () => {
	const pro = (waiting, Extension = null) => ({ isWaitingForTrigger: () => waiting, Extension });
	const projectiles = [pro(true), pro(false, {}), pro(false), pro(true)];
	const map = bareMap({ projectiles });
	assert.equal(map.getTrapCount(0), 2);
	const aoe = map.getNextTrap(0, 1);
	assert.equal(aoe.trap, projectiles[1]);
	assert.equal(aoe.iter, 2);
});

test("AddAnimation and AddVVCell keep height / y order (Map.cpp:1588–1600,2532–2536)", () => {
	const map = bareMap({ animations: [], vvcCells: [] });
	for (const h of [5, 1, 3]) map.addAnimation({ Name: `A${h}`, getHeight: () => h });
	assert.deepEqual(
		map.animations.map((a) => a.Name),
		["A1", "A3", "A5"],
	);
	assert.equal(map.getAnimation("A3"), map.animations[1]);
	assert.equal(map.getAnimation("NONE"), null);
	for (const y of [20, 10, 15]) map.addVVCell({ Pos: new Point(0, y), ResName: `V${y}` });
	assert.deepEqual(
		map.vvcCells.map((v) => v.Pos.y),
		[10, 15, 20],
	);
});

test("HasVVCCell returns the longest remaining duration at a point (Map.cpp:2503–2523)", () => {
	const sca = (duration, frame) => ({
		getSequenceDuration: () => duration,
		getCurrentFrame: () => frame,
	});
	const here = new Point(5, 5);
	const vvcCells = [
		{ Pos: here, ResName: "SPARK", getSingleObject: () => sca(30, 10) },
		{ Pos: here, ResName: "SPARK", getSingleObject: () => sca(50, 5) },
		{ Pos: new Point(9, 9), ResName: "SPARK", getSingleObject: () => sca(99, 0) },
		{ Pos: here, ResName: "OTHER", getSingleObject: () => null },
	];
	const map = bareMap({ vvcCells });
	assert.equal(map.hasVVCCell("SPARK", here), 45);
	assert.equal(map.hasVVCCell("OTHER", here), 1, "a multi-object VEF counts as present");
	assert.equal(map.hasVVCCell("SPARK", new Point(-1, -1)), 99, "an invalid point matches anywhere");
	assert.equal(map.hasVVCCell("NONE", here), 0);
});

test("SpawnsAlive only counts living, scheduled spawned actors (Map.cpp:2210–2220)", () => {
	const actor = (valid, Spawned) => ({ validTarget: () => valid, Spawned });
	assert.equal(bareMap({ actors: [actor(false, true), actor(true, false)] }).spawnsAlive(), false);
	assert.equal(bareMap({ actors: [actor(true, true)] }).spawnsAlive(), true);
});

test("GetReverbProperties falls back to the generic preset (Map.cpp:244–251)", () => {
	assert.deepEqual(bareMap().getReverbProperties(), { type: 0, enabled: true });
	const properties = { type: 7, enabled: false };
	assert.equal(bareMap({ reverb: { properties } }).getReverbProperties(), properties);
});

test("AdjustPositionNavmap snaps through the searchmap tile centre (Map.cpp:2673–2678)", () => {
	const seen = [];
	const map = bareMap();
	map.adjustPosition = (smpt) => {
		seen.push([smpt.x, smpt.y]);
		smpt.x += 1; // a free tile one step east
	};
	const goal = new Point(37, 25);
	assert.equal(map.adjustPositionNavmap(goal), goal, "goal is updated in place");
	assert.deepEqual(seen, [[2, 2]]);
	assert.deepEqual([goal.x, goal.y], [3 * 16 + 8, 2 * 12 + 6]);
	map.adjustPositionNavmap(new Point(-5, -5));
	assert.deepEqual(seen[1], [0, 0], "C++ division truncates toward zero");
});

test("HandleAutopauseForVisible ORs IF_TRIGGER_AP into the flags (Map.cpp:1704–1716)", async () => {
	const { IF, Scriptable } = await import("../src/core/Scriptable/Scriptable.js");
	const { IE } = await import("../src/includes/ie_stats.js");
	const pauses = [];
	const map = bareMap({}, { autopause: (why, who) => pauses.push(who), hasFeature: () => false });
	const enemy = Object.assign(Object.create(Scriptable.prototype), {
		InternalFlags: IF.ACTIVE,
		Modified: { [IE.IE_EA]: 255 },
	});
	assert.equal(map.handleAutopauseForVisible(enemy, true), true);
	assert.equal(enemy.InternalFlags, IF.ACTIVE | IF.TRIGGER_AP, "other flags survive");
	assert.deepEqual(pauses, [enemy]);
	map.handleAutopauseForVisible(enemy, true);
	assert.equal(pauses.length, 1, "already triggered: no second pause");
	enemy.Modified[IE.IE_EA] = 128; // neutral
	assert.equal(map.handleAutopauseForVisible(enemy, true), false);
});

test("SetInternalFlag keeps the flags on an unknown BitOp (globals.h:228–250)", async () => {
	const { Scriptable } = await import("../src/core/Scriptable/Scriptable.js");
	const s = Object.assign(Object.create(Scriptable.prototype), { InternalFlags: 5 });
	s.setInternalFlag(2);
	assert.equal(s.InternalFlags, 5);
});

test("ResolveTerrainSound picks the material column of a case-insensitive group (Map.cpp:648–676)", () => {
	const rows = ["HEADER0", "HEADER1", "WAL_04"];
	const terrain = {
		getRowCount: () => rows.length,
		getRowName: (r) => rows[r],
		queryField: (r, c) => `${rows[r]}_${c}`,
	};
	const seen = [];
	const map = bareMap(
		{ tileProps: { queryMaterial: (sp) => (seen.push([sp.x, sp.y]), 3) } },
		{ gameData: { loadTable: () => terrain } },
	);
	assert.equal(map.resolveTerrainSound("wal_04", new Point(40, 30)), "WAL_04_3");
	assert.deepEqual(seen, [[2, 2]], "queried at the searchmap point");
	assert.equal(map.resolveTerrainSound("OTHER", new Point(0, 0)), "");
});

test("PurgeArea keeps critical pile items and drops emptied piles' stencils (Map.cpp:2025–2082)", async () => {
	const { IE_INV_ITEM } = await import("../src/core/Inventory.js");
	const slots = [{ Flags: IE_INV_ITEM.CRITICAL }, { Flags: 0 }];
	const pile = {
		containerType: IE_CONTAINER_PILE,
		inventory: {
			getSlotCount: () => slots.length,
			getSlotItem: (i) => slots[i],
			removeItem: (i) => slots.splice(i, 1)[0],
		},
	};
	const stencils = new Map([[pile, "stencil"]]);
	const map = bareMap(
		{
			actors: [],
			InternalFlags: 0,
			objectStencils: stencils,
			tileMap: { getContainers: () => [pile], cleanupContainer: () => false },
		},
		{ game: { gameTime: 0 } },
	);
	map.purgeArea(true);
	assert.deepEqual(slots, [{ Flags: IE_INV_ITEM.CRITICAL }]);
	assert.equal(stencils.size, 0, "upstream erases the stencil of every container visited");
});

test("Sparkle builds a Particles system ordered by height (Map.cpp:3330–3380)", async () => {
	const { SPARKLE_PUFF, SPARKLE_SHOWER } = await import("../src/core/Map.js");
	const { SP_PATH, SP_SPAWN, SP_TYPE, P_GROW } = await import("../src/core/Particles.js");
	const made = [];
	const map = bareMap(
		{ particles: [] },
		{
			game: { gameTime: 1000 },
			createCharAnimations: (id, armour) => (made.push([id, armour]), {}),
		},
	);
	map.sparkle(50, 8, SPARKLE_SHOWER, new Point(100, 200));
	map.sparkle(50, 12, SPARKLE_PUFF | 0x10000, new Point(100, 100), 0x1234, 10);
	const [puff, shower] = map.particles;
	assert.deepEqual(
		[shower.type, shower.path, shower.spawn_type, shower.timetolive],
		[SP_TYPE.POINT, SP_PATH.FALL, SP_SPAWN.FULL, 50],
	);
	assert.deepEqual([shower.pos.x, shower.pos.y, shower.pos.w, shower.pos.h], [80, 170, 40, 30]);
	assert.equal(shower.phase, P_GROW);
	assert.deepEqual(
		[puff.type, puff.path, puff.timetolive, puff.colorIdx],
		[SP_TYPE.BITMAP, SP_PATH.FOUNT, 1010, 12],
		"the high type word is ignored; ttl is GameTime + Zpos",
	);
	assert.deepEqual(made, [[0x1234, 0]], "SetBitmap builds CharAnimations(FragAnimID, 0)");
	assert.equal(puff.owner, map);
});
