// SPDX-License-Identifier: GPL-2.0-or-later
// Doc-command gate (AGENTS.md rules 7 and 12: "docs ride the code", no silent dead ends).
//
// A page that tells the reader to run something is making a claim about the tree, and nothing
// checked it. The measurement that motivated this gate: of 28 distinct `npm run <script>` names
// in the docs, one (`test:e2e:smoke`) no longer exists, and eight `scripts/*.mjs` paths named as
// evidence had been deleted — a reader follows the instruction, gets `Missing script`, and the
// claim behind it never gets checked. `check-doc-links` cannot see either: neither is a link.
//
// Rules, over live documentation only (history is exempt — see HISTORY):
//   - `npm run <name>` must name a script in the root package.json;
//   - `scripts/<file>.mjs` and `tools/<file>.mjs` must exist in the tree;
//   - both are read in code fences as well, because that is where commands live;
//   - the gate table in `docs/engine/README.md` names every gate in the `check` chain, and every
//     `*.test.js` it names exists. The table is the reader's only map from "what is gated" to
//     "which gate", so a gate added without a row, or a row outliving its test, misleads exactly
//     the reader who went looking for the gate. It cannot live in `packages/engine-docs/test/` (coverage.js
//     refuses a test with no mechanics page), so the rule lives here, next to the chain it reads.
//
// **Row 1 must be chain step 1 (wave 14).** The first version of the gate-table rule matched a
// *basename anywhere on the page*, which is the weaker half of the claim: a row could name a real
// script the chain no longer calls, at a chain position it no longer holds, or without the flag
// that makes the gate fail (`port-depth.mjs` without `--check` prints a report and exits 0), and
// the page would still read as a map of `npm run check`. So the table is now compared **row by row,
// in order**, against `package.json`'s `check` value split on `&&`: same executable (a `scripts/`
// basename or a tool name), same flags, same position. The README already promises "in the order
// below", so the order is a claim the page makes and the chain can disprove. Measured at the
// wave-14 landing: 24 steps, 24 rows, 0 mismatches — the rule is green on the tree it was written
// for, and it is the rule that fails when a row's flags drift (the mutant in the test file).
//
// A command that must be mentioned after it was removed is written with the word "retired" on
// the same line (the honest way to keep history in a live page).
//
// Usage: node --max-old-space-size=1024 scripts/check-doc-commands.mjs [--root <path>]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** History keeps its own record verbatim; a dead command there is evidence, not a defect. */
export const HISTORY = [
	"docs/engine/archive",
	"docs/engine/found-issues-archive.md",
	"docs/engine/decisions.md",
];
/** `npm run name` (a following flag or `--` is not part of the name). */
export const NPM = /\bnpm run ([a-z][a-z0-9:.-]*[a-z0-9])\b/g;
/** `scripts/x.mjs`, `tools/x.mjs`, optionally with a leading `./`. */
export const PATH = /(?<![\w/.-])((?:scripts|tools)\/[a-z0-9-]+\.(?:mjs|js))/g;
/** A line that explicitly marks the command as gone. */
export const RETIRED = /\bretired\b|\bremoved\b|\bno longer\b/i;
/** Below this many commands the scanner is broken, not the docs. */
export const FLOOR = 60;
/** The page that maps every gate in the `check` chain to its defect class. */
export const GATE_TABLE = "docs/engine/README.md";
/** Below this many gates the chain parse broke, not the table. */
export const GATE_FLOOR = 15;
/** Trees a `*.test.js` named in the gate table may live in. */
export const TEST_TREES = [
	"scripts",
	"packages/engine-docs/test",
	"packages",
	"apps",
	"tests",
	"tools",
];

/**
 * The other half of a command claim: the *program* a shell fence starts a segment with. The npm and
 * path rules cannot see it, which is how `known-issues.md` printed `grb find RNDMAGIC` for months
 * while this gate reported "0 stale" — no `bin` entry, no `grb` on `PATH`, no such file in the tree
 * (found-issues DOC-BIN-1). Only explicitly-labelled shell fences are read: 933 distinct first
 * tokens appear in unlabelled fences and all of them are prose, tables or transcripts.
 */
