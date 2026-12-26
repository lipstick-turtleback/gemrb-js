// SPDX-License-Identifier: GPL-2.0-or-later
// Pure marker-counting for scripts/verify-status.mjs, split out so a unit test can pin the law
// (AGENTS.md r8: a "verified" tier means a headless test pins the behavior — r1693 W10-SVC-29).
import { existsSync } from "node:fs";
import { join } from "node:path";

/** The engine's own tests, and those that need another package as well. */
export const TEST_DIRS = [
	"packages/engine/test",
	"packages/formats/test",
	"tests/integration",
	"tests/integration/sdl",
];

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
	return TEST_DIRS.some((folder) => exists(join(folder, clean)));
}

const TEST_FILE = /[\w][\w./-]*\.test\.js/g;

/**
 * The test files a `verified` marker names.
 *
 * A marker may list more than one (`game-banter.test.js, r1569-game-banter-branches.test.js`) and may
 * carry a trailing note after the path (`r1549-actor-kit-cluster.test.js; empty-clab ERROR log restored
 * per rule 12`), so the paths are extracted from the parenthesised text instead of being taken as the
 * whole of it. Before r1827 the whole text was joined onto the test directory, so 21 correct markers
 * read as "names a file that does not exist" — false records in the *report*, not in the code.
 * @param {string} named the text inside the marker's parentheses
 * @returns {string[]} the test paths it names, in order, de-duplicated
 */
export function namedTests(named) {
	return [...new Set(String(named ?? "").match(TEST_FILE) ?? [])];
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
 * `prose` (r1858) counts one further spelling that the three tiers never saw:
 * `— verified r1332.` — a round tag instead of a test file. 128 of them sat in the tree, invisible to
 * this report, so the population read as fully accounted for while a sixth of it carried an
 * unverifiable claim. They are deliberately NOT folded into `verified` (a round is not a test) and not
 * into `reviewed` (the claim is stronger than code review); they are surfaced as their own backlog row
 * so each one can be re-pinned to a test file or dropped.
 * @param {string} txt file text
 * @param {(named: string) => boolean} [exists]
 * @returns {{unchecked: number, reviewed: number, verified: number, prose: number, unpinned: {named: string}[]}}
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
	// The name may wrap onto the next doc-block line ("unit-tested\n * (x.test.js)") — before r1867 the
	// open paren had to follow on the same line, so a wrapped marker counted as "no test named".
	const OPEN = `\\s*(?:[*/]+\\s*)?\\(`;
	for (const m of text.matchAll(
		new RegExp(`verified,${SEP}unit-tested(?:${OPEN}\\s*([^)]*?)\\s*\\))?`, "g"),
	)) {
		const named = (m[1] ?? "").trim();
		const files = namedTests(named);
		// Every named file has to exist: a marker that lists two and gets one wrong is still a false
		// record, and the report names the missing half.
		if (files.length && files.every((f) => exists(f))) verified++;
		else
			unpinned.push({
				named: files.length
					? files.filter((f) => !exists(f)).join(", ")
					: named || "(no test named)",
			});
	}
	// The stray spelling: "verified r1332", "verified r1332 (ogre MOGR)". A round tag is not a test
	// file, so this tier is reported separately and never counted as proven.
	const prose = (text.match(/verified\s+r\d+/g) || []).length;
	return { unchecked, reviewed, verified, prose, unpinned };
}
