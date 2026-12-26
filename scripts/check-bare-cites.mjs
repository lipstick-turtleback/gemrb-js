// SPDX-License-Identifier: GPL-2.0-or-later
// Bare-cite attribution gate (AGENTS.md rule 1 + rule 10).
//
// A ported comment usually names the oracle file once and then writes the remaining spans as bare
// `:NNNN` — `LoadEncoding's silent false (:1620–1622)`, `the clamp (:179)`. `check-oracle-cites`
// only resolves cites that name their file (`File.cpp:123`), so that whole second half of the
// citation record went unchecked, and r2162 found nine of them pointing at the wrong lines in one
// file. This gate resolves them too:
//
//   1. a bare span belongs to an oracle file named where the reader can see it — the same run of
//      comment lines, the file's own header (the module's primary source), or the last file named
//      before it. Every candidate may satisfy it (a comment naming both `GUIOPT.py` and
//      `GUIOPTControls.py` may point into either);
//   2. it must fit inside one of them (a span past EOF is always drift);
//   3. it must not land on a blank line in every candidate (a cite to a blank line names nothing).
//
// It deliberately does not claim the cited line says what the comment says — only a reader can
// decide that (r2163 re-read one family and corrected 76 spans). What it catches is the arithmetic
// half: a stale snapshot whose numbering drifted.
//
// The backlog is older than the gate, so the gate is a RATCHET: `--check` fails when the suspect
// count rises above CEILING, or when the scan stops seeing the cites at all (a broken scanner must
// not look clean). Fixing a family lowers CEILING in the same commit.
//
// Usage: node --max-old-space-size=1024 scripts/check-bare-cites.mjs [--check] [--root <path>]
//          [--oracle <path>]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { PORT_ROOTS } from "./port-roots.mjs";

/**
 * Suspects allowed (r2219's discipline: a family that is fixed lowers the number in the same commit).
 * r2163–r2172 corrected the iwd2 GUI-script families, the two plugins, the core modules, boot.js and the
 * pst GUI pages; r2188 fixed GUILOAD's overrun; r2189 AreaAnimation's two-sided cites. **r2224 took the
 * last 21 to zero** — 4 past EOF (a cite into a file that does not have that line) and 17 that pointed
 * at a blank oracle line, i.e. every one was a wrong cite, not a formatting preference: boot's phantom
 * `:4590`, Control's `:354` for a 352-line file, Tooltip's `:1979` and Movable's `:2693` naming the wrong
 * file, GameControl's `:351`/`:918`/`:1090`, View's `:614`/`:616`, AREFormat's `:888`, CHUImporter's
 * `:193`, GUIScript's `:12686`/`:4844`, OGGReader's six (off by eighteen lines), and IniSpawn's header,
 * which cited its own JS lines as if they were oracle ones. Zero is now the law.
 */
export const CEILING = 0;
/** A scanner that stops finding cites must not report a clean tree. */
export const FLOOR = 6000;
export const SCAN_DIRS = PORT_ROOTS;
export const EXTENSIONS = [".js", ".mjs"];
const SKIP_DIRS = new Set(["dist", "node_modules", "_tmp_", "grb-tmp"]);
/** Any oracle file name, with or without a line (`GUIOPT.py's`, `LoadEncoding (Interface.cpp:1620)`). */
export const MENTION = /\b([A-Za-z0-9_./-]+\.(?:cpp|h|py|mly|ids))\b/g;
/** A bare span: `:179`, `:1620–1622`. The lookbehind leaves `File.cpp:12`, `1:2`, `http://` out. */
export const BARE = /(?<![A-Za-z0-9_./]):(\d{1,5})(?:[–-](\d{1,5}))?(?![A-Za-z0-9])/g;

/** Index every oracle file under its bare name; a repeated name keeps all candidates. */
export function indexOracle(dir, root = dir, out = new Map()) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) indexOracle(path, root, out);
		else if (/\.(cpp|h|py|mly|ids)$/.test(entry.name)) {
			const text = readFileSync(path, "utf8").split("\n");
			const list = out.get(entry.name) ?? [];
			list.push({ path: relative(root, path), lines: text.length, text });
			out.set(entry.name, list);
		}
	}
	return out;
}

export function walk(dir, files = []) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!SKIP_DIRS.has(entry.name)) walk(path, files);
		} else if (EXTENSIONS.some((ext) => entry.name.endsWith(ext))) files.push(path);
	}
	return files;
}

/**
 * Comment-only text per line. A small scanner is enough because a wrong answer only ever makes this
 * gate report LESS (a stray `//` inside a string hides a comment, it never invents one).
 */
export function commentLines(text) {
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
					i++;
				} else line += c;
				continue;
			}
			if (mode === "line") {
				line += c;
				continue;
			}
			if (quote) {
				if (c === "\\") i++;
				else if (c === quote) quote = null;
				continue;
			}
			if (c === '"' || c === "'" || c === "`") {
				quote = c;
				continue;
			}
			if (c === "/" && raw[i + 1] === "/") {
				mode = "line";
				i++;
				continue;
			}
			if (c === "/" && raw[i + 1] === "*") {
				mode = "block";
				i++;
			}
		}
		out.push(line);
		if (mode === "line") mode = "code";
	}
	return out;
}

