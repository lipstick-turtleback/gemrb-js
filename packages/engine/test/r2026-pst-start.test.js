// SPDX-License-Identifier: GPL-2.0-or-later
// r2026 — PST's intro and main menu. `pst/Start.py` is a single START window with three buttons, a
// three-movie intro guarded by one variable, and a modal quit confirmation. It is also the round that
// fixed the version label: upstream passes the fonts.2da *resref* to CreateLabel and the C binding
// resolves it (GUIScript.cpp:2009–2020), which the port's `createWindowLabel` did not do — every
// version label in every pack was being created font-less.

import assert from "node:assert/strict";
import test from "node:test";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction, ControlType } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { Label, LabelFlags } from "../src/core/GUI/Label.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { ModalShadow, Window } from "../src/core/GUI/Window.js";
import { createWindowLabel } from "../src/GUIScripts/GUIClasses.js";
import * as PstStart from "../src/GUIScripts/pst/Start.js";
import * as SharedStart from "../src/GUIScripts/Start.js";
import { addVersionLabel } from "../src/GUIScripts/Start2.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/** The manager seams Window::Close/Focus reach. */
function fakeManager() {
	const calls = [];
	return {
		calls,
		screenSize: () => ({ w: 640, h: 480 }),
		closeWindow: (win) => calls.push(["closeWindow", win.windowId]),
		orderBack: (win) => calls.push(["orderBack", win.windowId]),
		focusWindow: (win) => calls.push(["focusWindow", win.windowId]),
		presentModalWindow: (win) => calls.push(["presentModalWindow", win.windowId]),
	};
}

/** A real START window: `ids` authored, control 0 a TextArea when asked. */
function makeWindow(manager, id, ids, textArea = false) {
	const win = new Window(new Region(0, 0, 640, 480), manager);
	win.windowId = id;
	for (const cid of ids) {
		const control =
			cid === 0 && textArea
				? new TextArea(new Region(0, 0, 300, 80))
				: new Button(new Region(0, 0, 20, 20));
		control.controlId = cid;
		win.addSubview(control);
	}
	return win;
}

/**
 * The facade: START window 0 (the menu) and window 3 (the quit confirmation), a `Main.mus` recorder and
 * the three named effects (`quit`, `loadGame`, `setNextScript`).
 */
function fakeFacade({ skipIntro = 0, version = "GemRB v0.9.4" } = {}) {
	const manager = fakeManager();
	const wins = new Map();
	const made = [];
	const make = (id, ids, textArea = false) => {
		const win = makeWindow(manager, id, ids, textArea);
		wins.set(id, win);
		made.push(id);
		return win;
	};
	make(0, [0, 2, 3]);
	make(3, [0, 1, 2], true);
	const variables = new Map();
	if (skipIntro) variables.set("SkipIntroVideos", skipIntro);
	const loaded = [];
	const calls = [];
	return {
		wins,
		made,
		variables,
		calls,
		manager,
		loaded,
		svc: {
			getVar: (name) => variables.get(name) ?? 0,
			setVar: (name, value) => variables.set(name, value),
			getString: (ref) => `str${ref}`,
			loadWindow: (id) => {
				loaded.push(id);
				return wins.get(id) ?? null;
			},
			playMovie: (ref, flags) => {
				calls.push(["playMovie", ref, flags]);
				return null; // a host with no movie support returns nothing to await
			},
			loadMusicPL: (ref, once) => calls.push(["loadMusicPL", ref, once]),
			quit: () => calls.push(["quit"]),
			setupLoadGame: (save) => calls.push(["loadGame", save]),
			setNextScript: (name) => calls.push(["setNextScript", name]),
			// Start.py:33 reads `GemRB.Version`, which the module does not define (FA-45); the port
			// reads the constant `GUIScript.cpp:13225` publishes.
			GEMRB_VERSION: version,
		},
	};
}

