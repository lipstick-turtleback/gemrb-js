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
// r2160 (CITEJS-1): a spec also cites the *port* — `ParseBCS.js:232`,
// `core/Scriptable/Actor.js:7017`, `apps/game/main.js:31` — and those 210 `.js`/`.mjs`
// spans resolved in no gate while the pattern stopped at the oracle's extensions. Two
// roots answer different questions now, so a failure names both:
//   · the oracle  — `_blobs_/gemrb-master/gemrb`, every extension;
//   · the port    — `packages/`, `apps/`, `scripts/`, `.js`/`.mjs` only.
// A cite resolves when *any* candidate in *any* root satisfies the span; the message
// lists the roots searched, which is what kept the row open for a wave.
//
// Bounds (rule 21): one pass per spec file, two basename indexes built once, no recursion,
// `node_modules` and `.git` pruned.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { lineCount } from "./line-count.mjs";

const ROOT = join(import.meta.dirname, "..");

/** The oracle checkout (read-only, local only — never shipped). */
export const ORACLE = resolve(ROOT, "_blobs_/gemrb-master/gemrb");

/**
 * The mechanics pages are the law (rule 25); the decision log and audit reports are history.
 * `verification/` and `plans/` are scanned too: they are read as instructions, they carry
 * oracle cites, and nothing checked them until wave 14 (176 cites, no problems).
 */
export const SCAN_DIRS = [
	join(ROOT, "docs/engine/mechanics"),
	join(ROOT, "docs/engine/verification"),
	join(ROOT, "docs/engine/plans"),
	// The engine primer and the two root guides are read as law and sit outside the three
	// subdirectories, so their spans went unchecked until wave 28 (17 of the primer's 117 were
	// wrong). A single file is allowed here. `remaining-parts-plan.md` stays out: it quotes its
	// own history, and a quoted cite needs a rule this gate does not have yet.
	join(ROOT, "docs/engine/overview.md"),
	join(ROOT, "docs/engine/parity-recheck-plan.md"),
	join(ROOT, "docs/engine/platform-interface.md"),
	// The decision log quotes code as it stood, and rule 7 forbids rewriting an entry, so it is read
	// under a **ratchet** rather than the zero law: its unresolvable cites may only fall (see
	// `RATCHET`). Measured in wave 32: 320 cites, 3 unresolvable, all three quotations of a past
	// defect (a `.js` span judged against a C++, a wrong file named to be refuted, a planted mutant).
	join(ROOT, "docs/engine/decisions.md"),
];

/**
 * Cites allowed per file, for a file the zero law cannot govern. `decisions.md` is history: every
 * error it records is a *quotation* of that error, and a quote that no longer resolves is the point
 * of the entry. So the law there is "never worse": the count is measured, printed, and may only
 * fall. A new file with an allowance is a design decision, not a shrug.
 */
export const RATCHET = new Map([["docs/engine/decisions.md", 1]]);

/**
 * The words that make a cite a **quotation of a defect** rather than a defect. A ratcheted line
 * spends one of its file's allowances only when it says what the cited number is doing there — the
 * three in `decisions.md` all name the fault ("a wrong file", "planted", "a right number with a wrong
 * file"). A sloppy cite that says nothing of the kind fails even inside the allowance, which is the
 * difference between a budget for history and slack for typos.
 */
export const QUOTE_CUE =
	/\b(?:wrong|planted|mutant|quoted?|refuted?|unresolvable|does not resolve)\b/iu;

/** Does this line name the defect its cite is quoting? */
export function quoteCued(line) {
	return QUOTE_CUE.test(line);
}

/**
 * The ratchet's own law: a history file may sit at its allowance or below it, never above.
 * @param {{file: string}[]} problems the measured unresolvable cites
 * @param {Map<string, number>} [ratchet] allowance per file
 * @returns {string[]} one message per file over its allowance
 */
export function ratchetErrors(problems, ratchet = RATCHET) {
	const errors = [];
	for (const [file, allowance] of ratchet) {
		const count = problems.filter((problem) => problem.file === file).length;
		if (count > allowance) {
			errors.push(
				`${file} has ${count} unresolvable cite(s), above its ratchet of ${allowance} — a history file may not get worse`,
			);
		}
	}
	return errors;
}

