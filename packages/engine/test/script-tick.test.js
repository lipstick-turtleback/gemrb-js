// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { ACF_OVERRIDE, AF_CONTINUE, AF_IMMEDIATE } from "../src/core/GameScript/ScriptFlags.js";
import {
	Actor,
	GA,
	GFFlags,
	IE,
	IF,
	MemoryStream,
	Point,
	Region,
	SClassID,
	Scriptable,
	ScriptableType,
	ScriptRuntime,
} from "../src/index.js";

// A stub area must point to itself like GemRB's real Map (Map.cpp:201);
// SetMap guards on GetCurrentArea (Scriptable.cpp:102–106).
const stubMap = (o = {}) => {
	o.getCurrentArea = () => o;
	return o;
};

const { ST_AREA, ST_PROXIMITY, ST_DOOR } = ScriptableType;
const area = (services) => new Scriptable(ST_AREA, services);
const flags =
	(...features) =>
	(flag) =>
		features.includes(flag);
const makeActor = (services = {}) => {
	const actor = new Actor(services);
	actor.activate();
	actor.interrupt();
	return actor;
};
const tickAtPhase = (scriptable) => {
	scriptable.Ticks = (scriptable.globalID & 15) + 16;
	scriptable.tickScripting();
};
const slot = (update) => ({ update, dispose() {} });

function compiled(actionIDs = []) {
	const nil = `${"0 ".repeat(12)}""OB`;
	const actions = actionIDs.flatMap((id, i) => [
		`${id}OB`,
		nil,
		"OB",
		nil,
		"OB",
		nil,
		'0 0 0 0 0"" "" AC',
		i + 1 < actionIDs.length ? "AC" : "RE",
	]);
	const body = [
		"SC",
		"CR",
		"CO",
		"CO",
		"RS",
		"RE",
		actions.length ? "100AC" : "100",
		...actions,
		"RS",
		"CR",
		"SC",
	].join("\n");
	return new MemoryStream("script", new TextEncoder().encode(body));
}

test("SetScript selects the resource type and caches the case-folded resref across slots", () => {
	const reads = [];
	const runtime = new ScriptRuntime({
		readScriptStream: (name, type) => {
			reads.push([name, type]);
			// A missing script stream fails upstream (GetScript aborts); the engine
			// logs through Logging.error, which throws (Rule 12 / GemRB assert-abort).
			return name.toLowerCase() === "bad" ? null : compiled();
		},
	});
	const owner = area({ scriptRuntime: runtime });
	const other = area({ scriptRuntime: runtime });
	owner.setScript("Shared", 4, true);
	other.setScript("shared", 0, true);
	assert.equal(owner.Scripts[4].script, other.Scripts[0].script);
	assert.equal(owner.Scripts[4].scriptlevel, 4);
	assert.equal(runtime.bcsCache.refCount("shared"), 2);
	assert.deepEqual(reads, [["Shared", SClassID.IE_BS_CLASS_ID]]);
	owner.setScript("nOnE", 4);
	assert.equal(owner.Scripts[4], null);
	assert.equal(runtime.bcsCache.refCount("shared"), 1);
	other.setScript("", 0);
	assert.equal(runtime.bcsCache.refCount("shared"), -1);
	owner.setScript("Shared", 2, true);
	assert.deepEqual(reads[1], ["Shared", SClassID.IE_BCS_CLASS_ID]);
	// idx >= MAX_SCRIPTS aborts upstream (Scriptable.cpp:122–124 error()).
	assert.throws(() => owner.setScript("bad", 8), /Invalid script index/);

	const library = area({ scriptRuntime: runtime, useAsLibrary: true });
	library.setScript("NONE", 0);
	assert.equal(library.Scripts[0].name, "NONE");
});

