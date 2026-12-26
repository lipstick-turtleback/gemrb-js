// SPDX-License-Identifier: GPL-2.0-or-later
// LEFTPANEL-1: Quick Save and Help, the two buttons of the Enhanced Edition's left panel.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonImage } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { setSelectionChangeHandler } from "../src/GUIScripts/GUICommonWindows.js";
import { setupMenuWindowControls } from "../src/GUIScripts/MenuWindow.js";

const LEFT_BUTTONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13];

function add(win, id, frame = new Region(0, 40 * id, 30, 30)) {
	const button = new Button(frame);
	button.controlId = id;
	button.setText = function (text) {
		this.said = text;
	};
	win.addSubview(button);
	return button;
}

function stage(gameType = "bg2ee") {
	const manager = new WindowManager({
		getScreenSize: () => ({ w: 1366, h: 768 }),
		getMilliseconds: () => 0,
	});
	const ran = [];
	const paused = [];
	const vars = new Map();
	const svc = {
		gameType,
		isBG2OrEE: true,
		game: { controlStatus: 0 },
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		getSystemVariable: () => 768,
		gamePause: (...args) => paused.push(args) && 0,
		getView: (name, id = 0) => getScriptingView(name, id),
		gs: {
			getString: (ref) => `#${ref}`,
			gameData: { getAnySprite: () => null, getFactoryResource: () => null }, // the clock's
			runKeymapFunction: (...args) => ran.push(args.slice(0, 2).join(".")),
		},
		loadWindow(id, pack) {
			assert.equal(pack, "GUIHELP");
			const page = id !== 2;
			const win = manager.makeWindow(new Region(page ? 156 : 80, 0, page ? 712 : 864, 768));
			viewAddAlias(win, pack, id);
			const count = { 2: 4, 3: 2, 4: 24 }[id];
			for (let i = 1; i <= count; i++) add(win, i, new Region(10, 30 * i, 20, 20));
			return win;
		},
	};
	const panel = manager.makeWindow(new Region(0, 0, 80, 768));
	viewAddAlias(panel, "OPTWIN", 0);
	for (const id of LEFT_BUTTONS) add(panel, id);
	setupMenuWindowControls(panel, svc);
	const press = (id, win = panel) => win.getControl(id).performAction(ControlAction.Click);
	const close = () => {
		setSelectionChangeHandler(null, svc);
		for (const win of manager.windows.slice()) win.close();
		manager.destroyClosedWindows();
	};
	return { manager, svc, panel, ran, paused, press, close };
}

const help = () => getScriptingView("GUIHELP", 2);

test("the book with the arrow saves, and leaves an open screen first", () => {
	const { panel, press, ran, close } = stage();
	try {
		assert.equal(panel.getControl(12).tooltipText(), "#74261");
		press(12);
		assert.deepEqual(ran, ["GUISAVE.QuickSavePressed"]);
		press(13);
		assert.ok(help());
		press(12);
		assert.equal(help(), null);
		assert.equal(ran.length, 2);
	} finally {
		close();
	}
});

test("the question mark opens the game's Help screen, and closes it", () => {
	const { manager, panel, press, paused, close } = stage();
	try {
		const bar = manager.makeWindow(new Region(0, 700, 400, 60));
		viewAddAlias(bar, "ACTWIN", 0);
		const talk = add(bar, 0);
		talk.setTooltip("F1 - Talk");
		const icon = { frame: new Region(0, 0, 20, 20) };
		talk.buttonImages[ButtonImage.Unpressed] = icon;
		add(bar, 1);

		assert.equal(panel.getControl(13).tooltipText(), "#74270");
		press(13);
		const window = help();
		assert.deepEqual(paused.at(-1), [1, 3]);
		assert.equal(window.getControl(4).said, "1 / 2");
		// the pages were loaded for their controls only
		assert.equal(getScriptingView("GUIHELP", 3), null);
		assert.equal(getScriptingView("GUIHELP", 4), null);
		const laid = [...window.controls].filter((c) => c.frame.x === 86); // 10 + (864 - 712) / 2
		const seen = () => laid.filter((c) => c.isVisible()).length;
		assert.equal(laid.length, 26);
		assert.equal(seen(), 2);
		// the action bar of now, with names; a button without a name leaves its slot empty
		const slots = laid.slice(2);
		assert.equal(slots[0].buttonImages[ButtonImage.Unpressed], icon);
		assert.equal(slots[12].said, "Talk");
		assert.equal(slots[13].said, undefined);

		window.getControl(2).performAction(ControlAction.Click);
		assert.equal(seen(), 24);
		assert.equal(window.getControl(4).said, "2 / 2");
		window.getControl(2).performAction(ControlAction.Click);
		assert.equal(seen(), 2);
		window.getControl(1).performAction(ControlAction.Click);
		assert.equal(seen(), 24);

		press(13);
		assert.equal(help(), null);
	} finally {
		close();
	}
});

test("a game without these buttons keeps its panel as it is", () => {
	const { panel, press, ran, close } = stage("bg2");
	try {
		press(12);
		press(13);
		assert.deepEqual(ran, []);
		assert.equal(help(), null);
		assert.equal(panel.getControl(12).tooltipText(), "");
	} finally {
		close();
	}
});
