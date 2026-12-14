// SPDX-License-Identifier: GPL-2.0-or-later
// check-manifest-test-refs.test.js — pins the note-test gate.
//
// The gate exists because a manifest note can say "pinned in X" while `tests[]` omits X,
// and every generated report then prints the record as unpinned: wave 16 measured 35 such
// names of 154 claims across 31 records, worst `core/PluginLoader.h` (a note naming the
// *replacement* module's test with `tests: []`). The cases below build small fixture
// trees because the real manifests are clean after the wave-16 fixer, and a gate that has
// never seen a defect cannot be trusted to catch one.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { clauseOf, FLOOR, loadRecords, ROOT, scan, scanTree } from "./check-manifest-test-refs.mjs";

/** The merged per-entry shape `scan` judges: basenames in a Set, notes as a list. */
const merged = (notes, tests = []) => ({
	status: "verified",
	notes: [notes],
	tests: new Set(tests),
});

/** One record whose single note is `notes`; `exists` decides where the name resolves. */
const scanOne = (notes, { tests = [], exists = () => "packages" } = {}) =>
	scan(new Map([["core/A.cpp", merged(notes, tests)]]), { exists });

/** A fixture tree: `manifests` maps a file name to its `files` object, `tests` to files. */
function tree({ manifests, tests = [] }) {
	const root = mkdtempSync(join(tmpdir(), "manifest-refs-"));
	for (const name of tests) {
		const full = join(root, "packages/engine/test", name);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, "// fixture\n");
	}
	for (const [name, files] of Object.entries(manifests)) {
		writeFileSync(join(root, name), JSON.stringify({ files }, null, "\t"));
	}
	return root;
}

test("a note naming a test that tests[] lists is not a violation", () => {
	const result = scanOne("the seek log is pinned in r1385-dropped-error-logs.test.js.", {
		tests: ["r1385-dropped-error-logs.test.js"],
	});
	assert.equal(result.claims, 1);
	assert.deepEqual(result.violations, []);
});

test("a note naming a test that tests[] omits is the defect", () => {
	const result = scanOne("Pinned in r1455-parity-log-gaps.test.js.");
	assert.deepEqual(result.violations, [
		{ entry: "core/A.cpp", test: "r1455-parity-log-gaps.test.js", kind: "unlisted" },
	]);
});

test("a note naming a test that is not in the tree fails, and the opt-out must say so", () => {
	const gone = "the seek log is pinned in r1385-dropped-error-logs.test.js.";
	const missing = scanOne(gone, { exists: () => "missing" });
	assert.deepEqual(missing.violations, [
		{ entry: "core/A.cpp", test: "r1385-dropped-error-logs.test.js", kind: "missing" },
	]);

	// The same name is accepted when its own clause says it is history.
	const archived = "the seek log was pinned in r1385-dropped-error-logs.test.js (deleted r1900).";
	const result = scanOne(archived, { exists: () => "missing" });
	assert.deepEqual(result.violations, []);
	assert.equal(result.archived, 1);
});

test("a glob in a note is an error, not a claim", () => {
	const result = scanOne("covered by packages/engine/test/*.test.js");
	assert.ok(result.violations.some((v) => v.kind === "glob"));
});

test("a name under docs/tests/ is ignored, and so is one that only resolves there", () => {
	const notes = "see docs/tests/combat/attack-resolution.test.js for the shaped pin";
	const ignored = scanOne(notes);
	assert.deepEqual(ignored.violations, []);
	assert.equal(ignored.claims, 0, "a docs/tests path is not a manifest claim");

	const bare = scanOne("the shaped pin, see attack-resolution.test.js", { exists: () => "docs" });
	assert.deepEqual(
		bare.violations,
		[],
		"a bare name that only resolves into docs/tests is ignored",
	);
	assert.equal(bare.claims, 1);
});

test("a merged record is judged once: a test listed by a sibling manifest passes", () => {
	const root = tree({
		manifests: {
			"port-manifest.json": {
				"core/A.cpp": { status: "partial", notes: "pinned in a.test.js.", tests: [] },
			},
			"port-manifest.done.json": {
				"core/A.cpp": { status: "partial", notes: "older note", tests: ["a.test.js"] },
			},
		},
		tests: ["a.test.js"],
	});
	try {
		const result = scan(loadRecords(root), {
			exists: (name) =>
				existsSync(join(root, "packages/engine/test", name)) ? "packages" : "missing",
		});
		assert.deepEqual(result.violations, []);
		assert.equal(result.records, 1, "one entry, two manifests");
		assert.equal(result.claims, 1, "the same test named in both notes is one claim");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the clause a name sits in stops at the sentence and log separators", () => {
	const notes = "first law is deleted · second law pins r1.test.js. third archived";
	assert.equal(clauseOf(notes, notes.indexOf("r1.test.js")), " second law pins r1.test.js");
});

test("the real tree is clean, and the counts stay above the floor", () => {
	const result = scanTree(ROOT);
	assert.deepEqual(result.violations, []);
	// Measured after the wave-16 fixer: 492 records, 69 naming a test, 154 claims, 0 missing.
	assert.ok(result.records >= FLOOR.records, `${result.records} records`);
	assert.ok(result.noteRecords >= FLOOR.noteRecords, `${result.noteRecords} naming a test`);
	assert.ok(result.claims >= 120, `${result.claims} claims`);
	assert.equal(result.archived, 0, "no live note needs the archived opt-out");
});
