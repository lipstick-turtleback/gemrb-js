// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Pages: docs/engine/verification/known-issues.md — "Lookup misses in the platform adapters
 * (rule 12 audit, r1632 — closed)" — and packages/engine-docs/mechanics/runtime/logging.md — "What
 * rule 12's two gates actually check". Filed under runtime/ because coverage.js pairs every
 * docs test with a mechanics page by path; the law is the rule-12 gate's, the census is the
 * known-issues page's.
 *
 * What the page claims, and what this pins:
 *   1. neither platform adapter package has a silent `catch` body left — verified with the
 *      catch gate's own scanner (`scripts/check-catch-logs.mjs:188–217`, `scanSource`), not a
 *      reimplementation of its rule;
 *   2. the four ex-`silent-by-contract` sites the page's table names all report today:
 *      `platform-web/src/filesystem.js:129` (logs), `cache-filesystem.js:88` (logs),
 *      `save-filesystem.js:102` (rethrows), `http-filesystem.js:176/204` (logs) — and
 *      `#statSync` (`:218`) has no catch at all, which is the row's point;
 *   3. the `save-filesystem` manifest catch rethrows anything that is not `NotFoundError`.
 *
 * No engine object is built: these are source-level laws, so the fixture is the tree.
 */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { scanSource } from "../../../../scripts/check-catch-logs.mjs";

const ROOT = new URL("../../../../", import.meta.url).pathname;
const PACKAGES = ["packages/platform-web/src", "packages/platform-node/src"];

/** Every `.js` under a package's `src`, sorted, one bounded walk. */
function sources(dir) {
	const out = [];
	const walk = (rel) => {
		const entries = readdirSync(join(ROOT, rel), { withFileTypes: true });
		for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
			if (entry.name === "node_modules") continue;
			const child = `${rel}/${entry.name}`;
			if (entry.isDirectory()) walk(child);
			else if (entry.name.endsWith(".js")) out.push(child);
		}
	};
	walk(dir);
	return out;
}

const rows = PACKAGES.flatMap((dir) =>
	sources(dir).flatMap((file) => scanSource(readFileSync(join(ROOT, file), "utf8"), file)),
);

test("no silent catch body remains in either platform adapter package", () => {
	assert.ok(rows.length > 30, `the population is real, not an empty walk (${rows.length})`);
	assert.deepEqual(
		rows.filter((row) => row.silent),
		[],
		"rule 12: every body logs or rethrows (the page states zero silent bodies)",
	);
	const unmarked = rows.filter((row) => row.why === "rule 12 marker");
	assert.deepEqual(unmarked, [], "none of them needs the marker, so none may carry it");
});

test("the four ex-silent sites the page names all report today", () => {
	const byFile = (name) => rows.filter((row) => row.file.endsWith(name));
	const files = [
		"packages/platform-web/src/filesystem.js",
		"packages/platform-web/src/cache-filesystem.js",
		"packages/platform-web/src/http-filesystem.js",
	];
	for (const file of files) {
		const fileRows = byFile(file);
		assert.ok(fileRows.length > 0, `${file} has a catch`);
		assert.ok(
			fileRows.some((row) => row.why === "logs"),
			`${file}: at least one body logs (the miss path the page says reports)`,
		);
	}
	const save = byFile("packages/platform-web/src/save-filesystem.js");
	assert.ok(
		save.some((row) => row.why === "rethrows"),
		"save-filesystem's manifest catch rethrows",
	);
	const saveText = readFileSync(join(ROOT, "packages/platform-web/src/save-filesystem.js"), "utf8");
	assert.match(
		saveText,
		/if \(error\.name === "NotFoundError"\) return emptyOverlay\(\);\s*\n\s*throw error;/,
		"only NotFoundError returns the empty overlay; anything else is rethrown",
	);
});

test("`http-filesystem`'s #statSync has no catch — it is a null-returning lookup", () => {
	const file = "packages/platform-web/src/http-filesystem.js";
	const text = readFileSync(join(ROOT, file), "utf8");
	const start = text.indexOf("#statSync(relPosix) {");
	assert.notEqual(start, -1, "#statSync exists");
	// Bounded brace walk over one method body (rule 21: no unbounded scan).
	let depth = 0;
	let end = start;
	for (; end < text.length; end++) {
		if (text[end] === "{") depth++;
		else if (text[end] === "}" && --depth === 0) break;
	}
	const body = text.slice(start, end);
	assert.ok(body.length < 800, "one method body, not the whole file");
	assert.equal(body.includes("catch"), false, "#statSync carries no catch");
	assert.ok(body.includes("return null"), "a miss is the null return the page describes");
	// And the two listing-fetch catches that DO exist in this file report.
	const httpRows = rows.filter((row) => row.file.endsWith(file));
	assert.ok(
		httpRows.every((row) => !row.silent),
		"every http-filesystem catch reports",
	);
});
