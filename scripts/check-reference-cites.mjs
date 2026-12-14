#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Reference-cite guard: the specs cite three authorities besides GemRB —
// NearInfinity (`NearInfinity: src/org/infinity/…`), WeiDU (`WeiDU: src/cre.ml`)
// and IESDP (page names such as `cre_v2.2.htm`). `check-spec-cites.mjs` indexes
// the oracle and the port only, so every one of those cites went unchecked until
// wave 39, and the same three blobs have been local all along (now under `_refs_`).
//
// Measured in wave 39 (111 references across the live specs): one defect, a span
// five lines past the end of an IESDP page (`are_v1.htm:2473–2570` in a 2 565-line
// file, `rest-encounters.md:41`). That is the same past-EOF shape the oracle gate
// catches, which is why this one may not stay unguarded.
//
// What counts as resolved:
//   · a **file** the cite can denote, whose spans (if any) satisfy
//     `1 ≤ start ≤ end ≤ lineCount` — a path with several packages carrying the
//     same basename resolves when **any** candidate satisfies every span;
//   · a **directory** the cite can denote (`resource/cre`, `scripting/`,
//     `files/2da/`), for the routing table in `reference-sources.md`;
//   · a **brace list** (`resource/key/{Keyfile,BIFFReader}.java`,
//     `graphics/{Bam,Plt}…java`) — each alternative is its own cite;
//   · a **name pattern** (`OpcodeNNN.java`), where `NNN` is a wildcard over one
//     run of digits;
//   · a **span list** (`TohResource.java:60–104,168–186`, `KeyFile.java:97,600`) is
//     several spans, all of which must fit.
//
// The blobs are local-only and gitignored (AGENTS.md rule 2), so an absent root is a
// **skip with a log line** — never a pass, never a failure: a fresh checkout has no
// `_refs_` at all and must still be green. A cite naming an absent root is reported
// as unchecked, never as clean.
//
// Bounds (rule 21): one pass per spec file, one basename index and one directory list
// per blob built once and reused, `node_modules`/`.git` pruned, one recursion.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { lineCount } from "./line-count.mjs";

const ROOT = join(import.meta.dirname, "..");

/** The live specs read as law, plus the root guides. Mirrors `check-spec-cites.mjs`. */
export const SCAN = [
	"docs/engine/mechanics",
	"docs/engine/verification",
	"docs/engine/plans",
	"docs/engine/overview.md",
	"docs/engine/parity-recheck-plan.md",
	"docs/engine/platform-interface.md",
	"docs/engine/reference-sources.md",
	"docs/engine/README.md",
	"docs/README.md",
];

/** The three authorities and the blob each one lives in. */
export const SOURCES = [
	{ label: "NearInfinity", root: "_refs_/NearInfinity-devel" },
	{ label: "WeiDU", root: "_refs_/weidu-devel" },
	{ label: "IESDP", root: "_refs_/iesdp-master" },
];

/**
 * Every Markdown file under the scan list, `archive/` excluded: those pages record
 * history in the tense it happened, and rewriting a quoted number is forbidden.
 * @param {string} [root] repository root
 * @returns {string[]} absolute paths
 */
export function specFiles(root = ROOT) {
	const files = [];
	const add = (path) => {
		if (!existsSync(path)) return;
		if (!statSync(path).isDirectory()) {
			if (path.endsWith(".md")) files.push(path);
			return;
		}
		for (const name of readdirSync(path)) {
			if (name === "archive" || name === ".git" || name === "node_modules") continue;
			add(join(path, name));
		}
	};
	for (const entry of SCAN) add(resolve(root, entry));
	return files.sort();
}

/**
 * Index a blob: basenames for files, path suffixes for directories.
 * @param {string} root absolute path of the blob
 * @returns {{ files: Map<string, string[]>, dirs: string[] }} the index
 */
export function indexBlob(root) {
	const files = new Map();
	const dirs = [];
	const walk = (dir) => {
		dirs.push(dir.replaceAll("\\", "/"));
		for (const name of readdirSync(dir)) {
			if (name === ".git" || name === "node_modules" || name === "bower_components") continue;
			const path = join(dir, name);
			let stats;
			try {
				stats = statSync(path);
			} catch (error) {
				// A dangling symlink or a permission gap: log it (rule 12) and keep walking.
				console.error(`check-reference-cites: cannot stat ${path}: ${error?.message ?? error}`);
				continue;
			}
			if (stats.isDirectory()) walk(path);
			else files.set(name, [...(files.get(name) ?? []), path]);
		}
	};
	walk(root);
	return { files, dirs };
}

