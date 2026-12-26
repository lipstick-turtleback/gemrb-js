#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Spec bare-cite attribution gate (AGENTS.md rule 1 + rule 10 + rule 25).
//
// `scripts/check-bare-cites.mjs` resolves the bare `:NNNN` spans a *comment* writes after naming
// an oracle file once. It scans `packages/engine/src` only. The spec pages — `SCAN_DIRS`
// below: `packages/engine-docs/mechanics`, `docs/engine/verification` and `docs/engine/plans` — are
// the pages that are read *as the law* (rule 10: later work cites the
// docs and must not re-read the upstream C++ for questions they answer) — write the same spans and
// had no gate at all: `check-spec-cites.mjs` only resolves cites that name their file
// (`Map.cpp:472`), so a page that says "`LoadArea` (`Map.cpp:1602`) … the tail (`:1613`)" left the
// second half of its citation record unchecked.
//
// The r2219 measurement: **1 187 bare spans in 92 pages**. This gate resolves them with exactly the
// sibling's attribution law, so the two halves of the citation record cannot drift apart (the
// regexes and the oracle index are imported from it, not copied):
//
//   1. a bare span belongs to an oracle file named where the reader can see it — the same
//      paragraph/run of lines, the page's own named source (its lead, before the first `## `
//      heading: the "Oracle:" line most pages open with), or the last file named before it. Every
//      candidate may satisfy it (a paragraph naming both `Map.cpp` and `MapArea.cpp` may point into
//      either);
//   2. it must fit inside one of them (a span past EOF is always drift);
//   3. it must not land on a blank line in every candidate (a cite to a blank line names nothing).
//
// What "readable prose" means in markdown: every visible line, headings and fenced listings
// included — the fenced C++/pseudo-code listings carry most of the spans (`# :2402`). Markdown
// syntax the reader never sees is masked out with spaces, keeping line numbers intact: link
// destinations (`[Run](world/doors.md#doors)`), autolinks (`<https://…>`), reference definitions
// and HTML comments. A `:NNNN` inside those is document syntax, not a cite, and must not be
// counted — and a file named only in a link *destination* must not join the candidate pool either,
// because the reader sees the label, not the URL.
//
// And one shape that is a *cycle index*, not an oracle line: a number glued to a closed inline code
// span names a frame cycle — `WALK `G11`:0 · READY `G1`:9` (avatar-selection.md), `READY@o10 →
// `MDKNG1E`:21`. The sibling gate never meets it because a C++ comment has no inline code spans;
// in the specs it is the majority of the raw `:N` text (the first measurement's 1 187 was inflated
// by it). ANNOTATION below drops exactly the glued form, and nothing else: the measurement found
// 0 spans glued to a name-like code span that were oracle lines, and 73 spaced ones
// (`\`SetModal\` :6557`, `\`G1\` :9`) that all were. Locking the space is what separates the two.
//
// It deliberately does not claim the cited line says what the page says — only a reader can decide
// that. What it catches is the arithmetic half: a stale snapshot whose numbering drifted, a span
// written past the end of a file, a cite to a blank line.
//
// Spans with no visible candidate file are counted as `orphan` and reported by name (a person can
// add the file name), but they are **not** suspects: naming the file in every paragraph is a
// prose edit across pages this gate does not own, and an orphan is invisible to *every* resolver
// today, so counting it is already an improvement over silence. `check-spec-cites` misses them
// too (they are not `File.ext:NNNN`); the honest fix is a prose edit on the owning page.
//
// The ratchet: `--check` fails when the suspect count rises above CEILING, or when the scan stops
// seeing the cites at all (a broken scanner must not look clean). Fixing a family lowers CEILING in
// the same commit.
//
// **CEILING is 0 — zero is the law.** Getting there took two corrections to the attribution law
// itself, both found by a page that read fine to a human and failed the gate (r2219, second pass):
//
//   * **the file named before a run is still a candidate** when that run names a different one.
//     `items/item-icons-and-trade.md` heads a bullet list with `**SanitizeItem
//     (Interface.cpp:3298–3354)**` and the list's own parenthetical says `Inventory.h:74,98`; the
//     carry was overwritten before the pool was built, so all 11 `Interface.cpp` spans "overran"
//     Inventory.h. The reader keeps both files, and so does the gate now;
//   * **"the last file named before it" is positional.** `presentation/movies.md` opens its codec
//     section with `MVEPlayer.cpp`, lists `gstmvedemux.h` in the middle and closes with "every span
//     in the table below is `MVEPlayer.cpp`" — but the carry came from a Set's insertion order, so
//     it took the middle name. The carry now advances on every mention, not on every new name.
//
// The 11 pages the first measurement flagged were then taken one at a time — this round
// `items/item-icons-and-trade.md` (11), `presentation/movies.md` (5, plus 5 spans with no file at
// all), `runtime/boot-order.md` (4), `scripting/bcs-interpreter.md` (3), `runtime/configuration.md`
// (2); the rest by the pages' own passes. Each span was re-read against the oracle line, corrected
// where the number had drifted, and the file named wherever the paragraph made the reader guess.
//
// **Port files are candidates too (wave 13).** A page cites its own port as readily as the oracle —
// "`tick` is `AmbientMgr.js:337–368`". `MENTION` in the sibling gate matches only
// `.cpp|h|py|mly|ids`, so a `.js` name never entered the candidate pool: the span was attributed to
// the nearest preceding *oracle* file and judged against that C++ file's length. That is wrong in
// both directions — a long C++ file "passes" a JS span that overruns its real file, a short one
// reports "past EOF" on a correct cite (spec-cite-gate found exactly that: `AmbientMgr.js`'s tick
// is 337–368 and a page's `:337–373` was reported against a C++ file). The gate takes the stronger
// of the two available repairs: `.js`/`.mjs` **join the candidate pool** and the span is checked
// against the real file length, from a port index built once over `packages/engine/src`,
// `packages/engine/test`, `apps`, `scripts` and `packages/engine-docs/test` (`dist`, `node_modules`, `build`,
// `coverage` are skipped). The weaker repair — skip every span whose nearest code span is a `.js`
// path — would leave those numbers unchecked, which is the defect this gate exists to catch.
// Determinism: the port walk is sorted, the files are the ones in the running checkout, and a
// basename that exists in several places keeps every candidate — the any-candidate law the oracle
// side already uses. `SPEC_MENTION` is the sibling's `MENTION` plus the two port extensions; a test
// asserts it matches everything `MENTION` does.
//
// **What the port side may NOT do: override the any-candidate law.** The obvious strengthening —
// "if the nearest preceding name is a `.js` file, the span is that file's alone" — was implemented
// and measured against the tree, and it is wrong: it raised **55 suspects over 0**, and every one
// sampled was a false positive. The pattern is the specs' own: a page names a *test* or *module*
// file in a header sentence ("`packages/engine/src/core/Scriptable/Actor.js` (first ported in the
// retired `packages/sim`)") or in a fenced listing, and then quotes oracle spans whose C++ file was
// named a paragraph earlier — `feats.md:12` writes `CREImporter::GetActorIWD2` (`:1522–1524`)
// under an `Actor.js` mention from a *different* paragraph, and `characters/stat-modifiers.md:201`
// quotes `vptr`/`op#` spans of `EffectQueue.cpp` beneath `handlers.js`. A reader resolves those
// from the oracle name in the surrounding prose, which is exactly the pool the law already keeps.
// Two shapes of that pool CAN be repaired without inventing attribution:
//
//   * the carry is kept **per kind** (`oracle`/`port`): one kind's last name never evicts the other's
//     (before this, an `AmbientMgr.js`/`movies.test.js` mention in a paragraph freed the `Map.cpp`
//     the bare spans were written against — 7 false suspects);
//   * a port name is resolved against the **real file length**, so a `.js` span that overruns is an
//     overrun against that file and not against a C++ one.
//
// The nearest-mention *reading* is still the useful one for a human, so it is available as an
// advisory that never fails the gate: `--port-attributed` lists every span whose nearest preceding
// name is a port file, with whether it fits that file; `--phantoms` lists every named file that
// exists in neither index (a page naming a module the port does not have). Both were run for wave
// 13's sweep; the numbers are in `grb-tmp/agents/resources-law-13.md`.
//
// A span that fits a visible file but names the wrong line is **not** something this gate can catch
// (it checks arithmetic, not meaning); the page pass is what finds those, and this header is the
// record that it happened. Re-measure with `npm run check:spec-bare` before trusting any number
// here — several hands edit this tree at once.
//
// Usage: node --max-old-space-size=1024 scripts/check-spec-bare-cites.mjs [--check] [--root <path>]
//          [--oracle <path>] [--port-attributed] [--phantoms]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { BARE, indexOracle, MENTION } from "./check-bare-cites.mjs";
import { PORT_ROOTS } from "./port-roots.mjs";

