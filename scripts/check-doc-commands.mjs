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
//   - both are read in code fences as well, because that is where commands live.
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
	walk(join(root, "docs"));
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

function main() {
	const args = process.argv.slice(2);
	const root = args.includes("--root") ? resolve(args[args.indexOf("--root") + 1]) : ROOT;
	const report = checkDocCommands(root);
	if (report.commands < FLOOR) {
		console.error(
			`check-doc-commands: only ${report.commands} command claim(s) found in ${report.pages} page(s) — the scan broke`,
		);
		return 1;
	}
	if (report.missing.length === 0) {
		console.log(
			`check-doc-commands: ${report.commands} command claim(s) in ${report.pages} live page(s), 0 stale`,
		);
		return 0;
	}
	for (const m of report.missing) console.log(`${m.page}:${m.line}: ${m.name}`);
	console.error(
		`check-doc-commands: ${report.missing.length} stale command claim(s) — repoint each at the command that now does the job (rule 7), or mark the line "retired" and say what replaced it`,
	);
	return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
	process.exit(main());