/**
 * The port trees a `.js`/`.mjs` cite may name, with the label the failure message prints.
 * `packages/` is one root because a spec writes `core/Map.js`, which is a suffix of
 * `packages/engine/src/core/Map.js`; `apps/` and `scripts/` are where the other cites live.
 */
export const PORT_ROOTS = [
	{ label: "packages/", root: join(ROOT, "packages") },
	{ label: "apps/", root: join(ROOT, "apps") },
	{ label: "scripts/", root: join(ROOT, "scripts") },
];

/**
 * Directories never worth walking: `node_modules` and `.git` are huge, and `dist`/`build`/
 * `coverage` hold *generated copies* whose line numbers have nothing to do with the source a
 * spec cites — before this prune, `main.js:889–895` in `runtime/boot-order.md` "resolved"
 * against `apps/game/dist/main.js`, a 272 767-line bundle, while the page means
 * `apps/game/main.js`.
 */
const PRUNED = new Set(["node_modules", ".git", "dist", "build", "coverage"]);

/** `File.cpp:123`, `File.cpp:123–130`, `ParseBCS.js:232`, `main.mjs:7`. */
export const CITE = /\b([A-Za-z0-9_./-]+\.(?:cpp|h|py|mly|ids|js|mjs)):(\d+)(?:[–-](\d+))?/gu;

/**
 * The docs' own placeholder for "the file this law lives in" (`AGENTS.md` rule 1 and
 * `lessons-learned.md` both write `File.cpp:54–59` to illustrate a shape). It names no
 * real file on purpose, so it is not a cite and must not be judged as one.
 */
export const PLACEHOLDER = /^File\.(?:cpp|h)$/u;

/** A span whose file part is JavaScript: those resolve against the port, not the oracle. */
export const JS_CITE = /\.(?:js|mjs)$/u;

/**
 * Floors: the r2159 measurement found 2 628 cites in 55 files; the r2160 one found 3 700+
 * with 210 of them JavaScript. Below any floor the parse broke, and a scanner that stopped
 * seeing the `.js` half must not look clean.
 */
export const FLOORS = { cites: 2500, files: 50, portCites: 150 };

/**
 * Index every file under one or more roots by basename, pruning `PRUNED`.
 * @param {string[]} roots directories to walk
 * @param {(name: string) => boolean} [accept] file filter (default: every file)
 * @returns {Map<string, string[]>} basename → absolute paths
 */
export function indexTree(roots, accept = () => true) {
	const index = new Map();
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir);
		} catch (error) {
			// Rule 12: a missing root is reported, never treated as "no cites".
			console.error(`check-spec-cites: cannot read ${dir}: ${error?.message ?? error}`);
			return;
		}
		for (const name of entries) {
			if (PRUNED.has(name)) continue;
			const path = join(dir, name);
			const stat = statSync(path);
			if (stat.isDirectory()) walk(path);
			else if (accept(name)) index.set(name, [...(index.get(name) ?? []), path]);
		}
	};
	for (const root of roots) walk(root);
	return index;
}

/**
 * Index every oracle file by basename.
 * @param {string} [root] oracle root
 * @returns {Map<string, string[]>} basename → absolute paths
 */
export function indexOracle(root = ORACLE) {
	return indexTree([root]);
}

/**
 * Index the port's JavaScript by basename: `packages/`, `apps/`, `scripts/`.
 * @param {{ label: string, root: string }[]} [roots] `PORT_ROOTS` by default
 * @returns {Map<string, string[]>} basename → absolute paths
 */
export function indexPort(roots = PORT_ROOTS) {
	return indexTree(
		roots.map((entry) => entry.root),
		(name) => name.endsWith(".js") || name.endsWith(".mjs"),
	);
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
		if (start >= 1 && end >= start && end <= lineCount(text)) return true;
	}
	return false;
}

/**
 * The first search root that satisfies a span.
 * @param {string} cite the file part as written
 * @param {number} start first line
 * @param {number} end last line
 * @param {{ name: string, index: Map<string, string[]> }[]} roots
 * @returns {{ name: string, index: Map<string, string[]> } | null}
 */
