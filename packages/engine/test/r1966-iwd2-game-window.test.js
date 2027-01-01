// SPDX-License-Identifier: GPL-2.0-or-later
// r1966 — GUICommon.SetSaveDir and iwd2's Game window (the second entry in the per-game table).
//
// `iwd2/Game.py` shares its filename with bg2's script and differs in three laws: protagonist mode
// 2 instead of 1, a `SaveDir` token set before the message window, and an expansion upgrade straight
// to 3 (no ToB step). `GUICommon.SetSaveDir` is the shared module's own function (GUICommon.py:723–729)
// and is ported here because iwd2's EnterGame calls it.

import assert from "node:assert/strict";
import test from "node:test";
import { isBG1, isIWD1, isIWD2 } from "../src/GUIScripts/GameCheck.js";
import { setSaveDir } from "../src/GUIScripts/GUICommon.js";
import { enterGame, gameExpansion } from "../src/GUIScripts/iwd2/Game.js";
import {
	resolveGUIScriptFunction,
	resolveGuiScriptModule,
} from "../src/plugins/GUIScript/ScriptModules.js";

/** A facade whose game type is fixed, recording the tokens it is given. */
function saveDirSpy(gameType, playMode = 0) {
	const tokens = [];
	return {
		tokens,
		gameType,
		SetToken: (name, value) => tokens.push([name, value]),
		getVar: (name) => (name === "PlayMode" ? playMode : 0),
	};
}

/** The facade EnterGame needs: a game, tokens, and a loadWindow that reports "no window". */
function enterSpy() {
	const calls = [];
	return {
		calls,
		gameType: "iwd2",
		game: {
			setPartySize: (n) => calls.push(["setPartySize", n]),
			setProtagonistMode: (m) => calls.push(["setProtagonistMode", m]),
		},
		SetToken: (name, value) => calls.push(["SetToken", name, value]),
		getVar: (name) => (name === "MaxPartySize" ? 6 : 0),
		getWindowPack: () => "GUIW",
		// The IWD2 HUD reads `windowPack` (boot's facade publishes both spellings).
		windowPack: () => "GUIW",
		loadWindow: (...args) => {
			calls.push(["loadWindow", ...args]);
			return null;
		},
	};
}

test("r1966 SetSaveDir: both IWD games always save to mpsave (GUICommon.py:723–729)", () => {
	for (const gameType of ["iwd", "iwd2"]) {
		const svc = saveDirSpy(gameType);
		assert.equal(isIWD1(svc) || isIWD2(svc), true, `${gameType} is an IWD game`);
		setSaveDir(svc);
		assert.deepEqual(svc.tokens, [["SaveDir", "mpsave"]], `${gameType} → mpsave`);
	}
	// BG1 keeps its own directory unless it is in multiplayer play mode
	const bg1 = saveDirSpy("bg1", 0);
	assert.equal(isBG1(bg1), true);
	setSaveDir(bg1);
	assert.deepEqual(bg1.tokens, [["SaveDir", "save"]], "BG1 single player → save");
	const bg1Multi = saveDirSpy("bg1", 1);
	setSaveDir(bg1Multi);
	assert.deepEqual(bg1Multi.tokens, [["SaveDir", "mpsave"]], "BG1 multiplayer → mpsave");
	// everything else, BG2:EE included
	const bg2ee = saveDirSpy("bg2ee");
	setSaveDir(bg2ee);
	assert.deepEqual(bg2ee.tokens, [["SaveDir", "save"]]);
});

test("r1966 iwd2's EnterGame asks for protagonist mode 2 (Game.py:13–20)", () => {
	const svc = enterSpy();
	enterGame(svc);
	assert.deepEqual(svc.calls[0], ["setPartySize", 6], "GameCheck's MaxPartySize");
	assert.deepEqual(svc.calls[1], ["setProtagonistMode", 2], "iwd2, where bg2 passes 1");
	assert.deepEqual(
		svc.calls[2],
		["SetToken", "SaveDir", "mpsave"],
		"SetSaveDir runs before the pane",
	);
	// iwd2/MessageWindow.OnLoad loads the *options pane* first (MessageWindow.py:19), not bg2's
	// window 12: the game's own dir wins the `import MessageWindow` (GUIScript.cpp:13253–13266,
	// rewired in r2019). Position: Bottom(8) | Hmid(4) | Vc(2) (Window.h position bits).
	assert.deepEqual(svc.calls[3], ["loadWindow", 0, "GUIW", 8 | 4 | 2], "iwd2 MessageWindow.OnLoad");
});

test("r1966 iwd2's GameExpansion upgrades straight to 3 (Game.py:22–25)", () => {
	const seen = [];
	gameExpansion({ gameSetExpansion: (n) => seen.push(n) });
	assert.deepEqual(seen, [3], "one expansion step, no ToB chain");
});

test("r1966 the iwd2 Game window resolves for iwd2 only, and bg2 keeps its own", () => {
	const iwd2Enter = resolveGUIScriptFunction("Game", "EnterGame", "iwd2");
	const bg2Enter = resolveGUIScriptFunction("Game", "EnterGame", "bg2");
	assert.equal(typeof iwd2Enter, "function");
	assert.equal(typeof bg2Enter, "function");
	assert.notEqual(iwd2Enter, bg2Enter, "two scripts, one name");
	// bg2's EnterGame is gated on being a BG2-family game; on an iwd2 facade it must do nothing
	const svc = enterSpy();
	bg2Enter(svc);
	assert.deepEqual(svc.calls, [], "bg2's EnterGame refuses an iwd2 mount");
	// and the iwd2 one is the module the overlay names
	assert.equal(resolveGuiScriptModule("iwd2", "Game").enterGame, iwd2Enter);
});
