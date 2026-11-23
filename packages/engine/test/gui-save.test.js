// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	Button,
	bindSaveWindow,
	ControlAction,
	EventMgr,
	GEM_KEY,
	Label,
	ModalShadow,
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
		chapter: 0x80000001,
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
	assert.equal(window.getControl(0x10000008).text, "Slot 3");
	assert.equal(window.getControl(0x10000010).text, "48007 Day 3");
	assert.equal(window.getControl(0x1000000b).text, "15304");

	scrollbar.setValue(1);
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
	assert.deepEqual(saved, [[existing[3], "New|title", undefined]]);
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
	menu.key(GEM_KEY.ESCAPE);
	assert.deepEqual(deleted, []);
	window.getControl(31).performAction(ControlAction.Click);
	menu.key(GEM_KEY.RETURN);
	assert.deepEqual(deleted, [existing[4]]);
	assert.equal(window.isDisabled(), true);
	resolve(true);
	await promise;
	assert.equal(window.isDisabled(), false);
	assert.equal(scrollbar.value, 2);
	assert.equal(window.getControl(0x1000000a).text, "Slot 5");
	assert.equal(window.getControl(0x1000000b).text, "15304");
});
