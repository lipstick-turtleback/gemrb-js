// SPDX-License-Identifier: GPL-2.0-or-later
// The three GUIScript audio/reputation bindings the chapter text screen needs
// (TextScreen.py:24,91,167) — GameGetReputation, HardEndPL and UpdateVolume — now
// live in boot's GUI-script service instead of being supplied by nobody.
import assert from "node:assert/strict";
import test from "node:test";
import { getAmbientManager, getMusicLoop, getMusicMgr } from "@gemrb-js/engine";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { setAmbientManager, setMusicLoop, setMusicMgr } from "../src/core/Interface.js";
import { findTextRow } from "../src/GUIScripts/TextScreen.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

async function booted() {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	return bootEngine({ filesystem, logger: quiet });
}

test("GameGetReputation reports the party value, scaled by ten", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.gameGetReputation, "function");
	// Game.h:238–261 — Game::Reputation is the display value ×10.
	eng.game.reputation = 120;
	assert.equal(svc.gameGetReputation(), 120);
	eng.game.reputation = 30;
	assert.equal(svc.gameGetReputation(), 30);
	// It is a live read, not a snapshot.
	eng.game.reputation = 0;
	assert.equal(svc.gameGetReputation(), 0);
});

test("HardEndPL ends the playlist of the installed music manager", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.hardEndPL, "function");
	const calls = [];
	const previous = getMusicMgr();
	try {
		// A headless boot has no music plugin: the call is logged, not thrown.
		setMusicMgr(null);
		assert.equal(svc.hardEndPL(), undefined);
		setMusicMgr({ hardEnd: () => calls.push("hardEnd") });
		svc.hardEndPL();
		assert.deepEqual(calls, ["hardEnd"], "GUIScript.cpp:3862–3867 MusicMgr::HardEnd");
	} finally {
		setMusicMgr(previous);
	}
});

test("UpdateVolume routes type 1 to the music loop and type 2 to the ambients", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.updateVolume, "function");
	const calls = [];
	const previousLoop = getMusicLoop();
	const previousAmbient = getAmbientManager();
	try {
		setMusicLoop({ updateVolume: () => calls.push("music") });
		setAmbientManager({ updateVolume: () => calls.push("ambient") });
		svc.updateVolume(1);
		assert.deepEqual(calls, ["music"], "type 1 = music only");
		calls.length = 0;
		svc.updateVolume(2);
		assert.deepEqual(calls, ["ambient"], "type 2 = ambients only");
		calls.length = 0;
		svc.updateVolume(3);
		assert.deepEqual(calls, ["music", "ambient"], "type 3 = both");
		calls.length = 0;
		svc.updateVolume();
		assert.deepEqual(calls, ["music", "ambient"], "the default type is 3 (:7966)");
		calls.length = 0;
		svc.updateVolume(0);
		assert.deepEqual(calls, [], "nothing for type 0");
		// A missing store is not an error (movies/audio are skipped when headless).
		setMusicLoop(null);
		setAmbientManager(null);
		assert.equal(svc.updateVolume(3), undefined);
	} finally {
		setMusicLoop(previousLoop);
		setAmbientManager(previousAmbient);
	}
});

test("FindTextRow reads the boot GameGetReputation for its reputation branch", async () => {
	const eng = await booted();
	const svc = eng.guiScriptSvc();
	// TextScreen.py:18–28 — DEFAULT unless its second cell is -1.
	const table = {
		getRowIndex: (name) => ({ DEFAULT: 0, GOOD_REPUTATION: 1, BAD_REPUTATION: 2 })[name] ?? -1,
		queryField: (row, col) => (col === 1 && row === 0 ? "-1" : "0"),
	};
	eng.game.reputation = 100;
	assert.equal(findTextRow(svc, table), 1, "reputation 100 → GOOD_REPUTATION");
	eng.game.reputation = 99;
	assert.equal(findTextRow(svc, table), 2, "below 100 → BAD_REPUTATION");
});
