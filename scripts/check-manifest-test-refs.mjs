// SPDX-License-Identifier: GPL-2.0-or-later
// Manifest note-test gate (AGENTS.md rule 7: figures ride the generated report, not prose).
//
// A record's `notes` is where a round explains itself, and a test named there but absent
// from the same record's `tests[]` is invisible to every generated report: `port-files.md`
// prints the record as unpinned while the prose says it is pinned. Wave 16 measured the
// size of that gap — of 492 records, 69 name a test at all, and 35 of those names were
// missing from `tests[]` across 31 records. This gate keeps it at zero.
//
// Rules:
//   - records are merged per entry across the three manifests before judging: `tests[]`
//     is the union, `notes` the concatenation (a record split across files must not fail
//     because its sibling lists the test);
//   - only `notes` can make a claim — `purpose`, `target`, `status` never do;
//   - a claim is a `*.test.js` / `*.test.mjs` token, judged by basename (notes write bare
//     names, `tests[]` writes paths);
//   - a token under `docs/tests/` is not a manifest test and is ignored, as is a bare name
//     that only resolves into that tree;
//   - a glob (`*.test.js`) is an error: name the test, not a pattern;
//   - a named test that exists in `packages/**` but is missing from `tests[]` is the
//     defect this gate exists for — fix it by listing the test, or by naming the owning
//     record instead of the file (a note that cites another module's test is the same
//     defect in a worse disguise);
//   - a name that resolves nowhere is a deleted test: also an error, unless the clause
//     that names it says `deleted` or `archived`, which is the one explicit, reviewable
//     opt-out.
//
// Usage: node --max-old-space-size=1024 scripts/check-manifest-test-refs.mjs [--root <path>]

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** The three manifests a record can live in; a split record is judged once. */
export const MANIFESTS = [
	"port-manifest.json",
	"port-manifest.done.json",
	"port-manifest.unverified.json",
];
/** A test named in a note. */
const CLAIM = /[\w./-]+\.test\.(?:js|mjs)/gu;
/** The same shape without the `g` flag, for boolean use (no lastIndex state). */
const CLAIM_ONE = /[\w./-]+\.test\.(?:js|mjs)/u;
/** A glob in a note. */
const GLOB = /\*\.test\./u;
/**
 * Clause boundaries: `;`, `·`, a newline, or a sentence-ending `.` — not the dots inside a
 * file name, which is what a naive `[.;]` split gets wrong ("…pinned in x.test.js (deleted)").
 */
function boundary(notes, at) {
	const char = notes[at];
	if (char === ";" || char === "·" || char === "\n") return true;
	return char === "." && (at + 1 === notes.length || /\s/u.test(notes[at + 1]));
}
/**
 * A run this small means the loader broke, not that the manifests emptied.
 * Measured in wave 16: 492 records, 69 of them naming a test.
 */
export const FLOOR = { records: 480, noteRecords: 60 };

