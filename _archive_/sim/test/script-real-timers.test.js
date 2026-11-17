// Round 76: the RealTime clock (Game.h:254) with RealSetGlobalTimer
// (Actions.cpp:176–182) and the RealGlobalTimerExact/Expired/NotExpired
// triggers (Triggers.cpp:778–805), plus ChangeAIScript
// (Actions.cpp:897–905 → Scriptable::SetScript Scriptable.cpp:120–139)
// with its async .bcs loader seam (script-loader.js).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CompiledScript,
	createScriptLoader,
	Game,
	isRealResRef,
	registerCoreActions,
	registerCoreTriggers,
	Scriptable,
} from "@grb/sim";

const skipDisc =
	process.env.GRB_TEST_DATA === "1" ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url);

function freshRegistry() {
	const registry = {
		triggersByName: new Map(),
		triggersById: new Map(),
		actionsByName: new Map(),
		actionsById: new Map(),
	};
	registerCoreActions(registry);
	registerCoreTriggers(registry);
	return registry;
}

const act = (id, over = {}) => ({
	id,
	int0: 0,
	x: 0,
	y: 0,
	int1: 0,
	int2: 0,
	str0: "",
	str1: "",
	objects: [],
	...over,
});
const trg = (id, over = {}) => ({ id, int0: 0, flags: 0, str0: "", str1: "", ...over });

test("RealSetGlobalTimer stamps the expiry on RealTime, not GameTime", () => {
	const registry = freshRegistry();
	const game = new Game({ scriptRegistry: registry });
	game.advanceTime(100); // gameTime and realTime now diverge on purpose
	// RealSetGlobalTimer("t", "GLOBAL", 5) — 5 s × tps + RealTime
	// (defaultTicksPerSec, BG2 default 15 — world.time.ticksPerSec).
	registry.actionsByName.get("realsetglobaltimer")({
		action: act(268, { str0: "t", str1: "GLOBAL", int0: 5 }),
		owner: new Scriptable({ type: 0 }),
		world: game,
	});
	assert.equal(game.getVariable("t", "GLOBAL"), 5 * game.time.ticksPerSec + game.realTime);
});

test("RealGlobalTimer* read the RealTime clock; all three need a live var", () => {
	const registry = freshRegistry();
	const game = new Game({ scriptRegistry: registry });
	const owner = new Scriptable({ type: 0 });
	// A live session: a timer set at RealTime 0 is indistinguishable from a
	// missing one (`valid && value1`), so run the clock past zero first.
	game.realTime = 1000;
	const run = (name, str0) =>
		registry.triggersByName.get(name)({
			trigger: trg(0, { str0, str1: "GLOBAL" }),
			owner,
			world: game,
		});
	// Missing variable: every member of the family answers false — the
	// `valid && value1` guard covers Exact too (Triggers.cpp:782–788).
	assert.equal(run("realglobaltimerexact", "none"), 0);
	assert.equal(run("realglobaltimerexpired", "none"), 0);
	assert.equal(run("realglobaltimernotexpired", "none"), 0);
	// Zero variable: same — ZERO_TIMER_IS_VALID (feature 51) is a BG2 "no".
	game.setVariable("zero", "GLOBAL", 0);
	assert.equal(run("realglobaltimerexpired", "zero"), 0);
	// Live expiry in the future: not-expired yes, expired no.
	game.setVariable("soon", "GLOBAL", game.realTime + 10);
	assert.equal(run("realglobaltimernotexpired", "soon"), 1);
	assert.equal(run("realglobaltimerexpired", "soon"), 0);
	assert.equal(run("realglobaltimerexact", "soon"), 0);
	// Exact: the tick the expiry equals RealTime (Triggers.cpp:784–786).
	game.setVariable("now", "GLOBAL", game.realTime);
	assert.equal(run("realglobaltimerexact", "now"), 1);
	// Expired: strict `<` (Triggers.cpp:795), so the equality tick is still
	// not expired, one tick later it is.
	game.realTime++;
	assert.equal(run("realglobaltimerexact", "now"), 0);
	assert.equal(run("realglobaltimerexpired", "now"), 1);
});

test("realTime runs while a frozen dialog holds GameTime", () => {
	const registry = freshRegistry();
	const game = new Game({ scriptRegistry: registry });
	game.realTime = 500; // whatever the session clock has accumulated
	game.advanceTime(100);
	const gameTimeBefore = game.gameTime;
	// DF_FREEZE_SCRIPTS dialog (GlobalTimer.cpp:168–177): GameTime stops but
	// the engine is still in the game — RealTime keeps ticking, which is the
	// whole point of the RealGlobalTimer family (GlobalTimer.cpp:30/161/186).
	game.activeDialog = { ended: false, freezeScripts: true };
	for (let i = 0; i < 10; i++) game.worldTick();
	assert.equal(game.gameTime, gameTimeBefore, "gameTime frozen by the dialog");
	assert.equal(game.realTime, 500 + 10, "realTime kept running");
	game.activeDialog = null;
	for (let i = 0; i < 10; i++) game.worldTick();
	assert.equal(game.gameTime, gameTimeBefore + 10, "gameTime resumes");
	assert.equal(game.realTime, 500 + 20);
});

