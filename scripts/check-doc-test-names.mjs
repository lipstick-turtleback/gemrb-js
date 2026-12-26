// SPDX-License-Identifier: GPL-2.0-or-later
// Doc test-name gate (AGENTS.md rules 1 and 18, lesson 61).
//
// A page that says "pinned by `foo.test.js`" is making a claim about this repository: the file
// exists and it pins this law. Lesson 61 recorded the loudest case — `tick-spine.test.js` was
// named as a pin for rounds and the file has never existed — and the live pages still name a test
// on almost every section. Nothing checked the names: `check-doc-links` reads markdown links (a
// bare backticked name is not a link), `check-test-pins` reads the source tree, and
// `check-doc-commands` reads `npm run` commands.
//
// Measured when the gate landed (wave 25): 118 live pages name `*.test.js` 30 times out of a
// resolved set; every one resolves once the three historical families are exempted, and the
// exemptions are named laws, not escape hatches:
//
//   1. **The retired sim.** `@grb/sim` was deleted after `26dbfabf`, and mechanics pages cite its
//      old tests as history ("the retired sim's `equip-real-disc.test.js` pinned…"). The sentence
//      says so, so the gate reads the line, not just the name.
//   2. **`parity-recheck-plan.md` is a log, and says it is one** in its own header: test names in
//      it are "as they were written then: several (`tick-spine.test.js`, …) never existed". A
//      record of claims is not a pin index.
//   3. **Append-only history** (`decisions.md`, `found-issues-archive.md`, `docs/engine/archive/`)
//      is verbatim and is never edited to match today's tree (rule 18).
//
// The FLOOR guards the scanner: a run that resolves 0 names, or that finds suspiciously few test
// files on disk, would otherwise pass by reading nothing.
//
// Usage: node --max-old-space-size=1024 scripts/check-doc-test-names.mjs [--root <path>]

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Where names may be cited (pages a reader is expected to act on). */
export const DOCS = ["docs", "packages/engine-docs"];
/** Verbatim history and the declared historical log — never rewritten to match today's tree. */
export const SKIP_FILES = [
	"docs/engine/decisions.md",
	"docs/engine/found-issues-archive.md",
	"docs/engine/parity-recheck-plan.md",
	"docs/engine/remaining-parts-plan.md",
];
/** Directory names whose subtrees are history. */
export const SKIP_DIRS = [
	"archive",
	"node_modules",
	".git",
	"_tmp_",
	"grb-tmp",
	"_blobs_",
	"_refs_",
];

/** A test-file name as a page writes it. */
const NAME = /([A-Za-z0-9][A-Za-z0-9_.-]*\.test\.js)/gu;
/**
 * The cue words that say a name is history rather than a live pin. Two measured families: the
 * retired `@grb/sim`'s own tests, and the lesson-61 example, which names a file precisely to
 * record that it never existed.
 */
const RETIRED = /retired sim|never existed|no such test/iu;

/**
 * Measured at landing (wave 25): 1,265 resolved names, 1,684 test files on disk. Both floors sit
 * far below that on purpose — they only guard the scanner, they are not counts to keep current.
 */
export const FLOOR = { names: 50, files: 400 };

/** Every `*.test.js` basename in the tree, skipping history and vendored trees. */
export function testFiles(root) {
	const found = new Set();
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (SKIP_DIRS.includes(entry.name)) continue;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (entry.name.endsWith(".test.js")) found.add(entry.name);
		}
	};
	walk(join(root, "packages"));
	walk(join(root, "apps"));
	walk(join(root, "scripts"));
	for (const folder of DOCS) walk(join(root, folder));
	walk(join(root, "tests"));
	walk(join(root, "tools"));
	return found;
}

/**
 * The line numbers that sit in a paragraph carrying a history cue.
 *
 * A sentence wraps, and both measured cases put the cue on the line *before* the name, so the
 * check is per paragraph (blank-line separated), not per line.
 * @param {string[]} lines
 * @returns {Set<number>}
 */
export function retiredLines(lines) {
	const out = new Set();
	let start = null;
	let cue = false;
	const flush = (end) => {
		if (start === null || !cue) return;
		for (let i = start; i < end; i += 1) out.add(i);
	};
	lines.forEach((line, index) => {
		if (line.trim() === "") {
			flush(index);
			start = null;
			cue = false;
			return;
		}
		if (start === null) start = index;
		if (RETIRED.test(line)) cue = true;
	});
	flush(lines.length);
	return out;
}

/** Every markdown page that a reader is expected to act on. */
export function pages(root) {
	const out = [];
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (SKIP_DIRS.includes(entry.name)) continue;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (entry.name.endsWith(".md")) out.push(path);
		}
	};
	for (const folder of DOCS) walk(join(root, folder));
	return out.sort();
}

/**
 * Audit the doc test names against the tree.
 * @param {{root?: string, floor?: typeof FLOOR, read?: (path: string) => string,
 *   list?: (root: string) => string[], files?: (root: string) => Set<string>}} [options]
 * @returns {{checked: number, files: number, problems: {page: string, line: number,
 *   name: string, why: string}[]}}
 */
export function audit(options = {}) {
	const {
		root = ROOT,
		floor = FLOOR,
		read = (path) => readFileSync(path, "utf8"),
		list = pages,
		files = testFiles,
	} = options;
	const known = files(root);
	const problems = [];
	let checked = 0;
	for (const page of list(root)) {
		const rel = relative(root, page).split("\\").join("/");
		if (SKIP_FILES.includes(rel)) continue;
		const text = read(page);
		const lines = text.split("\n");
		const retired = retiredLines(lines);
		lines.forEach((line, index) => {
			if (retired.has(index)) return;
			for (const match of line.matchAll(NAME)) {
				const name = match[1];
				// A naming *pattern* (`.bg2ee.test.js`, `map-*.test.js`) is not a name: the
				// character before it says so, and a pattern has almost nothing before the suffix.
				const before = match.index === 0 ? "" : line[match.index - 1];
				if (before === "." || before === "*") continue;
				if (name.length < ".test.js".length + 3) continue;
				checked += 1;
				if (!known.has(name))
					problems.push({
						page: rel,
						line: index + 1,
						name,
						why: "no such test file in the tree",
					});
			}
		});
	}
	if (checked < floor.names)
		problems.push({
			page: "(scan)",
			line: 0,
			name: `${checked} name(s)`,
			why: `read fewer names than the ${floor.names} floor — the scan is not seeing the pages`,
		});
	if (known.size < floor.files)
		problems.push({
			page: "(scan)",
			line: 0,
			name: `${known.size} test file(s)`,
			why: `found fewer files than the ${floor.files} floor — the scanner is not walking the tree`,
		});
	return { checked, files: known.size, problems };
}

/** CLI entry: report and exit non-zero on a problem. */
function main() {
	const rootFlag = process.argv.indexOf("--root");
	const root = rootFlag === -1 ? ROOT : process.argv[rootFlag + 1];
	const { checked, files: fileCount, problems } = audit({ root });
	for (const problem of problems)
		console.error(
			`check-doc-test-names: ${problem.page}:${problem.line} names \`${problem.name}\` — ${problem.why}`,
		);
	console.log(
		`check-doc-test-names: ${checked} name(s) checked against ${fileCount} test file(s), ${problems.length} problem(s)`,
	);
	return problems.length === 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
	process.exitCode = main() ? 0 : 1;
}
