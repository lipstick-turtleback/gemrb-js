// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the area/XP triggers: AreaCheck, AreaType, XP/XPGT/XPLT.

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { FogPoint } from "../src/core/FogRenderer.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import {
	Actor,
	AreaMap,
	Game,
	IE,
	initializeIEScript,
	Point,
	Table,
	TileMap,
} from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

function mkActor(stats = {}) {
	const a = new Actor({});
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}
function rt({ target = null } = {}) {
	return { matching: { getScriptableFromObject: () => target }, hasFeature: () => false };
}
const trig = (o = {}) => ({
	int0Parameter: 0,
	string0Parameter: "",
	objectParameter: null,
	flags: 0,
	...o,
});

test("areacheck matches the current area's script ref (case-insensitive)", () => {
	const sender = mkActor();
	sender.area = new AreaMap("AR0602", null);
	assert.equal(handlers.areacheck(sender, trig({ string0Parameter: "ar0602" }), rt()), 1);
	assert.equal(handlers.areacheck(sender, trig({ string0Parameter: "AR0602" }), rt()), 1);
	assert.equal(handlers.areacheck(sender, trig({ string0Parameter: "ar0700" }), rt()), 0);
	// no area -> 0
	assert.equal(handlers.areacheck(mkActor(), trig({ string0Parameter: "ar0602" }), rt()), 0);
});

test("areatype tests the area flags; no map returns 1", () => {
	const sender = mkActor();
	sender.area = new AreaMap("ar0602", null, { AreaType: 0b101 });
	assert.equal(handlers.areatype(sender, trig({ int0Parameter: 0b001 }), rt()), 1);
	assert.equal(handlers.areatype(sender, trig({ int0Parameter: 0b100 }), rt()), 1);
	assert.equal(handlers.areatype(sender, trig({ int0Parameter: 0b010 }), rt()), 0);
	// upstream returns 1 when there is no map
	assert.equal(handlers.areatype(mkActor(), trig({ int0Parameter: 0 }), rt()), 1);
});

test("xp/xpgt/xplt compare unsigned IE_XP on the target", () => {
	const target = mkActor({ [IE.IE_XP]: 1000 });
	const sender = mkActor();
	const r = rt({ target });
	assert.equal(handlers.xp(sender, trig({ int0Parameter: 1000 }), r), 1);
	assert.equal(handlers.xp(sender, trig({ int0Parameter: 999 }), r), 0);
	assert.equal(handlers.xpgt(sender, trig({ int0Parameter: 999 }), r), 1);
	assert.equal(handlers.xpgt(sender, trig({ int0Parameter: 1000 }), r), 0);
	assert.equal(handlers.xplt(sender, trig({ int0Parameter: 1001 }), r), 1);
	assert.equal(handlers.xplt(sender, trig({ int0Parameter: 1000 }), r), 0);
	// no actor -> 0
	assert.equal(handlers.xp(sender, trig(), rt({ target: null })), 0);
});

function initAreaRuntime(trigger, game = new Game()) {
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
		trigger: `IDS\n${trigger}`,
		action: "IDS\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	return initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
		game,
	}).runtime;
}

test("integration: AreaCheck evaluates through ScriptRuntime", () => {
	const runtime = initAreaRuntime("0x100 AreaCheck(S:Area*)\n0x23 True()");
	const sender = mkActor();
	sender.area = new AreaMap("AR0602", null);
	// AreaCheck's symbol 0x100 has no high condition bit; ID stays 0x100 (256).
	assert.equal(
		runtime.evaluateTrigger({ triggerID: 0x100, string0Parameter: "ar0602", flags: 0 }, sender),
		1,
	);
	assert.equal(
		runtime.evaluateTrigger({ triggerID: 0x100, string0Parameter: "ar9999", flags: 0 }, sender),
		0,
	);
});

test("CreatureInArea uses the sender's ResRef while area object predicates use the target's map", () => {
	const game = new Game();
	const sender = mkActor();
	new AreaMap("AR0100").addActor(sender, true);
	const target = mkActor();
	target.setScriptName("scout");
	game.pcs.push(target);
	new AreaMap("ar0602").addActor(target, true);
	const runtime = initAreaRuntime(
		`0x100 AreaCheck(S:Area*)
0x101 CreatureInArea(S:Area*)
0x102 AreaCheckObject(O:Object*,S:Area*)
0x103 CurrentAreaIs(O:Object*,I:Area*)`,
		game,
	);
	const evaluate = (text) => runtime.evaluateString(sender, text);
	for (const name of ["AreaCheck", "CreatureInArea"]) {
		assert.equal(evaluate(`${name}("Ar0100")`), 1);
		assert.equal(evaluate(`${name}("ar0602")`), 0);
	}
	assert.equal(evaluate('AreaCheckObject("scout","AR0602")'), 1);
	assert.equal(evaluate('AreaCheckObject("scout","ar0100")'), 0);
	assert.equal(evaluate('AreaCheckObject("missing","ar0602")'), 0);
	assert.equal(evaluate('CurrentAreaIs("scout",602)'), 1);
	assert.equal(evaluate('CurrentAreaIs("scout",100)'), 0);
	assert.equal(evaluate('CurrentAreaIs("missing",602)'), 0);
	new AreaMap("AR-001").addActor(target, true);
	assert.equal(evaluate('CurrentAreaIs("scout",-1)'), 1);
	target.setMap(null);
	assert.equal(evaluate('CurrentAreaIs("scout",-1)'), 0);
	assert.equal(evaluate('AreaCheckObject("scout","AR-001")'), 0);
});

