// SPDX-License-Identifier: GPL-2.0-or-later
// check-loop-bounds.test.js — pins the rule-21 loop guard.
//
// The guard exists because `while (true)` / `for (;;)` hide their escape inside the body,
// which is exactly the shape a later edit breaks silently. The r2157 review read all 20
// in the tree and found every one sound; the guard makes the *next* one get reviewed
// before it lands. The cases below cover the shapes the review met: a stream EOF, a
// strictly advancing index, an explicit tick cap, a finite state machine, and a loop
// whose only escape is a `return` several branches deep.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loopSites, MARKER, sourceFiles, UNBOUNDED, WINDOW } from "./check-loop-bounds.mjs";

/** Index of the first loop in a fixture, asserted to exist. */
function first(src) {
	const m = [...src.matchAll(UNBOUNDED)];
	assert.equal(m.length, 1, `expected one loop, got ${m.length}`);
	return m[0];
}

test("the two spelled-out loop forms are recognised, with or without spaces", () => {
	assert.equal([..."while (true) {}".matchAll(UNBOUNDED)].length, 1);
	assert.equal([..."while(true){}".matchAll(UNBOUNDED)].length, 1);
	assert.equal([..."for (;;) {}".matchAll(UNBOUNDED)].length, 1);
	assert.equal([..."for(;;){}".matchAll(UNBOUNDED)].length, 1);
	assert.equal([..."while (i < n) {}".matchAll(UNBOUNDED)].length, 0);
	assert.equal([..."for (let i = 0; i < n; i++) {}".matchAll(UNBOUNDED)].length, 0);
	assert.ok(first("for (;;) {}"));
});

test("a `bound:` line directly above the loop annotates it", () => {
	const row = loopSites(
		"function f() {\n\t// bound: the index advances every pass\n\tfor (;;) {\n\t}\n}",
	)[0];
	assert.equal(row.annotated, true);
});

test("the annotation window is tight: a doc comment above the function does not count", () => {
	const src = [
		"/**",
		" * bound: this documents the function, not the loop",
		" */",
		"function f() {",
		"\tfor (;;) {",
		"\t}",
		"}",
	].join("\n");
	assert.equal(loopSites(src)[0].annotated, false, `window is ${WINDOW} lines`);
});

test("an unannotated loop is reported with its line number", () => {
	const rows = loopSites("const a = 1;\nwhile (true) {\n\tbreak;\n}");
	assert.deepEqual(
		rows.map((r) => r.line),
		[2],
	);
	assert.equal(rows[0].annotated, false);
});

test("a loop whose escape is a deep `return` still needs the annotation", () => {
	const src = `function pick(q) {
	while (true) {
		switch (q) {
			case 1:
				return "a";
			default:
				return "b";
		}
	}
}`;
	assert.equal(loopSites(src)[0].annotated, false);
});

test("the marker is the documented one", () => {
	assert.ok(MARKER.test("// bound: stream EOF"));
	assert.ok(MARKER.test("// BOUND: tick cap"));
	assert.ok(!MARKER.test("// bounds"));
});

test("every loop in the tree states its bound (rule 21)", () => {
	const root = new URL("..", import.meta.url).pathname;
	const rows = sourceFiles(root).flatMap((path) =>
		loopSites(readFileSync(path, "utf8"), path.slice(root.length)),
	);
	const unannotated = rows.filter((row) => !row.annotated);
	assert.deepEqual(
		unannotated.map((row) => `${row.file}:${row.line}`),
		[],
		"rule 21: a `while (true)`/`for (;;)` carries a `bound:` line stating its progress argument",
	);
	// Floor: the r2157 review found 20 loops. Below that, the walk broke.
	assert.ok(rows.length >= 20, `only ${rows.length} unbounded-looking loops found`);
});
