// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the installation table of docs/engine/mechanics/runtime/game-profiles.md
// ("Cross-checks and measured installations") on the four shipped trees: raw KEY row counts,
// the engine.lua mode (Interface.cpp:227–251 scanner), the four EE movie markers, the WeiDU
// marker set, and the base/expansion markers each index does or does not carry. It also pins the
// two chitin.key digests the page quotes.
//
// Raw rows are the KEY header's resource count (offset 12, KEYImporter.cpp:107–110); the page
// counts them "before filtering", so the count includes the empty sentinel row that the port's
// table skips — the test asserts both numbers, which is exactly the one-row gap.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { readEngineMode } from "../../../packages/engine/src/core/Resources/game-sources.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { parseChitinKey } from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const BLOBS = new URL("../../../_blobs_/", import.meta.url);
const at = (dir) => fileURLToPath(new URL(dir, BLOBS));
const INSTALLS = [
	["BG2 demo", "bg2-demo/game/"],
	["BG:EE", "Baldur's Gate Enhanced Edition/"],
	["BG2:EE", "Baldur's Gate II Enhanced Edition/"],
	["IWD:EE", "Icewind Dale Enhanced Edition/"],
];
// the demo counts as missing outside `npm run test:demo` (GRB_TEST_DATA=1)
const missing = INSTALLS.filter(
	([, dir]) =>
		(dir.startsWith("bg2-demo/") && process.env.GRB_TEST_DATA !== "1") ||
		!existsSync(`${at(dir)}chitin.key`),
);
const skip = missing.length ? `missing ${missing.map(([name]) => name).join(", ")}` : false;

/** The type a marker's extension carries, from the engine's own SClassID enum. */
const MARKER_TYPES = {
	"2DA": SClassID.IE_2DA_CLASS_ID,
	ARE: SClassID.IE_ARE_CLASS_ID,
	CHU: SClassID.IE_CHU_CLASS_ID,
	TTF: SClassID.IE_TTF_CLASS_ID,
	WMP: SClassID.IE_WMP_CLASS_ID,
};

/** Parse a KEY once and answer `name.ext` membership by (ref, type). */
async function index(dir) {
	const fs = new NodeFilesystem(at(dir));
	const key = await parseChitinKey(await fs.open("chitin.key"));
	const byRef = new Map();
	for (const entry of key.resources.keys()) {
		const [ref, type] = entry.split(":");
		if (!byRef.has(ref)) byRef.set(ref, new Set());
		byRef.get(ref).add(Number(type));
	}
	const has = (marker) => {
		const dot = marker.lastIndexOf(".");
		const ref = marker.slice(0, dot).toUpperCase();
		const type = MARKER_TYPES[marker.slice(dot + 1)];
		return byRef.get(ref)?.has(type) ?? false;
	};
	return { key, byRef, has, raw: readFileSync(`${at(dir)}chitin.key`) };
}

test("the measured installation table reproduces from the four trees", { skip }, async () => {
	const rows = { "BG2 demo": 31024, "BG:EE": 37342, "BG2:EE": 62575, "IWD:EE": 37684 };
	const modes = { "BG2 demo": "absent", "BG:EE": 0, "BG2:EE": 1, "IWD:EE": 2 };
	const movies = {
		"BG2 demo": [],
		"BG:EE": ["bgenter.wbm"],
		"BG2:EE": ["pocketzz.wbm"],
		"IWD:EE": ["howseer.wbm"],
	};
	const weidu = {
		"BG2 demo": [],
		"BG:EE": ["OH1000.ARE"],
		"BG2:EE": ["OH6000.ARE"],
		"IWD:EE": ["HOWPARTY.2DA"],
	};
	const other = {
		"BG2 demo": [],
		"BG:EE": ["WORLDM25.WMP", "TOSCST.2DA"],
		"BG2:EE": ["WORLDM25.WMP"],
		"IWD:EE": ["WORLDM25.WMP", "AR9700.ARE"],
	};

	for (const [label, dir] of INSTALLS) {
		const { key, has, raw } = await index(dir);
		// "Count raw KEY rows before filtering": the header count, sentinel included.
		assert.equal(raw.readUInt32LE(12), rows[label], `${label} raw KEY rows (offset 12)`);
		// The importer drops the empty sentinel row, so an index that ends with one reports one
		// fewer entry than the page's raw count (BG2:EE and IWD:EE); the demo and BG:EE do not.
		const sentinel = { "BG2 demo": 0, "BG:EE": 0, "BG2:EE": 1, "IWD:EE": 1 }[label];
		assert.equal(key.resourceCount, rows[label] - sentinel, `${label} indexed rows`);

		const lua = `${at(dir)}engine.lua`;
		const mode = existsSync(lua) ? readEngineMode(readFileSync(lua, "utf8")) : "absent";
		assert.equal(mode, modes[label], `${label} engine_mode`);

		const movieDir = `${at(dir)}movies`;
		const present = existsSync(movieDir)
			? readdirSync(movieDir)
					.map((name) => name.toLowerCase())
					.filter((name) =>
						["bgenter.wbm", "pocketzz.wbm", "howseer.wbm", "sodcin01.wbm"].includes(name),
					)
			: [];
		assert.deepEqual(present.sort(), [...movies[label]].sort(), `${label} EE movie marker`);

		// The four EE WeiDU markers, and the "other indexed evidence" column.
		const ee = ["OH1000.ARE", "OH6000.ARE", "HOWPARTY.2DA", "PSTCHAR.2DA"].filter(has);
		assert.deepEqual(ee, weidu[label], `${label} WeiDU EE marker`);
		const evidence = ["WORLDM25.WMP", "TOSCST.2DA", "AR9700.ARE", "EXPMAP.WMP"].filter(has);
		assert.deepEqual(evidence, other[label], `${label} expansion evidence`);

		// Every index carries the shared startup contract and the two classic BG2 markers …
		for (const marker of [
			"START.CHU",
			"STARTPOS.2DA",
			"STARTARE.2DA",
			"KITLIST.2DA",
			"SONGLIST.2DA",
		]) {
			assert.equal(has(marker), true, `${label} ${marker}`);
		}
		// … and none carries the classic IWD pair, which is why a BG2-only detector would vote
		// bg2 for every row of the table.
		for (const marker of ["EXPTABLE.2DA", "MUSIC.2DA"]) {
			assert.equal(has(marker), false, `${label} ${marker}`);
		}
	}
});

test("the quoted chitin.key digests are the shipped files' digests", { skip }, () => {
	const digest = (dir) =>
		createHash("sha256")
			.update(readFileSync(`${at(dir)}chitin.key`))
			.digest("hex");
	assert.equal(
		digest("bg2-demo/game/"),
		"09ca36c33160a888c9fc7fe584e45f08e01c675a2ac809c5aaa92790b766f9df",
	);
	assert.equal(
		digest("Baldur's Gate Enhanced Edition/"),
		"728f50c48187f3a095e262fc2cc9e43004b4519ae9b96dd6c2615aeae4f85bce",
	);
});