// The citation law is one law: reuse the sibling gate's regexes and oracle index verbatim rather
// than keeping a second copy that could drift. They are re-exported for this gate's own tests.
export { BARE, indexOracle, MENTION };

/**
 * The sibling's mention law plus the port's own two extensions (`js`, `mjs`): a page cites GemRB.js as
 * readily as the oracle, and the extension list must be a superset of `MENTION`'s or a port cite
 * stops being visible to this gate (a test asserts the superset relation, not the spelling).
 */
export const SPEC_MENTION = /\b([A-Za-z0-9_./-]+\.(?:cpp|h|py|mly|ids|js|mjs))\b/g;

/** Port sources a page may cite by basename — the checkout the spec describes. */
export const PORT_DIRS = [
	...PORT_ROOTS,
	"packages/engine/test",
	"packages/formats/test",
	"packages/host",
	"packages/scenarios",
	"apps",
	"scripts",
	"packages/engine-docs/test",
	"tests",
];
/** Build output and installed packages are not sources a page cites. */
const PORT_SKIP = new Set(["dist", "node_modules", "build", "coverage"]);

/**
 * Index the port's `.js`/`.mjs` files by basename, in the shape `indexOracle` returns, so the two
 * halves of the candidate pool are interchangeable. Sorted walk (deterministic), bounded by the
 * directory tree — no recursion through `PORT_SKIP`.
 * @param {string} dir directory to walk
 * @param {string} [root] path the recorded `path` is relative to
 * @param {Map} [out] shared index
 * @returns {Map<string, {path: string, lines: number, text: string}[]>}
 */
