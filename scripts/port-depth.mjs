// port-depth.mjs — function-body depth census for the faithful port.
//
// What it measures, per upstream function: how much of the upstream body's
// *shape* the JS port carries. The name census (`port-methods.mjs`) proved that
// every upstream name has a JS counterpart; this tool answers the next question
// — does the counterpart have the same branches? It is the measuring instrument
// for the depth census of 2026-12-06, so later phases rank files by
// measured depth instead of a hand-judged `portPercent`.
//
// Upstream side (a must-port `.cpp`):
//   every function definition with its line span — member functions, free
//   functions, statics, inline bodies, and lambdas inside a body (which are
//   skipped, because their enclosing function already owns the span).
//   Recorded per function: `File.cpp:a–b`, body LOC (comments and blank lines
//   excluded), branch points (`if`, `case`, `?:`, `&&`, `||`) and the game-type
//   checks (`HasFeature(GFFlags::…)`, `core->HasFeature`, `GameType`, `IsIWD2`,
//   `pstflags`).
//
// Port side: the same upstream name resolved through the shared resolver in
// `port-resolve.mjs` (target file → relocated sibling → documented fold). For
// opcode plugins the row is resolved the way GemRB registers it:
// `EffectDesc("Name", fx_fn, …)` → the JS `makeEffectDesc("Name", …)` entry →
// its handler function. Recorded per handler: the same metrics plus how many
// `File.cpp:` cites fall inside the upstream span.
//
// Flags (heuristic — they rank reading, they never close an item):
//   SHALLOW      JS branches < 60 % of upstream, or JS LOC < 40 % of upstream,
//                when the upstream body has 10+ LOC.
//   FEATURE-DROP an upstream `HasFeature`/game-type check whose flag name never
//                appears in the JS body.
//   UNCITED      the JS body cites no upstream line inside the function's span
//                (a range cite counts when it overlaps the span at all).
//   STUB         the body only logs/returns a constant, or says TODO /
//                "not implemented".
// A flag is cleared by a human/agent read plus a pinning test, never by
// loosening the threshold.
//
// Known bias, measured rather than assumed (r1952): an upstream `for` loop with
// an `if` inside counts two branch points, while the idiomatic JS spelling —
// `arr.find(cb)` / `indexOf` / `some` — has none in the body, so a faithful
// body scores 0. In core/Game.cpp five such rows (FindPlayer, InStore, InParty,
// FindMap, EveryoneStopped) carry 30 of the file's 117 missing depth points
// between them. Counting the callback's own branches was rejected: it would
// also score every `.map(x => cond ? a : b)` and inflate bodies that are one
// expression. Read a low depth as a question, never as a verdict.
//
// Bounds (rule 21): the C++/JS scanner is a single linear pass with a
// brace-depth counter that clamps at end of file. No backtracking regex parser,
// no recursion over input; the backward header walk is capped. Unterminated
// braces, macros that expand to braces, string/char/raw-string literals with
// braces and comments with quotes are all pinned in `port-depth.test.js`.
//
// Usage:
//   node scripts/port-depth.mjs                       # the plan's §15 round-A set
//   node scripts/port-depth.mjs core/Actor.cpp        # one upstream file
//   node scripts/port-depth.mjs --all                 # every must-port .cpp partial
//   node scripts/port-depth.mjs --all --headers       # include C++ headers
//   node scripts/port-depth.mjs --all --seams         # + the host-boundary (seam) records
//   node scripts/port-depth.mjs plugins/IWDOpcodes/IWDOpcodes.cpp   # opcode matrix
//   (an opcode plugin is detected from its EffectDesc table, so the same
//    command produces the Name → fx_fn → JS-handler matrix)
//   node scripts/port-depth.mjs --json                # machine-readable
//   node scripts/port-depth.mjs --out _tmp_/port-depth   # write the tables
//   node scripts/port-depth.mjs core/X.cpp --cite-outside   # report-only: cites
//                                # that name a different upstream body
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { fileOfName, readProjects } from "@gemrb-js/test-kit/projects";
import { loadManifest } from "./manifest-io.mjs";
import {
	classNameFor,
	FOLDED,
	ORACLE,
	ROOT,
	resolveElsewhere,
	snakeToCamel,
	toCamel,
} from "./port-resolve.mjs";
import { portFile } from "./port-roots.mjs";

// The three files the plan's §15 round A runs first: the largest BG2:EE-live
// class, the equipment hub, and the opcode plugin.
export const ROUND_A_FILES = [
	"core/Inventory.cpp",
	"core/Scriptable/Actor.cpp",
	"plugins/FXOpcodes/FXOpcodes.cpp",
];

// Thresholds, stated once so a report can quote them.
export const THRESHOLDS = {
	shallowBranchRatio: 0.6,
	shallowLocRatio: 0.4,
	minUpstreamLoc: 10,
	headerWalkCap: 4000,
};

// --- source masking ------------------------------------------------------

/**
 * Blank out everything that is not code, preserving byte offsets and newlines:
 * line comments, block comments, string and char literals, C++ raw strings, and
 * (for `js`) template literals. Braces and quotes inside a literal or a comment
 * therefore never reach the brace counter.
 *
 * A single linear pass. A malformed literal (unterminated string, a stray
 * apostrophe in a `#error` line) must not swallow the rest of the file, so
 * ordinary string/char literals end at the newline as well as at their quote.
 *
 * @param {string} src source text
 * @param {"cpp"|"js"} lang literal syntax to understand
 * @returns {string} same-length text with non-code spans replaced by spaces
 */
export function maskSource(src, lang = "cpp") {
	const out = src.split("");
	const n = src.length;
	const blank = (from, to) => {
		for (let k = from; k < to && k < n; k++) if (out[k] !== "\n") out[k] = " ";
	};
	const skipQuoted = (start, quote) => {
		let i = start + 1;
		while (i < n) {
			if (src[i] === "\\") {
				i += 2;
				continue;
			}
			if (src[i] === "\n") return i; // unterminated: stop at the newline
			if (src[i] === quote) return i + 1;
			i++;
		}
		return n;
	};
	// `R"delim( … )delim"`, and the u8R/LR/uR/UR prefixes (the `R` still sits
	// immediately before the quote, so the caller's check is the same).
	const skipRawString = (start) => {
		let i = start + 1;
		const delimStart = i;
		while (i < n && src[i] !== "(" && src[i] !== "\n" && i - delimStart <= 16) i++;
		if (src[i] !== "(") return skipQuoted(start, '"'); // not a raw string after all
		const delim = src.slice(delimStart, i);
		const close = `)${delim}"`;
		const end = src.indexOf(close, i + 1);
		return end < 0 ? n : end + close.length;
	};
	// Template literals: blank the literal chunks only. A `${ … }` expression is
	// code — it holds branches, calls and nested literals — so blanking it (as
	// this used to) under-counted every template-heavy body: `Inventory::dump`'s
	// `Usages[0] && MaxStackAmount` vanished, reading as 2 branches against
	// upstream's 4 (found-issues D-5). The `${` and the matching `}` are blanked
	// so the brace count stays balanced; strings and comments inside the
	// expression are blanked as usual. Returns the offset just past the closing
	// backtick, having already blanked everything it owns.
	const skipTemplate = (start) => {
		let i = start + 1;
		let chunk = start;
		let exprDepth = 0;
		while (i < n) {
			const c = src[i];
			if (c === "\\") {
				i += 2;
				continue;
			}
			if (exprDepth === 0) {
				if (c === "`") {
					blank(chunk, i + 1);
					return i + 1;
				}
				if (c === "$" && src[i + 1] === "{") {
					blank(chunk, i + 2);
					exprDepth = 1;
					i += 2;
					chunk = i;
					continue;
				}
				i++;
				continue;
			}
			// inside ${ … }: keep the code, blank any nested literal
			if (c === "`") {
				i = skipTemplate(i);
				continue;
			}
			if (c === "/" && src[i + 1] === "/") {
				const from = i;
				while (i < n && src[i] !== "\n") i++;
				blank(from, i);
				continue;
			}
			if (c === "/" && src[i + 1] === "*") {
				const from = i;
				i += 2;
				while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
				i = Math.min(n, i + 2);
				blank(from, i);
				continue;
			}
			if (c === '"' || c === "'") {
				const from = i;
				i = skipQuoted(i, c);
				blank(from, i);
				continue;
			}
			if (c === "{") {
				exprDepth++;
				i++;
				continue;
			}
			if (c === "}") {
				exprDepth--;
				i++;
				if (exprDepth === 0) {
					blank(i - 1, i); // the `${`'s own closing brace
					chunk = i;
				}
				continue;
			}
			i++;
		}
		return n;
	};

	let i = 0;
	while (i < n) {
		const c = src[i];
		const d = src[i + 1];
		if (c === "/" && d === "/") {
			const start = i;
			i += 2;
			while (i < n && src[i] !== "\n") i++;
			blank(start, i);
			continue;
		}
		if (c === "/" && d === "*") {
			const start = i;
			i += 2;
			while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
			i = Math.min(n, i + 2);
			blank(start, i);
			continue;
		}
		if (c === '"') {
			const start = i;
			const raw = i > 0 && src[i - 1] === "R" && (i < 2 || !/[\w$]/.test(src[i - 2]));
			i = lang === "cpp" && raw ? skipRawString(start) : skipQuoted(start, '"');
			blank(start, i);
			continue;
		}
		if (c === "'") {
			const start = i;
			i = skipQuoted(start, "'");
			blank(start, i);
			continue;
		}
		if (lang === "js" && c === "`") {
			// skipTemplate blanks its own literal chunks and keeps `${ … }` code
			i = skipTemplate(i);
			continue;
		}
		i++;
	}
	return out.join("");
}

// --- line index ----------------------------------------------------------

/** Offsets of every line start, for offset → line-number lookups. */
export function makeLineIndex(text) {
	const starts = [0];
	for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
	return starts;
}

/** 1-based line number of `offset`. */
export function lineAt(starts, offset) {
	let lo = 0;
	let hi = starts.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (starts[mid] <= offset) lo = mid;
		else hi = mid - 1;
	}
	return lo + 1;
}

// --- delimiter matching --------------------------------------------------

/**
 * Index of the `closeCh` that matches `masked[openIdx]`, or `masked.length - 1`
 * when the delimiter is unterminated (clamp, never throw, never loop).
 */
export function matchDelimiter(masked, openIdx, openCh = "{", closeCh = "}") {
	let depth = 0;
	for (let i = openIdx; i < masked.length; i++) {
		const c = masked[i];
		if (c === openCh) depth++;
		else if (c === closeCh) {
			depth--;
			if (depth === 0) return i;
		}
	}
	return masked.length - 1;
}

// --- metrics -------------------------------------------------------------

