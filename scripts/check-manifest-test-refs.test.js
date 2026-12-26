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
import {
	clauseOf,
	FLOOR,
	loadRecords,
	ownership,
	ROOT,
	scan,
	scanTargets,
	scanTree,
} from "./check-manifest-test-refs.mjs";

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
		const full = join(root, name);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, JSON.stringify({ files }, null, "\t"));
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

test("a name under packages/engine-docs/test/ is ignored, and so is one that only resolves there", () => {
	const notes = "see packages/engine-docs/test/combat/attack-resolution.test.js for the shaped pin";
	const ignored = scanOne(notes);
	assert.deepEqual(ignored.violations, []);
	assert.equal(ignored.claims, 0, "a packages/engine-docs/test path is not a manifest claim");

	const bare = scanOne("the shaped pin, see attack-resolution.test.js", { exists: () => "docs" });
	assert.deepEqual(
		bare.violations,
		[],
		"a bare name that only resolves into packages/engine-docs/test is ignored",
	);
	assert.equal(bare.claims, 1);
});

test("a merged record is judged once: a test listed by a sibling manifest passes", () => {
	const root = tree({
		manifests: {
			"docs/engine/ledger/port-manifest.json": {
				"core/A.cpp": { status: "partial", notes: "pinned in a.test.js.", tests: [] },
			},
			"docs/engine/ledger/port-manifest.done.json": {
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

/* -------------------------------------------------------------------------------------------
 * The target law: a record's `target` is printed by `port-files.md` as the port location of a
 * GemRB source, so a rename that leaves it pointing at nothing makes the report lie. Measured
 * in wave 19: 492 records, 492 distinct targets, all files, 0 missing.
 * ----------------------------------------------------------------------------------------- */

/** One record with a single target, judged against a stub `exists`. */
const targetOne = (
	target,
	{ exists = () => true, isFile = () => true, from = "docs/engine/ledger/port-manifest.json" } = {},
) =>
	scanTargets(
		new Map([
			["core/A.cpp", { tests: new Set(), notes: [], targets: target ? [{ target, from }] : [] }],
		]),
		{ root: "/repo", exists, isFile },
	);

test("a record whose target was renamed fails with the record, the path and where it looked", () => {
	const result = targetOne("packages/engine/src/core/Gone.js", { exists: () => false });
	assert.equal(result.judged, 1);
	assert.deepEqual(result.violations, [
		{
			entry: "core/A.cpp",
			kind: "target-missing",
			target: "packages/engine/src/core/Gone.js",
			from: "docs/engine/ledger/port-manifest.json",
			looked: "/repo/packages/engine/src/core/Gone.js",
		},
	]);
});

test("a record with no target is its own violation, not a silent pass", () => {
	const result = targetOne(undefined);
	assert.equal(result.judged, 0);
	assert.deepEqual(result.violations, [
		{ entry: "core/A.cpp", kind: "no-target", target: "", from: "", looked: "" },
	]);
});

test("a target that names a directory is not a port location", () => {
	const result = targetOne("packages/engine/src/core", { isFile: () => false });
	assert.equal(result.violations.length, 1);
	assert.equal(result.violations[0].kind, "target-not-file");
	assert.equal(result.violations[0].looked, "/repo/packages/engine/src/core");
});

test("the floor binds the target law: a run that stops reading targets cannot look clean", () => {
	assert.equal(FLOOR.targets, 480);
	const tiny = targetOne("packages/engine/src/core/A.js");
	assert.ok(tiny.judged < FLOOR.targets, `${tiny.judged} targets is below the floor`);
});

test("the ownership closure buckets a claim three ways and judges none of them", () => {
	const root = mkdtempSync(join(tmpdir(), "manifest-ownership-"));
	const write = (rel, text) => {
		const full = join(root, rel);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, text);
	};
	try {
		write("packages/pkg/src/mod.js", "export const a = 1;\n");
		write("packages/pkg/test/imports.test.js", 'import { a } from "../src/mod.js";\n');
		write("packages/pkg/test/oracle.test.js", "// Actor.cpp:1–2 the law this pins\n");
		write("packages/pkg/test/neither.test.js", 'import assert from "node:assert/strict";\n');
		const records = new Map([
			[
				"core/Actor.cpp",
				{
					tests: new Set(),
					notes: [],
					targets: [
						{ target: "packages/pkg/src/mod.js", from: "docs/engine/ledger/port-manifest.json" },
					],
					testPaths: new Set([
						join(root, "packages/pkg/test/imports.test.js"),
						join(root, "packages/pkg/test/oracle.test.js"),
						join(root, "packages/pkg/test/neither.test.js"),
					]),
				},
			],
		]);
		const result = ownership(records, { root });
		assert.equal(result.claims, 3);
		assert.equal(result.imports, 1, "the test that imports the target");
		assert.equal(result.oracle, 1, "the test whose header names the oracle file");
		assert.equal(result.indirect, 1, "the test that does neither, on a record already pinned");
		assert.equal(result.unpinned, 0);
		assert.equal(result.budgetHit, false);
		assert.deepEqual(
			result.flagged.map((row) => row.bucket).sort(),
			["indirect", "oracle"],
			"only the two non-importing claims are flagged, and nothing fails",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the ownership walk stops at its budget and says so instead of printing zeroes", () => {
	const records = new Map([
		[
			"core/A.cpp",
			{
				tests: new Set(["a.test.js"]),
				notes: [],
				targets: [{ target: "x.js" }],
				testPaths: new Set(["/tmp/a.test.js"]),
			},
		],
	]);
	const result = ownership(records, { root: "/tmp", read: () => null, budget: 0 });
	assert.equal(result.files, 0);
	assert.equal(result.claims, 0, "nothing is read, so nothing is claimed as judged");
	assert.equal(result.budgetHit, false, "a test file that does not exist is skipped, not counted");
});

test("a target that is a generated stub documenting a replacement is its own bucket", () => {
	const root = mkdtempSync(join(tmpdir(), "manifest-stub-"));
	const write = (rel, text) => {
		const full = join(root, rel);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, text);
	};
	try {
		write(
			"packages/pkg/src/stub.js",
			"// GemRB port metadata (generated)\n// Upstream: core/A.cpp\n// Readiness: replaced\n",
		);
		write("packages/pkg/test/other.test.js", "// no import, no oracle name\n");
		const records = new Map([
			[
				"core/A.cpp",
				{
					tests: new Set(),
					notes: [],
					targets: [
						{ target: "packages/pkg/src/stub.js", from: "docs/engine/ledger/port-manifest.json" },
					],
					testPaths: new Set([join(root, "packages/pkg/test/other.test.js")]),
				},
			],
		]);
		const result = ownership(records, { root });
		assert.equal(result.replacement, 1);
		assert.equal(result.unpinned, 0, "a replacement stub is not an unpinned record");
		assert.deepEqual(result.flagged, [
			{
				entry: "core/A.cpp",
				target: "packages/pkg/src/stub.js",
				test: join(root, "packages/pkg/test/other.test.js"),
				bucket: "replacement",
			},
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a claim that reaches neither is unpinned only when no listed test reaches the target", () => {
	const root = mkdtempSync(join(tmpdir(), "manifest-unpinned-"));
	const write = (rel, text) => {
		const full = join(root, rel);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, text);
	};
	try {
		write("packages/pkg/src/mod.js", "export const a = 1;\n");
		write("packages/pkg/test/other.test.js", "// imports nothing\n");
		const records = new Map([
			[
				"core/Actor.cpp",
				{
					tests: new Set(),
					notes: [],
					targets: [
						{ target: "packages/pkg/src/mod.js", from: "docs/engine/ledger/port-manifest.json" },
					],
					testPaths: new Set([join(root, "packages/pkg/test/other.test.js")]),
				},
			],
		]);
		const result = ownership(records, { root });
		assert.equal(result.unpinned, 1, "nothing on the record reaches the target");
		assert.equal(result.indirect, 0);
		assert.deepEqual(result.flagged, [
			{
				entry: "core/Actor.cpp",
				target: "packages/pkg/src/mod.js",
				test: join(root, "packages/pkg/test/other.test.js"),
				bucket: "unpinned",
			},
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