test("createScript shares case-folded cache entries and releases each slot exactly once", () => {
	const reads = [];
	const runtime = new ScriptRuntime({
		readScriptStream: (name, type) => {
			reads.push([name, type]);
			return name === "missing" ? null : compiled();
		},
	});
	const owner = area({ scriptRuntime: runtime });
	const first = runtime.createScript("MiXeD", owner);
	assert.equal(first.name, "MiXeD");
	assert.equal(first.owner, owner);
	assert.equal(first.scriptlevel, 0);
	assert.equal(first.lastResponseBlock, -1);
	assert.equal(first.running, false);
	assert.equal(first.dead, false);
	assert.equal(runtime.bcsCache.refCount("mixed"), 1);

	const second = runtime.createScript("mixed", owner, 3, true);
	assert.equal(second.script, first.script, "cache keys exclude the BCS/BS resource type");
	assert.equal(second.scriptlevel, 3);
	assert.equal(runtime.bcsCache.refCount("mixed"), 2);
	assert.deepEqual(reads, [["MiXeD", SClassID.IE_BCS_CLASS_ID]]);

	first.dispose();
	assert.equal(first.script, null);
	assert.equal(runtime.bcsCache.refCount("mixed"), 1);
	first.dispose();
	assert.equal(runtime.bcsCache.refCount("mixed"), 1, "disposal is idempotent");
	second.dispose();
	assert.equal(runtime.bcsCache.refCount("mixed"), -1);

	const missing = runtime.createScript("missing", owner);
	assert.equal(missing.script, null);
	assert.equal(missing.releaseCachedScript, null);
	missing.dispose();
	assert.equal(runtime.bcsCache.refCount("missing"), -1);
});

test("missing and invalid scripts are retried without poisoning the cache", () => {
	let reads = 0;
	const runtime = new ScriptRuntime({
		readScriptStream: () => {
			reads++;
			if (reads === 1) return null;
			if (reads === 2) return new MemoryStream("invalid", Uint8Array.of(1, 2, 3));
			return compiled();
		},
	});
	const owner = area({ scriptRuntime: runtime });
	owner.setScript("retry", 0);
	assert.equal(owner.Scripts[0].script, null);
	owner.setScript("retry", 0);
	assert.equal(owner.Scripts[0].script, null);
	owner.setScript("retry", 0);
	assert.ok(owner.Scripts[0].script);
	assert.equal(reads, 3);
	assert.equal(runtime.bcsCache.refCount("retry"), 1);
});

test("running scripts can replace or clear their own slot without losing the replacement", () => {
	const observations = [];
	const runtime = new ScriptRuntime({
		readScriptStream: (name) => compiled(name === "old" ? [1] : [2]),
		actionFlags: { 1: AF_IMMEDIATE, 2: AF_IMMEDIATE },
		actions: {
			1: (sender) => {
				const old = sender.Scripts[0];
				assert.equal(old.running, true);
				sender.setScript("new", 0);
				assert.equal(old.dead, true);
				assert.equal(runtime.bcsCache.refCount("old"), 1);
				observations.push("old");
			},
			2: (sender) => {
				sender.setScript("NONE", 0);
				observations.push("new");
			},
		},
	});
	const owner = area({ scriptRuntime: runtime });
	owner.setScript("old", 0);
	owner.executeScript();
	assert.equal(owner.Scripts[0].name, "new");
	assert.equal(runtime.bcsCache.refCount("old"), -1);
	owner.executeScript();
	assert.equal(owner.Scripts[0], null);
	assert.equal(runtime.bcsCache.refCount("new"), -1);
	assert.deepEqual(observations, ["old", "new"]);
});

test("Update expires selection state, then runs first-area scripts and queued actions in order", () => {
	const order = [];
	const runtime = new ScriptRuntime({
		readScriptStream: () => compiled([1]),
		actions: {
			1: (sender) => {
				order.push([
					sender.Ticks,
					sender.AdjustedTicks,
					sender.AuraCooldown,
					sender.InterruptCasting,
				]);
			},
		},
	});
	const owner = area({ scriptRuntime: runtime });
	owner.globalID = 8;
	owner.AuraCooldown = 2;
	owner.UnselectableTimer = 1;
	owner.UnselectableType = 1;
	owner.InterruptCasting = true;
	owner.setScript("area", 0);
	owner.update();
	assert.deepEqual(order, [[1, 1, 1, true]]);
	assert.equal(owner.InterruptCasting, false);
	assert.equal(owner.UnselectableType, 0);
	assert.equal(owner.ScriptTicks, 1);
	owner.update();
	assert.equal(owner.ScriptTicks, 1);
	assert.equal(owner.AuraCooldown, 0);
	assert.equal(order.length, 1);

	const pc = makeActor({
		InParty: true,
		game: { selectActor: (_actor, select, mode) => order.push([select, mode]) },
		setEventFlag: (event) => order.push(event),
	});
	// Scriptable.cpp:171 calls the actor's own SetCircleSize, not a service (CHU-98)
	pc.setCircleSize = () => order.push("circle");
	pc.globalID = 8;
	pc.UnselectableTimer = 1;
	pc.UnselectableType = 2;
	pc.update();
	assert.deepEqual(order.slice(1), ["circle", [true, 2], 4]);
	assert.equal(pc.UnselectableType, 0);
	assert.equal(pc.ScriptTicks, 0);
});

