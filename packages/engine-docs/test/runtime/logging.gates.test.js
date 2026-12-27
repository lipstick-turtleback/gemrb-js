// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Page: packages/engine-docs/mechanics/runtime/logging.md — "What rule 12's two gates actually check".
 *
 * The two gates are port-side instruments, so the "oracle" here is the gate source itself:
 *   scripts/check-catch-logs.mjs:34–43 (scope + skip dirs), :50–75 (what counts as a report),
 *     :81 (the marker), :194–223 (scanSource: per-body verdict)
 *   scripts/check-refusal-logs.mjs:38–61 (scope, refusal text, the shared marker),
 *     :86–103 (innermost-block rule), :104–127 (refusalSites)
 *   AGENTS.md rule 12 (no silent failure)
 *
 * What is pinned, each a sentence the page makes:
 *   1. the marker is spelled `rule 12: exempt` and the gates read it case-insensitively and
 *      with loose spacing around `rule`/`12` and after the colon — but the colon itself is
 *      mandatory;
 *   2. a catch body is reported by a logging call, a rethrow or the marker — a value
 *      return, or the word "log" in a comment, is still silent;
 *   3. the catch gate covers five source roots and skips node_modules/dist/data, so
 *      `apps/game/dist` build output is not mistaken for hand-written source;
 *   4. a refusal is reported only by a log in the block that holds it (a braced sibling
 *      branch, or a method whose *name* carries a logging word, does not count) or by the
 *      marker on the function;
 *   5. the braceless `if (x) return GEM_ERROR;` shape falls back to the function body, so a
 *      log in any sibling branch satisfies the gate — the known limitation, pinned here so
 *      nobody reads the gate as a per-branch proof;
 *   6. `false` and `-1` are outside the refusal gate on purpose.
 */

import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";

import {
	CALLEE,
	MARKER as CATCH_MARKER,
	LOG_LIKE,
	logsIn,
	SCAN_DIRS,
	SKIP_DIRS,
	scanSource,
	sourceFiles,
} from "../../../../scripts/check-catch-logs.mjs";
import {
	REFUSAL,
	SCAN_DIRS as REFUSAL_DIRS,
	MARKER as REFUSAL_MARKER,
	refusalSites,
} from "../../../../scripts/check-refusal-logs.mjs";
import { PORT_ROOTS } from "../../../../scripts/port-roots.mjs";

test("the marker is `rule 12: exempt`, read loosely on case and spaces but never the colon", () => {
	for (const gate of [CATCH_MARKER, REFUSAL_MARKER]) {
		for (const spelling of [
			"rule 12: exempt",
			"rule12:exempt",
			"RULE 12: EXEMPT",
			"// rule  12:   exempt — this is the logger",
		])
			assert.equal(gate.test(spelling), true, spelling);
		for (const near of [
			"rule 13: exempt",
			"rule 12 exempt",
			"rule 12 : exempt",
			"rule 12 — exempt",
			"rule 1: exempt",
			"exempt",
		])
			assert.equal(gate.test(near), false, near);
	}
	assert.equal(CATCH_MARKER.flags, "iu", "case-insensitive, and /u so the comment text is literal");
	assert.equal(REFUSAL_MARKER.source, CATCH_MARKER.source, "both gates read one spelling");
});