export const SHELL_LANGS = new Set(["sh", "bash", "console", "shell", "zsh"]);
/** Programs a shell fence may start a command with on a plain POSIX developer machine. */
export const SHELL_PROGRAMS = new Set([
	"awk",
	"bash",
	"basename",
	"cat",
	"cd",
	"chmod",
	"cp",
	"cut",
	"date",
	"diff",
	"dirname",
	"du",
	"echo",
	"env",
	"export",
	"false",
	"find",
	"git",
	"grep",
	"head",
	"kill",
	"less",
	"ln",
	"ls",
	"mkdir",
	"more",
	"mv",
	"node",
	"npm",
	"npx",
	"open",
	"printf",
	"ps",
	"pwd",
	"python3",
	"rm",
	"sed",
	"set",
	"sh",
	"shasum",
	"sleep",
	"sort",
	"source",
	"stat",
	"tail",
	"tar",
	"tee",
	"test",
	"touch",
	"tr",
	"true",
	"uniq",
	"wc",
	"which",
	"xargs",
	"zsh",
]);
/** Tools a reader may have to install; a fence that uses one must name it in a `# requires:` line. */
export const SHELL_OPTIONAL = new Set(["curl", "fd", "gh", "jq", "rg", "wget", "yq"]);
/** A fence may declare the tools it needs: `# requires: rg, jq`. */
export const REQUIRES = /#\s*requires:\s*(.+)/i;
/** Below this many checked command words the shell parser broke, not the docs. */
export const SHELL_FLOOR = 8;