test("death grants one scheduled script pass and forced events still wait for the stagger phase", () => {
	const actor = makeActor();
	let runs = 0;
	actor.Scripts[0] = slot(() => {
		runs++;
		return true;
	});
	actor.InternalFlags |= IF.REALLYDIED | IF.JUSTDIED;
	actor.globalID = 3;
	actor.Ticks = 2;
	actor.tickScripting();
	assert.equal(runs, 0);
	assert.ok(actor.InternalFlags & IF.FORCEUPDATE);
	tickAtPhase(actor);
	assert.equal(runs, 1);
	assert.equal(actor.ScriptTicks, 1);
	assert.equal(actor.TriggerCountdown, 4);
	assert.equal(actor.InternalFlags & (IF.FORCEUPDATE | IF.JUSTDIED), 0);
	tickAtPhase(actor);
	assert.equal(runs, 1);
	assert.equal(actor.ScriptTicks, 1);
});

test("neutral actors use four fog corners and offscreen-inhibition stat overrides", () => {
	const points = [];
	let explored = false;
	let viewport = new Region(0, 0, 20, 20);
	const actor = makeActor({ gameControl: { viewport: () => viewport } });
	actor.setBase(IE.IE_EA, 100);
	// Actor::DrawingRegion returns the box UpdateDrawingRegion last computed
	// (Actor.cpp:8662–8667), not the raw BBox.
	actor._drawingRegion = new Region(4, 5, 6, 7);
	actor.setPos(new Point(6, 7));
	actor.setMap(
		stubMap({
			isExplored: (point) => {
				points.push([point.x, point.y]);
				return explored && point.x === 4 && point.y === 12;
			},
		}),
	);
	let runs = 0;
	actor.Scripts[0] = slot(() => {
		runs++;
		return true;
	});
	tickAtPhase(actor);
	assert.equal(runs, 0);
	assert.deepEqual(points, [
		[10, 12],
		[10, 5],
		[4, 5],
		[4, 12],
	]);
	explored = true;
	tickAtPhase(actor);
	assert.equal(runs, 1);
	viewport = new Region(100, 100, 20, 20);
	tickAtPhase(actor);
	assert.equal(runs, 1);
	actor.setBase(IE.IE_ENABLEOFFSCREENAI, 1);
	tickAtPhase(actor);
	assert.equal(runs, 2);
	actor.setBase(IE.IE_ENABLEOFFSCREENAI, 0);
	actor.setBase(IE.IE_MC_FLAGS, IE.MC_IGNORE_INHIBIT_AI);
	tickAtPhase(actor);
	assert.equal(runs, 3);
});

test("busy actors use explored viewport, trigger countdown, forced updates and idle thresholds", () => {
	let explored = false;
	const actor = makeActor({
		hasFeature: flags(GFFlags.START_ACTIVE),
		gameControl: { viewport: () => new Region(-1, -1, 10, 10) },
	});
	actor.setMap(stubMap({ isExplored: () => explored }));
	actor.InternalFlags &= ~IF.FORCEUPDATE;
	actor.clearTriggers();
	actor.CurrentAction = { flags: 0 };
	let runs = 0;
	actor.Scripts[0] = slot(() => {
		runs++;
		return false;
	});
	tickAtPhase(actor);
	assert.equal(actor.IdleTicks, 1);
	explored = true;
	tickAtPhase(actor);
	assert.equal(runs, 1);
	explored = false;
	actor.TriggerCountdown = 1;
	tickAtPhase(actor);
	assert.equal(runs, 2);
	assert.equal(actor.TriggerCountdown, 0);
	actor.immediateEvent();
	tickAtPhase(actor);
	assert.equal(runs, 3);
	actor.IdleTicks = 15;
	tickAtPhase(actor);
	assert.equal(runs, 3);
	tickAtPhase(actor);
	assert.equal(runs, 4);
	actor.setBase(IE.IE_STATE_ID, IE.STATE_CHARMED);
	for (let i = 0; i < 5; i++) {
		actor.immediateEvent();
		tickAtPhase(actor);
	}
	assert.equal(actor.IdleTicks, 5);
	assert.equal(runs, 4);
	actor.immediateEvent();
	tickAtPhase(actor);
	assert.equal(runs, 5);
});

