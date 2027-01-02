// Engine log sites (packages/engine-docs/mechanics/runtime/logging.md): the GemRB-owner Log() lines
// and port additions route into the LogEvent stream with the documented
// category, level and payload — GameScript ACTIONS trace (GameScript.cpp:2309),
// missing action targets, unported opcodes (EffectQueue.cpp:1234), the
// boot-side event/store/dialog projections.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { DebugMode, getDebugModes, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { Effect, FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { createLogger, routeGemRBLog } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { logDebugEvent, logDialogEvent, logStoreSession } from "../src/boot.js";
import { EffectQueue, FX_RESULT } from "../src/core/EffectQueue.js";
import { ScriptRuntime } from "../src/core/GameScript/GameScript.js";
import { ScriptVariables } from "../src/core/GameScript/GSUtils.js";
import { AF_BLOCKING } from "../src/core/GameScript/ScriptFlags.js";
import { AreaMap } from "../src/core/Map.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

let lines;
let logger;
let savedModes;
beforeEach(() => {
	lines = [];
	logger = createLogger({ level: "debug", now: () => 0, sink: (e) => lines.push(e) });
	routeGemRBLog(logger);
	savedModes = getDebugModes();
});
afterEach(() => {
	setDebugMode(savedModes, BitOp.SET);
	routeGemRBLog(createLogger({ level: "fatal", sink: () => {} }));
});

const named = (name) => ({ getScriptName: () => name, getGlobalID: () => 7 });
const makeAction = (actionID, objects = [null, null, null]) => ({
	actionID,
	flags: 0,
	objects,
	pointParameter: new Point(4, 5),
	int0Parameter: 12,
});
const sender = () => {
	const a = new Actor({});
	a.activate();
	a.scriptName = "THIEF";
	return a;
};

test("ACTIONS trace: one MESSAGE GameScript line per action start, only with the DebugMode bit", () => {
	const runtime = new ScriptRuntime({
		actions: { 1: () => {} },
		actionFlags: { 1: AF_BLOCKING },
		getActionName: () => "MoveToPoint(P:Point*)",
	});
	const s = sender();
	const move = makeAction(1);
	setDebugMode(DebugMode.NONE, BitOp.SET);
	runtime.executeAction(s, move);
	// the ACTIONS trace is the MESSAGE line (DebugMode.ACTIONS); other GameScript-owner lines
	// (e.g. the port's DEBUG note about absent core seams, wave-14 S6-03) are not the trace
	const traced = () => lines.filter((l) => l.owner === "GameScript" && l.levelName === "message");
	assert.equal(traced().length, 0, "no trace without DebugMode.ACTIONS");

	setDebugMode(DebugMode.ACTIONS, BitOp.SET);
	s.CurrentAction = move;
	s.CurrentActionTicks = 0;
	runtime.executeAction(s, move);
	s.CurrentActionTicks = 3;
	runtime.executeAction(s, move); // blocking re-dispatch: not traced again
	assert.equal(traced().length, 1);
	const [e] = traced();
	assert.equal(e.levelName, "message");
	assert.equal(e.owner, "GameScript");
	assert.equal(e.category, "script");
	// PrintAction's buffer (GameScript.cpp:2208–2211, :2278–2281) verbatim: the
	// action id and its ids value, then the sender's script name.
	assert.equal(e.message, "Action: 1 MoveToPoint(P:Point*)\nSender: THIEF");
	assert.equal(e.data.action, "MoveToPoint(P:Point*)");
	assert.deepEqual(e.data.point, [4, 5]);
	assert.equal(e.data.int[0], 12);
});

