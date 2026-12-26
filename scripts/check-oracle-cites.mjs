// SPDX-License-Identifier: GPL-2.0-or-later
// Oracle-cite freshness gate (AGENTS.md rule 1 + rule 10).
//
// Every ported behavior carries a `File.cpp:NNNN` citation, and a citation that no longer
// points at the code it names is worse than none: the next reader trusts it and re-derives the
// wrong law. Re-recording them by hand is what the audits keep finding stale (2026-12-03 row
// 16), so the mechanical part is checked here:
//
//   1. the cited ORACLE FILE exists (`core/**`, `plugins/**`, `GUIScripts/**` of the checkout);
//   2. the cited LINE RANGE fits inside that file (a range past EOF is always drift);
//   3. a NAMED cite (`GetEffectOrder (EffectQueue.cpp:2229–2241)`) lands on its definition — and
//      its START is that definition line, not 1–9 lines above it (wave-17 W17-S1-04: 83 such
//      early cites were invisible here while the gate still printed "no stale cites").
//
// It deliberately does NOT claim the cited lines say what the comment says — that needs a
// reader. It cannot run without the local oracle checkout (`_refs_/gemrb-master`, never
// shipped), so a checkout without it is SKIPPED (exit 0) with a notice, not failed.
//
// Usage: node --max-old-space-size=1024 scripts/check-oracle-cites.mjs [--root <path>]
//          [--list-names|--strict-names] [--suggest] [--only <path substring>]
//
//   --suggest  prints, under every drifted cite, the nearest lines that DO mention the name
//              in that oracle file — the settling pass (found-issues GUI-5) turns a 1000-row
//              backlog of hand greps into a review. Default output is unchanged.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { PORT_ROOTS } from "./port-roots.mjs";

// `docs/` is deliberately out of scope: it records history (audit reports and dated
// decision entries quote the ranges as they stood), and rewriting the past is worse than
// a stale quote in a log. Source and tests must be current.
const SCAN = [
	...PORT_ROOTS,
	"packages/engine/test",
	"packages/formats/test",
	"packages/host",
	"packages/scenarios",
	"apps",
	"tests/integration",
];
const EXTENSIONS = [".js", ".mjs", ".ts"];
// Build output and vendored trees carry copies of the same cites; they are regenerated.
const SKIP_DIRS = new Set(["dist", "node_modules", "_tmp_", "grb-tmp"]);
// `File.cpp:123`, `File.cpp:123–130`, `File.cpp:123-130,456`. Also accepts `.h`, `.py`, `.ids`.
const CITE = /\b([A-Za-z0-9_./-]+\.(?:cpp|h|py|mly|ids)):(\d+(?:[–-]\d+)?(?:,\d+(?:[–-]\d+)?)*)/g;