test("a catch body reports by logging, rethrowing or the marker — a value return is silent", () => {
	const src = `
		function a() { try { work(); } catch (err) { Log(LogLevel.ERROR, "A", "{}", err); } }
		function b() { try { work(); } catch { throw new Error("b"); } }
		function c() { try { work(); } catch {
			// rule 12: exempt — the caller names this failure
			return null;
		} }
		function d() { try { work(); } catch { return null; } }
		function e() { try { work(); } catch {
			// we cannot log here, see the report
			return null;
		} }
	`;
	const rows = scanSource(src, "<synthetic>");
	assert.deepEqual(
		rows.map((r) => [r.line, r.why, r.silent]),
		[
			[2, "logs", false],
			[3, "rethrows", false],
			[4, "rule 12 marker", false],
			[8, "silent", true],
			[9, "silent", true],
		],
	);
	// The page's point: the gate checks that the body says something, not what it says.
	assert.equal(logsIn("Log("), true);
	for (const callee of ["reportBootFailure(", "SDL_SetError(", "mainLogger.warning("])
		assert.equal(logsIn(callee), true, callee);
	for (const callee of ["String(value)", "return null", "displayMsgCentered("])
		assert.equal(logsIn(callee), false, callee);
	assert.equal(LOG_LIKE.test("fail"), true);
	// Read CALLEE through a clone: `.test()` on the exported /g regex would leave `lastIndex`
	// set, and `logsIn` (which feeds it to `matchAll`) would then skip the first callee of
	// every body — see the wave-13 report for the one-line hardening.
	assert.equal(new RegExp(CALLEE.source, CALLEE.flags).test("String(value)"), true);
	assert.equal(CALLEE.lastIndex, 0, "nothing in this file may advance the shared cursor");
});

test("the catch gate scans every package and the page, and skips build output", () => {
	const packages = readdirSync(new URL("../../../", import.meta.url), {
		withFileTypes: true,
	})
		.filter((entry) => entry.isDirectory() && entry.name !== "engine-docs") // it has no code of its own
		.flatMap(({ name }) =>
			name === "shadow-finder-training" // it has commands, and a folder for each step of its work
				? ["commands", "examples", "learning", "reports"].map((step) => `packages/${name}/${step}`)
				: [`packages/${name}/src`],
		);
	assert.deepEqual(SCAN_DIRS, [...packages.sort(), "apps/game"]);
	for (const skipped of ["node_modules", "dist", "data"])
		assert.equal(SKIP_DIRS.has(skipped), true, skipped);
	const files = sourceFiles();
	assert.ok(files.length > 400, `a real population, not an empty walk (${files.length})`);
	const roots = SCAN_DIRS.map((d) => `/${d}/`);
	for (const file of files) {
		assert.ok(
			roots.some((root) => file.includes(root)),
			`${file} is under one of the scanned folders`,
		);
		for (const skipped of SKIP_DIRS)
			assert.equal(file.includes(`/${skipped}/`), false, `${file} is not ${skipped} output`);
		assert.equal(file.endsWith(".js"), true, `${file} is hand-written JS`);
	}
});

test("a refusal is reported only by a log in the block that holds it, or the function marker", () => {
	const src = `
		function logged(failed) {
			if (failed) {
				Log(LogLevel.ERROR, "X", "load failed");
				return GEM_ERROR;
			}
			return GEM_OK;
		}
		function bracedSibling(failed) {
			if (failed) {
				Log(LogLevel.ERROR, "X", "first branch");
				return GEM_OK;
			}
			if (failed) {
				return GEM_ERROR;
			}
			return GEM_OK;
		}
		function braceless(failed) {
			if (failed) {
				Log(LogLevel.ERROR, "X", "named before falling through");
			}
			if (failed) return GEM_ERROR;
			return GEM_OK;
		}
		class S {
			#saveFailed() {
				return GEM_ERROR;
			}
		}
		function marked() {
			// rule 12: exempt — every caller names the reason
			return GEM_ERROR;
		}
		function outside() {
			if (x) return false;
			if (y) return -1;
			return 0;
		}
	`;
	const rows = refusalSites(src, "<synthetic>");
	assert.deepEqual(
		rows.map((r) => [r.line, r.scope, r.reported]),
		[
			[5, "logged", true],
			[15, "bracedSibling", false],
			[23, "braceless", true],
			[28, "#saveFailed", false],
			[33, "marked", true],
		],
		"a braced sibling's log and a logging-sounding method name are not reports; " +
			"the braceless shape is the known fallback to the function body",
	);
	assert.equal(REFUSAL, "GEM_ERROR");
	assert.deepEqual(REFUSAL_DIRS, PORT_ROOTS, "only the port has this code");
});
