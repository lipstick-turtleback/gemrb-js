#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Span-edge gate (AGENTS.md rule 1, rule 10, lesson 64).
//
// `check-spec-cites.mjs` answers "does this span exist?" — bounds only. `check-spec-bare-cites.mjs`
// answers "which file does this bare `:NNN` belong to?". Neither asks the third question, the one a
// reader feels: **does the span's edge sit on the body it names?** A cite that opens on a blank line
// names nothing at that end, and one that ends on the blank line *after* a function's closing brace
// has drifted by one — the exact defect wave 24 measured on three pages, where **25 of 25** flagged
// spans were real (24 boundary slips and 1 dead-code framing) and no gate in the chain saw any of
// them.
//
// So this gate resolves every span's endpoint against the oracle and fails when an endpoint is
//
//   1. **blank** (empty or whitespace-only) in every candidate file — no exemption, no cue, for
//      ranges *and* for one-line cites: a line with no text cannot be what a sentence claims;
//   2. **comment-only** in every candidate file, for a **range**, unless one of the stated
//      exemptions below holds.
//
// A one-line `File.cpp:NNN` cite onto a comment is deliberately **not** judged: a comment line
// carries text, and a page that cites one is making a claim about that text (`the comment at
// Map.cpp:3435 says interpolation but samples one cell`, `the column comment Interface.cpp:4006`)
// — 29 of them live in the tree and 9 say the word "comment" outright. A *range* is arithmetic: its
// edges bound a body, so an edge inside a comment block is the same kind of slip as an edge on a
// blank line. The three exemptions, each measured against the tree rather than invented:
//
//   a. **attached** — the endpoint's comment run touches the body: a start whose run is immediately
//      followed by a code line (the block's lead comment: `//if this is the first call of the round`
//      above the line that tests `nextAttack`), an end whose run is immediately preceded by one
//      (a trailing note). It is *one line*, not a fuzzy window — a comment group with a blank line
//      between it and the code is a banner, not a lead. 348 endpoint(s) in the tree when this
//      landed, i.e. this is the common, legitimate style: the comment that explains a block is
//      part of the block.
//   b. **a comment block** — every line of the span is comment or blank, so the page is citing the
//      comment itself: `core/Map.cpp:939–948` is the drawing-order banner a page then quotes
//      (`"1. Draw background … 9. draw text"`). The span and the text agree; no body is claimed.
//   c. **cue-worded** — the citing sentence calls it a comment within `CUE_WINDOW` characters of the
//      cite (`comment`, `note`, `caveat`, `banner`, `doc comment`, `says`, `reads`, `promises`).
//      This is the residue after (a) and (b), so the list stays short and each entry is a real
//      judgement call; every exemption is counted and printed, and `--exemptions` lists them.
//
// Both ends are checked; a one-line cite only for the blank rule.
//
// **The backlog is paid** (r2251, wave 26): 365 suspects → **0**. Every one was read against the
// oracle rather than trimmed blind. The 50 detached-comment edges were the semantically dangerous
// half — a span stopping on a comment that belongs to the *next* body: `Actor.cpp:4729–4788` ended
// on `//Play hit sounds`, the banner of `PlayHitSound` at 4791, where the body's `}` is 4782, and
// `Scriptable.cpp:252–254` stopped three lines *above* the `STATE_CHARMED` test it described (now
// `254–257`). Of those 50, 49 were wrong spans and 1 was the gate's own cue set missing `commented`
// (`TTFFont.cpp:57–112` cites commented-out code on purpose). The 315 blank edges split three ways:
// 197 ended one line past a column-0 closing brace, 115 ended on a nested brace or a statement (the
// same one-line slip), 3 were single-line cites onto a blank line — one of which named a function
// that exists nowhere (`ResizeSDLViewport`: `Interface.cpp:1094` is a brace in `InitVideo`), so its
// sentence was rewritten, not its span.
//
// **CEILING is 0 — zero is the law.** The last suspect was deliberate: `verification/lessons-learned.md`
// quoted `Map.cpp:296` as the *example* of a span landing on a blank line. A cue exemption for "blank
// line" would whitelist exactly the defect this gate exists to catch, so the example was reworded to
// state the fact without citing the empty line (`Map.cpp:295` is `face = -1`; `:296` is empty). Any
// new suspect is a defect: re-derive both ends against the oracle, never raise this number.
//
// What it does not claim: that the cited line says what the page says. Only a reader decides that.
// A span can be perfectly bounded and still wrong; the reader pass is what waves 23–24 did.
//
// The ratchet is the sibling gates': `--check` fails when the suspect count rises above CEILING, or
// when the scan stops seeing the spans at all (a broken scanner must not look clean). Fixing a
// family lowers CEILING in the same commit.
//
// Population: the same live spec roots `check-spec-cites.mjs` scans — `docs/engine/mechanics`,
// `docs/engine/verification`, `docs/engine/plans`. `docs/engine/archive/` is skipped: that tree
// keeps entries verbatim, and a dated quote is history, not a claim about today's code.
//
// Usage: node --max-old-space-size=1024 scripts/check-span-edges.mjs [--check] [--quiet]
//          [--exemptions] [--root <path>] [--oracle <path>]
//
// `--check` is the ratchet; `--quiet` prints the summary and the per-page counts only (the shape a
// `npm run check` line wants while the backlog is being paid down); `--exemptions` lists what the
// three exemptions forgave, so the judgement stays auditable.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** The vendored GemRB checkout (read-only, local only — never shipped). */
export const ORACLE = resolve(ROOT, "_blobs_/gemrb-master/gemrb");