/** A cite is checkable only when its last segment looks like a file: `ChuResource.initData` is a method. */
const EXT = /\.(?:java|ml|mly|tpa|tp2|htm|html|yml|yaml|2da|ids|bcs|py|cpp|h|js|mjs)$/u;

/**
 * Is this citation a path we can check, or a method/prose token in backticks?
 * `NearInfinity `ChuResource.initData`` names a method; `NearInfinity `resource/cre``
 * names a directory.
 * @param {string} path a cite path
 * @returns {boolean} true when the blob can be asked about it
 */
export function isPathLike(path) {
	if (path.includes("/")) return EXT.test(path) || !path.includes(".");
	return EXT.test(path) || /^[\w.{}*,-]+\.?(?:htm|html)$/u.test(path) || !path.includes(".");
}

/** A trailing span list: `:60–104,168–186`, `:97,600`, `:419–422`. */
const SPAN_LIST = /:(\d(?:[\d,–-]*\d)?)$/;

/**
 * Split a cite into its path and its spans.
 * @param {string} cite `src/org/…/TohResource.java:60–104,168–186`
 * @returns {{ path: string, spans: { start: number, end: number }[] }} parsed cite
 */
export function parseCite(cite) {
	const match = SPAN_LIST.exec(cite);
	if (!match) return { path: cite.trim(), spans: [] };
	const spans = [];
	for (const part of match[1].split(",")) {
		const [from, to] = part.split(/[–-]/u);
		const start = Number(from);
		const end = Number(to ?? from);
		if (!Number.isInteger(start) || !Number.isInteger(end)) continue;
		spans.push({ start, end });
	}
	return { path: cite.slice(0, match.index).trim(), spans };
}

/**
 * Expand one brace group: `a/{x,y}.java` → `a/x.java`, `a/y.java`. Recursive, so a
 * cite with two groups expands to the product; a malformed group is left as it is.
 * @param {string} path a cite path
 * @returns {string[]} concrete alternatives
 */
export function expandBraces(path) {
	const open = path.indexOf("{");
	if (open === -1) return [path];
	const close = path.indexOf("}", open);
	if (close === -1) return [path];
	const head = path.slice(0, open);
	const tail = path.slice(close + 1);
	const out = [];
	for (const option of path.slice(open + 1, close).split(",")) {
		for (const rest of expandBraces(`${head}${option.trim()}${tail}`)) out.push(rest);
	}
	return out;
}

/**
 * Is this cite a directory reference? A trailing `/`, or a path whose last segment
 * has no extension and which names a directory in the blob.
 * @param {string} path a cite path
 * @param {string[]} dirs the blob's absolute directory paths
 * @returns {boolean} true when a directory with that suffix exists
 */
export function isDirectory(path, dirs) {
	const clean = path.replace(/\/+$/u, "");
	if (!clean) return false;
	const suffix = `/${clean}`;
	return dirs.some((dir) => dir.replaceAll("\\", "/").endsWith(suffix));
}

/**
 * A cite path with `NNN` (a run of digits) or `*` (anything but a separator) as a
 * regular expression over a blob-relative absolute path.
 * @param {string} path a cite path
 * @returns {RegExp} matcher anchored at the path end
 */
export function globToRegex(path) {
	// Substituting first and escaping after would escape the markers, so the wildcards
	// become sentinels, the literal text is escaped, and the sentinels are translated last.
	const escaped = path
		.replaceAll("NNN", "\u0001")
		.replaceAll("*", "\u0002")
		.split("/")
		.map((segment) => segment.replace(/[.+?^${}()|[\]\\]/gu, "\\$&"))
		.join("/")
		.replaceAll("\u0001", "\\d+")
		.replaceAll("\u0002", "[^/]*");
	return new RegExp(`/${escaped}$`, "u");
}

