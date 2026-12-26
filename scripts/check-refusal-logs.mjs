#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Refusal-report guard (AGENTS.md rule 12, second half): "Every error, refusal, guard
// early-return, `false`/`GEM_ERROR` result and caught exception must emit a log line
// that names what failed and why, with context such as the path, slot or actor."
//
// `scripts/check-catch-logs.mjs` covers the caught-exception half. This one covers the
// `GEM_ERROR` half, and only that code: `GEM_ERROR` is the engine's one unambiguous
// refusal value (`core/errors.js`), so the population is 37 sites, small enough to
// audit by reading once and cheap enough to keep honest afterwards. `false`/`-1` are
// deliberately out of scope — a `false` is a refusal in one function and an ordinary
// answer in the next, which makes any static rule over them a false-positive machine.
//
// The contract, at *branch* granularity: a `return GEM_ERROR` is acceptable when the
// innermost block that holds it logs the failure, or its function carries a
// `rule 12: exempt` marker explaining who reports instead. Function granularity
// was the first version and it was too weak to be worth running: a function with several
// refusals passed on one log, and deleting that log still passed because a sibling branch
// logged.
//
// Reviewed at r2156 rather than guessed: the r2156 sweep found 10 unlogged functions,
// fixed six (`SaveGameAREExtractor.copyRetainedAREs`/`extractByEntry` ×3 and
// `BIFImporter.openArchive`/`readBIF` ×4 — every one an upstream-silent refusal that
// loses a save area or a whole archive), and marked two (`extractARE`'s pass-through
// and `SaveGameIterator.#saveFailed`, whose callers name the slot).
//
// Bounds (rule 21): one linear mask pass per file plus brace-matched scope matching;
// no recursion over input, no backtracking regex.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { blockAt, logsIn, maskLiterals, maskSource } from "./check-catch-logs.mjs";
import { PORT_ROOTS } from "./port-roots.mjs";

const ROOT = join(import.meta.dirname, "..");

/** Where refusals live: only the port knows `GEM_ERROR`. */
export const SCAN_DIRS = PORT_ROOTS;

/** Code that means "this call failed" for the whole engine. */
export const REFUSAL = "GEM_ERROR";

/** A scope opening must not be a control-flow block. */
const NOT_A_FUNCTION = new Set([
	"if",
	"for",
	"while",
	"switch",
	"catch",
	"do",
	"else",
	"try",
	"with",
]);

/** The documented-exemption marker, same spelling as the catch guard's. */
export const MARKER = /rule\s*12:\s*exempt/iu;

/**
 * The nearest enclosing function-like block for a byte offset.
 * @param {string} masked masked source
 * @param {number} index byte offset of interest
 * @returns {{ name: string, start: number, end: number } | null}
 */
export function enclosingScope(masked, index) {
	const re =
		/(?:(?:export\s+)?(?:async\s+)?function\s+(?<fn>[A-Za-z_$][\w$]*)|(?:^|\n)\s*(?:async\s+)?(?:static\s+)?(?<method>#?[A-Za-z_$][\w$]*)\s*\([^()]*\)\s*\{)/gu;
	let best = null;
	for (const match of masked.matchAll(re)) {
		const name = match.groups?.fn ?? match.groups?.method ?? "";
		if (!match.groups?.fn && NOT_A_FUNCTION.has(name)) continue;
		const body = blockAt(masked, match.index);
		if (body.start < 0) continue;
		if (body.start < index && body.end > index && (!best || body.start > best.start)) {
			best = { name, start: body.start, end: body.end };
		}
	}
	return best;
}

/**
 * The innermost `{…}` block that contains a byte offset, or null at module level.
 * @param {string} masked masked source
 * @param {number} index byte offset of interest
 * @returns {{ start: number, end: number } | null}
 */
export function innermostBlock(masked, index) {
	const stack = [];
	for (let i = 0; i < index; i++) {
		if (masked[i] === "{") stack.push(i);
		else if (masked[i] === "}") stack.pop();
	}
	if (!stack.length) return null;
	const block = blockAt(masked, stack.at(-1));
	return block.end > index ? block : null;
}

/**
 * Every `return GEM_ERROR` in one file with its reporting verdict. Branch level: the
 * innermost block holding the return must log it, or the function carries the marker.
 * @param {string} src source text
 * @param {string} [file] path used in the returned records
 * @returns {{ file: string, line: number, scope: string, reported: boolean }[]}
 */
export function refusalSites(src, file = "<inline>") {
	const masked = maskSource(src);
	const rows = [];
	const re = /\breturn\s+GEM_ERROR\s*;/gu;
	for (const match of masked.matchAll(re)) {
		const inner = innermostBlock(masked, match.index);
		const scope = enclosingScope(masked, match.index);
		const marked = scope ? MARKER.test(maskLiterals(src.slice(scope.start, scope.end))) : false;
		// Only the block that holds the refusal counts: a log in a sibling branch, or a
		// method whose *name* contains a logging word (`#saveFailed`), is not a report.
		const reported = marked || (inner !== null && logsIn(masked.slice(inner.start + 1, inner.end)));
		rows.push({
			file,
			line: src.slice(0, match.index).split("\n").length,
			scope: scope?.name ?? "<module>",
			reported,
		});
	}
	return rows;
}

/**
 * Walk the scanned tree.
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
			console.error(`check-refusal-logs: cannot read ${dir}: ${error?.message ?? error}`);
			return;
		}
		entries.sort();
		for (const name of entries) {
			if (name === "node_modules" || name === "data" || name === "dist") continue;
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
	const rows = files.flatMap((path) =>
		refusalSites(readFileSync(path, "utf8"), relative(ROOT, path)),
	);
	const silent = rows.filter((row) => !row.reported);
	console.log(
		`check-refusal-logs: ${rows.length} \`return ${REFUSAL}\` site(s) in ${files.length} files, ${silent.length} unlogged`,
	);
	for (const row of silent) {
		console.error(
			`  ${row.file}:${row.line}: ${row.scope}() returns ${REFUSAL} without a log or a "rule 12: exempt" marker`,
		);
	}
	if (silent.length) {
		console.error("Rule 12: a refusal names what failed and why — log it, or say who does.");
		process.exitCode = 1;
	}
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
