// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-08 — Main.FixRaceTable (W18-S6-08).
//
// Main.py:52–94, run from `Init` for classic BG2 only (GameCheck.IsBG2, :56–58): a ToBEx
// `override/racetext.2da` uses a STRREF column where the EE-era layout has ID/FAVORED_CLASS, so
// upstream renames it to `.tobex` and drops GemRB's own copy in place — twice, so users can
// switch back (`:92`). The check itself is `readline()` twice, then `if "STRREF" in
// table.readline()` (:73–75); a missing file returns, a compatible one is simply replaced.
//
// The port had no `FixRaceTable` at all: boot read `racetext` from the mounted stores, so on a
// ToBEx-modded install the ID/FAVORED_CLASS lookups answered from the wrong columns.

import assert from "node:assert/strict";
import { test } from "node:test";
import { getPlatformFilesystem, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { UNHARDCODED_BG2 } from "../src/data/unhardcoded/index.js";
import { fixRaceTable } from "../src/GUIScripts/FixRaceTable.js";

const GAME_PATH = "/games/bg2";

/** The engine's filesystem contract, in memory: the write side FixRaceTable needs. */
function fakeFilesystem() {
	const files = new Map();
	const unlinked = [];
	return {
		files,
		unlinked,
		writeFileSync(path, bytes) {
			files.set(path, Uint8Array.from(bytes));
			return true;
		},
		unlinkSync(path) {
			unlinked.push(path);
			files.delete(path);
			return true;
		},
	};
}

function latin1(bytes) {
	let text = "";
	for (const byte of bytes) text += String.fromCharCode(byte);
	return text;
}

/** Run one FixRaceTable against a fake host filesystem and its record of what happened. */
function run(overrideText) {
	const filesystem = fakeFilesystem();
	const previous = getPlatformFilesystem();
	setPlatformFilesystem(filesystem);
	const reads = [];
	try {
		const repaired = fixRaceTable({
			getSystemVariable: (index) => (index === 3 ? GAME_PATH : 0), // SV_GAMEPATH
			readTextFile: (path) => {
				reads.push(path);
				return path === `${GAME_PATH}/override/racetext.2da` ? overrideText : null;
			},
		});
		return { repaired, filesystem, reads };
	} finally {
		setPlatformFilesystem(previous);
	}
}

const OVERRIDE = `${GAME_PATH}/override/racetext.2da`;
const TOBEX = `2DA V1.0
-1
            STRREF      NAME
HUMAN       7193        9550
`;

test("W18-S6-08: a TobEx racetext is moved aside and GemRB's copy takes its place (Main.py:79–80, :91–92)", () => {
	const { repaired, filesystem, reads } = run(TOBEX);
	assert.equal(repaired, true);
	assert.deepEqual(reads, [OVERRIDE], "only the override copy is inspected");
	// :79–80 — os.rename (path, path + ".tobex"): the platform contract has no rename, so the bytes
	// are copied to the .tobex name and the original unlinked
	assert.equal(latin1(filesystem.files.get(`${OVERRIDE}.tobex`)), TOBEX, "the mod's file survives");
	assert.deepEqual(filesystem.unlinked, [OVERRIDE], "the bad copy is gone from override/");
	// :91–92 — our own copy, twice
	assert.equal(latin1(filesystem.files.get(OVERRIDE)), UNHARDCODED_BG2["racetext.2da"]);
	assert.equal(latin1(filesystem.files.get(`${OVERRIDE}.gemrb`)), UNHARDCODED_BG2["racetext.2da"]);
	// the replacement carries the layout GemRB's own readers expect: the ID column, no STRREF
	const header = UNHARDCODED_BG2["racetext.2da"].split("\n")[2];
	assert.ok(header.includes("ID"), `column header row — got ${JSON.stringify(header)}`);
	assert.ok(!header.includes("STRREF"), "the TobEx column is gone");
});

test("W18-S6-08: no override file means nothing to repair (Main.py:81–83)", () => {
	const { repaired, filesystem } = run(null);
	assert.equal(repaired, false);
	assert.equal(filesystem.files.size, 0, "no write at all");
	assert.deepEqual(filesystem.unlinked, []);
});

test("W18-S6-08: a compatible copy is replaced but not moved aside (:79, :91)", () => {
	const compatible = `2DA V1.0
-1
            ID          NAME        DESCSTR
HUMAN       1           7193        9550
`;
	const { repaired, filesystem } = run(compatible);
	assert.equal(repaired, true, "the file might also be in a biff, so ours still goes on disk");
	assert.equal(filesystem.files.has(`${OVERRIDE}.tobex`), false, "nothing was renamed");
	assert.deepEqual(filesystem.unlinked, [], "and nothing was removed");
	assert.equal(latin1(filesystem.files.get(OVERRIDE)), UNHARDCODED_BG2["racetext.2da"]);
});

test("W18-S6-08: a refused write leaves the original in place and says so (rule 12)", () => {
	const filesystem = fakeFilesystem();
	filesystem.writeFileSync = () => false;
	const previous = getPlatformFilesystem();
	setPlatformFilesystem(filesystem);
	try {
		const repaired = fixRaceTable({
			getSystemVariable: () => GAME_PATH,
			readTextFile: () => TOBEX,
		});
		assert.equal(repaired, false, "the repair did not land");
		assert.deepEqual(filesystem.unlinked, [], "so the bad copy is still there, not orphaned");
	} finally {
		setPlatformFilesystem(previous);
	}
});

test("W18-S6-08: without SV_GAMEPATH or a read seam the repair refuses instead of guessing", () => {
	const previous = getPlatformFilesystem();
	setPlatformFilesystem(fakeFilesystem());
	try {
		assert.equal(fixRaceTable({ getSystemVariable: () => "", readTextFile: () => TOBEX }), false);
		assert.equal(fixRaceTable({ getSystemVariable: () => GAME_PATH }), false);
	} finally {
		setPlatformFilesystem(previous);
	}
});