test("pst/Start resolves to PST's module, not the shared one", () => {
	assert.equal(resolveGuiScriptModule("pst", "Start"), PstStart);
	assert.equal(resolveGuiScriptModule("bg2", "Start"), SharedStart);
	assert.notEqual(PstStart, SharedStart);
	assert.equal(typeof PstStart.QuitPress, "function");
	assert.equal(typeof PstStart.NewLifePress, "function");
	assert.equal(typeof PstStart.ResumeLifePress, "function");
});

test("OnLoad plays the three intro movies in order, then sets SkipIntroVideos (Start.py:14–21)", () => {
	const { svc, calls, variables } = fakeFacade();
	PstStart.OnLoad(svc);
	assert.deepEqual(
		calls.filter((c) => c[0] === "playMovie"),
		[
			["playMovie", "BISLOGO", 1],
			["playMovie", "TSRLOGO", 1],
			["playMovie", "OPENING", 1],
		],
		"BISLOGO, TSRLOGO, OPENING — each played once (flag 1)",
	);
	assert.equal(variables.get("SkipIntroVideos"), 1, "the guard is set after the chain (:21)");
});

test("a set SkipIntroVideos skips all three movies (Start.py:16)", () => {
	const { svc, calls, loaded } = fakeFacade({ skipIntro: 1 });
	PstStart.OnLoad(svc);
	assert.equal(calls.filter((c) => c[0] === "playMovie").length, 0, "no movie");
	assert.deepEqual(loaded, [0], "and it goes straight to the START window");
});

test("the START window's three buttons are wired and Quit is the Escape key (Start.py:23–30)", () => {
	const { svc, wins, calls } = fakeFacade({ skipIntro: 1 });
	const window = PstStart.OnLoad(svc);
	assert.equal(window, wins.get(0));

	const exit = window.getControl(3);
	assert.equal(exit.supportsAction(ControlAction.Click), true, "Quit is pressable");
	assert.deepEqual(
		exit.hotKey,
		{ key: GEM_KEY.ESCAPE, mod: 0, global: false },
		"MakeEscape binds ESC on the window",
	);

	// the other two buttons are pressable too, and do their own things
	for (const id of [0, 2]) {
		assert.equal(window.getControl(id).supportsAction(ControlAction.Click), true, `control ${id}`);
	}
	window.getControl(2).performAction(ControlAction.Click);
	assert.deepEqual(calls.at(-1), ["setNextScript", "GUILOAD"], "Resume opens the load window");
});

test("the version label is the authored 640×30 frame on FONTDLG (Start.py:32–34)", () => {
	const { svc } = fakeFacade({ skipIntro: 1, version: "GemRB v0.9.4" });
	const window = PstStart.OnLoad(svc);
	const label = window.getControl(0x0fff0000);
	assert.ok(label, "the label was not created");
	assert.equal(label.ControlType, ControlType.LABEL, "CreateLabel makes a label, not a button");
	assert.deepEqual(
		{ x: label.frame.x, y: label.frame.y, w: label.frame.w, h: label.frame.h },
		{ x: 0, y: 415, w: 640, h: 30 },
		"the authored frame (PST is the only pack with a fixed one)",
	);
	assert.equal(String(label.queryText()), "GemRB v0.9.4", "GemRB.GEMRB_VERSION (FA-45)");
	assert.equal(label.textColor.r, 255);
	assert.equal(label.textColor.g, 255);
	assert.equal(label.textColor.b, 255);
	// Label.SetColor is Control_SetColor (GUIScript.cpp:1239–1241): the white only prints
	// with UseColor, over ColorBlack.
	assert.ok(label.flags & LabelFlags.UseColor, "SetColor sets UseColor");
	assert.equal(label.bgColor.a, 255);
	assert.equal(label.alignment & IE_FONT_SINGLE_LINE, IE_FONT_SINGLE_LINE);
	assert.equal(label.alignment & IE_FONT_ALIGN_CENTER, IE_FONT_ALIGN_CENTER);
});