const args = process.argv.slice(2);
const onlyArg = args.indexOf("--only");
const ONLY = onlyArg >= 0 ? args[onlyArg + 1] : null;
if (onlyArg >= 0 && !ONLY) {
	console.error("check-oracle-cites: --only needs a path substring");
	process.exit(64);
}
const suggestArg = args.indexOf("--suggest");
const SUGGEST = suggestArg >= 0;
// W19-S1-03, coordinator decision (wave 19): a cite whose START lies strictly inside a declaration
// span is a sub-line pointer and is exempt (counted in the summary); the off-start family — a cite
// that starts before the declaration it names, or past it — is RECORDED against this ceiling so it
// cannot grow silently, and fails only above it. The 326 measured at this HEAD are to be driven
// down in *reading* batches: wave 18's 637-cite mechanical re-anchoring (r2199) produced the
// wrong-spans family this very wave filed as W19-S1-03, so a sweep is the wrong tool.
//
// The early direction carries its OWN, tighter ceiling (240 of the 326): the wave's fixable family
// is "starts in the symbol above", and a single total would let that class grow while the late
// class shrank and still pass. Both are named in every summary so neither number is quoted alone.
// The 86 late ones are a different shape — cites whose name sits on a later overload/table row than
// the span model picks — and are tracked under the total, not under the early ceiling.
// `--range-ceiling 0` holds the tree to the strict rule; lower a constant as a family is fixed.
//
// CO-3 CLOSED (r2206): the backlog is empty — 0 off-start, 0 early, 0 off-definition — so both
// ceilings are 0 and the strict rule is the default. Most of what closed it was the GATE, not the
// tree: a name list (`A/B`, `A, B`, `A and B`), several ranges for one block, a `GemRB.X` binding, a
// variable/member/`typedef struct` declaration, a name that only matched as a substring
// (`GetFirstSelectedPC(` for `PC`), and a name judged against the wrong one of its spans (another
// game's `GUIScripts/pst/` file, or an overload far away). The per-cite re-anchors are the smaller
// half, and every one of them now names a declaration the gate checks.
//
// CO-3 step 1 (r2205): a cite that lists several names for one range block —
// `Init/Update/RedrawStoreStealWindow (GUISTORE.py:537–630,1603–1641)` — is not a single-name span.
// The gate used to take the LAST name and measure it against the FIRST range, which is why 47 of the
// 324 looked displaced; a multi-name cite now counts as `multiNameCites` instead, printed in the
// summary so the exemption cannot hide a family. The ceilings moved 324 → 277 and 238 → 210.
const RANGE_CEILING_DEFAULT = 0;
const RANGE_BEFORE_CEILING_DEFAULT = 0;
let RANGE_LIST_LIMIT = 20;
// `--range-list-limit N` prints more of the backlog (CO-3 is worked in reading batches: the whole
// list has to be visible to plan one). 0 means "all".
const rangeListArg = args.indexOf("--range-list-limit");
if (rangeListArg >= 0) {
	const value = Number(args[rangeListArg + 1]);
	if (!Number.isInteger(value) || value < 0) {
		console.error("check-oracle-cites: --range-list-limit needs a non-negative integer");
		process.exit(64);
	}
	RANGE_LIST_LIMIT = value || Number.MAX_SAFE_INTEGER;
}
const rangeCeilingArg = args.indexOf("--range-ceiling");
let RANGE_CEILING = RANGE_CEILING_DEFAULT;
let RANGE_BEFORE_CEILING = RANGE_BEFORE_CEILING_DEFAULT;
if (rangeCeilingArg >= 0) {
	const value = Number(args[rangeCeilingArg + 1]);
	if (!Number.isInteger(value) || value < 0) {
		console.error("check-oracle-cites: --range-ceiling needs a non-negative integer");
		process.exit(64);
	}
	// One switch for both directions: `--range-ceiling 0` is the strict rule for the whole family.
	RANGE_CEILING = value;
	RANGE_BEFORE_CEILING = value;
}

const rootArg = args.indexOf("--root");
if (rootArg >= 0) {
	const value = args[rootArg + 1];
	if (!value) {
		console.error("check-oracle-cites: --root needs a path");
		process.exit(64);
	}
	process.chdir(resolve(value));
}

// Resolved AFTER `--root`: the flag names a checkout root, so its oracle is the one under it.
const oracleRoot = resolve("_refs_/gemrb-master/gemrb");
try {
	if (!statSync(oracleRoot).isDirectory()) throw new Error("not a directory");
} catch (error) {
	console.log(
		`check-oracle-cites: SKIPPED — no oracle checkout at ${relative(process.cwd(), oracleRoot) || oracleRoot} (${error.message}). ` +
			"The GemRB sources are local-only (AGENTS.md rule 2), so cite freshness is checked where they exist.",
	);
	process.exit(0);
}

/**
 * Index the oracle tree by every way a cite may name a file: the bare file name and every
 * trailing path suffix (`bg2/GUIINV.py`, `GUI/GUIAnimation.cpp`, full relative path). A name
 * can repeat (BG2 and PST both ship `GUIINV.py`), so each key keeps ALL candidates and a cite
 * is only stale when it is out of range in every one of them.
 */
