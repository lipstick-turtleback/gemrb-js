// SPDX-License-Identifier: GPL-2.0-or-later
// r2149 — round-56 save/load-window pins (SVLW56-1…5).
//
// The lane that measured these windows (grb-tmp/round56/saveload-window) found them right almost
// everywhere — 1191 of 1198 real-data points — and the seven that failed were two laws each window
// had spelled for itself: the PST detail window focused a *control* (no such method), and the save
// page read the portrait stride from the GAM variable store instead of the GUI dictionary. Three more
// findings were read rather than measured: `QuitAfterSave`, IWD2's `sav_version`, and an ERROR line
// for an empty save directory.
//
// This file pins all five without game data: a permissive control/window double records what the
// modules ask of it, and the assertions are the oracle's lines.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	MAX_PARTY_SIZE,
	portraitsPerRow,
} from "../../../packages/engine/src/GUIScripts/GameCheck.js";
import {
	bindSaveWindow,
	openSaveWindow,
	saveLayout,
} from "../../../packages/engine/src/GUIScripts/GUISAVE.js";

const LAYOUT_BG2 = saveLayout({ gameType: "bg2ee" });
const LAYOUT_IWD2 = saveLayout({ gameType: "iwd2" });

const SCRIPTS = new URL("../../../packages/engine/src/GUIScripts/", import.meta.url);

/** A control that records its setters and can fire the action the module bound to an event. */
function fakeControl(id) {
	const control = {
		controlId: id,
		ControlType: -1,
		text: "",
		picture: null,
		state: null,
		superView: null,
		frame: { x: 0, y: 0, w: 0, h: 0 },
		actions: new Map(),
		setText(text) {
			this.text = text;
			return this;
		},
		queryText() {
			return this.text;
		},
		setPicture(picture) {
			this.picture = picture;
			return this;
		},
		setState(state) {
			this.state = state;
			return this;
		},
		setAction(kind, action) {
			this.actions.set(kind, action);
			return this;
		},
		/** Fire the handler bound to `kind` — what a click does in the engine. */
		press(kind) {
			this.actions.get(kind)?.();
		},
	};
	// Everything else a page may call (`setFlags`, `setHotKey`, `setFrameSize`, …) is a no-op that
	// answers the control, so an unmodelled call cannot stop the flow this file is about.
	return new Proxy(control, {
		get(target, prop, receiver) {
			if (Reflect.has(target, prop)) return Reflect.get(target, prop, receiver);
			return () => control;
		},
	});
}

/** A window: controls by id, the close handler, and the modal/focus calls the modules make. */
function fakeWindow(windowId) {
	const controls = new Map();
	const handlers = new Map();
	const window = {
		windowId,
		closed: false,
		focused: null,
		controls,
		getControl(id) {
			if (!controls.has(id)) controls.set(id, fakeControl(id));
			return controls.get(id);
		},
		setEventHandler(kind, handler) {
			handlers.set(kind, handler);
		},
		handlers,
		setFocused(view) {
			window.focused = view;
		},
		setEventProxy() {},
		displayModal() {},
		setDisabled() {},
		focus() {},
		close() {
			window.closed = true;
			handlers.get(0)?.(); // WindowAction.Closed is 0 (Window.js:61)
		},
	};
	return window;
}

/** The GUI-script facade `openSaveWindow` consumes, recording what reaches the engine. */
function fakeSvc({ gameType = "bg2ee", quitAfterSave = 0, saves = [] } = {}) {
	const windows = new Map();
	const calls = { saves: [], quit: 0, scripts: [], tokens: [] };
	const dictionary = new Map([
		["QuitAfterSave", quitAfterSave],
		["TopIndex", 0],
	]);
	const svc = {
		gameType,
		calls,
		dictionary,
		game: { version: 2.2 },
		gs: {
			getVar: (name) => dictionary.get(name) ?? 0,
			setVar: (name, value) => dictionary.set(name, value),
		},
		getVar: (name) => dictionary.get(name) ?? 0,
		SetToken: (name, value) => calls.tokens.push([name, value]),
		getString: (ref) => `strref:${ref}`,
		loadWindow(id, pack) {
			if (pack !== "GUISAVE") return null;
			if (!windows.has(id)) windows.set(id, fakeWindow(id));
			return windows.get(id);
		},
		getSaveGames: () => saves,
		async saveGame(slot, name) {
			calls.saves.push([slot, name]);
			return 0;
		},
		getView: () => null,
		gamePreview: () => null,
		quitGame() {
			calls.quit++;
		},
		setNextScript(script) {
			calls.scripts.push(script);
		},
		deleteSaveGame: async () => true,
	};
	return svc;
}

