// r1854 — the four GSUtils exports deferred from r1853 (audit-gsutils-tail-2026-12-06.md):
//   scriptTravelPending / moveActorWithTravelEffect (GSUtils.cpp:1382–1417),
//   findOffScreenPoint (:790–847) and beginDialog's refusal arms (:1109–1361).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	beginDialog,
	findOffScreenPoint,
	moveActorWithTravelEffect,
	scriptTravelPending,
} from "../src/core/GameScript/GSUtils.js";
import { ACTION_DEFERRED, BD, CC } from "../src/core/GameScript/ScriptFlags.js";
import { DF_IN_DIALOG } from "../src/core/GUI/GameControlDefs.js";
import { GFFlags, IE, IE_ANI, IF } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""} ${m.level} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

const AREA = { x: 100, y: 200 };

function travelActor({ persistent = false } = {}) {
	const calls = [];
	return {
		InParty: false,
		Pos: { x: 1, y: 2 },
		calls,
		persistent: () => persistent,
		getCurrentArea: () => ({
			getScriptRef: () => "ar0001",
			removeActor: (a) => calls.push(["remove", a]),
		}),
		getScriptName: () => "Tester",
		getGlobalID: () => 7,
		setPosition: (p, adjust) => calls.push(["position", p, adjust]),
		setStance: (s) => calls.push(["stance", s]),
		setOrientation: (o, force) => calls.push(["orientation", o, force]),
	};
}

test("scriptTravelPending answers only for a different area with a pending prepare (GSUtils.cpp:1382–1395)", () => {
	const games = (over) => ({
		services: { prepareScriptTravel: () => "pending", ...over },
		getMap: () => null,
	});
	const actor = travelActor();
	assert.equal(
		scriptTravelPending({ services: {}, getMap: () => null }, actor, ""),
		false,
		"no area",
	);
	assert.equal(
		scriptTravelPending(games(), actor, "AR0001"),
		false,
		"the current area needs no travel",
	);
	assert.equal(
		scriptTravelPending({ services: {}, getMap: () => null }, actor, "ar0002"),
		false,
		"no prepare seam means the synchronous path",
	);
	assert.equal(
		scriptTravelPending(
			{ services: { prepareScriptTravel: () => "pending" }, getMap: () => ({}) },
			actor,
			"ar0002",
		),
		false,
		"an already loaded destination is not pending",
	);
	assert.equal(scriptTravelPending(games(), actor, "ar0002"), true);
	assert.equal(
		scriptTravelPending(
			{ services: { prepareScriptTravel: () => "failed" }, getMap: () => null },
			actor,
			"ar0002",
		),
		false,
		"any other answer falls through to the synchronous path",
	);
});

test("moveActorWithTravelEffect defers on a pending prepare and moves directly otherwise (GSUtils.cpp:1382–1417)", () => {
	const pendingGame = {
		services: { prepareScriptTravel: () => "pending" },
		getMap: () => null,
	};
	// persistent() actors never build the VVC effect, so the deferred branch is the
	// one under test here rather than prepareMovementEffect's effect plumbing.
	assert.equal(
		moveActorWithTravelEffect(pendingGame, travelActor({ persistent: true }), "ar0002", AREA, 8),
		ACTION_DEFERRED,
	);

	// persistent() actors never take the VVC effect path, so this goes straight to
	// MoveBetweenAreasCore: same area → no map load, position/stance/orientation set.
	const actor = travelActor({ persistent: true });
	let before = 0;
	const moved = moveActorWithTravelEffect(pendingGame, actor, "ar0001", AREA, 8, {
		beforeMove: () => before++,
	});
	assert.equal(moved, true);
	assert.equal(before, 1, "beforeMove runs before the move");
	assert.deepEqual(actor.calls, [
		["position", AREA, true],
		["stance", IE_ANI.READY],
		["orientation", 8, false],
	]);
});