/** Live markdown pages, relative to `root`, forward slashes. */
export function livePages(root = ROOT) {
	const out = [];
	const walk = (path) => {
		const st = statSync(path, { throwIfNoEntry: false });
		if (!st) return;
		if (st.isDirectory()) {
			for (const entry of readdirSync(path).sort()) walk(join(path, entry));
			return;
		}
		if (!path.endsWith(".md")) return;
		const rel = relative(root, path).split(/[\\/]/).join("/");
		if (HISTORY.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`))) return;
		out.push(rel);
	};
	for (const folder of ["docs", "packages/engine-docs"]) walk(join(root, folder));
	return out;
}

/**
 * Every command claim in the live docs.
 * @param {string} [root]
 * @returns {{pages:number, commands:number, missing:Array<{page:string,line:number,name:string,kind:"npm"|"path"}>}}
 */
export function checkDocCommands(root = ROOT) {
	let scripts = {};
	try {
		scripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts ?? {};
	} catch {
		// A missing package.json is reported as every npm claim being unresolved.
		scripts = {};
	}
	const missing = [];
	let commands = 0;
	for (const page of livePages(root)) {
		const lines = readFileSync(join(root, page), "utf8").split("\n");
		lines.forEach((line, index) => {
			if (RETIRED.test(line)) return;
			for (const match of line.matchAll(NPM)) {
				commands++;
				if (!Object.hasOwn(scripts, match[1]))
					missing.push({ page, line: index + 1, name: `npm run ${match[1]}`, kind: "npm" });
			}
			for (const match of line.matchAll(PATH)) {
				commands++;
				if (!statSync(join(root, match[1]), { throwIfNoEntry: false }))
					missing.push({ page, line: index + 1, name: match[1], kind: "path" });
			}
		});
	}
	return { pages: livePages(root).length, commands, missing };
}

/** Split a shell line on its unquoted separators, keeping quoted text intact. */
export function shellSegments(line) {
	const out = [];
	let current = "";
	let quote = null;
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (quote) {
			current += ch;
			if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			current += ch;
			continue;
		}
		if (ch === "&" && line[i + 1] === "&") {
			out.push(current);
			current = "";
			i++;
			continue;
		}
		if (ch === "|" && line[i + 1] === "|") {
			out.push(current);
			current = "";
			i++;
			continue;
		}
		if (ch === "|" || ch === ";") {
			out.push(current);
			current = "";
			continue;
		}
		current += ch;
	}
	out.push(current);
	return out.map((part) => part.trim()).filter(Boolean);
}

/** The program word of one shell segment, with prompts, `VAR=value` prefixes and paths stripped. */
export function shellProgram(segment) {
	let rest = segment.replace(/^[$>]\s+/, "").trim();
	for (;;) {
		const env = /^[A-Za-z_][A-Za-z0-9_]*=("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s;]*)\s+/.exec(
			rest,
		);
		if (!env) break;
		rest = rest.slice(env[0].length);
	}
	const word = rest.split(/\s+/)[0] ?? "";
	if (!word || word.includes("=") || word.includes("/")) return null;
	return word;
}

/**
 * Every program claim a shell fence makes.
 * @param {string} [root]
 * @returns {{fences:number, words:number, problems:Array<{page:string,line:number,word:string}>}}
 */
export function checkShellPrograms(root = ROOT) {
	let fences = 0;
	let words = 0;
	const problems = [];
	for (const page of livePages(root)) {
		const lines = readFileSync(join(root, page), "utf8").split("\n");
		let lang = null;
		let fenceStart = 0;
		let declared = new Set();
		let index = 0;
		while (index < lines.length) {
			const line = lines[index];
			if (lang === null) {
				const open = /^```([A-Za-z0-9]*)/.exec(line);
				if (open) {
					lang = open[1].toLowerCase();
					fenceStart = index + 1;
					declared = new Set();
					if (SHELL_LANGS.has(lang)) fences++;
				}
				index++;
				continue;
			}
			if (/^```\s*$/.test(line)) {
				lang = null;
				index++;
				continue;
			}
			if (!SHELL_LANGS.has(lang)) {
				index++;
				continue;
			}
			// One logical line: a trailing backslash continues onto the next source line.
			let logical = line;
			let lastLine = index + 1;
			while (/\\\s*$/.test(logical) && index + 1 < lines.length) {
				logical = logical.replace(/\\\s*$/, " ");
				index++;
				logical += lines[index].trim();
				lastLine = index + 1;
			}
			index++;
			if (/^\s*#/.test(logical)) {
				const req = REQUIRES.exec(logical);
				if (req) for (const tool of req[1].split(/[\s,]+/)) if (tool) declared.add(tool);
				continue;
			}
			const body = logical.replace(/(^|[^\\])#.*$/, "$1");
			for (const segment of shellSegments(body)) {
				const program = shellProgram(segment);
				if (!program) continue;
				words++;
				if (SHELL_PROGRAMS.has(program)) continue;
				if (SHELL_OPTIONAL.has(program)) {
					if (!declared.has(program))
						problems.push({
							page,
							line: lastLine,
							word: `${program} (no \`# requires: ${program}\`)`,
						});
					continue;
				}
				problems.push({ page, line: lastLine, word: program });
			}
		}
		if (lang !== null && !SHELL_LANGS.has(lang)) continue;
	}
	return { fences, words, problems };
}

/**
 * A chain step's path split into the two things the table must reproduce: the file the reader can
 * find (`dir` + `file`) and the flags that make it fail. `scripts/x.mjs` is the common shape, so a
 * bare `<name>.mjs` is read as `scripts/`; any other tree (`packages/engine-docs/test/coverage.js`) has to be
 * spelled out in both the chain and the row, which is what stops a table row from pointing at a
 * same-named file in a different directory.
 * @param {string} path the step's executable path as the chain writes it
 * @returns {{dir: string, file: string, name: string}}
 */