function indexOracle(dir, root, out = new Map()) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			indexOracle(path, root, out);
		} else if (/\.(cpp|h|py|mly|ids)$/.test(entry.name)) {
			const text = readFileSync(path, "utf8").split("\n");
			const lines = text.length;
			const rel = relative(root, path).split("\\").join("/");
			const parts = rel.split("/");
			// Cites are written both as `core/Foo.cpp:12` and as `gemrb/core/Foo.cpp:12`
			// (a comment quoting the checkout path), so index every suffix with and without
			// the oracle directory's own name in front.
			const rootName = relative(oracleRoot, oracleRoot) || "gemrb";
			const keys = new Set();
			for (let i = 0; i < parts.length; i++) {
				const suffix = parts.slice(i).join("/");
				keys.add(suffix);
				keys.add(`${rootName}/${suffix}`);
			}
			for (const key of keys) {
				const list = out.get(key) ?? [];
				list.push({ path, lines, text });
				out.set(key, list);
			}
		}
	}
	return out;
}

function walk(dir, files = []) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!SKIP_DIRS.has(entry.name)) walk(path, files);
		} else if (EXTENSIONS.some((ext) => entry.name.endsWith(ext))) files.push(path);
	}
	return files;
}

const oracle = indexOracle(oracleRoot, oracleRoot);

/**
 * The nearest lines that mention `ident` in each oracle candidate for a cite — the drift
 * pointer `--suggest` prints. A drifted cite is usually a few dozen lines off (a stale
 * snapshot's numbering), so the closest occurrences are the function the comment meant.
 * Returns at most one entry per (file, line), nearest first.
 */
function nearestMentions(ident, candidates, start) {
	const seen = new Set();
	const hits = [];
	for (const candidate of candidates) {
		const rel = relative(oracleRoot, candidate.path).split("\\").join("/");
		for (let i = 0; i < candidate.text.length; i++) {
			if (!candidate.text[i].includes(ident)) continue;
			const line = i + 1;
			const key = `${rel}:${line}`;
			if (seen.has(key)) continue;
			seen.add(key);
			hits.push({ rel, line, text: candidate.text[i].trim(), distance: Math.abs(line - start) });
		}
	}
	hits.sort((a, b) => a.distance - b.distance || a.rel.localeCompare(b.rel) || a.line - b.line);
	return hits.slice(0, 3);
}

/** What the cite currently points at, so a drift row shows both ends (capped at two candidates). */
function citedLines(candidates, line) {
	const out = [];
	const seen = new Set();
	for (const candidate of candidates) {
		if (line > candidate.lines) continue;
		const rel = relative(oracleRoot, candidate.path).split("\\").join("/");
		const text = (candidate.text[line - 1] ?? "").trim();
		const key = `${rel}:${text}`;
		if (seen.has(key)) continue;
		seen.add(key);
		out.push({ rel, text });
		if (out.length === 2) break;
	}
	return out;
}
/**
 * The line spans of `ident`'s own definition in each oracle candidate, so a cite that points
 * at one branch INSIDE the named function is accepted (the stricter reading flagged every
 * precise sub-line pointer: three `HandleFlags` branches at `Interface.cpp:832–836,845–851,889–893`
 * are all inside `Interface::HandleFlags` at `:816–893`).
 *
 * A definition line is the first call-shaped token on its line — a return type may precede it
 * (`static PyObject* GemRB_Foo(`, `bool Interface::LoadEncoding()`) — with no `;` anywhere on it,
 * and it runs to the next `}` at column 0 (GemRB's function-body style). Macros are left out:
 * their span is a `\` continuation chain, not a brace block.
 */