test("findOffScreenPoint returns an edge point inside the centered 640x480 viewport (GSUtils.cpp:790–847)", () => {
	const map = {
		getBlocked: () => 1, // PATH_MAP_FLAGS.PASSABLE
		isWalkableTo: () => true,
	};
	const sender = { Pos: { x: 0, y: 0 }, getCurrentArea: () => map };
	const runtime = {
		gameControl: { getViewport: () => ({ x: 1000, y: 500, w: 800, h: 600 }) },
		rand: () => 0, // first step 0, edge walk starts at step 0
	};
	// The 640x480 box sits at x = 1000 + (800-640)/2 = 1080, y = 500 + (600-480)/2 = 560;
	// step 0 with offset 0 is its top-left corner.
	assert.deepEqual(findOffScreenPoint(sender, 0, false, runtime), { x: 1080, y: 560 });

	// A non-passable map exhausts the walk and falls back: 0,0 without `phase`.
	const blocked = { getBlocked: () => 0, isWalkableTo: () => true };
	const blockedSender = { Pos: { x: 0, y: 0 }, getCurrentArea: () => blocked };
	assert.deepEqual(findOffScreenPoint(blockedSender, 0, false, runtime), { x: 0, y: 0 });
	// …and the centre of that box with `phase` (1080 + 320, 560 + 240).
	assert.deepEqual(findOffScreenPoint(blockedSender, 0, true, runtime), { x: 1400, y: 800 });

	// With CC.OBJECT the walkable goal is the sender, so a failing walkability check
	// also exhausts the walk.
	const unreachable = { getBlocked: () => 1, isWalkableTo: () => false };
	const objectSender = { Pos: { x: 40, y: 40 }, getCurrentArea: () => unreachable };
	assert.deepEqual(findOffScreenPoint(objectSender, CC.OBJECT, false, runtime), { x: 0, y: 0 });
});

function dialogRuntime(over = {}) {
	const released = { count: 0 };
	const sender = {
		Type: 0,
		getScriptName: () => "GATEWARD",
		getStat: () => 0,
		getInternalFlag: () => IF.VISIBLE,
		releaseCurrentAction() {
			released.count++;
		},
		getCurrentArea: () => ({ getScriptRef: () => "ar0001" }),
	};
	const target = {
		Type: 0,
		InParty: false,
		Pos: { x: 10, y: 10 },
		getInternalFlag: () => IF.VISIBLE,
		getCurrentArea: () => ({ getScriptRef: () => "ar0001" }),
		inMove: () => false,
	};
	const logs = [];
	const runtime = {
		log: (level, message) => logs.push(`${level} ${message}`),
		matching: {
			getStoredActorFromObject: () => target,
			game: { getPC: () => target },
		},
		maxOperatingDistance: 10,
		hasFeature: () => false,
		dialogHandler: {},
		...over,
	};
	return { sender, target, runtime, logs, released };
}

