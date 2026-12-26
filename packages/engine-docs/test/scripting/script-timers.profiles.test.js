// SPDX-License-Identifier: GPL-2.0-or-later
// Pins packages/engine-docs/mechanics/scripting/script-timers.md § "Profile split": which profiles turn
// `ZERO_TIMER_IS_VALID` on, and what the enum comment actually says.
//
// The page used to claim that the feature matrix's row 71 enables the flag "for iwd, how and
// iwd2" — but that table has no iwd2 column at all (bg1, bg2, iwd, how, bgee, bg2ee, iwdee), and
// the row sets it for iwd and how only. IWD2's `1` comes from `unhardcoded/iwd2/gemrb.ini:160`,
// not from the matrix. It also claimed the enum comment (`includes/globals.h:110`) "names only
// the first two profiles"; the comment reads `how, not bg2, other unknown` — it names *how* and
// *bg2*, and calls every other profile unknown, iwd included.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const ORACLE = new URL("../../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const absent = !existsSync(ORACLE) && "GemRB checkout absent";

const lines = (path) => readFileSync(new URL(path, ORACLE), "utf8").split("\n");

/** The page's eight cites, each as `profile`, `path` and the line the key sits on. */
const PROFILES = [
	["bg1", "unhardcoded/bg1/gemrb.ini", 159, 0],
	["bg2", "unhardcoded/bg2/gemrb.ini", 160, 0],
	["bgee", "unhardcoded/bgee/gemrb.ini", 160, 0],
	["bg2ee", "unhardcoded/bg2ee/gemrb.ini", 160, 0],
	["how", "unhardcoded/how/gemrb.ini", 160, 1],
	["iwd", "unhardcoded/iwd/gemrb.ini", 160, 1],
	["iwd2", "unhardcoded/iwd2/gemrb.ini", 160, 1],
	["pst", "unhardcoded/pst/gemrb.ini", 157, 0],
];

test("three profiles set ZeroTimerIsValid, at the lines the page cites", { skip: absent }, () => {
	const seen = {};
	for (const [profile, path, at, value] of PROFILES) {
		const line = lines(path)[at - 1] ?? "";
		const match = line.match(/^ZeroTimerIsValid = (\d)$/u);
		assert.ok(match, `${path}:${at} is the ZeroTimerIsValid row, got ${JSON.stringify(line)}`);
		assert.equal(Number(match[1]), value, `${profile} at :${at}`);
		seen[profile] = value;
	}
	// Exactly the three IWD-family profiles, and no other: this is the fact the page states.
	assert.deepEqual(
		Object.entries(seen)
			.filter(([, value]) => value === 1)
			.map(([profile]) => profile)
			.sort(),
		["how", "iwd", "iwd2"],
	);
	// Positive control for the sweep: the same read finds a sibling key in the same block.
	assert.match(lines("unhardcoded/iwd/gemrb.ini")[158], /^UpperButtonText = \d$/u);
});

test("the enum comment names how and bg2, not the iwd family", { skip: absent }, () => {
	const globals = lines("includes/globals.h");
	// The row is at :110 (1-based) and carries the comment the page quotes.
	const row = globals[109] ?? "";
	assert.match(row, /ZERO_TIMER_IS_VALID/u, "includes/globals.h:110 is this enum row");
	assert.match(row, /\/\/ how, not bg2, other unknown$/u);
	// What the page got wrong: the comment names neither iwd nor iwd2, so it cannot "name only
	// the first two profiles".
	assert.doesNotMatch(row, /\biwd\b|\biwd2\b/iu);
	// Positive control: the enum line above it is a different feature, so the scan is aligned.
	assert.match(globals[108], /IN_PARTY_ALLOWS_DEAD/u);
});
