// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { bootEngine, CHUImporter, WindowManager } from "@gemrb-js/engine";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ButtonImage, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { getNextScript, getWorldMapNames, setNextScript } from "../src/core/Interface.js";
import { resetCharGenCommon } from "../src/GUIScripts/CharGenCommon.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} authored menus start a campaign through the dispatcher`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const path = gameFolder(`${install}/`);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
		});
		const manager = new WindowManager({ getScreenSize: () => ({ w: 1024, h: 768 }) });
		let now = 0;
		const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
		manager.setEventMgr(events);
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
		const svc = eng.guiScriptSvc();
		const movies = [];
		const music = [];
		let saves = 0;
		eng.guiHooks.windowManager = manager;
		eng.guiHooks.windowServices = {
			loadWindow: (id, pack, pos) => manager.loadWindow(id, pack, pos),
			playMovie: (ref) => movies.push(ref),
			loadMusicPL: (ref) => music.push(ref),
			saveConfig: () => {
				saves++;
			},
		};
		t.after(() => {
			manager.closeAllWindows();
			resetCharGenCommon();
			resetCommonTables();
		});
		const key = (code) => events.dispatchEvent(EventMgr.createKeyEvent(code, true));
		const click = (window, id) => {
			const control = window.getControl(id);
			assert.ok(control);
			const centre = control.convertPointToScreen(
				new Point(Math.floor(control.frame.w / 2), Math.floor(control.frame.h / 2)),
			);
			now += events.DCDelay + 1;
			events.dispatchEvent(EventMgr.createMouseMotionEvent(centre));
			const pressed = events.dispatchEvent(
				EventMgr.createMouseBtnEvent(centre, GEM_MB.ACTION, true),
			);
			events.dispatchEvent(EventMgr.createMouseBtnEvent(centre, GEM_MB.ACTION, false));
			return pressed;
		};
		const ee = edition === "EE";
		setNextScript("Start");
		eng.pumpFlags();
		if (ee) {
			const chooser = getScriptingView("START", 11);
			assert.ok(chooser);
			assert.ok(click(chooser, 4));
			eng.pumpFlags();
			const options = getScriptingView("GUIOPT", 13);
			assert.ok(options);
			// OPTTITLE-1: no campaign is chosen yet, so the page keeps the game's own title
			assert.ok(options.getControl(13) === null);
			assert.ok(options.getControl(15));
			// VERSPOT-1: the version is centred on the window, whatever the screen
			for (const window of [chooser, options]) {
				const version = window.getControl(0x0fff0000);
				assert.equal(version.frame.x * 2 + version.frame.w, window.frame.w);
				assert.equal(version.font, eng.getFont("NORMAL"));
			}
			for (const [id, page, done] of [
				[7, 6, 21],
				[8, 7, 24],
				[9, 8, 7],
			]) {
				assert.ok(click(options, id), `Options button ${id} is wired`);
				const dialog = manager.modalWindow();
				assert.equal(dialog?.windowId, page);
				if (page === 8) {
					const gore = svc.getOption("Gore");
					assert.ok(click(dialog, 19));
					assert.notEqual(
						svc.getOption("Gore"),
						gore,
						"an authored checkbox updates the saved option",
					);
				}
				assert.ok(click(dialog, done));
				assert.ok(manager.modalWindow() === null);
			}
			assert.equal(saves, 3);
			assert.ok(click(options, 11));
			const button = chooser.getControl(1);
			button.performAction(ControlAction.HoverBegin);
			assert.equal(button.state, ButtonState.FAKEPRESSED);
			button.performAction(ControlAction.HoverEnd);
			assert.equal(button.state, ButtonState.UNPRESSED);
			click(chooser, 1);
			eng.pumpFlags();
			const main = getScriptingView("START2", 0);
			assert.equal(svc.getVar("oldgame"), 1);
			assert.equal(getWorldMapNames()[0], "WORLDMAP");
			// OPTTITLE-1: the campaign's own title on the page's own background
			const campaignOptions = () => {
				const menu = getScriptingView("START2", 0);
				assert.ok(click(menu, 4));
				eng.pumpFlags();
				const page = getScriptingView("GUIOPT", 13);
				assert.ok(page.getControl(15) === null);
				assert.ok(page.background === menu.background, "not STARTOLD, with its painted logos");
				const pictures = [13, 14].map(
					(id) => page.getControl(id).buttonImages[ButtonImage.Unpressed],
				);
				const [title, logo] = ["title", "biglogo"].map((ref) => eng.cache.peekBamFactory(ref));
				const frame = [0, 1].find(
					(n) => pictures[0] === title.getFrame(n, 0) && pictures[1] === logo.getFrame(n, 0),
				);
				assert.ok(click(page, 11));
				return frame;
			};
			assert.equal(campaignOptions(), 0, "Shadows of Amn");
			assert.equal(click(main, 5), true, "Back returns to the campaign chooser");
			assert.equal(manager.isOpenWindow(main), false);
			assert.equal(chooser.hasFocus(), true);
			click(chooser, 2);
			assert.equal(getNextScript(), "Start2");
			assert.equal(svc.getVar("oldgame"), 0);
			assert.equal(getWorldMapNames()[0], "WORLDM25");
			eng.pumpFlags();
			assert.equal(campaignOptions(), 1, "Throne of Bhaal");
			assert.deepEqual(movies, ["logo", "INTRO15F", "INTRO"]);
			assert.deepEqual(music.slice(-2), ["Theme.mus", "ThemeT.mus"]);
		} else {
			assert.equal(getNextScript(), "Start2");
			assert.equal(svc.getVar("oldgame"), 1);
			assert.equal(getWorldMapNames()[0], "WORLDMAP");
			assert.deepEqual(movies, ["BISLOGO", "BWDRAGON", "WOTC", "INTRO15F"]);
		}
		eng.pumpFlags();
		const main = getScriptingView("START2", 0);
		assert.ok(main);
		assert.equal(main.getControl(0).buttonText(), eng.getString(15413));
		assert.equal(main.getControl(1).isDisabled(), true);
		assert.equal(main.getControl(5).isDisabled(), !ee);
		key(GEM_KEY.ESCAPE);
		const quit = getScriptingView("START", 3);
		assert.ok(quit);
		key(GEM_KEY.ESCAPE);
		assert.equal(manager.isOpenWindow(quit), false);
		assert.equal(main.hasFocus(), true);
		click(main, 0);
		assert.equal(main.getControl(0).buttonText(), eng.getString(13728));
		assert.equal(main.getControl(1).buttonText(), eng.getString(13729));
		assert.equal(main.getControl(1).isDisabled(), false);
		assert.equal(main.getControl(4).isDisabled(), true);
		click(main, 0);
		assert.equal(main.isDisabled(), true, "campaign resources settle before chargen");
		for (let attempt = 0; attempt < 100 && getNextScript() !== "CharGen"; attempt++)
			await nextTurn();
		assert.equal(getNextScript(), "CharGen");
		assert.equal(svc.getVar("PlayMode"), ee ? 2 : 0);
		assert.ok(eng.game.npcs.length > 0);
		eng.pumpFlags();
		assert.ok(getScriptingView("GUICG", 0));
		assert.equal(svc.getVar("Slot"), 1);
		assert.ok(eng.game.findPC(1));
	});
}