test("an action whose target object selects nothing is a warning (Player2–6 exempt)", () => {
	const logs = [];
	const runtime = new ScriptRuntime({
		actions: { 1: () => {} },
		getActionName: () => "Attack(O:Target*)",
		matching: { getScriptableFromObject: () => null },
		log: (level, msg) => logs.push([level, msg]),
	});
	const ghost = { objectName: "GHOST", objectFilters: [0], objectFields: [] };
	runtime.executeAction(sender(), makeAction(1, [null, ghost, null]));
	const player3 = { objectName: "", objectFilters: [23], objectFields: [] };
	runtime.executeAction(sender(), makeAction(1, [null, player3, null]));
	assert.deepEqual(logs, [
		// The port addition reuses the upstream object dump (GameScript.cpp PrintAction
		// debug style): an unnamed object prints "Object: <name>".
		["warning", "Attack(O:Target*): target Object: GHOST not found (sender THIEF)"],
	]);
});

test("QUIETLOG-5: to hide somebody who is not here is a note, to show them a warning", () => {
	const logs = [];
	const runtime = new ScriptRuntime({
		actions: { 1: () => {} },
		getActionName: () => "HideCreature(O:Object*,I:State*Boolean)",
		matching: { getScriptableFromObject: () => null },
		log: (level) => logs.push(level),
	});
	const order = (name, state) => {
		const ghost = { objectName: name, objectFilters: [0], objectFields: [] };
		return Object.assign(makeAction(1, [null, ghost, null]), { int0Parameter: state });
	};
	runtime.executeAction(sender(), order("DEAD_BODY_00", 1));
	runtime.executeAction(sender(), order("SWIFT_THOMAS", 0));
	assert.deepEqual(logs, ["message", "warning"]);
});

test("QUIETLOG-10: to take away somebody who is not here is a note, to send them somewhere an error", () => {
	for (const [name, level] of [
		["DestroySelf()", "message"],
		["MoveToPoint(P:Point*)", "error"],
	]) {
		const logs = [];
		const runtime = new ScriptRuntime({
			actions: { 1: () => {} },
			getActionName: () => name,
			matching: { getScriptableFromObject: () => null },
			log: (told) => logs.push(told),
		});
		const spy = { objectName: "CUTSPY", objectFilters: [0], objectFields: [] };
		runtime.executeAction(sender(), makeAction(1, [spy, null, null]));
		assert.deepEqual(logs, [level], name);
	}
});

test("a missing target is told once, and one who was here and is gone is a note (QUIETLOG-1)", () => {
	const logs = [];
	const runtime = new ScriptRuntime({
		actions: { 1: () => {} },
		getActionName: () => "MoveToPoint(P:Point*)",
		matching: { getScriptableFromObject: () => null },
		log: (level, msg) => logs.push([level, /target Object: (\w+)/.exec(msg)?.[1]]),
	});
	const demon = sender();
	const map = new AreaMap("area");
	const girl = { getScriptName: () => "Girl Form", clearPath() {}, setMap() {} };
	map.clearSearchMapFor = () => {};
	map.actors.push(girl);
	map.removeActor(girl);
	demon.getCurrentArea = () => map;
	const order = (name) =>
		makeAction(1, [{ objectName: name, objectFilters: [0], objectFields: [] }]);
	for (const name of ["girlform", "girlform", "Nobody", "Nobody", "Nobody"])
		runtime.executeAction(demon, order(name));
	assert.deepEqual(
		logs.filter(([level]) => level !== "debug"),
		[
			["message", "girlform"],
			["error", "Nobody"],
		],
	);
	for (let i = 0; i < 1200; i++) runtime.executeAction(demon, order(`n${i}`));
	assert.ok(runtime.missingTold.size <= 500, "it does not remember for ever");
});

