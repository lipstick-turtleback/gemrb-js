#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Spec-cite guard: `docs/engine/mechanics/**` is the *law* the port is written against
// (AGENTS.md rule 10 — "later work cites the docs and must not re-read upstream C++ for
// questions the docs already answer"), so a cite in a spec has to be resolvable against
// the vendored oracle. `scripts/check-oracle-cites.mjs` deliberately leaves `docs/` out
// of scope because the decision log and the audit reports record history: a dated entry
// quoting a range as it stood must not be rewritten. Specs are the other case — they are
// read *now*, as instructions — so they are checked here.
//
// The r2159 measurement: 2 628 cites in 55 spec files, **19 unresolvable**, in two shapes
// and both worth a rule:
//   1. **A path remembered rather than looked up** (14). `core/Game/Game.cpp`,
//      `core/Map/Map.cpp`, `core/View.cpp`, `core/GUIScriptInterface.cpp`,
//      `plugins/GUIFactory/…`, `Scriptable/Actions.cpp`, `Scriptable/PSTOpcodes.cpp`,
//      `plugins/CreImporter/…` (case), and one file that does not exist at all
//      (`misc/Globals.h`, the `hour_sec`/`hour_size` constants — they are
//      `core/Interface.cpp:908–909`). Every one of them was a plausible upstream layout
//      that the vendored tree does not have.
//   2. **A span that overruns the file by a few lines** (3). `GUIAnimation.cpp:14–95` in an
//      84-line file, `Tooltip.cpp:109–130` in 128, `SAVImporter.cpp:83–132` in 129.
//
// Resolution is deliberately generous about *which* file: the oracle carries same-named
// files in several plugins (`GUIJRNL.py` exists in both `GUIScripts/` and
// `GUIScripts/pst/`), so a cite passes when **any** candidate satisfies the span. What is
// not generous is the span itself: `1 ≤ start ≤ end ≤ lineCount`, and a cite that names a
// directory must match that directory as a path suffix.
//
// Bounds (rule 21): one pass per spec file, a basename index built once, no recursion.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** The oracle checkout (read-only, local only — never shipped). */
export const ORACLE = resolve(ROOT, "_blobs_/gemrb-master/gemrb");

/** The mechanics pages are the law (rule 25); the decision log and audit reports are history. */
export const SCAN_DIR = join(ROOT, "docs/engine/mechanics");

/** `File.cpp:123`, `File.cpp:123–130`, `File.cpp:123-130`. */
export const CITE = /\b([A-Za-z0-9_./-]+\.(?:cpp|h|py|mly|ids)):(\d+)(?:[–-](\d+))?/gu;

/** Floors: the r2159 measurement found 2 628 cites in 55 files. Below them, the parse broke. */
export const FLOORS = { cites: 2500, files: 50 };

/**
 * Index every oracle file by basename.
 * @param {string} [root] oracle root
 * @returns {Map<string, string[]>} basename → absolute paths
 */
export function indexOracle(root = ORACLE) {
	const index = new Map();
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir);
		} catch (error) {
			// Rule 12: a missing oracle is reported, never treated as "no cites".
			console.error(`check-spec-cites: cannot read ${dir}: ${error?.message ?? error}`);
			return;
		}
		for (const name of entries) {
			const path = join(dir, name);
			const stat = statSync(path);
			if (stat.isDirectory()) walk(path);
			else index.set(name, [...(index.get(name) ?? []), path]);
		}
	};
	walk(root);
	return index;
}

/**
 * Does a cite resolve against the oracle?
 * @param {string} cite the file part as written (`core/Game/Game.cpp`)
 * @param {number} start first line
 * @param {number} end last line (may equal start)
 * @param {Map<string, string[]>} index from `indexOracle`
 * @returns {boolean}
 */
export function resolves(cite, start, end, index) {
	let candidates = index.get(basename(cite)) ?? [];
	if (cite.includes("/")) {
		// A named directory must be a path suffix of the real file.
		const suffix = `/${cite}`;
		candidates = candidates.filter((path) => path.replaceAll("\\", "/").endsWith(suffix));
	}
	for (const path of candidates) {
		let text;
		try {
			text = readFileSync(path, "utf8");
		} catch (error) {
			console.error(`check-spec-cites: cannot read ${path}: ${error?.message ?? error}`);
			continue;
		}
		const lines = text.split("\n").length;
		if (start >= 1 && end >= start && end <= lines) return true;
	}
	return false;
}

/**
 * The unresolvable cites of one spec text.
 * @param {string} text markdown
 * @param {Map<string, string[]>} index from `indexOracle`
 * @param {string} [file] spec path for the records
 * @returns {{ file: string, cite: string, line: number }[]}
 */
export function specProblems(text, index, file = "<inline>") {
	const out = [];
	for (const match of text.matchAll(CITE)) {
		const [full, cite, startText, endText] = match;
		const start = Number(startText);
		const end = endText ? Number(endText) : start;
		if (resolves(cite, start, end, index)) continue;
		out.push({ file, cite: full, line: text.slice(0, match.index).split("\n").length });
	}
	return out;
}

/** Every spec file, in a deterministic order. */
export function specFiles(root = SCAN_DIR) {
	return readdirSync(root, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
		.map((entry) => join(entry.parentPath, entry.name))
		.sort();
}

function main() {
	const index = indexOracle();
	const files = specFiles();
	let cites = 0;
	const problems = [];
	for (const path of files) {
		const text = readFileSync(path, "utf8");
		cites += [...text.matchAll(CITE)].length;
		problems.push(...specProblems(text, index, relative(ROOT, path)));
	}
	console.log(
		`check-spec-cites: ${cites} cite(s) in ${files.length} spec files, ${problems.length} unresolvable`,
	);
	for (const problem of problems) {
		console.error(
			`  ${problem.file}:${problem.line}: ${problem.cite} does not resolve against the oracle`,
		);
	}
	let failed = false;
	if (problems.length) {
		console.error("A spec cite must be resolvable: the specs are read as the law, not as history.");
		failed = true;
	}
	if (cites < FLOORS.cites || files.length < FLOORS.files) {
		console.error(
			`check-spec-cites: only ${cites} cite(s) in ${files.length} file(s) — the parse or the tree is broken (floors ${FLOORS.cites}/${FLOORS.files})`,
		);
		failed = true;
	}
	if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
