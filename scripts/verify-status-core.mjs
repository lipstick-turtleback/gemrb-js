// SPDX-License-Identifier: GPL-2.0-or-later
// Pure marker-counting for scripts/verify-status.mjs, split out so a unit test can pin the law
// (AGENTS.md r8: a "verified" tier means a headless test pins the behavior — r1693 W10-SVC-29).
import { existsSync } from "node:fs";
import { join } from "node:path";

export const TEST_DIR = "packages/engine/test";

/**
 * Does the test file a `verified` marker names actually exist?
 * Accepts `x.test.js`, `test/x.test.js` and a nested `helpers/x.test.js`.
 * @param {string} named the text inside the marker's parentheses
 * @param {(path: string) => boolean} [exists] injectable for tests
 * @returns {boolean}
 */
export function testExists(named, exists = existsSync) {
	const clean = String(named ?? "")
		.trim()
		.replace(/^\.?\//, "")
		.replace(/^test\//, "");
	if (!clean) return false;
	return exists(join(TEST_DIR, clean));
}

/** Word-wrap tolerance between the marker's words (r1217: wrapped markers like
 * "Unverified, mechanically\n * translated." escaped the tiers). */
const SEP = "\\s+(?:[*/]+\\s+)?";

/**
 * Count the three marker tiers in one file's text.
 *
 * `verified` only counts when the marker NAMES a test file that exists — the pre-r1693 regex
 * counted the bare phrase, so a false marker inflated the reported parity with nothing behind it.
 * Markers that fail that test are returned as `unpinned` instead of being counted (and the report
 * lists them), so debt stays visible rather than silently rounding up.
 * @param {string} txt file text
 * @param {(named: string) => boolean} [exists]
 * @returns {{unchecked: number, reviewed: number, verified: number, unpinned: {named: string}[]}}
 */
export function countMarkers(txt, exists = testExists) {
	const text = String(txt);
	// Both unchecked phrasings in use: "unverified, mechanically translated" and
	// "mechanical port, unverified" (the latter went uncounted before r1319).
	const unchecked =
		(text.match(new RegExp(`unverified,${SEP}mechanically${SEP}translated`, "gi")) || []).length +
		(text.match(new RegExp(`mechanical${SEP}port,${SEP}unverified`, "gi")) || []).length;
	const reviewed = (text.match(new RegExp(`reviewed${SEP}against${SEP}upstream`, "g")) || [])
		.length;
	const unpinned = [];
	let verified = 0;
	for (const m of text.matchAll(
		new RegExp(`verified,${SEP}unit-tested\\s*(?:\\(\\s*([^)]*?)\\s*\\))?`, "g"),
	)) {
		const named = m[1] ?? "";
		if (named && exists(named)) verified++;
		else unpinned.push({ named: named || "(no test named)" });
	}
	return { unchecked, reviewed, verified, unpinned };
}
