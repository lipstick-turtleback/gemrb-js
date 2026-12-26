// SPDX-License-Identifier: GPL-2.0-or-later
// Full-corpus parser census over a real game folder (default: local BG2:EE).
// Usage: node scripts/ee-census.mjs [gameRoot] [--only=ARE,DLG] [--verbose]
// Walks chitin.key, pulls every resource from its BIF and runs the matching engine
// parser; prints per-type ok/fail counts + first failures. Read-only.

import { isDeepStrictEqual } from "node:util";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import {
	decryptIfEncrypted,
	openBifArchive,
	parseChitinKey,
} from "../packages/engine/src/index.js";
import { parse2da } from "../packages/engine/src/plugins/2DAImporter/2DAImporter.js";
import {
	parseAre,
	parseAreEntities,
} from "../packages/engine/src/plugins/AREImporter/AREFormat.js";
import { parseBam } from "../packages/engine/src/plugins/BAMImporter/BAMImporter.js";
import { parseChu } from "../packages/engine/src/plugins/CHUImporter/CHUImporter.js";
import { parseCre, serializeCre } from "../packages/engine/src/plugins/CREImporter/CREImporter.js";
import { parseDlg } from "../packages/engine/src/plugins/DLGImporter/DLGImporter.js";
import { parseEff } from "../packages/engine/src/plugins/EFFImporter/EFFImporter.js";
import { parseGam } from "../packages/engine/src/plugins/GAMImporter/GAMImporter.js";
import { parseIds } from "../packages/engine/src/plugins/IDSImporter/IDSImporter.js";
import { parseItm } from "../packages/engine/src/plugins/ITMImporter/ITMImporter.js";
import { parseMos } from "../packages/engine/src/plugins/MOSImporter/MOSImporter.js";
import { parsePro } from "../packages/engine/src/plugins/PROImporter/PROImporter.js";
import { parseSpl } from "../packages/engine/src/plugins/SPLImporter/SPLImporter.js";
import { parseSto } from "../packages/engine/src/plugins/STOImporter/STOImporter.js";
import { parseTis } from "../packages/engine/src/plugins/TISImporter/TISImporter.js";
import { parseWed } from "../packages/engine/src/plugins/WEDImporter/WEDImporter.js";
import { parseWmp } from "../packages/engine/src/plugins/WMPImporter/WMPImporter.js";

/** A parsed record without its source bytes, for comparing two parses of different buffers. */
function comparable(value) {
	if (value instanceof Uint8Array) return null; // raw views of the source buffer
	if (Array.isArray(value)) return value.map(comparable);
	if (value && typeof value === "object") {
		const out = {};
		for (const [k, v] of Object.entries(value)) if (k !== "bytes") out[k] = comparable(v);
		return out;
	}
	return value;
}

const args = process.argv.slice(2);
const root = args.find((a) => !a.startsWith("--")) ?? "_blobs_/Baldur's Gate II Enhanced Edition";
const only = (args.find((a) => a.startsWith("--only=")) ?? "").slice(7).split(",").filter(Boolean);
const text = (b) => new TextDecoder("latin1").decode(b);
const rec = (name, bytes) => ({ name, bytes });
const T = {
	1000: ["BAM", (n, b) => parseBam(rec(n, b), { compression: nodeCompression })],
	1001: ["WED", (n, b) => parseWed(rec(n, b))],
	1002: ["CHU", (n, b) => parseChu(b, n)],
	1003: ["TIS", (n, b) => parseTis(rec(n, b))],
	1004: ["MOS", (n, b) => parseMos(rec(n, b), { compression: nodeCompression })],
	1005: ["ITM", (n, b) => parseItm(rec(n, b))],
	1006: ["SPL", (n, b) => parseSpl(rec(n, b))],
	1008: ["IDS", (n, b) => parseIds(text(b), n)],
	1009: [
		"CRE",
		(n, b) => {
			// Not byte-exact against the original: GemRB reads resrefs with ReadRTrimString
			// (DataStream.h:36, :142–147), so stale bytes after a NUL and trailing spaces are
			// dropped on read and written back as zeros, upstream and port alike
			// (audit-ee-resource-census-2026-12-14.md). What must hold: the rewrite parses to
			// the same record, and rewriting that again is byte-stable.
			const first = parseCre(rec(n, b));
			const out = serializeCre(first);
			const again = parseCre(rec(n, out));
			if (!isDeepStrictEqual(comparable(first), comparable(again)))
				throw new Error("CRE rewrite parses to a different record");
			const out2 = serializeCre(again);
			if (out2.length !== out.length || out2.some((v, i) => v !== out[i]))
				throw new Error("CRE rewrite is not byte-stable");
		},
	],
	1010: ["ARE", (n, b) => parseAreEntities(b, parseAre(rec(n, b)))],
	1011: ["DLG", (n, b) => parseDlg(rec(n, b))],
	1012: ["2DA", (n, b) => parse2da(text(b), n)],
	1013: ["GAM", (n, b) => parseGam(rec(n, b))],
	1014: ["STO", (n, b) => parseSto(rec(n, b))],
	1015: ["WMP", (n, b) => parseWmp(rec(n, b))],
	1016: ["EFF", (n, b) => parseEff(b, n)],
	1021: ["PRO", (n, b) => parsePro(b, n)],
};