const BRANCH_RES = {
	if: /\bif\b/g,
	case: /\bcase\b/g,
	ternary: /\?/g,
	and: /&&/g,
	or: /\|\|/g,
};
const FEATURE_RES = {
	hasFeatureFlag: /HasFeature\s*\(\s*(?:GFFlags::)?([A-Za-z_]\w*)/g,
	hasFeatureBare: /\bcore\s*->\s*HasFeature\s*\(/g,
	gameType: /\bGameType\b/g,
	isIWD2: /\bIsIWD2\b/g,
	pstflags: /\bpstflags\b/g,
};

/**
 * Body metrics over a masked span. LOC counts non-blank masked lines, so
 * comments and blank lines are excluded and a line that holds only a string
 * literal argument reads as blank (documented undercount).
 *
 * @param {string} masked masked source
 * @param {number} from span start (inclusive)
 * @param {number} to span end (exclusive)
 */
export function bodyMetrics(masked, from, to) {
	const body = masked.slice(from, Math.max(from, to));
	let loc = 0;
	for (const line of body.split("\n")) if (line.trim()) loc++;
	const parts = {};
	for (const [key, re] of Object.entries(BRANCH_RES)) {
		parts[key] = (body.match(re) ?? []).length;
	}
	const branches = parts.if + parts.case + parts.ternary + parts.and + parts.or;
	const flagNames = new Set();
	for (const m of body.matchAll(FEATURE_RES.hasFeatureFlag)) flagNames.add(m[1]);
	const features = {
		flags: [...flagNames],
		hasFeature: (body.match(FEATURE_RES.hasFeatureBare) ?? []).length + flagNames.size,
		gameType: (body.match(FEATURE_RES.gameType) ?? []).length,
		isIWD2: (body.match(FEATURE_RES.isIWD2) ?? []).length,
		pstflags: (body.match(FEATURE_RES.pstflags) ?? []).length,
	};
	return { body, loc, branches, parts, features };
}

/**
 * `File.cpp:1234` / `File.cpp:1234–1250` cites inside a JS body. A range keeps
 * its end (`endLine`) because the span accounting is an *overlap* test: the
 * port habitually cites the whole upstream block, whose first line can sit just
 * above the function's signature line (a comment or an opening brace), and a
 * start-only test then reports the body as UNCITED even though the cite names
 * it exactly.
 */
export function extractCites(body) {
	const cites = [];
	const re = /([A-Za-z0-9_]+\.cpp):(\d+)(?:\s*[–-]\s*(\d+))?/g;
	// A cite names its file once and may continue the list inside the same
	// parenthesis: `Map.cpp:2210–2219, 2915–2932` is two ranges of Map.cpp. A
	// continuation counts only when it ends at a closing paren or clause boundary,
	// so prose after a cite ("6 levels of x") stays out, and the scan resumes right
	// after the named cite so a second named cite on the same line still matches.
	const listRe = /^\s*,\s*(\d+)(?:\s*[–-]\s*(\d+))?/;
	const stopRe = /^(?:\s*[,);.\]]|\s*$)/;
	for (const m of body.matchAll(re)) {
		const file = m[1];
		const line = Number(m[2]);
		cites.push({ file, line, endLine: m[3] ? Number(m[3]) : line });
		let cursor = (m.index ?? 0) + m[0].length;
		for (let guard = 0; guard < 8; guard++) {
			const eol = body.indexOf("\n", cursor);
			const tail = body.slice(cursor, eol === -1 ? body.length : eol);
			const next = listRe.exec(tail);
			if (!next) break;
			if (!stopRe.test(tail.slice(next[0].length))) break;
			const contLine = Number(next[1]);
			cites.push({ file, line: contLine, endLine: next[2] ? Number(next[2]) : contLine });
			cursor += next[0].length;
		}
	}
	return cites;
}

/**
 * Does this cite document the given upstream span? Overlap, not containment of
 * the start line: `Actor.cpp:4240–4280` documents the body spanning :4241–4280.
 */
export function citeCoversSpan(cite, file, spanStart, spanEnd) {
	if (basename(cite.file, ".cpp") !== basename(file ?? "", ".cpp")) return false;
	return cite.line <= spanEnd && cite.endLine >= spanStart;
}

/**
 * Bare `:NNN` cites a JS body carries for its own upstream span.
 *
 * The census cannot attribute a cite that names no file, so a port that writes
 * `// :1471` instead of `// Actor.cpp:1471` scores UNCITED on every such body
 * (the D-4b family). This finds the ones that are safe to name: the cited line
 * must fall inside the span of the upstream function the definition is paired
 * with, so the attribution is the census's own, not a guess. Overlapping spans
 * keep the tightest one.
 *
 * @param {{raw: string}} scan the JS scan the definition came from
 * @param {{up: object, resolved: object|null}[]} planned rows from planResolutions
 * @returns {{offset: number, length: number, text: string, file: string}[]} edits, by offset
 */
export function bareCiteEdits(scan, planned) {
	const best = new Map();
	const seen = new Set();
	for (const entry of planned) {
		const def = entry.resolved?.definition;
		if (!def || seen.has(def) || entry.resolved.scan !== scan) continue;
		seen.add(def);
		const file = basename(entry.up.file ?? "", ".cpp");
		if (!file) continue;
		const from = def.docStart ?? def.bodyStart;
		const text = scan.raw.slice(from, def.bodyEnd);
		const spanStart = entry.up.signatureLine ?? entry.up.startLine;
		const spanEnd = entry.up.endLine;
		const spanSize = spanEnd - spanStart;
		for (const m of text.matchAll(/(^|[\s(]):(\d{1,5})(?:\s*[–-]\s*(\d{1,5}))?/g)) {
			const line = Number(m[2]);
			const endLine = m[3] ? Number(m[3]) : line;
			if (line > spanEnd || endLine < spanStart) continue;
			const offset = from + m.index + m[1].length;
			const previous = best.get(offset);
			if (previous && previous.spanSize <= spanSize) continue;
			const cited = m[3] ? `${line}–${endLine}` : `${line}`;
			best.set(offset, {
				offset,
				length: m[0].length - m[1].length,
				text: `${file}.cpp:${cited}`,
				file: `${file}.cpp`,
				spanSize,
			});
		}
	}
	return [...best.values()].sort((a, b) => a.offset - b.offset);
}

/** Case- and underscore-insensitive form, for the port's spelling of a flag. */
function normalizeFlagToken(text) {
	return text.toLowerCase().replace(/_/g, "");
}

/**
 * Bodies of the helpers a JS body calls, one level deep (r1954).
 *
 * A feature branch is often moved into a named helper for readability —
 * `Map::UpdateScripts` asks `core->HasFeature(GFFlags::RULES_3ED)` inline
 * (`Map.cpp:509`), while the port asks `this.#isThirdEdition(game)`, whose body
 * names the flag. Scanning only the caller reported the flag as dropped, which
 * is a false positive about the port, not a finding.
 *
 * One level, at most `limit` distinct callees, no recursion: the set is finite
 * and the walk terminates (rule 21). A same-named method in a sibling class of
 * the same module can be picked up; that only ever *adds* text to a
 * false-positive test, and the row still names every flag it could not find.
 *
 * @param {string} jsBody caller body text
 * @param {{raw: string, definitions: Map<string, object>}} scan the module's scan
 * @param {number} [limit]
 * @returns {string} concatenated helper bodies, newline-joined
 */
export function helperBodiesFor(jsBody, scan, limit = 8) {
	if (!jsBody || !scan?.definitions?.size) return "";
	const out = [];
	const seen = new Set();
	const callRe = /\bthis\.#?([A-Za-z_$][\w$]*)\s*\(|\b(?!this\.)([A-Za-z_$][\w$]*)\s*\(/g;
	for (const m of jsBody.matchAll(callRe)) {
		const name = m[1] ?? m[2];
		if (!name || seen.has(name)) continue;
		const definition = scan.definitions.get(name);
		if (!definition) continue;
		seen.add(name);
		out.push(scan.raw.slice(definition.bodyStart, definition.bodyEnd));
		if (seen.size >= limit) break;
	}
	return out.join("\n");
}

/**
 * Bodies of the identifiers a factory call receives (LB-5): `wrap(makeModifier(IE_CHR,
 * chrPre))` keeps its law in `chrPre`, so a factory row's feature checks live in the
 * arguments, not in the factory body. Unknown identifiers (imports, constants) are
 * skipped, the same way {@link helperBodiesFor} skips names it cannot resolve.
 *
 * @param {string} args the factory call's argument source
 * @param {{definitions: Map<string, object>, raw: string}} scan
 * @param {number} limit rule-21 bound on the number of bodies
 * @returns {string}
 */
export function factoryArgBodies(args, scan, limit = 8) {
	if (!args || !scan?.definitions?.size) return "";
	const out = [];
	const seen = new Set();
	for (const m of args.matchAll(/\b([A-Za-z_$][\w$]*)\s*(?=[,)]|$)/g)) {
		const name = m[1];
		if (seen.has(name)) continue;
		const definition = scan.definitions.get(name);
		if (!definition) continue;
		seen.add(name);
		out.push(scan.raw.slice(definition.bodyStart, definition.bodyEnd));
		if (seen.size >= limit) break;
	}
	return out.join("\n");
}

/**
 * Does a JS body reproduce the given upstream flag names? The token is compared
 * exactly first, then modulo case and underscores — the port writes
 * `this.pst_flags` where upstream's local is `pstflags`, and `gameType` for
 * `GameType`; those are spellings, not dropped branches.
 *
 * `helperText` (optional) is the one-level helper bodies from
 * {@link helperBodiesFor}, so a flag moved into a named helper is not a drop.
 */
export function missingFeatureFlags(upstreamFeatures, jsBody, helperText = "") {
	const text = helperText ? `${jsBody}\n${helperText}` : jsBody;
	const normalized = normalizeFlagToken(text);
	const present = (flag) => text.includes(flag) || normalized.includes(normalizeFlagToken(flag));
	const missing = [...upstreamFeatures.flags].filter((flag) => !present(flag));
	if (upstreamFeatures.gameType > 0 && !present("GameType")) missing.push("GameType");
	if (upstreamFeatures.isIWD2 > 0 && !present("IsIWD2")) missing.push("IsIWD2");
	if (upstreamFeatures.pstflags > 0 && !present("pstflags")) missing.push("pstflags");
	return missing;
}

