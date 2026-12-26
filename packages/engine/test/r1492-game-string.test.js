// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB.GetGameString (GUIScript.cpp:275–297) — the three Game resrefs the GUI
// scripts read by index. Pinned at the binding and through boot's GUI-script
// service, which is the only place the live Game is available to the scripts.
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { getGameString } from "../src/plugins/GUIScript/GUIScript.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
const STR_LOADMOS = 0; // GUIDefines.py:310
const STR_AREANAME = 1; // GUIDefines.py:311
const STR_TEXTSCREEN = 2; // GUIDefines.py:312

test("GetGameString reads LoadMos / CurrentArea / TextScreen as lowercase resrefs", () => {
	const game = { loadMos: "GTRSK002", currentArea: "AR0601", textScreen: "DRMTXT2" };
	assert.equal(getGameString(STR_LOADMOS, game), "gtrsk002");
	assert.equal(getGameString(STR_AREANAME, game), "ar0601");
	assert.equal(getGameString(STR_TEXTSCREEN, game), "drmtxt2");
	// ResRef semantics (:288–295 through PyString_FromResRef): 8 chars, lowercase.
	const long = { loadMos: "ABCDEFGHIJ", currentArea: "AR0601XX", textScreen: "" };
	assert.equal(getGameString(STR_LOADMOS, long), "abcdefgh");
	assert.equal(getGameString(STR_AREANAME, long), "ar0601xx");
	assert.equal(getGameString(STR_TEXTSCREEN, long), "");
	// No game at all answers "" (:283–285), not None.
	assert.equal(getGameString(STR_LOADMOS, null), "");
	assert.equal(getGameString(STR_AREANAME, undefined), "");
	// An index outside the list is None (:296) — the scripts' `?? ""` reads it as
	// Python's falsy None, so LoadScreen's authored-picture branch stays a miss.
	assert.equal(getGameString(3, game), null, "unhandled member of family 0");
	assert.equal(getGameString(0x10, game), null, "no other family exists");
	assert.equal(getGameString(-1, game), null);
});

test("boot's GUI-script service exposes GetGameString over the live Game", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.getGameString, "function");
	// The same Game object boot returned: LeaveAreaLUA writes loadMos on it
	// (Actions.cpp:3204), Game::StartDream writes textScreen (Game.cpp:1720) and
	// Game::SetArea writes currentArea (Game.cpp:1170).
	eng.game.loadMos = "GTRSK003";
	eng.game.currentArea = "AR0601";
	eng.game.textScreen = "DRMTXT1";
	assert.equal(svc.getGameString(STR_LOADMOS), "gtrsk003");
	assert.equal(svc.getGameString(STR_AREANAME), "ar0601");
	assert.equal(svc.getGameString(STR_TEXTSCREEN), "drmtxt1");
	eng.game.loadMos = "";
	assert.equal(svc.getGameString(STR_LOADMOS), "", "an unset LoadMos stays empty");
	assert.equal(svc.getGameString(9), null);
	// The binding is not a second store: a fresh read follows the Game field.
	eng.game.currentArea = "AR0602";
	assert.equal(eng.guiScriptSvc().getGameString(STR_AREANAME), "ar0602");
});
