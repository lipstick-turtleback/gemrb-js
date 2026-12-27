#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Loop-bound guard (AGENTS.md rule 21): "Each loop must have a provable progress
// argument; where upstream GemRB has its own bound (queue sizes, retry counts, path
// lengths), port that bound and cite it (File.cpp:NNNN), never invent a larger one."
//
// A `for` with a condition carries its own argument. `while (true)` and `for (;;)` do
// not: the escape is inside the body, sometimes several branches deep, and that is
// exactly the shape a later edit can break without failing anything. The engine has 20
// of them (19 after the review, one of which — `Scriptable.ProcessActions` — carries a
// rule-21 cap upstream does not have). Each now carries a `bound:` comment **on the line
// above the loop** stating why it terminates. The r2157 read found every one of them
// sound; the guard is what keeps them that way.
//
// Why a comment and not a static proof: a dataflow argument over "does this variable
// strictly advance" is not decidable in a few hundred lines, and a checker that gets it
// wrong is worse than none. The comment forces the review to happen once, in the place a
// future reader is standing; the guard forces the *next* unbounded loop to be reviewed
// before it lands. That is the same trade `check-refusal-logs` makes.
//
// Shape: the loop keyword may be `while (true)`, `while(true)`, `for (;;)` or
// `for(;;)`. The annotation is a comment containing `bound:` within the two lines
// before the loop (a doc comment above the enclosing function does not count — the
// window is deliberately tight).
//
// Bounds of the guard itself (rule 21): one linear pass per file, no recursion.

import { globSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** Trees that run game code. `data/` is generated tables, `dist/` is build output. */
export const SCAN_DIRS = [
	...globSync("packages/{*/src,shadow-finder-training/{commands,examples,learning,reports}}", {
		cwd: ROOT,
	}).sort(),
	"apps/game",
];

/** Directories under a scanned tree that hold no hand-written source. */
export const SKIP_DIRS = new Set(["node_modules", "dist", "data"]);

/** An unbounded-looking loop header. */
export const UNBOUNDED = /\b(?:while\s*\(\s*true\s*\)|for\s*\(\s*;\s*;\s*\))/gu;

/** The annotation the review has to leave behind. */
export const MARKER = /\bbound:/iu;

/** How many lines above the loop the annotation may sit. */
export const WINDOW = 2;

/**
 * Every unbounded-looking loop in one source text and whether it is annotated.
 * @param {string} src source text
 * @param {string} [file] path used in the returned records
 * @returns {{ file: string, line: number, annotated: boolean }[]}
 */
export function loopSites(src, file = "<inline>") {
	const lines = src.split("\n");
	const rows = [];
	for (const match of src.matchAll(UNBOUNDED)) {
		const line = src.slice(0, match.index).split("\n").length;
		const window = lines.slice(Math.max(0, line - 1 - WINDOW), line).join("\n");
		rows.push({ file, line, annotated: MARKER.test(window) });
	}
	return rows;
}

/**
 * Walk the scanned trees in a deterministic order.
 * @param {string} [root] repository root
 * @returns {string[]} absolute file paths
 */
export function sourceFiles(root = ROOT) {
	const out = [];
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir);
		} catch (error) {
			// Rule 12: a missing tree is reported, never skipped quietly.
			console.error(`check-loop-bounds: cannot read ${dir}: ${error?.message ?? error}`);
			return;
		}
		entries.sort();
		for (const name of entries) {
			if (SKIP_DIRS.has(name)) continue;
			const path = join(dir, name);
			const stat = statSync(path);
			if (stat.isDirectory()) walk(path);
			else if (name.endsWith(".js")) out.push(path);
		}
	};
	for (const dir of SCAN_DIRS) walk(join(root, dir));
	return out;
}

function main() {
	const files = sourceFiles();
	const rows = files.flatMap((path) => loopSites(readFileSync(path, "utf8"), relative(ROOT, path)));
	const unannotated = rows.filter((row) => !row.annotated);
	console.log(
		`check-loop-bounds: ${rows.length} unbounded-looking loop(s) in ${files.length} files, ${unannotated.length} without a \`bound:\` line`,
	);
	for (const row of unannotated) {
		console.error(
			`  ${row.file}:${row.line}: \`while (true)\`/\`for (;;)\` with no \`bound:\` line above it`,
		);
	}
	if (unannotated.length) {
		console.error("Rule 21: state the loop's progress argument, or give it a bound.");
		process.exitCode = 1;
	}
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
