// SPDX-License-Identifier: GPL-2.0-or-later
// TranslateStat (docs/engine/mechanics/resources/game-data-tables.md,
// "TranslateStat deviation (shared helper)"): Interface::TranslateStat
// (Interface.cpp:4154-4171) returns a numeric cell through valid_unsignednumber
// (globals.h:186-192/203-209, strtoul base 0 — so hex and octal count), otherwise
// the stats.ids value for the name (case-insensitive), otherwise the `~0` sentinel
// Symbol::GetValue answers for a miss — 0xffffffff, never 0 (0 is IE_HITPOINTS,
// ie_stats.h:217, a real index).
import assert from "node:assert/strict";
import test from "node:test";
import { translateStat } from "../../../packages/engine/src/core/GameData.js";

test("TranslateStat: a numeric cell wins, parsed base-zero", () => {
	assert.equal(translateStat("42"), 42);
	assert.equal(translateStat("0x10a"), 266, "hex prefix (strtoul base 0)");
	assert.equal(translateStat("010"), 8, "octal prefix");
	// Upstream's test is `endpr != string`, so a numeric prefix is enough.
	assert.equal(translateStat("12abc"), 12);
});

test("TranslateStat: a name resolves case-insensitively against ie_stats.h", () => {
	// IE_STR = 36 (ie_stats.h:257); the registry is the compiled stats symbol.
	assert.equal(translateStat("STR"), 36);
	assert.equal(translateStat("str"), 36, "lookup is case-insensitive");
});

test("TranslateStat: an unknown name yields the 0xffffffff sentinel, not 0", () => {
	const miss = translateStat("NONSENSE_STAT_ZZZ");
	assert.equal(miss, 0xffffffff, "Symbol::GetValue's ~0, the value callers test");
	assert.notEqual(miss, 0, "a miss must not collide with IE_HITPOINTS = 0");
});