test("timer read-back: a 1 s RealSetGlobalTimer expires past its RealTime deadline", () => {
	const registry = freshRegistry();
	const game = new Game({ scriptRegistry: registry });
	const owner = new Scriptable({ type: 0 });
	const setTimer = () =>
		registry.actionsByName.get("realsetglobaltimer")({
			action: act(268, { str0: "wait1", str1: "GLOBAL", int0: 1 }),
			owner,
			world: game,
		});
	setTimer();
	const check = (name) =>
		registry.triggersByName.get(name)({
			trigger: trg(0, { str0: "wait1", str1: "GLOBAL" }),
			owner,
			world: game,
		});
	// deadline = realTime + 1 s × tps; the exact deadline tick is not yet
	// expired (strict `<`), one tick after it is.
	assert.equal(check("realglobaltimernotexpired"), 1);
	while (game.getVariable("wait1", "GLOBAL") >= game.realTime) game.worldTick();
	assert.equal(check("realglobaltimerexpired"), 1);
	assert.equal(check("realglobaltimernotexpired"), 0);
});

test("ChangeAIScript installs, swaps and clears slots on the sender", () => {
	const registry = freshRegistry();
	const game = new Game({ scriptRegistry: registry });
	const compiledA = new CompiledScript({ blocks: [] });
	const compiledB = new CompiledScript({ blocks: [] });
	const loader = {
		peek: (ref) => (ref.toUpperCase() === "DRUIDX" ? compiledA : compiledB),
		load: async () => null,
	};
	game.scriptLoader = loader;
	const owner = new Scriptable({ type: 0 });
	owner.addScript(0, compiledA); // untouched slot
	// fake loader: DRUIDX resolves to compiledA, anything else to compiledB
	const change = (str0, int0) =>
		registry.actionsByName.get("changeaiscript")({
			action: act(60, { str0, int0 }),
			owner,
			world: game,
		});
	assert.equal(change("druidx", 2), "done", "install: returns done once the peeked script lands");
	assert.equal(owner.scripts[2], compiledA, "slot 2 holds the loaded script");
	assert.equal(owner.scripts[0], compiledA, "other slots untouched");
	assert.equal(change("", 2), "done");
	assert.equal(owner.scripts[2], null, 'empty resref clears the slot ("NONE" too)');
	assert.equal(change("none", 6), "done");
	assert.equal(owner.scripts[6], null);
	assert.equal(change("druidx", 7), "done");
	assert.equal(owner.scripts[7], compiledA, "slot 7 (WTARSGT) works like any other");
	assert.equal(change("druidx", 9), "done", "int0 >= MAX_SCRIPTS returns silently");
	assert.equal(owner.scripts.length, 8);
	assert.equal(owner.scripts[7], compiledA, "the out-of-range pass changed nothing");
	// "0" is a real resref to GemRB's IsEmpty only via our NO_SCRIPT set;
	// Scriptable::SetScript takes IsEmpty ("" only) or NONE, but ARE/CRE
	// boot treats "0" as empty too — same set, same law (area-boot.js).
	assert.ok(!isRealResRef("0"));
	assert.ok(isRealResRef("druidx"));
});

test("ChangeAIScript holds one pass while the async .bcs loads", async () => {
	const registry = freshRegistry();
	const game = new Game({ scriptRegistry: registry });
	let loads = 0;
	let peeked; // undefined = never asked
	let resolveLoad = null;
	const loader = {
		peek: () => peeked,
		load: () => {
			loads++;
			return new Promise((r) => {
				resolveLoad = () => {
					peeked = null; // silent miss, now answerable
					r(null);
				};
			});
		},
	};
	game.scriptLoader = loader;
	const owner = new Scriptable({ type: 0 });
	const change = () =>
		registry.actionsByName.get("changeaiscript")({
			action: act(60, { str0: "wtarsgt", int0: 7 }),
			owner,
			world: game,
		});
	// WTARSGT never loaded: peek undefined → kick the load, hold the action.
	assert.equal(change(), undefined, "action holds while the script is in flight");
	assert.equal(loads, 1);
	assert.equal(change(), undefined, "still holding");
	assert.equal(loads, 1, "one in-flight load only (applySpellWaitRef law)");
	resolveLoad();
	await new Promise((r) => setTimeout(r, 0));
	// peek now answers null (silent miss) → the held action releases.
	assert.equal(change(), "done");
	assert.equal(owner.scripts[7], null);
	assert.equal(owner.changeAIScriptWaitRef, undefined, "wait ref cleared on release");
});

