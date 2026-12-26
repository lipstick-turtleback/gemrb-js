// Three `core->` seams the script runtime was never given, and one call that went to a seam
// instead of the engine object.
// SPDX-License-Identifier: GPL-2.0-or-later
//
//	// Actions.cpp:4919, 4930 — QuitGame / DemoEnd
//	core->SetNextScript("QuitGame");                    // Interface.cpp:4238–4242
//	// Actions.cpp:3823 — the Debug action
//	SetDebugMode(DebugMode(parameters->int0Parameter));  // Debug.cpp:18–22
//	// Actions.cpp:2305 — NIDSpecial2, the worldmap travel hack
//	core->GetGUIScriptEngine()->RunFunction("GUIMA", "OpenTravelWindow", direction);
//	// IniSpawn.cpp:810 — SpawnGroup
//	SpawnCreature(critter);                              // the object's own method
//
// In the port all four call sites used `runtime.<name>?.(...)` / `services.spawnCreature?.(...)`
// against objects that never carried those names, so quitting from a script, the Debug action,
// scripted worldmap travel and every spawn group were silent no-ops. `setNextScript` existed on
// the GUIScript service only, which is why the GUI quit path worked and the action did not.

import assert from "node:assert/strict";
import test from "node:test";
import { DebugMode, getDebugModes, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ScriptableType } from "../src/core/Core.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { CF, IniSpawn, SpawnEntry } from "../src/core/IniSpawn.js";
import { getNextScript, setNextScript } from "../src/core/Interface.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([n, f]) => [n, f]));

// --- the action-side citations ---------------------------------------------------------

test("QuitGame hands over the next GUIScript module (Actions.cpp:4919)", () => {
	const calls = [];
	const runtime = {
		dictionary: { set: (k, v) => calls.push(["dict", k, v]) },
		setNextScript: (name) => calls.push(["script", name]),
	};
	// QuitGame starts with ClearAllActions (Actions.cpp:3618–3638), which walks the area
	const sender = { Type: ScriptableType.ST_ACTOR, getCurrentArea: () => null };
	handlers.quitgame(sender, { int0Parameter: 1, int1Parameter: 2, int2Parameter: 3 }, runtime);
	assert.deepEqual(calls.at(-1), ["script", "QuitGame"]);
	assert.deepEqual(
		calls.filter((c) => c[0] === "dict").map((c) => c[2]),
		[1, 2, 3],
		"the three int parameters land in the dictionary",
	);
});

test("the Debug action sets the module debug word (Actions.cpp:3823)", () => {
	const seen = [];
	const runtime = {
		setDebugMode: (mode) => seen.push(mode),
		log: (level, msg) => seen.push([level, msg]),
	};
	handlers.debug({}, { int0Parameter: DebugMode.VARIABLES, string0Parameter: "hello" }, runtime);
	assert.equal(seen[0], DebugMode.VARIABLES);
	assert.equal(seen[1][0], "warning");
});

test("NIDSpecial2 ends by asking the GUIScript for the travel window (Actions.cpp:2305)", () => {
	// the handler's whole prologue (everyone stopped/near, edge direction) is exercised
	// elsewhere; here we pin that the final seam receives the direction it computed.
	const seen = [];
	const runtime = {
		matching: { game: { everyoneStopped: () => true, time: { defaultTicksPerSec: 1 } } },
		openTravelWindow: (direction) => seen.push(direction),
	};
	const area = {
		whichEdge: () => 2 /* WMPDirection.NORTH */,
		everyoneNearPoint: () => true,
	};
	runtime.matching.game.everyoneNearPoint = () => true;
	runtime.matching.game.Ticks = 10;
	const actor = {
		getCurrentArea: () => area,
		Pos: { x: 1, y: 1 },
		releaseCurrentAction: () => {},
		getGlobalID: () => 1,
	};
	actor.Type = ScriptableType.ST_ACTOR;
	runtime.hasFeature = () => false;
	runtime.variables = { checkVariable: () => 0 };
	handlers.nidspecial2(actor, { int0Parameter: 0 }, runtime);
	// the area's edge wins, so the GUIScript is asked for that direction
	assert.deepEqual(seen, [2]);
});

// --- Debug::SetDebugMode is the engine's own module word -------------------------------

test("SetDebugMode writes the module debug word with the SET default (Debug.cpp:18–22)", () => {
	const before = getDebugModes();
	try {
		setDebugMode(DebugMode.VARIABLES);
		assert.equal(getDebugModes() & DebugMode.VARIABLES, DebugMode.VARIABLES);
		setDebugMode(DebugMode.VARIABLES, BitOp.NAND);
		assert.equal(getDebugModes() & DebugMode.VARIABLES, 0);
	} finally {
		setDebugMode(before, BitOp.SET);
	}
});

// --- Interface::SetNextScript is the canonical store ----------------------------------

test("SetNextScript records the module the main loop switches to (Interface.cpp:4238–4242)", () => {
	const before = getNextScript?.();
	setNextScript("QuitGame");
	assert.equal(getNextScript?.(), "QuitGame");
	if (before !== undefined) setNextScript(before);
});

// --- IniSpawn calls its own SpawnCreature (IniSpawn.cpp:628) --------------------------

test("SpawnGroup spawns through the object's own SpawnCreature method", () => {
	let calls = 0;
	const spawn = new IniSpawn(null, "AR0602", { game: { gameTime: 100 } });
	spawn.spawnCreature = () => calls++;
	spawn.selectSpawnPoint = () => {};
	const event = new SpawnEntry();
	const critter = {
		CreFile: "TESTCRE",
		SpawnCount: 2,
		Flags: CF.HOLD_POINT,
		TimeOfDay: 0xffffffff,
		SpawnPoint: { x: 0, y: 0 },
		Orientation: -1,
		Orientation2: -1,
	};
	event.critters.push(critter);
	spawn.spawnGroup(event);
	assert.equal(calls, 2, "the method, not the never-set services.spawnCreature");
	assert.equal(event.lastSpawndate, 100);

	// and the seam is not consulted at all any more
	let seamCalls = 0;
	const withSeam = new IniSpawn(null, "AR0602", {
		game: { gameTime: 100 },
		spawnCreature: () => seamCalls++,
	});
	const own = [];
	withSeam.spawnCreature = () => own.push(1);
	withSeam.selectSpawnPoint = () => {};
	const e2 = new SpawnEntry();
	e2.critters.push(critter);
	withSeam.spawnGroup(e2);
	assert.equal(seamCalls, 0);
	assert.equal(own.length, 2);
});

const skip =
	process.env.GRB_TEST_DATA === "1"
		? false
		: "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

test("a booted engine's script runtime carries all three seams", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = gameFolder("bg2-demo/game/");
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const rt = eng.scriptRuntime;
	assert.equal(typeof rt.setNextScript, "function", "Interface::SetNextScript");
	assert.equal(typeof rt.setDebugMode, "function", "Debug::SetDebugMode");
	assert.equal(
		typeof rt.openTravelWindow,
		"function",
		'GUIScript RunFunction("GUIMA", "OpenTravelWindow")',
	);
	// the seam really reaches the engine stores
	const before = getNextScript?.();
	rt.setNextScript("QuitGame");
	assert.equal(getNextScript?.(), "QuitGame");
	if (before !== undefined) rt.setNextScript(before);
});
