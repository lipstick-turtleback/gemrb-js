// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/runtime/boot-order.md: library use never arms Start (Interface.cpp:404–408); a host dev entry
// arms the DevStart → DevSetup chain (GemRB's demo/Start.py + demo/SetupGame.py) with
// SetNextScript instead of erasing the armed script; a game whose Start is not ported says so.

import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { getNextScript, getQuitFlag, QuitFlags } from "../src/core/Interface.js";
import * as DevSetup from "../src/GUIScripts/DevSetup.js";
import * as DevStart from "../src/GUIScripts/DevStart.js";
import { hasStartFlow } from "../src/plugins/GUIScript/ScriptModules.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const looseInstall = () =>
	new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);

test("UseAsLibrary casts QF_CHANGESCRIPT but arms no script (Interface.cpp:404–408, :568)", async () => {
	const eng = await bootEngine({
		filesystem: looseInstall(),
		config: { UseAsLibrary: true },
		logger: quiet,
	});
	assert.equal(getNextScript(), "");
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, QuitFlags.CHANGESCRIPT);
	eng.clearNextScript();
});

test("armDevStart replaces the armed Start through SetNextScript", async () => {
	const eng = await bootEngine({ filesystem: looseInstall(), logger: quiet });
	assert.equal(getNextScript(), "Start");
	const recipe = { setupParty: async () => "enter" };
	eng.armDevStart(recipe);
	assert.equal(getNextScript(), "DevStart");
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, QuitFlags.CHANGESCRIPT);
	assert.equal(eng.guiScriptSvc().devEntry, recipe, "the scripts read the host recipe");
	assert.equal(eng.guiScriptEngine.loadScript("DevStart"), true);
	assert.equal(eng.guiScriptEngine.loadScript("DevSetup"), true);
	eng.clearNextScript();
});

test("hasStartFlow: bg2-pack games have a Start; classic iwd does not yet", () => {
	for (const [gameType, expected] of [
		["bg2", true],
		["bg2ee", true],
		["bgee", true],
		["iwdee", true],
		["iwd2", true],
		["pst", true],
		["iwd", false],
		["how", false],
	])
		assert.equal(hasStartFlow({ gameType }), expected, gameType);
});

function fakeSvc(devEntry, gameType = "bg2ee") {
	const calls = [];
	let dir = "?";
	const vars = new Map();
	return {
		calls,
		gameType,
		setVar: (key, value) => vars.set(key, value),
		getVar: (key) => vars.get(key),
		setMasterScript: (script, map) => calls.push([script, map]),
		hasResource: (ref) => ref === "worldm25",
		SetToken: (name, value) => {
			assert.equal(name, "SaveDir");
			dir = value;
		},
		devEntry,
		prepareCampaign: async () => calls.push("LoadGame(None)"),
		setNextScript: (name) => calls.push(`SetNextScript(${name})`),
		startLoadScreen: () => calls.push("StartLoadScreen"),
		setGUIFlags: (bits, op) => calls.push(`GameSetScreenFlags(${bits},${op})`),
		enterGame: () => calls.push("EnterGame"),
		getSaveGames: () => [
			{ getPath: () => `${dir}/000000000-Auto-Save` },
			{ getPath: () => `${dir}/000000001-Quick-Save` },
		],
		setupLoadGame: (save) => calls.push(`LoadGame(${save.getPath()})`),
	};
}

test("DevStart is demo/Start.py NewGame: LoadGame(None) then SetNextScript(DevSetup)", async () => {
	const svc = fakeSvc({ setupParty: async () => "enter" });
	assert.equal(await DevStart.onLoad(svc), true);
	assert.deepEqual(svc.calls, ["LoadGame(None)", "SetNextScript(DevSetup)"]);
});

test("DevSetup is demo/SetupGame.py: party, GS_PARTYAI with OP_OR (=2), EnterGame", async () => {
	const svc = fakeSvc({ setupParty: async () => "enter" });
	assert.equal(await DevSetup.onLoad(svc), true);
	assert.deepEqual(svc.calls, ["GameSetScreenFlags(1,2)", "EnterGame"]);
	const handedOff = fakeSvc({ setupParty: async () => "script" });
	assert.equal(await DevSetup.onLoad(handedOff), true);
	assert.deepEqual(handedOff.calls, [], "CharGenEnd enters by itself");
});

test("a save recipe follows GUILOAD.LoadGamePress: LoadGame (queued), load screen, EnterGame", async () => {
	let queued = null;
	const svc = fakeSvc({
		saveSlot: "000000001-Quick-Save",
		onSaveQueued: (save) => (queued = save),
	});
	assert.equal(await DevStart.onLoad(svc), true);
	assert.deepEqual(svc.calls, [
		["BALDUR", "WORLDMAP"],
		"LoadGame(save/000000001-Quick-Save)",
		"StartLoadScreen",
		"EnterGame",
	]);
	assert.equal(queued?.getPath(), "save/000000001-Quick-Save");
	const byPath = fakeSvc({ saveSlot: "save/000000000-Auto-Save/" });
	assert.equal(await DevStart.onLoad(byPath), true);
	assert.equal(byPath.calls[1], "LoadGame(save/000000000-Auto-Save)");
});

test("a save of Icewind Dale is looked for in mpsave (GUICommon.py:723–729; SAVEDIR-1)", async () => {
	const svc = fakeSvc({ saveSlot: "mpsave/000000001-Quick-Save" }, "iwd2");
	assert.equal(await DevStart.onLoad(svc), true);
	assert.equal(svc.calls[0], "LoadGame(mpsave/000000001-Quick-Save)");
});

test("refusals are logged and never enter the game", async () => {
	for (const devEntry of [null, { saveSlot: "save/does-not-exist" }]) {
		const svc = fakeSvc(devEntry);
		assert.equal(await DevStart.onLoad(svc), false);
		assert.ok(!svc.calls.includes("EnterGame"));
	}
	for (const devEntry of [null, {}, { setupParty: async () => false }]) {
		const svc = fakeSvc(devEntry);
		assert.equal(await DevSetup.onLoad(svc), false);
		assert.deepEqual(svc.calls, []);
	}
});

test("direct saves use the menu campaign and single-player mode before slot lookup", async () => {
	for (const [gameType, hint, expansion, installed = true] of [
		["bg2ee", "worldm25", true],
		["bg2ee", "WORLDM25", false, false],
		["bg2ee", null, false],
		["bg2ee", "unknown", false],
		["bgee", "WORLDM25", false],
		["iwdee", "WORLDM25", false],
	]) {
		const svc = fakeSvc({ saveSlot: "000000001-Quick-Save", saveWorldMap: hint }, gameType);
		if (!installed) svc.hasResource = () => false;
		const slots = svc.getSaveGames;
		svc.getSaveGames = () => {
			assert.deepEqual(svc.calls[0], expansion ? ["BALDUR25", "WORLDM25"] : ["BALDUR", "WORLDMAP"]);
			assert.equal(svc.getVar("oldgame"), expansion ? 0 : 1);
			assert.equal(svc.getVar("PlayMode"), expansion ? 2 : 0);
			return slots();
		};
		assert.equal(await DevStart.onLoad(svc), true, gameType);
	}
});
