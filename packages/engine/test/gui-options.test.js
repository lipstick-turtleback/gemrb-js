// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	BitOp,
	ButtonState,
	bindOptionsWindow,
	bootEngine,
	ControlAction,
	createWindowFromChu,
	EventMgr,
	EventType,
	extToType,
	GEM_KEY,
	GEM_MB,
	gameplayOptionDefaults,
	HCStrings,
	IE,
	Point,
	parseChu,
	Region,
	WindowManager,
} from "@grb/engine";
import { Button } from "../src/core/GUI/Button.js";
import { Label } from "../src/core/GUI/Label.js";
import { Slider, SliderImage } from "../src/core/GUI/Slider.js";
import { AUTOPAUSE } from "../src/core/Interface.js";
import { Sprite2D } from "../src/core/Sprite2D.js";

test("Slider grabs its knob, tracks a drag outside its bounds, and handles arrows", () => {
	const manager = new WindowManager();
	// Events flow through the EventMgr exactly like the host loop: it maintains
	// the MouseDown()/FingerDown() statics the WindowManager gates on
	// (EventMgr.cpp:279–282, WindowManager.cpp:399–474).
	const events = new EventMgr({ windowManager: manager });
	const win = manager.createWindow(0, new Region(20, 10, 150, 70));
	const slider = new Slider(new Region(10, 10, 60, 20), new Point(3, 3), 10, 5);
	const knob = new Sprite2D(new Region(1, 1, 5, 5));
	slider.setImage(SliderImage.Knob, knob);
	slider.setImage(SliderImage.GrabbedKnob, knob);
	win.addSubview(slider);
	const changes = [];
	slider.setAction(ControlAction.ValueChange, () => changes.push(slider.getPosition()));
	events.dispatchEvent({
		...EventMgr.createMouseBtnEvent(new Point(33, 23), GEM_MB.ACTION, true),
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(slider.state, SliderImage.GrabbedKnob);
	events.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(95, 58),
		buttonStates: GEM_MB.ACTION,
	});
	events.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(95, 58), GEM_MB.ACTION, false));
	assert.equal(slider.state, SliderImage.Knob);
	assert.deepEqual(changes, [4]);
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.LEFT, true));
	assert.deepEqual(changes, [4, 3]);
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} GUIOPT changes live gameplay and autopause settings`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const logger = {
			warning() {},
			debug: (l, m) => console.warn("DBG D", l, m),
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path, CapFPS: 30 },
			logger,
		});
		await eng.loadCampaignTemplate();
		const pack = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				pack,
				pack.windows.findIndex((entry) => entry.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		const root = loadWindow(2);
		const opened = [];
		let persisted = 0;
		const ref = (name) =>
			name === "Difficulty Level"
				? eng.game.difficulty
				: (eng.dictionary.get(name) ?? gameplayOptionDefaults[name]);
		bindOptionsWindow(root, {
			loadWindow,
			getString: eng.getString,
			gs: eng.guiScript,
			getOption: ref,
			setOption: (name, value) => eng.setGameplayOption(name, value),
			isDifficultyLocked: () => eng.game.hofMode,
			saveConfig: () => persisted++,
			onLoad: () => opened.push("load"),
			onSave: () => opened.push("save"),
		});
		root.getControl(5).performAction(ControlAction.Click);
		root.getControl(6).performAction(ControlAction.Click);
		assert.deepEqual(opened, ["load", "save"]);
		assert.equal(eng.getMouseScrollSpeed(), 20);
		root.getControl(9).performAction(ControlAction.Click);
		const gameplay = manager.modalWindow();
		assert.equal(gameplay.windowId, 8);
		gameplay.getControl(2).onKeyPress({ keycode: GEM_KEY.RIGHT });
		assert.equal(ref("Mouse Scroll Speed"), 15);
		assert.equal(eng.getMouseScrollSpeed(), 30);
		assert.equal(gameplay.getControl(40).queryText(), eng.getString(18018));
		gameplay.getControl(3).onKeyPress({ keycode: GEM_KEY.LEFT });
		assert.equal(ref("Keyboard Scroll Speed"), 45);
		gameplay.getControl(12).onKeyPress({ keycode: GEM_KEY.RIGHT });
		assert.equal(eng.game.difficulty, 1);
		gameplay.getControl(50).performAction(ControlAction.Click);
		assert.equal(ref("Heal Party on Rest"), 1);
		gameplay.getControl(6).performAction(ControlAction.Click);
		const autopause = manager.modalWindow();
		assert.equal(autopause.windowId, 10);
		autopause.getControl(1).performAction(ControlAction.Click);
		autopause.getControl(2).performAction(ControlAction.Click);
		autopause.getControl(34).performAction(ControlAction.Click);
		assert.equal(
			ref("Auto Pause State"),
			(1 << AUTOPAUSE.HIT) | (1 << AUTOPAUSE.WOUNDED) | (1 << AUTOPAUSE.TRAP),
		);
		assert.equal(autopause.getControl(1).state, ButtonState.SELECTED);
		autopause.close();
		assert.equal(manager.modalWindow(), gameplay);
		gameplay.getControl(20).performAction(ControlAction.Click);
		assert.equal(persisted, 1, "Cancel closes the modal and keeps live settings");
		assert.equal(ref("Mouse Scroll Speed"), 15);

		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "TEST" });
		eng.game.joinParty(pc);
		const said = [];
		pc.svc().displaymsg.displayConstantStringName = (idx) => said.push(idx);
		pc.damage(1, 0, null, 0, 0, 0);
		assert.deepEqual(said, [HCStrings.ApUnusable + AUTOPAUSE.HIT]);
		assert.equal(eng.isPaused(), true);
		eng.setPause(false, { forced: true, quiet: true });
		pc.setBase(IE.IE_HITPOINTS, 3);
		pc.damage(1, 0, null, 0, 0, 0);
		assert.equal(said.at(-1), HCStrings.ApUnusable + AUTOPAUSE.WOUNDED);
		eng.setPause(false, { forced: true, quiet: true });
		await eng.cache.prefetchArea("AR0601");
		const map = eng.game.getMap("AR0601", true);
		const trap = map.addContainer("test", 0, null);
		trap.setTrapDetected(1);
		assert.equal(said.at(-1), HCStrings.ApUnusable + AUTOPAUSE.TRAP);
	});
}

test("Options Quit opens the Save/Quit/Cancel confirmation and dispatches", () => {
	const manager = new WindowManager();
	const options = manager.createWindow(2, new Region(0, 0, 300, 300));
	let quit;
	for (const cid of [5, 6, 7, 8, 9, 10, 11]) {
		const b = new Button(new Region(10, cid * 22, 80, 20));
		b.controlId = cid;
		options.addSubview(b);
		if (cid === 10) quit = b;
	}
	const loadWindow = (id) => {
		assert.equal(id, 5);
		const w = manager.createWindow(5, new Region(0, 0, 300, 200));
		for (const cid of [0, 1, 2]) {
			const b = new Button(new Region(10, cid * 25, 80, 20));
			b.controlId = cid;
			w.addSubview(b);
		}
		const label = new Label(new Region(10, 90, 200, 40));
		label.controlId = 3;
		w.addSubview(label);
		return w;
	};
	let quitCalled = 0;
	let saveCalled = 0;
	bindOptionsWindow(options, {
		loadWindow,
		getString: (ref) => `[${ref}]`,
		onQuit: () => quitCalled++,
		onSave: () => saveCalled++,
	});
	assert.equal(quit.text, "[13731]");
	quit.performAction(ControlAction.Click);
	const msg = manager.modalWindow();
	assert.equal(msg.windowId, 5, "Quit confirmation opens modally");
	assert.equal(msg.getControl(3).text, "[16456]");
	assert.equal(msg.getControl(1).text, "[15417]", "Quit Game button");
	msg.getControl(1).performAction(ControlAction.Click);
	assert.equal(quitCalled, 1, "Quit dispatches onQuit");
	assert.equal(manager.modalWindow(), null, "confirmation closes");
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} Feedback window toggles Effect Text Level bits`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { openFeedbackOptions } = await import("../src/GUIScripts/GUIOPT.js");
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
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
		const chu = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		const before = eng.dictionary.get("Effect Text Level") ?? 126;
		openFeedbackOptions({
			loadWindow,
			gs: eng.guiScript,
			getString: eng.getString,
			getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
			setOption: (name, value) => eng.setGameplayOption(name, value),
		});
		const fb = manager.modalWindow();
		assert.equal(fb.windowId, 9, "Feedback window opens modally");
		// control 10 is the to-hit bit (1); toggling flips that bit
		const toHit = fb.getControl(10);
		const wasSelected = toHit.state === ButtonState.SELECTED;
		toHit.performAction(ControlAction.Click);
		const after = eng.dictionary.get("Effect Text Level");
		assert.equal(Boolean(after & 1), !wasSelected, "to-hit feedback bit toggled");
		assert.equal(after & ~1, before & ~1, "other bits unchanged");
	});
}

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} Audio window volume sliders persist`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { openAudioOptions } = await import("../src/GUIScripts/GUIOPT.js");
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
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
		const chu = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		openAudioOptions({
			loadWindow,
			gs: eng.guiScript,
			getString: eng.getString,
			getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
			setOption: (name, value) => eng.setGameplayOption(name, value),
		});
		const audio = manager.modalWindow();
		assert.equal(audio.windowId, 7, "Audio window opens modally");
		const music = audio.getControl(4);
		assert.ok(music, "Volume Music slider present");
		music.setPosition(3);
		music.performAction(ControlAction.ValueChange);
		assert.equal(eng.dictionary.get("Volume Music"), 30, "slider position x10 persists");
	});
}

for (const [edition, install, env, isEE] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA", false],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE", true],
]) {
	test(`BG2 ${edition} Video window Full Screen and BPP controls`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { openVideoOptions } = await import("../src/GUIScripts/GUIOPT.js");
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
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
		const chu = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		openVideoOptions({
			loadWindow,
			gs: eng.guiScript,
			isEE,
			getString: eng.getString,
			getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
			setOption: (name, value) => eng.setGameplayOption(name, value),
		});
		const video = manager.modalWindow();
		assert.equal(video.windowId, 6, "Video window opens modally");
		const fullscreen = video.getControl(9);
		fullscreen.performAction(ControlAction.Click);
		assert.equal(eng.dictionary.get("Full Screen"), 1, "Full Screen toggles on");
		if (!isEE) {
			video.getControl(6).performAction(ControlAction.Click); // 24 bpp
			assert.equal(eng.dictionary.get("BitsPerPixel"), 24, "BPP radio sets value");
			assert.equal(video.getControl(6).state, ButtonState.SELECTED);
			assert.equal(video.getControl(5).state, ButtonState.UNPRESSED, "siblings deselected");
		}
	});
}

test("BG2:EE stock GUIOPT opens behind the top-window law and pauses the game", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const {
		CHUImporter,
		getScriptingView,
		SV_HEIGHT,
		SV_WIDTH,
		selectionChanged,
		toggleOptionsWindow,
		viewAddAlias,
		WindowFlags,
		WindowPosition,
	} = await import("../src/index.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const quiet = {
		warning: (l, m) => console.warn("DBG W", l, m),
		debug() {},
		message() {},
		error: (l, m) => console.warn("DBG E", l, m),
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
		getMilliseconds: () => 0,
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

	const optBytes = eng.scheduler.getBytesSync("GUIW10", extToType("chu"));
	assert.ok(optBytes, "stock BG2:EE GUIW10 is mounted");
	const hudChu = parseChu(optBytes, "GUIW10");
	const createHudWindow = (id) =>
		createWindowFromChu(
			hudChu,
			hudChu.windows.findIndex((w) => w.windowId === id),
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
	const menu = createHudWindow(0);
	const actions = createHudWindow(3);
	const messages = createHudWindow(12);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	actions.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	messages.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	actions.setFlags(WindowFlags.Borderless, BitOp.OR);
	messages.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);
	viewAddAlias(actions, "ACTWIN", 0, true);
	viewAddAlias(messages, "MSGWIN", 0, true);
	const views = { OPTWIN: menu, ACTWIN: actions, MSGWIN: messages, GAMEWIN: manager.gameWin };

	const fighter = eng.createPartyMember({ classId: 0, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	assert.equal(eng.game.selectPCSingle(fighter.InParty), true);

	let saveConfigCalls = 0;
	const gamePause = (mode = 0, flags = 0) => {
		if (mode === 3) return eng.isPaused() ? 1 : 0;
		const on = mode === 2 ? !eng.isPaused() : mode === 1;
		eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
		return eng.isPaused() ? 1 : 0;
	};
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
		getView: (name) => views[name] ?? null,
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUIOPT", pos),
		gamePause,
		getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
		setOption: (name, value) => eng.setGameplayOption(name, value),
		saveConfig: () => saveConfigCalls++,
		onQuit: () => {},
		onLoad: () => {},
		onSave: () => {},
	};
	eng.guiHooks.selectionChanged = () => selectionChanged(svc);

	const optionsButton = menu.getControl(7); // optionTables Options control
	// Earlier tests in this file left GUIOPT windows open; ToggleWindow finds the
	// pack alias and would close that stale window instead of loading ours
	// (GUICommonWindows.py:279–291). Closing it clears its aliases (Window.cpp:38–39).
	getScriptingView("GUIOPT", 2)?.close();

	toggleOptionsWindow(svc, optionsButton);
	const page = getScriptingView("WIN_TOP", 0);
	assert.equal(page.windowId, 2, "authored options page");
	assert.equal(eng.isPaused(), true, "GUIOPT.py:104 pauses");
	assert.equal(manager.gameWin.isDisabled(), true);
	assert.equal(actions.isVisible(), false);
	assert.equal(messages.isVisible(), false);
	assert.equal(optionsButton.state, ButtonState.SELECTED);
	assert.equal(eng.guiScript.getVar("OPTBTN"), 7);

	// InitOptionsWindow binds the pane buttons; Gameplay opens modally (GUIOPT.py:286)
	page.getControl(9).performAction(ControlAction.Click);
	const gameplay = manager.modalWindow();
	assert.equal(gameplay.windowId, 8, "Gameplay pane opens modally");
	assert.notEqual(gameplay.getControl(40), null, "help control 40 bound");
	gameplay.getControl(7).performAction(ControlAction.Click); // Done
	assert.equal(manager.modalWindow(), null, "Done closes the pane");
	assert.ok(saveConfigCalls > 0, "pane close saves the configuration (GUIOPT.py:291)");

	toggleOptionsWindow(svc, optionsButton);
	assert.equal(getScriptingView("WIN_TOP", 0), null);
	assert.equal(eng.isPaused(), false);
	assert.equal(manager.gameWin.isDisabled(), false);
	assert.equal(actions.isVisible(), true);
	assert.equal(messages.isVisible(), true);
	assert.equal(optionsButton.state, ButtonState.UNPRESSED);
});