// `TODO(unverified)` is the port's own record of a deliberate, bounded deviation
// (rule 21) — a reviewed note, not a missing body. A bare `TODO:` copied from
// upstream is caught here and then exempted by the upstream-TODO rule below.
const STUB_WORDS = /\bTODO\b(?!\()|not implemented|unimplemented|not yet ported/i;
const LOG_CALL = /\b(?:log|logger|logData|Log)\s*\(/;

const LITERAL_RETURN =
	/^return\s+(?:-?\d+|"[^"]*"|'[^']*'|`[^`]*`|null|undefined|true|false|[A-Z][A-Z0-9_]*)\s*$/;

/**
 * Stub heuristic: the body says so, or it is nothing but a log line and a
 * literal return. A one-line accessor (`return this.#slots[i]`) reads state and
 * is real behavior, so it must not flag.
 */
export function looksStub(body, metrics, rawBody = body, up = null, upRawBody = null) {
	const ownDebt = rawBody.match(STUB_WORDS)?.[0];
	if (ownDebt) {
		// A TODO the port copied verbatim from the upstream body is upstream's
		// debt, not a missing port: `PlayHitSound`'s "RE and unhardcode" and
		// `ChunkActor`'s "play chunky animation" both live in Actor.cpp itself.
		if (!upRawBody) return true;
		// Upstream marks its own gaps with TODO/FIXME/"Implement this"; a port that
		// quotes such a marker ("upstream FIXME: unimplemented body", Interface.cpp:770)
		// carries upstream's debt, not a missing body.
		if (/\bFIXME\b|\bTODO\b|unimplement/i.test(upRawBody)) return false;
		return !upRawBody.includes(ownDebt);
	}
	if (metrics.branches > 1 || metrics.loc > 4) return false;
	// A tiny upstream body cannot be judged a stub from size: `Inventory::GetHeadSlot`
	// is `return SLOT_HEAD;` verbatim, and `LogDebugPathfinder` is one gated log call
	// on both sides. A stub is a *collapse* of real work, so require upstream to do
	// more than the JS before flagging.
	if (up && up.loc <= 2 && up.branches === 0) return false;
	const thin = (text) => !/\breturn\b/.test(text) && !/[^=!<>]=[^=]/.test(text);
	if (up && upRawBody && thin(upRawBody) && thin(rawBody)) return false;
	const statements = body
		.split(";")
		.map((s) => s.trim())
		.filter(Boolean);
	if (!statements.length) return true;
	const onlyLiteral = (s) =>
		LITERAL_RETURN.test(s) || /^return\s*$/.test(s) || /^throw\s+new\s+\w+/.test(s);
	return statements.every(
		(s) =>
			LOG_CALL.test(s) ||
			onlyLiteral(s) ||
			/^(?:const|let|var)\s+\w+\s*=\s*(?:-?\d+|"[^"]*"|'[^']*'|null|undefined|true|false)$/.test(s),
	);
}

/**
 * Cites that name another body (report only).
 *
 * A row's JS doc may cite lines of the upstream file outside the row's own span. That is
 * sometimes right — a merged overload names its twin, a seam cites the law it borrows, a
 * helper cites the single line it ports — so this never fails a gate and never edits: it
 * lists what a reader must check. It exists because `check-oracle-cites` can only prove a
 * cited *line exists*; a cite that spans a different function reads as documentation while
 * pointing at the wrong law. `GameControl.cpp`'s reticle family was that shape: four rows
 * cited spans 15–235 lines away from the body they claimed (r1821).
 *
 * @param {{up: object, resolved: object|null}[]} planned one entry per upstream function
 * @param {string} rel upstream path, for the file-name filter
 * @returns {{name: string, span: string, js: string, cite: string}[]} one entry per stray cite
 */
export function citesOutsideSpan(planned, rel) {
	// Every upstream span the *same* JS body is paired with: a port that merges two
	// overloads cites both, and each row must accept the other's half (r1820's
	// `weaponImmunity`). A cite that matches none of a body's spans is a question.
	const spansFor = new Map();
	for (const { up, resolved } of planned) {
		if (!resolved) continue;
		const list = spansFor.get(resolved.definition) ?? [];
		list.push(up);
		spansFor.set(resolved.definition, list);
	}
	const out = [];
	for (const entry of planned) {
		const { up, resolved } = entry;
		if (!resolved) continue;
		const def = resolved.definition;
		const raw = resolved.scan.raw.slice(def.docStart ?? def.bodyStart, def.bodyEnd);
		for (const cite of extractCites(raw)) {
			if (basename(cite.file, ".cpp") !== basename(rel, ".cpp")) continue;
			const covered = spansFor
				.get(def)
				?.some((owner) =>
					citeCoversSpan(cite, owner.file ?? rel, upSpanStart(owner), owner.endLine),
				);
			if (covered) continue;
			const range = cite.endLine !== cite.line ? `${cite.line}–${cite.endLine}` : `${cite.line}`;
			out.push({
				name: up.name,
				span: `${basename(rel)}:${upSpanStart(up)}–${up.endLine}`,
				js: `${resolved.path}:${def.startLine}`,
				cite: `${cite.file}:${range}`,
			});
		}
	}
	return out;
}

/**
 * Is this a relocated match for an abstract base — a body that only throws
 * ("a concrete importer must override it")? An interface declaration cannot be
 * the port of the upstream body, so the row stays unresolved.
 */
export function isAbstractThrowBody(js) {
	return /^throw\b/.test(js.rawBody.trim()) && js.loc <= 3;
}

/** One function's depth ratio, capped at 1. */
export function functionRatio(up, js) {
	if (!up || !js) return 0;
	if (up.loc <= 0) return 1;
	if (up.branches > 0) return Math.min(1, js.branches / up.branches);
	return Math.min(1, js.loc / up.loc);
}

// --- C++ function scan ---------------------------------------------------

const CONTROL = new Set([
	"if",
	"for",
	"while",
	"switch",
	"catch",
	"return",
	"sizeof",
	"do",
	"else",
	"decltype",
	"static_assert",
	"assert",
	"alignas",
	"noexcept",
	"throw",
	"new",
	"delete",
]);

/** Number of parameters in a signature's `( … )` (`,`-separated, top level). */
export function countParams(text, openParen) {
	const close = matchDelimiter(text, openParen, "(", ")");
	if (text[close] !== ")") return 0;
	const inner = text.slice(openParen + 1, close);
	if (!inner.trim() || inner.trim() === "void") return 0;
	const { args } = splitArgs(text, openParen);
	return args.filter(([a, b]) => text.slice(a, b).trim()).length;
}

/** Where does the header before this `{` start? (`;`, `{`, `}` or a directive) */
function headerStartFor(masked, braceIdx) {
	const floor = Math.max(0, braceIdx - THRESHOLDS.headerWalkCap);
	for (let i = braceIdx - 1; i >= floor; i--) {
		const c = masked[i];
		if (c === ";" || c === "{" || c === "}") return i + 1;
		if (c === "#" && (i === 0 || masked[i - 1] === "\n")) return i + 1;
	}
	return floor; // no boundary within the cap: parse from the capped offset
}

// What may follow the parameter list of a *definition*: cv/exception
// qualifiers, ref-qualifiers, a trailing return type, or a member-initializer
// list. Anything else (a `;`, an `=`, an operand) means this was not a body.
const TAIL_OK =
	/^(?:&&|&|constexpr|const|noexcept|override|final|volatile|mutable|try|throw|requires|->|:)/;

/**
 * Parse a function header from the masked text between the previous statement
 * boundary and the `{`. Returns null for anything that is not a definition
 * (namespace/struct/class bodies, brace initializers, control statements).
 */
export function parseSignature(header) {
	const open = header.indexOf("(");
	if (open < 0) return null;
	const close = matchDelimiter(header, open, "(", ")");
	if (header[close] !== ")") return null; // unmatched → not a signature
	let p = open - 1;
	while (p >= 0 && /\s/.test(header[p])) p--;
	const nameEnd = p;
	while (p >= 0 && /[\w:~]/.test(header[p])) p--;
	const qualified = header.slice(p + 1, nameEnd + 1);
	if (!/^[A-Za-z_~][\w]*(?:::[A-Za-z_~][\w]*)*$/.test(qualified)) return null;
	// `auto f = std::bind(g, 1)` is an assignment whose right side has a call,
	// not a definition: an `=` before the parameter list disqualifies it.
	if (header.slice(0, open).includes("=")) return null;
	const segments = qualified.split("::");
	const name = segments[segments.length - 1];
	if (CONTROL.has(name) || name.startsWith("~") || name.startsWith("operator")) return null;
	const tail = header.slice(close + 1);
	if (tail.includes(";")) return null;
	const trimmed = tail.trim();
	if (trimmed && !TAIL_OK.test(trimmed)) return null;
	if (trimmed.startsWith(":") && trimmed.includes("=")) return null;
	return {
		name,
		qualified,
		qualifier: segments.length > 1 ? segments.slice(0, -1).join("::") : "",
		nameOffset: p + 1,
		paramCount: countParams(header, open),
	};
}

/**
 * Pick one branch of every preprocessor conditional, as a same-length text with the
 * unselected branches blanked (newlines kept, so every offset and line number stays).
 *
 * Why: a function that braces *both* sides of an `#ifdef`/`#else` (`ResolveCase` opens
 * `if (...) {` in each alternative, :352–358) cannot be brace-matched from the raw text —
 * the counter sees two opens and one close, so the body swallowed the next 350 lines and
 * VFS.cpp read 18.4 % for two rounds. A Win32-only block is not part of this port's build
 * (it targets POSIX and the web, rule 14), so a `WIN32`/`_WIN32` conditional before its
 * `#else` is inactive and the `#else` is kept, while an `#ifndef WIN32` keeps its own arm
 * and drops the `#else`; every other conditional keeps its **first** branch, which is what
 * `__APPLE__` blocks assume on the macOS dev host. The choice is recorded here so a reader
 * always knows which variant a measurement describes.
 *
 * @param {string} source C++ text
 * @returns {string} same-length text, unselected branches blanked
 */
/**
 * Build-configuration macros the census decides up front, so a measurement describes the build this
 * port actually mirrors instead of "every arm that ever compiles":
 *
 * - `WIN32`/`_WIN32` false: the port targets POSIX and the web (rule 14).
 * - `USE_OPENGL_BACKEND`/`USE_OPENGL_API`/`USE_GLES_API` false: GemRB's default is
 *   `OPENGL_BACKEND "None"` (CMakeLists.txt:53), the configuration the port documents.
 * - `USE_TRACY` false: the profiler is an optional build, off by default.
 * - `BAKE_ICON` **true**: upstream's default build defines it (cmake/Helpers.cmake:601), even though
 *   this port has no icon asset to bake (the row is folded, not blanked).
 *
 * The table is the measurement's stated point of view, not a behaviour switch: another build variant
 * gets its own entry here and its own re-baseline.
 */
export const BUILD_DEFINES = new Map([
	["WIN32", false],
	["_WIN32", false],
	["USE_OPENGL_BACKEND", false],
	["USE_OPENGL_API", false],
	["USE_GLES_API", false],
	["USE_TRACY", false],
	["BAKE_ICON", true],
]);

/**
 * Decide a preprocessor conditional from BUILD_DEFINES: `true` when its own arm is active, `false`
 * when the arm is not built, `null` when the census cannot tell (a compound expression, an unknown
 * macro) so the caller falls back to "keep the first branch".
 * @param {string} word one of if/ifdef/ifndef
 * @param {string} rest the expression after the directive
 */
function decideConditional(word, rest) {
	const single = /^\s*(?:defined\s*\(\s*(\w+)\s*\)|(\w+))\s*$/.exec(rest);
	const negated = /^\s*!\s*defined\s*\(\s*(\w+)\s*\)\s*$/.exec(rest);
	const name = single ? single[1] || single[2] : negated ? negated[1] : null;
	if (name && BUILD_DEFINES.has(name)) {
		const on = BUILD_DEFINES.get(name);
		if (word === "ifndef" || negated) return !on;
		return on;
	}
	// Compound expressions keep the long-standing Win32 rule: an arm that mentions WIN32 is a
	// Windows arm, and this port does not build Windows.
	if (/\bWIN32\b|\b_WIN32\b/i.test(rest) && word !== "ifndef") return false;
	return null;
}

export function selectBranches(source) {
	const out = source.split("");
	const lines = source.split("\n");
	let offset = 0;
	const stack = [];
	const inactive = () => stack.some((frame) => !frame.keep);
	const blankLine = (line) => {
		if (!inactive()) return;
		for (let k = 0; k < line.length; k++) out[offset + k] = " ";
	};
	for (const line of lines) {
		const directive = /^\s*#\s*(\w+)(.*)$/.exec(line);
		if (directive) {
			const [, word, rest] = directive;
			if (word === "if" || word === "ifdef" || word === "ifndef") {
				const parentActive = !inactive();
				// A conditional BUILD_DEFINES can decide keeps exactly the arm the build has; anything
				// else keeps its first branch (the documented convention).
				const decision = decideConditional(word, rest);
				stack.push({
					parentActive,
					keep: parentActive && (decision === null || decision === true),
					keepElse: parentActive && decision === false,
					seenElse: false,
				});
			} else if (word === "else" || word === "elif") {
				const frame = stack[stack.length - 1];
				if (frame && !frame.seenElse) {
					frame.seenElse = true;
					// the `#else` of a block the build excludes is the variant we do build; for any
					// other conditional it is the branch this port does not build
					frame.keep = frame.keepElse;
				} else if (frame) frame.keep = false;
			} else if (word === "endif") stack.pop();
			// A directive line is never code once the branch is chosen: blank it here so it cannot be
			// mistaken for an `if` by the branch counter (`#if USE_OPENGL_BACKEND` read as a branch
			// inflated every body that carries one — r1826).
			for (let k = 0; k < line.length; k++) out[offset + k] = " ";
		} else blankLine(line);
		offset += line.length + 1;
	}
	return out.join("");
}

/**
 * Every function definition in a C++ source, with span and body metrics.
 * Nested lambdas belong to their enclosing function's span, so they are not
 * reported separately (the plan's "lambdas assigned to tables" case is covered
 * by the span of the function that owns the table).
 *
 * @param {string} source upstream C++ text
 * @param {string} [file] name for diagnostics
 */
export function scanCppFunctions(source, file = "<source>") {
	const masked = maskSource(selectBranches(source), "cpp");
	const lines = makeLineIndex(source);
	const functions = [];
	const n = masked.length;
	for (let i = 0; i < n; i++) {
		if (masked[i] !== "{") continue;
		const headerStart = headerStartFor(masked, i);
		if (headerStart >= i) continue;
		const signature = parseSignature(masked.slice(headerStart, i));
		if (!signature) continue;
		const end = matchDelimiter(masked, i, "{", "}");
		const metrics = bodyMetrics(masked, i + 1, end);
		const nameLine = lineAt(lines, headerStart + signature.nameOffset);
		functions.push({
			file,
			name: signature.name,
			qualified: signature.qualified,
			qualifier: signature.qualifier,
			paramCount: signature.paramCount,
			startLine: nameLine,
			signatureLine: nameLine,
			endLine: lineAt(lines, end),
			loc: metrics.loc,
			branches: metrics.branches,
			branchParts: metrics.parts,
			features: metrics.features,
			bodyStart: i + 1,
			bodyEnd: end,
			masked,
		});
		i = end; // skip the body: its braces are the function's own
	}
	return { masked, lines, functions };
}

// --- JS function scan ----------------------------------------------------

const JS_CONTROL = new Set(["if", "for", "while", "switch", "catch", "function", "return"]);

/**
 * Start offset of the comment block that documents a definition. Ports cite
 * upstream at the top of the method (rule 1: `// File.cpp:NNN`), not inside the
 * body, so cite accounting has to look at the doc block as well. Walks back over
 * `//`/`*`/`/*` lines and blank lines, bounded (rule 21).
 */
export function docBlockStart(source, lines, offset) {
	let lineIdx = lineAt(lines, offset) - 1; // 0-based index of the definition line
	let best = offset;
	for (let steps = 0; lineIdx > 0 && steps < 40; steps++) {
		const prevStart = lines[lineIdx - 1];
		const prevEnd = Math.max(prevStart, lines[lineIdx] - 1);
		const text = source.slice(prevStart, prevEnd).trim();
		if (!text) {
			best = prevStart;
			lineIdx--;
			continue;
		}
		if (
			text.startsWith("//") ||
			text.startsWith("*") ||
			text.startsWith("/*") ||
			text.endsWith("*/")
		) {
			best = prevStart;
			lineIdx--;
			continue;
		}
		break;
	}
	return best;
}

/**
 * Every function definition in a JS module: class methods (one-tab indent, incl.
 * async/static/get/set and `#private`), module-level `function`s and `const`
 * arrow/function expressions. Returns `name → definition` (first wins) plus the
 * masked source and line index for metrics.
 */
export function scanJsFunctions(source) {
	const masked = maskSource(source, "js");
	const lines = makeLineIndex(source);
	const definitions = new Map();
	const all = new Map();
	const remember = (name, definition) => {
		if (!definitions.has(name)) definitions.set(name, definition);
		const list = all.get(name) ?? [];
		list.push(definition);
		all.set(name, list);
	};
	// Class bodies, for the enclosing-class name of each method (found-issues
	// D-1: `Content::LayoutForPointInRegion` and
	// `ContentContainer::LayoutForPointInRegion` are one name in plain JS).
	const classSpans = [];
	const classRe = /^(?:export\s+)?(?:default\s+)?class\s+([A-Za-z_$][\w$]*)/gm;
	for (const m of masked.matchAll(classRe)) {
		const open = masked.indexOf("{", m.index + m[0].length);
		if (open < 0) continue;
		const closeBrace = matchDelimiter(masked, open, "{", "}");
		if (closeBrace < 0) continue;
		classSpans.push({ name: m[1], start: open, end: closeBrace });
	}
	/** Innermost class whose body contains `offset`, or null at module scope. */
	const classAt = (offset) => {
		let name = null;
		let size = Number.POSITIVE_INFINITY;
		for (const span of classSpans) {
			const extent = span.end - span.start;
			if (offset > span.start && offset < span.end && extent < size) {
				name = span.name;
				size = extent;
			}
		}
		return name;
	};
	const re =
		/^(?:\t(?:async\s+|static\s+|get\s+|set\s+)?#?([A-Za-z_$][\w$]*)\s*\(|(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\()/gm;
	for (const m of masked.matchAll(re)) {
		const name = m[1] ?? m[2] ?? m[3];
		// Every candidate goes into `all` even when the name is already known: a
		// sibling class's method of the same name is a real body, and the pairing
		// has to be able to pick it (D-1). `definitions` stays first-wins for the
		// callers that only want one answer.
		if (!name || JS_CONTROL.has(name)) continue;
		const open = masked.indexOf("(", m.index + m[0].length - 1);
		if (open < 0) continue;
		const close = matchDelimiter(masked, open, "(", ")");
		if (masked[close] !== ")") continue;
		// body: `{` for a block body, otherwise a one-line expression body
		let bodyOpen = -1;
		for (let i = close + 1; i < masked.length; i++) {
			const c = masked[i];
			if (c === "{") {
				bodyOpen = i;
				break;
			}
			if (c === ";" || c === "}") break;
		}
		if (bodyOpen < 0) {
			// A call statement at one-tab indent looks exactly like a class method
			// (`\ttoggleViewsVisible(!active, "HIDE_CUT");`). Only the module-scope
			// `const NAME = (…) => expr;` form has a body without braces.
			if (!m[3]) continue;
			const semi = masked.indexOf(";", close + 1);
			const endOffset = semi < 0 ? close + 1 : semi;
			remember(name, {
				name,
				className: classAt(m.index),
				paramCount: countParams(masked, open),
				startLine: lineAt(lines, m.index),
				endLine: lineAt(lines, endOffset),
				docStart: docBlockStart(source, lines, m.index),
				bodyStart: close + 1,
				bodyEnd: endOffset,
			});
			continue;
		}
		const end = matchDelimiter(masked, bodyOpen, "{", "}");
		remember(name, {
			name,
			className: classAt(m.index),
			paramCount: countParams(masked, open),
			startLine: lineAt(lines, m.index),
			endLine: lineAt(lines, end),
			docStart: docBlockStart(source, lines, m.index),
			bodyStart: bodyOpen + 1,
			bodyEnd: end,
		});
	}
	// Module-scope `const name = factory(...)`: an opcode handler built by a
	// factory (IWDOpcodes' `const fx_eye_of_the_mind = eyeHandler(...)`). The
	// behavior lives in the factory, so measure the factory's body and record
	// the indirection instead of pretending the one-line call is the port.
	const factoryConstRe =
		/^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?([A-Za-z_$][\w$]*)\s*\(/gm;
	for (const m of masked.matchAll(factoryConstRe)) {
		const name = m[1];
		if (definitions.has(name)) continue;
		const factory = m[2];
		const target = definitions.get(factory);
		const open = masked.indexOf("(", m.index + m[0].length - 1);
		const close = matchDelimiter(masked, open, "(", ")");
		const semi = masked.indexOf(";", close + 1);
		const endOffset = semi < 0 ? close + 1 : semi;
		remember(name, {
			name,
			paramCount: 0,
			factory,
			startLine: lineAt(lines, m.index),
			endLine: target ? target.endLine : lineAt(lines, endOffset),
			docStart: target?.docStart ?? docBlockStart(source, lines, m.index),
			bodyStart: target ? target.bodyStart : close + 1,
			bodyEnd: target ? target.bodyEnd : endOffset,
		});
	}
	// Module bindings, so a wrapper's callee can be followed out of this file
	// (found-issues UAL-1: `Interface.js` holds a bare-call wrapper whose law lives in
	// `Inventory.js`). Parsed from the raw text, because `maskSource` blanks string
	// literals and the specifier would be gone; a specifier quoted inside a comment costs
	// nothing, since it only matters when a wrapper's body calls that name.
	const imports = new Map();
	for (const m of source.matchAll(/import\s+([^;]*?)\s*from\s*["']([^"']+)["']/gu)) {
		const [, clause, spec] = m;
		const named = /\{([^}]*)\}/u.exec(clause)?.[1];
		for (const part of (named ?? "").split(",")) {
			// `sanitizeItem as inventorySanitizeItem` — the local binding is the call name,
			// the original is what the other module defines (Interface.js:55, the UAL-1 case).
			const [original, alias] = part.trim().split(/\s+as\s+/u);
			const local = (alias ?? original)?.trim();
			if (local) imports.set(local, { spec, imported: original?.trim() ?? local });
		}
		const bare = clause
			.replace(/\{[^}]*\}/u, "")
			.replace(/,\s*$/u, "")
			.trim();
		if (bare) {
			const ns = /\*\s*as\s+([A-Za-z_$][\w$]*)/u.exec(bare)?.[1];
			if (ns) imports.set(ns, { spec, imported: ns });
			else if (/^[A-Za-z_$][\w$]*$/u.test(bare)) imports.set(bare, { spec, imported: bare });
		}
	}
	return { masked, raw: source, lines, definitions, all, imports };
}

/** Metrics for one JS definition, with the upstream span for cite accounting. */
/**
 * Joint doc blocks: a comment that names several upstream methods
 * ("OnMouseEnter / OnMouseLeave (Control.cpp:296–304)") is written once, above
 * the first of them, so the later bodies would read as UNCITED although the port
 * did cite them. Map each definition to the doc text of the definition before it
 * in the file; the citation only counts for a row whose upstream name appears in
 * that text (jsFunctionMetrics checks).
 *
 * @param {{raw: string, definitions: Map<string, object>}} scan
 * @returns {Map<object, string>} definition → the preceding definition's doc block
 */
export function sharedDocsFor(scan) {
	// Every definition of every name, so an overload list (`all`) and the
	// first-per-name map agree; keyed by start line because the resolver hands
	// back a definition object that need not be the map's own instance.
	const seen = new Set();
	const byLine = [];
	for (const list of scan.all.values())
		for (const def of list) {
			if (seen.has(def.startLine)) continue;
			seen.add(def.startLine);
			byLine.push(def);
		}
	byLine.sort((a, b) => a.startLine - b.startLine);
	const out = new Map();
	for (let i = 1; i < byLine.length; i++) {
		const prev = byLine[i - 1];
		if (prev.docStart == null) continue;
		// docStart is a character offset, startLine a line number (scan.lines
		// holds each line's start offset).
		const doc = scan.raw.slice(prev.docStart, scan.lines[prev.startLine - 1]);
		if (doc.trim()) out.set(byLine[i].startLine, doc);
	}
	return out;
}

/**
 * How many `File.cpp:` cites in the doc block above `shimLine` cover `upstream`'s span
 * (LB-4). Exported so the forwarding rule is pinnable without the oracle checkout.
 *
 * @param {{all: Map<string, object[]>, raw: string, lines: number[]}} scan a `scanJsFunctions` result
 * @param {number} shimLine the forwarded row's original definition start line
 * @param {{name: string, file?: string, signatureLine?: number, startLine: number, endLine: number}} upstream
 * @returns {number}
 */
export function forwardedShimCiteCount(scan, shimLine, upstream) {
	const doc = docAboveLine(scan, shimLine);
	if (!doc) return 0;
	return extractCites(doc).filter((cite) =>
		citeCoversSpan(cite, upstream.file, upSpanStart(upstream), upstream.endLine),
	).length;
}

/**
 * The doc block above a definition, found by its start line (LB-4). A forwarded row
 * measures the callee, but the cite naming the upstream function sits on the one-line
 * shim, so that block has to be readable after the forwarder hop.
 */
function docAboveLine(scan, line) {
	for (const list of scan.all.values()) {
		for (const def of list) {
			if (def.startLine !== line) continue;
			if (def.docStart == null) return "";
			return scan.raw.slice(def.docStart, scan.lines[line - 1]);
		}
	}
	return "";
}

export function jsFunctionMetrics(jsScan, definition, upstream, sharedDoc = "") {
	const metrics = bodyMetrics(jsScan.masked, definition.bodyStart, definition.bodyEnd);
	// Cites live in comments, which masking blanks — read them from the raw
	// slice, including the doc block above the definition.
	const rawBody = jsScan.raw.slice(definition.bodyStart, definition.bodyEnd);
	const rawDoc = jsScan.raw.slice(definition.docStart ?? definition.bodyStart, definition.bodyEnd);
	// A joint doc block ("OnMouseEnter / OnMouseLeave (Control.cpp:296–304)") is
	// written once above the FIRST of the methods it names, so the later bodies
	// would read as UNCITED although the port did cite them. The shared block
	// counts only when it names this upstream function (r1933).
	const sharedCites =
		sharedDoc && upstream && sharedDoc.includes(upstream.name) ? extractCites(sharedDoc) : [];
	const cites = [...extractCites(rawDoc), ...sharedCites];
	const inside = upstream
		? cites.filter((cite) =>
				citeCoversSpan(cite, upstream.file, upSpanStart(upstream), upstream.endLine),
			).length
		: cites.length;
	return {
		startLine: definition.startLine,
		endLine: definition.endLine,
		loc: metrics.loc,
		branches: metrics.branches,
		branchParts: metrics.parts,
		cites: cites.length,
		citesInside: inside,
		paramCount: definition.paramCount ?? null,
		factory: definition.factory ?? null,
		body: metrics.body,
		rawBody,
	};
}

function upSpanStart(fn) {
	return fn.signatureLine ?? fn.startLine;
}

// --- flags ---------------------------------------------------------------

/**
 * The plan's §3.1 flags for one resolved function. `js` is null when the port
 * has no body (folded or unresolved), which is reported by the caller.
 */
export function flagsFor(up, js, upRawBody = null) {
	const flags = [];
	if (!js) return flags;
	// A C++ overload whose JS twin was renamed (`GetWeaponSlot(int)` →
	// `getWeaponSlotFromQuick`) has no name to pair with, so the name match lands
	// on the sibling (`getWeaponSlot()`), whose body is legitimately smaller. That
	// is a pairing artifact, not a stub: report OVERLOAD and leave the size flags
	// to the twin that actually implements this body.
	// A cite-linked match already proved which upstream body the JS mirrors
	// (`removeItemByRef` drops the C++ out-parameter, so its arity differs by one),
	// so only a name-only pairing can be an overload artifact. The same proof is a
	// cite **inside** the row's span: a port that merges an overload by arity
	// (`weaponImmunity(a, b, c)` serving both `WeaponImmunity` forms) names both
	// bodies in its doc block, and that merge is the port, not an artifact (r1820).
	if (
		up.overloaded &&
		!js.byCite &&
		(js.citesInside ?? 0) === 0 &&
		js.paramCount != null &&
		up.paramCount != null &&
		js.paramCount !== up.paramCount
	) {
		return ["OVERLOAD"];
	}
	if (up.loc >= THRESHOLDS.minUpstreamLoc) {
		const branchRatio = up.branches > 0 ? js.branches / up.branches : 1;
		const locRatio = js.loc / Math.max(1, up.loc);
		if (branchRatio < THRESHOLDS.shallowBranchRatio || locRatio < THRESHOLDS.shallowLocRatio) {
			flags.push("SHALLOW");
		}
	}
	const dropped = missingFeatureFlags(up.features, js.body, js.helperText ?? "");
	if (dropped.length) flags.push("FEATURE-DROP");
	if (js.citesInside === 0) flags.push("UNCITED");
	if (looksStub(js.body, js, js.rawBody, up, upRawBody)) flags.push("STUB");
	return flags;
}

/** Σ(min(1, JS/up branches) × upstream LOC) ÷ upstream file LOC, per file. */
export function depthPercent(rows, fileLoc) {
	if (!fileLoc) return null;
	let weighted = 0;
	for (const row of rows) {
		if (!row.js || row.folded) continue;
		weighted += functionRatio(row.up, row.js) * row.up.loc;
	}
	return Math.round((weighted / fileLoc) * 1000) / 10;
}

// --- census --------------------------------------------------------------

/** Resolve one upstream name to a JS definition (target → relocated). */
export function resolveJsName(name, targets, scans, upstream = null) {
	const camel = toCamel(name);
	const keys = [
		camel,
		name,
		snakeToCamel(name),
		// `ApplyClab_internal` → `applyClabInternal`
		camel.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase()),
	].filter(Boolean);
	// Several JS definitions can share the name (C++ overloads, renamed
	// siblings: `RemoveItem(resref, …)` → `removeItemByRef`). The port's own
	// cite decides which one mirrors this upstream body, so score candidates by
	// how many of their `File.cpp:NNN` cites land inside the upstream span and
	// take the best; ties and no-cite cases fall back to the first definition.
	// The upstream qualifier names the class the body belongs to
	// (`Projectile::Projectile` → `Projectile`), and the port keeps those class
	// names, so a same-named method in a sibling class is a different law
	// (found-issues D-1: `Content`/`ContentContainer::layoutForPointInRegion`,
	// and every `constructor` in a multi-class module — `ConeShape`'s was being
	// measured against `Projectile::Projectile`). The bonus outranks a cite hit
	// because a rename cannot be detected from a cite alone.
	const wantedClass = upstream?.qualifier ? upstream.qualifier.split("::").pop() : null;
	const lookup = (scan) => {
		let best = null;
		let bestRank = -1;
		let bestCites = 0;
		for (const key of keys) {
			const candidates = scan.all?.get(key) ?? [];
			for (const definition of candidates) {
				let cites = 0;
				let rank = wantedClass && definition.className === wantedClass ? 1000 : 0;
				if (upstream) {
					const raw = scan.raw.slice(
						definition.docStart ?? definition.bodyStart,
						definition.bodyEnd,
					);
					cites = extractCites(raw).filter((cite) =>
						citeCoversSpan(cite, upstream.file, upSpanStart(upstream), upstream.endLine),
					).length;
					rank += cites;
				}
				if (rank > bestRank) {
					best = definition;
					bestRank = rank;
					bestCites = cites;
				}
			}
		}
		// The *cite* count is the resolved score: pass 2 keys on it, so a
		// class-matched twin that cites nothing else (a renamed body —
		// `drawView` for `Projectile::Draw(const Region&)`) still gets the
		// cite search that finds the body its span belongs to.
		return { definition: best, score: bestCites };
	};
	for (const [path, scan] of scans) {
		if (!targets.includes(path)) continue;
		const found = lookup(scan);
		if (found.definition) {
			return { path, scan, definition: found.definition, score: found.score, relocated: false };
		}
	}
	for (const [path, scan] of scans) {
		if (targets.includes(path)) continue;
		const found = lookup(scan);
		if (found.definition) {
			return { path, scan, definition: found.definition, score: found.score, relocated: true };
		}
	}
	return null;
}

/** The definition whose cites land most often inside this upstream span. */
function bestCiteMatch(up, scans, claimed) {
	let best = null;
	let bestScore = 0;
	for (const [path, scan] of scans) {
		for (const [, candidates] of scan.all ?? []) {
			for (const definition of candidates) {
				if (claimed.has(definition)) continue;
				const raw = scan.raw.slice(definition.docStart ?? definition.bodyStart, definition.bodyEnd);
				const score = extractCites(raw).filter((cite) =>
					citeCoversSpan(cite, up.file, upSpanStart(up), up.endLine),
				).length;
				if (score > bestScore) {
					best = { path, scan, definition, score };
					bestScore = score;
				}
			}
		}
	}
	return best;
}

function loadJsScans(targets) {
	const scans = new Map();
	for (const target of targets) {
		const scan = scanModule(target);
		if (scan) scans.set(target, scan);
	}
	return scans;
}

/** The packages of this repository: an import by name is followed as well as one by path. */
const PROJECTS = readProjects(ROOT);

/** Scanned modules by repo-relative path — one read per file per process (rule 21). */
const MODULE_SCANS = new Map();

/** Which modules are libraries, never a ported law: following a wrapper into
 * `log()` would attribute the logging module's depth to the row that logs. */
const NON_LAW = /^packages\/formats\/src\/core\/Logging\//u;

/**
 * Scan one module by repo-relative path, cached.
 * @param {string} rel
 * @returns {object|null} null when the file does not exist
 */
function scanModule(rel) {
	if (MODULE_SCANS.has(rel)) return MODULE_SCANS.get(rel);
	const full = join(ROOT, rel);
	const scan = existsSync(full)
		? { ...scanJsFunctions(readFileSync(full, "utf8")), path: rel }
		: null;
	MODULE_SCANS.set(rel, scan);
	return scan;
}

/**
 * Resolve a callee name to a definition, in this module or — via the import map — in the
 * module it was imported from. Returns the scan the definition lives in, because the
 * depth read has to slice *that* module's masked text.
 *
 * @param {object} scan the calling module's scan
 * @param {string} name the called function
 * @returns {{scan: object, definition: object} | null}
 */
export function resolveCallee(scan, name) {
	const local = scan.all?.get(name)?.[0];
	if (local) return { scan, definition: local };
	const binding = scan.imports?.get(name);
	if (!binding || !scan.path) return null;
	const target = binding.spec.startsWith(".")
		? posixJoin(scan.path, binding.spec)
		: fileOfName(PROJECTS, binding.spec);
	if (!target || NON_LAW.test(target)) return null;
	const targetScan = scanModule(target);
	// The definition carries the module's own name, which an `as` alias may differ from.
	const definition = targetScan?.all?.get(binding.imported)?.[0];
	return definition ? { scan: targetScan, definition } : null;
}

/** Resolve an import specifier against the importing file's directory, posix-style. */
function posixJoin(fromPath, spec) {
	const parts = fromPath.split("/").slice(0, -1);
	for (const part of spec.split("/")) {
		if (part === "" || part === ".") continue;
		if (part === "..") parts.pop();
		else parts.push(part);
	}
	return parts.length ? parts.join("/") : null;
}

/** Every module that defines `name` (for the relocated case). */
function fallbackScans(name) {
	const camel = snakeToCamel(name) ?? toCamel(name);
	const found = new Map();
	for (const rel of resolveElsewhere(camel, "")) {
		const file = portFile(rel, ROOT);
		const full = join(ROOT, file);
		if (!existsSync(full)) continue;
		found.set(file, scanJsFunctions(readFileSync(full, "utf8")));
	}
	return found;
}

/**
 * Resolve every upstream function in one file to a JS definition, in two passes.
 *
 * Pass 1 resolves by name (and by `FOLDED`, string-table entries, and relocation
 * to a module that defines the name). Pass 2 falls back to the port's own cites
 * for the rows pass 1 could not place, or placed with no citing body — but never
 * onto a definition that another row owns **by name**. A big composite body cites
 * many upstream lines, so a single greedy pass lets an earlier row's cite match
 * steal it: that is how `Map::DrawMap` (189 LOC) was reported against
 * `updateVVCells` (7 LOC), a helper whose doc merely cites a DrawMap line (D-3).
 *
 * @param {object[]} functions upstream functions, in file order
 * @param {{rel: string, className: string, targets: string[], scans: Map<string, object>, citeScans?: Map<string, object>}} ctx
 * `citeScans` is the search space for the cite fallback: it defaults to `scans` and the
 * caller widens it with the modules the port relocated the law into (a ledger target can
 * hold half of an upstream file; the other half is reached by relocation).
 * @returns {{up: object, folded: string|null, resolved: object|null}[]} one entry per function
 */
export function planResolutions(functions, { rel, className, targets, scans, citeScans = scans }) {
	// Overload families are marked before resolution so every consumer (this pass,
	// the flags, the report) sees the same `overloaded` bit; censusFile's own count
	// runs after this returns and is idempotent.
	const nameCount = new Map();
	for (const fn of functions) nameCount.set(fn.name, (nameCount.get(fn.name) ?? 0) + 1);
	for (const fn of functions) if (nameCount.get(fn.name) > 1) fn.overloaded = true;
	const claimed = new Set();
	const reserved = new Set();
	const planned = [];
	// Which overload of each name this row is (file order), so `FOLDED` can fold one of a
	// pair — the move constructor of `DirectoryIterator` has no JS counterpart while the
	// (path) constructor does. Keys are `File.cpp:Name#index`, 1-based; the plain
	// `File.cpp:Name` key still applies to every overload when no indexed key exists.
	const overloadIndex = new Map();
	for (const fn of functions) {
		const seen = (overloadIndex.get(fn.name) ?? 0) + 1;
		overloadIndex.set(fn.name, seen);
		fn.overloadIndex = seen;
	}
	// Modules reached only by relocation (`resolveElsewhere`), remembered so the
	// cite search can see them too: a renamed overload twin (`RemoveAllEffects` →
	// `removeAllEffectsBySource`) lives in one of those, and a search limited to
	// the ledger targets would report its row UNCITED forever (r1820).
	const discovered = new Map();
	for (const up of functions) {
		let folded = FOLDED[`${rel}:${up.name}#${up.overloadIndex}`] ?? FOLDED[`${rel}:${up.name}`];
		// A C++ constructor is a JS `constructor` — the class's own (`up.name ===
		// up.qualifier`, e.g. `DirectoryIterator::DirectoryIterator`) or the file's
		// (`GameControl.cpp`), and port-methods resolves it the same way. A name that
		// only appears as a quoted string in the port is a data-table entry (Actor.cpp's
		// pcf_* name table), not a body.
		const isConstructor = up.name === (up.qualifier || className);
		let resolved = folded
			? null
			: resolveJsName(isConstructor ? "constructor" : up.name, targets, scans, up);
		if (!resolved && !folded) {
			for (const [path, scan] of scans) {
				if (new RegExp(`["'\`]${up.name.replace(/[$]/g, "\\$&")}["'\`]`).test(scan.raw)) {
					folded = `string table entry in ${path}`;
					break;
				}
			}
		}
		if (!resolved && !folded) {
			// relocation outside the ledger targets: only worth a scan when the
			// module actually defines the name
			const extra = fallbackScans(up.name);
			if (extra.size) {
				for (const [path, scan] of extra) {
					scan.upstreamFile = rel;
					if (!discovered.has(path)) discovered.set(path, scan);
				}
				resolved = resolveJsName(up.name, targets, new Map([...scans, ...extra]), up);
				if (resolved && !resolved.relocated) resolved = null;
			}
		}
		if (resolved) reserved.add(resolved.definition);
		planned.push({ up, folded: folded ?? null, resolved });
	}
	const citeSearch = discovered.size ? new Map([...citeScans, ...discovered]) : citeScans;
	for (const entry of planned) {
		// The port's own cite outranks the name: an overload renamed in JS
		// (`removeItemByRef`) is the one citing this body's lines.
		if (!entry.folded && (!entry.resolved || entry.resolved.score === 0)) {
			const byCite = bestCiteMatch(entry.up, citeSearch, new Set([...claimed, ...reserved]));
			if (byCite) {
				entry.resolved = {
					...byCite,
					score: 1,
					relocated: !targets.includes(byCite.path),
					byCite: true,
				};
			}
		}
		if (entry.resolved) claimed.add(entry.resolved.definition);
	}
	// A one-line shim that keeps upstream's name and forwards to the real body
	// (`match_ids(target, table, value) { return matchIds(target, table, value); }`)
	// is not the port of the body. Follow it, bounded, but never onto a definition
	// another row owns by name — that body is that row's to measure.
	for (const entry of planned) {
		if (!entry.resolved) continue;
		followForwarder(entry, reserved);
	}
	return planned;
}

/** Hops a forwarding shim may take before the census gives up (rule 21 bound). */
const FORWARD_LIMIT = 4;

/**
 * Follow a bare `return otherName(...)` body to the definition it calls, in place.
 * Member calls (`return this.foo()`) are not followed: they can mean a different law.
 *
 * @param {{resolved: object|null, forwarded?: object[]}} entry planned row
 * @param {Set<object>} reserved definitions owned by another row's name match
 */
export function followForwarder(entry, reserved) {
	let { definition, scan } = entry.resolved;
	const seen = new Set();
	for (let hop = 0; hop < FORWARD_LIMIT; hop++) {
		if (seen.has(definition)) return;
		seen.add(definition);
		const body = scan.masked.slice(definition.bodyStart, definition.bodyEnd).trim();
		// `return name(...)` is the shim shape; a bare `name(...)` statement is the
		// mutating-wrapper shape (`Interface.js`'s `inventorySanitizeItem(item, svc)`).
		// Only a body that is *one* call qualifies — anything else could be a different law.
		const match = body.match(/^(?:return\s+)?([A-Za-z_$][\w$]*)\s*\([\s\S]*\)\s*;?$/u);
		if (!match) return;
		const found = resolveCallee(scan, match[1]);
		if (!found || found.definition === definition || reserved.has(found.definition)) return;
		entry.forwarded ??= [];
		entry.forwarded.push({ from: definition.name, line: definition.startLine });
		definition = found.definition;
		scan = found.scan;
		entry.resolved = { ...entry.resolved, definition, scan };
	}
}

/**
 * Depth census for one upstream file.
 *
 * @param {string} rel upstream path relative to the oracle `gemrb/` dir
 * @param {object} rec ledger record (for `target` and `loc`)
 */
export function planForFile(rel, rec) {
	const source = readFileSync(join(ORACLE, rel), "utf8");
	const { functions } = scanCppFunctions(source, rel);
	const targets = (rec.target ?? "").split("+").map((s) => s.trim());
	const scans = loadJsScans(targets);
	for (const scan of scans.values()) scan.upstreamFile = rel;
	const planned = planResolutions(functions, { rel, className: classNameFor(rel), targets, scans });
	return { source, functions, targets, scans, planned };
}

export function censusFile(rel, rec) {
	const source = readFileSync(join(ORACLE, rel), "utf8");
	// Opcode plugins register handlers by opcode name, not by function name:
	// follow the EffectDesc table instead (see censusOpcodes).
	if (/EffectDesc\s+\w+\s*\[\s*\]\s*=/.test(maskSource(source, "cpp"))) {
		return censusOpcodes(rel, rec);
	}
	const { functions } = scanCppFunctions(source, rel);
	const targets = (rec.target ?? "").split("+").map((s) => s.trim());
	const scans = loadJsScans(targets);
	for (const scan of scans.values()) scan.upstreamFile = rel;
	const rows = [];
	const byNameCount = new Map();
	for (const fn of functions) byNameCount.set(fn.name, (byNameCount.get(fn.name) ?? 0) + 1);
	const planned = planResolutions(functions, { rel, className: classNameFor(rel), targets, scans });
	let rowReason = null;
	for (const { up, folded, resolved: match, forwarded } of planned) {
		rowReason = null;
		let resolved = match;
		let js = null;
		if (resolved) {
			// Cache the joint-doc map per scan (see sharedDocsFor).
			if (!resolved.scan.sharedDocs) resolved.scan.sharedDocs = sharedDocsFor(resolved.scan);
			const sharedDoc = resolved.scan.sharedDocs.get(resolved.definition.startLine) ?? "";
			js = jsFunctionMetrics(resolved.scan, resolved.definition, up, sharedDoc);
			// LB-4: a one-line shim's body was followed to the callee (followForwarder),
			// so the cite that names this row's upstream function lives on the shim, not
			// on the measured body. Credit it — but only when it covers this row's span,
			// the same test jsFunctionMetrics applies to its own cites.
			const shimLine = forwarded?.[0]?.line;
			if (js && js.cites === 0 && shimLine != null) {
				const shimCites = forwardedShimCiteCount(resolved.scan, shimLine, up);
				if (shimCites) {
					js.cites += shimCites;
					js.citesInside += shimCites;
				}
			}
		}
		// An abstract base (`SaveGameMgr.loadGame` throws "a concrete importer must
		// override it") is an interface declaration, not this body's port, so it
		// cannot satisfy the row. Only a relocated match can be that unlucky: a
		// target-file definition with the same name is the port's own choice.
		if (js && resolved.relocated && isAbstractThrowBody(js)) {
			rowReason = `only an abstract throw in ${resolved.path}`;
			resolved = null;
			js = null;
		}
		if (js) {
			js.byCite = resolved.byCite === true;
			// One level of called helpers, so a feature flag moved into a named
			// helper is not reported as dropped (r1954, FOLDED-style false positive).
			js.helperText = helperBodiesFor(js.body, resolved.scan);
		}
		if (byNameCount.get(up.name) > 1) up.overloaded = true;
		const row = {
			name: up.name,
			qualified: up.qualified,
			span: `${basename(rel)}:${upSpanStart(up)}–${up.endLine}`,
			up: { loc: up.loc, branches: up.branches, parts: up.branchParts, features: up.features },
			js: js
				? {
						loc: js.loc,
						branches: js.branches,
						cites: js.cites,
						citesInside: js.citesInside,
						path: resolved.path,
						line: js.startLine,
						relocated: resolved.relocated,
						byCite: resolved.byCite ?? false,
						forwarded: forwarded ?? null,
					}
				: null,
			folded: folded ?? null,
			reason: rowReason,
			flags: [],
		};
		row.flags = flagsFor(up, js, source.slice(up.bodyStart, up.bodyEnd));
		// name the dropped flags in the row, so a reader can check the claim
		if (row.flags.includes("FEATURE-DROP") && js) {
			row.dropped = missingFeatureFlags(up.features, js.body, js.helperText ?? "");
		}
		rows.push(row);
	}
	const header = rel.endsWith(".h");
	return {
		rel,
		target: rec.target,
		fileLoc: rec.loc ?? null,
		kind: header ? "header" : rec.kind === "seam" ? "seam" : "port",
		functions: rows.length,
		rows,
		// A C++ header is declarations; the port has no separate header module,
		// so a depth ratio over it would be a number without a meaning. Report
		// its inline bodies, but leave the percentage out (plan §3.1 measures
		// `.cpp` files).
		depthPercent: header ? null : depthPercent(rows, rec.loc),
	};
}

// --- opcode-table census ------------------------------------------------
// An opcode plugin is not resolved by function name: GemRB registers a handler
// through `EffectDesc("Name", fx_fn, flags, -1)` and the port registers the
// same name through `makeEffectDesc("Name", handler, …)`. So the row is
// `Name → fx_fn → JS handler`, and the census follows that chain. One upstream
// handler can back several names (fx_generic_effect), so rows are deduped by
// handler and carry every opcode name that points at it.

/** Split a call's arguments on top-level commas (masked text, raw offsets). */
export function splitArgs(masked, openParen) {
	const close = matchDelimiter(masked, openParen, "(", ")");
	const args = [];
	let depth = 0;
	let start = openParen + 1;
	for (let i = openParen + 1; i < close; i++) {
		const c = masked[i];
		if (c === "(" || c === "[" || c === "{") depth++;
		else if (c === ")" || c === "]" || c === "}") depth--;
		else if (c === "," && depth === 0) {
			args.push([start, i]);
			start = i + 1;
		}
	}
	if (masked.slice(start, close).trim()) args.push([start, close]);
	return { close, args };
}

/** `"Name"` from a raw argument slice, or null when it is not a literal. */
function stringLiteral(rawSlice) {
	const m = /^\s*"((?:[^"\\]|\\.)*)"/.exec(rawSlice);
	return m ? m[1] : null;
}

