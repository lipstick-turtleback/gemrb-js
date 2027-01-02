// SPDX-License-Identifier: GPL-2.0-or-later
// HEADCASE-1: one way to write the titles of the pages, in every game.
import assert from "node:assert/strict";
import test from "node:test";
import { titleCase } from "../src/GUIScripts/ChuMeasures.js";

test("a title in full capitals is written as the other titles are", () => {
	for (const game of ["bgee", "bg2ee", "iwdee"]) {
		const svc = { gameType: game };
		assert.equal(titleCase("SKILLS", svc), "Skills", game);
		assert.equal(titleCase("SPELL INFORMATION", svc), "Spell Information", game);
		assert.equal(titleCase("Level Up", svc), "Level Up", game);
		for (const short of ["THAC0", "AC", "HP:"]) assert.equal(titleCase(short, svc), short, game);
		assert.equal(titleCase("", svc), "", game);
	}
});

test("a classic game keeps the letters of its file", () => {
	assert.equal(titleCase("SKILLS", {}), "SKILLS");
});
