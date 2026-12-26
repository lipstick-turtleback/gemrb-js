// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { TF_NEGATE } from "../src/core/GameScript/ScriptFlags.js";
import { triggerLinks } from "../src/core/GameScript/ScriptLinks.js";
import { variableTriggerLinks } from "../src/core/GameScript/VariableLinks.js";
import {
	AreaMap,
	Game,
	GFFlags,
	ieVarsMap,
	initializeIEScript,
	MemoryStream,
	Point,
	Scriptable,
	ScriptableType,
	ScriptVariables,
	Table,
} from "../src/index.js";

const scriptTable = new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 0");
const gameState = () => ({
	locals: new ieVarsMap(),
	kaputz: new ieVarsMap(),
	gameTime: 100,
	realTime: 400,
	findMap: () => -1,
});
const setup = (game = gameState(), hasFeature = () => false) => {
	const tables = {
		// IDSImporter::GetValue is an exact case-insensitive scan (no bare-name
		// fallback against prototype-suffixed keys), so these synthetic tables
		// store bare names.
		trigger: parseIds(`IDS
1 Global
2 GlobalGT
3 GlobalLTGlobal
4 GlobalsGT
5 GlobalTimerExact
6 GlobalTimerExpired
7 GlobalTimerNotExpired
8 GlobalTimerStarted
9 RealGlobalTimerExact
10 RealGlobalTimerExpired
11 RealGlobalTimerNotExpired
12 Switch
13 TimerActive
14 TimerExpired`),
		action: parseIds(`IDS
1 SetGlobal
2 IncrementGlobal
3 IncrementGlobalOnce
4 GlobalSetGlobal
5 SetGlobalTimer
6 SetGlobalTimerOnce
7 SetGlobalTimerRandom
8 RealSetGlobalTimer
9 StartTimer
10 SetGlobalRandom
11 SetGlobalRandomPlus
12 SetGlobalTint`),
		object: parseIds("IDS"),
		instant: parseIds("IDS"),
	};
	const { runtime } = initializeIEScript({
		game,
		hasFeature,
		loadSymbol: (name) => tables[name],
		loadTable: () => scriptTable,
	});
	const sender = new Scriptable(ScriptableType.ST_AREA, { scriptRuntime: runtime });
	return {
		sender,
		runtime,
		act(name, s0, value = 0, value1 = 0, s1 = "") {
			runtime.executeAction(sender, {
				actionID: tables.action.valueOf(name),
				objects: [],
				string0Parameter: s0,
				string1Parameter: s1,
				int0Parameter: value,
				int1Parameter: value1,
			});
		},
		check(name, s0, value = 0, s1 = "", flags = 0) {
			return runtime.evaluateTrigger(
				{
					triggerID: tables.trigger.valueOf(name),
					string0Parameter: s0,
					string1Parameter: s1,
					int0Parameter: value,
					flags,
				},
				sender,
			);
		},
	};
};

test("scopes use six-byte prefixes, optional colon and loaded area stores", () => {
	const game = gameState();
	const localArea = {
		locals: new ieVarsMap(),
		getCurrentArea() {
			return this;
		},
	};
	const namedArea = {
		locals: new ieVarsMap(),
		getCurrentArea() {
			return this;
		},
	};
	game.findMap = (name) => (name === "AR0602" ? 0 : -1);
	game.getMap = (index) => (index === 0 ? namedArea : null);
	const sender = new Scriptable(ScriptableType.ST_DOOR);
	sender.setMap(localArea);
	const vars = new ScriptVariables(game, { hasKaputz: true });
	for (const [packed, store] of [
		["GlObAl:foo", game.locals],
		["MYAREAfoo", localArea.locals],
		["ar0602foo", namedArea.locals],
		["LOCALSfoo", sender.locals],
		["KAPUTZfoo", game.kaputz],
	]) {
		vars.setVariable(sender, packed, -1);
		assert.equal(store.find("FOO").value, 0xffffffff);
		assert.equal(vars.checkVariable(sender, packed), 0xffffffff);
	}
	assert.equal(vars.checkVariable(sender, "unset", "GLOBAL"), 0);
	assert.equal(game.locals.find("unset"), undefined);
	assert.equal(vars.checkVariable(sender, "ar9999unset"), null);
	assert.equal(new ScriptVariables(game).checkVariable(sender, "KAPUTZfoo"), null);
	assert.equal(vars.checkVariable(sender, "MYAREAfoo", "GLOBAL"), 0);
	vars.setVariable(sender, "LONG".repeat(10), 7, "GLOBAL");
	assert.equal(game.locals.find("LONG".repeat(8)).value, 7);
});

