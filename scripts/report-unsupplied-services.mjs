// SPDX-License-Identifier: GPL-2.0-or-later
// Unsupplied-service report (decisions r1326, lessons-learned 30).
//
// Engine modules reach injected seams as `services.name`. A name that no engine, host or
// platform file ever defines (as an object key, assignment or getter) is read as undefined,
// and `?.`/`??` hide it: a soundset check that never matches, an icon that never clears.
// This lists every such read, grouped by name. Heuristic and report-only; triage each name
// against upstream (usually a constant or a core-> global) and record the outcome.
//
// W19-S1-08 / W19-S5-09: the scanner used to read raw file text, so a name mentioned in a
// comment counted as a *read* (five of the 17 baseline rows were prose) and a name defined
// only in a comment counted as *supplied* — both directions of the same blindness. It also
// only recognised `services.<name>`, so `services.<name>?.()` and `this.services.<name>` —
// the shapes the whole GUI slice reads its seams through — were invisible. Comments are now
// blanked before either scan, and the read pattern covers the four spellings. What it still
// cannot do is answer "does *this bag* carry the name" (a name supplied to a different
// consumer counts as defined here); that per-bag diff is a separate instrument.
//
// Usage: node scripts/report-unsupplied-services.mjs [--root <dir>]

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PORT_ROOTS } from "./port-roots.mjs";

/** How many names the report prints (rule 21: the tail of a long list is triage noise). */
export const NAME_LIMIT = 60;
/** How many sites per name the report prints. */
export const SITE_LIMIT = 2;

const walk = (d, o = []) => {
	for (const n of readdirSync(d)) {
		const p = join(d, n);
		if (statSync(p).isDirectory()) walk(p, o);
		else if (p.endsWith(".js")) o.push(p);
	}
	return o;
};

/**
 * Blank out comments, keeping every line break so a reported `file:line` still lands on the
 * read it names. Same small scanner as `check-bare-cites.mjs`'s `commentLines` and the same
 * trade-off: a stray `//` inside a regex can hide the rest of one line (a missed read), but
 * prose is never read as code.
 * @param {string} text
 */
export function stripComments(text) {
	const out = [];
	let mode = "code";
	let quote = null;
	for (const raw of text.split("\n")) {
		let line = "";
		for (let i = 0; i < raw.length; i++) {
			const c = raw[i];
			if (mode === "block") {
				if (c === "*" && raw[i + 1] === "/") {
					mode = "code";
					line += "  ";
					i++;
				} else line += " ";
				continue;
			}
			if (mode === "line") {
				line += " ";
				continue;
			}
			if (quote) {
				line += c;
				if (c === "\\") {
					line += raw[i + 1] ?? "";
					i++;
				} else if (c === quote) quote = null;
				continue;
			}
			if (c === '"' || c === "'" || c === "`") {
				quote = c;
				line += c;
				continue;
			}
			if (c === "/" && raw[i + 1] === "/") {
				mode = "line";
				line += "  ";
				i++;
				continue;
			}
			if (c === "/" && raw[i + 1] === "*") {
				mode = "block";
				line += "  ";
				i++;
				continue;
			}
			line += c;
		}
		out.push(line);
		if (mode === "line") mode = "code";
	}
	return out.join("\n");
}

/**
 * Every `services.<name>` read, in every spelling the tree uses: `services.x`, `services?.x`,
 * `this.services.x`, `this.services?.x` (and the `game.services.x` bag, which matches on its
 * `services.` tail) plus the literal-key bracket form `services["x"]` the dot pattern cannot see.
 * A *dynamic* key (`this.services[name]`, Video.js:154) is not resolvable statically and is not
 * reported. Returns `[{ name, line }]`, 1-based lines.
 * @param {string} code comment-stripped source
 */
export function serviceReads(code) {
	const reads = [];
	const re =
		/\b(?:this\.)?services\s*(?:\??\.\s*([A-Za-z_$][\w$]*)|\[\s*["'`]([A-Za-z_$][\w$]*)["'`]\s*\])/g;
	code.split("\n").forEach((line, index) => {
		for (const m of line.matchAll(re)) reads.push({ name: m[1] ?? m[2], line: index + 1 });
	});
	return reads;
}

/**
 * Names the tree defines anywhere as an object key, assignment or getter (the report's
 * "supplied" set). Comments are stripped first: a name that only a comment mentions is not
 * supplied either.
 * @param {string[]} texts comment-stripped sources
 */
export function definedNames(texts) {
	const defined = new Set();
	const all = texts.join("\n");
	for (const m of all.matchAll(/(?:^|[{,\s])([A-Za-z_$][\w$]*)\s*[:(]/gm)) defined.add(m[1]);
	for (const m of all.matchAll(/\.([A-Za-z_$][\w$]*)\s*(?:\?\?)?=(?!=)/g)) defined.add(m[1]);
	for (const m of all.matchAll(/\b(?:get|set)\s+([A-Za-z_$][\w$]*)\s*\(/g)) defined.add(m[1]);
	// shorthand properties in object literals ({ a, b }) — e.g. table loaders merged by Object.assign
	for (const m of all.matchAll(/[{,]\s*([A-Za-z_$][\w$]*)\s*(?=[,}])/g)) defined.add(m[1]);
	return defined;
}

/**
 * The report body: read every engine file, drop comments, find the reads no file supplies.
 * @param {{ path: string, text: string }[]} engineFiles
 * @param {{ path: string, text: string }[]} supplierFiles
 * @returns {Map<string, string[]>} name → `file:line` sites
 */
export function unsuppliedReads(engineFiles, supplierFiles) {
	const defined = definedNames(supplierFiles.map((f) => stripComments(f.text)));
	const reads = new Map();
	for (const file of engineFiles) {
		for (const read of serviceReads(stripComments(file.text))) {
			if (defined.has(read.name)) continue;
			if (!reads.has(read.name)) reads.set(read.name, []);
			reads.get(read.name).push(`${file.path}:${read.line}`);
		}
	}
	return reads;
}

function main() {
	const args = process.argv.slice(2);
	const rootArg = args[args.indexOf("--root") + 1];
	if (args.includes("--root") && rootArg) process.chdir(resolve(rootArg));
	const load = (dir) => {
		try {
			return walk(dir).map((path) => ({ path, text: readFileSync(path, "utf8") }));
		} catch {
			return [];
		}
	};
	const engineFiles = PORT_ROOTS.flatMap(load);
	const supplierFiles = [
		...engineFiles,
		...load("apps/game").filter((f) => !f.path.includes("/dist/")),
		...load("packages/host/src"),
		...load("packages/platform-web/src"),
	];
	const reads = unsuppliedReads(engineFiles, supplierFiles);
	// The report is data, so it is written as strings, never through `console.log`'s formatter:
	// with FORCE_COLOR set (npm does it for a script whose output it thinks is a terminal) Node
	// wraps a logged number in ANSI escapes, and this file's own test — which parses the first
	// line as the count — went red inside `npm test` while passing on its own (W24-GATE-1).
	const out = [];
	out.push(String(reads.size));
	const printed = [...reads].sort().slice(0, NAME_LIMIT);
	for (const [name, sites] of printed) {
		out.push([name, sites.length, sites.slice(0, SITE_LIMIT).join(" ")].join(" "));
	}
	if (reads.size > printed.length) {
		out.push(`… ${reads.size - printed.length} more name(s) not printed (limit ${NAME_LIMIT})`);
	}
	process.stdout.write(`${out.join("\n")}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
