// SPDX-License-Identifier: GPL-2.0-or-later
// r1965 — the per-game GUIScript seam, and its first consumer.
//
// GemRB resolves a window by putting the generic `GUIScripts/` directory on `sys.path` and then
// inserting the game's own directory BEFORE it, so a game-specific file wins and everything else
// falls through to the shared one (GUIScript.cpp:13253–13266). Three game types share another
// game's directory: `how` → `iwd`, `bg2ee`/`bgee` → `bg2`. The port mirrors that as
// `GUI_SCRIPT_GAME_DIR` + `resolveGuiScriptModule`, and `iwd2/QuitGame.py` is the first window
// that actually differs from its bg2 namesake.

import assert from "node:assert/strict";
import test from "node:test";
import { GUI_SCRIPT_GAME_DIR } from "../src/data/installations.js";
import {
	resolveGUIScriptFunction,
	resolveGuiScriptModule,
} from "../src/plugins/GUIScript/ScriptModules.js";

/** A facade stub good enough for GUIWORLD.DeathWindowEnd. */
function deathSpy() {
	const calls = [];
	const control = () => ({ setText: (t) => calls.push(["setText", t]), setAction: () => {} });
	const svc = {
		calls,
		playMovie: (name, flag) => calls.push(["playMovie", name, flag]),
		gamePause: (a, b) => calls.push(["gamePause", a, b]),
		loadWindow: (id) => {
			calls.push(["loadWindow", id]);
			return { getControl: control, displayModal: () => calls.push(["displayModal"]) };
		},
		getWindowPack: () => "GUIW",
		getString: (ref) => `str${ref}`,
	};
	return svc;
}

test("r1965 the game directory aliases follow GUIScript.cpp:13253–13261", () => {
	// iwdee (r2275) and pstee (2026-12-14) are port extensions: upstream has no IWD:EE or
	// PST:EE mapping (decisions.md)
	assert.deepEqual(
		{ ...GUI_SCRIPT_GAME_DIR },
		{ how: "iwd", bg2ee: "bg2", bgee: "bg2", iwdee: "bg2", pstee: "pst" },
	);
	// every other game uses a directory named after itself, and the lookup still works
	assert.equal(typeof resolveGuiScriptModule("bg2", "QuitGame").onLoad, "function");
	assert.equal(typeof resolveGuiScriptModule("iwd2", "QuitGame").onLoad, "function");
	// an aliased game that has no override falls through to the generic table, exactly as a
	// missing directory does upstream
	assert.equal(
		resolveGuiScriptModule("bg2ee", "QuitGame"),
		resolveGuiScriptModule("bg2", "QuitGame"),
		"bg2ee shares bg2's scripts",
	);
	assert.equal(
		resolveGuiScriptModule("how", "QuitGame"),
		resolveGuiScriptModule("iwd", "QuitGame"),
		"how shares iwd's scripts",
	);
});

test("r1965 a game-specific window wins over the generic one, and only for that game", () => {
	const bg2Quit = resolveGuiScriptModule("bg2", "QuitGame");
	const iwd2Quit = resolveGuiScriptModule("iwd2", "QuitGame");
	assert.notEqual(iwd2Quit, bg2Quit, "iwd2 has its own QuitGame");
	// the overlay is consulted first: a window that exists only in the overlay still resolves
	const overlay = { test: { Fictional: { onLoad: () => "fictional" } } };
	assert.equal(
		resolveGuiScriptModule("test", "Fictional", overlay).onLoad(),
		"fictional",
		"overlay modules resolve",
	);
	assert.equal(
		resolveGuiScriptModule("test", "QuitGame", overlay),
		bg2Quit,
		"a window missing from the overlay falls back to the generic table",
	);
});

test("r1965 iwd2's QuitGame runs the shared death window instead of bg2's dispatch (QuitGame.py:10–12)", () => {
	const svc = deathSpy();
	resolveGUIScriptFunction("QuitGame", "OnLoad", "iwd2")(svc);
	// iwd2 goes straight to GUIWORLD.DeathWindowEnd: death movie, pause, window 17
	assert.deepEqual(svc.calls[0], ["playMovie", "deathand", 1]);
	assert.deepEqual(svc.calls[1], ["gamePause", 1, 3]);
	assert.deepEqual(svc.calls[2], ["loadWindow", 17]);
	// and it never asks for a next script — that is bg2's job, not iwd2's
	assert.equal(
		svc.calls.some(([name]) => name === "setNextScript"),
		false,
		"iwd2/QuitGame.py has no SetNextScript",
	);
});

test("r1965 bg2's QuitGame keeps its own law (quits, then picks DemoEnd or Start)", () => {
	const calls = [];
	const svc = {
		quitGame: () => calls.push("quitGame"),
		// QuitGame.py:14 — the demo build sets QuitGame3 to -1 and goes to the slides
		getVar: () => -1,
		setNextScript: (name) => calls.push(["setNextScript", name]),
	};
	resolveGUIScriptFunction("QuitGame", "OnLoad", "bg2")(svc);
	assert.deepEqual(calls, ["quitGame", ["setNextScript", "DemoEnd"]], "bg2 quits first");
	// the same call without a game type keeps the historical two-argument resolution (bg2's)
	const calls2 = [];
	resolveGUIScriptFunction(
		"QuitGame",
		"OnLoad",
	)({
		quitGame: () => calls2.push("quitGame"),
		getVar: () => 0,
		setNextScript: (name) => calls2.push(["setNextScript", name]),
	});
	assert.deepEqual(calls2, ["quitGame", ["setNextScript", "Start"]]);
});
