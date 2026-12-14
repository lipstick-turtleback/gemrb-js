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
// The third rule (SPANEDGE-3, wave 31) asks a question the two edge rules cannot: **does the span
// stop in the middle of a definition it has just reached?** A span whose last or second-to-last
// line carries a definition head — `void Map::UpdateScripts() {`, `class FogRenderer {`, `def
// LevelIncrease(self):` — while that definition's body runs past the span end names a fragment on
// purpose, and the pages that did it were describing the *whole* function (`strrefs.h:21–215`
// stopped 9 enumerators short of the `HCStrings` enum it presented itself as). The body is
// brace-matched from the opening `{` (Python by indentation), so a span that ends on a class's last
// initializer or a helper's own closing line is clean: the test is where the body *ends*, not
// whether a line looks declarative. A declaration with no body cannot cut, macro hooks
// (`GEMRB_PLUGIN`, `PLUGIN_CLASS`) are registrations rather than definitions, and a bare basename
// is acquitted by any candidate that does not cut. Measured on landing: 35 suspects, **33 defects**
// and 2 complete spans extended to whole definitions; the tree is 0 since.
//
// The fourth rule (SPANEDGE-4) widens the third from the span's last two lines to **any interior
// line**: a span may run into a definition's head in its middle (`Game.cpp:393–441` stopped inside
// `JoinParty`), and the same body test decides it. Two exemptions keep that honest rather than
// noisy, both measured on the tree: the **closing-brace tail** (the house style stops on the last
// statement and leaves the `}` lines out — 105 spans today) and the **`slice` marker** (a word in
// the citing line; a fragment kept on purpose must say so — 5 spans today). Both are printed with
// their counts, so an exemption never becomes a silent pass.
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
// keeps entries verbatim, and a dated quote is history, not a claim about today's code. A cite is
// resolved against the tree its extension names: `cpp/h/py/mly/ids` against the oracle, `.js`/`.mjs`
// against the port (`packages/`, `apps/`, `scripts/` — the sibling gate's own `indexPort`). That
// second half was SPANEDGE-1: until wave 31 a port-to-port span was not judged at all, and turning
// the reader on found **25 defects in 357 spans** (blank and comment edges, two spans that stopped
// inside the function they had just reached).
//
// Usage: node --max-old-space-size=1024 scripts/check-span-edges.mjs [--check] [--quiet]
//          [--exemptions] [--root <path>] [--oracle <path>]
//
// `--check` is the ratchet; `--quiet` prints the summary and the per-page counts only (the shape a
// `npm run check` line wants while the backlog is being paid down); `--exemptions` lists what the
// three exemptions forgave, so the judgement stays auditable.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { indexPort, JS_CITE } from "./check-spec-cites.mjs";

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
	// The decision log joins under a **ratchet** (see `RATCHET`): it quotes spans as they stood, rule 7
	// forbids rewriting an entry, and its sloppy edges are the price of being history. Measured in
	// wave 32 with all four rules live (31); the number may only fall.
	join(ROOT, "docs/engine/decisions.md"),
];

/**
 * Suspects allowed per file, for a file the zero law cannot govern (a history file). The count is
 * printed with its allowance and may only fall; a new entry here is a design decision.
 */
export const RATCHET = new Map([["docs/engine/decisions.md", 31]]);

/**
 * The ratchet's own law, so it can be pinned without spawning the gate: a history file may sit at its
 * allowance or below it, never above.
 * @param {{file: string}[]} problems the measured suspects
 * @param {Map<string, number>} [ratchet] allowance per file
 * @returns {string[]} one message per file over its allowance
 */
export function ratchetErrors(problems, ratchet = RATCHET) {
	const errors = [];
	for (const [file, allowance] of ratchet) {
		const count = problems.filter((problem) => problem.file === file).length;
		if (count > allowance) {
			errors.push(
				`${file} has ${count} bad edge(s), above its ratchet of ${allowance} — a history file may not get worse`,
			);
		}
	}
	return errors;
}

/** Never walked: an archived entry quotes spans as they stood. */
const SKIP_DIRS = new Set(["archive", "node_modules"]);