test("beginDialog refuses when there is no source, no target or no GameControl (GSUtils.cpp:1109–1361)", () => {
	// No speaker (BD.OWN with an unresolvable target).
	const none = dialogRuntime();
	none.runtime.matching.getStoredActorFromObject = () => null;
	const noneLines = captureLogs(() => beginDialog(none.sender, {}, BD.OWN, none.runtime));
	// GSUtils.cpp:1124 — the sender, its type and the flags (r2277, DMA-2)
	assert.ok(
		noneLines.some((l) =>
			l.includes("Speaker for dialog couldn't be found (Sender: GATEWARD, Type: 0) Flags:"),
		),
		noneLines.join("\n"),
	);
	assert.equal(none.released.count, 1);

	// A non-actor target.
	const area = dialogRuntime();
	area.runtime.matching.getStoredActorFromObject = () => ({ Type: 2 });
	const object = { objectName: "Gorion", objectFields: [], objectFilters: [] };
	const areaLines = captureLogs(() =>
		beginDialog(area.sender, { objects: [null, object] }, 0, area.runtime),
	);
	// GSUtils.cpp:1136–1147 — the sender line, then the target object's dump
	assert.ok(
		areaLines.some((l) =>
			l.includes("Target for dialog couldn't be found (Sender: GATEWARD, Type: 0)."),
		),
		areaLines.join("\n"),
	);
	assert.ok(
		areaLines.some((l) => l.includes("Target object: Object: Gorion")),
		areaLines.join("\n"),
	);
	assert.equal(area.released.count, 1);

	// A visible source but no GameControl at all.
	const noGc = dialogRuntime();
	beginDialog(noGc.sender, {}, 0, noGc.runtime);
	assert.match(noGc.logs[0], /warning Dialog cannot be initiated because there is no GameControl/);
	assert.equal(noGc.released.count, 1);

	// An invisible source is released silently (upstream has no message there).
	const hidden = dialogRuntime();
	hidden.sender.getInternalFlag = () => 0;
	beginDialog(hidden.sender, {}, 0, hidden.runtime);
	assert.deepEqual(hidden.logs, []);
	assert.equal(hidden.released.count, 1);
});

test("beginDialog refuses a dead speaker and an already-running dialog (GSUtils.cpp:1129–1180)", () => {
	const dead = dialogRuntime();
	dead.sender.getStat = () => IE.STATE_DEAD;
	beginDialog(dead.sender, {}, 0, dead.runtime);
	assert.match(dead.logs[0], /error Speaker is dead, cannot start dialogue/);
	assert.equal(dead.released.count, 1);

	const busy = dialogRuntime({
		dialogHandler: {
			gameControl: { getDialogueFlags: () => DF_IN_DIALOG },
			emit: () => {},
			setCutSceneMode: () => {},
		},
	});
	beginDialog(busy.sender, {}, 0, busy.runtime);
	assert.match(busy.logs[0], /warning Dialog cannot be initiated because there is already one/);
	assert.equal(busy.released.count, 1);
});

test("a cutscene's talk with [PC] reaches a party member out of sight, in the Enhanced Editions only", () => {
	const area = { getScriptRef: () => "OH8400" };
	const pc = (x, over = {}) => ({
		Type: 0,
		Pos: { x, y: 0 },
		getName: () => `pc${x}`,
		getStat: () => 0,
		getCurrentArea: () => area,
		getInternalFlag: () => IF.VISIBLE,
		...over,
	});
	const talk = ({ ee = true, cutscene = true, fields = [IE.EA_PC], pcs }) => {
		const { sender, runtime } = dialogRuntime({
			hasFeature: (f) => ee && f === GFFlags.HAS_EE_EFFECTS,
			gameControl: { inCutscene: () => cutscene },
		});
		sender.Pos = { x: 0, y: 0 };
		sender.getCurrentArea = () => area;
		runtime.matching.getStoredActorFromObject = () => null;
		runtime.matching.game.pcs = pcs ?? [
			pc(100, { getStat: () => IE.STATE_DEAD }),
			pc(200, { getCurrentArea: () => ({}) }),
			pc(800),
			pc(700),
		];
		const object = { objectName: "", objectFields: fields, objectFilters: [] };
		const lines = captureLogs(() => {
			try {
				beginDialog(sender, { objects: [null, object] }, 0, runtime);
			} catch {
				// the fixture has no dialogue to open; only the choice of the target is under test
			}
		});
		return lines.find((l) => l.includes("out of sight"))?.match(/pc\d+/)?.[0] ?? null;
	};
	assert.equal(talk({}), "pc700", "the nearest living one in the same area");
	assert.equal(talk({ cutscene: false }), null);
	assert.equal(talk({ ee: false }), null);
	assert.equal(talk({ fields: [IE.EA_PC, 1] }), null, "only the bare [PC]");
	assert.equal(talk({ fields: [IE.EA_ENEMY] }), null);
	assert.equal(talk({ pcs: [] }), null);
});