/** The roots read as instructions. `archive/` is history and is skipped by `docs()`. */
export const SCAN_DIRS = [
	join(ROOT, "docs/engine/mechanics"),
	join(ROOT, "docs/engine/verification"),
	join(ROOT, "docs/engine/plans"),
	// The root guides are read as law and sat outside every scan root (wave 28); their spans
	// are checked now. `remaining-parts-plan.md` stays out until a quoted cite has a rule.
	join(ROOT, "docs/engine/overview.md"),
	join(ROOT, "docs/engine/parity-recheck-plan.md"),
	join(ROOT, "docs/engine/platform-interface.md"),
];

/** Never walked: an archived entry quotes spans as they stood. */
const SKIP_DIRS = new Set(["archive", "node_modules"]);

/**
 * A file-qualified cite with its whole span list: `Map.cpp:1602–1609`,
 * `Actor.cpp:7125–7133,7670–7673`, `Triggers.cpp:1347/1361/1375`. The separators are the two the
 * tree actually uses — a comma and a slash — and every span in the list belongs to the same file.
 */
export const CITE =
	/\b([A-Za-z0-9_./-]+\.(?:cpp|h|py|mly|ids)):(\d+(?:\s*[–-]\s*\d+)?(?:[ \t]*[,/][ \t]*\d+(?:\s*[–-]\s*\d+)?)*)/gu;

/** One span out of a cite's list: `123`, `123–130`. */
export const SPAN = /\d+(?:\s*[–-]\s*\d+)?/gu;

/**
 * `File.cpp`/`File.h` is the docs' own placeholder for "the file this law lives in" (AGENTS.md
 * rule 1, `lessons-learned.md`); it names no real file on purpose.
 */
export const PLACEHOLDER = /^File\.(?:cpp|h)$/u;

/**
 * The cue words that make a comment endpoint deliberate, read off the sentences that cite comments
 * in the tree: `This is also why `Map::UpdateScripts`'s comment (`Map.cpp:506`) says …`, `the
 * header comment at …`, `a caveat`, `the drawing-order banner`. Case-insensitive; matched inside
 * `CUE_WINDOW` characters of the cite so a paragraph's other mentions do not count.
 */
