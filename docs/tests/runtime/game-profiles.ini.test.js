// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/runtime/game-profiles.md §"Profile, script and table selection" — the
// low-priority column's ini census.
//
// The page states three counts over the vendored `gemrb.ini` sets: classic IWD's differs from
// bg2's in 49 of the 112 keys both files name, HoW's in 49 of its own 111 (the union difference
// is 50, because bg2 has one key how lacks), and HoW's differs from IWD's in five values while
// iwd carries one key how omits. The counts are taken through the engine's own INI reader
// (`loadGemRBINI` → `parseIni`, `INIImporter.cpp:12–58`), so a section the reader drops or a key
// it folds cannot inflate them — a plain text diff of the two files counts 51 differing LINES
// (49 keys + one comment + one blank), which is the number this pin replaced.
//
// Oracle: `_blobs_/gemrb-master/gemrb/unhardcoded/{iwd,bg2,how}/gemrb.ini`; the mount that makes
// these the files a classic IWD or HoW game reads is `Interface.cpp:395`
// (`unhardcoded/<GameType>`, above `unhardcoded/shared`).
import assert from "node:assert/strict";
import test from "node:test";
import { loadGemRBINI } from "../../../packages/engine/src/boot.js";

const quiet = { message() {}, warning() {}, error() {} };

/** The reader's own view of a set: key → value, in file order. */
function keysOf(gameType) {
	const map = new Map();
	for (const group of loadGemRBINI(gameType, quiet).tags)
		for (const [key, value] of group.kvMap) map.set(key, value);
	return map;
}

/** Keys whose values differ, plus keys only one side has. */
function differing(a, b) {
	const keys = new Set([...a.keys(), ...b.keys()]);
	return [...keys].filter((key) => a.get(key) !== b.get(key)).sort();
}

const iwd = keysOf("iwd");
const bg2 = keysOf("bg2");
const how = keysOf("how");

test("classic IWD's ini: 49 of the 112 keys it and bg2 both name differ", () => {
	assert.equal(iwd.size, 112);
	assert.equal(bg2.size, 112);
	assert.deepEqual(
		[...iwd.keys()].sort(),
		[...bg2.keys()].sort(),
		"the two files name the same keys, so the count is over one set",
	);
	assert.equal(
		differing(iwd, bg2).length,
		49,
		"49 keys — not the 51 differing lines a text diff of the two files reports",
	);
	// The named values, with the line each one sits on in both files.
	assert.deepEqual(
		["INIConfig", "StepTime", "MaxFXOpcode", "TextScreenSpeed", "HasEXPTABLE", "HasSongList"].map(
			(key) => [key, iwd.get(key), bg2.get(key)],
		),
		[
			["INIConfig", "icewind.ini", "baldur.ini"], // :53 in both
			["StepTime", "637", "566"], // :61
			["MaxFXOpcode", "265", "317 ; 297 without tob"], // :64 (bg2 keeps its inline note)
			["TextScreenSpeed", "100", "175"], // :67
			["HasEXPTABLE", "1", "0"], // :105
			["HasSongList", "0", "1"], // :114
		],
	);
});

test("HoW's ini: 49 of its own 111 keys differ from bg2's, five values from IWD's", () => {
	assert.equal(how.size, 111);
	const vsBg2 = differing(how, bg2);
	assert.equal(
		vsBg2.filter((key) => how.has(key)).length,
		49,
		"49 of how's own 111 keys differ from bg2's",
	);
	assert.deepEqual(
		vsBg2.filter((key) => !how.has(key)),
		["DamageInnocentRep"],
		"the 50th union difference is a key bg2 has and how lacks",
	);
	const vsIwd = differing(how, iwd);
	assert.deepEqual(
		vsIwd.filter((key) => how.has(key) && iwd.has(key)),
		["HasSpecificDamageBonus", "MaxFXOpcode", "MovieFont", "SelectiveMagicRes", "WindowTitle"],
		"the five values how changes against iwd (:43, :64, :70, :116, :148)",
	);
	assert.deepEqual(
		vsIwd.filter((key) => !how.has(key)),
		["DamageInnocentRep"],
		"and iwd's extra key (:161), which how's file omits",
	);
	assert.equal(iwd.get("DamageInnocentRep"), "1");
});
