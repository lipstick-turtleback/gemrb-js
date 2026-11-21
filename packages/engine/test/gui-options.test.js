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
import { Slider, SliderImage } from "../src/core/GUI/Slider.js";
import { AUTOPAUSE } from "../src/core/Interface.js";
import { Sprite2D } from "../src/core/Sprite2D.js";

test("Slider grabs its knob, tracks a drag outside its bounds, and handles arrows", () => {
	const manager = new WindowManager();
	const win = manager.createWindow(0, new Region(20, 10, 150, 70));
	const slider = new Slider(new Region(10, 10, 60, 20), new Point(3, 3), 10, 5);
	const knob = new Sprite2D(new Region(1, 1, 5, 5));
	slider.setImage(SliderImage.Knob, knob);
	slider.setImage(SliderImage.GrabbedKnob, knob);
	win.addSubview(slider);
	const changes = [];
	slider.setAction(ControlAction.ValueChange, () => changes.push(slider.getPosition()));
	manager.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(33, 23), GEM_MB.ACTION, true));
	assert.equal(slider.state, SliderImage.GrabbedKnob);
	manager.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(95, 58),
		buttonStates: GEM_MB.ACTION,
	});
	manager.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(95, 58), GEM_MB.ACTION, false));
	assert.equal(slider.state, SliderImage.Knob);
	assert.deepEqual(changes, [4]);
	manager.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.LEFT, true));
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