export function indexPort(dir, root = dir, out = new Map()) {
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
			a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
		);
	} catch {
		return out; // a checkout without that directory simply contributes nothing
	}
	for (const entry of entries) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!PORT_SKIP.has(entry.name)) indexPort(path, root, out);
		} else if (/\.(js|mjs)$/.test(entry.name)) {
			const text = readFileSync(path, "utf8").split("\n");
			const list = out.get(entry.name) ?? [];
			list.push({ path: relative(root, path), lines: text.length, text });
			out.set(entry.name, list);
		}
	}
	return out;
}

/**
 * The candidate index the spec gate resolves against: the oracle checkout plus the port's own
 * sources. A page may name either, and a span passes when any candidate satisfies it.
 * @param {string} oraclePath GemRB checkout
 * @param {string[]} [portDirs] port directories to index
 * @returns {Map<string, {path: string, lines: number, text: string}[]>}
 */
export function buildIndex(oraclePath, portDirs = PORT_DIRS) {
	const index = indexOracle(oraclePath);
	for (const dir of portDirs) indexPort(dir, dir, index);
	return index;
}

/**
 * Suspects allowed: none. A span whose number fits no file the reader can see is a wrong cite —
 * fix the cite (or name the file), never raise this. See the header for the two attribution-law
 * corrections that let it reach zero.
 */