export const CUES =
	/\bcomment(?:s|ed)?\b|\bnotes?\b|\bcaveats?\b|\bbanners?\b|\bheader comment\b|\bdoc(?:tor)? comments?\b|\bsays\b|\bsaid\b|\breads\b|\bpromises\b/i;

/** Characters of the citing line around the cite that a cue word may sit in. */
export const CUE_WINDOW = 120;

/**
 * Suspects allowed. The gate landed with the measured backlog of boundary slips the tree already
 * carried (see the header): every one was a real one-line drift, and none was a judgement call —
 * they are the work list, not an exemption. Fixing a family lowers this in the same commit.
 */
export const CEILING = 0;

/** A scanner that stops finding cites must not report a clean tree. Measured, then cut by a third. */
export const FLOORS = { spans: 3000, files: 70 };

/**
 * Split a source file into per-line kinds: `blank`, `comment` (the line holds nothing but comment
 * text) or `code`. Block comments are tracked across lines; strings are skipped so a `//` or `#`
 * inside one is not a comment start.
 *
 * A small scanner is enough, and the direction of its mistakes is the safe one: a line it calls
 * `code` because a string confused it can only make this gate report *less*.
 * @param {string} text the file's contents
 * @param {string} [name] the file's name (decides the comment syntax: `.py`/`.mly` use `#`)
 * @returns {("blank"|"comment"|"code")[]} one kind per line
 */
export function classify(text, name = "x.cpp") {
	const python = /\.(?:py|mly)$/u.test(name);
	const kinds = [];
	let block = false;
	for (const line of text.split("\n")) {
		let sawCode = false;
		let i = 0;
		while (i < line.length && !sawCode) {
			if (block) {
				const close = line.indexOf("*/", i);
				if (close < 0) {
					i = line.length;
					break;
				}
				i = close + 2;
				block = false;
				continue;
			}
			const char = line[i];
			if (python) {
				if (char === "#") break;
			} else if (char === "/" && line[i + 1] === "/") break;
			else if (char === "/" && line[i + 1] === "*") {
				block = true;
				i += 2;
				continue;
			}
			if (char === '"' || char === "'") {
				const quote = char;
				i++;
				while (i < line.length && line[i] !== quote) i += line[i] === "\\" ? 2 : 1;
				i++;
				sawCode = true;
				continue;
			}
			if (!/\s/u.test(char)) sawCode = true;
			i++;
		}
		if (sawCode) kinds.push("code");
		else if (line.trim() === "") kinds.push("blank");
		else kinds.push("comment");
	}
	return kinds;
}

/**
 * Index the oracle by basename. Paths only — a span needs a line count and a per-line kind map, and
 * those are read (once, cached) only for the few hundred files the specs actually cite.
 * @param {string} [root] oracle root
 * @returns {Map<string, string[]>} basename → absolute paths
 */
export function indexOracle(root = ORACLE) {
	const index = new Map();
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch (error) {
			// Rule 12: an unreadable root is reported, never treated as "no cite".
			console.error(`check-span-edges: cannot read ${dir}: ${error?.message ?? error}`);
			return;
		}
		for (const entry of entries) {
			if (SKIP_DIRS.has(entry.name)) continue;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (/\.(?:cpp|h|py|mly|ids)$/u.test(entry.name)) {
				index.set(entry.name, [...(index.get(entry.name) ?? []), path]);
			}
		}
	};
	walk(root);
	return index;
}

/** Read + classify a file once; both the bounds and the edges need the answer. */
export function oracleFile(path) {
	const text = readFileSync(path, "utf8");
	return { text, kinds: classify(text, basename(path)) };
}

/**
 * Is the comment run that holds `line` touching the body on the side a span opens from?
 * A **start** is attached when its run is immediately followed by a code line (the block's lead
 * comment); an **end** when its run is immediately preceded by one (a trailing note). One blank line
 * between breaks the attachment — that is a banner, not a lead.
 * @param {string[]} kinds the file's per-line kinds
 * @param {number} line 1-based line
 * @param {"start"|"end"} side which edge of the span this is
 * @returns {boolean}
 */
