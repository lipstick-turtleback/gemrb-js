// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Regenerate `packages/engine/src/data/unhardcoded/iwdee-patch.js`: the four files of the
 * IWD:EE profile that are not plain upstream copies (decisions.md r2275).
 *
 * GemRB ships no `unhardcoded/iwdee/` (GUIScript.cpp:13220–13221: "iwdee might need a
 * different approach"). The port builds the profile the way upstream built `bgee` from
 * `bg1` + `bg2ee`: bg2ee wins every overlapping file, the classic game's own files fill in
 * the rest, and only these four are adapted:
 *
 * - `gemrb.ini` — bg2ee's (upstream's bgee/gemrb.ini is bg2ee's with only WindowTitle
 *   changed), with WindowTitle and `SpawnIni = 1`: IWD:EE ships 22 area spawn INIs
 *   (AR2100.ini, …) and BG2:EE none, so without it those areas spawn nothing.
 * - `clskills.2da` — bgee's verbatim (EE columns, start XP 0, no ToB STARTXP2).
 * - `strings.2da`, `gender.2da` — bg2ee's rows with every strref moved onto IWD:EE's own
 *   dialog.tlk: classic iwd's number when its text matches, else the bg2ee number when
 *   IWD:EE carries the same text there, else the first IWD:EE entry with that exact text,
 *   else iwd's number (IWD's own wording for the same message), else -1.
 *
 * Needs the local upstream checkout and both EE installs (never committed, AGENTS.md rule 2);
 * only strref numbers derived from them are written. Run from the repo root:
 *
 *   node scripts/vendor-iwdee.mjs [--gemrb DIR] [--bg2ee DIR] [--iwdee DIR]
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : fallback;
};
const U = join(opt("gemrb", "_refs_/gemrb-master/gemrb"), "unhardcoded");
const BG2EE_TLK = join(
	opt("bg2ee", gameFolder("Baldur's Gate II Enhanced Edition")),
	"lang/en_US/dialog.tlk",
);
const IWDEE_TLK = join(
	opt("iwdee", gameFolder("Icewind Dale Enhanced Edition")),
	"lang/en_US/dialog.tlk",
);
const OUT = "packages/engine/src/data/unhardcoded/iwdee-patch.js";

/** TLK V1 reader: 18-byte header, 26-byte entries (TLKImporter.cpp). */
function readTlk(path) {
	const b = readFileSync(path);
	const dv = new DataView(b.buffer, b.byteOffset, b.length);
	const count = dv.getUint32(10, true);
	const base = dv.getUint32(14, true);
	const dec = new TextDecoder("utf-8");
	const text = (i) => {
		if (!Number.isInteger(i) || i < 0 || i >= count) return null;
		const e = 18 + i * 26;
		const off = dv.getUint32(e + 18, true);
		const len = dv.getUint32(e + 22, true);
		return dec.decode(b.subarray(base + off, base + off + len));
	};
	const first = new Map();
	// bound: count entries, read from the header
	for (let i = 0; i < count; i++) {
		const t = text(i);
		if (t && !first.has(t)) first.set(t, i);
	}
	return { count, text, first };
}

const ee = readTlk(BG2EE_TLK);
const iwd = readTlk(IWDEE_TLK);
const report = { iwdNumber: 0, sameNumber: 0, byText: 0, iwdWording: [], none: [] };

function remapStrref(eeRef, iwdRef, label) {
	if (eeRef < 0) return eeRef;
	const want = ee.text(eeRef);
	if (iwdRef != null && iwdRef >= 0 && iwd.text(iwdRef) === want) {
		report.iwdNumber++;
		return iwdRef;
	}
	if (iwd.text(eeRef) === want) {
		report.sameNumber++;
		return eeRef;
	}
	if (want && iwd.first.has(want)) {
		report.byText++;
		return iwd.first.get(want);
	}
	if (iwdRef != null && iwdRef >= 0 && iwdRef < iwd.count) {
		report.iwdWording.push(`${label} ${eeRef}→${iwdRef}`);
		return iwdRef;
	}
	report.none.push(`${label} ${eeRef}→-1`);
	return -1;
}

/** bg2ee's table with the strref columns remapped; iwd rows looked up by name (and the
 * bg2ee `PRO_x` rows by iwd's `PROTAGONIST_x` spelling). */
function remapTable(file, columns) {
	const lines = readFileSync(join(U, "bg2ee", file), "utf8").split(/\r?\n/);
	const iwdRows = new Map(
		readFileSync(join(U, "iwd", file), "utf8")
			.split(/\r?\n/)
			.slice(3)
			.map((l) => l.trim().split(/\s+/))
			.filter((r) => r[0])
			.map((r) => [r[0], r]),
	);
	return lines
		.map((line, n) => {
			if (n < 3 || !line.trim()) return line;
			const row = line.trim().split(/\s+/);
			const name = row[0];
			const iwdRow = iwdRows.get(name) ?? iwdRows.get(name.replace(/^PRO_/, "PROTAGONIST_"));
			for (const c of columns) {
				row[c] = String(
					remapStrref(Number(row[c]), iwdRow ? Number(iwdRow[c]) : null, `${file}:${name}`),
				);
			}
			return row.join("\t");
		})
		.join("\n");
}

function patchIni(text) {
	const set = (src, key, value) => {
		const re = new RegExp(`^${key} = .*$`, "m");
		if (!re.test(src)) throw new Error(`bg2ee gemrb.ini has no ${key} line`);
		return src.replace(re, `${key} = ${value}`);
	};
	return set(set(text, "WindowTitle", "Icewind Dale EE"), "SpawnIni", "1");
}

const files = {
	"clskills.2da": readFileSync(join(U, "bgee", "clskills.2da"), "utf8"),
	"gemrb.ini": patchIni(readFileSync(join(U, "bg2ee", "gemrb.ini"), "utf8")),
	"gender.2da": `${remapTable("gender.2da", [2, 3])}\n`,
	"strings.2da": `${remapTable("strings.2da", [1])}\n`,
};

const esc = (t) => t.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$/g, "\\$");
const body = Object.entries(files)
	.map(([name, text]) => `\t"${name}": \`${esc(text)}\`,\n`)
	.join("");
writeFileSync(
	OUT,
	`// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: IWD:EE profile patch (decisions.md r2275) — GemRB-derived tables adapted for IWD:EE.
// clskills.2da is upstream unhardcoded/bgee verbatim; gemrb.ini is unhardcoded/bg2ee with
// WindowTitle and SpawnIni changed; strings.2da and gender.2da are unhardcoded/bg2ee with
// strrefs moved onto IWD:EE's dialog.tlk (numbers only, no game text).
//
// GENERATED by scripts/vendor-iwdee.mjs — do not edit.
export const UNHARDCODED_IWDEE_PATCH = Object.freeze({
${body}});
`,
);
console.log(
	`iwdee-patch.js: strrefs iwd-number ${report.iwdNumber}, same-number ${report.sameNumber}, by-text ${report.byText}, iwd-wording ${report.iwdWording.length}, none ${report.none.length}`,
);
for (const line of [...report.iwdWording, ...report.none]) console.log(`  ${line}`);
