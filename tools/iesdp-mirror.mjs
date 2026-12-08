#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
import { execFileSync } from "node:child_process";
/**
 * Mirror the IESDP (Infinity Engine Structures Description Project) into the local-only
 * `_blobs_/iesdp-master/` reference tree as a grep-friendly plain-text corpus.
 *
 *   node tools/iesdp-mirror.mjs [path/to/iesdp-gh-pages.zip]
 *
 * Without an argument the gh-pages archive is downloaded from GitHub.
 * Every .htm becomes a .txt (tags stripped, structure kept) under the same
 * relative path; pages we port formats against additionally keep their raw
 * HTML and a `.tables.txt` projection of their tables (Offset|Size|Desc).
 *
 * The corpus is THIRD-PARTY BYTES, so it goes under `_blobs_/` (gitignored, local only —
 * AGENTS.md rule 2); r1693 (W10-SVC-16) moved the output out of `docs/refs/iesdp/`, a tree the
 * docs policy removed on purpose. This script is the only thing that ever wrote there.
 *
 * License: IESDP content is © the IESDP team, all rights reserved — local
 * interoperability reference only, do not redistribute.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ZIP_URL = "https://github.com/gibberlings3/iesdp/archive/gh-pages.zip";
const OUT = "_blobs_/iesdp-master";
if (!OUT.startsWith("_blobs_/")) {
	// rule 12 + rule 2: refuse loudly rather than ship third-party bytes into a tracked tree.
	throw new Error(`iesdp-mirror: refusing to write the IESDP corpus outside _blobs_/ (got ${OUT})`);
}
const SKIP_DIRS = new Set(["css", "images", "downloads"]);
const RAW_PAGES = [
	"file_formats/ie_formats/cre_v1.htm",
	"file_formats/ie_formats/eff_v1.htm",
	"file_formats/ie_formats/eff_v2.htm",
	"file_formats/ie_formats/itm_v1.htm",
	"file_formats/ie_formats/spl_v1.htm",
	"file_formats/ie_formats/are_v1.htm",
	"file_formats/ie_formats/bcs.htm",
	"file_formats/ie_formats/dlg_v1.htm",
	"file_formats/ie_formats/sav_v1.htm",
	"opcodes/bgee.htm",
];

const decodeEntities = (s) =>
	s
		.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
		.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
		.replace(/&nbsp;/g, " ")
		.replace(/&longrightarrow;|&rarr;/g, "->")
		.replace(/&larr;/g, "<-")
		.replace(/&ge;/g, ">=")
		.replace(/&le;/g, "<=")
		.replace(/&mdash;/g, "--")
		.replace(/&ndash;/g, "-")
		.replace(/&quot;/g, '"')
		.replace(/&apos;|&#39;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&amp;/g, "&");

const stripTags = (s) =>
	decodeEntities(
		s
			.replace(/<script[\s\S]*?<\/script>/gi, "")
			.replace(/<style[\s\S]*?<\/style>/gi, "")
			.replace(/<br\s*\/?>/gi, "\n")
			.replace(/<\/(p|li|tr|h[1-6]|div|dt|dd)>/gi, "\n")
			.replace(/<[^>]+>/g, " "),
	).replace(/[ \t]+/g, " ");

const toText = (html) =>
	`${stripTags(html)
		.replace(/\n\s*\n+/g, "\n")
		.trim()}\n`;

const tableRows = (html) => {
	const out = [];
	for (const row of html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? []) {
		const cells = row.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? [];
		const line = cells
			.map((c) => stripTags(c).replace(/\n/g, " ").trim())
			.join(" | ")
			.trim();
		if (line) out.push(line);
	}
	return `${out.join("\n")}\n`;
};

const main = async () => {
	let zip = process.argv[2];
	if (!zip) {
		zip = ".tmp/iesdp-gh-pages.zip";
		fs.mkdirSync(".tmp", { recursive: true });
		if (!fs.existsSync(zip)) {
			console.log("downloading", ZIP_URL);
			execFileSync("curl", ["-sL", "--max-time", "180", "-o", zip, ZIP_URL]);
		}
	}
	const sha = createHash("sha256").update(fs.readFileSync(zip)).digest("hex");
	const tmp = ".tmp/iesdp-mirror-extract";
	fs.rmSync(tmp, { recursive: true, force: true });
	execFileSync("unzip", ["-q", zip, "-d", tmp]);
	const root = fs.readdirSync(tmp).find((d) => d.startsWith("iesdp-"));
	let nTxt = 0;
	let nRaw = 0;

	const walk = (srcDir, relDir) => {
		for (const name of fs.readdirSync(srcDir)) {
			const src = path.join(srcDir, name);
			const rel = relDir ? `${relDir}/${name}` : name;
			if (fs.statSync(src).isDirectory()) {
				if (!SKIP_DIRS.has(name)) walk(src, rel);
				continue;
			}
			if (!/\.x?html?$/i.test(name)) continue;
			const html = fs.readFileSync(src, "utf8").replace(/\r\n/g, "\n");
			const base = rel.replace(/\.x?html?$/i, "");
			fs.mkdirSync(path.join(OUT, path.dirname(base)), { recursive: true });
			fs.writeFileSync(`${OUT}/${base}.txt`, toText(html));
			nTxt++;
			if (RAW_PAGES.includes(rel)) {
				fs.writeFileSync(`${OUT}/${base}.htm`, html);
				const tables = tableRows(html);
				if (tables.trim()) fs.writeFileSync(`${OUT}/${base}.tables.txt`, tables);
				if (rel === "opcodes/bgee.htm") {
					const idx = [...toText(html).matchAll(/^#(\d+) (.+)$/gm)].map(
						(m) => `#${m[1]} ${m[2].trim()}`,
					);
					fs.writeFileSync(`${OUT}/opcodes/bgee.index.txt`, `${idx.join("\n")}\n`);
				}
				nRaw++;
			}
		}
	};
	fs.rmSync(OUT, { recursive: true, force: true });
	walk(path.join(tmp, root), "");
	console.log(
		`wrote ${nTxt} text pages + ${nRaw} raw HTML (${RAW_PAGES.length} requested) -> ${OUT}/`,
	);
	console.log(`archive sha256: ${sha}`);
};

main();