export const CEILING = 0;
/**
 * A scanner that stops finding cites must not report a clean tree (1 142 spans at the last
 * measurement). The floor keeps the sibling gate's margin (~79%, 6 000 of 7 185), so qualifying
 * spans — which turns each bare span into a named cite — cannot trip it, while a scanner that stops
 * seeing them fails loudly.
 */
export const FLOOR = 900;
/** …and one that stops finding *pages* must not either (today: 92 pages). */
export const FILE_FLOOR = 80;
/**
 * `verification/` and `plans/` are read as instructions too, and their bare spans were never
 * judged — the wave-14 sweep found 176 cites with no problem, but nothing kept it that way.
 */
export const SCAN_DIRS = [
	"packages/engine-docs",
	"docs/engine/verification",
	"docs/engine/plans",
	// The root guides are read as law and sat outside every scan root (wave 28).
	"docs/engine/parity-recheck-plan.md",
	"docs/engine/platform-interface.md",
	// The decision log, for the same reason the two sibling gates read it (wave 32). It measures 0
	// suspects, so a history file that can only get worse is not a trade this gate has to make.
	"docs/engine/decisions.md",
];
export const EXTENSIONS = [".md"];
const SKIP_DIRS = new Set(["archive", "dist", "node_modules", "_tmp_", "grb-tmp"]);
/** How much of a page counts as "its own named source": the lead, before the first `## ` heading. */
export const HEAD_LINES = 40;
/**
 * A frame/cycle index glued to a closed inline code span (`` `G11`:0 ``) — a number about an
 * animation, not an oracle line. The name alphabet is deliberately tight: it also keeps a code span
 * that merely *ends* right before a real cite (`` ` (`:6616 ``) out of the exclusion.
 */
export const ANNOTATION = /`[A-Za-z0-9_.-]{1,24}`:\d{1,5}/g;

/** Every spec page under the scan dirs, in a deterministic order. */
export function walk(dir, files = []) {
	// A scan root may be one page rather than a directory.
	if (statSync(dir).isFile()) {
		if (EXTENSIONS.some((ext) => dir.endsWith(ext))) files.push(dir);
		return files;
	}
	for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
		a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
	)) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!SKIP_DIRS.has(entry.name)) walk(path, files);
		} else if (EXTENSIONS.some((ext) => entry.name.endsWith(ext))) files.push(path);
	}
	return files;
}

/**
 * The page as the reader sees it, one string per source line, with markdown syntax masked by
 * spaces (line numbers survive). A small scanner is enough because a wrong answer only ever makes
 * this gate report LESS — a missed `](` hides the rest of a line, it never invents a cite — and the
 * FLOOR guard catches the case where it starts hiding cites wholesale.
 * @param {string} text markdown source
 * @returns {string[]} one masked line per source line
 */
export function proseLines(text) {
	const out = [];
	// `comment` survives a line break (HTML comments may span lines); a link or an autolink cannot,
	// so those reset at the end of the line instead of masking the rest of the page.
	let mode = "text";
	let depth = 0;
	for (const raw of text.split("\n")) {
		let line = "";
		for (let i = 0; i < raw.length; i++) {
			const c = raw[i];
			if (mode === "comment") {
				if (c === "-" && raw[i + 1] === "-" && raw[i + 2] === ">") {
					mode = "text";
					i += 2;
				}
				line += " ";
				continue;
			}
			if (mode === "link") {
				if (c === "(") depth++;
				else if (c === ")" && --depth <= 0) mode = "text";
				line += " ";
				continue;
			}
			if (mode === "angle") {
				if (c === ">") mode = "text";
				line += " ";
				continue;
			}
			if (c === "<" && raw.startsWith("<!--", i)) {
				mode = "comment";
				line += "    ";
				i += 3;
				continue;
			}
			if (c === "(" && raw[i - 1] === "]") {
				mode = "link";
				depth = 1;
				line += " ";
				continue;
			}
			if (c === "<" && /^(?:[a-z]+:|\/\/)/i.test(raw.slice(i + 1, i + 9))) {
				mode = "angle";
				line += " ";
				continue;
			}
			line += c;
		}
		if (mode === "link" || mode === "angle") mode = "text";
		out.push(line);
	}
	return out;
}