test("portraitsPerRow reads the GUI dictionary, never the GAM store (GameCheck.py:13)", () => {
	// `MAX_PARTY_SIZE = GemRB.GetVar ("MaxPartySize")` — the dictionary `Interface.cpp:316` publishes.
	const withVar = (value) => ({ getVar: (name) => (name === "MaxPartySize" ? value : undefined) });
	assert.equal(portraitsPerRow(withVar(4)), 4, "a four-member party strides by four");
	assert.equal(portraitsPerRow(withVar(1)), 1);
	assert.equal(portraitsPerRow(withVar(6)), 6);
	assert.equal(portraitsPerRow(withVar(10)), 6, "min(6, …) caps it");
	assert.equal(portraitsPerRow(withVar(0)), 0, "a zero answer stays zero, as upstream's min(6, 0)");
	assert.equal(portraitsPerRow({}), MAX_PARTY_SIZE, "no facade falls back to the authored default");
});

test("the save page's portrait block strides by maxParty, not by a constant six (SVLW56-2)", () => {
	const window = fakeWindow(0);
	const asked = [];
	const getControl = window.getControl.bind(window);
	window.getControl = (id) => {
		asked.push(id);
		return getControl(id);
	};
	bindSaveWindow(window, {
		saves: [],
		getString: (ref) => String(ref),
		loadWindow: () => fakeWindow(1),
		preview: null,
		layout: LAYOUT_BG2,
		maxParty: 4,
		gameType: "bg2ee",
		getGameVar: () => 0,
		getToken: () => null,
		onSave() {},
		onDelete: async () => true,
	});
	// LAYOUT_BG2.offset[2] is 40: row 0 takes 40–43 and row 1 starts at 44, which is exactly what a
	// six-wide stride got wrong (it filled 44/45 from row 0 — the lane's measured mismatch).
	const portraits = asked.filter((id) => id >= 40 && id < 64);
	assert.deepEqual(portraits.slice(0, 12), [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51]);
	assert.ok(!asked.includes(64), "a four-wide stride never reaches cell 64");
});

test("QuitAfterSave is honoured on any close, Cancel included (GUISAVE.py:308–317)", () => {
	const svc = fakeSvc({ quitAfterSave: 1 });
	const window = openSaveWindow(svc);
	assert.ok(window, "the save window opened");
	// Cancel is the window's own close (no save has happened).
	window.close();
	assert.equal(svc.calls.quit, 1, "Cancel quits the game when the flag is set");
	assert.deepEqual(svc.calls.scripts, ["Start"], "and hands over to the Start script");
	assert.deepEqual(svc.calls.saves, [], "no save was written");
	// The flag is not cleared by this path — GUIOPT.py:446–447 clears it on a plain save.
	assert.equal(svc.dictionary.get("QuitAfterSave"), 1);
});

test("a plain close without the flag stays in the game (GUISAVE.py:315)", () => {
	const svc = fakeSvc({ quitAfterSave: 0 });
	openSaveWindow(svc)?.close();
	assert.equal(svc.calls.quit, 0);
	assert.deepEqual(svc.calls.scripts, []);
});