test("both Watcher's Keep bindings use full area-ref equality and default to ar30", () => {
	const runtime = initAreaRuntime(`0x100 InWatchersKeep()
0x101 AmIInWatchersKeepPleaseIgnoreTheLackOfApostophe()`);
	const sender = mkActor();
	new AreaMap("AR3001").addActor(sender, true);
	const names = ["InWatchersKeep", "AmIInWatchersKeepPleaseIgnoreTheLackOfApostophe"];
	for (const [index, name] of names.entries()) {
		assert.equal(runtime.evaluateString(sender, `${name}()`), 0, "ar3001 is not ar30");
		assert.equal(
			runtime.evaluateTrigger(
				trig({ triggerID: 0x100 + index, string0Parameter: "AR3001" }),
				sender,
			),
			1,
		);
	}
	const area = sender.getCurrentArea();
	area.setScriptName("AR30");
	for (const name of names) assert.equal(runtime.evaluateString(sender, `${name}()`), 1);
	sender.setMap(null);
	assert.equal(runtime.evaluateString(sender, "InWatchersKeep()"), 0);
});

test("AreaCheckAllegiance matches the exact modified EA of the living on the area roster", () => {
	const runtime = initAreaRuntime("0x100 AreaCheckAllegiance(I:Allegiance*)");
	const sender = mkActor();
	const target = mkActor({ [IE.IE_EA]: IE.EA_ENEMY });
	target.Modified[IE.IE_EA] = IE.EA_PC;
	const evaluate = (ea) => runtime.evaluateString(sender, `AreaCheckAllegiance(${ea})`);
	assert.equal(evaluate(IE.EA_PC), 0);
	const area = new AreaMap("AR0100");
	area.addActor(sender, true);
	area.addActor(target, true);
	assert.equal(evaluate(IE.EA_PC), 1);
	assert.equal(evaluate(IE.EA_ENEMY), 0);
	assert.equal(evaluate(IE.EA_GOODCUTOFF), 0, "the cutoff is treated as a literal value");
	// Port deviation: upstream counts corpses, so OHBVIC01.BCS could never end an arena fight.
	target.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(evaluate(IE.EA_PC), 0, "a corpse stays on the roster but no longer counts");
});

test("PCCanSeePoint samples the current game's visible mask", () => {
	const game = new Game();
	const area = new AreaMap("AR0100", new TileMap({ XCellCount: 2, YCellCount: 2 }));
	const sender = mkActor();
	new AreaMap("AR0200").addActor(sender, true);
	game.setMap(area);
	area.visibleBitmap.setPoint(new FogPoint(new Point(33, 66)), true);
	area.exploredBitmap.setPoint(new FogPoint(new Point(65, 66)), true);
	const runtime = initAreaRuntime("0x100 PCCanSeePoint(P:Point*)", game);
	assert.equal(runtime.evaluateString(sender, "PCCanSeePoint([33.66])"), 1);
	assert.equal(runtime.evaluateString(sender, "PCCanSeePoint([65.66])"), 0);
	assert.equal(runtime.evaluateString(sender, "PCCanSeePoint([500.500])"), 0);
});

test("a redirected trigger runs as its object, and is false when there is none (EE, port deviation)", () => {
	const runtime = initAreaRuntime("0x100 AreaCheck(S:Area*)");
	const [sender, other] = [mkActor(), mkActor()];
	new AreaMap("AR0100").addActor(sender, true);
	new AreaMap("AR0200").addActor(other, true);
	const senderObject = {};
	let found = other;
	runtime.matching.getScriptableFromObject = (from, object) =>
		from === sender && object === senderObject ? found : null;
	const evaluate = (area, flags = 0) =>
		runtime.evaluateTrigger(
			{ triggerID: 0x100, string0Parameter: area, flags, senderObject },
			sender,
		);
	assert.equal(evaluate("AR0200"), 1, "answered from the other creature's area");
	assert.equal(evaluate("AR0100"), 0, "not from the script owner's");
	assert.equal(evaluate("AR0100", 1), 1, "negation still applies");
	found = null;
	assert.equal(evaluate("AR0100", 1), 0, "nobody to ask: false even when negated");
});