function definitionSpans(ident, candidates) {
	const spans = [];
	for (const candidate of candidates) {
		// Python has no closing brace: a `def`/`class` block ends at the next non-blank line
		// indented no deeper than its own header (GUIScripts are indentation-scoped).
		if (candidate.path.endsWith(".py")) {
			const header = new RegExp(`^(\\s*)(?:def|class)\\s+${ident}\\s*[(:]`);
			for (let i = 0; i < candidate.text.length; i++) {
				const match = header.exec(candidate.text[i]);
				if (!match) continue;
				const indent = match[1].length;
				let end = i + 1;
				for (let j = i + 1; j < candidate.text.length; j++) {
					const line = candidate.text[j];
					if (!line.trim()) continue;
					const depth = line.length - line.trimStart().length;
					if (depth <= indent) break;
					end = j + 1;
				}
				spans.push({ start: i + 1, end, rel: candidate.path });
			}
			continue;
		}
		// A struct/class/union DECLARATION is a definition too. It has no `(` after the name, so
		// the call-shaped matcher below cannot see it and the type's *constructor* became "the
		// definition" — which is how a correct `Name (X.h:27–38)` span was reported as 6 lines
		// early while the struct starts at :27 (wave 18 W18-S2-03, W18-S3-04). The span runs to
		// the `};` that closes it.
		const typeHead = new RegExp(
			`^\\s*(?:typedef\\s+)?(?:struct|class|union)\\s+(?:GEM_EXPORT\\s+)?(?:\\w+\\s+)*${ident}\\s*(?:final\\s*)?[:{]`,
		);
		for (let i = 0; i < candidate.text.length; i++) {
			const line = candidate.text[i];
			const trimmedType = line.trimStart();
			if (trimmedType.startsWith("//") || trimmedType.startsWith("*")) continue;
			if (!typeHead.test(line)) continue;
			// A type's span starts at its DECLARATION. A doc comment above it is not the
			// declaration — citing one is exactly the drift W18-S2-04 filed (a `Name (X.h:N)`
			// that lands on the prose, the constructor or a field instead of the type).
			const start = i + 1;
			let end = i + 1;
			for (let j = i + 1; j < candidate.text.length; j++) {
				if (/^\};?$/u.test(candidate.text[j])) {
					end = j + 1;
					break;
				}
			}
			spans.push({ start, end, rel: candidate.path });
		}
		// CO-3 step 2a: a definition is a WHOLE-WORD match. `line.indexOf("PC(")` also fires on
		// `GetFirstSelectedPC(`, so a prose cite of `PC (Interface.cpp:3561)` resolved to every
		// function whose name merely ENDS in "PC" and was reported as 2 000+ lines late.
		const callHead = new RegExp(`(?<![A-Za-z0-9_])${ident}\\(`);
		// CO-3 step 2b: a variable or member declaration is a definition too —
		// `int EventFlag = EF_CONTROL;` (Interface.h:366) and
		// `static const char* DeathVarFormat = "SPRITE_IS_DEAD{}";` (Interface.cpp:169) are the
		// declarations their cites name, and the call-shaped matcher cannot see either. The head
		// must carry a TYPE token (so `EventFlag = 3;` inside a body is not a declaration) and no
		// `(`, `=`, `.` or `->`.
		const varHead = new RegExp(
			`^(?:\\s*)(?:static\\s+|const\\s+|constexpr\\s+|inline\\s+|extern\\s+|using\\s+)*` +
				`(?!return\\b|if\\b|else\\b|while\\b|for\\b|case\\b|goto\\b|throw\\b|delete\\b|new\\b|` +
				`switch\\b|do\\b|break\\b|continue\\b|sizeof\\b|assert\\b|static_assert\\b|typedef\\b)` +
				`[A-Za-z_][\\w:<>,\\s*&\\[\\]]*\\s+(?<![A-Za-z0-9_])${ident}\\b\\s*(?:=[^;]*)?;\\s*$`,
		);
		for (let i = 0; i < candidate.text.length; i++) {
			const line = candidate.text[i];
			// A COMMENT that names the function is not its definition — the W17-S1-04 sweep's
			// worst trap was `// Must precede Map::UpdateScripts() below`, which reads like a
			// signature to any matcher that only looks for `Name(`.
			const trimmed = line.trimStart();
			if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) continue;
			if (!line.includes(ident)) continue;
			const callAt = line.search(callHead);
			if (callAt < 0) {
				const decl = varHead.exec(line);
				if (decl && !decl[0].includes("("))
					spans.push({ start: i + 1, end: i + 1, rel: candidate.path });
				continue;
			}
			if (line.includes(";") || line.includes("**")) continue;
			const head = line.slice(0, callAt);
			if (head.includes("(")) continue; // an argument mentioning the name, not your signature
			if (line.includes("}")) {
				spans.push({ start: i + 1, end: i + 1, rel: candidate.path }); // an inline body, e.g. a header getter
				continue;
			}
			let end = null;
			for (let j = i + 1; j < candidate.text.length; j++) {
				if (candidate.text[j] === "}") {
					end = j + 1;
					break;
				}
			}
			if (end) spans.push({ start: i + 1, end, rel: candidate.path });
		}
	}
	return spans;
}

