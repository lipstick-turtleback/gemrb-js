// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the second trigger batch: DiffCore, Morale/Reputation/Difficulty
// families, HotKey, CombatCounter, InMyArea, Range. Plus the Game state they read.

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import {
	Actor,
	DiffMode,
	diffCore,
	Game,
	IE,
	initializeIEScript,
	Point,
	Table,
	TRIGGER,
} from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

function mkActor(stats = {}, services = {}) {
	const a = new Actor(services);
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}
function mkSender(stats = {}) {
	const a = mkActor(stats);
	a.lastTriggers = [];
	const orig = a.setLastTrigger.bind(a);
	a.setLastTrigger = (id, gid) => {
		a.lastTriggers.push([id, gid]);
		return orig(id, gid);
	};
	return a;
}
function rt({ target = null, game = {} } = {}) {
	return {
		matching: { getScriptableFromObject: () => target, game },
		hasFeature: () => false,
	};
}
const trig = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	string0Parameter: "",
	flags: 0,
	objectParameter: null,
	...o,
});

// --- DiffCore ---

test("diffCore: every comparison/binary mode (GSUtils.cpp:1890)", () => {
	assert.equal(diffCore(3, 5, DiffMode.LESS_THAN), true);
	assert.equal(diffCore(5, 5, DiffMode.EQUALS), true);
	assert.equal(diffCore(6, 5, DiffMode.GREATER_THAN), true);
	assert.equal(diffCore(5, 5, DiffMode.GREATER_OR_EQUALS), true);
	assert.equal(diffCore(5, 6, DiffMode.NOT_EQUALS), true);
	assert.equal(diffCore(5, 5, DiffMode.LESS_OR_EQUALS), true, "default arm");
	assert.equal(diffCore(5, 6, 999), true, "unknown mode -> less or equals");
	// binary modes: a=0b0011(3), b=0b0111(7)
	assert.equal(diffCore(3, 7, DiffMode.BINARY_LESS_OR_EQUALS), true, "(3&7)==3");
	assert.equal(diffCore(7, 3, DiffMode.BINARY_LESS_OR_EQUALS), false);
	assert.equal(diffCore(7, 3, DiffMode.BINARY_MORE_OR_EQUALS), true, "(7&3)==3");
	assert.equal(diffCore(3, 7, DiffMode.BINARY_INTERSECT), true);
	assert.equal(diffCore(8, 7, DiffMode.BINARY_NOT_INTERSECT), true, "no common bits");
	assert.equal(diffCore(7, 3, DiffMode.BINARY_MORE), true, "(7&3)!=7");
	assert.equal(diffCore(3, 7, DiffMode.BINARY_LESS), true, "(3&7)!=7");
});

// --- Morale ---

test("morale/gt/lt compare signed IE_MORALEBREAK and set LastTrigger", () => {
	const target = mkActor({ [IE.IE_MORALEBREAK]: 10 });
	const sender = mkSender();
	const r = rt({ target });
	assert.equal(handlers.morale(sender, trig({ int0Parameter: 10 }), r), 1);
	assert.equal(handlers.moralegt(sender, trig({ int0Parameter: 9 }), r), 1);
	assert.equal(handlers.moralelt(sender, trig({ int0Parameter: 11 }), r), 1);
	assert.equal(handlers.morale(sender, trig({ int0Parameter: 9 }), r), 0);
	assert.ok(sender.lastTriggers.every(([id]) => id === TRIGGER.morale));
	assert.equal(handlers.morale(sender, trig(), rt({ target: null })), 0, "no actor -> 0");
});

// --- Reputation ---

test("reputation/gt/lt compare game reputation / 10", () => {
	const sender = mkSender();
	const target = mkActor();
	const game = { reputation: 150 }; // 150/10 = 15
	const r = rt({ target, game });
	assert.equal(handlers.reputation(sender, trig({ int0Parameter: 15 }), r), 1);
	assert.equal(handlers.reputationgt(sender, trig({ int0Parameter: 14 }), r), 1);
	assert.equal(handlers.reputationlt(sender, trig({ int0Parameter: 16 }), r), 1);
	assert.equal(handlers.reputation(sender, trig({ int0Parameter: 14 }), r), 0);
	assert.deepEqual(sender.lastTriggers[0], [TRIGGER.reputation, target.getGlobalID()]);
	// no resolved target -> still compares, but no LastTrigger
	const s2 = mkSender();
	assert.equal(handlers.reputation(s2, trig({ int0Parameter: 15 }), rt({ target: null, game })), 1);
	assert.equal(s2.lastTriggers.length, 0);
});

// --- Difficulty ---

