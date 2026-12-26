#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Undefined-constant guard. Reading a member that an imported enum object does not define
// yields `undefined` with no error, and the engine's typical uses of a constant hide it
// completely: `x | undefined` keeps `x`, `getStat(undefined)` answers 0, `?? 0` substitutes a
// wrong id. r2239–r2240 found six such reads that left real behaviour dead with no log line
// (CHU-83 `IE.CLASS`, CHU-84 `IE.IE_IWD2_SPELL_*`, CHU-85 `ViewFlags.Borderless`, CHU-86
// `SFXChannel.Casting`, CHU-87 `PI.COND_GOTHIT`, CHU-88 `LogLevel.INFO`) — none caught by a
// test, a lint rule or a live run, because each failed silently (AGENTS.md rule 12).
//
// The check: for every `import { A, B as C } from "./rel.js"` in a scanned file, load the
// module; when the export is enum-like (frozen, or an object whose values are all
// primitives), every `C.member` read in that file's code must name a key the object has.
// Comments and string/template literals are masked first, so `SClassID.js` in an import path
// or a constant named in prose is not a read. An assignment target (`C.member = …`) is not a
// read either: mutable config objects such as `CFGCache` take new keys that way.
//
// One linear pass per file over bounded inputs (rule 21); a module that fails to import is
// counted and reported, never retried.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { maskSource } from "./check-catch-logs.mjs";
import { PORT_ROOTS } from "./port-roots.mjs";

const ROOT = join(import.meta.dirname, "..");

/** Trees whose imports reach enums of the port. */
export const SCAN_DIRS = [...PORT_ROOTS, "apps/game"];

/** Directories under a scanned tree that hold no hand-written source. */
export const SKIP_DIRS = new Set(["node_modules", "dist", "data", "harness"]);

/** `import { … } from "./x.js"` — named imports from a module beside it or of one of our packages. */
const NAMED_IMPORT = /import\s*\{([^}]*)\}\s*from\s*["']((?:\.{1,2}|@gemrb-js)\/[^"']+)["']/gu;

/**
 * Is `value` an enum-like export: a frozen object, or a plain object of primitives?
 * Arrays, functions, classes and objects holding functions (service bags, binding tables
 * filled in later) are not, so their members are never judged.
 * @param {unknown} value the export
 * @returns {boolean}
 */
export function isEnumLike(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const values = Object.values(value);
	if (values.some((v) => typeof v === "function")) return false;
	if (Object.isFrozen(value)) return true;
	if (Object.getPrototypeOf(value) !== Object.prototype) return false;
	return values.every((v) => v === null || typeof v !== "object");
}

/**
 * The named relative imports of a source file.
 * @param {string} src raw source
 * @returns {{ local: string, name: string, spec: string }[]}
 */
export function namedImports(src) {
	const out = [];
	for (const match of src.matchAll(NAMED_IMPORT)) {
		for (const part of match[1].split(",")) {
			const [name, alias] = part.trim().split(/\s+as\s+/u);
			if (!name || name === "default") continue;
			out.push({ local: alias ?? name, name, spec: match[2] });
		}
	}
	return out;
}

/**
 * Every read of an undefined member of an imported enum.
 * @param {string} src raw source
 * @param {(spec: string, name: string) => unknown} resolveExport the export `name` of `spec`
 * @returns {{ line: number, local: string, member: string, spec: string }[]}
 */
export function scanSource(src, resolveExport) {
	const code = maskSource(src);
	const rows = [];
	for (const { local, name, spec } of namedImports(src)) {
		const obj = resolveExport(spec, name);
		if (!isEnumLike(obj)) continue;
		const read = new RegExp(`(?<![\\w$.])${local}\\.([A-Za-z_$][\\w$]*)(?![\\w$])`, "gu");
		for (const match of code.matchAll(read)) {
			const member = match[1];
			if (Object.hasOwn(obj, member)) continue;
			// `local.member = value` (not `==`/`===`) assigns; it is not a read.
			const after = code.slice(match.index + match[0].length);
			if (/^\s*=(?!=)/u.test(after)) continue;
			const line = code.slice(0, match.index).split("\n").length;
			rows.push({ line, local, member, spec });
		}
	}
	return rows;
}

/** Every `.js` file under the scanned trees, sorted for a stable report. */
export function sourceFiles(root = ROOT) {
	const out = [];
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir);
		} catch (error) {
			console.error(`check-enum-members: cannot read ${dir}: ${error?.message ?? error}`);
			return;
		}
		entries.sort();
		for (const name of entries) {
			if (SKIP_DIRS.has(name)) continue;
			const path = join(dir, name);
			if (statSync(path).isDirectory()) walk(path);
			else if (name.endsWith(".js") && !name.endsWith(".test.js")) out.push(path);
		}
	};
	for (const dir of SCAN_DIRS) walk(join(root, dir));
	return out;
}

/** The file that an import in `path` stands for. */
const moduleOf = (path, spec) =>
	spec.startsWith(".") ? resolve(dirname(path), spec) : fileURLToPath(import.meta.resolve(spec));

async function main() {
	const files = sourceFiles();
	const modules = new Map();
	const unloadable = new Set();
	// Load every module a scanned file imports by name, once.
	for (const path of files) {
		for (const { spec } of namedImports(readFileSync(path, "utf8"))) {
			const abs = moduleOf(path, spec);
			if (modules.has(abs) || unloadable.has(abs)) continue;
			try {
				modules.set(abs, await import(pathToFileURL(abs).href));
			} catch (error) {
				// A host module that needs a browser global cannot load under Node; its enums
				// go unchecked, and the count says so.
				unloadable.add(abs);
				if (process.env.GRB_CHECK_VERBOSE)
					console.error(`check-enum-members: cannot load ${abs}: ${error?.message ?? error}`);
			}
		}
	}
	let reads = 0;
	const rows = [];
	for (const path of files) {
		const src = readFileSync(path, "utf8");
		const resolveExport = (spec, name) => modules.get(moduleOf(path, spec))?.[name];
		reads++;
		for (const row of scanSource(src, resolveExport))
			rows.push({ ...row, file: path.slice(ROOT.length + 1) });
	}
	console.log(
		`check-enum-members: ${reads} files, ${modules.size} modules loaded, ${unloadable.size} unloadable, ${rows.length} undefined member read(s)`,
	);
	for (const row of rows)
		console.error(
			`  ${row.file}:${row.line}: ${row.local}.${row.member} is not defined by ${row.spec}`,
		);
	if (rows.length) {
		console.error(
			"An undefined enum member reads as `undefined` with no error; name the real key.",
		);
		process.exitCode = 1;
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