const problems = [];
const nameDrift = [];
const earlyDrift = [];
const rangeDrift = [];
let citeCount = 0;
let namedCount = 0;
let subLineCount = 0;
let multiNameCites = 0;
let multiRangeCites = 0;
// 3. A NAMED cite — `GetEffectOrder (EffectQueue.cpp:2229–2241)` — must START on the line its
//    name is defined on. W19-S1-03 tightened this: the old rule accepted any range that merely
//    CONTAINED the name (`mentions`) or lay inside the definition (`inside`, "a sub-line pointer
//    to one branch is more precise, not drift"), so nine `core/` cites that began in the previous
//    symbol passed the gate for four waves — `SetAt (LRUCache.h:55–82)` for a `void SetAt` at 71.
//    `mentions` now only CLASSIFIES a miss (it separates "starts in the previous symbol" from
//    "the name is nowhere near"); it never accepts one. A start strictly INSIDE a declaration span
//    is a sub-line pointer and stays legitimate — exempt, but counted in the summary so the
//    exemption cannot hide a family. A name the oracle file does not define has no span and is
//    still not judged. Range-only checking was wave-16 §11's blind spot (six EffectQueue cites,
//    four Table cites, three STO cites), which is why the plain `Identifier (File:range)` shape is
//    checked too.
const NAMED =
	/\b([A-Z][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)?) \(([A-Za-z0-9_./-]+\.(?:cpp|h|py)):([\d–-]+(?:,\s*[\d–-]+)*)[),;]/g;

