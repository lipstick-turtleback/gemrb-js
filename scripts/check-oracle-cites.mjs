// SPDX-License-Identifier: GPL-2.0-or-later
// Oracle-cite freshness gate (AGENTS.md rule 1 + rule 10).
//
// Every ported behavior carries a `File.cpp:NNNN` citation, and a citation that no longer
// points at the code it names is worse than none: the next reader trusts it and re-derives the
// wrong law. Re-recording them by hand is what the audits keep finding stale (2026-12-03 row
// 16), so the mechanical part is checked here:
//
//   1. the cited ORACLE FILE exists (`core/**`, `plugins/**`, `GUIScripts/**` of the checkout);
//   2. the cited LINE RANGE fits inside that file (a range past EOF is always drift).
//
// It deliberately does NOT claim the cited lines say what the comment says — that needs a
// reader. It cannot run without the local oracle checkout (`_blobs_/gemrb-master`, never
// shipped), so a checkout without it is SKIPPED (exit 0) with a notice, not failed.
//
// Usage: node --max-old-space-size=1024 scripts/check-oracle-cites.mjs [--root <path>]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ORACLE = resolve("_blobs_/gemrb-master/gemrb");
// `docs/` is deliberately out of scope: it records history (audit reports and dated
// decision entries quote the ranges as they stood), and rewriting the past is worse than
// a stale quote in a log. Source and tests must be current.
const SCAN = ["packages/engine/src", "packages/engine/test", "apps"];
const EXTENSIONS = [".js", ".mjs", ".ts"];
// Build output and vendored trees carry copies of the same cites; they are regenerated.
const SKIP_DIRS = new Set(["dist", "node_modules", "_archive_", "grb-tmp"]);
// `File.cpp:123`, `File.cpp:123–130`, `File.cpp:123-130,456`. Also accepts `.h`, `.py`, `.ids`.
const CITE = /\b([A-Za-z0-9_./-]+\.(?:cpp|h|py|mly|ids)):(\d+(?:[–-]\d+)?(?:,\d+(?:[–-]\d+)?)*)/g;

const args = process.argv.slice(2);
const rootArg = args.indexOf("--root");
if (rootArg >= 0) {
	const value = args[rootArg + 1];
	if (!value) {
		console.error("check-oracle-cites: --root needs a path");
		process.exit(64);
	}
	process.chdir(resolve(value));
}

const oracleRoot = ORACLE;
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
const problems = [];
const nameDrift = [];
let citeCount = 0;
let namedCount = 0;
// 3. A NAMED cite — `GetEffectOrder (EffectQueue.cpp:2229–2241)` — must land on lines that
//    mention the name. Range-only checking let a cite drift onto a neighbouring function
//    and still pass (wave-16 §11: six EffectQueue cites, four Table cites, three STO cites).
//    Only the plain `Identifier (File:range)` shape is checked, and the window is the range
//    plus two lines above it (a signature split over lines, a doc comment's own line).
const NAMED =
	/\b([A-Z][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)?) \(([A-Za-z0-9_./-]+\.(?:cpp|h|py)):(\d+)(?:[–-](\d+))?[),;]/g;
const STRICT_NAMES = process.argv.includes("--strict-names");

for (const scan of SCAN) {
	let files;
	try {
		files = walk(scan);
	} catch {
		continue; // the app tree may not exist in every checkout
	}
	for (const file of files) {
		const text = readFileSync(file, "utf8");
		const lines = text.split("\n");
		for (let i = 0; i < lines.length; i++) {
			for (const match of lines[i].matchAll(NAMED)) {
				const [, fullName, name, startText, endText = startText] = match;
				const known = oracle.get(name);
				if (!known) continue; // reported by the file check below
				namedCount++;
				const ident = fullName.split("::").pop();
				const start = Number(startText);
				const end = Number(endText);
				const mentions = known.some((c) =>
					c.text.slice(Math.max(0, start - 3), end).some((l) => l.includes(ident)),
				);
				if (!mentions)
					nameDrift.push(`${file}:${i + 1} — ${fullName} not in ${name}:${start}–${end}`);
			}
			for (const match of lines[i].matchAll(CITE)) {
				citeCount++;
				const [, name, ranges] = match;
				const known = name.startsWith("_blobs_") ? null : oracle.get(name);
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

console.log(`check-oracle-cites: ${citeCount} cite(s) in ${SCAN.join(" + ")}`);
console.log(
	`check-oracle-cites: ${namedCount} named cite(s), ${nameDrift.length} whose range never mentions the name` +
		(STRICT_NAMES ? "" : " (report only; --strict-names fails on them)"),
);
if (nameDrift.length && (STRICT_NAMES || process.argv.includes("--list-names")))
	for (const drift of nameDrift) console.error(`  ${drift}`);
if (STRICT_NAMES && nameDrift.length) {
	console.error(`check-oracle-cites: ${nameDrift.length} named cite(s) off their function`);
	process.exit(1);
}
if (problems.length) {
	for (const problem of problems) console.error(`  ${problem}`);
	console.error(`check-oracle-cites: ${problems.length} stale cite(s)`);
	process.exit(1);
}
console.log("check-oracle-cites: no stale cites");
