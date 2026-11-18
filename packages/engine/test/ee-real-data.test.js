// SPDX-License-Identifier: GPL-2.0-or-later
// Real-data verification against Baldur's Gate II: Enhanced Edition (local-only,
// gitignored). Enable with GRB_TEST_EE=1. Re-verifies parser quality on the EE
// corpus: CRE/ITM/SPL/STO must parse cleanly and CRE must round-trip byte-identically.
// EE stores dialog.tlk under lang/en_US (UTF-8); the TLK loader handles that.

import assert from "node:assert/strict";
import test from "node:test";
import { openBifArchive } from "../src/index.js";
import { parseCre, serializeCre } from "../src/plugins/CREImporter/CREImporter.js";
import { parseItm } from "../src/plugins/ITMImporter/ITMImporter.js";
import { parseSpl } from "../src/plugins/SPLImporter/SPLImporter.js";
import { parseSto } from "../src/plugins/STOImporter/STOImporter.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

async function entries(bif, sig) {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const fs = new NodeFilesystem(GAME);
	const file = await fs.open(`data/${bif}`);
	const ar = await openBifArchive(file);
	const out = [];
	for (const e of ar.fileEntries) {
		const bytes = ar.reader.data.subarray(e.dataOffset, e.dataOffset + e.fileSize);
		if (bytes.subarray(0, 8).join() === sig) out.push({ name: String(e.locator), bytes });
	}
	await file.close();
	return out;
}
const SIG = {
	cre: "67,82,69,32,86,49,46,48",
	itm: "73,84,77,32,86,49,32,32",
	spl: "83,80,76,32,86,49,32,32",
	sto: "83,84,79,82,86,49,46,48",
};

test("EE CRE corpus round-trips byte-identically", { skip }, async () => {
	const cres = await entries("25Creatures.bif", SIG.cre);
	assert.ok(cres.length > 500, `expected 500+ EE CREs, got ${cres.length}`);
	for (const { name, bytes } of cres) {
		const out = serializeCre(parseCre({ name, bytes }));
		assert.equal(out.length, bytes.length, `${name} length`);
		assert.ok(
			out.every((v, i) => v === bytes[i]),
			`${name} round-trip`,
		);
	}
});

test("EE ITM/SPL/STO corpora parse without error", { skip }, async () => {
	for (const [bif, sig, fn, min] of [
		["25Items.bif", SIG.itm, parseItm, 400],
		["25Spells.bif", SIG.spl, parseSpl, 300],
		["25Store.bif", SIG.sto, parseSto, 20],
	]) {
		const list = await entries(bif, sig);
		assert.ok(list.length > min, `${bif}: expected ${min}+, got ${list.length}`);
		for (const { name, bytes } of list) fn({ name, bytes });
	}
});