test("createScriptLoader: miss is silent and cached, hit compiles once", async () => {
	const files = { DRUIDX: "SC\r\nCR\r\nEND\r\n" };
	let reads = 0;
	const scheduler = {
		getBytes: async (name) => {
			reads++;
			if (!(name in files)) return null;
			return new TextEncoder().encode(files[name]);
		},
	};
	const loader = createScriptLoader(scheduler);
	assert.equal(loader.peek("druidx"), undefined, "never asked");
	assert.equal(loader.peek("0"), null, "NO_SCRIPT ref never loads");
	assert.equal(await loader.load("missing"), null, "scheduler miss is silent");
	assert.equal(await loader.load("missing"), null);
	assert.equal(reads, 1, "the miss is cached");
	// A parseable .bcs compiles to one shared CompiledScript; a second
	// peek/load never re-reads the disc.
	const compiled = await loader.load("druidx");
	assert.ok(compiled instanceof CompiledScript);
	assert.equal(loader.peek("DRUIDX"), compiled, "peek agrees after load, case-folded");
	assert.equal(await loader.load("druidx"), compiled);
	assert.equal(reads, 2, "loaded once");
});

test("demo ids tables bind the round-76 opcodes", { skip: skipDisc }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { buildScriptRegistry } = await import("@grb/sim");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME.pathname),
		{ gamePath: GAME.pathname },
		{ compression: nodeCompression },
	);
	const triggerText = (await scheduler.getText("TRIGGER", TYPE_BY_EXT.ids)).replaceAll(
		"\r\n",
		"\n",
	);
	const actionText = (await scheduler.getText("ACTION", TYPE_BY_EXT.ids)).replaceAll("\r\n", "\n");
	const reg = buildScriptRegistry({ triggerIdsText: triggerText, actionIdsText: actionText });
	// TRIGGER.ids stores 0x40B5/0x40B6/0x40B7 (TF_CONDITION | id); dispatch
	// masks i &= 0x3fff (GameScript.cpp:1394–1395), so the bound slots are
	// 181/182/183 — RealGlobalTimerExpired is the disc's only user (×6).
	assert.equal(
		reg.triggersById.get(0x40b5 & 0x3fff),
		reg.triggersByName.get("realglobaltimerexact"),
	);
	assert.equal(
		reg.triggersById.get(0x40b6 & 0x3fff),
		reg.triggersByName.get("realglobaltimerexpired"),
	);
	assert.equal(
		reg.triggersById.get(0x40b7 & 0x3fff),
		reg.triggersByName.get("realglobaltimernotexpired"),
	);
	// ACTION.ids carries decimal ids verbatim — no mask (SetupActions).
	assert.equal(reg.actionsById.get(268), reg.actionsByName.get("realsetglobaltimer"));
	assert.equal(reg.actionsById.get(60), reg.actionsByName.get("changeaiscript"));
	assert.equal(reg.actionsById.get(208), reg.actionsByName.get("movetoobjectnointerrupt"));
});

test("SetAreaScript installs/swaps/clears the area script slot (Actions.cpp:936)", () => {
	const registry = freshRegistry();
	const game = new Game({ scriptRegistry: registry });
	const compiledA = new CompiledScript({ blocks: [] });
	const compiledB = new CompiledScript({ blocks: [] });
	game.scriptLoader = {
		peek: (ref) => (ref.toUpperCase() === "CUTSKIP2" ? compiledA : compiledB),
		load: async () => null,
	};
	const areaScript = new Scriptable({ type: 5 }); // ST_AREA
	const owner = new Scriptable({ type: 0 });
	owner.map = { script: areaScript };
	const set = (str0, int0) =>
		registry.actionsByName.get("setareascript")({
			action: act(0, { str0, int0 }),
			owner,
			world: game,
		});
	assert.equal(set("cutskip2", 0), "done");
	assert.equal(areaScript.scripts[0], compiledA, "OVERRIDE slot holds the script");
	assert.equal(set("other", 1), "done");
	assert.equal(areaScript.scripts[1], compiledB);
	assert.equal(set("", 0), "done");
	assert.equal(areaScript.scripts[0], null, "empty resref clears the slot");
	assert.equal(set("cutskip2", 9), "done", "out-of-range slot is a no-op");
	// no area script → silent no-op
	const orphan = new Scriptable({ type: 0 });
	orphan.map = {};
	assert.equal(
		registry.actionsByName.get("setareascript")({
			action: act(0, { str0: "cutskip2", int0: 0 }),
			owner: orphan,
			world: game,
		}),
		"done",
	);
});
