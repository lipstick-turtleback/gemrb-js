// r1916 — `OpenLevelUpWindow`'s game-family branches (LevelUp.py:65–70, 185–199, 262–267).
// Upstream guards the 125 info button, the "Character Generation" delete and the news area on
// `IsBG2 () or IsAnyEE ()`, and has a third family (BG1/IWD1) for the AC/HP labels. The port had
// the info button and the title delete unconditional and only ever wrote the BG2/EE area (110),
// never the non-EE one (42) — and never wired the BG1/IWD1 labels at all.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { levelUpChrome } from "../src/GUIScripts/LevelUp.js";

test("the info button and the title delete are BG2/EE only (:65–70)", () => {
	for (const gameType of ["bg2", "bg2ee"]) {
		assert.equal(levelUpChrome({ gameType }).info, true, gameType);
		assert.equal(levelUpChrome({ gameType }).hideCharGenTitle, true, gameType);
	}
	for (const gameType of ["bg1", "iwd", "how", "iwd2", "pst"]) {
		assert.equal(levelUpChrome({ gameType }).info, false, `${gameType} has no 125 info button`);
		assert.equal(levelUpChrome({ gameType }).hideCharGenTitle, false, gameType);
	}
});

test("the text area is 110 on BG2/EE and 42 elsewhere (:262–267)", () => {
	assert.equal(levelUpChrome({ gameType: "bg2ee" }).textArea, 110);
	assert.equal(levelUpChrome({ gameType: "bg2" }).textArea, 110);
	assert.equal(levelUpChrome({ gameType: "bg1" }).textArea, 42);
	assert.equal(levelUpChrome({ gameType: "iwd" }).textArea, 42);
	assert.equal(levelUpChrome({ gameType: "pst" }).textArea, 42);
});

test("the AC/HP labels are the third family: BG1 and IWD1 only (:185–199)", () => {
	assert.equal(levelUpChrome({ gameType: "bg1" }).statLabels, true);
	assert.equal(levelUpChrome({ gameType: "iwd" }).statLabels, true);
	assert.equal(levelUpChrome({ gameType: "how" }).statLabels, true, "HOW shares IWD1");
	for (const gameType of ["bg2", "bg2ee", "iwd2", "pst"]) {
		assert.equal(levelUpChrome({ gameType }).statLabels, false, gameType);
	}
});

test("ee is exactly IsBG2 () or IsAnyEE () — the same pair the profs setup uses", () => {
	assert.equal(levelUpChrome({ gameType: "bg2" }).ee, true, "classic BG2 is 'ee' here");
	assert.equal(levelUpChrome({ gameType: "bg2ee" }).ee, true);
	assert.equal(levelUpChrome({ gameType: "bg1" }).ee, false, "BG1 is not IsAnyEE");
	assert.equal(levelUpChrome({}).ee, false, "no game type ⇒ neither family");
});