const base = (path) => path.replace(/^.*\//u, "");

/** Every `*.test.js`/`*.test.mjs` under a directory, by basename. */
function testsUnder(dir) {
	const found = new Map();
	if (!existsSync(dir)) return found;
	const walk = (current) => {
		for (const entry of readdirSync(current)) {
			const full = join(current, entry);
			if (statSync(full).isDirectory()) walk(full);
			else if (/\.test\.(?:js|mjs)$/u.test(entry)) found.set(entry, full);
		}
	};
	walk(dir);
	return found;
}

/** The `packages/` test index the gate resolves against. */
export const testFiles = (root = ROOT) => testsUnder(join(root, "packages"));

/**
 * Merge the three manifests into one record per entry: union of `tests[]`, all notes.
 * @returns {Map<string, {tests: Set<string>, notes: string[], status: string}>}
 */
export function loadRecords(root = ROOT) {
	const records = new Map();
	for (const file of MANIFESTS) {
		const path = join(root, file);
		if (!existsSync(path)) continue;
		const files = JSON.parse(readFileSync(path, "utf8")).files ?? {};
		for (const [entry, record] of Object.entries(files)) {
			const merged = records.get(entry) ?? {
				tests: new Set(),
				notes: [],
				status: record.status,
			};
			for (const test of record.tests ?? []) merged.tests.add(base(test));
			if (record.notes) merged.notes.push(record.notes);
			records.set(entry, merged);
		}
	}
	return records;
}

/** The clause a name sits in: the text up to the previous/next `.;·` or newline. */
export function clauseOf(notes, at) {
	let start = at;
	let end = at;
	while (start > 0 && !boundary(notes, start - 1)) start--;
	while (end < notes.length && !boundary(notes, end)) end++;
	return notes.slice(start, end);
}

/** Does any note name any test at all? (The denominator, not a judgement.) */
function namesATest(record) {
	return record.notes.some((note) => CLAIM_ONE.test(note));
}

/**
 * Scan merged records.
 * @param {Map<string, {tests: Set<string>, notes: string[]}>} records
 * @param {{exists?: (name: string) => "packages" | "docs" | "missing"}} [options]
 */
export function scan(records, options = {}) {
	const exists = options.exists ?? (() => "packages");
	const violations = [];
	const reported = new Set();
	const push = (violation) => {
		const key = `${violation.entry}|${violation.kind}|${violation.test}`;
		if (reported.has(key)) return;
		reported.add(key);
		violations.push(violation);
	};
	let claims = 0;
	let archived = 0;
	let noteRecords = 0;
	for (const [entry, record] of records) {
		if (namesATest(record)) noteRecords++;
		const notes = record.notes.join(" ");
		if (!notes) continue;
		if (GLOB.test(notes)) push({ entry, test: "*.test.*", kind: "glob" });
		const seen = new Set();
		for (const match of notes.matchAll(CLAIM)) {
			const token = match[0];
			const name = base(token);
			if (token.startsWith("docs/tests/")) continue;
			// One claim per (entry, test): the same name can appear in two notes of a
			// record that lives in two manifests, and that is still one claim.
			if (!seen.has(name)) claims++;
			if (seen.has(name)) continue;
			seen.add(name);
			if (record.tests.has(name)) continue;
			if (exists(name) === "docs") continue;
			const clause = clauseOf(notes, match.index);
			if (exists(name) === "packages") {
				push({ entry, test: name, kind: "unlisted" });
			} else if (/\b(deleted|archived)\b/iu.test(clause)) {
				archived++;
			} else {
				push({ entry, test: name, kind: "missing" });
			}
		}
	}
	return { records: records.size, noteRecords, claims, archived, violations };
}

/** Scan the real tree: `packages/**` first, then `docs/tests/**` as the ignored tree. */
export function scanTree(root = ROOT) {
	const packages = testFiles(root);
	const docs = testsUnder(join(root, "docs", "tests"));
	const exists = (name) => {
		if (packages.has(name)) return "packages";
		return docs.has(name) ? "docs" : "missing";
	};
	return scan(loadRecords(root), { exists });
}

function main(argv) {
	const at = argv.indexOf("--root");
	const root = at >= 0 ? argv[at + 1] : ROOT;
	const result = scanTree(root);
	if (result.records < FLOOR.records || result.noteRecords < FLOOR.noteRecords) {
		console.error(
			`check-manifest-test-refs: only ${result.records} records / ${result.noteRecords} naming a test — the loader broke, not the tree`,
		);
		return 1;
	}
	if (result.violations.length) {
		for (const violation of result.violations) {
			const why =
				violation.kind === "unlisted"
					? "is missing from tests[] — list it, or name the owning record instead"
					: violation.kind === "missing"
						? "names a test that is not in the tree — say deleted/archived in the clause, or drop it"
						: "a glob is not a claim — name the test";
			console.error(`check-manifest-test-refs: ${violation.entry}: ${violation.test} ${why}`);
		}
		console.error(
			`check-manifest-test-refs: ${result.violations.length} violation(s) of ${result.claims} claim(s)`,
		);
		return 1;
	}
	console.log(
		`check-manifest-test-refs: ${result.records} records, ${result.noteRecords} naming a test, ${result.claims} claim(s) (${result.archived} archived), 0 violations`,
	);
	return 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
	process.exitCode = main(process.argv.slice(2));
}