/** Suspects for one file's source text, given the oracle index. */
export function fileSuspects(text, index, label = "<inline>") {
	const comments = commentLines(text);
	const headerNames = new Set();
	for (const m of comments.slice(0, 30).join("\n").matchAll(MENTION)) {
		headerNames.add(m[1].split("/").pop());
	}
	const suspects = [];
	let carry = null;
	let i = 0;
	while (i < comments.length) {
		if (!comments[i]) {
			i++;
			continue;
		}
		let j = i;
		while (j < comments.length && comments[j]) j++;
		const run = comments.slice(i, j).join("\n");
		const names = new Set();
		for (const m of run.matchAll(MENTION)) names.add(m[1].split("/").pop());
		if (names.size) carry = [...names].at(-1);
		const pool = [...new Set([...names, ...headerNames, ...(carry ? [carry] : [])])];
		const cands = pool
			.map((name) => index.get(name))
			.filter(Boolean)
			.flat();
		for (const m of run.matchAll(BARE)) {
			const start = Number(m[1]);
			const end = m[2] ? Number(m[2]) : start;
			const span = `:${m[1]}${m[2] ? `–${m[2]}` : ""}`;
			if (!cands.length) continue;
			if (!cands.some((c) => end <= c.lines)) {
				const max = Math.max(...cands.map((c) => c.lines));
				suspects.push({
					line: i + 1,
					kind: "overrun",
					cite: `${pool.join(",")}${span}`,
					detail: `max ${max}`,
				});
				continue;
			}
			if (start === end && cands.every((c) => !(c.text[start - 1] ?? "").trim())) {
				suspects.push({ line: i + 1, kind: "blank", cite: `${pool.join(",")}${span}`, detail: "" });
			}
		}
		i = j;
	}
	return suspects.map((s) => ({ ...s, file: label }));
}

/** The whole tree against an oracle index. */
export function treeSuspects(index, dirs = SCAN_DIRS) {
	const stats = { files: 0, spans: 0, ok: 0, overrun: 0, blank: 0 };
	const suspects = [];
	for (const file of dirs.flatMap((dir) => walk(dir))) {
		const text = readFileSync(file, "utf8");
		stats.files++;
		for (const m of commentLines(text).join("\n").matchAll(BARE)) stats.spans++;
		for (const suspect of fileSuspects(text, index, relative(".", file))) {
			suspects.push(suspect);
			stats[suspect.kind]++;
		}
		stats.ok = stats.spans - stats.overrun - stats.blank;
	}
	return { stats, suspects };
}

function main() {
	const args = process.argv.slice(2);
	const CHECK = args.includes("--check");
	const argValue = (name) => {
		const i = args.indexOf(name);
		return i >= 0 ? args[i + 1] : null;
	};
	const rootArg = argValue("--root");
	if (rootArg) process.chdir(resolve(rootArg));
	const oraclePath = argValue("--oracle") ?? resolve("_refs_/gemrb-master/gemrb");
	try {
		if (!statSync(oraclePath).isDirectory()) throw new Error("not a directory");
	} catch (error) {
		console.log(
			`check-bare-cites: SKIPPED — no oracle checkout at ${relative(process.cwd(), oraclePath) || oraclePath} ` +
				`(${error.message}). The GemRB sources are local-only (rule 2), so cite freshness is checked where they exist.`,
		);
		return;
	}
	const { stats, suspects } = treeSuspects(indexOracle(oraclePath));
	console.log(
		`check-bare-cites: ${stats.spans} bare span(s) in ${stats.files} file(s) — ${stats.ok} attributed, ` +
			`${stats.overrun} past EOF, ${stats.blank} on a blank line (${suspects.length} suspect(s), ceiling ${CEILING})`,
	);
	// The gate prints the summary only; the full list is for a person fixing a family.
	const overCeiling = suspects.length > CEILING;
	if (!CHECK || overCeiling) {
		for (const s of suspects)
			console.log(`  ${s.file}:${s.line} ${s.kind} ${s.cite}${s.detail ? ` (${s.detail})` : ""}`);
	}
	let failed = false;
	if (stats.spans < FLOOR) {
		console.error(
			`check-bare-cites: only ${stats.spans} span(s) found (floor ${FLOOR}) — the scanner is broken, not the tree clean.`,
		);
		failed = true;
	}
	if (CHECK && suspects.length > CEILING) {
		console.error(
			`check-bare-cites: ${suspects.length} suspect(s) exceed the ceiling ${CEILING} — re-read the cite against the ` +
				"oracle, correct it, and lower the ceiling once a family is done.",
		);
		failed = true;
	}
	if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