/**
 * A file-qualified cite with its whole span list: `Map.cpp:1602–1609`,
 * `Actor.cpp:7125–7133,7670–7673`, `Triggers.cpp:1347/1361/1375`. The separators are the two the
 * tree actually uses — a comma and a slash — and every span in the list belongs to the same file.
 */
export const CITE =
	/\b([A-Za-z0-9_./-]+\.(?:cpp|h|py|mly|ids|js|mjs)):(\d+(?:\s*[–-]\s*\d+)?(?:[ \t]*[,/][ \t]*\d+(?:\s*[–-]\s*\d+)?)*)/gu;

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
 * The word that marks a span as a deliberate **slice** of a definition (SPANEDGE-4). A slice and a
 * sloppy cut are structurally identical — `saving-throws`'s `3276–3285` is 10 lines of a 120-line
 * function, and so is a span that simply stopped early — so only the sentence can decide, and the
 * gate's job is to make it say so. Measured on landing: 6 spans needed the word, all of them pages
 * that then kept a fragment on purpose.
 */
export const SLICE = /\bslices?\b/iu;

/** Characters of the citing line around the cite that `slice` may sit in. */
export const SLICE_WINDOW = 80;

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
 * The same reader for the port's own JavaScript. A `.js`/`.mjs` cite names `packages/engine/src`
 * or `apps/`, which the oracle index cannot see — so SPANEDGE-1's second half was a whole class of
 * spans that no gate judged at all.
 * @param {string} path absolute path under the repo
 * @returns {{text: string, kinds: string[]}} the file and its per-line kinds
 */
