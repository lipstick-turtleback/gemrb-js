// SPDX-License-Identifier: GPL-2.0-or-later
// The page of differences may only claim what the source, the ledger and a test all say.
import assert from "node:assert/strict";
import test from "node:test";
import { markedIds, provenDifferences, renderPage, shortFinding } from "./beyond-gemrb.mjs";

const row = (id, status, finding = "It was wrong.") =>
	`| ${id} | P3 | audio \u00b7 \`a.js\` | n/a | ${finding} | ${status} |`;

test("ids come from deviation and addition comments, also when the comment wraps", () => {
	const ids = markedIds([
		"// Port deviation (rule 25; LOUD-1): louder\n// Port addition (owner request,\n// QUIET-2): softer",
		"// LOOSE-3 is only mentioned",
	]);
	assert.deepEqual(
		[...ids],
		[
			["LOUD-1", "deviation"],
			["QUIET-2", "addition"],
		],
	);
});

test("a difference needs a closed row and a test", () => {
	const marked = new Map(
		["LOUD-1", "OPEN-1", "UNTESTED-1", "NAMED-1", "NOROW-1"].map((id) => [id, "deviation"]),
	);
	const ledger = [
		row("LOUD-1", "fixed 2026-12-25"),
		row("OPEN-1", "open"),
		row("UNTESTED-1", "fixed 2026-12-25"),
		row("NAMED-1", "fixed 2026-12-25 \u00b7 `named.test.js`"),
		row("UNMARKED-1", "fixed 2026-12-25 \u00b7 `named.test.js`"),
	].join("\n");
	const tests = [
		{ name: "other.test.js", text: "LOUD-12 and OPEN-1" },
		{ name: "loud.test.js", text: "LOUD-1: louder" },
	];
	const found = provenDifferences({ marked, ledgers: [ledger], tests });
	assert.deepEqual(
		found.map(({ id, test, group }) => [id, test, group]),
		[
			["LOUD-1", "loud.test.js", "Sound, music and movies"],
			["NAMED-1", "named.test.js", "Sound, music and movies"],
		],
	);
	assert.match(renderPage(found), /\*\*2 differences\*\*: 2 corrections and 0 additions/u);
});

test("the ledger's words about markers and tests are left out", () => {
	assert.equal(
		shortFinding("port was quiet. Port deviation (rule 25). Test: `a.test.js`"),
		"Port was quiet.",
	);
	assert.equal(shortFinding("Port deviation: it was quiet."), "It was quiet.");
});
