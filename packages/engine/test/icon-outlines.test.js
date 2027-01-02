// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ICON_SETS, isPlainIcon, profileFor } from "@gemrb-js/game-profiles";

const PANEL = [
	"STONWEAP",
	"stonshil",
	"STONSPEL",
	"FORM0",
	"FORMB",
	"GUIPFC",
	"GUIHITPT",
	"COLGRAD",
	"CDIAL",
];
const THINGS = ["ISW1H01", "IBAG02", "SPWI101B", "SPPR103A", "SPIN108", "ISTON01", ""];

test("ICONRULE-1: things in their slots have a line in every game, parts of the panel have none in Icewind Dale II", () => {
	for (const game of ["bgee", "bg2ee", "iwdee", "iwd2", "unknown"]) {
		const plain = (name) => isPlainIcon(profileFor(game), name);
		assert.deepEqual(THINGS.filter(plain), [], game);
		assert.deepEqual(PANEL.filter(plain), game === "iwd2" ? PANEL : [], game);
		for (const set of profileFor(game).plainIcons ?? []) assert.ok(ICON_SETS[set], set);
	}
});