// A null handler is not a missing port: these tables keep a placeholder row for
// every opcode number the plugin itself leaves unhandled
// (`EffectDesc(nullptr, nullptr, 0, 0)` — PSTOpcodes.cpp:79, IWDOpcodes.cpp:280,
// spelled `NULL` in FXOpcodes.cpp:780). The port is right to have no JS row.
const NULL_HANDLERS = new Set(["nullptr", "NULL", "0"]);

/**
 * Upstream `EffectDesc("Name", fx_fn, flags, -1)` rows of one plugin, deduped by
 * handler. `table` is the array name (`effectnames`, `iwdopcodes`, …).
 */
export function scanUpstreamOpcodeTable(source) {
	const masked = maskSource(source, "cpp");
	const lines = makeLineIndex(source);
	const tableMatch = /EffectDesc\s+(\w+)\s*\[\s*\]\s*=/.exec(masked);
	if (!tableMatch) return { masked, lines, table: null, rows: [] };
	const table = tableMatch[1];
	const openBrace = masked.indexOf("{", tableMatch.index);
	const closeBrace = matchDelimiter(masked, openBrace, "{", "}");
	const rows = [];
	const seen = new Map();
	for (let i = openBrace; i < closeBrace; i++) {
		if (!masked.startsWith("EffectDesc", i)) continue;
		const open = masked.indexOf("(", i);
		if (open < 0) continue;
		const { close, args } = splitArgs(masked, open);
		if (args.length < 2) {
			i = close;
			continue;
		}
		const name = stringLiteral(source.slice(args[0][0], args[0][1]));
		const handler = source.slice(args[1][0], args[1][1]).trim();
		const flags = args[2] ? source.slice(args[2][0], args[2][1]).trim() : "";
		const line = lineAt(lines, i);
		if (name) {
			const key = handler || `<no handler>`;
			if (!seen.has(key)) {
				const row = { name: key, handler, flags, line, names: [] };
				seen.set(key, row);
				rows.push(row);
			}
			seen.get(key).names.push(name);
		} else if (NULL_HANDLERS.has(handler)) {
			// One row per placeholder line: they carry no name to dedupe on.
			rows.push({ name: handler, handler, flags, line, names: [], placeholder: true });
		} else {
			rows.push({ name: "<unnamed>", handler, flags, line, names: [], bad: "no name literal" });
		}
		i = close;
	}
	return { masked, lines, table, rows };
}

