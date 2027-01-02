// SPDX-License-Identifier: GPL-2.0-or-later
// Small-leaf verification pins (round 936): Actor.SetColorMod (Actor.cpp:8160–8195),
// Actor.IncrementDeathVariable (Actor.cpp:5962–5972), Map.AddContainer
// (Map.cpp:3255–3268), Map.AddAnimation (Map.cpp:1570–1582).
import assert from "node:assert/strict";
import test from "node:test";
import { PaletteType } from "../src/core/CharAnimations.js";
import { AreaMap } from "../src/core/Map.js";
import { DefaultButtons } from "../src/core/Scriptable/Actor.js";
import { GUIBT_COUNT } from "../src/core/Scriptable/PCStatStruct.js";
import { Actor } from "../src/index.js";

test("SetColorMod: location 0xff sets the global modifier (Actor.cpp:8166–8178)", () => {
	const a = new Actor({});
	const ca = { GlobalColorMod: { locked: false, phase: 0 }, ColorMods: [] };
	a.getAnims = () => ca;
	a.setColorMod(0xff, 2, 5, { r: 1, g: 2, b: 3 }, 0);
	assert.equal(ca.GlobalColorMod.type, 2);
	assert.equal(ca.GlobalColorMod.speed, 5);
	assert.equal(ca.GlobalColorMod.locked, true, "phase 0 -> locked");
	assert.equal(ca.GlobalColorMod.phase, 0);
	// locked global blocks a phased update
	a.setColorMod(0xff, 3, 9, { r: 0, g: 0, b: 0 }, 4);
	assert.equal(ca.GlobalColorMod.type, 2, "locked blocks phased change");
});

test("SetColorMod: packed location remaps 00xx0yyy -> 000xxyyy (Actor.cpp:8181–8186)", () => {
	const a = new Actor({});
	const ca = { GlobalColorMod: {}, ColorMods: Array.from({ length: 64 }, () => ({ phase: 0 })) };
	a.getAnims = () => ca;
	// location 0x10 (bit4) -> (0x10 & 7)=0 | ((0x10>>1)&0x18)=0x08 -> index 8
	a.setColorMod(0x10, 1, 3, { r: 9, g: 9, b: 9 }, 2);
	assert.equal(ca.ColorMods[8].type, 1);
	assert.equal(ca.ColorMods[8].phase, 2);
	// invalid location bits reject
	a.setColorMod(0x40, 1, 3, { r: 0, g: 0, b: 0 }, 0); // 0x40 & 0xffffffc8 != 0
	assert.equal(ca.ColorMods[0].type, undefined, "invalid location rejected");
});

test("IncrementDeathVariable: {} format substitution (Actor.cpp:5962–5972)", () => {
	const calls = [];
	const a = new Actor({});
	const vars = { incrementOrCreate: (name, val) => calls.push([name, val]) }; // ieVarsMap
	a.incrementDeathVariable(vars, "{}_DEAD", "Imoen");
	assert.deepEqual(calls, [["Imoen_DEAD", 1]]);
	a.incrementDeathVariable(vars, "KILL_{}", "");
	assert.equal(calls.length, 1, "empty name is a no-op");
});

test("Map.AddContainer: builds + registers a container (Map.cpp:3255–3268)", () => {
	const map = new AreaMap("test");
	const added = [];
	map.tileMap = { addContainer: (c) => added.push(c) };
	const c = map.addContainer("heap_1.2", 4, null);
	assert.equal(c.getScriptName(), "heap_1.2");
	assert.equal(c.containerType, 4);
	assert.equal(added.length, 1);
	assert.equal(added[0], c);
});

test("Map.AddAnimation: inserts in height order (Map.cpp:1570–1582)", () => {
	const map = new AreaMap("test");
	const mk = (h) => ({ getHeight: () => h });
	map.addAnimation(mk(5));
	map.addAnimation(mk(1));
	map.addAnimation(mk(9));
	map.addAnimation(mk(3));
	assert.deepEqual(
		map.animations.map((a) => a.getHeight()),
		[1, 3, 5, 9],
	);
});

test("CreateStats (Actor.cpp:6562) / SetActionButtonRow (Actor.cpp:9155) / InitButtons (Actor.cpp:10052)", () => {
	const a = new Actor({});
	a.createStats();
	assert.ok(a.PCStats, "CreateStats allocates PCStats");
	assert.equal(a.PCStats.QSlots[0], 0xff, "fresh PCStats: not initialized");
	const row = new Array(GUIBT_COUNT).fill(7);
	a.setActionButtonRow(row);
	assert.equal(a.PCStats.QSlots[0], 7);
	assert.equal(a.PCStats.QSlots[GUIBT_COUNT - 1], 7);
	// InitButtons: QSlots[0] == 0xff -> load the class default row (GUIBTDefaults[cls])
	a.PCStats.QSlots[0] = 0xff;
	a.services.classcount = 10;
	a.services.getActionButtonTables = () => ({
		guiBTDefaults: { 2: new Array(GUIBT_COUNT).fill(42) },
	});
	a.initButtons(2, false);
	assert.equal(a.PCStats.QSlots[0], 42, "fighter default row loaded");
	// already-initialized (QSlots[0] != 0xff) and not forced -> no-op
	a.PCStats.QSlots[0] = 5;
	a.initButtons(2, false);
	assert.equal(a.PCStats.QSlots[0], 5, "no re-init unless forced");
	// a non-player class without a qslot2 row gets DefaultButtons
	a.initButtons(200, true);
	assert.deepEqual(Array.from(a.PCStats.QSlots.slice(0, 3)), DefaultButtons.slice(0, 3));
});