test("ExecuteScript gates cutscenes, final dialog queues and individual dialog participants", () => {
	let cutscene = true;
	let dialogueFlags = 0;
	let participant = null;
	const gameControl = {
		inCutscene: () => cutscene,
		inDialog: () => participant !== null,
		getDialogueFlags: () => dialogueFlags,
		hasDialogParticipant: (sender) => participant === sender,
	};
	let runs = 0;
	const bg2 = area({ gameControl });
	const bg1 = area({ gameControl, hasFeature: flags(GFFlags.CUTSCENE_AREASCRIPTS) });
	const proximity = new Scriptable(ST_PROXIMITY, bg1.services);
	const door = new Scriptable(ST_DOOR, bg1.services);
	const actor = makeActor({ gameControl });
	for (const s of [bg2, bg1, proximity, door, actor])
		s.Scripts[0] = slot(() => {
			runs++;
		});
	for (const s of [bg2, bg1, proximity, door, actor]) s.executeScript();
	assert.equal(runs, 2);
	cutscene = false;
	dialogueFlags = 256;
	bg2.executeScript();
	bg1.executeScript();
	assert.equal(runs, 3);
	participant = actor;
	actor.executeScript();
	assert.equal(runs, 3);
	actor.setBase(IE.IE_IGNOREDIALOGPAUSE, 1);
	actor.executeScript();
	assert.equal(runs, 4);
});

test("ExecuteScript respects protected actions, hold stats and the Edwin autopilot exception", () => {
	const actor = makeActor({ InParty: true });
	let runs = 0;
	actor.Scripts[0] = slot(() => {
		runs++;
	});
	actor.noInterrupt();
	actor.addAction({ actionID: 1 });
	actor.executeScript();
	assert.equal(runs, 0);
	actor.interrupt();
	actor.CurrentActionInterruptible = false;
	actor.executeScript();
	actor.actionQueue.length = 0;
	assert.throws(() => actor.executeScript(), /No current action/);
	actor.CurrentActionInterruptible = true;
	actor.CurrentAction = { flags: ACF_OVERRIDE };
	actor.executeScript();
	actor.releaseCurrentAction();
	assert.equal(runs, 0);

	for (const stat of [IE.IE_CASTERHOLD, IE.IE_SUMMONDISABLE]) {
		actor.setBase(stat, 1);
		actor.executeScript();
		actor.setBase(stat, 0);
	}
	actor.UnselectableTimer = 1;
	actor.LongName = "Other";
	actor.executeScript();
	assert.equal(runs, 0);
	actor.LongName = "Edwin";
	actor.executeScript();
	assert.equal(runs, 1);
	actor.LongName = "Other";
	actor.UnselectableType = 1;
	actor.executeScript();
	assert.equal(runs, 2);
});

test("party AI limits slots and hardcoded overrides clear triggers before idle processing", () => {
	const calls = [];
	let overriding = false;
	const game = { nextBored: 101, controlStatus: 0 };
	const actor = makeActor({ InParty: true, game });
	// record Actor::OverrideActions / IdleActions, which ExecuteScript calls on the actor
	actor.overrideActions = () => overriding;
	actor.idleActions = (busy) => calls.push(["idle", busy]);
	actor.Modal = { State: 5 }; // act->Modal.State == Modal::ShamanDance (Scriptable.cpp:331)
	actor.validTarget = (ga) => ga === GA.SELECT;
	actor.Scripts[0] = slot(() => {
		calls.push(0);
		return false;
	});
	actor.Scripts[1] = slot(() => {
		calls.push(1);
		return true;
	});
	actor.executeScript();
	assert.equal(game.nextBored, 0);
	assert.deepEqual(calls, [0, ["idle", false]]);
	assert.ok(actor.triggers.length);
	game.controlStatus = 1;
	actor.executeScript();
	assert.deepEqual(calls.slice(2), [0, 1, ["idle", false]]);
	assert.equal(actor.triggers.length, 0);
	actor.partyRested();
	overriding = true;
	actor.executeScript();
	assert.equal(actor.triggers.length, 0);
	assert.equal(calls.length, 5);
});

test("outer slot loop carries Continue and stops at the first response without it", () => {
	const actions = [];
	const runtime = new ScriptRuntime({
		readScriptStream: (name) => compiled(name === "first" ? [1, 2] : name === "second" ? [3] : [4]),
		actionFlags: { 2: AF_IMMEDIATE | AF_CONTINUE },
		actions: { 1: () => actions.push(1), 3: () => actions.push(3), 4: () => actions.push(4) },
	});
	const actor = makeActor({ scriptRuntime: runtime });
	for (const [i, name] of ["first", "second", "third"].entries()) actor.setScript(name, i);
	tickAtPhase(actor);
	assert.equal(actor.scriptLevel, 1);
	assert.equal(actor.triggers.length, 0);
	actor.processActions();
	assert.deepEqual(actions, [1, 3]);
});