export function stepFile(path) {
	const clean = path.replace(/^\.\//u, "");
	const cut = clean.lastIndexOf("/");
	if (cut < 0) {
		const dir = clean.endsWith(".mjs") ? "scripts" : "";
		return { dir, file: clean, name: clean };
	}
	return { dir: clean.slice(0, cut), file: clean.slice(cut + 1), name: clean.slice(cut + 1) };
}

/**
 * The `check` chain as executable steps, in order. Every step is one of four shapes:
 *
 *   - `<name>.mjs` (a gate in `scripts/`, the common case — `--check` and friends are its flags);
 *   - `<dir>/<name>.js` (a script outside `scripts/`, e.g. `packages/engine-docs/test/coverage.js`);
 *   - a test file or a test glob (`scripts/*.test.js`), named as written;
 *   - a tool (`biome check .`, `prettier --check …`).
 *
 * @param {string} [root]
 * @returns {{name: string, file: string, dir: string, flags: string, kind: string}[]}
 */
export function chainSteps(root = ROOT) {
	let scripts = {};
	try {
		scripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts ?? {};
	} catch {
		return [];
	}
	return (
		String(scripts.check ?? "")
			.split("&&")
			// `node [--max-old-space-size=N] scripts/x.mjs …` is the shape of every script step, and
			// `node --test [--flag] <file|glob>` the runner invocation a test step may use: node's own
			// flags belong to the runner, not to the gate, so the row names the file and not the runner.
			.map((step) =>
				step
					.trim()
					.replace(/^node (?:--max-old-space-size=\d+\s+)?/u, "")
					.replace(/^(?:--?[\w-]+(?:=\S+)?\s+)*(?=[\w./*-]+\.(?:mjs|js)\b)/u, ""),
			)
			.map((step) => {
				const test = step.match(/^([\w./*-]+\.test\.js)(.*)$/u);
				if (test) {
					const part = stepFile(test[1]);
					return { ...part, flags: test[2].trim(), kind: "test" };
				}
				const script = step.match(/^([\w./-]+\.(?:mjs|js))(.*)$/u);
				if (script) {
					const part = stepFile(script[1]);
					return { ...part, flags: script[2].trim(), kind: "script" };
				}
				const tool = step.match(/^([a-z]+)\s+(.*)$/u);
				return tool
					? { name: tool[1], file: tool[1], dir: "", flags: tool[2].trim(), kind: "tool" }
					: { name: step, file: step, dir: "", flags: "", kind: "?" };
			})
			.filter((step) => step.name)
	);
}

/** `chain step 24` — a prose claim about a gate's position in the root `check` chain. */
export const STEP_CLAIM = /\bchain\s+step\s+(\d+)\b/giu;
/**
 * `(step 24)` — the same claim in the short shape the log uses. It is judged **only when the line
 * names a gate**, because the parenthesised form is also how the tree writes an algorithm step
 * ("the roll (step 4)", "detection (step 4)"): 2 of the 4 parenthesised occurrences measured at
 * landing are those, and the gate-name requirement separates them without a word list.
 */
export const STEP_PAREN = /\(step\s+(\d+)\)/giu;
/**
 * A gate named on the same line: a backticked script, a bare `check-x` token (the log quotes old text
 * as `check-doc-test-names (chain step 24)`, where the name sits inside a longer code span),
 * or an `npm run check:x` alias.
 */
export const STEP_NAME = /`([\w./-]+\.(?:mjs|js))`|\b(check-[\w-]+)\b|\b(check:[\w-]+)\b/u;
/** A scanner that stops finding claims must not report a clean tree. */
export const STEP_FLOOR = 2;

/** `package.json`'s `scripts`, or an empty map when it cannot be read (`checkDocCommands` reads it too). */
function npmScripts(root = ROOT) {
	try {
		return JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts ?? {};
	} catch {
		return {};
	}
}

/**
 * Check every prose `chain step N` (and, where a gate is named, `(step N)`) claim against the chain
 * it names. A claim is resolvable only when the same line also names a gate — a bare "step 3" is an
 * algorithm step in these pages, not a chain step (measured: 4 parenthesised occurrences, 2 of them
 * algorithm steps). A claim that names no gate, or a gate that matches no chain step, is counted
 * unjudgeable (`unnamed`), never guessed and never a silent pass.
 * @param {string} [root]
 * @returns {{claims: number, unnamed: number, problems: {file: string, line: number, said: number, actual: number, gate: string}[], history: {file: string, line: number, said: number, actual: number, gate: string}[]}}
 */
export function checkStepClaims(root = ROOT) {
	const byFile = new Map();
	for (const [index, step] of chainSteps(root).entries()) byFile.set(step.file, index + 1);
	const scripts = npmScripts(root);
	const problems = [];
	const history = [];
	const unjudged = [];
	let claims = 0;
	let unnamed = 0;
	// `HISTORY` hides the log from the command scan (a retired name there is evidence, not a defect),
	// but a step number names a gate that exists *now*: 4 of the 7 claims measured at landing live in
	// it. A log problem is printed as `history` and never fails the gate — rule 7 forbids rewriting a
	// past entry, so the number can only fall as `check-decisions-log` forces the archival move.
	const log = "docs/engine/decisions.md";
	const pages = livePages(root);
	if (statSync(join(root, log), { throwIfNoEntry: false }) && !pages.includes(log)) pages.push(log);
	for (const page of pages) {
		const text = readFileSync(join(root, page), "utf8");
		for (const [index, line] of text.split("\n").entries()) {
			// The claim belongs to the gate named **nearest to it**, preferring the name before it: a
			// sentence may name three gates and then say "check-span-edges (chain step 17)".
			const gates = [...line.matchAll(new RegExp(STEP_NAME.source, "gu"))].map((match) => ({
				at: match.index,
				name: match[1] ?? match[2] ?? match[3],
			}));
			const marks = [
				...[...line.matchAll(STEP_CLAIM)].map((m) => ({
					at: m.index,
					said: Number(m[1]),
					paren: false,
				})),
				// The short shape is a claim only where a gate is named on the same line.
				...(gates.length
					? [...line.matchAll(STEP_PAREN)].map((m) => ({
							at: m.index,
							said: Number(m[1]),
							paren: true,
						}))
					: []),
			].sort((a, b) => a.at - b.at);
			if (!marks.length) continue;
			if (!gates.length) {
				unnamed += marks.length;
				unjudged.push({ file: page, line: index + 1, reason: "no gate named" });
				continue;
			}
			for (const mark of marks) {
				// The parenthesised shape is a chain claim only where it *follows* its gate: "`check-x`
				// (step 9)" is a claim, "the roll (step 4)" is an algorithm step that happens to share a
				// line with a gate mentioned in prose. Measured on the tree: 4 parenthesised occurrences,
				// 2 of them algorithm steps, 0 of those adjacent to a gate.
				if (mark.paren) {
					const adjacent = gates.some(
						(gate) =>
							gate.at + gate.name.length <= mark.at && mark.at - (gate.at + gate.name.length) <= 3,
					);
					if (!adjacent) {
						unnamed++;
						unjudged.push({
							file: page,
							line: index + 1,
							reason: "the parenthesised step does not follow a gate name",
						});
						continue;
					}
				}
				// Nearest in **either** direction, the preceding name winning a tie: a sentence writes both
				// "`check-span-edges` (chain step 17)" and "Chain step 20, `npm run check:decisions`", and a
				// one-sided rule pairs the second with whatever gate the sentence mentioned earlier (measured:
				// it read `check-doc-links` for a claim about `check:decisions`).
				const named = gates.reduce((best, gate) => {
					const distance = Math.abs(gate.at - mark.at);
					const bestDistance = Math.abs(best.at - mark.at);
					if (distance !== bestDistance) return distance < bestDistance ? gate : best;
					return gate.at < mark.at ? gate : best;
				}).name;
				const bare = named.replace(/^check:/u, "").replace(/^.*\//u, "");
				// An alias (`check:manifest-refs`) names no file: its script does, and only `package.json`
				// knows the pair (`check-manifest-test-refs.mjs`). Without this the claim was skipped, never
				// judged — a silent hole, not a pass.
				const target = named.startsWith("check:")
					? (String(scripts[named] ?? "").match(/([\w.-]+\.(?:mjs|js))\b/u)?.[1] ?? null)
					: null;
				const actual = [target, bare, `${bare}.mjs`, `check-${bare}.mjs`]
					.map((candidate) => candidate && byFile.get(candidate))
					.find(Boolean);
				if (!actual) {
					// A gate name that matches no chain step (a typo, an alias with no script) is
					// unjudgeable: counted and printed, never a silent pass.
					unnamed++;
					unjudged.push({
						file: page,
						line: index + 1,
						reason: `\`${named}\` is not a chain step`,
					});
					continue;
				}
				claims++;
				const record = { file: page, line: index + 1, said: mark.said, actual, gate: bare };
				if (mark.said === actual) continue;
				if (page === log) history.push(record);
				else problems.push(record);
			}
		}
	}
	return { claims, unnamed, problems, history, unjudged };
}

/**
 * The gate scripts in the root `check` chain, in order (`scripts/<name>.mjs` entries only).
 * @param {string} [root]
 * @returns {string[]} gate basenames
 */
export function chainGates(root = ROOT) {
	return chainSteps(root)
		.map((step) => step.name)
		.filter((name) => name.endsWith(".mjs"))
		.map((name) => name.slice(0, -".mjs".length));
}

/**
 * Every `*.test.js` basename under TEST_TREES.
 * bound: a finite walk of the tracked trees, skipping the two untracked build directories.
 * @param {string} [root]
 * @returns {Set<string>}
 */
export function testBasenames(root = ROOT) {
	const out = new Set();
	const walk = (dir) => {
		const st = statSync(dir, { throwIfNoEntry: false });
		if (!st) return;
		if (!st.isDirectory()) {
			if (dir.endsWith(".test.js")) out.add(dir.split(/[\\/]/u).pop());
			return;
		}
		for (const entry of readdirSync(dir)) {
			if (entry === "node_modules" || entry === "dist") continue;
			walk(join(dir, entry));
		}
	};
	for (const tree of TEST_TREES) walk(join(root, tree));
	return out;
}

/**
 * One gate table row's first cell as an executable, in the shape `chainSteps` uses: `port-depth.mjs
 * --check` → `{file: "port-depth.mjs", dir: "scripts", flags: "--check"}`, `biome check .` →
 * `{file: "biome", dir: "", flags: "check ."}`, `packages/engine-docs/test/coverage.js` → that path's two halves.
 * A row whose gate cell is not a code span keeps the whole cell as its file, so it mismatches loudly
 * instead of passing.
 * @param {string} line markdown table row
 * @returns {{row: number, name: string, file: string, dir: string, flags: string}|null} null for a
 *   non-row line
 */
export function tableStep(line) {
	if (!/^\|\s*\d+\s*\|/u.test(line)) return null;
	const cells = line
		.split("|")
		.slice(1, -1)
		.map((cell) => cell.trim());
	const code = cells[1].match(/^`([^`]+)`/u);
	const gate = code ? code[1] : cells[1];
	const row = Number(cells[0]);
	const test = gate.match(/^([\w./*-]+\.test\.js)\s*(.*)$/u);
	if (test) {
		const part = stepFile(test[1]);
		return { row, ...part, flags: test[2].trim() };
	}
	const script = gate.match(/^([\w./-]+\.(?:mjs|js))\s*(.*)$/u);
	if (script) {
		const part = stepFile(script[1]);
		return { row, ...part, flags: script[2].trim() };
	}
	const tool = gate.match(/^([a-z]+)\s+(.*)$/u);
	if (tool) return { row, name: tool[1], file: tool[1], dir: "", flags: tool[2].trim() };
	return { row, name: gate, file: gate, dir: "", flags: "" };
}

/**
 * Do a chain step and a table row name the same executable? The file name and the flags must match
 * exactly, and so must the directory — except that a `scripts/` step may be printed as its bare
 * basename, which is the table's long-standing style (`engine-purity.mjs`). A step outside
 * `scripts/` has to be spelled with its tree, so `coverage.js` can never stand in for
 * `packages/engine-docs/test/coverage.js`.
 * @param {{file: string, dir: string, flags: string}} step
 * @param {{file: string, dir: string, flags: string}} row
 * @returns {boolean}
 */
export function sameStep(step, row) {
	if (!step || !row) return false;
	if (step.file !== row.file || step.flags !== row.flags) return false;
	if (step.dir === row.dir) return true;
	return step.dir === "scripts" && row.dir === "";
}

/**
 * A step's path as a reader should see it: with its directory unless the directory is `scripts/`,
 * which the table has always printed as a bare basename. `packages/engine-docs/test/coverage.js` therefore keeps
 * its tree and can never be confused with a `scripts/` file of the same name.
 * @param {{file: string, dir: string}} step
 * @returns {string}
 */
export function stepPath(step) {
	if (!step) return "(nothing)";
	return step.dir && step.dir !== "scripts" ? `${step.dir}/${step.file}` : step.file;
}

/** How a step reads in a message: its path, then the flags. */
export function stepLabel(step) {
	if (!step) return "(nothing)";
	return `${stepPath(step)}${step.flags ? ` ${step.flags}` : ""}`;
}

/**
 * The gate table's three claims: every gate in the chain has a row, every test it names exists, and
 * every row *is* the chain step in its position — same executable, same flags (wave 14).
 * @param {string} [root]
 * @returns {{gates:number, missing:string[], dead:Array<{name:string,line:number}>,
 *   mismatch:Array<{row:number, chain:string, table:string}>, absent:boolean}}
 */
export function checkGateTable(root = ROOT) {
	const steps = chainSteps(root);
	const path = join(root, GATE_TABLE);
	if (!statSync(path, { throwIfNoEntry: false }))
		return {
			gates: steps.filter((step) => step.kind !== "tool").length,
			missing: steps.map((step) => step.file),
			dead: [],
			mismatch: [],
			extra: [],
			order: [],
			absent: true,
		};
	const text = readFileSync(path, "utf8");
	// A row may name the gate with its flags inside the same code span (`port-depth.mjs --check`), so
	// the name test is "this file appears in a code span somewhere on the page".
	const missing = steps
		.filter((step) => step.kind === "script" || step.kind === "test" || step.kind === "?")
		.map((step) => stepPath(step))
		.filter(
			(file) =>
				!new RegExp(
					`\`[^\`]*${file.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?: [^\`]*)?\``,
					"u",
				).test(text),
		);
	// Row by row and in order: a row that names a real file the chain does not run, or the right
	// file without the flag that makes it fail, still reads as a map of `npm run check`.
	const rows = text
		.split("\n")
		.map((line, index) => {
			const row = tableStep(line);
			return row ? { ...row, line: index + 1 } : null;
		})
		.filter(Boolean);
	// The table is numbered by position, so the law is "row N names chain step N" — pair by the
	// printed number, not by array index, or one dropped row silently renames every row below it.
	const byNumber = new Map(rows.map((row) => [row.row, row]));
	const mismatch = [];
	const extra = [];
	for (let n = 1; n <= steps.length; n++) {
		const row = byNumber.get(n);
		const step = steps[n - 1];
		if (!sameStep(step, row))
			mismatch.push({
				row: n,
				chain: stepLabel(step),
				table: row ? stepLabel(row) : "(no row)",
			});
	}
	for (const row of rows)
		if (row.row > steps.length) extra.push({ row: row.row, table: stepLabel(row) });
	// Numbering is only a chain map if the numbers ascend with the lines: two rows swapped in place
	// keep their own numbers and still read as an ordered table.
	const order = [];
	for (let i = 1; i < rows.length; i++)
		if (rows[i].row <= rows[i - 1].row)
			order.push({ row: rows[i].row, line: rows[i].line, previous: rows[i - 1].row });
	const known = testBasenames(root);
	const dead = [];
	text.split("\n").forEach((line, index) => {
		for (const match of line.matchAll(/`([\w.-]+\.test\.js)`/gu)) {
			if (!known.has(match[1])) dead.push({ name: match[1], line: index + 1 });
		}
	});
	return {
		gates: steps.filter((step) => step.kind !== "tool").length,
		missing,
		dead,
		mismatch,
		extra,
		order,
		absent: false,
	};
}

function main() {
	const args = process.argv.slice(2);
	const root = args.includes("--root") ? resolve(args[args.indexOf("--root") + 1]) : ROOT;
	const report = checkDocCommands(root);
	const shell = checkShellPrograms(root);
	const gate = checkGateTable(root);
	const steps = checkStepClaims(root);
	if (gate.absent) {
		console.error(
			`check-doc-commands: ${GATE_TABLE} is missing — the gate table cannot be checked`,
		);
		return 1;
	}
	if (gate.gates < GATE_FLOOR) {
		console.error(
			`check-doc-commands: only ${gate.gates} gate(s) parsed out of the check chain — the chain scan broke`,
		);
		return 1;
	}
	if (shell.words < SHELL_FLOOR) {
		console.error(
			`check-doc-commands: only ${shell.words} program word(s) found in ${shell.fences} shell fence(s) — the fence scan broke`,
		);
		return 1;
	}
	for (const u of steps.unjudged)
		console.log(
			`${u.file}:${u.line}: a step number here cannot be judged (${u.reason}) — name the gate, or drop the number`,
		);
	for (const h of steps.history)
		console.log(
			`${h.file}:${h.line}: "chain step ${h.said}" names ${h.gate}, which is step ${h.actual} of the check chain (history — rule 7 forbids rewriting the entry, printed not failed)`,
		);
	if (steps.claims < STEP_FLOOR) {
		console.error(
			`check-doc-commands: only ${steps.claims} claim(s) of the form "chain step N" resolved — the prose scan broke (floor ${STEP_FLOOR})`,
		);
		return 1;
	}
	if (steps.problems.length) {
		for (const problem of steps.problems) {
			console.error(
				`  ${problem.file}: "chain step ${problem.said}" names ${problem.gate}, which is step ${problem.actual} of the check chain`,
			);
		}
		console.error(
			"check-doc-commands: a prose step number must match the chain it names (the gate table owns the order).",
		);
		return 1;
	}
	if (report.commands < FLOOR) {
		console.error(
			`check-doc-commands: only ${report.commands} command claim(s) found in ${report.pages} page(s) — the scan broke`,
		);
		return 1;
	}
	if (
		report.missing.length === 0 &&
		shell.problems.length === 0 &&
		gate.missing.length === 0 &&
		gate.dead.length === 0 &&
		gate.mismatch.length === 0 &&
		gate.extra.length === 0 &&
		gate.order.length === 0
	) {
		console.log(
			`check-doc-commands: ${report.commands} command claim(s) in ${report.pages} live page(s), 0 stale; ${shell.words} program word(s) in ${shell.fences} shell fence(s), 0 unknown; gate table: ${gate.gates} gate(s), 0 missing, 0 dead, every row the chain step it names; ${steps.claims} prose step claim(s), ${steps.problems.length} wrong, ${steps.unnamed} unnamed, ${steps.history.length} historical`,
		);
		return 0;
	}
	for (const m of report.missing) console.log(`${m.page}:${m.line}: ${m.name}`);
	for (const p of shell.problems)
		console.log(
			`${p.page}:${p.line}: ${p.word} is not a program a reader has — name a system command, a package.json bin, or declare the tool in a "# requires:" line`,
		);
	for (const label of gate.missing)
		console.log(`${GATE_TABLE}: the check chain runs \`${label}\`, but no gate-table row names it`);
	for (const test of gate.dead)
		console.log(
			`${GATE_TABLE}:${test.line}: \`${test.name}\` does not exist in ${TEST_TREES.join("/, ")}/`,
		);
	for (const m of gate.mismatch)
		console.log(
			`${GATE_TABLE}: row ${m.row} prints \`${m.table}\`, but the check chain's step ${m.row} runs \`${m.chain}\``,
		);
	for (const o of gate.order)
		console.log(
			`${GATE_TABLE}:${o.line}: row ${o.row} comes after row ${o.previous} — the table is numbered in chain order, one row per step`,
		);
	for (const m of gate.extra)
		console.log(
			`${GATE_TABLE}: row ${m.row} prints \`${m.table}\`, but the check chain has only ${gate.gates} gate step(s) — delete the row or land the step`,
		);
	console.error(
		`check-doc-commands: ${report.missing.length} stale command claim(s), ${shell.problems.length} unknown program(s), ${gate.missing.length} gate(s) without a row, ${gate.dead.length} dead test name(s), ${gate.mismatch.length + gate.extra.length + gate.order.length} row(s) that are not the chain step they sit in — repoint each at the command, gate or test that now does the job (rule 7), or mark the line "retired" and say what replaced it`,
	);
	return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
	process.exit(main());
