// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	createLogger,
	mainLogger,
	routeGemRBLog,
} from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { getGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { updateTimers } from "../src/core/Interface.js";
import { SaveGameIterator } from "../src/core/SaveGameIterator.js";
import {
	Button,
	ButtonFlags,
	bindLoadWindow,
	ControlAction,
	EventMgr,
	EventType,
	GEM_KEY,
	GEM_MB,
	HCStrings,
	ieStrRef,
	Label,
	Point,
	Region,
	ScrollBar,
	Sprite2D,
	setVideoDriver,
	TextArea,
	Video,
	WindowFlags,
	WindowManager,
} from "../src/index.js";

function bmp() {
	const bytes = new Uint8Array(78);
	const header = new DataView(bytes.buffer);
	header.setUint16(0, 0x4d42, true);
	header.setUint32(2, bytes.length, true);
	header.setUint32(10, 54, true);
	header.setUint32(14, 40, true);
	header.setUint32(18, 4, true);
	header.setUint32(22, 2, true);
	header.setUint16(26, 1, true);
	header.setUint16(28, 24, true);
	bytes.fill(64, 54);
	return bytes;
}

test("SaveGameIterator lists native slots, reads game time and loads previews on demand", (t) => {
	const filesystem = new MemoryFilesystem();
	setPlatformFilesystem(filesystem);
	setVideoDriver(
		new Video({
			createSprite: (frame, pixels, format) => new Sprite2D(frame, pixels, format, frame.w * 4),
		}),
	);
	t.after(() => {
		setPlatformFilesystem(null);
		setVideoDriver(null);
	});
	const tokens = new Map();
	const services = {
		prefix: "baldur",
		worldMapName: ["worldmap", "world25"],
		enhancedEdition: false,
		time: { hour_sec: 300 },
		tokens,
		getStringReference: (ref) => ref,
		getString(ref) {
			switch (ref) {
				case HCStrings.Day:
					return `${tokens.get("GAMEDAYS")} day`;
				case HCStrings.Days:
					return `${tokens.get("GAMEDAYS")} days`;
				case HCStrings.Hour:
					return `${tokens.get("HOUR")} hour`;
				case HCStrings.Hours:
					return `${tokens.get("HOUR")} hours`;
				case ieStrRef.DATE1:
					return "and";
				default:
					return "";
			}
		},
	};
	const iterator = new SaveGameIterator(services);
	assert.deepEqual(iterator.getSaveGames(), []);
	const gam = new Uint8Array(12);
	gam.set(new TextEncoder().encode("GAMEV2.0"));
	new DataView(gam.buffer).setUint32(8, 25 * 300, true);
	const image = bmp();
	const previewDate = new Date(2025, 0, 1, 12, 34, 56);
	const portraitDate = new Date(2024, 5, 15, 9, 8, 7);
	filesystem
		.addFile("save/000000007 - Elsewhere/BALDUR.BMP", image, previewDate)
		.addFile("save/000000002 - First/BALDUR.BMP", image, previewDate)
		.addFile("save/000000002 - First/WORLDMAP.WMP", "", previewDate)
		.addFile("save/000000002 - First/WORLD25.WMP", "", previewDate)
		.addFile("save/000000002 - First/BALDUR.GAM", gam, portraitDate)
		.addFile("save/000000002 - First/PORTRT0.BMP", image, portraitDate)
		.addFile("save/000000002 - First/portrt1.bmp", image, portraitDate)
		.addFile("save/000000003 - Second/BALDUR.BMP", image, previewDate)
		.addFile("save/000000003 - Second/WORLDMAP.WMP", "", previewDate)
		.addFile("save/000000001 - Missing preview/WORLDMAP.WMP", "")
		.addFile("save/.000000009-Hidden/BALDUR.BMP", image)
		.addFile("save/000000010MissingDash/BALDUR.BMP", image)
		.addFile("save/not a native slot/baldur.bmp", image)
		.addFile("save/not a native slot/worldmap.wmp", "");

	const classic = iterator.getSaveGames();
	assert.deepEqual(
		classic.map((slot) => slot.getSaveID()),
		[2],
	);
	const [slot] = classic;
	assert.equal(slot.getName(), "First");
	assert.equal(slot.getPath(), "save/000000002 - First");
	assert.equal(slot.getDate(), "Wed 01 Jan 12:34:56 2025", "preview BMP time, not portrait time");
	assert.equal(slot.getPortraitCount(), 2, "PORTRT prefix matching is case-insensitive");
	assert.equal(slot.getGameDate(), "1 day and 1 hour");
	assert.equal(slot.getPreview().Frame.w, 4);
	assert.equal(slot.getPortrait(0).Frame.h, 2);
	assert.equal(slot.getPortrait(1).Frame.h, 2);
	assert.equal(slot.getPortrait(2), null);
	const preview = new Button(new Region(4, 6, 3, 5));
	preview.setPicture(slot.getPreview());
	assert.equal(preview.picture.Frame.w, 3, "scaled to its frame, not halved (ICONHALF-1)");
	assert.equal(preview.picture.pixels.byteLength, 3 * 2 * 4);
	assert.equal(preview.picture.pixels[0], 64);
	let position;
	preview.drawImage({ blitSprite: (_picture, point) => (position = point) });
	assert.deepEqual(position, new Point(4, 7));
	preview.setPicture(null);
	assert.equal(preview.flags & ButtonFlags.PICTURE, 0);

	const rescanned = iterator.getSaveGames();
	assert.notEqual(rescanned[0], slot, "every listing rebuilds the slot objects");
	const exact = iterator.getSaveGame("First");
	assert.notEqual(exact, rescanned[0], "exact-name lookup also rescans");
	assert.equal(exact.getPath(), slot.getPath());
	assert.equal(iterator.getSaveGame("first"), null, "displayed-name lookup is case-sensitive");
	const modificationTimeSync = filesystem.modificationTimeSync;
	filesystem.modificationTimeSync = () => null;
	assert.equal(iterator.getSaveGame("First").getDate(), "n/a");
	filesystem.modificationTimeSync = modificationTimeSync;

	filesystem.addFile("save/000000003 - Second/WORLD25.WMP", "", previewDate);
	assert.deepEqual(
		iterator.getSaveGames().map((item) => item.getSaveID()),
		[2, 3],
		"classic slots require both configured world maps",
	);
	filesystem.unlinkSync("save/000000003 - Second/BALDUR.BMP");
	assert.deepEqual(
		iterator.getSaveGames().map((item) => item.getSaveID()),
		[2],
		"a later listing observes the removed preview",
	);
	filesystem.addFile("save/000000003 - Second/BALDUR.BMP", image, previewDate);

	services.enhancedEdition = true;
	assert.deepEqual(
		iterator.getSaveGames().map((item) => item.getSaveID()),
		[2, 3, 7],
		"EE accepts expansion-only slots without world maps",
	);
});

test("SaveGameIterator treats an empty visible save directory as unopenable", (t) => {
	const filesystem = new MemoryFilesystem();
	setPlatformFilesystem(filesystem);
	const events = [];
	routeGemRBLog(
		createLogger({ level: "debug", now: () => 0, sink: (event) => events.push(event) }),
	);
	t.after(() => {
		routeGemRBLog(mainLogger);
		setPlatformFilesystem(null);
	});
	filesystem.makeDirectorySync("save");
	const iterator = new SaveGameIterator({ enhancedEdition: true, tokens: new Map() });
	assert.deepEqual(iterator.getSaveGames(), []);
	// An existing but empty save directory is the normal state of a fresh install —
	// `DirectoryIterator::operator bool` is `Entry != nullptr` (VFS.h:179) — and
	// RescanSaveGames returns false there *silently* (SaveGameIterator.cpp:283–285).
	// The port's rule-12 log names it at DEBUG; it used to be an ERROR (SVLW56-5).
	assert.equal(
		events.filter((event) => event.text.includes("The save game directory 'save' is empty")).length,
		1,
		"DirectoryIterator has no visible entry, matching C++ operator bool",
	);
	assert.equal(
		events.filter((event) => event.level === "error" && event.text.includes("save")).length,
		0,
		"a first-run save folder is not an error",
	);
	events.length = 0;
	filesystem.addFile("save/.hidden/file", new Uint8Array(1));
	assert.deepEqual(iterator.getSaveGames(), []);
	assert.equal(
		events.filter((event) => event.text.includes("The save game directory 'save' is empty")).length,
		1,
		"hidden entries do not make the iterator valid",
	);
});

test("SaveGameIterator parses slot folders with the upstream sscanf scanset", (t) => {
	const filesystem = new MemoryFilesystem();
	setPlatformFilesystem(filesystem);
	t.after(() => setPlatformFilesystem(null));
	const longName = "x".repeat(300);
	const unicodeName = "é".repeat(200);
	filesystem
		.addFile("save/000000004 - Kept\\ignored/BALDUR.BMP", new Uint8Array(1))
		.addFile(`save/000000005 - ${longName}/BALDUR.BMP`, new Uint8Array(1))
		.addFile(`save/000000006 - ${unicodeName}/BALDUR.BMP`, new Uint8Array(1))
		.addFile("save/\u00a0000000007 - Unicode whitespace/BALDUR.BMP", new Uint8Array(1));
	const iterator = new SaveGameIterator({
		prefix: "baldur",
		enhancedEdition: true,
		tokens: new Map(),
	});
	assert.deepEqual(
		iterator.getSaveGames().map((slot) => [slot.getSaveID(), slot.getName()]),
		[
			[4, "Kept"],
			[5, longName.slice(0, 254)],
			[6, "é".repeat(127)],
		],
	);
	assert.equal(iterator.getSaveGame("Kept").getSlotName(), "000000004 - Kept\\ignored");
});

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

test("GUILOAD scrolls the four rows and confirms the selected native slot", () => {
	const windows = new WindowManager();
	const root = windows.createWindow(0, new Region(0, 0, 100, 100));
	const button = (win, id) => add(win, id, new Button(new Region(0, id, 20, 1)));
	const scroll = add(root, 25, new ScrollBar(new Region(40, 0, 10, 84)));
	button(root, 34);
	for (let row = 0; row < 4; row++) {
		button(root, 1 + row);
		button(root, 26 + row);
		button(root, 30 + row);
		add(root, 0x10000008 + row, new Label(new Region(50, row * 10, 40, 5)));
		add(root, 0x10000010 + row, new Label(new Region(50, row * 10 + 5, 40, 5)));
	}
	for (let i = 0; i < 24; i++) button(root, 40 + i);
	const saves = Array.from({ length: 6 }, (_, i) => ({
		getName: () => `Save ${i}`,
		getGameDate: () => `Day ${i}`,
		getPreview: () => null,
		getPortrait: () => null,
	}));
	let chosen;
	let quitCalled = 0;
	let modal;
	const services = {
		saves,
		getString: String,
		// GUILOAD.py:113 — AbandonGame quits the running campaign first.
		quitGame: () => quitCalled++,
		loadConfirmation() {
			modal = windows.createWindow(4, new Region(0, 0, 50, 50));
			button(modal, 0);
			button(modal, 1);
			add(modal, 3, new TextArea(new Region()));
			return modal;
		},
		onLoad: (slot) => (chosen = slot),
	};
	bindLoadWindow(root, services);
	const row = root.getControl(26);
	assert.equal(scroll.value, 2);
	assert.equal(getGuiDictionary().get("TopIndex"), 2, "GUILOAD.py:64 — SetVarAssoc (CHU-81)");
	assert.equal(root.getControl(0x10000008).text, "Save 2");
	assert.equal(root.getControl(0x10000013).text, "Day 5");
	// GUILOAD.py:81–88 — Button2 is enabled for a row that holds a slot, and the
	// delete press is DeleteGamePress, not a disabled stand-in.
	assert.equal(root.getControl(30).isDisabled(), false);
	// ScrollBar is not per-pixel scrollable, so each wheel notch is one row (ScrollBar.cpp:211–221).
	const wheel = () =>
		root.dispatchEvent({
			type: EventType.MouseScroll,
			pos: new Point(70, 4),
			deltaX: 0,
			deltaY: 1,
		});
	wheel();
	assert.equal(scroll.value, 1);
	assert.equal(root.getControl(0x10000008).text, "Save 1");
	wheel();
	assert.equal(scroll.value, 0);
	assert.equal(root.getControl(0x10000008).text, "Save 0");

	assert.equal(row.performAction(ControlAction.Click), true);
	assert.equal(windows.modalWindow(), modal);
	assert.equal(modal.getControl(3).text, "19531");
	const events = new EventMgr({ windowManager: windows });
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
	assert.equal(windows.isOpenWindow(modal), false);
	assert.equal(chosen, undefined);
	root.getControl(28).performAction(ControlAction.Click);
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	// AbandonGame (GUILOAD.py:112–114): QuitGame now, LoadGamePress on the next timer tick
	// (GemRB.SetTimer(lambda: LoadGamePress(btn), 0, 0)) — the campaign must not be torn down
	// while the confirmation's dispatch is still on the stack.
	assert.equal(quitCalled, 1, "GemRB.QuitGame");
	assert.equal(chosen, undefined, "the load waits for the timer");
	updateTimers(Date.now() + 1);
	assert.equal(chosen, saves[2], "the deferred LoadGamePress ran");
	modal.close();

	bindLoadWindow(root, { ...services, saves: [] });
	assert.equal(root.getControl(0x10000008).text, "");
	assert.equal(row.isDisabled(), true);
	assert.equal(row.performAction(ControlAction.Click), false);
});

test("GUILOAD redraws the single-page list after deleting a slot", async () => {
	const windows = new WindowManager();
	const root = windows.createWindow(0, new Region(0, 0, 100, 100));
	const button = (win, id) => add(win, id, new Button(new Region(0, id, 20, 1)));
	const scroll = add(root, 25, new ScrollBar(new Region(40, 0, 10, 84)));
	button(root, 34);
	for (let row = 0; row < 4; row++) {
		button(root, 1 + row);
		button(root, 26 + row);
		button(root, 30 + row);
		add(root, 0x10000008 + row, new Label(new Region(50, row * 10, 40, 5)));
		add(root, 0x10000010 + row, new Label(new Region(50, row * 10 + 5, 40, 5)));
	}
	for (let i = 0; i < 24; i++) button(root, 40 + i);
	const saves = Array.from({ length: 3 }, (_, i) => ({
		id: i,
		getName: () => `Save ${i}`,
		getGameDate: () => `Day ${i}`,
		getPreview: () => null,
		getPortrait: () => null,
	}));
	const deleted = [];
	const prompts = [];
	const services = {
		saves,
		getString: String,
		onLoad: () => {},
		deleteSaveGame: (save) => {
			deleted.push(save);
			return true;
		},
		// GemRB.LoadWindow (1, "GUILOAD") — DeleteGamePress (GUILOAD.py:200–217).
		loadWindow: (position, pack) => {
			assert.equal(position, 1);
			assert.equal(pack, "GUILOAD");
			const prompt = windows.createWindow(1, new Region(0, 0, 60, 30));
			add(prompt, 0, new Label(new Region(0, 0, 60, 8)));
			button(prompt, 1);
			button(prompt, 2);
			prompts.push(prompt);
			return prompt;
		},
	};
	bindLoadWindow(root, services);

	// GUILOAD.py:81–88 — an empty row keeps Button2 disabled, so its press dies.
	assert.equal(root.getControl(31).isDisabled(), false);
	assert.equal(root.getControl(33).isDisabled(), true);
	assert.equal(root.getControl(33).performAction(ControlAction.Click), false);
	assert.equal(prompts.length, 0);

	// DeleteGamePress sets the texts, carries the row index in Value, makes the
	// cancel button the escape key and shows the prompt modal (GUILOAD.py:200–217).
	assert.equal(root.getControl(31).performAction(ControlAction.Click), true);
	const [prompt] = prompts;
	assert.equal(windows.getFocusWindow(), prompt, "ShowModal");
	assert.equal(prompt.getControl(0).text, "15305");
	assert.equal(prompt.getControl(1).text, "13957");
	assert.equal(prompt.getControl(1).value, 1);
	assert.equal(prompt.getControl(2).text, "13727");
	assert.equal(prompt.getControl(2).hotKey?.key, GEM_KEY.ESCAPE);
	assert.equal(prompt.flags & WindowFlags.AlphaChannel, WindowFlags.AlphaChannel);

	// DeleteGameCancel closes the prompt, deletes nothing and refocuses the list.
	assert.equal(prompt.getControl(2).performAction(ControlAction.Click), true);
	assert.deepEqual(deleted, []);
	assert.equal(windows.isOpenWindow(prompt), false);
	assert.equal(windows.getFocusWindow(), root);

	// DeleteGameConfirm deletes Games[TopIndex + Value], del's it from the list and
	// re-binds TopIndex against the shrunk slot count (GUILOAD.py:184–201).
	assert.equal(root.getControl(31).performAction(ControlAction.Click), true);
	const second = prompts[1];
	assert.equal(second.getControl(1).performAction(ControlAction.Click), true);
	await Promise.resolve();
	assert.deepEqual(
		deleted.map((save) => save.id),
		[1],
	);
	assert.deepEqual(
		saves.map((save) => save.id),
		[0, 2],
	);
	assert.equal(windows.isOpenWindow(second), false);
	assert.equal(windows.getFocusWindow(), root);
	assert.equal(scroll.value, 0);
	assert.equal(root.getControl(0x10000008).text, "Save 0");
	assert.equal(root.getControl(0x10000009).text, "Save 2");
	assert.equal(root.getControl(0x1000000a).text, "");
	assert.equal(root.getControl(28).isDisabled(), true);
	assert.equal(root.getControl(32).isDisabled(), true);
});

test("GUILOAD steps TopIndex back after a delete (GUILOAD.py:185–187)", async () => {
	const windows = new WindowManager();
	const root = windows.createWindow(0, new Region(0, 0, 100, 100));
	const button = (win, id) => add(win, id, new Button(new Region(0, id, 20, 1)));
	const scroll = add(root, 25, new ScrollBar(new Region(40, 0, 10, 84)));
	button(root, 34);
	for (let row = 0; row < 4; row++) {
		button(root, 1 + row);
		button(root, 26 + row);
		button(root, 30 + row);
		add(root, 0x10000008 + row, new Label(new Region(50, row * 10, 40, 5)));
		add(root, 0x10000010 + row, new Label(new Region(50, row * 10 + 5, 40, 5)));
	}
	for (let i = 0; i < 24; i++) button(root, 40 + i);
	const saves = Array.from({ length: 6 }, (_, i) => ({
		id: i,
		getName: () => `Save ${i}`,
		getGameDate: () => `Day ${i}`,
		getPreview: () => null,
		getPortrait: () => null,
	}));
	let prompt;
	bindLoadWindow(root, {
		saves,
		getString: String,
		onLoad: () => {},
		deleteSaveGame: () => true,
		loadWindow: () => {
			prompt = windows.createWindow(1, new Region(0, 0, 60, 30));
			add(prompt, 0, new Label(new Region(0, 0, 60, 8)));
			button(prompt, 1);
			button(prompt, 2);
			return prompt;
		},
	});
	assert.equal(scroll.value, 2, "TopIndex starts at len(Games) - 4");
	// Row 0 of the visible page is slot 2, so the confirm carries Value 0.
	root.getControl(30).performAction(ControlAction.Click);
	assert.equal(prompt.getControl(1).value, 0);
	scroll.setValue(1);
	prompt.getControl(1).performAction(ControlAction.Click);
	await Promise.resolve();
	assert.deepEqual(
		saves.map((save) => save.id),
		[0, 1, 3, 4, 5],
	);
	assert.equal(scroll.value, 1, "TopIndex - 1, clamped to the new max (len - 4 = 1)");
	assert.equal(root.getControl(0x10000008).text, "Save 1");
});

test("BG2:EE stock GUILOAD opens on the HUD with the slot-row law", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		CHUImporter,
		extToType,
		getScriptingView,
		openLoadWindow,
		SV_HEIGHT,
		SV_WIDTH,
		viewAddAlias,
		WindowFlags,
		WindowPosition,
		createWindowFromChu,
		BitOp,
		ButtonState,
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

	let loaded = null;
	const slots = eng.getSaveGames();
	const removed = [];
	let deletion = Promise.withResolvers();
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => (name === "GAMEWIN" ? manager.gameWin : null),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUILOAD", pos),
		getSaveGames: () => slots,
		deleteSaveGame: (slot) => {
			removed.push(slot);
			return deletion.promise;
		},
		loadGame: (slot) => {
			loaded = slot;
		},
	};

	// Clear a stale GUILOAD alias left by earlier tests (Window.cpp:38–39).
	getScriptingView("GUILOAD", 0)?.close();

	const window = openLoadWindow(svc);
	assert.equal(window?.windowId, 0, "authored GUILOAD screen");
	assert.equal(window.getControl(34)?.text, eng.getString(13727).toUpperCase(), "cancel label");
	assert.equal(window.getControl(26)?.text, eng.getString(15590).toUpperCase(), "load label");
	// With no slots the load row stays disabled and clicking it opens no dialog.
	assert.equal(window.getControl(26)?.state, ButtonState.DISABLED);
	window.getControl(26).performAction(ControlAction.Click);
	assert.equal(manager.modalWindow(), null);
	assert.equal(loaded, null);

	// Cancel closes the screen (GUILOAD.py:26–29).
	window.getControl(34).performAction(ControlAction.Click);
	assert.equal(getScriptingView("GUILOAD", 0), null);

	const createSlot = (name, day) => ({
		getName: () => name,
		getGameDate: () => day,
		getPreview: () => new Sprite2D(new Region(0, 0, 4, 2)),
		getPortrait: () => null,
	});
	const first = createSlot("First save", "1 day");
	const second = createSlot("Second save", "2 days");
	slots.push(first, second);
	const list = openLoadWindow(svc);
	const click = (win, id) => {
		const button = win.getControl(id);
		const point = button.convertPointToScreen(button.frame.size.center());
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
	};
	click(list, 30);
	const confirmation = manager.modalWindow();
	assert.equal(confirmation?.windowId, 1);
	click(confirmation, 1);
	assert.deepEqual(removed, [first]);
	assert.equal(confirmation.getControl(1).isDisabled(), true);
	assert.equal(list.getControl(0x10000008).text, "First save", "pending deletion retains the row");
	deletion.resolve(false);
	await deletion.promise;
	assert.equal(manager.modalWindow(), confirmation, "a failed deletion leaves the prompt open");
	assert.equal(
		confirmation.getControl(1).isDisabled(),
		false,
		"the failed deletion can be retried",
	);
	assert.deepEqual(slots, [first, second]);

	deletion = Promise.withResolvers();
	click(confirmation, 1);
	deletion.resolve(true);
	await deletion.promise;
	assert.equal(manager.modalWindow(), null);
	assert.equal(list.getControl(0x10000008).text, "Second save");
	assert.equal(list.getControl(0x10000010).text, "2 days");
	assert.ok(list.getControl(1).picture);
	assert.equal(list.getControl(2).picture, null);
	assert.equal(list.getControl(27).isDisabled(), true);
	click(list, 26);
	assert.equal(loaded, second, "the displayed slot is the one the Load button opens");
});
