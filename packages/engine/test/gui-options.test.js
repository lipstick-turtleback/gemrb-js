// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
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
			debug() {},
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