test("NoCreate updates existing words and existence scans literal keys even when zero", () => {
	const game = gameState();
	const { sender, runtime } = setup(game, (flag) => flag === GFFlags.NO_NEW_VARIABLES);
	const vars = runtime.variables;
	vars.setVariable(sender, "GLOBALnever", 1);
	assert.equal(game.locals.find("never"), undefined);
	game.locals.set("zero", 0);
	assert.equal(vars.variableExists(sender, "zero", "AR9999"), true);
	assert.equal(vars.variableExists(sender, "GLOBALzero"), false);
	vars.setVariable(sender, "GLOBALzero", 9);
	assert.equal(game.locals.find("zero").value, 9);
});

test("point variables round-trip unsigned coordinate halves", () => {
	const { sender, runtime } = setup();
	runtime.variables.setPointVariable(sender, "GLOBALpoint", new Point(-2, 65537));
	assert.deepEqual(
		runtime.variables.checkPointVariable(sender, "GLOBALpoint"),
		new Point(65534, 1),
	);
	// GSUtils.cpp:1856–1860 — an invalid scope yields val 0, i.e. Point(0,0), never null
	const missing = runtime.variables.checkPointVariable(sender, "MISSINGpoint");
	assert.ok(missing instanceof Point);
	assert.equal(missing.x, 0);
	assert.equal(missing.y, 0);
});

test("registered variable opcodes preserve signed comparisons, aliases, copies and increment-once", () => {
	const { act, check } = setup();
	act("SetGlobal", "GLOBALfoo", -1);
	act("SetGlobal", "GLOBALbar", 1);
	assert.equal(check("Global", "GLOBALfoo", -1), 1);
	assert.equal(check("GlobalGT", "GLOBALfoo", 0), 0);
	assert.equal(check("GlobalLTGlobal", "GLOBALfoo", 0, "GLOBALbar"), 1);
	assert.equal(check("GlobalsGT", "foo", 0, "bar"), 1);
	assert.equal(check("Global", "AR9999foo"), 0);
	assert.equal(check("Global", "GLOBALnone"), 1);
	act("IncrementGlobal", "GLOBALfoo", 1);
	assert.equal(check("Global", "GLOBALfoo"), 1);
	act("GlobalSetGlobal", "GLOBALbar", 0, 0, "LOCALScopy");
	assert.equal(check("Global", "LOCALScopy", 1), 1);
	for (let i = 0; i < 2; i++) act("IncrementGlobalOnce", "GLOBALguard", -2, 0, "GLOBALbar");
	assert.equal(check("Global", "GLOBALguard", 1), 1);
	assert.equal(check("Global", "GLOBALbar", -1), 1);
	const { sender, act: set, check: evaluate } = setup();
	set("SetGlobal", "GLOBALcase", 257);
	// SWITCH-1: the block that asks for the case has to run
	assert.equal(evaluate("Switch", "case", 0, "GLOBAL"), 1);
	assert.equal(sender.weightsAsCases, 1);
});

test("global timers use strict boundaries, distinct clocks and zero feature rules", () => {
	const game = gameState();
	const { act, check, runtime } = setup(game);
	act("SetGlobalTimer", "GLOBALtest", 2);
	assert.equal(runtime.variables.game.locals.find("test").value, 130);
	assert.equal(check("GlobalTimerNotExpired", "test", 0, "GLOBAL"), 1);
	act("SetGlobalTimerOnce", "GLOBALtest", 9);
	assert.equal(game.locals.find("test").value, 130);
	game.gameTime = 130;
	assert.equal(check("GlobalTimerExact", "test", 0, "GLOBAL"), 1);
	assert.equal(check("GlobalTimerExpired", "GLOBALtest"), 0);
	assert.equal(check("GlobalTimerNotExpired", "GLOBALtest"), 0);
	game.gameTime++;
	assert.equal(check("GlobalTimerExpired", "GLOBALtest"), 1);
	game.locals.set("zero", 0);
	assert.equal(check("GlobalTimerStarted", "zero", 0, "GLOBAL"), 1);
	assert.equal(check("GlobalTimerStarted", "GLOBALzero"), 0);
	assert.equal(check("GlobalTimerExpired", "GLOBALzero"), 0);
	const zero = setup(game, (flag) => flag === GFFlags.ZERO_TIMER_IS_VALID);
	assert.equal(zero.check("GlobalTimerExpired", "GLOBALabsent"), 1);
	assert.equal(zero.check("GlobalTimerExpired", "AR9999zero"), 0);
	game.gameTime = 0;
	assert.equal(check("GlobalTimerExact", "GLOBALabsent"), 1);

	act("RealSetGlobalTimer", "GLOBALreal", 1);
	assert.equal(check("RealGlobalTimerNotExpired", "GLOBALreal"), 1);
	game.realTime = 415;
	assert.equal(check("RealGlobalTimerExact", "GLOBALreal"), 1);
	assert.equal(check("RealGlobalTimerExpired", "GLOBALreal"), 0);
	game.realTime++;
	assert.equal(check("RealGlobalTimerExpired", "GLOBALreal"), 1);
	game.realTime = 0;
	assert.equal(check("RealGlobalTimerExact", "GLOBALabsent"), 0);
});