test("an opcode with no handler warns once per opcode (EffectQueue.cpp:1234 port gap)", () => {
	const q = new EffectQueue({ getOpcodeDesc: () => null });
	const fx = () =>
		Object.assign(new Effect(), {
			Opcode: 377,
			SourceRef: "SPWI999",
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
		});
	assert.equal(q.applyEffect({ Pos: new Point(0, 0) }, fx(), 0, 0), FX_RESULT.ABORT);
	q.applyEffect({ Pos: new Point(0, 0) }, fx(), 0, 0);
	const warns = lines.filter((e) => e.owner === "EffectQueue");
	assert.equal(warns.length, 1);
	assert.equal(warns[0].levelName, "warning");
	assert.equal(warns[0].category, "spell");
	assert.match(warns[0].message, /Opcode 377 has no handler.*SPWI999/);
});

test("SetVariable: VARIABLES-gated DEBUG trace in the state category", () => {
	const vars = new ScriptVariables({ game: null });
	const store = new Map();
	const fake = {
		getCurrentArea: () => null,
		getScriptName: () => "PC1",
		locals: { updateOrCreate: (k, v) => store.set(k, v), find: () => null },
	};
	setDebugMode(DebugMode.NONE, BitOp.SET);
	vars.setVariable(fake, "SEEN", 1, "LOCALS");
	assert.equal(lines.length, 0);
	setDebugMode(DebugMode.VARIABLES, BitOp.SET);
	vars.setVariable(fake, "SEEN", 2, "LOCALS");
	assert.equal(store.get("SEEN"), 2);
	assert.equal(lines.length, 1);
	assert.equal(lines[0].category, "state");
	assert.deepEqual(
		{ name: lines[0].data.name, value: lines[0].data.value },
		{ name: "SEEN", value: 2 },
	);
});

test("debug events project to owner/category lines; attack-roll/damage are left to Actor.js", () => {
	logDebugEvent(logger, { type: "party-joined", actor: named("IMOEN"), slot: 2 });
	logDebugEvent(logger, { type: "script-travel-failed", actor: named("PC1"), area: "AR9999" });
	logDebugEvent(logger, { type: "door", door: named("DOOR01"), open: true });
	assert.equal(logDebugEvent(logger, { type: "attack-roll" }), false);
	assert.deepEqual(
		lines.map((e) => [e.levelName, e.category, e.owner]),
		[
			["message", "state", "Party"],
			["warning", "travel", "GSUtils"],
			["message", "state", "Door"],
		],
	);
	assert.deepEqual(lines[0].data.actor, { name: "IMOEN", id: 7, area: null });
});

test("store transactions: ok → MESSAGE (store), refusals → WARNING with the reason, steals → steal", () => {
	const session = {
		buy: () => ({ ok: true, cost: 20 }),
		sell: () => ({ ok: false, reason: "unsellable" }),
		steal: () => ({ ok: false, reason: "caught", closed: true }),
	};
	logStoreSession(logger, "TEMP01", session);
	assert.deepEqual(session.buy(named("PC1"), 3), { ok: true, cost: 20 });
	session.sell(named("PC1"), 5);
	session.steal(named("PC1"), 0);
	assert.deepEqual(
		lines.map((e) => [e.levelName, e.category, e.owner]),
		[
			["message", "store", "Store"],
			["warning", "store", "Store"],
			["message", "steal", "Steal"],
		],
	);
	assert.match(lines[1].message, /sell\(5\) by PC1: failed \(unsellable\)/);
	assert.deepEqual(lines[0].data.result, { ok: true, cost: 20 });
});

test("dialog events: state/ended at MESSAGE, lines/options at DEBUG, all in dialog", () => {
	const handler = { dlg: { resRef: "IMOEN" } };
	logDialogEvent(logger, { type: "state", index: 4, target: named("IMOEN") }, handler);
	logDialogEvent(logger, { type: "line", strRef: 1234, entity: named("IMOEN") }, handler);
	logDialogEvent(logger, { type: "ended" }, handler);
	assert.deepEqual(
		lines.map((e) => [e.levelName, e.category, e.data.dialog]),
		[
			["message", "dialog", "IMOEN"],
			["debug", "dialog", "IMOEN"],
			["message", "dialog", "IMOEN"],
		],
	);
});