test("IWD2's sav_version reaches game.version through upstream's `> 0` guard (SVLW56-4)", async () => {
	const svc = fakeSvc({ gameType: "iwd2" });
	const window = openSaveWindow(svc);
	assert.ok(window);
	// Open the confirm dialog from row 0's Save button, type a name, press Save.
	window.getControl(LAYOUT_IWD2.offset[0]).press(0); // ControlAction.Click is 0
	const dialog = svc.loadWindow(1, "GUISAVE");
	const nameField = dialog.getControl(LAYOUT_IWD2.offset[7]);
	nameField.setText("My Save");
	dialog.getControl(LAYOUT_IWD2.offset[10]).press(0);
	await Promise.resolve();
	await Promise.resolve();
	assert.deepEqual(svc.calls.saves, [[null, "My Save"]], "the write reached saveGame");
	assert.equal(svc.game.version, LAYOUT_IWD2.savVersion, "game.version = sav_version (22)");
	assert.equal(LAYOUT_IWD2.savVersion, 22, "versions.h:15");
});

test("a zero sav_version leaves game.version alone (GUIScript.cpp:4349–4351's guard)", async () => {
	const svc = fakeSvc({ gameType: "bg2ee" });
	const window = openSaveWindow(svc);
	window.getControl(LAYOUT_BG2.offset[0]).press(0);
	const dialog = svc.loadWindow(1, "GUISAVE");
	dialog.getControl(LAYOUT_BG2.offset[7]).setText("My Save");
	dialog.getControl(LAYOUT_BG2.offset[10]).press(0);
	await Promise.resolve();
	await Promise.resolve();
	assert.equal(LAYOUT_BG2.savVersion, 0);
	assert.equal(svc.game.version, 2.2, "BG2's version is untouched");
});

test("the PS:T detail window focuses the edit through the window, not the control (SVLW56-1)", () => {
	// The module is driven only as far as the law needs: `openSaveDetailWindow` exists and its
	// source must not ask a Control for `focus()`.
	const source = readFileSync(new URL("pst/GUISAVE.js", SCRIPTS), "utf8");
	const code = source
		.split("\n")
		.filter((line) => !line.trimStart().startsWith("//") && !line.trimStart().startsWith("*"))
		.join("\n");
	assert.doesNotMatch(
		code,
		/\bedit\??\.focus\(\)/u,
		"a Control has no focus(): View_Focus is Window::SetFocused (GUIScript.cpp:2352–2364)",
	);
	assert.match(source, /win\.setFocused\(edit\)/u, "the fix calls the window's own setter");
});

test("an empty save directory is not an error (VFS.h:179; SVLW56-5)", () => {
	const source = readFileSync(
		new URL("../../../packages/engine/src/core/SaveGameIterator.js", import.meta.url),
		"utf8",
	);
	const line = source
		.split("\n")
		.find((text) => text.includes("is empty") && text.includes("Log("));
	assert.ok(line, "the port still says why the scan stopped (rule 12)");
	assert.match(line, /LogLevel\.DEBUG/u, "an empty save directory is the normal state");
	assert.doesNotMatch(line, /ERROR/u);
});

test("the mouse double-click counter is an unsigned char, like the keyboard's (GCI56-1)", async () => {
	// `static unsigned char repeatCount` (EventMgr.cpp:252) wraps at 255, so the 256th press in a row
	// stores 0 and the 257th 1. The keyboard branch learned this in KEY30-3 (r2122); the mouse branch
	// grew without bound, which no shipped content can reach (256 presses inside DCDelay at one
	// pixel) but is the same law.
	const { EventMgr, EventType } = await import("../../../packages/engine/src/core/GUI/EventMgr.js");
	const mgr = new EventMgr({ getMilliseconds: () => 0 });
	assert.equal(mgr.DCDelay, 250, "the default double-click delay");
	const seen = [];
	for (let i = 0; i < 257; i++) {
		const event = {
			type: EventType.MouseDown,
			x: 10,
			y: 10,
			button: 0,
			buttonStates: 1,
			time: i, // 1 ms apart, well inside DCDelay, at the same point
			mod: 0,
			repeats: 1,
		};
		mgr.dispatchEvent(event);
		seen.push(event.repeats);
	}
	assert.deepEqual(seen.slice(0, 3), [1, 2, 3], "the first clicks count up");
	assert.equal(seen[254], 255, "the 255th press is the last one that fits");
	assert.equal(seen[255], 0, "the 256th press wraps the unsigned char to 0");
	assert.equal(seen[256], 1, "and the 257th is 1 again");
});
