// SPDX-License-Identifier: GPL-2.0-or-later
// line-count.test.js — pins the physical line count two gates read (wave 39).
//
// The defect it fixes was invisible because the fixtures wrote files without a
// final newline: real files end with one, and `split("\n").length` reads the empty
// tail as one more line. `check-spec-cites` then resolved a cite one line past EOF
// and `port-ledger` overstated every `loc` by one.

import assert from "node:assert/strict";
import test from "node:test";
import { lineCount } from "./line-count.mjs";

test("a final newline terminates the last line, it does not start another", () => {
	assert.equal(lineCount("a\nb\n"), 2);
	assert.equal(lineCount("a\n"), 1);
});

test("an unterminated last line still counts", () => {
	assert.equal(lineCount("a\nb"), 2);
	assert.equal(lineCount("a"), 1);
});

test("an empty file has no lines, and blank lines are lines", () => {
	assert.equal(lineCount(""), 0);
	assert.equal(lineCount("\n"), 1, "one empty line");
	assert.equal(lineCount("\n\n"), 2);
	assert.equal(lineCount("a\n\nb\n"), 3);
});

test("CRLF and a lone CR count lines the way an editor does", () => {
	assert.equal(lineCount("a\r\nb\r\n"), 2);
	assert.equal(lineCount("a\r\nb"), 2);
});
