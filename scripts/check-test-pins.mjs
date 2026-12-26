#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Test-pin guard (AGENTS.md rule 8, owner principle round 275): "every ported
// piece of GemRB functionality gets a unit test pinning its behavior — a port
// increment is not done until its law is exercised headlessly." That rule had no
// instrument, so a module could be ported, never imported by any suite, and still
// read as verified in the ledger.
//
// What this measures, and what it does not: it walks the import graph from every
// `*.test.js` in the repository and asks whether each `packages/engine/src/**`
// module is *loaded* when the suite runs. Loading is not asserting — a test that
// boots `Game.js` transitively loads 300 modules without pinning each one — so this
// is a floor, not a proof of rule 8. It is the floor that was missing: a module
// with a code body that nothing in the suite ever imports cannot be exercised by
// any assertion at all.
//
// The other half is the ledger's honest counterweight. `port-files.mjs` creates a
// *comment-only counterpart* for an upstream file whose implementation lives
// elsewhere (`replaced`/`seam` dispositions: `std::function` → a JS function, a host
// seam). 53 such modules exist and are correctly imported by nobody; counting them
// as untested would be a false positive, so a module whose code body is empty is
// exempt by construction — and its emptiness is checked here rather than assumed.
//
// Blind spot, stated so the next reader knows: a module loaded only through a
// computed dynamic import (`import(somePath)`) is invisible to a static graph. No
// engine module is loaded that way today; if one appears, it will show up as an
// error and the fix is a literal specifier or an entry here.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileOfName, readProjects } from "@gemrb-js/test-kit/projects";
import { insidePort, PORT_ROOTS } from "./port-roots.mjs";

const ROOT = join(import.meta.dirname, "..");

/** The port, whose modules must be exercised. */
export const ENGINE = PORT_ROOTS[0];

/** Trees scanned for import edges and for test roots. */
const TREES = ["packages", "apps", "scripts", "tests"];

/** Directories that are not source (mirrors check-license-headers). */
const SKIP = new Set([
	"node_modules",
	"dist",
	"coverage",
	"_blobs_",
	"_refs_",
	"_tmp_",
	"grb-tmp",
	"test-results",
]);

/** Floors below which the scan is broken, not the tree (505 / 1 212 / 452 today). */
export const FLOORS = { modules: 500, tests: 1100, reached: 440 };

/** The three shapes that load a module: a `from` clause (one per statement, on its
 * own line even when the specifier list wraps), a literal dynamic import, and a bare
 * side-effect `import "x"`. */
const FROM = /\bfrom\s*["']([^"']+)["']/u;
const DYNAMIC = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/u;
const SIDE_EFFECT = /^\s*import\s+["']([^"']+)["']/u;

const toPosix = (path) => path.split(sep).join("/");

/**
 * Every `.js` under `dir`, as repo-relative posix paths.
 * @param {string} root repository root
 * @param {string} dir absolute directory
 * @returns {string[]}
 */
export function walkSource(root, dir) {
	const found = [];
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch (error) {
		// An unlistable tree is a scan failure, never "no modules to check" (rule 12).
		throw new Error(`check-test-pins: cannot list ${dir}: ${error.message}`);
	}
	for (const entry of entries) {
		if (entry.name.startsWith(".") && entry.name !== ".vibe") continue;
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (SKIP.has(entry.name)) continue;
			found.push(...walkSource(root, path));
		} else if (entry.isFile() && entry.name.endsWith(".js")) {
			found.push(toPosix(relative(root, path)));
		}
	}
	return found;
}

/**
 * The module specifiers one file loads, resolved to repo-relative `.js` paths.
 * @param {string} text file contents
 * @param {string} file repo-relative path of the importing file
 * @param {string} root repository root
 * @param {(name: string) => string|null} [named] the file behind the name of a package
 * @returns {string[]}
 */
export function importsOf(text, file, root, named = () => null) {
	const deps = [];
	for (const line of text.split("\n")) {
		const trimmed = line.trim();
		// A comment can quote a specifier; it loads nothing.
		if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
		for (const match of [FROM.exec(line), DYNAMIC.exec(line), SIDE_EFFECT.exec(line)]) {
			const spec = match?.[1];
			const byName = spec && named(spec);
			if (byName) deps.push(byName);
			if (!spec?.startsWith(".")) continue;
			const target = toPosix(relative(root, resolve(root, dirname(file), spec)));
			deps.push(target.endsWith(".js") ? target : `${target}.js`);
		}
	}
	return deps;
}