/** `makeEffectDesc("Name", handler, …)` rows of a JS opcode module. */
export function scanPortOpcodeTable(source) {
	const functions = scanJsFunctions(source);
	const masked = functions.masked;
	const lines = functions.lines;
	const rows = [];
	const re = /\bmakeEffectDesc\s*\(/g;
	for (const m of masked.matchAll(re)) {
		const open = m.index + m[0].length - 1;
		const { args } = splitArgs(masked, open);
		if (!args.length) continue;
		const name = stringLiteral(source.slice(args[0][0], args[0][1]));
		const exprSpan = args[1] ?? null;
		rows.push({
			name: name ?? m.index,
			expr: exprSpan ? source.slice(exprSpan[0], exprSpan[1]).trim() : "",
			exprStart: exprSpan ? exprSpan[0] : null,
			exprEnd: exprSpan ? exprSpan[1] : null,
			line: lineAt(lines, m.index),
		});
	}
	return { masked, raw: source, lines, definitions: functions.definitions, rows };
}

/**
 * Which function does a `makeEffectDesc` handler expression name? `wrap(fn)`
 * and a bare identifier are direct handlers; `factory(…)` builds one; anything
 * else is an inline closure whose body sits in the argument span itself.
 */
export function parseHandlerExpr(expr) {
	let text = expr.trim();
	// `wrap( … )` is the table's ctx-injection wrapper, not the handler: look
	// inside it. (`wrap(fxFoo)` / `wrap(makeFactory(…))` / `wrap(() => …)`.)
	const unwrapped = /^wrap\s*\(([\s\S]*)\)$/.exec(text);
	if (unwrapped) text = unwrapped[1].trim();
	if (/^[A-Za-z_$][\w$]*$/.test(text)) return { kind: "function", name: text };
	const factory = /^([A-Za-z_$][\w$]*)\s*\(([\s\S]*)\)$/.exec(text);
	if (factory) return { kind: "factory", name: factory[1], args: factory[2] };
	if (text.startsWith("(") || /^(?:async\s+)?\(/.test(text) || /^async\b/.test(text)) {
		return { kind: "inline" };
	}
	if (/=>/.test(text)) return { kind: "inline" };
	return { kind: "unknown", text: text.slice(0, 40) };
}

/** The body span of an inline closure inside a JS argument span. */
function inlineBodySpan(masked, start, end) {
	let arrow = -1;
	for (let i = start; i < end; i++) {
		if (masked[i] === "=" && masked[i + 1] === ">") {
			arrow = i;
			break;
		}
	}
	if (arrow < 0) return null;
	for (let i = arrow + 2; i < end; i++) {
		if (masked[i] === "{")
			return { bodyStart: i + 1, bodyEnd: matchDelimiter(masked, i, "{", "}") };
	}
	// expression body: `(_o, _t, fx) => fx.Parameter2 = 0`
	return { bodyStart: arrow + 2, bodyEnd: end };
}

/**
 * A row with no JS body and no documented reason for it — the only rows the
 * census reports as real gaps. A fold names where the behavior lives; an
 * upstream placeholder has no behavior to begin with (NULL_HANDLERS).
 */
export function isUnresolved(row) {
	return !row.js && !row.folded && !row.placeholder;
}

/** Depth census for an opcode plugin (rows deduped by upstream handler). */
export function censusOpcodes(rel, rec) {
	const source = readFileSync(join(ORACLE, rel), "utf8");
	const upstream = scanUpstreamOpcodeTable(source);
	const functions = scanCppFunctions(source, rel);
	const byName = new Map();
	for (const fn of functions.functions) if (!byName.has(fn.name)) byName.set(fn.name, fn);
	const targets = (rec.target ?? "").split("+").map((s) => s.trim());
	const port = new Map();
	for (const target of targets) {
		const full = join(ROOT, target);
		if (!existsSync(full)) continue;
		const scan = scanPortOpcodeTable(readFileSync(full, "utf8"));
		for (const row of scan.rows)
			if (!port.has(row.name)) port.set(row.name, { ...row, scan, path: target });
	}
	const rows = [];
	let bound = 0;
	for (const upRow of upstream.rows) {
		if (upRow.placeholder) {
			// Nothing to port and nothing to measure: the plugin's own table says
			// this opcode number is unhandled (see NULL_HANDLERS).
			rows.push({
				name: upRow.name,
				opcodes: [],
				handler: upRow.handler,
				upFunc: null,
				placeholder: true,
				span: `${basename(rel)}:table row ${upRow.line}`,
				up: { loc: 0, branches: 0, parts: {}, features: {} },
				js: null,
				folded: null,
				resolution: "upstream placeholder",
				flags: [],
			});
			continue;
		}
		const up = byName.get(upRow.handler);
		const portRow = port.get(upRow.names[0]) ?? null;
		let js = null;
		let resolution = "no JS row";
		if (portRow) {
			const parsed = parseHandlerExpr(portRow.expr);
			if (parsed.kind === "function") {
				const definition = portRow.scan.definitions.get(parsed.name);
				if (definition) {
					js = jsFunctionMetrics(portRow.scan, definition, up);
					js.path = portRow.path;
					js.handler = parsed.name;
					// LB-5: a flag moved into a named helper is not a dropped branch (the
					// regular path has done this since r1954; the opcode path never did).
					js.helperText = helperBodiesFor(js.body, portRow.scan);
					resolution = "function";
					bound++;
				} else resolution = `handler ${parsed.name} not defined in ${portRow.path}`;
			} else if (parsed.kind === "factory") {
				const definition = portRow.scan.definitions.get(parsed.name);
				if (definition) {
					js = jsFunctionMetrics(portRow.scan, definition, up);
					js.path = portRow.path;
					js.handler = `${parsed.name} (factory)`;
					// LB-5: a factory handler keeps its law in the arguments it is built
					// with (`makeMainStatModifier(IE_CHR, chrPre)`), so read those too.
					js.helperText = [
						helperBodiesFor(js.body, portRow.scan),
						factoryArgBodies(parsed.args ?? "", portRow.scan),
					]
						.filter(Boolean)
						.join("\n");
					resolution = "factory";
					bound++;
				} else resolution = `factory ${parsed.name} not defined in ${portRow.path}`;
			} else if (parsed.kind === "inline") {
				const span = inlineBodySpan(portRow.scan.masked, portRow.exprStart, portRow.exprEnd);
				if (span) {
					const definition = {
						startLine: portRow.line,
						bodyStart: span.bodyStart,
						bodyEnd: span.bodyEnd,
					};
					js = jsFunctionMetrics(portRow.scan, definition, up);
					js.path = portRow.path;
					js.handler = "inline closure";
					js.helperText = helperBodiesFor(js.body, portRow.scan); // LB-5
					resolution = "inline";
					bound++;
				} else resolution = "inline closure with no body";
			} else resolution = `unparsed handler: ${portRow.expr.slice(0, 40)}`;
		}
		const row = {
			name: upRow.names[0] ?? upRow.handler,
			opcodes: upRow.names,
			handler: upRow.handler,
			upFunc: up ?? null,
			span: up
				? `${basename(rel)}:${upSpanStart(up)}–${up.endLine}`
				: `${basename(rel)}:table row ${upRow.line}`,
			up: up
				? { loc: up.loc, branches: up.branches, parts: up.branchParts, features: up.features }
				: {
						loc: 0,
						branches: 0,
						parts: {},
						features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
						missing: true,
					},
			js,
			folded: null,
			resolution,
			flags: [],
		};
		row.flags = flagsFor(
			up ?? { loc: 0, branches: 0, features: row.up.features },
			js,
			up ? source.slice(up.bodyStart, up.bodyEnd) : null,
		);
		if (!up && js) row.flags.push("NO-UPSTREAM-BODY");
		rows.push(row);
	}
	const covered = rows.filter((r) => r.upFunc).length;
	return {
		rel,
		target: rec.target,
		fileLoc: rec.loc ?? null,
		kind: "opcodes",
		table: upstream.table,
		functions: rows.length,
		declared: functions.functions.length,
		bound,
		covered,
		rows,
		depthPercent: depthPercent(rows, rec.loc),
	};
}

// --- report --------------------------------------------------------------

const FLAG_HELP = {
	SHALLOW: "JS branches < 60 % or LOC < 40 % of upstream (upstream ≥ 10 LOC)",
	"FEATURE-DROP": "an upstream game-type/HasFeature flag never appears in the JS body",
	UNCITED: "the JS body cites no upstream line inside the function span",
	STUB: "body only logs / returns a constant, or says TODO / not implemented",
};

/** Markdown report for one file, with the flagged rows first. */
export function renderOpcodesReport(census) {
	const lines = [];
	const counts = {};
	for (const row of census.rows)
		for (const flag of row.flags) counts[flag] = (counts[flag] ?? 0) + 1;
	lines.push(`# Depth census — ${census.rel} (opcode plugin)`);
	lines.push("");
	lines.push(
		`Port: \`${census.target}\` · table \`${census.table}\` · upstream ${census.fileLoc ?? "?"} LOC · ` +
			`${census.declared} declared functions · **depth ${census.depthPercent ?? "?"} %**`,
	);
	lines.push("");
	const placeholders = census.rows.filter((r) => r.placeholder).length;
	lines.push(
		`${census.functions} registered handlers (deduped) · ${census.bound} bound to a JS handler · ` +
			`${census.covered} have an upstream body` +
			(placeholders
				? ` · ${placeholders} upstream placeholders (null handler, nothing to port)`
				: ""),
	);
	if (Object.keys(counts).length) {
		lines.push("");
		lines.push(
			`Flags: ${Object.entries(counts)
				.map(([f, n]) => `${f}=${n}`)
				.join(" · ")}`,
		);
	}
	const reasons = {};
	for (const row of census.rows) {
		const key = row.placeholder
			? "placeholder"
			: row.js
				? `bound: ${row.resolution}`
				: row.resolution.split(" ")[0];
		reasons[key] = (reasons[key] ?? 0) + 1;
	}
	lines.push("");
	lines.push(
		`Resolution: ${Object.entries(reasons)
			.map(([r, n]) => `${r}=${n}`)
			.join(" · ")}`,
	);
	lines.push("");
	lines.push(
		"| opcode name(s) | handler | upstream | up LOC / branches | JS handler | JS LOC / branches / cites | flags |",
	);
	lines.push("| --- | --- | --- | --- | --- | --- | --- |");
	for (const row of census.rows.sort((a, b) => b.up.loc - a.up.loc)) {
		const js = row.js
			? `\`${(row.js.path ?? "").split("/").pop()}:${row.js.startLine}\` ${row.js.handler ?? ""}` +
				(row.js.factory ? ` (via ${row.js.factory})` : "")
			: `— (${row.resolution})`;
		const jsMetrics = row.js ? `${row.js.loc} / ${row.js.branches} / ${row.js.citesInside}` : "—";
		lines.push(
			`| ${row.opcodes.length ? row.opcodes.map((n) => `\`${n}\``).join(", ") : `\`${row.name}\``} ` +
				`| \`${row.handler}\` | \`${row.span}\` | ${row.up.loc} / ${row.up.branches} | ${js} | ${jsMetrics} | ${row.flags.join(" ")} |`,
		);
	}
	lines.push("");
	lines.push("## Flag meanings");
	lines.push("");
	for (const [flag, help] of Object.entries(FLAG_HELP)) lines.push(`- **${flag}** — ${help}`);
	lines.push("- **NO-UPSTREAM-BODY** — the table row has no matching upstream definition");
	lines.push("");
	lines.push("A flag ranks reading; it never closes an item. Clear it with a branch-level");
	lines.push("read and a pinning test, not by loosening the threshold.");
	return `${lines.join("\n")}\n`;
}