export function firstRoot(cite, start, end, roots) {
	for (const root of roots) {
		if (resolves(cite, start, end, root.index)) return root;
	}
	return null;
}

/**
 * The unresolvable cites of one spec text.
 * @param {string} text markdown
 * @param {Map<string, string[]> | { name: string, index: Map<string, string[]> }[]} roots
 *   one basename index (the single-root shape the first tests used) or named roots
 * @param {string} [file] spec path for the records
 * @returns {{ file: string, cite: string, line: number }[]}
 */
export function specProblems(text, roots, file = "<inline>") {
	const list = Array.isArray(roots) ? roots : [{ name: "the index", index: roots }];
	const out = [];
	for (const match of text.matchAll(CITE)) {
		const [full, cite, startText, endText] = match;
		if (PLACEHOLDER.test(cite)) continue;
		const start = Number(startText);
		const end = endText ? Number(endText) : start;
		if (firstRoot(cite, start, end, list)) continue;
		out.push({ file, cite: full, line: text.slice(0, match.index).split("\n").length });
	}
	return out;
}

/** Every spec file, in a deterministic order. */
export function specFiles(roots = SCAN_DIRS) {
	return roots
		.flatMap((root) => {
			// A scan root may be one page rather than a directory.
			if (statSync(root).isFile()) return root.endsWith(".md") ? [root] : [];
			return readdirSync(root, { recursive: true, withFileTypes: true })
				.filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
				.map((entry) => join(entry.parentPath, entry.name));
		})
		.sort();
}

function main() {
	const roots = [
		{ name: `the oracle (${relative(ROOT, ORACLE)})`, index: indexOracle() },
		{
			name: `the port (${PORT_ROOTS.map((entry) => entry.label).join(", ")})`,
			index: indexPort(),
		},
	];
	const searched = roots.map((entry) => entry.name).join(" or ");
	const files = specFiles();
	let cites = 0;
	let portCites = 0;
	const problems = [];
	for (const path of files) {
		const text = readFileSync(path, "utf8");
		const matches = [...text.matchAll(CITE)].filter((match) => !PLACEHOLDER.test(match[1]));
		cites += matches.length;
		portCites += matches.filter((match) => JS_CITE.test(match[1])).length;
		problems.push(...specProblems(text, roots, relative(ROOT, path)));
	}
	const ratcheted = problems.filter((problem) => RATCHET.has(problem.file));
	// A ratcheted line must say what the cite is doing there (see `QUOTE_CUE`); one that does not is
	// a plain defect and never spends an allowance.
	const quiet = [];
	for (const problem of ratcheted) {
		let line = "";
		try {
			line = readFileSync(join(ROOT, problem.file), "utf8").split("\n")[problem.line - 1] ?? "";
		} catch {
			line = "";
		}
		if (!quoteCued(line)) quiet.push({ ...problem, reason: "no quotation cue on the line" });
	}
	const cued = ratcheted.filter((problem) => !quiet.includes(problem));
	const hard = [...problems.filter((problem) => !RATCHET.has(problem.file)), ...quiet];
	console.log(
		`check-spec-cites: ${cites} cite(s) (${portCites} JavaScript) in ${files.length} spec files, ${hard.length} unresolvable` +
			(ratcheted.length ? `, ${ratcheted.length} on a ratchet` : ""),
	);
	for (const problem of problems) {
		const why = problem.reason ? ` — ${problem.reason}` : "";
		console.error(
			`  ${problem.file}:${problem.line}: ${problem.cite} does not resolve against ${searched}${why}`,
		);
	}
	let failed = false;
	if (hard.length) {
		console.error("A spec cite must be resolvable: the specs are read as the law, not as history.");
		failed = true;
	}
	for (const error of ratchetErrors(cued)) {
		console.error(`check-spec-cites: ${error}`);
		failed = true;
	}
	if (cites < FLOORS.cites || files.length < FLOORS.files || portCites < FLOORS.portCites) {
		console.error(
			`check-spec-cites: only ${cites} cite(s) in ${files.length} file(s), ${portCites} of them JavaScript — the parse or the tree is broken (floors ${FLOORS.cites}/${FLOORS.files}/${FLOORS.portCites})`,
		);
		failed = true;
	}
	if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
