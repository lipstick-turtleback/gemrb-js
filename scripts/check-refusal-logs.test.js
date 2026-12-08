// SPDX-License-Identifier: GPL-2.0-or-later
// check-refusal-logs.test.js — pins the second half of rule 12 (the `GEM_ERROR` half).
//
// The guard exists because the r2156 sweep found ten functions returning `GEM_ERROR`
// with nothing on the console, and fixed six of them: a save that could not be written
// because the SAV stream was missing, and a BIF archive that could not be opened for
// five different reasons, each of which reported the same wordless failure. The cases
// below build fixtures in those shapes, because a guard that cannot reproduce the
// defect it was written for is decoration.
//
// The parsing cases that matter: a control-flow block (`if`, `for`, `switch`) is not a
// function scope; `#private` methods are; a `return GEM_ERROR` in a comment is not a
// site; and a logging word inside a string does not clear a silent function.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { enclosingScope, MARKER, refusalSites, sourceFiles } from "./check-refusal-logs.mjs";

/** The single site `refusalSites` returns for a one-refusal fixture. */
function only(src) {
	const rows = refusalSites(src);
	assert.equal(rows.length, 1, `expected one refusal, got ${rows.length}`);
	return rows[0];
}

test("a function that logs on the failing branch reports its refusal", () => {
	const row = only(`function open(path) {
	if (!path) {
		Log(LogLevel.ERROR, "X", "open: no path");
		return GEM_ERROR;
	}
	return GEM_OK;
}`);
	assert.equal(row.reported, true);
	assert.equal(row.scope, "open");
});

test("a function that returns GEM_ERROR with no log anywhere is a silent refusal", () => {
	const row = only(`function open(path) {
	if (!path) return GEM_ERROR;
	return GEM_OK;
}`);
	assert.equal(row.reported, false);
	assert.equal(row.scope, "open");
});

test("a `rule 12: exempt` marker clears the function", () => {
	const row = only(`function pass(key) {
	// rule 12: exempt — the callee names the failing entry
	if (bad(key)) return GEM_ERROR;
	return GEM_OK;
}`);
	assert.equal(row.reported, true);
});

test("a log on a *different* branch does not clear this refusal", () => {
	const rows = refusalSites(`function open(path, sig) {
	if (!path) {
		return GEM_ERROR;
	}
	if (sig !== 1) {
		Log(LogLevel.ERROR, "X", "open: bad signature {} on {}", sig, path);
		return GEM_ERROR;
	}
	return GEM_OK;
}`);
	assert.deepEqual(
		rows.map((row) => row.reported),
		[false, true],
		"the branch that refuses must speak for itself",
	);
});

test("a report just before the return counts (~6 lines)", () => {
	const row = only(`function open(path) {
	if (!path) {
		Log(LogLevel.ERROR, "X", "open: no path at all");
		return GEM_ERROR;
	}
	return GEM_OK;
}`);
	assert.equal(row.reported, true);
});

test("a control-flow block is not the enclosing scope", () => {
	const row = only(`class A {
	open(path) {
		if (!path) {
			Log(LogLevel.ERROR, "A", "open: {} unusable", path);
			return GEM_ERROR;
		}
		for (const p of []) {
			use(p);
		}
		return GEM_OK;
	}
}`);
	assert.equal(row.scope, "open", "the `if` body must not become the scope name");
	assert.equal(row.reported, true);
});

test("a private method is a scope, and module-level code is its own", () => {
	const priv = only(`class A {
	#saveFailed() {
		displayMsgCentered(CantSave);
		return GEM_ERROR;
	}
}`);
	assert.equal(priv.scope, "#saveFailed");
	assert.equal(priv.reported, false);
	assert.equal(MARKER.test("// rule 12: exempt — callers log"), true);
});

test("a return GEM_ERROR in a comment is not a site", () => {
	const src = `// return GEM_ERROR;
const s = "return GEM_ERROR;";
/* return GEM_ERROR; */
`;
	assert.deepEqual(refusalSites(src), []);
});

test("a logging word inside a string does not clear a silent function", () => {
	const row = only(`function open() {
	const why = "Log( failed";
	return GEM_ERROR;
}`);
	assert.equal(row.reported, false);
});

test("GEM_OK is not a refusal", () => {
	assert.deepEqual(refusalSites(`function ok() { return GEM_OK; }`), []);
});

test("the real tree is clean: every GEM_ERROR names its failure or says who does", () => {
	const root = new URL("..", import.meta.url).pathname;
	const rows = sourceFiles(root).flatMap((path) =>
		refusalSites(readFileSync(path, "utf8"), path.slice(root.length)),
	);
	const silent = rows.filter((row) => !row.reported);
	assert.deepEqual(
		silent.map((row) => `${row.file}:${row.line} ${row.scope}()`),
		[],
		'rule 12: a GEM_ERROR refusal must log or carry a "rule 12: exempt" marker',
	);
	// Floors: the r2156 census found 37 sites. Below that, the walk broke.
	assert.ok(rows.length >= 37, `only ${rows.length} refusal sites found`);
});

test("enclosingScope answers null outside any function", () => {
	const src = `const x = 1;\n`;
	assert.equal(enclosingScope(src, src.length - 1), null);
});