export function attached(kinds, line, side) {
	if (side === "start") {
		let end = line;
		while (end < kinds.length && kinds[end] === "comment") end++;
		return kinds[end] === "code";
	}
	let begin = line;
	while (begin > 1 && kinds[begin - 2] === "comment") begin--;
	return kinds[begin - 2] === "code";
}

/** Is every line of the span comment or blank? Then the page is citing the comment itself. */
export function commentBlock(kinds, start, end) {
	for (let line = start; line <= end; line++) {
		const kind = kinds[line - 1];
		if (kind !== "comment" && kind !== "blank") return false;
	}
	return true;
}

/**
 * The cue word of a citing line, if it names the comment near enough to count.
 * @param {string} text the whole markdown source
 * @param {number} index the cite's offset in `text`
 * @param {number} line 1-based line the cite sits on
 * @returns {string|null} the matched cue, for the report
 */
export function cue(text, index, line) {
	const lines = text.split("\n");
	const at = index - (lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0));
	const window = lines[line - 1] ?? "";
	const from = Math.max(0, at - CUE_WINDOW);
	const slice = window.slice(from, at + CUE_WINDOW);
	const match = slice.match(CUES);
	return match ? match[0] : null;
}

/**
 * Every span of one page with the verdict on its two edges.
 * @param {string} text markdown source
 * @param {Map<string, string[]>} index from `indexOracle`
 * @param {string} [label] the page's path, for the records
 * @param {(path: string) => {text: string, kinds: string[]}} [read] oracle reader (fixtures inject)
 * @returns {{cites: number, spans: number, unresolved: number, suspects: object[],
 *   exemptions: object[]}}
 */
export function pageSuspects(text, index, label = "<inline>", read = oracleFile) {
	const lines = text.split("\n");
	const records = [];
	let cites = 0;
	let spans = 0;
	let unresolved = 0;
	const suspects = [];
	const exemptions = [];
	for (const match of text.matchAll(CITE)) {
		const [full, cite, list] = match;
		if (PLACEHOLDER.test(cite)) continue;
		cites++;
		const line = text.slice(0, match.index).split("\n").length;
		const at = { file: label, line, text: (lines[line - 1] ?? "").trim() };
		const wanted = [...list.matchAll(SPAN)].map(([span]) => {
			const [startText, endText] = span.split(/[–-]/u);
			const start = Number(startText.trim());
			return { span: span.trim(), start, end: endText ? Number(endText.trim()) : start };
		});
		spans += wanted.length;
		let candidates = index.get(basename(cite)) ?? [];
		if (cite.includes("/")) {
			const suffix = `/${cite}`;
			candidates = candidates.filter((path) => path.replaceAll("\\", "/").endsWith(suffix));
		}
		const loaded = candidates.map((path) => ({ path, ...read(path) }));
		const fitting = loaded.filter((file) =>
			wanted.every(
				(span) => span.start >= 1 && span.end >= span.start && span.end <= file.kinds.length,
			),
		);
		if (!fitting.length) {
			// `check-spec-cites` owns the unresolvable ones; counting them here keeps the summary honest.
			unresolved += wanted.length;
			continue;
		}
		const found = cue(text, match.index, line);
		for (const span of wanted) {
			const single = span.start === span.end;
			const here = { ...at, cite: `${full}` };
			const side = (which) => {
				const at = which === "start" ? span.start : span.end;
				const kinds = fitting.map((file) => file.kinds[at - 1]);
				if (kinds.includes("code")) return null;
				if (kinds.every((kind) => kind === "blank")) return { kind: "blank", side: which };
				if (single) return null; // a one-line cite of a comment is a claim about its text
				const attachedAny = fitting.some((file) => attached(file.kinds, at, which));
				if (attachedAny) {
					exemptions.push({ ...here, span: span.span, kind: "attached", side: which });
					return null;
				}
				if (fitting.some((file) => commentBlock(file.kinds, span.start, span.end))) {
					exemptions.push({ ...here, span: span.span, kind: "comment-block", side: which });
					return null;
				}
				if (found) {
					exemptions.push({ ...here, span: span.span, kind: `cue:${found}`, side: which });
					return null;
				}
				return { kind: "comment", side: which };
			};
			const start = side("start");
			const end = single ? null : side("end");
			const bad = [start, end].filter(Boolean);
			if (!bad.length) continue;
			const first = fitting[0];
			suspects.push({
				...here,
				span: span.span,
				kind: bad.map((entry) => entry.kind).join("+"),
				detail: bad.map((entry) => `${entry.side} ${entry.kind}`).join(", "),
				got: bad
					.map((entry) => {
						const at = entry.side === "start" ? span.start : span.end;
						return (first.text.split("\n")[at - 1] ?? "<eof>").trim();
					})
					.join(" | "),
			});
		}
	}
	return { cites, spans, unresolved, suspects, exemptions };
}

