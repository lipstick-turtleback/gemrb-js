// StartSong's three core-> seams, the music list they read, and the DI bag that dropped one of them.
// SPDX-License-Identifier: GPL-2.0-or-later
//
//	// Actions.cpp:1861–1878
//	const ieVariable& poi = core->GetMusicPlaylist(parameters->int0Parameter);
//	if (IsStar(poi)) return;
//	bool force = parameters->int1Parameter == 1;
//	int ret = core->GetMusicMgr()->SwitchPlayList(poi, force);
//	if (ret) core->DisableMusicPlaylist(parameters->int0Parameter);
//
// and the list behind those calls (Interface.cpp:1110–1119):
//
//	if (HasFeature(HAS_SONGLIST)) ret = ReadMusicTable("songlist", 1);
//	else                          ret = ReadMusicTable("music", 0);
//
// Three separate defects hid behind the same dead action:
//   * the list was only read inside `if (audioBackend)`, so a headless boot had an empty
//     musiclist and every song index resolved to "*" (GetMusicPlaylist, Interface.cpp:981–985);
//   * GetMusicPlaylist/DisableMusicPlaylist were never handed to the script runtime;
//   * SwitchPlayList *was* handed over but the ScriptRuntime constructor copied only the
//     parameters it declared, silently dropping every other option — so it never arrived;
//   * and the IsStar guard compared `poi === "*"` while the ported `isStar` is `poi[0] === '*'`
//     (row 0 of the demo's songlist is "****"), so a starred row became a playlist name.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isStar } from "@gemrb-js/formats/core/ie_types.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { ScriptRuntime } from "../src/core/GameScript/GameScript.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([n, f]) => [n, f]));

function runtime({ playlist = "CDAY1.MUS", switchResult = 1 } = {}) {
	const calls = [];
	return {
		getMusicPlaylist: (idx) => {
			calls.push(["playlist", idx]);
			return playlist;
		},
		switchPlayList: (poi, force) => {
			calls.push(["switch", poi, force]);
			return switchResult;
		},
		disableMusicPlaylist: (idx) => calls.push(["disable", idx]),
		_calls: calls,
	};
}

const action = (extra = {}) => ({
	int0Parameter: 2,
	int1Parameter: 0,
	string0Parameter: "",
	...extra,
});

test("StartSong switches the playlist and disables it when the manager reports a hit (Actions.cpp:1861–1878)", () => {
	const r = runtime();
	handlers.startsong({}, action({ int0Parameter: 2, int1Parameter: 1 }), r);
	assert.deepEqual(r._calls, [
		["playlist", 2],
		["switch", "CDAY1.MUS", true], // int1 == 1 forces
		["disable", 2],
	]);
});

test("a non-forcing StartSong schedules instead (force == false)", () => {
	const r = runtime({ switchResult: 0 });
	handlers.startsong({}, action({ int0Parameter: 5, int1Parameter: 2 }), r);
	assert.deepEqual(r._calls, [
		["playlist", 5],
		["switch", "CDAY1.MUS", false],
	]);
});

test("a starred playlist is skipped with IsStar, not string equality (:1866)", () => {
	for (const star of ["*", "****"]) {
		const r = runtime({ playlist: star });
		handlers.startsong({}, action({ int0Parameter: 0 }), r);
		assert.deepEqual(r._calls, [["playlist", 0]], `"${star}" is IsStar → no switch`);
	}
	assert.equal(isStar("****"), true, "the engine helper is the one upstream uses");
});

// --- the DI bag keeps everything it is given ------------------------------------------

test("ScriptRuntime keeps options it does not declare (core-> surface)", () => {
	const rt = new ScriptRuntime({ variables: { game: {} }, somethingUndeclared: () => 42 });
	assert.equal(typeof rt.somethingUndeclared, "function", "an undeclared option must not vanish");
	assert.equal(rt.somethingUndeclared(), 42);
});

const skip =
	process.env.GRB_TEST_DATA === "1"
		? false
		: "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

test("a booted engine has a loaded music list and the StartSong seams", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = gameFolder("bg2-demo/game/");
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const rt = eng.scriptRuntime;
	assert.equal(typeof rt.getMusicPlaylist, "function");
	assert.equal(typeof rt.disableMusicPlaylist, "function");
	assert.equal(typeof rt.switchPlayList, "function", "the option the ctor used to drop");
	// the demo's songlist.2da is now read during boot, so the indices name real playlists
	assert.equal(rt.getMusicPlaylist(1), "CDAY1.MUS");
	assert.ok(!isStar(rt.getMusicPlaylist(1)));
	assert.equal(isStar(rt.getMusicPlaylist(0)), true, "row 0 is the starred '****' entry");

	// structural guard: every runtimeOptions key boot passes must exist on the runtime, so a
	// constructor that forgets to copy one can never make an action silently dead again.
	const bootSource = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const start = bootSource.indexOf("runtimeOptions: {");
	const open = bootSource.indexOf("{", start);
	let depth = 0;
	let end = open;
	for (let i = open; i < bootSource.length; i++) {
		if (bootSource[i] === "{") depth++;
		else if (bootSource[i] === "}") {
			depth--;
			if (!depth) {
				end = i;
				break;
			}
		}
	}
	const literal = bootSource.slice(open + 1, end);
	const keys = new Set();
	for (const m of literal.matchAll(/^\t{4}([A-Za-z_$][\w$]*)\s*[:(]/gm)) keys.add(m[1]);
	for (const m of literal.matchAll(/^\t{4}([A-Za-z_$][\w$]*),\s*$/gm)) keys.add(m[1]);
	assert.ok(keys.size >= 10, `parsed ${keys.size} runtimeOptions keys`);
	const dropped = [...keys].filter((k) => rt[k] === undefined);
	assert.deepEqual(dropped, [], "no runtimeOptions key may be dropped by the constructor");
});
