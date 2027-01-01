// SPDX-License-Identifier: GPL-2.0-or-later
// FURYSWITCH-1: Heart of Fury Mode on the gameplay page of Icewind Dale: Enhanced Edition.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, CHUImporter, WindowManager } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { openGameplayOptions } from "../src/GUIScripts/GUIOPT.js";

const skip = process.env.GRB_TEST_IWDEE !== "1" && "set GRB_TEST_IWDEE=1 to use local game data";

test("Heart of Fury Mode turns on and off again, with the difficulty that was set before", {
	skip,
}, async (t) => {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(gameFolder("Icewind Dale Enhanced Edition/")),
		compression: nodeCompression,
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	const plain = { ...eng.getFont("NORMAL"), LineHeight: 18 }; // the host makes it from a font file
	const manager = new WindowManager({ getScreenSize: () => ({ w: 1024, h: 768 }) });
	manager.setEventMgr(new EventMgr({ windowManager: manager, getMilliseconds: () => 0 }));
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: eng.getString,
			gameType: "iwdee",
			getFont: (name) => (name === "LABEL" ? plain : eng.getFont(name)),
			getButtonFont: eng.getButtonFont,
			getAnimationFactory: eng.cache.peekBamFactory,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getBytes: (ref, type) => eng.scheduler.getBytesSync(ref, type),
		}),
	);
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowServices = {
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack, pos),
	};
	t.after(() => manager.closeAllWindows());
	const svc = eng.guiScriptSvc();
	svc.setOption("Nightmare Mode", 0);
	svc.setOption("Difficulty Level", 1);
	svc.setOption("Story Mode", 1);
	svc.setOption("Difficulty Level", 1);

	openGameplayOptions(svc);
	const window = getScriptingView("GUIOPT", 8);
	// OPTIONROWS-1: two lines of a caption in the last row end above the button under them
	const caption = window.getControl(0x10000000 + 54).frame;
	const room = 2 * plain.LineHeight;
	assert.ok(caption.y + (caption.h + room) / 2 <= window.getControl(5).frame.y);
	// PLAINLABEL-1 holds for the text of the record as well
	manager.loadWindow(2, "GUIREC");
	assert.equal(getScriptingView("GUIREC", 2).getControl(45).font, plain);
	const fury = window.getControl(59);
	const difficulty = window.getControl(12);
	const press = () => {
		fury.doToggle(); // what a click does before the action of the page
		fury.performAction(ControlAction.Click);
	};
	assert.ok(!fury.isDisabled());
	press();
	assert.equal(svc.getOption("Nightmare Mode"), 1);
	assert.equal(svc.getOption("Story Mode"), 0, "as the help of the game says");
	assert.equal(eng.game.hofMode, true);
	assert.ok(difficulty.isDisabled());

	press();
	assert.equal(svc.getOption("Nightmare Mode"), 0);
	assert.equal(eng.game.hofMode, false, "the mode of the running game ends too");
	assert.equal(svc.getOption("Difficulty Level"), 1);
	assert.ok(!difficulty.isDisabled());
});