export function portFile(path) {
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
 * Does the citing sentence call this span a slice? Same window machinery as `cue`, and the match is
 * reported so a mark is auditable rather than a silent pass.
 * @param {string} text the whole markdown source
 * @param {number} index the cite's offset in `text`
 * @param {number} line 1-based line the cite sits on
 * @returns {string|null} the matched word, for the report
 */
export function sliceMark(text, index, line) {
	// The whole citing line, not a window: the marker sits at the end of the sentence that lists the
	// spans (`… 3276–3285 and Actor.h:301–306; the 3276–3285 span is a slice`), and a window narrow
	// enough to be "near" would miss it there. One line is one claim, and the mark is printed.
	const window = text.split("\n")[line - 1] ?? "";
	const match = window.match(SLICE);
	return match ? match[0] : null;
}

/**
 * Keywords that open a block without defining anything. A line carrying one can end with `{` and
 * still not be a definition head, which is why they are excluded by name rather than by shape.
 */
export const STATEMENT_HEADS =
	/^(?:if|for|while|switch|do|else|return|case|catch|try|delete|new|throw)\b/u;

/**
 * The definition that starts on line `at` (0-based), with the last line of its body if that body
 * can be measured. Answers SPANEDGE-3's question: a span whose edge lands here names a fragment
 * unless the body ends on that edge.
 * @param {string[]} lines the file's lines
 * @param {string[]} kinds `classify`'s per-line kinds (comments are skipped when matching braces)
 * @param {number} at the 0-based line to test
 * @param {string} [name] the file's name (`.py`/`.mly` decide the definition syntax)
 * @returns {{symbol: string, line: number, bodyEnd: number}|null} the head, or null
 */
export function definitionHead(lines, kinds, at, name = "x.cpp") {
	// A head must be *code*: a commented-out `/*if (…) {` is not a definition, and the brace matcher
	// would happily run from it to the next real one.
	if (kinds[at] === "comment") return null;
	const line = lines[at] ?? "";
	if (/\.(?:py|mly)$/u.test(name)) {
		const head = line.match(/^(\s*)(?:def|class)\s+(\w+)/u);
		if (!head) return null;
		const indent = head[1].length;
		let bodyEnd = at + 1;
		for (let i = at + 1; i < lines.length; i++) {
			const text = lines[i];
			if (!text.trim()) continue;
			if (text.match(/^\s*/u)[0].length <= indent) break;
			bodyEnd = i + 1;
		}
		return { symbol: head[2], line: at + 1, bodyEnd };
	}
	const trimmed = line.trim();
	// A macro hook is a registration (`GEMRB_PLUGIN(0x…, "…")`, `PLUGIN_CLASS(…, "…")`), not a body.
	if (/^[A-Z][A-Z0-9_]*\s*\(/u.test(trimmed)) return null;
	// `} else if (…) {` opens a block on the closing brace of the previous one; strip the brace run
	// so the keyword test sees `else`, not `}`.
	const bare = trimmed.replace(/^[}\s]+/u, "");
	if (!bare || bare.endsWith(";")) return null;
	// A member-initializer line (`: ScrollView(frame), manager(mgr) {`) ends with `{` and carries
	// `(`, but it is not a head: the definition's `:` belongs to the constructor above it.
	if (/^[:,]/u.test(trimmed)) return null;
	const braceHere = trimmed.endsWith("{");
	const braceNext = (lines[at + 1] ?? "").trim() === "{";
	if (!braceHere && !braceNext) return null; // a declaration with no body cannot cut
	let symbol;
	const aggregate = bare.match(/^(?:class|struct|enum|union)\s+(\w+)/u);
	if (aggregate) symbol = aggregate[1];
	else {
		if (!bare.includes("(") || STATEMENT_HEADS.test(bare)) return null;
		const named = bare.slice(0, bare.indexOf("(")).match(/([A-Za-z_~]\w*)\s*$/u);
		if (!named) return null;
		symbol = named[1];
	}
	let depth = 0;
	let opened = false;
	for (let i = at; i < lines.length; i++) {
		if (kinds[i] === "comment") continue;
		for (const character of lines[i]) {
			if (character === "{") {
				depth++;
				opened = true;
				continue;
			}
			if (character !== "}") continue;
			depth--;
			if (opened && depth === 0) return { symbol, line: at + 1, bodyEnd: i + 1 };
		}
	}
	return { symbol, line: at + 1, bodyEnd: -1 }; // unbalanced: a body we cannot close cannot cut
}

/**
 * Does a span's right edge land on a definition head whose body runs past it? The question is asked
 * of both the last and the second-to-last line, because the two shapes it found in the tree were one
 * line apart: `def LevelIncrease` as the span's last line and `SetControlStatus`'s `{` as its
 * second-to-last.
 * @param {{text: string, kinds: string[]}} file the candidate source
 * @param {string} path the candidate's path (decides the comment and definition syntax)
 * @param {number} start the span's first line (1-based)
 * @param {number} end the span's last line (1-based)
 * @returns {{symbol: string, line: number, bodyEnd: number}|null} the cut definition, or null
 */
export function headCut(file, path, start, end) {
	if (end <= start) return null; // a one-line cite names a line, not a body
	const lines = file.text.split("\n");
	// Any interior line can hold the head the span ran into, not just the last two: `CharGenEnd.py`
	// `100–118` stopped inside `RunGame`, whose `def` sits at 100 (the span's own first line) — that
	// one is the subject — while `Game.cpp:393–441` stopped inside `JoinParty`'s body.
	for (let at = end; at > start; at--) {
		const head = definitionHead(lines, file.kinds, at - 1, path);
		if (head && head.bodyEnd > end) return head;
	}
	return null;
}

/**
 * Is what follows the span *just the definition's tail*? The house style stops a span on the last
 * statement and omits the `}` lines that close it (measured: 74 brace tails and 27 that also omit a
 * `return`), so a tail of blank lines, comments, closing braces and a bare `return` is not a defect.
 * @param {{text: string, kinds: string[]}} file the candidate source
 * @param {number} end the span's last line (1-based)
 * @param {number} bodyEnd the head's last body line (1-based)
 * @returns {boolean} true when every line in `(end, bodyEnd]` is house-style tail
 */
export function tailOnly(file, end, bodyEnd) {
	const lines = file.text.split("\n");
	for (let at = end + 1; at <= bodyEnd; at++) {
		const kind = file.kinds[at - 1];
		if (kind === "blank" || kind === "comment") continue;
		const text = (lines[at - 1] ?? "").trim();
		if (/^[)\]}{]+[,;]{0,2}$/u.test(text)) continue;
		// C's `return x;` and Python's `return` both count: the statement is the last one either way.
		if (/^return\b/u.test(text)) continue;
		return false;
	}
	return true;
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
export function pageSuspects(text, index, label = "<inline>", read = oracleFile, portIndex = null) {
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
		// A `.js`/`.mjs` cite names the port, not the oracle: different index, different reader.
		const isPort = JS_CITE.test(cite);
		if (isPort && !portIndex) {
			// Not judged is reported, never silently clean.
			unresolved += wanted.length;
			continue;
		}
		const table = isPort ? portIndex : index;
		const reader = isPort ? portFile : read;
		let candidates = table.get(basename(cite)) ?? [];
		if (cite.includes("/")) {
			const suffix = `/${cite}`;
			candidates = candidates.filter((path) => path.replaceAll("\\", "/").endsWith(suffix));
		}
		const loaded = candidates.map((path) => ({ path, ...reader(path) }));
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
			if (!bad.length) {
				const cuts = fitting.map((file) => ({
					file,
					head: headCut(file, file.path, span.start, span.end),
				}));
				const cutting = cuts.filter((entry) => entry.head);
				if (!cutting.length) continue;
				// Candidate-set attribution: a bare basename is acquitted by any copy that does not cut.
				if (cutting.length < cuts.length) continue;
				const cutHead = cutting[0].head;
				// House style: the span stops on the last statement and leaves the closing braces out.
				if (cutting.every((entry) => tailOnly(entry.file, span.end, entry.head.bodyEnd))) {
					exemptions.push({ ...here, span: span.span, kind: "tail", side: "end" });
					continue;
				}
				// A fragment kept on purpose must say so in the sentence (SPANEDGE-4's marker).
				const marked = sliceMark(text, match.index, line);
				if (marked) {
					exemptions.push({ ...here, span: span.span, kind: `slice:${marked}`, side: "end" });
					continue;
				}
				suspects.push({
					...here,
					span: span.span,
					kind: "head",
					detail: `end inside ${cutHead.symbol}, whose body ends ${cutHead.bodyEnd}`,
					got: (cutting[0].file.text.split("\n")[cutHead.line - 1] ?? "<eof>").trim(),
				});
				continue;
			}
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
	const portIndex = options.portIndex ?? indexPort();
	const root = options.root ?? ROOT;
	const stats = { files: 0, cites: 0, spans: 0, unresolved: 0, ok: 0, blank: 0, comment: 0 };
	const suspects = [];
	const exemptions = [];
	const byFile = [];
	for (const path of docFiles(dirs)) {
		const text = readFileSync(path, "utf8");
		const label = relative(root, path);
		const page = pageSuspects(text, index, label, read, portIndex);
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
	const ratcheted = suspects.filter((suspect) => RATCHET.has(suspect.file));
	const hard = suspects.filter((suspect) => !RATCHET.has(suspect.file));
	const count = (kind) => exemptions.filter((entry) => entry.kind === kind).length;
	const attachedCount = count("attached");
	const blockCount = count("comment-block");
	const cueCount = exemptions.filter((entry) => entry.kind.startsWith("cue:")).length;
	const tailCount = count("tail");
	const sliceCount = exemptions.filter((entry) => entry.kind.startsWith("slice:")).length;
	console.log(
		`check-span-edges: ${stats.spans} span(s) in ${stats.cites} cite(s) across ${stats.files} ` +
			`doc(s) — ${stats.ok} bounded by a body, ${stats.blank} with a blank edge, ${stats.comment} ` +
			`with a detached comment edge (${hard.length} suspect(s), ceiling ${CEILING}` +
			(ratcheted.length ? `, ${ratcheted.length} on a ratchet); ` : "); ") +
			`edge exemption(s) ${attachedCount} attached to the body, ${blockCount} a comment block, ` +
			`${cueCount} cue-worded; fragment exemption(s) ${tailCount} a closing-brace tail, ` +
			`${sliceCount} marked \`slice\`; ${stats.unresolved} span(s) unresolved ` +
			"(check-spec-cites owns those)",
	);
	const overCeiling = hard.length > CEILING;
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
	const result = verdict(stats, hard.length, { check: CHECK });
	for (const error of result.errors) console.error(error);
	let failed = result.failed;
	if (CHECK) {
		for (const error of ratchetErrors(ratcheted)) {
			console.error(`check-span-edges: ${error}`);
			failed = true;
		}
	}
	if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
