// SPDX-License-Identifier: GPL-2.0-or-later
// PARTYSTART-1, EXPDOOR-1: a game of Icewind Dale: Enhanced Edition begins with the choice of the campaign and a party of six.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, CHUImporter, IE, WindowManager } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { setNextScript } from "../src/core/Interface.js";
import { resetCharGenCommon } from "../src/GUIScripts/CharGenCommon.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { enterGame } from "../src/GUIScripts/Game.js";

const skip = process.env.GRB_TEST_IWDEE !== "1" && "set GRB_TEST_IWDEE=1 to use local game data";

async function openMenu(t) {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(gameFolder("Icewind Dale Enhanced Edition/")),
		compression: nodeCompression,
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	const manager = new WindowManager({ getScreenSize: () => ({ w: 1024, h: 768 }) });
	manager.setEventMgr(new EventMgr({ windowManager: manager, getMilliseconds: () => 0 }));
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: eng.getString,
			getFont: eng.getFont,
			getButtonFont: eng.getButtonFont,
			getAnimationFactory: eng.cache.peekBamFactory,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getBytes: (ref, type) => eng.scheduler.getBytesSync(ref, type),
		}),
	);
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowServices = {
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack, pos),
		playMovie() {},
		loadMusicPL() {},
	};
	t.after(() => {
		manager.closeAllWindows();
		resetCharGenCommon();
		resetCommonTables();
	});
	const press = async (pack, windowId, id) => {
		const control = getScriptingView(pack, windowId)?.getControl(id);
		assert.ok(control, `${pack} ${windowId} has control ${id}`);
		control.performAction(ControlAction.Click);
		await new Promise((done) => setImmediate(done)); // New Game loads the campaign
		eng.pumpFlags();
	};
	setNextScript("Start");
	eng.pumpFlags();
	const newGame = async (campaign) => {
		await press("START", 11, campaign);
		await press("START", 0, 0); // single player
		await press("START", 0, 0); // new game
	};
	return { eng, press, newGame };
}

const party = (eng) => [1, 2, 3, 4, 5, 6].map((slot) => eng.game.findPC(slot));

test("New Game offers the party of the game, in Easthaven", { skip }, async (t) => {
	const { eng, newGame } = await openMenu(t);
	await newGame(1);
	assert.ok(getScriptingView("GUIPARTY", 0), "the party screen");
	const names = party(eng).map((pc) => pc.getShortName());
	assert.deepEqual(names, ["Gorris", "Baern", "Cadriel", "Kirika", "Ilauna", "Felicia"]);
	for (const pc of party(eng)) {
		assert.equal(pc.AreaName.toUpperCase(), "AR1006");
		assert.ok(pc.getStat(IE.IE_GOLD) > 0, `${pc.getShortName()} can buy a weapon`);
	}
});

test("a removed character leaves a place for a new one, and Cancel comes back to the party", {
	skip,
}, async (t) => {
	const { eng, press, newGame } = await openMenu(t);
	await newGame(1);
	await press("GUIPARTY", 0, 1); // the name of the second
	assert.ok(party(eng)[1], "the question comes first");
	await press("START", 3, 1);
	assert.equal(party(eng)[1], null);
	await press("GUIPARTY", 0, 1);
	assert.ok(getScriptingView("GUICG", 0), "character creation");
	await press("GUICG", 0, 15);
	assert.ok(getScriptingView("GUIPARTY", 0), "the party again");
	assert.equal(party(eng).filter(Boolean).length, 5, "nobody was put back");
});

test("Heart of Winter begins in Lonelywood with its experienced party", { skip }, async (t) => {
	const { eng, newGame } = await openMenu(t);
	await newGame(2);
	for (const pc of party(eng)) {
		assert.equal(pc.AreaName.toUpperCase(), "AR9100");
		assert.equal(pc.getStat(IE.IE_XP), 500000);
	}
});

test("EXPDOOR-1: an entered game gets the variables that open the expansion, once", () => {
	const globals = new Map([["9101_HOBART_INIT", 1]]);
	const svc = {
		gameType: "iwdee",
		getVar: () => null,
		SetToken() {},
		loadWindow: () => null,
		getView: () => null,
		gs: { setGlobal: (name, _scope, value) => globals.set(name, value) },
		game: {
			setPartySize() {},
			setProtagonistMode() {},
			getGlobal: (name, otherwise) => globals.get(name) ?? otherwise,
		},
	};
	enterGame(svc);
	assert.equal(globals.get("EXPANSION_DOOR"), 1);
	assert.equal(globals.get("9101_SPAWN_HOBART"), undefined, "Hobart has come already");
	globals.set("EXPANSION_DOOR", 2);
	enterGame(svc);
	assert.equal(globals.get("EXPANSION_DOOR"), 2, "what the scripts made of it stays");
});