export function renderFileReport(census) {
	if (census.kind === "opcodes") return renderOpcodesReport(census);
	const lines = [];
	const flagged = census.rows.filter((r) => r.flags.length);
	const unresolved = census.rows.filter(isUnresolved);
	const folded = census.rows.filter((r) => r.folded);
	lines.push(`# Depth census — ${census.rel}`);
	lines.push("");
	lines.push(
		`Port: \`${census.target}\` · upstream ${census.fileLoc ?? "?"} LOC · ` +
			`${census.functions} functions · **depth ${census.depthPercent ?? "?"} %**`,
	);
	lines.push("");
	lines.push(
		`Flags: ${flagged.length} flagged · ${unresolved.length} unresolved · ${folded.length} folded`,
	);
	lines.push("");
	if (flagged.length) {
		lines.push(
			"| flag | function | upstream | up LOC / branches | JS LOC / branches / cites-in-span |",
		);
		lines.push("| --- | --- | --- | --- | --- |");
		for (const row of flagged.sort((a, b) => b.up.loc - a.up.loc)) {
			const js = row.js
				? `${row.js.loc} / ${row.js.branches} / ${row.js.citesInside}`
				: row.folded
					? `folded: ${row.folded}`
					: "**no JS body**";
			const flags = row.dropped?.length
				? `${row.flags.join(" ")} (${row.dropped.join(", ")})`
				: row.flags.join(" ");
			lines.push(
				`| ${flags} | \`${row.name}\` | \`${row.span}\` | ${row.up.loc} / ${row.up.branches} | ${js} |`,
			);
		}
		lines.push("");
	}
	if (unresolved.length) {
		lines.push("## Unresolved (no JS body, not a documented fold)");
		lines.push("");
		for (const row of unresolved.sort((a, b) => b.up.loc - a.up.loc)) {
			lines.push(`- \`${row.qualified}\` — \`${row.span}\` (${row.up.loc} LOC)`);
		}
		lines.push("");
	}
	lines.push("## Flag meanings");
	lines.push("");
	for (const [flag, help] of Object.entries(FLAG_HELP)) lines.push(`- **${flag}** — ${help}`);
	lines.push("");
	lines.push("A flag ranks reading; it never closes an item. Clear it with a branch-level");
	lines.push("read and a pinning test, not by loosening the threshold.");
	return `${lines.join("\n")}\n`;
}