test("difficulty/gt/lt read game difficulty + 1", () => {
	const sender = mkSender();
	const game = { difficulty: 2 }; // +1 = 3
	const r = rt({ game });
	assert.equal(
		handlers.difficulty(sender, trig({ int0Parameter: 3, int1Parameter: DiffMode.EQUALS }), r),
		1,
	);
	assert.equal(
		handlers.difficulty(sender, trig({ int0Parameter: 3, int1Parameter: 0 }), r),
		1,
		"mode 0 -> EQUALS hack",
	);
	assert.equal(handlers.difficultygt(sender, trig({ int0Parameter: 2 }), r), 1);
	assert.equal(handlers.difficultylt(sender, trig({ int0Parameter: 4 }), r), 1);
	assert.equal(handlers.difficultygt(sender, trig({ int0Parameter: 3 }), r), 0);
	// default difficulty 0 -> +1 = 1
	assert.equal(
		handlers.difficulty(sender, trig({ int0Parameter: 1, int1Parameter: DiffMode.EQUALS }), rt({})),
		1,
	);
});

// --- HotKey / CombatCounter ---

test("hotkey matches the stored hotkey trigger", () => {
	const sender = mkSender();
	sender.addTrigger({ triggerID: TRIGGER.hotkey, param1: 5, flags: 0 });
	assert.equal(handlers.hotkey(sender, trig({ int0Parameter: 5 }), rt()), 1);
	assert.equal(handlers.hotkey(sender, trig({ int0Parameter: 6 }), rt()), 0);
});

test("combatcounter compares game combatCounter", () => {
	const sender = mkSender();
	assert.equal(
		handlers.combatcounter(sender, trig({ int0Parameter: 0 }), rt({ game: { combatCounter: 0 } })),
		1,
	);
	assert.equal(
		handlers.combatcounter(sender, trig({ int0Parameter: 3 }), rt({ game: { combatCounter: 3 } })),
		1,
	);
	assert.equal(
		handlers.combatcounter(sender, trig({ int0Parameter: 1 }), rt({ game: { combatCounter: 3 } })),
		0,
	);
});

// --- InMyArea ---

test("inmyarea: same area only", () => {
	const sender = mkSender();
	const target = mkActor();
	const areaA = { name: "A" };
	const areaB = { name: "B" };
	sender.area = areaA;
	target.area = areaA;
	assert.equal(handlers.inmyarea(sender, trig(), rt({ target })), 1);
	target.area = areaB;
	assert.equal(handlers.inmyarea(sender, trig(), rt({ target })), 0);
	sender.area = null;
	assert.equal(handlers.inmyarea(sender, trig(), rt({ target })), 0, "no sender area");
	target.area = areaA;
	sender.area = areaA;
	assert.equal(handlers.inmyarea(sender, trig(), rt({ target: null })), 0, "no target");
});

// --- Range ---

test("range: squared distance vs (int0+1)^2, marks LastMarked + LastTrigger", () => {
	const sender = mkSender();
	const target = mkActor();
	const area = { name: "A" };
	sender.area = area;
	target.area = area;
	sender.setPos(new Point(0, 0));
	// Range measures in searchmap tiles (Triggers.cpp:1572 — both ends are
	// SearchmapPoints), so 3 px → 0 tiles; 48 px = 3 tiles → squared distance 9
	target.setPos(new Point(48, 0));
	const r = rt({ target });
	// default mode LESS_OR_EQUALS: distance <= (int0+1)^2
	assert.equal(handlers.range(sender, trig({ int0Parameter: 2 }), r), 1, "9 <= 9");
	assert.equal(handlers.range(sender, trig({ int0Parameter: 1 }), r), 0, "9 > 4");
	assert.equal(sender.objects.LastMarked, target.getGlobalID(), "actor marks the target");
	assert.ok(sender.lastTriggers.some(([id]) => id === TRIGGER.range));
	// different area -> 0
	target.area = { name: "B" };
	assert.equal(handlers.range(sender, trig({ int0Parameter: 100 }), r), 0);
	// GREATER_THAN mode via int1
	target.area = area;
	assert.equal(
		handlers.range(sender, trig({ int0Parameter: 1, int1Parameter: DiffMode.GREATER_THAN }), r),
		1,
		"9 > 4",
	);
});

// --- Game state defaults ---

test("Game carries reputation/combatCounter/difficulty defaults", () => {
	const g = new Game({});
	assert.equal(g.reputation, 0);
	assert.equal(g.combatCounter, 0);
	assert.equal(g.difficulty, 0);
	const g2 = new Game({ difficulty: 3 });
	assert.equal(g2.difficulty, 3);
});

// --- integration ---

test("integration: Morale evaluates through ScriptRuntime", () => {
	const layout = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
ADDITIONAL_RECT 1
EXTRA_PARAMETERS_COUNT 1
TRIGGER_POINT 1
DIALOG_IDS_COUNT 2 gender race
DIALOG_IDS_ORDER 0 2 1`;
	const source = {
		trigger: "IDS\n0x14 Morale(O:Object*,I:Value*)\n0x23 True()",
		action: "IDS\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	const { runtime } = initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
	});
	const target = mkActor({ [IE.IE_MORALEBREAK]: 10 });
	const sender = mkSender();
	runtime.matching.getScriptableFromObject = () => target;
	assert.equal(
		runtime.evaluateTrigger({ triggerID: 0x14, int0Parameter: 10, flags: 0 }, sender),
		1,
	);
	assert.equal(runtime.evaluateTrigger({ triggerID: 0x14, int0Parameter: 9, flags: 0 }, sender), 0);
});