test("CreateLabel resolves a fonts.2da resref itself (GUIScript.cpp:2009–2020)", () => {
	// The law that made every version label invisible before this round: the font argument is a resref,
	// resolved by the binding, not a Font object the caller has to thunk.
	const manager = fakeManager();
	const window = new Window(new Region(0, 0, 100, 40), manager);
	window.setFonts?.({});
	const label = createWindowLabel(window, 7, 0, 0, 100, 30, "NOSUCHFONT", "x", IE_FONT_SINGLE_LINE);
	assert.ok(label instanceof Label);
	assert.equal(
		label.font,
		null,
		"an unknown resref leaves the label font-less instead of throwing",
	);

	// a Font object still passes through unchanged (callers that already resolved one)
	const font = { name: "fake" };
	const label2 = createWindowLabel(window, 8, 0, 0, 100, 30, font, "y", IE_FONT_SINGLE_LINE);
	assert.equal(label2.font, font);
	// and null stays null
	const label3 = createWindowLabel(window, 9, 0, 0, 100, 30, null, "z", IE_FONT_SINGLE_LINE);
	assert.equal(label3.font, null);
});

test("addVersionLabel passes the REALMS resref, not a facade thunk (Start2.js:22–34)", () => {
	const manager = fakeManager();
	const window = new Window(new Region(0, 0, 640, 480), manager);
	// the facade publishes no getFont at all, which is why the old thunk always yielded null
	addVersionLabel(window, { GEMRB_VERSION: "v" }, 0, 640);
	const label = window.getControl(0x0fff0000);
	assert.ok(label);
	assert.equal(String(label.queryText()), "v");
});

test("the title music is Main.mus and the window takes focus (Start.py:36–38)", () => {
	const { svc, calls, manager } = fakeFacade({ skipIntro: 1 });
	PstStart.OnLoad(svc);
	assert.deepEqual(
		calls.find((c) => c[0] === "loadMusicPL"),
		["loadMusicPL", "Main.mus", undefined],
		"PST's own theme, not the shared Theme.mus",
	);
	assert.deepEqual(
		manager.calls.at(-1),
		["focusWindow", 0],
		"StartWindow.Focus() reached the manager",
	);
});

test("QuitPress opens the modal confirmation with strrefs 20582/23787/23789 (Start.py:41–57)", () => {
	const { svc, wins, calls, manager } = fakeFacade({ skipIntro: 1 });
	const window = PstStart.QuitPress(svc);
	assert.equal(window, wins.get(3), "START window 3");
	assert.equal(window.modalShadow, ModalShadow.Gray, "ShowModal(MODAL_SHADOW_GRAY)");
	assert.equal(String(window.getControl(0).queryText()), "str20582");

	const confirm = window.getControl(1);
	assert.equal(String(confirm.queryText()), "str23787");
	assert.equal(confirm.supportsAction(ControlAction.Click), true);
	confirm.performAction(ControlAction.Click);
	assert.deepEqual(calls.at(-1), ["quit"], "Confirm quits (:48)");

	const cancel = window.getControl(2);
	assert.equal(String(cancel.queryText()), "str23789");
	assert.deepEqual(
		cancel.hotKey,
		{ key: GEM_KEY.ESCAPE, mod: 0, global: false },
		"Cancel is the Escape key",
	);
	cancel.performAction(ControlAction.Click);
	assert.deepEqual(manager.calls.at(-1), ["closeWindow", 3], "Cancel closes the window (:53)");
});

test("NewLifePress and ResumeLifePress both clear PlayMode and pick a script (Start.py:59–70)", () => {
	const { svc, calls, variables } = fakeFacade({ skipIntro: 1 });
	PstStart.NewLifePress(svc);
	assert.equal(variables.get("PlayMode"), 0, "an initial start, not an in-game change (:61)");
	assert.deepEqual(calls.at(-2), ["loadGame", null], "LoadGame(None) — the base game (:62)");
	assert.deepEqual(calls.at(-1), ["setNextScript", "NewLife"], "then the NewLife script (:63)");

	variables.set("PlayMode", 5);
	calls.length = 0;
	PstStart.ResumeLifePress(svc);
	assert.equal(variables.get("PlayMode"), 0, "Resume clears it too (:68)");
	assert.deepEqual(calls, [["setNextScript", "GUILOAD"]], "and opens the load window (:69)");
});