for (const scan of SCAN) {
	let files;
	try {
		files = walk(scan);
	} catch {
		continue; // the app tree may not exist in every checkout
	}
	for (const file of files) {
		if (ONLY && !file.includes(ONLY)) continue;
		const text = readFileSync(file, "utf8");
		const lines = text.split("\n");
		for (let i = 0; i < lines.length; i++) {
			for (const match of lines[i].matchAll(NAMED)) {
				const [, fullName, name, rangeText] = match;
				// CO-3 step 2d: a cite may list SEVERAL ranges for one block
				// (`ReleaseFamiliar (InventoryCommon.py:524–528, 865–870)`). Which range the name
				// belongs to is prose, so the cite is counted, not measured against the first one.
				const rangeList = rangeText.split(",").map((part) => part.trim());
				const [startText, endText = startText] = rangeList[0].split(/[–-]/);
				const known = oracle.get(name);
				if (!known) continue; // reported by the file check below
				// CO-3 span model, step 1: a cite that lists several names for one range —
				// `Init/Update/RedrawStoreStealWindow (GUISTORE.py:537–630,1603–1641)` — is prose,
				// not a single-name span: the last name may legitimately sit in the *second* range
				// while the gate would measure it against the first. Only a cite whose name stands
				// alone is judged by the start line.
				// `A/B (…)` and `A / B (…)` are both name lists (`OptHelpText / OptBuddyLabel`);
				// only a single name of its own is judged by the start line.
				// `A/B`, `A / B`, `A, B`, `A and B` and `A + B` are all name lists for one range
				// block (`SpawnPtActivate, SpawnPtDeactivate and SpawnPtSpawn (Actions.cpp:6451–6483)`).
				if (/[A-Za-z0-9_]\s*(?:,|\+|\/|and)\s*$/.test(lines[i].slice(0, match.index))) {
					multiNameCites++;
					continue;
				}
				if (rangeList.length > 1) {
					multiRangeCites++;
					continue;
				}
				namedCount++;
				let ident = fullName.split("::").pop();
				// CO-3 step 2c: a `GemRB.X (GUIScript.cpp:N)` cite names the Python BINDING, whose
				// C function is `GemRB_X` (`GemRB_SetPlayerStat` at :6171, while `GameScript::`
				// `SetPlayerStat` — the same word — is defined at :5276). Resolving the bare name
				// measured the binding cite against the wrong function and reported ~900 lines of
				// drift that the tree does not have.
				if (/(?:^|[^A-Za-z0-9_])GemRB\.$/.test(lines[i].slice(0, match.index))) {
					ident = `GemRB_${ident}`;
				}
				const start = Number(startText);
				const end = Number(endText);
				const spans = definitionSpans(ident, known);
				// A capitalized word that is not defined in the oracle file (`SAV`, `INVALID`,
				// `GetWait` in Actions.cpp — a prose mention of another class's member) cannot be
				// judged against a definition: skip it instead of calling it drift.
				if (!spans.length) continue;
				// W17-S1-04: a cite displaced 1-9 lines EARLY still lands inside the right function
				// (or on the comment above it), so `mentions` accepts it — the family wave 16 left
				// invisible while `check-oracle-cites` reported "no stale cites". The start must BE
				// the definition line, not merely within nine lines of it.
				// A name may legitimately have several definitions (`#if defined(__arm__)` branches
				// in a header, overloads): a cite that starts on ANY of them is not early.
				const onDefinition = spans.some((s) => s.start === start);
				const early = onDefinition
					? undefined
					: spans.find((s) => start < s.start && s.start - start <= 9);
				if (early) {
					earlyDrift.push(
						`${file}:${i + 1} — ${fullName} (${name}:${start}) starts ${early.start - start} line(s) before its definition at ${early.start}`,
					);
					continue;
				}
				const mentions = known.some((c) =>
					c.text.slice(Math.max(0, start - 3), end).some((l) => l.includes(ident)),
				);
				// W19-S1-03, coordinator policy (wave 19): two shapes are told apart.
				//   · a cite that STARTS strictly inside a declaration span is a sub-line pointer to
				//     one branch of the ported function (`GetEffectOrder (EffectQueue.cpp:2235–2240)`)
				//     — deliberate, and more precise than the whole function: exempt, but counted so
				//     the exemption cannot hide a different family;
				//   · a cite that starts BEFORE its declaration and merely contains the name is the
				//     drift this row filed (`SetAt (LRUCache.h:55–82)` for a `void SetAt` at 71): it
				//     is recorded against RANGE_CEILING and reported, never silently accepted.
				// A name with no definition span is not judged (`if (!spans.length) continue` above).
				const insideSpan = onDefinition
					? undefined
					: spans.find((s) => start > s.start && start <= s.end);
				if (insideSpan) subLineCount++;
				if (!onDefinition && !insideSpan) {
					if (!mentions) {
						// the name is nowhere in the cited lines: the message below can carry --suggest hints
						if (SUGGEST) {
							const near = nearestMentions(ident, known, start);
							const cited = citedLines(known, start)
								.map((c) => `\n      · cited ${c.rel}:${start}  ${c.text.slice(0, 100)}`)
								.join("");
							const hints = near.length
								? near.map((h) => `\n      → ${h.rel}:${h.line}  ${h.text.slice(0, 100)}`).join("")
								: "\n      → the name appears nowhere in this file (wrong file or reworded)";
							nameDrift.push(
								`${file}:${i + 1} — ${fullName} not in ${name}:${start}–${end}${cited}${hints}`,
							);
						} else {
							nameDrift.push(`${file}:${i + 1} — ${fullName} not in ${name}:${start}–${end}`);
						}
						continue;
					}
					// CO-3 step 2e: judge against the span NEAREST the cited line, not the earliest.
					// A bare file name can match several oracle files (`PortraitWindow.py` exists
					// for BG2 and under `GUIScripts/pst/`), and a name can be overloaded: taking
					// the earliest span measured a BG2 cite against `pst/PortraitWindow.py:35`
					// (207 lines away) when the right declaration was 13 lines away.
					const span = spans.reduce((a, b) =>
						Math.abs(b.start - start) < Math.abs(a.start - start) ? b : a,
					);
					rangeDrift.push({
						at: `${file}:${i + 1}`,
						name: fullName,
						cite: `${name}:${start}–${end}`,
						kind: start < span.start ? "before" : "after",
						declared: span.start,
						delta: start - span.start,
						// `--drift-json` output: everything a reading batch needs to re-anchor the
						// cite without re-deriving the span model (CO-3).
						file: name,
						start,
						end,
						spans,
						line: lines[i],
					});
				}
			}
			for (const match of lines[i].matchAll(CITE)) {
				citeCount++;
				const [, name, ranges] = match;
				const known =
					name.startsWith("_blobs_") || name.startsWith("_refs_") ? null : oracle.get(name);
				if (!known) {
					problems.push(`${file}:${i + 1} — ${name} does not exist in the oracle tree`);
					continue;
				}
				for (const range of ranges.split(",")) {
					const [startText, endText = startText] = range.split(/[–-]/);
					const start = Number(startText);
					const end = Number(endText);
					const fits = known.some((candidate) => start >= 1 && end <= candidate.lines);
					if (!fits) {
						const sizes = known
							.map(
								(candidate) => `${relative(oracleRoot, candidate.path)} (${candidate.lines} lines)`,
							)
							.join(", ");
						problems.push(`${file}:${i + 1} — ${name}:${range} is outside ${sizes}`);
					}
				}
			}
		}
	}
}

