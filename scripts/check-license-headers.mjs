#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// License-header guard (AGENTS.md rule 2, "License hygiene"): this project is a
// behavioral port of GPL-2.0-or-later code, so every source file it ships carries
// the identifier. Nothing checked that. `port-files.mjs` seeds the line for a new
// mirror and preserves an existing one, but it never repairs a file that has none,
// so a module created by hand stayed headerless forever — 83 of them had, including
// the vendored GemRB tables and the whole archived tree.
//
// The rule: every `.js`/`.mjs` in the repository has an
// `SPDX-License-Identifier: GPL-2.0-or-later` line within its first
// HEADER_WINDOW lines. `_archive_/` is included (it is committed GPL code, even
// though the gate excludes it from build/lint/test per rule 6) and so are tests;
// only the excluded trees below are skipped. There is no allowlist: a file without
// the line is a bug to fix, not an exception to record.
//
// Where the line sits is deliberately not fixed. Most files put it first, some put
// it after the generated GemRB metadata block or inside their port note — the
// window accepts all of those, because moving 52 description blocks to satisfy a
// checker would churn far more than it proves.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** Trees that are not this project's own source: game data and vendored blobs
 * (`_blobs_`), throwaway probes (`grb-tmp`), build/test output, VCS metadata. */
const SKIP = new Set([
	"node_modules",
	"_blobs_",
	"grb-tmp",
	"test-results",
	"dist",
	"coverage",
	".git",
]);

/** The identifier every file must carry, exactly. */
export const LICENSE = "GPL-2.0-or-later";

/** How far into a file the identifier may sit (the deepest today is line 67). */
export const HEADER_WINDOW = 120;

/** Below this many files the walk is broken, not the tree (2 040 today). */
export const FLOOR = 1900;

const SOURCE = /\.(?:mjs|js)$/u;
const IDENTIFIER = /^\s*(?:\/\/|\*|\/\*)\s*SPDX-License-Identifier:\s*(\S+)/u;

/**
 * Every `.js`/`.mjs` under `root`, excluding the SKIP trees.
 * @param {string} root
 * @param {string} [base] directory being walked (defaults to root)
 * @returns {string[]} paths relative to `root`
 */
export function collectSources(root, base = root) {
	const found = [];
	let entries;
	try {
		entries = readdirSync(base, { withFileTypes: true });
	} catch (error) {
		// A tree that cannot be listed is a scan failure, never "nothing to check" (rule 12).
		throw new Error(`check-license-headers: cannot list ${base}: ${error.message}`);
	}
	for (const entry of entries) {
		if (entry.isDirectory()) {
			if (SKIP.has(entry.name)) continue;
			found.push(...collectSources(root, join(base, entry.name)));
		} else if (entry.isFile() && SOURCE.test(entry.name)) {
			found.push(relative(root, join(base, entry.name)).split(sep).join("/"));
		}
	}
	return found;
}

/**
 * Find the license identifier in a file's head.
 * @param {string} text file contents
 * @returns {{ line: number, value: string } | null} null when there is none
 */
export function findIdentifier(text) {
	const lines = text.split("\n", HEADER_WINDOW);
	for (let i = 0; i < lines.length; i++) {
		const match = IDENTIFIER.exec(lines[i]);
		if (match) return { line: i + 1, value: match[1] };
	}
	return null;
}

/**
 * Scan a tree for license-header problems.
 * @param {string} root repository root
 * @param {{ floor?: number }} [options] `floor: 0` scans a fixture tree, where the
 *   repository-wide non-vacuity floor would only add noise
 * @returns {{ files: string[], problems: { file: string, line: number, why: string, text: string }[] }}
 */
export function scanHeaders(root, { floor = FLOOR } = {}) {
	const files = collectSources(root);
	const problems = [];
	if (files.length < floor) {
		problems.push({
			file: root,
			line: 1,
			why: `the walk found ${files.length} source files, below the ${floor} floor`,
			text: "the scan is broken, not the tree",
		});
	}
	for (const file of files) {
		let text;
		try {
			text = readFileSync(join(root, file), "utf8");
		} catch (error) {
			problems.push({ file, line: 1, why: `cannot read: ${error.message}`, text: "" });
			continue;
		}
		const found = findIdentifier(text);
		if (!found) {
			problems.push({
				file,
				line: 1,
				why: `no SPDX-License-Identifier in the first ${HEADER_WINDOW} lines`,
				text: `expected: // SPDX-License-Identifier: ${LICENSE}`,
			});
			continue;
		}
		if (found.value !== LICENSE) {
			problems.push({
				file,
				line: found.line,
				why: `SPDX-License-Identifier is "${found.value}", not "${LICENSE}"`,
				text: `line ${found.line}`,
			});
		}
	}
	return { files, problems };
}

if (import.meta.main) {
	const { files, problems } = scanHeaders(ROOT);
	for (const p of problems) console.log(`ERROR ${p.file}:${p.line}  [${p.why}]  ${p.text}`);
	console.log(`\nlicense headers: ${problems.length} problem(s) in ${files.length} source files`);
	process.exit(problems.length > 0 ? 1 : 0);
}