/** A line break: an empty line, or one the mask left empty. */
function isBlank(line) {
	return !line.trim();
}

/** A mention's kind: the port's own sources are `.js`/`.mjs`, everything else is the oracle. */
export function mentionKind(name) {
	return /\.(js|mjs)$/.test(name) ? "port" : "oracle";
}

/** The page's own named source: its lead, capped and stopped at the first `## ` heading. */
export function leadNames(lines) {
	const names = new Set();
	for (let i = 0; i < lines.length && i < HEAD_LINES; i++) {
		if (/^##\s/.test(lines[i])) break;
		for (const m of lines[i].matchAll(SPEC_MENTION)) names.add(m[1].split("/").pop());
	}
	return names;
}

/** The reader-facing text of one source line, trimmed and bounded for the report (rule 21). */
function lineText(raw, index) {
	const text = (raw[index] ?? "").trim();
	return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

/**
 * The page's bare spans, one record per line, with the candidate files the law attributes them to.
 * One pass, bounded by the line count (rule 21): runs never overlap and always advance.
 * @param {string} text markdown source
 * @param {Map} index from `indexOracle`
 * @returns {{line: number, spans: {start: number, end: number, span: string}[], pool: string[],
 *   cands: object[]}[]}
 */
export function attributed(text, index) {
	const lines = proseLines(text);
	const headerNames = leadNames(lines);
	const out = [];
	/** @type {{oracle: string|null, port: string|null}} the last name of each kind, for the carry */
	const carry = { oracle: null, port: null };
	/** The last mention of the page so far, in reading order — the "nearest preceding" fallback. */
	let lastBeforeRun = null;
	let i = 0;
	while (i < lines.length) {
		if (isBlank(lines[i])) {
			i++;
			continue;
		}
		let j = i;
		while (j < lines.length && !isBlank(lines[j])) j++;
		const names = new Set();
		// "The last file named before it" is positional: the *last occurrence*, not the last
		// first-seen one. A paragraph that opens with `MVEPlayer.cpp` and closes with "every span
		// below is `MVEPlayer.cpp`" carries that file, not the `gstmvedemux.h` listed in between.
		let last = null;
		for (const line of lines.slice(i, j)) {
			for (const m of line.matchAll(SPEC_MENTION)) {
				const name = m[1].split("/").pop();
				names.add(name);
				last = name;
			}
		}
		// The carry is read BEFORE it advances: the file named before this run is still a candidate
		// for a run that names a different one (item-icons-and-trade.md names `Interface.cpp` above a
		// bullet list whose own parenthetical names `Inventory.h` — a reader keeps both).
		// The carry is kept PER KIND: an oracle mention can never name a port file and vice versa,
		// so one kind's last name must not evict the other's (wave 13 — a `.js` name in the same
		// paragraph would otherwise free the `Map.cpp` a bare span was written against).
		const pool = [...new Set([...names, ...headerNames, ...Object.values(carry).filter(Boolean)])];
		if (last) carry[mentionKind(last)] = last;
		const cands = pool
			.map((name) => index.get(name))
			.filter(Boolean)
			.flat();
		for (let k = i; k < j; k++) {
			const annotations = new Set();
			for (const m of lines[k].matchAll(ANNOTATION)) annotations.add(m.index + m[0].indexOf(":"));
			// The nearest preceding mention on this line, merged left-to-right with the spans so a
			// name after a span cannot claim it. It is recorded, not enforced: the tree measurement
			// (see the header) shows nearest-mention attribution is wrong for 55 real spans, so it
			// only feeds the `--port-attributed` advisory a human reads.
			const marks = [];
			for (const m of lines[k].matchAll(SPEC_MENTION))
				marks.push({ at: m.index, name: m[1].split("/").pop(), mention: true });
			const spans = [];
			for (const m of lines[k].matchAll(BARE)) {
				if (annotations.has(m.index)) continue;
				const start = Number(m[1]);
				// Nearest preceding mention: this line first, then the run's earlier lines, then the
				// last mention of the page so far (the same order a reader's eye follows).
				marks.push({
					at: m.index,
					start,
					end: m[2] ? Number(m[2]) : start,
					span: `:${m[1]}${m[2] ? `–${m[2]}` : ""}`,
				});
			}
			marks.sort((a, b) => a.at - b.at);
			let nearest = lastBeforeRun;
			for (const mark of marks) {
				if (mark.mention) {
					nearest = mark.name;
					continue;
				}
				const port = nearest && mentionKind(nearest) === "port" ? nearest : null;
				spans.push({ start: mark.start, end: mark.end, span: mark.span, port });
			}
			const lastOnLine = marks.filter((m) => m.mention).at(-1);
			if (lastOnLine) lastBeforeRun = lastOnLine.name;
			out.push({ line: k + 1, spans, pool, cands });
		}
		if (last) lastBeforeRun = last;
		i = j;
	}
	return out;
}

/**
 * Suspects for one page, given the oracle index.
 * @param {string} text markdown source
 * @param {Map} index from `indexOracle`
 * @param {string} [label] path used in the records
 * @returns {{file: string, line: number, kind: string, cite: string, detail: string, text: string}[]}
 */
export function fileSuspects(text, index, label = "<inline>") {
	const raw = text.split("\n");
	const suspects = [];
	for (const { line, spans, pool, cands } of attributed(text, index)) {
		for (const { start, end, span } of spans) {
			if (!cands.length) continue;
			const at = { line, cite: `${pool.join(",")}${span}`, text: lineText(raw, line - 1) };
			if (!cands.some((c) => end <= c.lines)) {
				const max = Math.max(...cands.map((c) => c.lines));
				suspects.push({ ...at, kind: "overrun", detail: `max ${max}` });
				continue;
			}
			if (start === end && cands.every((c) => !(c.text[start - 1] ?? "").trim())) {
				suspects.push({ ...at, kind: "blank", detail: "" });
				continue;
			}
			// A *range* has two edges, and an edge on a blank line is the same defect: `:332–425`
			// opens on a blank line and `:13256–13280` ends on one, both naming a block the range
			// does not actually bound (spec-cite-gate, wave 4). An interior blank line is fine —
			// functions have blank lines inside them.
			const blankAt = (n) => cands.every((c) => !(c.text[n - 1] ?? "").trim());
			if (start !== end && (blankAt(start) || blankAt(end))) {
				suspects.push({ ...at, kind: "blank", detail: "edge" });
			}
		}
	}
	return suspects.map((s) => ({ ...s, file: label }));
}

/**
 * The advisory reading of the same spans: every span whose **nearest preceding** name is a port
 * file, with whether it fits that file. This is what a person means when they write
 * "`AmbientMgr.js` … `:337–373`", and it is where wave 13's docs sweep came from — but it cannot
 * be the verdict (55 false positives on the real tree), so it never counts as a suspect.
 * @param {string} text markdown source
 * @param {Map} index from `buildIndex`
 * @param {string} [label] path used in the records
 * @returns {{file: string, line: number, cite: string, fits: string[], max: number|null,
 *   text: string}[]}
 */
export function portAttributed(text, index, label = "<inline>") {
	const raw = text.split("\n");
	const out = [];
	for (const { line, spans } of attributed(text, index)) {
		for (const { end, span, port } of spans) {
			if (!port) continue;
			const own = index.get(port) ?? [];
			const fits = own.filter((c) => end <= c.lines).map((c) => c.path);
			out.push({
				file: label,
				line,
				cite: `${port}${span}`,
				fits,
				max: own.length ? Math.max(...own.map((c) => c.lines)) : null,
				text: lineText(raw, line - 1),
			});
		}
	}
	return out;
}

/**
 * Port names a page writes that exist in no index: a module or test the port does not have (wave
 * 12/13 met `spells.js`, `doors.js`, `script-triggers.js`). Only `.js`/`.mjs` names are reported
 * here — the oracle side is `check-spec-cites`'s job, and `MENTION`'s bare `h` extension matches
 * ordinary member access (`picture.Frame.h`), which is not a file at all. Advisory for the same
 * reason as `portAttributed` — the names are prose on pages other than the one being fixed, and
 * each owning pass has to word the repair.
 * @param {string} text markdown source
 * @param {Map} index from `buildIndex`
 * @param {string} [label] path used in the records
 * @returns {{file: string, line: number, name: string, text: string}[]}
 */
export function phantomNames(text, index, label = "<inline>") {
	const raw = text.split("\n");
	const out = [];
	const lines = proseLines(text);
	for (let i = 0; i < lines.length; i++) {
		for (const m of lines[i].matchAll(SPEC_MENTION)) {
			if (mentionKind(m[1]) !== "port") continue;
			const name = m[1].split("/").pop();
			if (index.has(name)) continue;
			out.push({ file: label, line: i + 1, name: m[1], text: lineText(raw, i) });
		}
	}
	return out;
}

/** Every bare span of one page and what the gate could do with it. */
export function pageStats(text, index) {
	const raw = text.split("\n");
	const records = attributed(text, index);
	let spans = 0;
	const orphans = [];
	for (const { line, spans: onLine, pool, cands } of records) {
		spans += onLine.length;
		if (cands.length) continue;
		for (const { span } of onLine) {
			// Named so a person can add the missing file name: no resolver can see this span today.
			orphans.push({ line, span, pool, text: lineText(raw, line - 1) });
		}
	}
	let annotations = 0;
	for (const line of proseLines(text))
		for (const m of line.matchAll(ANNOTATION)) if (m) annotations++;
	return {
		spans,
		annotations,
		orphan: orphans.length,
		orphans,
		suspects: fileSuspects(text, index),
	};
}

/** The whole tree against an oracle index. */
export function treeSuspects(index, dirs = SCAN_DIRS) {
	const stats = { files: 0, spans: 0, ok: 0, overrun: 0, blank: 0, orphan: 0, annotations: 0 };
	const suspects = [];
	const orphans = [];
	const portSpans = [];
	const phantoms = [];
	const byFile = [];
	for (const file of dirs.flatMap((dir) => walk(dir))) {
		const text = readFileSync(file, "utf8");
		const page = pageStats(text, index);
		const label = relative(".", file);
		portSpans.push(...portAttributed(text, index, label));
		phantoms.push(...phantomNames(text, index, label));
		stats.files++;
		stats.spans += page.spans;
		stats.orphan += page.orphan;
		stats.annotations += page.annotations;
		for (const orphan of page.orphans) orphans.push({ ...orphan, file: relative(".", file) });
		const found = page.suspects.map((s) => ({ ...s, file: relative(".", file) }));
		for (const suspect of found) {
			suspects.push(suspect);
			stats[suspect.kind]++;
		}
		// An orphan has no candidate at all, so it is not "attributed" either — the summary must not
		// count it twice (it is reported by name in its own line).
		stats.ok = stats.spans - stats.overrun - stats.blank - stats.orphan;
		if (found.length) {
			byFile.push({ file: relative(".", file), spans: page.spans, suspects: found.length });
		}
	}
	return { stats, suspects, orphans, byFile, portSpans, phantoms };
}

/**
 * The gate's verdict, so both guards can be pinned without spawning a process.
 * @param {{files: number, spans: number}} stats measured counts
 * @param {number} suspectCount measured suspects
 * @param {{check?: boolean, ceiling?: number, floor?: number, fileFloor?: number}} [options]
 * @returns {{failed: boolean, errors: string[]}}
 */
export function verdict(stats, suspectCount, options = {}) {
	const check = options.check ?? false;
	const ceiling = options.ceiling ?? CEILING;
	const floor = options.floor ?? FLOOR;
	const fileFloor = options.fileFloor ?? FILE_FLOOR;
	const errors = [];
	if (stats.spans < floor || stats.files < fileFloor) {
		errors.push(
			`check-spec-bare-cites: only ${stats.spans} span(s) in ${stats.files} file(s) (floors ` +
				`${floor}/${fileFloor}) — the scanner is broken, not the tree clean.`,
		);
	}
	if (check && suspectCount > ceiling) {
		errors.push(
			`check-spec-bare-cites: ${suspectCount} suspect(s) exceed the ceiling ${ceiling} — re-read ` +
				"the span against the oracle, correct it, and lower the ceiling once a family is done.",
		);
	}
	return { failed: errors.length > 0, errors };
}

function main() {
	const args = process.argv.slice(2);
	const CHECK = args.includes("--check");
	const PORT_ATTRIBUTED = args.includes("--port-attributed");
	const PHANTOMS = args.includes("--phantoms");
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
			`check-spec-bare-cites: SKIPPED — no oracle checkout at ${
				relative(process.cwd(), oraclePath) || oraclePath
			} (${error.message}). The GemRB sources are local-only (rule 2), so cite freshness is ` +
				"checked where they exist.",
		);
		return;
	}
	const { stats, suspects, orphans, byFile, portSpans, phantoms } = treeSuspects(
		buildIndex(oraclePath),
	);
	console.log(
		`check-spec-bare-cites: ${stats.spans} bare span(s) in ${stats.files} page(s) — ` +
			`${stats.ok} attributed, ${stats.overrun} past EOF, ${stats.blank} on a blank line, ` +
			`${stats.orphan} with no candidate file (${suspects.length} suspect(s), ceiling ${CEILING}); ` +
			`${stats.annotations} attached code-span index(es) are cycles, not cites`,
	);
	// The gate prints the summary only; the full list is for a person fixing a family.
	const overCeiling = suspects.length > CEILING;
	if (!CHECK || overCeiling) {
		for (const s of suspects) {
			console.log(`  ${s.file}:${s.line} ${s.kind} ${s.cite}${s.detail ? ` (${s.detail})` : ""}`);
			if (s.text) console.log(`      ${s.text}`);
		}
		for (const page of byFile.sort((a, b) => b.suspects - a.suspects)) {
			console.log(`  ${page.file}: ${page.suspects} suspect(s) of ${page.spans} span(s)`);
		}
		// Not suspects — no candidate is visible at all — but every one of them is invisible to
		// every resolver, so they are named for the person who can add the file name.
		for (const orphan of orphans) {
			console.log(`  ${orphan.file}:${orphan.line} orphan ${orphan.span} (nothing named near it)`);
			if (orphan.text) console.log(`      ${orphan.text}`);
		}
	}
	// Advisories: the nearest-mention reading of the same spans, and the names that exist in no
	// index. Neither can fail the gate — see the header — but each is the work list for a docs pass.
	if (PORT_ATTRIBUTED) {
		console.log(
			`check-spec-bare-cites: ${portSpans.length} span(s) read as a port file's by the nearest ` +
				`name (${portSpans.filter((p) => !p.fits.length).length} over that file) — advisory, not a ` +
				"verdict",
		);
		for (const span of portSpans) {
			const where = span.fits.length ? span.fits[0] : `max ${span.max ?? "?"}`;
			console.log(`  ${span.file}:${span.line} ${span.cite} -> ${where}`);
			if (span.text) console.log(`      ${span.text}`);
		}
	}
	if (PHANTOMS) {
		console.log(
			`check-spec-bare-cites: ${phantoms.length} named file(s) exist in no index (neither oracle ` +
				"nor port) — advisory, not a verdict",
		);
		for (const phantom of phantoms) {
			console.log(`  ${phantom.file}:${phantom.line} ${phantom.name}`);
			if (phantom.text) console.log(`      ${phantom.text}`);
		}
	}
	const result = verdict(stats, suspects.length, { check: CHECK });
	for (const error of result.errors) console.error(error);
	if (result.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
