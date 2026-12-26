// r2141 — CGR14-4: the biography window's three strings are RELOCATED in BG1:EE's
// dialog.tlk, so the port's `bgee` branches are a **proven** deviation, not a bug.
//
// Oracle: one `GUIRECCommon.py` serves every game, with hardcoded numbers —
// `BioStrRef = 33347` (:318; `bg2/CharGenEnd.py:106`), Clear `IsBG2OrEE ? 34881 : 18622`
// (:345–349), Revert `2240` (:355). A strref is *data*, though, and BG1:EE's own
// `dialog.tlk` moved all three. Measured in both retail installs (`lang/en_US`):
//
//   strref | BG1:EE                                    | BG2:EE
//     2240 | "The entry tax to the city is 6 gold …"     | "revert"
//    24193 | "revert"                                    | a bard's flourish
//    24412 | "clear"                                     | "Huh?"
//    24415 | the biography ("Your history is nearly …")  | "Huh? Ale taste funny …"
//    33347 | "placeholder"                               | the biography
//    34881 | ""                                          | "clear"
//    18622 | an unrelated line                           | "Duty calls, I see."
//
// So the port answers 24415/24412/24193 for `bgee` (`isBGEE` = `gameType === "bgee"`,
// `GameCheck.js:97–99`) and the oracle's numbers everywhere else — which is the only
// mapping that shows real labels in both installs. GemRB itself would print "placeholder"
// as the BG1:EE biography; the deviation is recorded (rule 25) and this test is its proof:
// it fails if either install's data moves.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { defaultBiographyRef } from "../src/GUIScripts/GUIRECCommon.js";

const blob = (name) => gameFolder(`${name}/`);

/** A TLK reader for one install's `lang/en_US/dialog.tlk`, or null when absent. */
async function tlkOf(name) {
	const root = blob(name);
	const file = `${root}lang/en_US/dialog.tlk`;
	if (!existsSync(file)) return null;
	const bytes = new Uint8Array(readFileSync(file));
	const { parseTlkSync } = await import("@gemrb-js/formats/plugins/TLKImporter/TLKImporter.js");
	return parseTlkSync({
		name: "dialog.tlk",
		size: bytes.length,
		readSync: (off, len) => bytes.subarray(off, Math.min(off + len, bytes.length)),
	});
}

test("r2141 the biography ref is the install's own (CGR14-4 deviation, recorded)", () => {
	// the oracle's number for every family, and BG1:EE's relocated one
	assert.equal(defaultBiographyRef({ gameType: "bg2ee" }), 33347, "GUIRECCommon.py:318");
	assert.equal(defaultBiographyRef({ gameType: "pstee" }), 33347);
	assert.equal(defaultBiographyRef({ gameType: "bgee" }), 24415, "BG1:EE moved it");
});

test("r2141 BG2:EE resolves the oracle's three numbers to real labels", async (t) => {
	const tlk = await tlkOf("Baldur's Gate II Enhanced Edition");
	if (!tlk) return t.skip("no BG2:EE install in _blobs_");
	assert.match(tlk.getStringSync(33347), /^Your history is nearly/, "the biography");
	assert.equal(tlk.getStringSync(2240), "revert");
	assert.equal(tlk.getStringSync(34881), "clear");
});

test("r2141 BG1:EE's TLK is where 24415/24412/24193 come from", async (t) => {
	const tlk = await tlkOf("Baldur's Gate Enhanced Edition");
	if (!tlk) return t.skip("no BG1:EE install in _blobs_");
	assert.match(tlk.getStringSync(24415), /^Your history is nearly/, "the biography");
	assert.equal(tlk.getStringSync(24412), "clear");
	assert.equal(tlk.getStringSync(24193), "revert");
	// why the deviation exists at all: the oracle's numbers are not the labels here
	assert.equal(tlk.getStringSync(33347), "placeholder", "GemRB would show this");
});