const fs = new NodeFilesystem(root);
const key = await parseChitinKey(await fs.open("chitin.key"));
const archives = new Map();
const stats = {};
const t0 = Date.now();
for (const e of key.resources.values()) {
	const t = T[e.type];
	if (!t || (only.length && !only.includes(t[0]))) continue;
	const [kind, fn] = t;
	stats[kind] ??= { ok: 0, fail: 0, missing: 0, errs: new Map() };
	const s = stats[kind];
	const bi = (e.locator & 0xfff00000) >>> 20;
	let ar = archives.get(bi);
	if (!ar) {
		const bif = key.bifs[bi];
		try {
			ar = await openBifArchive(await fs.open(bif.name), { compression: nodeCompression });
		} catch (err) {
			ar = { error: String(err.message) };
		}
		archives.set(bi, ar);
	}
	if (ar.error) {
		s.missing++;
		// archive not shipped (partial installs such as the demo) — counted as "missing", not a parse error
		continue;
	}
	const raw = await ar.getEntry(e.locator, e.type);
	if (!raw) {
		s.missing++;
		continue;
	}
	// scheduler.js:93 — GemRB DataStream::CheckEncrypted for text/table resources.
	const bytes = kind === "IDS" || kind === "2DA" ? decryptIfEncrypted(raw) : raw;
	if (kind === "TIS") {
		const tile = ar.tileEntries.find((t) => (t.locator & 0xfc000) === (e.locator & 0xfc000));
		if (tile?.tileSize === 12) {
			// EE PVRZ page-reference TIS: a list of {page, x, y} refs with no header of its own. The
			// engine decodes these through Tis.pvrRef and the page cache (TISImporter.js);
			// parseTis needs the game's feature flags to tell them from classic tiles, so this
			// census counts them and leaves the tile walk to the PVRZ probe
			// (audit-ee-resource-census-2026-12-14.md §5).
			s.pvrz = (s.pvrz ?? 0) + 1;
			continue;
		}
	}
	try {
		await fn(e.resRef, bytes);
		s.ok++;
	} catch (err) {
		s.fail++;
		const m = `${err.message}`.replace(/\d+/g, "N").slice(0, 120);
		const x = s.errs.get(m) ?? { n: 0, ex: e.resRef };
		if (typeof x === "number") {
			s.errs.set(m, x + 1);
		} else {
			x.n++;
			s.errs.set(m, x);
		}
	}
}
for (const [k, s] of Object.entries(stats).sort()) {
	console.log(
		`${k.padEnd(4)} ok ${String(s.ok).padStart(6)}  fail ${String(s.fail).padStart(5)}  missing ${s.missing}${s.pvrz ? `  pvrz-tis(skipped) ${s.pvrz}` : ""}`,
	);
	for (const [m, x] of s.errs)
		console.log(`     ${typeof x === "number" ? x : x.n}x ${m}${x.ex ? `  e.g. ${x.ex}` : ""}`);
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
