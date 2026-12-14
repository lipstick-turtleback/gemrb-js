#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// CoreSettings default guard: every field of the oracle's `struct CoreSettings`
// (`core/InterfaceConfig.h`) must exist in the port's constructor with the same default.
//
// Why a guard and not a test: a default is the value that holds when the user's
// `gemrb.cfg` says nothing, so a drifted default does not fail anything — it changes
// behaviour on every boot that does not override it (a party of 5 instead of 6, cheat
// keys off, a 640×480 window instead of the authored 1024×768). The constructor is 66
// assignments of bare literals; nothing about them attracts a second reader.
//
// Measured r2162: **54 oracle fields, all 54 present, 1 intentional difference** —
// `GemRBPath`, whose upstream default is `GemDataPath()` (a path computed from the
// executable's own location) while the port takes it from the boot, which is the host
// boundary. That one is allowlisted with its reason below; everything else matches
// literally, including the `bool` fields (`CheatFlag = true`, `CaseSensitive = true` on
// non-WIN32 builds, which is the value the port carries).
//
// Comparison rules: numbers numerically, `true`/`false` as booleans, strings after quote
// removal, so `"sdl"` and `'sdl'` agree. A field set in the port but absent upstream is
// reported as *info*, not an error, and listed by name so a reader can judge it: two shapes
// produced false "port-only" counts before this note — a member the struct declares as an
// array (`std::vector<path_t> CD[MAX_CD];`, `InterfaceConfig.h:49`) and `this.name` inside an
// `extends Error` class in the same module (`InterfaceConfig.js:31–38`). Both parse correctly now.
//
// Bounds (rule 21): two linear regex passes over two files, no recursion over input.
// Skips with exit 0 when the oracle checkout is absent (it is local-only, never shipped).

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** The two files compared. */
export const ORACLE_FILE = "_blobs_/gemrb-master/gemrb/core/InterfaceConfig.h";
export const PORT_FILE = "packages/engine/src/core/InterfaceConfig.js";

/**
 * Fields whose upstream default cannot be a literal. Each entry carries the reason the
 * difference is intended, because "allowlisted" must never be the whole story.
 */
export const ALLOWED = new Map([
	[
		"GemRBPath",
		"upstream defaults to GemDataPath(), a path derived from the executable's location; a port has no executable to ask, so boot supplies it (platform boundary)",
	],
]);

/** Floors: the r2162 measurement found 54 oracle fields. Below that, the parse broke. */
export const FLOOR = 50;

/**
 * The field defaults of a C++ `struct` body.
 * @param {string} text header source
 * @returns {Map<string, string>} field → default literal
 */
