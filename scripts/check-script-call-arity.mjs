#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Script-call arity guard: every `svc.<Name>(…)` in the ported GUI scripts must pass no more
// arguments than the binding's own table entry declares (minus the leading `gs`).
//
// Why this exists (found-issues row R20-TEST-03): a GUI test double took three parameters where
// the ported binding takes four, so the extended-strength path silently dropped `ex` and the test
// stayed green. A *stub's* arity cannot be checked from here — that is the row's other half — but
// the production half can: a call site that passes more arguments than the binding declares is
// exactly the defect the double was standing in for, and `check-test-pins` (which only proves a
// module loads) cannot see it.
//
// Bounds (rule 21): one linear scan per file, a paren-depth counter clamped at end of input, no
// recursion over the source. Blind spots are stated rather than papered over: a call spelled
// `svc["Name"](…)`, a call reached through a variable, and an argument list whose text contains an
// unbalanced `(` inside a template literal are all invisible to a scanner that does not parse.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..");
/** The binding table and the tree that calls it. */
export const BINDINGS_FILE = "packages/engine/src/plugins/GUIScript/GUIScript.js";
export const CALLERS_DIR = "packages/engine/src/GUIScripts";

/**
 * Read one parenthesised parameter list starting at `open` (an index of `(`).
 * @param {string} text source
 * @param {number} open index of the opening parenthesis
 * @returns {{ body: string, end: number }} the text between the parens and the closing index
 */
export function parenBody(text, open) {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		const ch = text[i];
		if (ch === "(") depth++;
		else if (ch === ")") {
			depth--;
			if (depth === 0) return { body: text.slice(open + 1, i), end: i };
		}
	}
	return { body: text.slice(open + 1), end: text.length };
}

/**
 * Count the top-level comma-separated items of a parameter or argument list.
 * @param {string} body text between the parentheses
 * @returns {number} item count, 0 for an empty list
 */
export function countItems(raw) {
	// JS allows a trailing comma, and a formatter adds one to every multi-line argument list —
	// `svc.SetPlayerStat(a, b, c, d,)` passes four arguments, not five.
	const body = raw.replace(/,\s*$/u, "");
	if (body.trim() === "") return 0;
	let depth = 0;
	let items = 1;
	let quote = "";
	for (let i = 0; i < body.length; i++) {
		const ch = body[i];
		if (quote) {
			if (ch === quote && body[i - 1] !== "\\") quote = "";
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") quote = ch;
		else if (ch === "(" || ch === "[" || ch === "{") depth++;
		else if (ch === ")" || ch === "]" || ch === "}") depth--;
		else if (ch === "," && depth === 0) items++;
	}
	return items;
}

/**
 * The binding table's script-facing arity, keyed by name.
 * @param {string} text GUIScript.js source
 * @returns {Map<string, number>} name → arguments available after `gs` (`Infinity` for `...rest`)
 */
export function bindingArities(text) {
	const out = new Map();
	const entry = /^\t([A-Za-z_]\w*): \(/gmu;
	for (const match of text.matchAll(entry)) {
		const open = match.index + match[0].length - 1;
		const { body } = parenBody(text, open);
		const params = countItems(body);
		const rest = /(?:^|,)\s*\.\.\./u.test(body);
		out.set(match[1], rest ? Number.POSITIVE_INFINITY : Math.max(0, params - 1));
	}
	return out;
}

/**
 * Every `svc.<Name>(…)` call in a file, with its argument count.
 * @param {string} text a GUIScripts module's source
 * @returns {{ name: string, args: number, line: number }[]} call sites
 */
export function calls(text) {
	const out = [];
	const call = /\bsvc\.([A-Za-z_]\w*)\s*\(/gu;
	for (const match of text.matchAll(call)) {
		const open = match.index + match[0].length - 1;
		const { body } = parenBody(text, open);
		out.push({
			name: match[1],
			args: countItems(body),
			line: text.slice(0, match.index).split("\n").length,
		});
	}
	return out;
}

/**
 * Compare the call sites against the table.
 * @param {Map<string, number>} arities binding arities
 * @param {{ name: string, args: number, line: number }[]} sites call sites
 * @param {string} [file] the file the sites came from, for the report
 * @returns {{ file: string, line: number, name: string, args: number, allowed: number }[]}
 */
export function overflows(arities, sites, file = "") {
	const bad = [];
	for (const site of sites) {
		const allowed = arities.get(site.name);
		if (allowed === undefined) continue; // not a GUIScript binding
		if (site.args > allowed)
			bad.push({ file, line: site.line, name: site.name, args: site.args, allowed });
	}
	return bad;
}

/** Every .js file under the callers directory. */
function callers(dir) {
	const out = [];
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) out.push(...callers(path));
		else if (name.endsWith(".js")) out.push(path);
	}
	return out.sort();
}

function main() {
	const arities = bindingArities(readFileSync(join(ROOT, BINDINGS_FILE), "utf8"));
	if (arities.size === 0) {
		console.error(
			`check-script-call-arity: no binding parsed out of ${BINDINGS_FILE} — the table moved`,
		);
		process.exitCode = 1;
		return;
	}
	let sites = 0;
	const bad = [];
	for (const path of callers(join(ROOT, CALLERS_DIR))) {
		const found = calls(readFileSync(path, "utf8"));
		sites += found.length;
		bad.push(...overflows(arities, found, relative(ROOT, path)));
	}
	console.log(
		`check-script-call-arity: ${arities.size} binding(s), ${sites} svc.* call site(s), ${bad.length} over ${arities.size ? "" : ""}the declared arity`,
	);
	for (const row of bad) {
		console.error(
			`  ${row.file}:${row.line} svc.${row.name}(${row.args}) vs binding ${row.allowed}`,
		);
	}
	if (bad.length) process.exitCode = 1;
}

if (process.argv[1] && process.argv[1].endsWith("check-script-call-arity.mjs")) main();
