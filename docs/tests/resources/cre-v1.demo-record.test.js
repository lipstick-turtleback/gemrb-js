// SPDX-License-Identifier: GPL-2.0-or-later
// Shipped-record pins for docs/engine/mechanics/resources/cre-v1.md: §2's header
// offsets, §3's eleven-dword section table and §4's strides are checked against
// two real BG2 demo CREs rather than against the table that describes them.
//   DSTHIEF — a 1,176-byte V1.1 corpse with a 17-page spellbook and 5 items;
//   GNOLLSU — 1,116 bytes, 2 items, and the "None  \0\0" script that §5 names.
// Every expectation is a literal read at the page's offset; strides are checked
// by independent arithmetic (17 pages of 16 B and 2 items of 20 B land exactly
// on the next section's offset), never by replaying the codec's own formulas.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseCre,
	serializeCre,
} from "../../../packages/engine/src/plugins/CREImporter/CREImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const IE_CRE_CLASS_ID = 0x3f1;
const ROOT = "../../../_blobs_/bg2-demo/game/";

/** The demo's own CRE row, read through the real KEY and BIF readers. */
async function demoCreature(resRef) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(ROOT, import.meta.url)));
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const row = [...key.resources.values()].find(
		(entry) => entry.resRef === resRef && entry.type === IE_CRE_CLASS_ID,
	);
	assert.ok(row, `${resRef} is in the demo's chitin.key`);
	const { bifIndex } = splitLocator(row.locator);
	const archive = await openBifArchive(await fs.open(key.bifs[bifIndex].name), { lazy: true });
	const bytes = await archive.getEntry(row.locator).finally(() => archive.close());
	return { bytes, cre: parseCre({ name: resRef, bytes }) };
}

/** Eleven dwords at 0x2a0, read in the oracle's order (CREImporter.cpp:1385–1396). */
function sectionTable(bytes) {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const at = [];
	for (let i = 0; i < 11; i++) at.push(dv.getUint32(0x2a0 + 4 * i, true));
	return at;
}

const skip =
	process.env.GRB_TEST_DATA !== "1" ? "set GRB_TEST_DATA=1 for the classic BG2 demo" : false;

test("demo DSTHIEF: §2's header offsets and §3's section table hold on a shipped V1.1 record", {
	skip,
}, async () => {
	const { bytes, cre } = await demoCreature("DSTHIEF");
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	assert.equal(bytes.length, 1176);
	assert.equal(String.fromCharCode(...bytes.subarray(0, 8)), "CRE V1.0");
	// 0x33 = TotSCEFF 1: the signature says V1.0, the byte makes it V1.1 (264 B effects).
	assert.equal(bytes[0x33], 1);
	assert.equal(cre.totSceff, 1);
	// The page's own corpse claim: HP 5 and STATE_DEAD, written as a positive HP.
	assert.equal(dv.getInt16(0x24, true), 5, "current HP at 0x24, signed");
	assert.equal(dv.getInt16(0x26, true), 5, "max HP at 0x26");
	assert.equal(dv.getUint32(0x20, true), 0x800, "STATE_DEAD at 0x20");
	assert.equal(cre.state, 0x800);
	// 0x46 is the discarded "last computed AC"; 0x48 is the AC the codec keeps.
	assert.equal(dv.getInt16(0x46, true), 10, "last computed AC at 0x46");
	assert.equal(cre.effectiveAc, 10);
	assert.equal(dv.getInt16(0x48, true), 10, "natural AC at 0x48");
	assert.equal(cre.naturalAc, 10);
	assert.equal(bytes[0x52], 20, "THAC0 at 0x52");
	assert.equal(cre.thac0, 20);
	// Proficiencies are 20 bytes at 0x6e (the oracle's 21st read lands on 0x82).
	assert.deepEqual([...bytes.subarray(0x6e, 0x82)], cre.proficiencies);
	assert.equal(bytes[0x82], 0, "turn undead at 0x82");
	assert.equal(cre.turnUndead, 0);
	// Five 8-byte script resrefs at 0x248, in the oracle's Override…Default order.
	const scripts = [0x248, 0x250, 0x258, 0x260, 0x268].map((at) =>
		String.fromCharCode(...bytes.subarray(at, at + 8)).replace(/\0+$/, ""),
	);
	assert.deepEqual(scripts, ["None", "None", "None", "None", "None"]);
	assert.deepEqual(cre.scripts, scripts);
	// Six IDS bytes at 0x270, one byte each — not words.
	assert.deepEqual([...bytes.subarray(0x270, 0x276)], [128, 1, 1, 4, 0, 1]);
	assert.deepEqual(
		[cre.ea, cre.general, cre.race, cre.class, cre.specific, cre.sex],
		[128, 1, 1, 4, 0, 1],
	);
	assert.equal(bytes[0x27b], 50, "alignment at 0x27b");
	assert.equal(cre.alignment, 50);
	assert.equal(dv.getUint16(0x27c, true), 0xffff, "unset global ID at 0x27c");
	assert.equal(dv.getUint16(0x27e, true), 0xffff, "unset local ID at 0x27e");
	// §3: known/mem offsets and counts, itemSlots, items, effects, in oracle order.
	assert.deepEqual(sectionTable(bytes), [724, 0, 724, 17, 996, 0, 1096, 996, 5, 996, 0]);
	assert.deepEqual(cre.layout, [
		"known",
		"memorization",
		"memorized",
		"effects",
		"items",
		"itemSlots",
	]);
	// §4's strides by arithmetic: no known spells (count 0), 17 pages of 16 B from
	// 724 land on 996 = the memorized/items offset; 5 items of 20 B land on 1096;
	// the 80-byte slot region ends the file.
	assert.equal(724 + 0 * 12, 724);
	assert.equal(724 + 17 * 16, 996);
	assert.equal(996 + 5 * 20, 1096);
	assert.equal(1096 + 80, bytes.length);
});

test("demo GNOLLSU: the same strides on a second record, and §5's space-padded script", {
	skip,
}, async () => {
	const { bytes, cre } = await demoCreature("GNOLLSU");
	assert.equal(bytes.length, 1116);
	assert.deepEqual(sectionTable(bytes), [724, 0, 724, 17, 996, 0, 1036, 996, 2, 996, 0]);
	// 17 pages of 16 B again, then 2 items of 20 B, then the 80-byte slot region at EOF.
	assert.equal(724 + 17 * 16, 996);
	assert.equal(996 + 2 * 20, 1036);
	assert.equal(1036 + 80, bytes.length);
	// The page's §5 example is this record's General script: "None" padded with spaces.
	assert.equal(
		String.fromCharCode(...bytes.subarray(0x260, 0x268)),
		"None  \0\0",
		"General script at 0x260 carries two 0x20 bytes before the NULs",
	);
	assert.equal(cre.scripts[3], "None", "ReadResRef rtrims the padding");
	const out = serializeCre(parseCre({ name: "GNOLLSU", bytes }));
	assert.equal(out.length, bytes.length);
	const diffs = [];
	for (let i = 0; i < bytes.length; i++) if (bytes[i] !== out[i]) diffs.push([i, bytes[i], out[i]]);
	assert.deepEqual(diffs, [
		[0x264, 0x20, 0x00],
		[0x265, 0x20, 0x00],
	]);
});