/** Every live doc under the scan roots, in a deterministic order. */
export function docFiles(dirs = SCAN_DIRS) {
	const files = [];
	const walk = (dir) => {
		// A scan root may be one page rather than a directory.
		if (statSync(dir).isFile()) {
			if (dir.endsWith(".md")) files.push(dir);
			return;
		}
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch (error) {
			console.error(`check-span-edges: cannot read ${dir}: ${error?.message ?? error}`);
			return;
		}
		for (const entry of entries) {
			if (SKIP_DIRS.has(entry.name)) continue;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (entry.name.endsWith(".md")) files.push(path);
		}
	};
	for (const dir of dirs) walk(dir);
	return files.sort();
}

/**
 * The whole tree.
 * @param {{dirs?: string[], index?: Map<string, string[]>,
 *   read?: (path: string) => {text: string, kinds: string[]}}} [options]
 * @returns {{stats: object, suspects: object[], exemptions: object[], byFile: object[]}}
 */
export function treeSuspects(options = {}) {
	const dirs = options.dirs ?? SCAN_DIRS;
	const index = options.index ?? indexOracle();
	const read = options.read ?? oracleFile;
	const root = options.root ?? ROOT;
	const stats = { files: 0, cites: 0, spans: 0, unresolved: 0, ok: 0, blank: 0, comment: 0 };
	const suspects = [];
	const exemptions = [];
	const byFile = [];
	for (const path of docFiles(dirs)) {
		const text = readFileSync(path, "utf8");
		const label = relative(root, path);
		const page = pageSuspects(text, index, label, read);
		stats.files++;
		stats.cites += page.cites;
		stats.spans += page.spans;
		stats.unresolved += page.unresolved;
		stats.blank += page.suspects.filter((s) => s.kind.includes("blank")).length;
		stats.comment += page.suspects.filter((s) => s.kind.includes("comment")).length;
		for (const suspect of page.suspects) suspects.push(suspect);
		for (const exemption of page.exemptions) exemptions.push(exemption);
		if (page.suspects.length) byFile.push({ file: label, suspects: page.suspects.length });
	}
	stats.ok = stats.spans - stats.unresolved - suspects.length;
	return { stats, suspects, exemptions, byFile };
}

/**
 * The gate's verdict, so both guards can be pinned without spawning a process.
 * @param {{spans: number, files: number}} stats measured counts
 * @param {number} suspectCount measured suspects
 * @param {{check?: boolean, ceiling?: number, floors?: {spans: number, files: number}}} [options]
 * @returns {{failed: boolean, errors: string[]}}
 */