/**
 * Does one concrete cite path (no braces left) resolve?
 * @param {string} path a cite path without braces
 * @param {{ start: number, end: number }[]} spans spans that must fit a file
 * @param {{ files: Map<string, string[]>, dirs: string[] }} index the blob index
 * @returns {boolean} true when the file or directory it denotes exists
 */
export function resolvesPath(path, spans, index) {
	if (!spans.length && isDirectory(path, index.dirs)) return true;
	let candidates;
	if (path.includes("NNN") || path.includes("*")) {
		// A name pattern: `OpcodeNNN.java` is the numbered opcode classes, `_data/actions/*.yml`
		// the whole directory. Match the full path, so the directory part has to be right too.
		const pattern = globToRegex(path);
		candidates = [...index.files.values()]
			.flat()
			.filter((candidate) => pattern.test(candidate.replaceAll("\\", "/")));
	} else {
		candidates = index.files.get(basename(path)) ?? [];
		if (path.includes("/")) {
			const suffix = `/${path}`;
			candidates = candidates.filter((candidate) =>
				candidate.replaceAll("\\", "/").endsWith(suffix),
			);
		}
	}
	for (const candidate of candidates) {
		if (!spans.length) return true;
		let text;
		try {
			text = readFileSync(candidate, "utf8");
		} catch (error) {
			console.error(`check-reference-cites: cannot read ${candidate}: ${error?.message ?? error}`);
			continue;
		}
		const lines = lineCount(text);
		if (spans.every(({ start, end }) => start >= 1 && end >= start && end <= lines)) return true;
	}
	return false;
}

/**
 * Does a cite resolve in one blob?
 * @param {{ path: string, spans: { start: number, end: number }[] }} cite parsed cite
 * @param {{ files: Map<string, string[]>, dirs: string[] }} index the blob index
 * @returns {boolean} true when any concrete alternative resolves
 */
export function resolves(cite, index) {
	return expandBraces(cite.path).some((path) => resolvesPath(path, cite.spans, index));
}

/**
 * Every `Label: `path`` citation in one text, with its line number.
 * @param {string} text Markdown source
 * @param {string} labels alternation of the source labels
 * @returns {{ label: string, cite: string, line: number }[]} citations
 */
export function citations(text, labels) {
	const re = new RegExp(`\\b(${labels})\\b:?\\s*\`([^\`]+)\``, "gu");
	const out = [];
	for (const match of text.matchAll(re)) {
		out.push({
			label: match[1],
			cite: match[2].trim(),
			line: text.slice(0, match.index).split("\n").length,
		});
	}
	return out;
}

/** Main: one index per present blob, one pass over the specs, a report. */
function main() {
	const labels = SOURCES.map((source) => source.label).join("|");
	const indexes = new Map();
	let skipped = 0;
	for (const source of SOURCES) {
		const root = resolve(ROOT, source.root);
		if (!existsSync(root)) {
			console.error(
				`check-reference-cites: ${source.label} blob absent (${source.root}) — its cites are unchecked`,
			);
			skipped++;
			continue;
		}
		indexes.set(source.label, indexBlob(root));
	}
	if (!indexes.size) {
		console.log("check-reference-cites: no reference blob present, nothing checked");
		return 0;
	}
	let checked = 0;
	const problems = [];
	const files = specFiles();
	for (const file of files) {
		const text = readFileSync(file, "utf8");
		for (const { label, cite, line } of citations(text, labels)) {
			const index = indexes.get(label);
			if (!index) continue; // that blob is absent; the skip is already logged
			if (!isPathLike(parseCite(cite).path)) continue; // a method or a symbol, not a path
			checked++;
			if (!resolves(parseCite(cite), index)) {
				problems.push({ file: relative(ROOT, file), line, label, cite });
			}
		}
	}
	for (const problem of problems) {
		const source = SOURCES.find((entry) => entry.label === problem.label);
		console.error(
			`  ${problem.file}:${problem.line}: ${problem.label} \`${problem.cite}\` does not resolve in ${source?.root}`,
		);
	}
	console.log(
		`check-reference-cites: ${checked} cite(s) in ${files.length} spec files, ${problems.length} unresolvable${skipped ? `, ${skipped} source(s) skipped` : ""}`,
	);
	return problems.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
	process.exitCode = main();
}
