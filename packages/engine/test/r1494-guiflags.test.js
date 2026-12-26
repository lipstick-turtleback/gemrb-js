// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB.GetGUIFlags (GUIScript.cpp:3989–3994) / GemRB.GameSetScreenFlags
// (GUIScript.cpp:3136–3143) over Game::ControlStatus (Game.cpp:1405–1412) — the GS_ screen bits
// the party-AI toggle (MenuWindow.py:290) and the portrait-pane probes
// (CommonWindow.py:14,36) read. Nothing supplied either before r1494, so the AI
// button always read "off" and the portrait-pane flag was never set.
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { aiPress } from "../src/GUIScripts/MenuWindow.js";
import { minimizePortraits } from "../src/GUIScripts/PortraitWindow.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
const GS_PARTY_AI = 1; // GUIDefines.py:180
const GS_PORTRAITPANE = 64; // GUIDefines.py:184

async function booted() {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	return bootEngine({ filesystem, logger: quiet });
}

test("GetGUIFlags reports Game::ControlStatus and GameSetScreenFlags sets its bits", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.getGUIFlags, "function");
	assert.equal(typeof svc.setGUIFlags, "function");
	assert.equal(svc.getGUIFlags(), 0, "a fresh Game has no screen flags (Game.cpp:1405)");

	// GUIScript.cpp:3142 — Game::SetControlStatus(Bits, Operation), boolean result.
	assert.equal(svc.setGUIFlags(GS_PORTRAITPANE, BitOp.OR), true);
	assert.equal(svc.getGUIFlags(), GS_PORTRAITPANE);
	assert.equal(eng.game.controlStatus, GS_PORTRAITPANE, "the Game field is the store");
	assert.equal(svc.setGUIFlags(GS_PARTY_AI, BitOp.OR), true);
	assert.equal(svc.getGUIFlags(), GS_PORTRAITPANE | GS_PARTY_AI);
	// XOR toggles, NAND clears (SetBits' own modes).
	assert.equal(svc.setGUIFlags(GS_PARTY_AI, BitOp.XOR), true);
	assert.equal(svc.getGUIFlags(), GS_PORTRAITPANE);
	assert.equal(svc.setGUIFlags(GS_PORTRAITPANE, BitOp.NAND), true);
	assert.equal(svc.getGUIFlags(), 0);
});

test("the AI toggle and the portrait-pane flag go through the engine binding", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	// MenuWindow.py:277–305 AIPress: refresh (toggle 0) reads the flag, toggle 1 XORs it.
	assert.equal(aiPress(0, svc), 0, "AI starts off");
	assert.equal(svc.getVar("AI"), GS_PARTY_AI, "the button state variable mirrors the flag");
	assert.equal(aiPress(1, svc), GS_PARTY_AI, "the XOR reached Game::ControlStatus");
	assert.equal(eng.game.controlStatus & GS_PARTY_AI, GS_PARTY_AI);
	assert.equal(svc.getVar("AI"), 0);
	assert.equal(aiPress(1, svc), 0, "and toggles back");
	assert.equal(eng.game.controlStatus & GS_PARTY_AI, 0);

	// PortraitWindow.py:253 MinimizePortraits — GS_PORTRAITPANE OR'd in.
	minimizePortraits(svc);
	assert.equal(eng.game.controlStatus & GS_PORTRAITPANE, GS_PORTRAITPANE);
	// A refresh-only press must not touch the flags.
	const before = eng.game.controlStatus;
	aiPress(0, svc);
	assert.equal(eng.game.controlStatus, before);
});