test("random timer normalizes reversed endpoints and local timers wrap and consume at equality", () => {
	const game = gameState();
	const { runtime, act, check } = setup(game);
	runtime.randomNumValue = 5;
	act("SetGlobalTimerRandom", "GLOBALrandom", 4, 2);
	assert.equal(game.locals.find("random").value, 160);
	game.gameTime = 0xfffffff8;
	act("StartTimer", "", -1, 1);
	game.gameTime = 6;
	assert.equal(check("TimerActive", "", -1), 1);
	game.gameTime = 7;
	assert.equal(check("TimerExpired", "", -1), 1);
	assert.equal(check("TimerExpired", "", -1), 0);
});

test("SetGlobalRandom and its EE alias share the update's random value or roll dice", () => {
	const game = gameState();
	const { runtime, sender } = setup(game);
	assert.equal(runtime.actions[10], runtime.actions[11]);
	runtime.randomNumValue = 17;
	runtime.rand = () => assert.fail("SetGlobalRandom must not draw another random value");
	const run = (actionID, name, lo, hi, add = 0) =>
		runtime.executeAction(sender, {
			actionID,
			objects: [],
			string0Parameter: name,
			resref1Parameter: "GLOBAL",
			int0Parameter: lo,
			int1Parameter: hi,
			int2Parameter: add,
		});
	run(10, "first", 2, 5);
	run(11, "second", 2, 5);
	assert.equal(game.locals.find("first").value, 3);
	assert.equal(game.locals.find("second").value, 3);
	run(10, "reversed", 5, 2);
	assert.equal(game.locals.find("reversed").value, 0);
	const calls = [];
	runtime.roll = (...args) => {
		calls.push(args);
		return 23;
	};
	run(11, "dice", 2, 6, 3);
	assert.deepEqual(calls, [[2, 6, 3]]);
	assert.equal(game.locals.find("dice").value, 23);
});

test("SetGlobalTint writes byte-wrapped Color to the active window manager", () => {
	const { runtime, sender } = setup();
	const first = { fadeColor: null };
	const second = { fadeColor: null };
	let active = first;
	runtime.getWindowManager = () => active;
	const action = {
		actionID: 12,
		objects: [],
		int0Parameter: 300,
		int1Parameter: -1,
		int2Parameter: 7,
	};
	runtime.executeAction(sender, action);
	assert.deepEqual(
		[first.fadeColor.r, first.fadeColor.g, first.fadeColor.b, first.fadeColor.a],
		[44, 255, 7, 255],
	);
	active = second;
	runtime.executeAction(sender, action);
	assert.equal(second.fadeColor.r, 44);
});

test("the structural runtime applies the BG2 demo's authored AR0602 startup variable write", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { UNHARDCODED_SHARED } = await import("@gemrb-js/engine");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler, key } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const tables = {};
	for (const name of ["trigger", "action", "object", "instant", "actsleep", "svtriobj"]) {
		if (key.lookup(name, TYPE_BY_EXT.ids))
			tables[name] = parseIds(await scheduler.getText(name, TYPE_BY_EXT.ids));
	}
	tables.gemtrig = parseIds(UNHARDCODED_SHARED["gemtrig.ids"]);
	const bytes = await scheduler.getBytes("AR0602", TYPE_BY_EXT.bcs);
	const game = new Game();
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => tables[name],
		loadTable: () =>
			new Table(
				"2DA V1.0\n0\nDATA 1 2 3 4 5 6 7\nOBJECT_IDS_COUNT 7 ea general race class specific gender alignmen\nMAX_OBJECT_NESTING 5",
			),
		runtimeOptions: { readScriptStream: () => new MemoryStream("AR0602", bytes), rand: () => 0 },
	});
	const sender = new AreaMap("AR0602", null, { scriptRuntime: runtime });
	game.addMap(sender);
	game.getMap("AR0602", true);
	sender.setScript("AR0602", 0);
	sender.update();
	assert.equal(sender.locals.find("NewGame")?.value, 1);
	assert.equal(sender.ScriptTicks, 1);
});

// ── BitCheck/Global* combination triggers (round 563) ───────────────────────

// Merged in registration order (ScriptTables.js), so the canonical bit/global trigger
// rows in ScriptLinks.js answer — their VariableLinks copies were shadowed duplicates,
// deleted in w10 GS-11.
const vh = Object.fromEntries([...triggerLinks, ...variableTriggerLinks].map(([n, f]) => [n, f]));
const vtrig = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	...o,
});
// A variables mock backed by a plain map; null = absent (the engine's veto).
const vruntime = (map) => ({
	variables: {
		checkVariable: (_s, name) => (name in map ? map[name] : null),
		setVariable: (_s, name, value) => {
			map[name] = value;
		},
	},
});

