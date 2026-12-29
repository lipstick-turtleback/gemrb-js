// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { getGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { WindowFlags } from "../src/core/GUI/Window.js";
import {
	Button,
	bindSaveWindow,
	ControlAction,
	EventMgr,
	GEM_KEY,
	Label,
	ModalShadow,
	openSaveWindow,
	Region,
	ScrollBar,
	TextArea,
	TextEdit,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

function buildMenu(saves, callbacks) {
	const manager = new WindowManager();
	const window = manager.createWindow(0, new Region(0, 0, 640, 480));
	const button = (win, id) => add(win, id, new Button(new Region(0, 0, 20, 20)));
	const scrollbar = add(window, 25, new ScrollBar(new Region(40, 0, 10, 84)));
	button(window, 34);
	for (let i = 0; i < 4; i++) {
		button(window, 1 + i);
		button(window, 26 + i);
		button(window, 30 + i);
		add(window, 0x10000008 + i, new Label(new Region()));
		add(window, 0x10000010 + i, new Label(new Region()));
	}
	for (let i = 0; i < 24; i++) button(window, 40 + i);

	bindSaveWindow(window, {
		saves,
		getString: String,
		// GetSaveTime (GUISAVE.py:95–105) dispatches on GameCheck: only BG2/EE prefix
		// the chapter name, so the probe must say which game this is.
		chapter: 0x80000001,
		gameType: "bg2",
		loadWindow(id) {
			const dialog = manager.createWindow(id, new Region(0, 0, 200, 100));
			if (id === 1) {
				button(dialog, 0);
				add(dialog, 3, new TextEdit(new Region(50, 8, 50, 15), 12));
				add(dialog, 0x10000004, new Label(new Region()));
				button(dialog, 7);
				button(dialog, 8);
			} else {
				add(dialog, 0, new TextArea(new Region()));
				button(dialog, 1);
				button(dialog, 2);
			}
			return dialog;
		},
		...callbacks,
	});
	window.displayModal();
	const events = new EventMgr({ windowManager: manager });
	return {
		window,
		scrollbar,
		manager,
		key: (key) => events.dispatchEvent(EventMgr.createKeyEvent(key, true)),
	};
}

function slots(count) {
	return Array.from({ length: count }, (_, i) => ({
		getName: () => `Slot ${i}`,
		getGameDate: () => `Day ${i}`,
		getPreview: () => null,
		getPortrait: () => null,
	}));
}

test("GUISAVE presents an empty row and accepts a name through the edit control", () => {
	const saved = [];
	const menu = buildMenu([], { onSave: (...args) => saved.push(args) });
	const { window, manager } = menu;
	assert.equal(window.getControl(0x10000008).text, "15304");
	assert.equal(window.getControl(30).isDisabled(), true);
	assert.equal(window.getControl(27).isDisabled(), true);
	window.getControl(26).performAction(ControlAction.Click);
	const dialog = manager.modalWindow();
	const name = dialog.getControl(3);
	assert.equal(dialog.windowId, 1);
	assert.equal(dialog.focusedView(), name);
	assert.equal(dialog.getControl(7).isDisabled(), true);
	// MakeDefault (GUISAVE.py:243): Return is the Save button's window hotkey, which
	// Window::DispatchKey runs before the focused edit (Window.cpp:466–472).
	assert.equal(dialog.hotKeys.has(GEM_KEY.RETURN), true);
	menu.key(GEM_KEY.RETURN);
	assert.deepEqual(saved, []);
	assert.equal(manager.modalWindow(), dialog);

	// SetText is silent upstream (TextEdit.cpp:91–102); EditChange is wired to
	// Action::Change (GUISAVE.py:224), which only typed input raises. The filter
	// only rejects a wrong character class (TextEdit.cpp:74–88); a space is none
	// of alpha/punct/digit, so it passes, and max clamps the insert to 12.
	name.textInput({ text: "Camp/rest challenge" });
	assert.equal(name.queryText(), "Camp/rest ch");
	assert.equal(dialog.getControl(7).isDisabled(), false);
	menu.key(GEM_KEY.RETURN);
	assert.deepEqual(saved, [[null, "Camp|rest ch", undefined]]);
	assert.equal(manager.windows.length, 0);
});

test("GUISAVE scrolls existing slots and reuses the selected slot on overwrite", () => {
	const existing = slots(6);
	const saved = [];
	const menu = buildMenu(existing, { onSave: (...args) => saved.push(args) });
	const { window, manager, scrollbar } = menu;
	assert.equal(scrollbar.value, 3);
	// GUISAVE.py:89 — SetVarAssoc puts the position in the shared TopIndex (CHU-81).
	assert.equal(getGuiDictionary().get("TopIndex"), 3);
	assert.equal(window.getControl(0x10000008).text, "Slot 3");
	assert.equal(window.getControl(0x10000010).text, "48007, Day 3");
	assert.equal(window.getControl(0x1000000b).text, "15304");

	scrollbar.setValue(1);
	assert.equal(getGuiDictionary().get("TopIndex"), 1, "scrolling writes the dictionary");
	window.getControl(28).performAction(ControlAction.Click);
	const dialog = manager.modalWindow();
	assert.equal(dialog.getControl(3).queryText(), "Slot 3");
	assert.equal(dialog.getControl(7).text, "15306");
	menu.key(GEM_KEY.ESCAPE);
	assert.equal(manager.modalWindow(), window);
	assert.deepEqual(saved, []);
	window.getControl(28).performAction(ControlAction.Click);
	manager.modalWindow().getControl(3).setText("New\\title");
	menu.key(GEM_KEY.RETURN);
	// GUISAVE.py:182 replaces only "/"; a backslash is kept verbatim.
	assert.deepEqual(saved, [[existing[3], "New\\title", undefined]]);
});

test("GUISAVE confirms deletion before refreshing its slots and scroll position", async () => {
	const existing = slots(6);
	const deleted = [];
	const { promise, resolve } = Promise.withResolvers();
	const menu = buildMenu(existing, {
		onDelete(slot) {
			deleted.push(slot);
			return promise;
		},
	});
	const { window, manager, scrollbar } = menu;
	window.getControl(31).performAction(ControlAction.Click);
	assert.equal(manager.modalWindow().modalShadow, ModalShadow.Gray);
	assert.equal(manager.modalWindow().getControl(0).text, "15305");
	// GUISAVE.py:288 — the delete prompt is alpha-blended (CHU-82).
	assert.ok(manager.modalWindow().flags & WindowFlags.AlphaChannel);
	menu.key(GEM_KEY.ESCAPE);
	assert.deepEqual(deleted, []);
	window.getControl(31).performAction(ControlAction.Click);
	assert.equal(manager.modalWindow().hotKeys.has(GEM_KEY.RETURN), true); // GUISAVE.py:297
	menu.key(GEM_KEY.RETURN);
	assert.deepEqual(deleted, [existing[4]]);
	assert.equal(window.isDisabled(), true);
	resolve(true);
	await promise;
	assert.equal(window.isDisabled(), false);
	assert.equal(scrollbar.value, 2);
	assert.equal(getGuiDictionary().get("TopIndex"), 2, "GUISAVE.py:276–278 rebinds TopIndex");
	assert.equal(window.getControl(0x1000000a).text, "Slot 5");
	assert.equal(window.getControl(0x1000000b).text, "15304");
});

test("WindowManager.getScreenshotPreview reads the window buffer and scales by 5", async () => {
	const { PixelFormat, Sprite2D, Video } = await import("../src/index.js");
	const sprite = new Sprite2D(
		new Region(0, 0, 100, 50),
		new Uint8Array(100 * 50 * 4),
		PixelFormat.rgba32Bit(),
		400,
	);
	const video = new Video({
		getScreenshot: () => sprite,
		createSprite: (rgn, pixels, fmt) => new Sprite2D(rgn, pixels, fmt, rgn.w * (fmt?.Bpp ?? 4)),
		createBuffer: () => ({ frame: new Region(0, 0, 100, 50), version: 0 }),
		pushDrawingBuffer() {},
		popDrawingBuffer() {},
		drawRect() {},
		screenClip: new Region(0, 0, 100, 50),
		swapBuffers() {},
	});
	const manager = new WindowManager({ getScreenSize: () => ({ w: 100, h: 50 }) });
	// WindowManager.cpp:757–762: the save preview is the game window at 1/5 scale.
	const shot = manager.getScreenshotPreview(video);
	assert.equal(shot.Frame.w, 20);
	assert.equal(shot.Frame.h, 10);
});

test("a failed GUISAVE open restores gameplay input after preview capture", () => {
	const manager = new WindowManager();
	for (const disabled of [false, true]) {
		manager.gameWin.setDisabled(disabled);
		let previewEnabled = false;
		const save = openSaveWindow({
			getView: () => manager.gameWin,
			loadWindow: () => null,
			gamePreview: () => {
				previewEnabled = !manager.gameWin.isDisabled();
			},
		});
		assert.equal(save, null);
		assert.equal(previewEnabled, true);
		assert.equal(manager.gameWin.isDisabled(), disabled);
	}
});

test("BG2:EE stock GUISAVE opens on the HUD, previews with the game window briefly live", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		BitOp,
		ButtonState,
		CHUImporter,
		extToType,
		getScriptingView,
		openOptionsWindow,
		parseChu,
		SV_HEIGHT,
		SV_WIDTH,
		WindowFlags,
		WindowPosition,
		createWindowFromChu,
		viewAddAlias,
	} = await import("@gemrb-js/engine");
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
			getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
		}),
	);
	const hudChu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const menu = createWindowFromChu(
		hudChu,
		hudChu.windows.findIndex((w) => w.windowId === 0),
		{
			windowManager: manager,
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
		},
	);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	eng.game.selectPCSingle(fighter.InParty);

	let previewCalls = 0;
	const previewInputStates = [];
	const tokens = new Map();
	const saved = [];
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		getString: (ref) => eng.getString(ref),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => (name === "GAMEWIN" ? manager.gameWin : name === "OPTWIN" ? menu : null),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISAVE", pos),
		GetGameVar: (name) => eng.guiScript.getGameVar(name),
		gamePreview: () => {
			previewCalls++;
			previewInputStates.push(manager.gameWin.isDisabled());
			return null;
		},
		SetToken: (name, value) => tokens.set(name, value),
		getSaveGames: () => [],
		deleteSaveGame: () => false,
		gamePause(mode) {
			if (mode !== 3) eng.setPause(mode === 1, { quiet: true, forced: true });
			return Number(eng.isPaused());
		},
		onSave: () => openSaveWindow(svc),
		saveGame(slot, name) {
			saved.push({ slot, name, paused: eng.isPaused(), disabled: manager.gameWin.isDisabled() });
		},
	};

	const window = openSaveWindow(svc);
	assert.equal(tokens.get("SaveDir"), "save", "SetSaveDir (GUISAVE.py:86)");
	assert.equal(window?.windowId, 0, "authored GUISAVE screen");
	assert.equal(previewCalls, 1, "GetGamePreview taken once (GUISAVE.py:38)");
	// The game window is disabled again after the screenshot (GUISAVE.py:39).
	assert.equal(manager.gameWin.isDisabled(), true);
	assert.equal(eng.isPaused(), false, "the save screen does not pause");

	// Empty slot row: name 15304, save row labelled 15588.
	assert.equal(window.getControl(0x10000008)?.text, eng.getString(15304));
	assert.equal(window.getControl(26)?.text, eng.getString(15588).toUpperCase());
	assert.equal(window.getControl(30)?.state, ButtonState.DISABLED);

	// Save row opens the confirm dialog (GUISAVE.py:175–267); Cancel closes it.
	window.getControl(26).performAction(ControlAction.Click);
	const dialog = manager.modalWindow();
	assert.equal(dialog?.windowId, 1, "GUISAVE confirm dialog");
	assert.equal(dialog.getControl(7).state, ButtonState.DISABLED, "Done needs a name");
	dialog.getControl(8).performAction(ControlAction.Click);
	assert.equal(manager.modalWindow(), null);

	window.getControl(34).performAction(ControlAction.Click);
	assert.equal(getScriptingView("GUISAVE", 0), null);
	assert.equal(manager.gameWin.isDisabled(), false);

	const direct = openSaveWindow(svc);
	assert.equal(openSaveWindow(svc), direct, "reopening retains the pending input restoration");
	direct.getControl(26).performAction(ControlAction.Click);
	manager.modalWindow().getControl(3).textInput({ text: "Direct Save" });
	manager.modalWindow().getControl(7).performAction(ControlAction.Click);
	assert.deepEqual(saved.at(-1), {
		slot: null,
		name: "Direct Save",
		paused: false,
		disabled: false,
	});

	for (const paused of [false, true]) {
		eng.setPause(paused, { quiet: true, forced: true });
		const options = openOptionsWindow(svc);
		assert.equal(eng.isPaused(), true);
		assert.equal(manager.gameWin.isDisabled(), true);
		options.getControl(6).performAction(ControlAction.Click);
		const saveList = getScriptingView("GUISAVE", 0);
		saveList.getControl(34).performAction(ControlAction.Click);
		assert.equal(getScriptingView("WIN_TOP", 0), options);
		assert.equal(options.hasFocus(), true);
		assert.equal(manager.gameWin.isDisabled(), true);
		assert.equal(eng.isPaused(), true);

		options.getControl(6).performAction(ControlAction.Click);
		const reopened = getScriptingView("GUISAVE", 0);
		reopened.getControl(26).performAction(ControlAction.Click);
		const confirm = manager.modalWindow();
		confirm.getControl(3).textInput({ text: "Before Combat" });
		confirm.getControl(7).performAction(ControlAction.Click);
		assert.equal(getScriptingView("GUISAVE", 0), null);
		assert.equal(getScriptingView("WIN_TOP", 0), null);
		assert.equal(manager.modalWindow(), null);
		assert.deepEqual(saved.at(-1), { slot: null, name: "Before Combat", paused, disabled: false });
		assert.equal(manager.gameWin.isDisabled(), false);
		assert.equal(eng.isPaused(), paused);
	}
	assert.deepEqual(previewInputStates, Array(6).fill(false));
});
