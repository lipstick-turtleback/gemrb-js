// verify-status-core.test.js — pins the marker grammar that feeds the verification report
// (AGENTS.md rule 7: the report is the single source of truth, so its input may not over- or
// under-count). The r1827 case: a marker may name several tests and carry a trailing note.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { countMarkers, namedTests } from "./verify-status-core.mjs";

const only =
	(...files) =>
	(p) =>
		files.includes(p);

test("namedTests extracts every test path a marker lists (r1827)", () => {
	assert.deepEqual(namedTests("game-banter.test.js, r1569-game-banter-branches.test.js"), [
		"game-banter.test.js",
		"r1569-game-banter-branches.test.js",
	]);
	// a trailing note after the path is prose, not part of the name
	assert.deepEqual(
		namedTests("r1549-actor-kit-cluster.test.js; empty-clab ERROR log restored per rule 12"),
		["r1549-actor-kit-cluster.test.js"],
	);
	// nested paths survive, and duplicates collapse
	assert.deepEqual(namedTests("helpers/x.test.js helpers/x.test.js"), ["helpers/x.test.js"]);
	assert.deepEqual(namedTests("host blit"), [], "prose names no test");
	assert.deepEqual(namedTests(""), []);
});

test("a marker counts only when every file it names exists (r1827)", () => {
	const both = "verified, unit-tested (a.test.js, b.test.js)";
	assert.equal(countMarkers(both, only("a.test.js", "b.test.js")).verified, 1);
	const oneMissing = countMarkers(both, only("a.test.js"));
	assert.equal(oneMissing.verified, 0, "one missing half is still a false record");
	assert.deepEqual(oneMissing.unpinned, [{ named: "b.test.js" }], "and the report names it");

	// the note form and the wrapped spelling keep working
	assert.equal(
		countMarkers("verified, unit-tested (a.test.js; note per rule 12)", only("a.test.js")).verified,
		1,
	);
	assert.equal(
		countMarkers(
			"verified,   \n * unit-tested (test/a.test.js)",
			(p) => p.replace(/^test\//, "") === "a.test.js",
		).verified,
		1,
	);
	// no file named at all stays unpinned, with the prose kept so the report says what is wrong
	assert.deepEqual(countMarkers("verified, unit-tested (host blit)", () => true).unpinned, [
		{ named: "host blit" },
	]);
	assert.deepEqual(countMarkers("verified, unit-tested", () => true).unpinned, [
		{ named: "(no test named)" },
	]);
});

test("a prose `verified rNNNN` marker is counted in its own bucket, never as verified (r1858)", () => {
	// The spelling 130 method doc-blocks used: a round tag where a test file belongs.
	const proseBlock =
		"\t/** AddLRSuffix (CharAnimations.cpp:2369–2436) — verified r1332. Returns {dest, cycle}. */\n";
	const c = countMarkers(proseBlock);
	assert.equal(c.verified, 0, "a round is not a test");
	assert.equal(c.reviewed, 0, "the claim is stronger than code review");
	assert.equal(c.prose, 1, "counted where a reader can see it");
	assert.deepEqual(c.unpinned, [], "not a broken `verified, unit-tested` marker either");

	// The counted tier must not also be read as prose, or every honest pin would double-report.
	assert.equal(countMarkers("verified, unit-tested (a.test.js)", only("a.test.js")).prose, 0);
	// Several per file, and the parenthesised note form both count.
	const two = proseBlock + "\t/** GetPartPalette (X.cpp:585) — verified r1332 (avatar). */\n";
	assert.equal(countMarkers(two).prose, 2);
	assert.equal(countMarkers("\t/** A — reviewed against upstream. */").prose, 0);
});

test("a marker whose test name wraps to the next doc-block line still counts (r1867)", () => {
	// The shape that made two freshly pinned ScriptedAnimation markers read as "no test named":
	//   /** PrepareAnimation (…:54–76) — verified, unit-tested
	//    * (r1867-….test.js). */
	const wrapped =
		"/** PrepareAnimation (ScriptedAnimation.cpp:54–76) — verified, unit-tested\n\t * (a.test.js). */";
	assert.equal(countMarkers(wrapped, only("a.test.js")).verified, 1);
	assert.equal(countMarkers(wrapped, only("a.test.js")).unpinned.length, 0);
	// a wrap between the words (already supported) and the one-line form keep working
	assert.equal(
		countMarkers("verified,   \n * unit-tested (a.test.js)", only("a.test.js")).verified,
		1,
	);
	assert.equal(countMarkers("verified, unit-tested (a.test.js)", only("a.test.js")).verified, 1);
	// and the missing-test case is still reported, not silently rounded up
	assert.deepEqual(countMarkers(wrapped, only("b.test.js")).unpinned, [{ named: "a.test.js" }]);
});