function printSummary(results) {
	for (const census of results) {
		const flagged = census.rows.filter((r) => r.flags.length);
		const counts = {};
		for (const row of flagged) for (const flag of row.flags) counts[flag] = (counts[flag] ?? 0) + 1;
		const unresolved = census.rows.filter(isUnresolved).length;
		const summary = Object.entries(counts)
			.map(([flag, n]) => `${flag}=${n}`)
			.join(" ");
		if (census.kind === "header") {
			process.stdout.write(
				`   —     ${String(census.functions).padStart(4)} fns  declarations only (no depth ratio)  ${census.rel}\n`,
			);
			continue;
		}
		if (census.kind === "opcodes") {
			process.stdout.write(
				`${String(census.depthPercent ?? "?").padStart(5)}%  ${String(census.functions).padStart(4)} rows  ` +
					`bound=${census.bound}/${census.functions}  ${summary || "clean"}  ${census.rel}\n`,
			);
			continue;
		}
		process.stdout.write(
			`${String(census.depthPercent ?? "?").padStart(5)}%  ${String(census.functions).padStart(4)} fns  ` +
				`unresolved=${unresolved}  ${summary || "clean"}  ${census.rel}\n`,
		);
	}
}

// --- CLI -----------------------------------------------------------------

function parseArgs(argv) {
	const options = {
		files: [],
		all: false,
		headers: false,
		check: false,
		seams: false,
		json: false,
		out: null,
		top: 25,
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--all") options.all = true;
		else if (arg === "--headers") options.headers = true;
		else if (arg === "--check") options.check = true;
		else if (arg === "--seams") options.seams = true;
		else if (arg === "--json") options.json = true;
		else if (arg === "--fix-bare-cites") options.fixBareCites = true;
		else if (arg === "--cite-outside") options.citeOutside = true;
		else if (arg === "--dry-run") options.dryRun = true;
		else if (arg === "--out") options.out = argv[++i];
		else if (arg === "--top") options.top = Number(argv[++i]);
		else if (arg.startsWith("--")) {
			process.stderr.write(`port-depth: unknown option ${arg}\n`);
			process.exitCode = 64;
			return null;
		} else options.files.push(arg);
	}
	return options;
}