console.log(
	`check-oracle-cites: ${citeCount} cite(s) in ${SCAN.join(" + ")}${ONLY ? ` (only ${ONLY})` : ""}`,
);
const rangeBefore = rangeDrift.filter((r) => r.kind === "before").length;
const rangeAfter = rangeDrift.length - rangeBefore;
// Both sides are named, and both numbers: measured / recorded ceiling (W19-S1-03 decision, wave 19).
// The early class prints against its own ceiling, so quoting one figure never hides the other.
console.log(
	`check-oracle-cites: ${namedCount} named cite(s), ${nameDrift.length} off their definition, ` +
		`${rangeDrift.length}/${RANGE_CEILING} start off their declaration ` +
		`(${rangeBefore}/${RANGE_BEFORE_CEILING} before it, ${rangeAfter} after it), ` +
		`${subLineCount} point inside one (exempt sub-line pointers), ` +
		`${multiNameCites} name a list, ${multiRangeCites} list several ranges ` +
		`(neither judged against one range)`,
);
const driftJsonArg = args.indexOf("--drift-json");
if (driftJsonArg >= 0) {
	console.log(JSON.stringify(rangeDrift, null, 1));
}
if (nameDrift.length) for (const drift of nameDrift) console.error(`  ${drift}`);
if (rangeDrift.length) {
	for (const drift of rangeDrift.slice(0, RANGE_LIST_LIMIT))
		console.error(
			`  ${drift.at} — ${drift.name} (${drift.cite}) starts ${Math.abs(drift.delta)} line(s) ` +
				`${drift.kind} its declaration at ${drift.declared}`,
		);
	if (rangeDrift.length > RANGE_LIST_LIMIT)
		console.error(
			`  … ${rangeDrift.length - RANGE_LIST_LIMIT} more not listed (limit ${RANGE_LIST_LIMIT})`,
		);
}
if (earlyDrift.length) {
	for (const drift of earlyDrift) console.error(`  ${drift}`);
	console.error(
		`check-oracle-cites: ${earlyDrift.length} named cite(s) displaced 1-9 lines early (W17-S1-04)`,
	);
	process.exit(1);
}
// Strict by default since r2199: the tree is at 0, so any new drift is a regression, not a
// backlog (`--list-names` still just lists; `--strict-names` is kept as the old spelling).
if (nameDrift.length) {
	console.error(`check-oracle-cites: ${nameDrift.length} named cite(s) off their function`);
	process.exit(1);
}
if (rangeDrift.length > RANGE_CEILING || rangeBefore > RANGE_BEFORE_CEILING) {
	const which =
		rangeBefore > RANGE_BEFORE_CEILING
			? `${rangeBefore} named cite(s) start before their declaration span — above the ` +
				`recorded ceiling ${RANGE_BEFORE_CEILING} (the early class; ` +
				`${rangeDrift.length}/${RANGE_CEILING} off-start in total)`
			: `${rangeDrift.length} named cite(s) start off their declaration span — above the ` +
				`recorded ceiling ${RANGE_CEILING} (${rangeBefore} before it)`;
	console.error(
		`check-oracle-cites: ${which} (W19-S1-03). Re-anchor the cite, or raise the ceiling ` +
			"deliberately in the same commit and record why.",
	);
	process.exit(1);
}
if (problems.length) {
	for (const problem of problems) console.error(`  ${problem}`);
	console.error(`check-oracle-cites: ${problems.length} stale cite(s)`);
	process.exit(1);
}
console.log("check-oracle-cites: no stale cites");
