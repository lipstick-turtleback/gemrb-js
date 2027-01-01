// SPDX-License-Identifier: GPL-2.0-or-later
// r2019 — IWD2's bottom HUD is wired to *its* MessageWindow, not the shared binder.
//
// `iwd2/Game.py` does `import MessageWindow` before `MessageWindow.OnLoad()` (`:9`, `:18`). GemRB
// puts the game's own `GUIScripts` dir first on `sys.path` (`GUIScript.cpp:13253–13266`), so inside
// iwd2/Game.py that name is *iwd2*'s file — the one that loads the whole bottom HUD itself. The
// port had iwd2/Game.js importing the shared module instead, so an IWD2 boot asked for GUIW window
// 12 (bg2's pane, which the host had already mounted) and never built IWD2's own three windows.
// The registry entry is what makes Interface.cpp:752's UpdateControlStatus resolve the same way.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Window } from "../src/core/GUI/Window.js";
import { enterGame } from "../src/GUIScripts/iwd2/Game.js";
import * as Iwd2 from "../src/GUIScripts/iwd2/MessageWindow.js";
import * as Shared from "../src/GUIScripts/MessageWindow.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/**
 * A facade good enough for Game.EnterGame: the three calls before the HUD, then a `loadWindow`
 * that records and answers an empty window (the IWD2 body's own named refusal ends the load).
 */
function fakeSvc({ pack = "GUIW" } = {}) {
	const calls = [];
	const loaded = [];
	const svc = {
		calls,
		loaded,
		gameType: "iwd2",
		game: {
			setPartySize: (n) => calls.push(["setPartySize", n]),
			setProtagonistMode: (m) => calls.push(["setProtagonistMode", m]),
		},
		getVar: (name) => (name === "MaxPartySize" ? 5 : null),
		SetToken: (name, value) => calls.push(["SetToken", name, value]),
		windowPack: () => pack,
		getWindowPack: () => pack,
		getView: () => null,
		// A real Window: both OnLoad bodies alias the view through View::AddAlias.
		loadWindow: (id, p, pos) => {
			loaded.push([id, p, pos]);
			return new Window(new Region(0, 0, 640, 120));
		},
	};
	return svc;
}

test("r2019 the registry resolves IWD2's MessageWindow, and only for IWD2", () => {
	const iwd2 = resolveGuiScriptModule("iwd2", "MessageWindow");
	const bg2 = resolveGuiScriptModule("bg2", "MessageWindow");
	assert.equal(iwd2, Iwd2, "iwd2/MessageWindow.py wins inside an IWD2 mount");
	assert.equal(bg2, Shared, "bg2 keeps the shared binder");
	assert.notEqual(iwd2, bg2, "the IWD2 file is not a variant of the shared one");
	// bg2ee/bgee share bg2's directory, so they share its MessageWindow too (GUIScript.cpp:13253–13261).
	assert.equal(resolveGuiScriptModule("bg2ee", "MessageWindow"), bg2);
	assert.equal(resolveGuiScriptModule("bgee", "MessageWindow"), bg2);
	// The two modules are told apart by what they own: the shared one binds a mounted pane, the
	// IWD2 one builds the HUD (and exposes its state for the host projection).
	assert.equal(typeof Shared.bindMessageWindow, "function");
	assert.equal(iwd2.bindMessageWindow, undefined);
	assert.equal(typeof iwd2.getHudState, "function");
	assert.equal(typeof iwd2.updateControlStatus, "function");
});

test("r2019 EnterGame runs IWD2's OnLoad — windows 0, 1 and 7, never GUIW 12", () => {
	Iwd2.resetIwd2MessageWindow();
	const svc = fakeSvc();
	enterGame(svc);
	// Game.py:14–18 — party size, protagonist mode 2, the mpsave token, then the HUD.
	assert.deepEqual(svc.calls[0], ["setPartySize", 5], 'GetVar("MaxPartySize")');
	assert.deepEqual(svc.calls[1], ["setProtagonistMode", 2], "iwd2/Game.py:16 asks for mode 2");
	assert.deepEqual(svc.calls[2], ["SetToken", "SaveDir", "mpsave"], "GUICommon.py:723–729");
	assert.equal(svc.loaded[0][0], 0, "iwd2/MessageWindow.py:19 loads window 0 first");
	assert.notEqual(svc.loaded[0][0], 12, "the shared binder would ask for bg2's window 12");
});

test("r2019 the shared binder still asks for GUIW 12, so the two paths stay distinguishable", () => {
	// Only the *request* matters here, so the loader answers null and the shared body takes its
	// own named refusal (MessageWindow.py:26 is the load the host's bg2 pane already made).
	const svc = fakeSvc();
	svc.loadWindow = (id, p, pos) => {
		svc.loaded.push([id, p, pos]);
		return null;
	};
	Shared.onLoad(svc);
	assert.deepEqual(
		svc.loaded.map(([id]) => id),
		[12],
		"MessageWindow.py:26 LoadWindow(12, …) — the pane the host mounts for bg2",
	);
});