export function verdict(stats, suspectCount, options = {}) {
	const check = options.check ?? false;
	const ceiling = options.ceiling ?? CEILING;
	const floors = options.floors ?? FLOORS;
	const errors = [];
	if (stats.spans < floors.spans || stats.files < floors.files) {
		errors.push(
			`check-span-edges: only ${stats.spans} span(s) in ${stats.files} file(s) (floors ` +
				`${floors.spans}/${floors.files}) — the scanner or the tree is broken, not clean.`,
		);
	}
	if (check && suspectCount > ceiling) {
		errors.push(
			`check-span-edges: ${suspectCount} span(s) with a bad edge exceed the ceiling ${ceiling} — ` +
				"re-derive both ends against the oracle (start on the first statement, end on the body's " +
				"closing brace), then lower the ceiling once a family is done.",
		);
	}
	return { failed: errors.length > 0, errors };
}

function main() {
	const args = process.argv.slice(2);
	const CHECK = args.includes("--check");
	const QUIET = args.includes("--quiet");
	const EXEMPTIONS = args.includes("--exemptions");
	const argValue = (name) => {
		const i = args.indexOf(name);
		return i >= 0 ? args[i + 1] : null;
	};
	const oraclePath = argValue("--oracle") ?? ORACLE;
	const rootArg = argValue("--root");
	if (rootArg) process.chdir(resolve(rootArg));
	try {
		if (!statSync(oraclePath).isDirectory()) throw new Error("not a directory");
	} catch (error) {
		console.log(
			`check-span-edges: SKIPPED — no oracle checkout at ${
				relative(process.cwd(), oraclePath) || oraclePath
			} (${error.message}). The GemRB sources are local-only (rule 2), so span edges are checked ` +
				"where they exist.",
		);
		return;
	}
	// `--root` has already changed the working directory, so the roots are re-derived from it —
	// from one list, so a root added to `SCAN_DIRS` cannot be silently dropped from the run.
	const dirs = SCAN_DIRS.map((dir) => join(resolve(), relative(ROOT, dir)));
	const { stats, suspects, exemptions, byFile } = treeSuspects({
		dirs,
		index: indexOracle(oraclePath),
		root: process.cwd(),
	});
	const attachedCount = exemptions.filter((entry) => entry.kind === "attached").length;
	const blockCount = exemptions.filter((entry) => entry.kind === "comment-block").length;
	const cueCount = exemptions.length - attachedCount - blockCount;
	console.log(
		`check-span-edges: ${stats.spans} span(s) in ${stats.cites} cite(s) across ${stats.files} ` +
			`doc(s) — ${stats.ok} bounded by a body, ${stats.blank} with a blank edge, ${stats.comment} ` +
			`with a detached comment edge (${suspects.length} suspect(s), ceiling ${CEILING}); ` +
			`${exemptions.length} comment edge(s) exempt: ${attachedCount} attached to the body, ` +
			`${blockCount} a comment block, ${cueCount} cue-worded; ${stats.unresolved} span(s) ` +
			"unresolved (check-spec-cites owns those)",
	);
	const overCeiling = suspects.length > CEILING;
	if (!QUIET && (!CHECK || overCeiling)) {
		for (const suspect of suspects) {
			console.log(
				`  ${suspect.file}:${suspect.line} ${suspect.kind} ${suspect.span} (${suspect.detail})`,
			);
			console.log(`      ${suspect.text}`);
			if (suspect.got) console.log(`      oracle: ${suspect.got}`);
		}
		for (const page of byFile.sort((a, b) => b.suspects - a.suspects)) {
			console.log(`  ${page.file}: ${page.suspects} suspect(s)`);
		}
	}
	if (EXEMPTIONS) {
		for (const entry of exemptions) {
			console.log(`  ${entry.file}:${entry.line} ${entry.kind} ${entry.span} (${entry.side})`);
			console.log(`      ${entry.text}`);
		}
	}
	const result = verdict(stats, suspects.length, { check: CHECK });
	for (const error of result.errors) console.error(error);
	if (result.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