export function structDefaults(text) {
	const start = text.indexOf("struct CoreSettings");
	if (start < 0) return new Map();
	let depth = 0;
	const open = text.indexOf("{", start);
	let end = open;
	for (; end < text.length; end++) {
		if (text[end] === "{") depth++;
		else if (text[end] === "}") {
			depth--;
			if (depth === 0) break;
		}
	}
	const body = text
		.slice(open, end)
		.replaceAll(/\/\*[\s\S]*?\*\//g, " ")
		.replaceAll(/\/\/[^\n]*/g, " ");
	const out = new Map();
	for (const match of body.matchAll(/^\t[A\w:<>,\s*&]*?\s+([A-Za-z_]\w*)\s*=\s*([^;]+);/gmu)) {
		out.set(match[1], match[2].trim());
	}
	return out;
}

/**
 * The members the struct *declares*, including the ones it declares **without** an in-class
 * initialiser (`path_t SavePath;`). Those four have no default to compare — C++ leaves them
 * indeterminate and GemRB assigns them from `gemrb.cfg` — so `structDefaults` cannot see them
 * and calling them "port-only" blamed the port for a field the oracle has.
 * @param {string} text header source
 * @returns {Set<string>} member names
 */
export function structDeclarations(text) {
	const start = text.indexOf("struct CoreSettings");
	if (start < 0) return new Set();
	const open = text.indexOf("{", start);
	let depth = 0;
	let end = open;
	for (; end < text.length; end++) {
		if (text[end] === "{") depth++;
		else if (text[end] === "}") {
			depth--;
			if (depth === 0) break;
		}
	}
	const body = text
		.slice(open, end)
		.replaceAll(/\/\*[\s\S]*?\*\//g, " ")
		.replaceAll(/\/\/[^\n]*/g, " ");
	const out = new Set();
	// A member may be an array (`std::vector<path_t> CD[MAX_CD];`): the brackets sit between
	// the name and the semicolon, and a pattern that expects `=` or `;` walked past the member.
	for (const match of body.matchAll(
		/^\t[A-Za-z_][\w:<>,\s*&]*?\s+([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?:=[^;]*)?;/gmu,
	)) {
		out.add(match[1]);
	}
	return out;
}

/**
 * Drop `class X extends Error { … }` blocks. Their `this.name` is an Error property, not a
 * `CoreSettings` field: `InterfaceConfig.js:31–38` declares `CoreInitializationException` in the
 * same module, and counting its `this.name` blamed the port for a field the oracle never had.
 * bound: each pass removes one balanced block, so the input shortens every iteration.
 * @param {string} text JS source
 * @returns {string} source without Error subclasses
 */
export function stripErrorSubclasses(text) {
	let out = text;
	// A fresh regex per probe: a shared `lastIndex` would skip blocks after a slice.
	const find = () => /class\s+[A-Za-z_]\w*\s+extends\s+Error\s*\{/u.exec(out);
	let match = find();
	while (match) {
		const open = out.indexOf("{", match.index);
		let depth = 0;
		let end = open;
		for (; end < out.length; end++) {
			if (out[end] === "{") depth++;
			else if (out[end] === "}") {
				depth--;
				if (depth === 0) break;
			}
		}
		out = out.slice(0, match.index) + out.slice(end + 1);
		match = find();
	}
	return out;
}

/**
 * The `this.NAME = value;` defaults of the port's constructor.
 * @param {string} text JS source
 * @returns {Map<string, string>}
 */
export function constructorDefaults(text) {
	const out = new Map();
	for (const match of stripErrorSubclasses(text).matchAll(
		/^\t\tthis\.([A-Za-z_]\w*)\s*=\s*([^;]+);/gmu,
	)) {
		out.set(match[1], match[2].trim());
	}
	return out;
}

/**
 * Compare the two default tables.
 * @param {Map<string, string>} oracle
 * @param {Map<string, string>} port
 * @returns {{ missing: string[], mismatch: { field: string, oracle: string, port: string }[], extra: string[] }}
 */
export function compareDefaults(oracle, port, declared = new Set()) {
	const missing = [];
	const mismatch = [];
	const unset = [];
	for (const field of declared) {
		if (oracle.has(field)) continue;
		// Declared upstream without an initialiser: there is no default to compare, but the
		// field still exists upstream, so the port must set one.
		if (!port.has(field)) unset.push(field);
	}
	for (const [field, value] of oracle) {
		if (ALLOWED.has(field)) continue;
		if (!port.has(field)) {
			missing.push(field);
			continue;
		}
		if (normalise(value) !== normalise(port.get(field))) {
			mismatch.push({ field, oracle: value, port: port.get(field) });
		}
	}
	const extra = [...port.keys()].filter((field) => !oracle.has(field) && !declared.has(field));
	return { missing, mismatch, extra, unset };
}

/**
 * Reduce a default literal to a comparable form: quotes dropped, booleans spelled the
 * same, numbers via `Number` when both sides are numeric.
 * @param {string} text literal as written
 * @returns {string}
 */
export function normalise(text) {
	const bare = text
		.trim()
		.replaceAll(/^["']|["']$/g, "")
		.replaceAll(/\s+/g, "")
		.toLowerCase();
	if (bare === "true") return "1";
	if (bare === "false") return "0";
	const asNumber = Number(bare);
	return Number.isNaN(asNumber) ? bare : String(asNumber);
}

function main() {
	const oraclePath = join(ROOT, ORACLE_FILE);
	if (!existsSync(oraclePath)) {
		// Rule 12: the skip is reported, not silent.
		console.log(`check-config-defaults: oracle checkout absent (${ORACLE_FILE}) — skipped`);
		return;
	}
	const header = readFileSync(oraclePath, "utf8");
	const oracle = structDefaults(header);
	const declared = structDeclarations(header);
	const port = constructorDefaults(readFileSync(join(ROOT, PORT_FILE), "utf8"));
	const { missing, mismatch, extra, unset } = compareDefaults(oracle, port, declared);
	console.log(
		`check-config-defaults: ${oracle.size} oracle field(s), ${declared.size - oracle.size} declared without a default, ${port.size} in the port, ${ALLOWED.size} allowlisted, ${missing.length} missing, ${mismatch.length} mismatch, ${extra.length} port-only`,
	);
	for (const field of unset)
		console.error(
			`  ${field}: declared upstream without an initialiser, not set in the constructor`,
		);
	for (const field of missing) console.error(`  ${field}: in the struct, not in the constructor`);
	for (const field of extra)
		console.log(`  ${field}: set in the port, not a CoreSettings field (info, not an error)`);
	for (const row of mismatch) {
		console.error(`  ${row.field}: oracle ${row.oracle} vs port ${row.port}`);
	}
	let failed = false;
	if (missing.length || mismatch.length) {
		console.error("A CoreSettings default is what holds when the user's config says nothing.");
		failed = true;
	}
	if (oracle.size < FLOOR) {
		console.error(
			`check-config-defaults: only ${oracle.size} field(s) parsed — the struct parse broke (floor ${FLOOR})`,
		);
		failed = true;
	}
	if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