/**
 * A file's code with comments and blank lines removed. A module that is only the
 * generated header plus prose has no body (the ledger calls it `replaced`/`seam`).
 * @param {string} text file contents
 * @returns {string}
 */
export function codeBody(text) {
	return text
		.replace(/\/\*[\s\S]*?\*\//gu, "")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("//"))
		.join("");
}

/**
 * Measure which engine modules the suite loads.
 * @param {string} root repository root
 * @param {{ floors?: { modules: number, tests: number, reached: number } }} [options]
 * @returns {{
 *   trees: string[], modules: string[], tests: string[], reached: string[],
 *   unreachable: { module: string, lines: number }[],
 *   bodyless: string[],
 *   problems: { file: string, why: string }[]
 * }}
 */
export function scanTestPins(root, { floors = FLOORS } = {}) {
	if (!existsSync(join(root, ENGINE))) {
		throw new Error(`check-test-pins: no ${ENGINE} under ${root} — nothing to measure`);
	}
	// A host repository may not have every tree (a fixture has only the engine);
	// absence is reported rather than silently scored as "no tests".
	const trees = TREES.filter((tree) => existsSync(join(root, tree)));
	const files = trees.flatMap((tree) => walkSource(root, join(root, tree)));
	const modules = files.filter((file) => insidePort(file) !== file);
	const tests = files.filter((file) => file.endsWith(".test.js"));
	const graph = new Map();
	const projects = existsSync(join(root, "package.json")) ? readProjects(root) : [];
	const named = (name) => fileOfName(projects, name);
	for (const file of files) {
		let text;
		try {
			text = readFileSync(join(root, file), "utf8");
		} catch (error) {
			throw new Error(`check-test-pins: cannot read ${file}: ${error.message}`);
		}
		graph.set(file, importsOf(text, file, root, named));
	}
	const engine = new Set(modules);
	const reached = new Set();
	const stack = [...tests];
	while (stack.length) {
		const file = stack.pop();
		for (const dep of graph.get(file) ?? []) {
			if (!engine.has(dep) || reached.has(dep)) continue;
			reached.add(dep);
			stack.push(dep);
		}
	}
	const bodyless = [];
	const unreachable = [];
	for (const module of modules) {
		const text = readFileSync(join(root, module), "utf8");
		if (codeBody(text) === "") {
			bodyless.push(module);
			continue;
		}
		if (!reached.has(module)) unreachable.push({ module, lines: text.split("\n").length });
	}
	const problems = [];
	if (modules.length < floors.modules) {
		problems.push({
			file: ENGINE,
			why: `found ${modules.length} engine modules, below the ${floors.modules} floor`,
		});
	}
	if (tests.length < floors.tests) {
		problems.push({
			file: `${TREES.join(", ")}/**/*.test.js`,
			why: `found ${tests.length} test files, below the ${floors.tests} floor`,
		});
	}
	if (reached.size < floors.reached) {
		problems.push({
			file: ENGINE,
			why: `reached ${reached.size} modules from the suite, below the ${floors.reached} floor`,
		});
	}
	for (const { module, lines } of unreachable) {
		problems.push({
			file: module,
			why: `${lines} lines of code that no test loads — rule 8 wants a pinning suite`,
		});
	}
	return {
		trees,
		modules,
		tests,
		reached: [...reached].sort(),
		unreachable,
		bodyless,
		problems,
	};
}

if (import.meta.main) {
	const { trees, modules, tests, reached, bodyless, problems } = scanTestPins(ROOT);
	for (const p of problems) console.log(`ERROR ${p.file}  [${p.why}]`);
	console.log(
		`\ntest pins: ${problems.length} problem(s) [${trees.join(", ")}] — ${modules.length} engine modules, ` +
			`${reached.length} loaded by ${tests.length} test files, ` +
			`${bodyless.length} comment-only counterparts exempt`,
	);
	process.exit(problems.length > 0 ? 1 : 0);
}
