// SPDX-License-Identifier: GPL-2.0-or-later
// r2127 — round-34c pins from the thieving audit (grb-tmp/round34/thieving):
// three findings where a C++ *parameter type* narrows a value at the seam and the port did not.
//
// THF34-1 (P2): `GUISTORE.StealPressed` reads the skill with `GemRB.GetPlayerStat (pc,
// IE_PICKPOCKET)` (GUISTORE.py:1591), and that binding reports anything above 0x8000'0000 as
// its signed form (GUIScript.cpp:6133–6136 — `int64_t StatValue`, `static_cast<int32_t>`).
// boot.js's `pickpocket` seam called GetCreatureStat directly, so a pickpocket stat that wraps
// negative (a 0x5C "Pick Pockets Modifier" of −12 on skill 5 ⇒ 0xFFFFFFF9) compared as
// 4 294 967 289 and *stole* where upstream is caught.
//
// THF34-2 (P3): `Highlightable::DetectTrap(int skill, ieDword actorID)` (Highlightable.h:50) —
// the parameter is a signed int, so a stored ieDword whose signed form is negative must not
// reach the `>= 100` cap (Highlightable.cpp:222). The port compared the raw dword, detected
// every trap up to difficulty 100 for a −1 skill, and took a different 2ed arithmetic path.
//
// THF34-3 (P4): `TryBashLock`/`TryPickLock` take `ieWord lockDifficulty`
// (Highlightable.h:56–57), so C++ truncates at the call: 0x10064 is difficulty 100
// (unpickable, Highlightable.cpp:173) and 0x10000 is 0 (a free pick). The port compared the
// untruncated dword. Unreachable in retail content (max door 150, container 101) but the
// parameter type is the law.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GFFlags, Highlightable, IE } from "../src/index.js";
import { getPlayerStat } from "../src/plugins/GUIScript/GUIScript.js";

const noFeature = () => false;

test("THF34-1: GetPlayerStat narrows a wrapped-negative stat to its signed form", () => {
	// GUIScript.cpp:6134 — `> 0x8000'0000`, strictly: exactly INT32_MIN stays unsigned.
	const stat = (value) => ({
		getStat: (id) => (id === IE.IE_PICKPOCKET ? value : 0),
		getBase: (id) => (id === IE.IE_PICKPOCKET ? value : 0),
	});
	assert.equal(getPlayerStat(stat(0xfffffff9), IE.IE_PICKPOCKET, 0, noFeature), -7);
	assert.equal(getPlayerStat(stat(0xffffffff), IE.IE_PICKPOCKET, 0, noFeature), -1);
	assert.equal(getPlayerStat(stat(0x80000001), IE.IE_PICKPOCKET, 0, noFeature), -2147483647);
	assert.equal(
		getPlayerStat(stat(0x80000000), IE.IE_PICKPOCKET, 0, noFeature),
		0x80000000,
		"exactly 0x8000'0000 is not `> 0x8000'0000`",
	);
	// a healthy skill is untouched
	assert.equal(getPlayerStat(stat(100), IE.IE_PICKPOCKET, 0, noFeature), 100);
});

test("THF34-1: boot's pickpocket seam is the ported GetPlayerStat, not the raw stat read", () => {
	// The binding is the only place the narrowing happens (GUIScript.cpp:6134), so the seam
	// must call it. `getCreatureStat` alone (the pre-fix call) skips the cast.
	const src = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const line = src.split("\n").find((l) => l.includes("pickpocket: (pc) =>"));
	assert.ok(line, "the store seam still names a pickpocket reader");
	assert.match(line, /guiGetPlayerStat\(/, "the seam goes through GetPlayerStat's narrowing");
	assert.match(line, /IE\.IE_PICKPOCKET/);
	assert.doesNotMatch(line, /getCreatureStat/);
});

function mkHighlightable(services = {}) {
	const h = new Highlightable();
	h.services = {
		roll: (_d, size) => size, // the paranoid maximum, as in batch63
		game: { getActorByGlobalID: () => mkActor() },
		...services,
	};
	h.Scripts = ["trap"];
	return h;
}

function mkActor(over = {}) {
	return {
		getStat: () => 50,
		getBase: () => 50,
		getAbilityBonus: () => 0,
		getGlobalID: () => 7,
		faceTarget: () => {},
		luckyRoll: (_d, size, add) => size + add,
		getXPLevel: () => 1,
		InParty: 0,
		inventory: { countItems: () => 0, hasItem: () => false, getSlotCount: () => 0 },
		...over,
	};
}

test("THF34-2: a negative `int skill` never reaches DetectTrap's >= 100 cap", () => {
	// 2ed: check = skill/2 + Roll(1, skill/2) — with skill = -1 that is 0 + Roll(1, 0) = 0,
	// so a difficulty-0 trap is NOT detected; the pre-fix raw dword took the 100 cap and
	// check = 50 + 50 = 100 > 0.
	const h = mkHighlightable();
	h.TrapDetectionDiff = 0;
	h.detectTrap(0xffffffff, 7); // -1 as int
	assert.equal(h.TrapDetected, 0, "skill -1 detects nothing");
	// 0xffffff9c = -100: check = -50 + Roll(1, -50) and still no detection
	const h2 = mkHighlightable();
	h2.TrapDetectionDiff = 0;
	h2.detectTrap(0xffffff9c, 7);
	assert.equal(h2.TrapDetected, 0, "skill -100 detects nothing");
	// the 256 sentinel is unchanged: 256 stays 256 (not capped), 3ed check = 256*7
	const h3 = mkHighlightable({ hasFeature: (f) => f === GFFlags.RULES_3ED });
	h3.TrapDetectionDiff = 100;
	h3.detectTrap(256, 7);
	assert.equal(h3.TrapDetected, 1, "256 is the 'sure' sentinel");
});

test("THF34-3: lockDifficulty narrows to ieWord at the entry (0x10064 == 100, 0x10000 == 0)", () => {
	const h = mkHighlightable({ getStrengthBonus: () => 0 });
	// 0x10064 -> 100: TryPickLock's own `== 100` arm refuses before the skill test
	assert.equal(h.tryPickLock(mkActor(), 0x10064, 0, "fail"), false);
	// 0x10000 -> 0: difficulty 0 is a free pick for the skill-50 actor
	assert.equal(h.tryPickLock(mkActor(), 0x10000, 0, "fail"), true);
	// the same narrowing on the bash path: 0x10064 -> 100 always fails, 0x10000 -> 0 passes
	assert.equal(h.tryBashLock(mkActor(), 0x10064, "fail"), false);
	assert.equal(h.tryBashLock(mkActor(), 0x10000, "fail"), true);
	// an in-range difficulty is untouched
	assert.equal(h.tryPickLock(mkActor(), 60, 0, "fail"), false);
});
