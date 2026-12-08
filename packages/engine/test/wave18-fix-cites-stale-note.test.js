// Wave 18 W18-S2-05 — a note that contradicted itself and the ledger.
//
// The wave-17 S2-02 fix corrected the round number and left the sentence contradictory:
// "W16-S2-01's note that this was unported was stale — the body landed in r1766". If the body
// first appears in r1766, the wave-16 row (filed against the r1763 snapshot) was CORRECT when
// filed, and the archive says exactly "fixed r1766" — so calling it stale told a wave-19 reader
// to distrust a right ledger row.
//
// The law pinned here is a truthfulness invariant, in three parts:
//   * the note says the row was right at the time and landed in r1766, and does not call it stale;
//   * recording it against the archive row, which still says "fixed r1766";
//   * the body it describes is really there — a RULES_3ED area entry gains its MC flags and the
//     EA_EVILCUTOFF, and a BG2 entry gains none of them. That is the block `AREImporter.cpp:1137–1161`
//     names, already behaviourally pinned by r1766-wave16-b2b3.test.js, re-asserted here because
//     the comment's whole claim is "the body landed".
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { Actor, GFFlags, IE } from "../src/index.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";
import { portText } from "./helpers/oracle-cite.js";

const REPO = new URL("../../../", import.meta.url);
const port = () => portText("plugins/AREImporter/AREImporter.js");

/** The four lines of the note above the RULES_3ED block. */
function note() {
	const lines = port().split("\n");
	const start = lines.findIndex((line) => line.includes("W16-S2-01 filed this block"));
	assert.ok(start > 0, "the note is still there");
	return lines.slice(start, start + 4).join("\n");
}

function areaWith(flags, features) {
	return importArea(
		{
			name: "AR6104",
			header: { origAreaDifficulty: 0 },
			entities: {
				actors: [{ creResRef: "CRE", pos: { x: 10, y: 10 }, orientation: 0, name: "", flags }],
				entrances: [],
			},
		},
		{
			game: { getPartySize: () => 1, getTotalPartyLevel: () => 1, masterArea: () => null },
			gameData: { getCreature: () => new Actor({}) },
			hasFeature: (feature) => features.includes(feature),
		},
	);
}

test("the note says the wave-16 row was right, landed in r1766, and is not called stale", () => {
	const text = note();
	assert.match(text, /r1763/, "it names the snapshot the row was filed against");
	assert.match(
		text,
		/was right at\s*\n?\/\/\s*the time|was right at/,
		"it says the row was correct",
	);
	assert.match(text, /r1766/, "it names the commit that landed the block");
	assert.doesNotMatch(
		text,
		/was stale/i,
		"calling a correct row stale is the contradiction this row removed",
	);
});

test("the archive row still says the same thing: fixed r1766", () => {
	const archive = readFileSync(new URL("docs/engine/found-issues-archive.md", REPO), "utf8");
	const row = archive.split("\n").find((line) => line.startsWith("| W16-S2-01 "));
	assert.ok(row, "the archive still carries W16-S2-01");
	assert.match(row, /fixed r1766/, "the note and the ledger agree on the round");
});

test("the body the note describes is ported: RULES_3ED entries get their MC flags (:1139–1147)", () => {
	const mc = (actor) => actor.BaseStats[IE.IE_MC_FLAGS] ?? 0;
	// AF_SEEN_PARTY | AF_INVULNERABLE | AF_ENABLED on the one entry: all four limbs fire.
	const [actor] = areaWith(2 | 4 | 8, [GFFlags.RULES_3ED]).actors;
	assert.ok(mc(actor) & IE.MC_SEENPARTY, "AF_SEEN_PARTY sets MC_SEENPARTY (:1139–1141)");
	assert.ok(mc(actor) & IE.MC_INVULNERABLE, "AF_INVULNERABLE (:1142–1144)");
	assert.equal(actor.BaseStats[IE.IE_EA], IE.EA_EVILCUTOFF, ":1146");
	assert.ok(mc(actor) & IE.MC_ENABLED, ":1147");
});

test("and outside RULES_3ED none of it applies (:1138)", () => {
	const [bg] = areaWith(2 | 4 | 8, []).actors;
	assert.equal((bg.BaseStats[IE.IE_MC_FLAGS] ?? 0) & IE.MC_SEENPARTY, 0);
	assert.equal((bg.BaseStats[IE.IE_MC_FLAGS] ?? 0) & IE.MC_ENABLED, 0);
	assert.notEqual(bg.BaseStats[IE.IE_EA], IE.EA_EVILCUTOFF);
});