/**
 * The ledger half of `--check` (plan §3.4), split from the printing so the laws
 * can be pinned without the oracle checkout. `censusOf(rel, rec)` returns one
 * file's census.
 *
 * Three answers per must-port `.cpp`:
 * - **drift** — the stored `depthPercent` no longer matches the measurement
 *   (refresh with `npm run port:ledger`; reported, not fatal);
 * - **unmeasured** — no stored figure at all (reported);
 * - **gap** — a row with no JS body and no documented reason. That is a real
 *   missing port, so it is fatal: the ledger's own risk table (§14, "Stale
 *   ledger again") says the check becomes a hard failure once the report is
 *   clean (it is, r1929 — 0 unresolved across the 26 must-port partials).
 *
 * @param {{files: Record<string, object>}} manifest
 * @param {(rel: string, rec: object) => {depthPercent: number|null, rows: object[]}} censusOf
 */
export function collectLedgerGaps(manifest, censusOf) {
	const drift = [];
	const missing = [];
	const stale = [];
	const gaps = [];
	// The seam records are measured too: their *depth* is informational (a thin
	// body may be a delegation, plan §8), but an unresolved row is a missing port
	// in windowing/layout/font/cursor code that rules 13/14 call engine work. So a
	// seam gap counts; a seam with no stored `depthPercent` is not "unmeasured",
	// because seam depth is deliberately kept out of the ledger.
	for (const [rel, rec] of selectTargets(manifest, { seams: true })) {
		const census = censusOf(rel, rec);
		const measured = census.depthPercent;
		if (rec.kind !== "seam") {
			if (rec.depthPercent == null) missing.push({ rel, measured });
			else if (Math.abs(rec.depthPercent - measured) >= 0.05)
				drift.push({ rel, stored: rec.depthPercent, measured });
			if (measured == null) stale.push(rel);
		}
		for (const row of census.rows.filter(isUnresolved)) {
			gaps.push({ rel, name: row.qualified ?? row.name, span: row.span });
		}
	}
	return { drift, missing, stale, gaps };
}

/**
 * `--check`: print the drift/missing report and fail the gate on a real gap.
 * The oracle is required — a checkout without `_refs_` cannot answer the
 * question, and a silent skip would let the ledger rot again (rule 12).
 */
function checkLedger(manifest) {
	let result;
	try {
		result = collectLedgerGaps(manifest, censusFile);
	} catch (error) {
		process.stderr.write(
			`port-depth --check: cannot measure the ledger (${error.message}) — the GemRB oracle checkout is required\n`,
		);
		process.exitCode = 65;
		return;
	}
	const { drift, missing, stale, gaps } = result;
	// FA-90's invariant, finally gated: the hand-kept `portPercent` must not claim *less*
	// than the tool measures. `depthPercent` is the measured share of the upstream file's
	// functions the JS binds; a record whose `portPercent` sits a full point below it is
	// under-claiming the port, which is what let `IWDOpcodes.cpp` read 50 against 50.8 for
	// a dozen rounds with nothing to notice it.
	const under = [];
	for (const [rel, rec] of Object.entries(manifest.files ?? {})) {
		if (typeof rec.portPercent !== "number" || typeof rec.depthPercent !== "number") continue;
		if (rec.portPercent < Math.floor(rec.depthPercent))
			under.push({ rel, claim: rec.portPercent, measured: rec.depthPercent });
	}
	for (const { rel, measured } of missing)
		process.stdout.write(
			`port-depth --check: ${rel} has no stored depthPercent (measured ${measured}%)\n`,
		);
	for (const { rel, stored, measured } of drift)
		process.stdout.write(`port-depth --check: ${rel} stored ${stored}% vs measured ${measured}%\n`);
	for (const gap of gaps)
		process.stdout.write(
			`port-depth --check: UNRESOLVED ${gap.rel}:${gap.name} (${gap.span}) — port it, or document the fold in scripts/port-resolve.mjs FOLDED, or a null-handler table row upstream\n`,
		);
	for (const { rel, claim, measured } of under)
		process.stdout.write(
			`port-depth --check: UNDER-CLAIMED ${rel} portPercent ${claim} < measured depthPercent ${measured} — raise the hand-kept figure (FA-90)\n`,
		);
	process.stdout.write(
		`port-depth --check: ${drift.length} drifted, ${missing.length} unmeasured, ${stale.length} with no ratio (report only; refresh with \`npm run port:ledger\`)\n`,
	);
	process.stdout.write(
		`port-depth --check: ${gaps.length} unresolved row(s), ${under.length} under-claimed — ${gaps.length || under.length ? "FAIL" : "ok"}\n`,
	);
	if (gaps.length || under.length) process.exitCode = 1;
}

/**
 * The `--all` target set: every must-port partial, plus — with `--seams` — the
 * host-boundary records, which the plan's §8 re-assesses as engine work
 * (windowing, layout, fonts, tooltips and cursors are engine logic, rules
 * 13/14), so their depth is worth measuring.
 *
 * Only seams the ledger still claims work for are worth measuring (`partial`,
 * `verified`, `ported`): a `done` hub file is host wiring and a `not-started`
 * record has no JS to compare. Seam depth is *informational* — those records
 * carry behaviour pinned at the host boundary, so a thin body may be a
 * delegation, not a gap. Only `port` records feed `depthPercent` in the ledger.
 *
 * @param {{files: Record<string, {status?: string, kind?: string, target?: string}>}} manifest
 * @param {{headers?: boolean, seams?: boolean}} options
 * @returns {[string, object][]} selected ledger entries
 */
export function selectTargets(manifest, options = {}) {
	const SEAM_STATUSES = new Set(["partial", "verified", "ported"]);
	return Object.entries(manifest?.files ?? {}).filter(
		([rel, rec]) =>
			rec.target &&
			(options.headers || !rel.endsWith(".h")) &&
			((rec.status === "partial" && rec.kind === "port") ||
				(options.seams === true && rec.kind === "seam" && SEAM_STATUSES.has(rec.status))),
	);
}

function main(argv) {
	const options = parseArgs(argv);
	if (!options) return;
	const manifest = loadManifest();
	if (options.check) {
		checkLedger(manifest);
		return;
	}
	let selected;
	// With no file and no `--all`, a report silently covers only ROUND_A_FILES —
	// a bare total then reads like the whole tree. Keep the selection, but say
	// so (a report is only as honest as its stated scope).
	let scope = null;
	if (options.files.length) selected = options.files.map((rel) => [rel, manifest.files[rel]]);
	else if (options.all) selected = selectTargets(manifest, options);
	else {
		selected = ROUND_A_FILES.map((rel) => [rel, manifest.files[rel]]);
		const audited = selectTargets(manifest, options).length;
		scope = `Round A default (${selected.length} of ${audited} audited files) — pass --all for every file`;
	}

	const missing = selected.filter(([, rec]) => !rec);
	if (missing.length) {
		for (const [rel] of missing) process.stderr.write(`port-depth: ${rel} is not a ledger file\n`);
		process.exitCode = 65;
		return;
	}
	const absent = selected.filter(([rel]) => !existsSync(join(ORACLE, rel)));
	if (absent.length) {
		for (const [rel] of absent) {
			process.stderr.write(`port-depth: oracle source missing for ${rel} (no _refs_ checkout?)\n`);
		}
		process.exitCode = 66;
		return;
	}

	if (options.fixBareCites) {
		if (selected.length !== 1) {
			process.stderr.write("port-depth: --fix-bare-cites takes exactly one upstream file\n");
			process.exitCode = 64;
			return;
		}
		const [rel, rec] = selected[0];
		const source = readFileSync(join(ORACLE, rel), "utf8");
		const { functions } = scanCppFunctions(source, rel);
		const targets = (rec.target ?? "").split("+").map((s) => s.trim());
		const scans = loadJsScans(targets);
		for (const scan of scans.values()) scan.upstreamFile = rel;
		const planned = planResolutions(functions, {
			rel,
			className: classNameFor(rel),
			targets,
			scans,
		});
		let total = 0;
		for (const [path, scan] of scans) {
			const edits = bareCiteEdits(scan, planned);
			if (!edits.length) continue;
			let text = scan.raw;
			for (let i = edits.length - 1; i >= 0; i--) {
				const e = edits[i];
				text = text.slice(0, e.offset) + e.text + text.slice(e.offset + e.length);
			}
			if (options.dryRun) {
				for (const e of edits) process.stdout.write(`  ${path}@${e.offset}: :NNN → ${e.text}\n`);
			} else {
				writeFileSync(join(ROOT, path), text);
			}
			total += edits.length;
			process.stdout.write(
				`port-depth: ${path}: ${options.dryRun ? "would name" : "named"} ${edits.length} bare cite(s)\n`,
			);
		}
		process.stdout.write(`port-depth: ${total} bare cite(s) attributed to ${basename(rel)}\n`);
		return;
	}
	if (options.citeOutside) {
		if (scope) process.stdout.write(`port-depth --cite-outside: scope: ${scope}\n`);
		let total = 0;
		for (const [rel, rec] of selected) {
			const { planned } = planForFile(rel, rec);
			const rows = citesOutsideSpan(planned, rel);
			total += rows.length;
			for (const row of rows) {
				process.stdout.write(`${rel}: ${row.name} (${row.span}) — ${row.js} cites ${row.cite}\n`);
			}
		}
		process.stdout.write(
			`port-depth --cite-outside: ${total} cite(s) outside their row's span in ${selected.length} file(s) (report only)\n`,
		);
		return;
	}
	const results = [];
	for (const [rel, rec] of selected) results.push(censusFile(rel, rec));

	if (options.json) {
		process.stdout.write(
			`${JSON.stringify({ generated: new Date().toISOString(), results }, null, 2)}\n`,
		);
	} else {
		printSummary(results);
	}

	if (options.out) {
		const dir = join(ROOT, options.out);
		mkdirSync(dir, { recursive: true });
		for (const census of results) {
			const stem = census.rel.replace(/[\\/]/g, "__").replace(/\.cpp$/, "");
			writeFileSync(join(dir, `${stem}.md`), renderFileReport(census));
		}
		writeFileSync(
			join(dir, "summary.json"),
			`${JSON.stringify(
				{
					generated: new Date().toISOString(),
					thresholds: THRESHOLDS,
					files: results.map((census) => ({
						rel: census.rel,
						kind: census.kind,
						target: census.target,
						fileLoc: census.fileLoc,
						functions: census.functions,
						depthPercent: census.depthPercent,
						flagged: census.rows.filter((r) => r.flags.length).length,
						unresolved: census.rows.filter(isUnresolved).length,
						placeholders: census.rows.filter((r) => r.placeholder).length,
					})),
				},
				null,
				2,
			)}\n`,
		);
		process.stdout.write(
			`port-depth: wrote ${results.length} report(s) + summary.json to ${options.out}\n`,
		);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main(process.argv.slice(2));
}
