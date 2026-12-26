// SPDX-License-Identifier: GPL-2.0-or-later
// check-catch-logs.test.js — pins the silent-failure guard (rule 12).
//
// The guard exists because the rule was kept by reading: the r2155 sweep walked 145
// catch bodies and found two that reported a failure only to the status bar
// (`apps/game/main.js`'s game-copy path and `apps/game/debug/lab.js`'s action runner), which
// is the shape rule 12 names explicitly ("a `catch` that only updates UI status …
// is a bug"). The cases below build fixtures in exactly those shapes, because a guard
// that cannot reproduce the defect it was written for is decoration.
//
// The parsing cases that matter: a `catch` inside a comment or a string is not code;
// a `"Log("` literal inside a silent body must not clear it; a body's own nested
// braces must not end the match early; and an unbalanced body must clamp, never loop
// (rule 21).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	blockAt,
	CALLEE,
	logsIn,
	MARKER,
	maskSource,
	scanSource,
	sourceFiles,
} from "./check-catch-logs.mjs";

/** The single record `scanSource` returns for a one-catch fixture. */
function only(src) {
	const rows = scanSource(src);
	assert.equal(rows.length, 1, `expected one catch, got ${rows.length}`);
	return rows[0];
}

test("a body that Logs is not silent", () => {
	const row = only(`try { a(); } catch (error) { Log(LogLevel.ERROR, "X", "{}", error); }`);
	assert.equal(row.silent, false);
	assert.equal(row.why, "logs");
});

test("a body that reports through a receiver (`logger.once?.`) is not silent", () => {
	const row = only(`try { a(); } catch (err) { logger.once?.("k", 3, "T", "{}", err); }`);
	assert.equal(row.silent, false);
});

test("a body that reports through `this.log?.` is not silent", () => {
	const row = only(`try { a(); } catch (err) { this.log?.("warning", "nope"); }`);
	assert.equal(row.silent, false);
});

test("a body that only updates the status bar is silent — rule 12's own example", () => {
	const row = only('try { a(); } catch (err) { setStatus("copy failed: " + err.message); }');
	assert.equal(row.silent, true);
	assert.equal(row.why, "silent");
});

test("a body that only returns a value is silent", () => {
	const row = only("try { a(); } catch { return null; }");
	assert.equal(row.silent, true);
});

test("a rethrow is not silent", () => {
	const row = only(`try { a(); } catch (error) { throw new Error("wrapped", { cause: error }); }`);
	assert.equal(row.silent, false);
	assert.equal(row.why, "rethrows");
});

test('a "rule 12:" marker exempts the body, and the marker is read from comments', () => {
	const row = only(
		"try { a(); } catch {\n\t// rule 12: exempt — the formatter cannot log through itself\n\treturn null;\n}",
	);
	assert.equal(row.silent, false);
	assert.equal(row.why, "rule 12 marker");
});

test("a logging word inside a string does not clear a silent body", () => {
	const row = only(`try { a(); } catch { setStatus("Log( failed"); return 1; }`);
	assert.equal(row.silent, true);
});

test("a catch inside a comment or a string is not a catch", () => {
	const src = [
		"// } catch (e) { nothing }",
		'const s = "catch (e) { nothing }";',
		"/* catch (e) { nothing } */",
	].join("\n");
	assert.deepEqual(scanSource(src), []);
});

test("nested braces in a catch body do not end the match early", () => {
	const src = `try { a(); } catch (e) { if (x) { Log(1, "T", "{}", e); } else { Log(2, "T"); } }`;
	const row = only(src);
	assert.equal(row.silent, false);
});

test("an unbalanced catch body clamps at end of input instead of looping", () => {
	const masked = maskSource("catch (e) { if (x) {");
	const block = blockAt(masked, 0);
	assert.equal(block.end, masked.length);
	assert.ok(block.start >= 0);
});

test("the masked source keeps offsets and newlines", () => {
	const src = 'a("x");\n// c\nb();';
	const masked = maskSource(src);
	assert.equal(masked.length, src.length);
	assert.equal(masked.split("\n").length, src.split("\n").length);
	assert.match(masked, /^a\( {3}\);\n {4}\nb\(\);$/u);
});

test("the marker regex is the documented one", () => {
	assert.ok(MARKER.test("// rule 12: exempt — reason"));
	assert.ok(MARKER.test("// rule12:EXEMPT, the logger is this very file"));
	assert.ok(!MARKER.test("// rule 12 exempt"));
	// The r2155 guard exempted its own fix comment, which merely cited the rule.
	assert.ok(!MARKER.test("// rule 12: the status bar is not the dev console"));
});

test("log detection ignores callees whose names carry no logging word", () => {
	assert.equal(logsIn("point(x, y); finish();"), false);
	assert.equal(logsIn('Log("{}", error);'), true);
});

test("the real tree is clean: every catch body reports or is marked", () => {
	const root = new URL("..", import.meta.url).pathname;
	const rows = sourceFiles(root).flatMap((path) =>
		scanSource(readFileSync(path, "utf8"), path.slice(root.length)),
	);
	const silent = rows.filter((row) => row.silent);
	assert.deepEqual(
		silent.map((row) => `${row.file}:${row.line}`),
		[],
		'rule 12: a catch must log, rethrow, or carry a "rule 12:" marker',
	);
	// Floors: the r2155 census found 145 bodies in 561 files. Below these, the walk broke.
	assert.ok(rows.length >= 140, `only ${rows.length} catch bodies found`);
	assert.ok(
		rows.filter((row) => row.why === "rule 12 marker").length >= 4,
		"the four documented exemptions should stay visible",
	);
});

test("a caller that advanced the shared CALLEE regex cannot make a logged catch look silent", () => {
	// `CALLEE` is exported and `/gu`, so `matchAll` seeds its clone from `lastIndex`:
	// before the guard, one `.test(…)` by any consumer made every later `logsIn` start
	// mid-body and report this body as silent (GATE-CALLEE-1, wave 13).
	const body = 'Log(LogLevel.ERROR, "X", "{}", error);';
	CALLEE.test("leftover( ");
	assert.notEqual(CALLEE.lastIndex, 0, "the fixture really did advance the shared cursor");
	assert.equal(logsIn(body), true, "the guard resets the cursor before matching");
	assert.equal(logsIn(body), true, "and it stays reset on the next call");
});
