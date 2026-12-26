// SPDX-License-Identifier: GPL-2.0-or-later
// check-doc-test-names.test.js — pins the doc test-name gate.
//
// The gate exists because a page writing "pinned by `foo.test.js`" is making a claim about this
// repository, and lesson 61 recorded the loudest failure: `tick-spine.test.js` was named as a pin
// for rounds and the file has never existed. The cases below are the fixture pages, because the
// real tree is clean today (1,290 names, 0 problems) and only a fixture can prove the gate bites.

import assert from "node:assert/strict";
import test from "node:test";
import {
	audit,
	FLOOR,
	pages,
	retiredLines,
	SKIP_FILES,
	testFiles,
} from "./check-doc-test-names.mjs";

/** Audit a fixture: `docs` maps a page path to its text, `files` is what exists on disk. */
const run = (docs, files, floor = FLOOR) =>
	audit({
		root: "/repo",
		floor,
		list: () => Object.keys(docs),
		read: (path) => docs[path],
		files: () => new Set(files),
	});

test("a name that exists on disk passes, and is counted", () => {
	const result = run(
		{ "/repo/packages/engine-docs/mechanics/world/doors.md": "Pinned by `doors.fixup.test.js`." },
		["doors.fixup.test.js"],
		{ names: 0, files: 0 },
	);
	assert.deepEqual(result.problems, []);
	assert.equal(result.checked, 1);
});

test("a name that does not exist fails with its page and line", () => {
	const result = run(
		{
			"/repo/packages/engine-docs/mechanics/world/doors.md":
				"Header.\n\nPinned by `ghost.test.js`.",
		},
		["doors.fixup.test.js"],
		{ names: 0, files: 0 },
	);
	assert.equal(result.problems.length, 1);
	assert.deepEqual(result.problems[0], {
		page: "packages/engine-docs/mechanics/world/doors.md",
		line: 3,
		name: "ghost.test.js",
		why: "no such test file in the tree",
	});
});

test("a naming pattern is not a name", () => {
	const result = run(
		{
			"/repo/packages/engine-docs/test/README.md":
				"| `.bg2ee.test.js` | real data |\n| `map-*.test.js` | a family |",
		},
		[],
		{ names: 0, files: 0 },
	);
	assert.deepEqual(result.problems, []);
	assert.equal(result.checked, 0);
});

test("the retired sim's tests are exempt, including when the cue is on the line before", () => {
	const result = run(
		{
			"/repo/packages/engine-docs/mechanics/presentation/rendering.md":
				"The retired sim's\n`grey-palette.test.js` pinned the order.\n\nLive: `ghost.test.js`.",
		},
		[],
		{ names: 0, files: 0 },
	);
	assert.equal(result.checked, 1, "only the live name is judged");
	assert.equal(result.problems[0].line, 4);
});

test("retiredLines marks the whole paragraph, not the cue's line alone", () => {
	const lines = ["claim one", "the retired sim's", "`gone.test.js`", "", "live `real.test.js`"];
	assert.deepEqual(
		[...retiredLines(lines)].sort((a, b) => a - b),
		[0, 1, 2],
	);
});

test("history files are skipped by path", () => {
	const result = run(
		{
			"/repo/docs/engine/decisions.md": "Pinned by `ghost.test.js`.",
			"/repo/docs/engine/parity-recheck-plan.md": "Pinned by `ghost2.test.js`.",
		},
		[],
		{ names: 0, files: 0 },
	);
	assert.deepEqual(result.problems, []);
	assert.ok(SKIP_FILES.includes("docs/engine/decisions.md"));
});

test("the floors fail a scan that read nothing", () => {
	const result = run({ "/repo/docs/engine/overview.md": "no names here" }, []);
	assert.equal(result.problems.length, 2, "one per floor");
	assert.match(result.problems[0].why, /floor/u);
	assert.match(result.problems[1].why, /floor/u);
});

test("the real tree is inside the gate", () => {
	const result = audit();
	assert.deepEqual(result.problems, []);
	assert.ok(result.checked >= FLOOR.names, `${result.checked} names`);
	assert.ok(result.files >= FLOOR.files, `${result.files} files`);
});

test("the walkers reach the tree they claim to", () => {
	assert.ok(testFiles(".").size >= FLOOR.files);
	assert.ok(pages(".").length > 50);
});