test("BitCheck (Triggers.cpp:507–530) / Xor (Triggers.cpp:615)", () => {
	const r = vruntime({ flags: 0b1010 });
	assert.equal(
		vh.bitcheck(null, vtrig({ string0Parameter: "flags", int0Parameter: 0b1000 }), r),
		1,
	);
	assert.equal(
		vh.bitcheck(null, vtrig({ string0Parameter: "flags", int0Parameter: 0b0100 }), r),
		0,
	);
	assert.equal(
		vh.globalband(null, vtrig({ string0Parameter: "flags", int0Parameter: 0b1010 }), r),
		1,
		"alias",
	);
	assert.equal(
		vh.bitcheckexact(null, vtrig({ string0Parameter: "flags", int0Parameter: 0b1010 }), r),
		1,
	);
	assert.equal(
		vh.bitcheckexact(null, vtrig({ string0Parameter: "flags", int0Parameter: 0b1011 }), r),
		0,
	);
	// absent variable → 0
	assert.equal(vh.bitcheck(null, vtrig({ string0Parameter: "missing", int0Parameter: 1 }), r), 0);
	// BitGlobal: OR (BitOp 2) then nonzero
	assert.equal(
		vh.bitglobal(
			null,
			vtrig({ string0Parameter: "flags", int0Parameter: 0b0101, int1Parameter: 2 }),
			r,
		),
		1,
	);
	// AND (BitOp 1) to zero
	assert.equal(
		vh.bitglobal(
			null,
			vtrig({ string0Parameter: "flags", int0Parameter: 0b0101, int1Parameter: 1 }),
			r,
		),
		0,
	);
	// Xor
	assert.equal(
		vh.xor(null, vtrig({ string0Parameter: "flags", int0Parameter: 0b1010 }), r),
		0,
		"xor self = 0",
	);
	assert.equal(vh.xor(null, vtrig({ string0Parameter: "flags", int0Parameter: 0b1111 }), r), 1);
});

test("GlobalOrGlobal/GlobalAndGlobal/GlobalBAndGlobal/Exact/GlobalBitGlobal (Triggers.cpp:542–606)", () => {
	const r = vruntime({ a: 0b1100, b: 0b1010, zero: 0 });
	assert.equal(
		vh.globalorglobal(null, vtrig({ string0Parameter: "a", string1Parameter: "zero" }), r),
		1,
	);
	assert.equal(
		vh.globalorglobal(null, vtrig({ string0Parameter: "zero", string1Parameter: "b" }), r),
		1,
	);
	assert.equal(
		vh.globalorglobal(null, vtrig({ string0Parameter: "zero", string1Parameter: "zero" }), r),
		0,
	);
	assert.equal(
		vh.globalandglobal(null, vtrig({ string0Parameter: "a", string1Parameter: "b" }), r),
		1,
	);
	assert.equal(
		vh.globalandglobal(null, vtrig({ string0Parameter: "a", string1Parameter: "zero" }), r),
		0,
	);
	// bitwise AND nonzero: a&b = 0b1000
	assert.equal(
		vh.globalbandglobal(null, vtrig({ string0Parameter: "a", string1Parameter: "b" }), r),
		1,
	);
	assert.equal(
		vh.globalbandglobal(null, vtrig({ string0Parameter: "a", string1Parameter: "zero" }), r),
		0,
	);
	// exact: (a&b)==b ? 0b1000 != 0b1010 → 0; (a&b)==a? no. use b vs a&b
	assert.equal(
		vh.globalbandglobalexact(null, vtrig({ string0Parameter: "a", string1Parameter: "b" }), r),
		0,
	);
	assert.equal(
		vh.globalbandglobalexact(null, vtrig({ string0Parameter: "a", string1Parameter: "a" }), r),
		1,
	);
	// GlobalBitGlobal: a OR b = 0b1110 nonzero
	assert.equal(
		vh.globalbitglobal(
			null,
			vtrig({ string0Parameter: "a", string1Parameter: "b", int1Parameter: 2 }),
			r,
		),
		1,
	);
	// a AND (complement) → 0
	assert.equal(
		vh.globalbitglobal(
			null,
			vtrig({ string0Parameter: "a", string1Parameter: "a", int1Parameter: 1 }),
			r,
		),
		1,
		"a&a=a nonzero",
	);
});

test("TriggerSetGlobal sets and returns 1 (Triggers.cpp:608–613)", () => {
	const map = {};
	const r = vruntime(map);
	assert.equal(
		vh.triggersetglobal(null, vtrig({ string0Parameter: "newvar", int0Parameter: 42 }), r),
		1,
	);
	assert.equal(map.newvar, 42);
});
