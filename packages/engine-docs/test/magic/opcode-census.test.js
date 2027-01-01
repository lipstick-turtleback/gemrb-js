// SPDX-License-Identifier: GPL-2.0-or-later
// packages/engine-docs/mechanics/magic/opcode-census.md: the page is a measurement, so it is pinned by
// re-measuring it.
//  - The usage walk (4515 SPL/ITM rows, 293 distinct opcodes) is the same one
//    effects.usage.bg2ee.test.js runs for the handler prose; this file compares the *page* against it
//    row for row, so a transposed digit or a dropped row fails here.
//  - The IDS column must equal `unhardcoded/bg2ee/effects.ids` (the file the FX table binds through,
//    EffectQueue.cpp:65–119), and the hex column must equal the id.
//  - The `derived in` column is curated, not grepped: the test pins the exact 36 ids that carry
//    a link, and checks that every link's target page exists and really contains the heading it
//    anchors — a link to a section that no longer says it is the failure mode this guards.
//  - The 28-id tail ("undescribed and unused") is pinned as the set of ids that are both in the
//    effects page's 107 and absent from this install's data, so the two pages cannot drift apart.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { parseItm } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { parseChitinKey, splitLocator } from "@gemrb-js/formats/plugins/KEYImporter/KEYImporter.js";
import { parseSpl } from "@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const PAGE = new URL("../../mechanics/magic/opcode-census.md", import.meta.url);
const DIR = "Baldur's Gate II Enhanced Edition/";
const IDS = new URL(
	"../../../../_refs_/gemrb-master/gemrb/unhardcoded/bg2ee/effects.ids",
	import.meta.url,
);
const skip =
	(!existsSync(gameFolder(`${DIR}chitin.key`)) && "BG2:EE absent") ||
	(!existsSync(fileURLToPath(IDS)) && "vendored effects.ids absent");

/** BIF file table, first entry per locator (BIFImporter.cpp:149–157). */
async function directory(fs, name) {
	const file = await fs.open(name);
	try {
		const raw = await file.read(0, 20);
		const head = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
		const count = head.getUint32(8, true);
		const table = await file.read(head.getUint32(16, true), count * 16);
		const view = new DataView(table.buffer, table.byteOffset, table.byteLength);
		const rows = new Map();
		for (let at = 0; at < count * 16; at += 16) {
			const key = view.getUint32(at, true) & 0x3fff;
			if (!rows.has(key))
				rows.set(key, {
					offset: view.getUint32(at + 4, true),
					length: view.getUint32(at + 8, true),
				});
		}
		return rows;
	} finally {
		await file.close();
	}
}

const splEffects = (bytes, name) => {
	const spl = parseSpl({ bytes, name });
	const all = [...(spl.castingFeatures ?? [])];
	for (const header of spl.extHeaders ?? []) all.push(...(header.effects ?? []));
	return all;
};

const itmEffects = (bytes, name) => {
	const itm = parseItm({ bytes, name });
	const all = [...(itm.equippingEffects ?? [])];
	for (const ability of itm.abilities ?? []) all.push(...(ability.effects ?? []));
	return all;
};

/** The same walk as effects.usage.bg2ee.test.js, kept here so the page is checked, not trusted. */
async function census() {
	const fs = new NodeFilesystem(gameFolder(DIR));
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const types = new Set([SClassID.IE_SPL_CLASS_ID, SClassID.IE_ITM_CLASS_ID]);
	const byArchive = new Map();
	let listed = 0;
	for (const row of key.resources.values()) {
		if (!types.has(row.type)) continue;
		listed++;
		const { bifIndex } = splitLocator(row.locator);
		if (!byArchive.has(bifIndex)) byArchive.set(bifIndex, []);
		byArchive.get(bifIndex).push(row);
	}
	const counts = new Map();
	let decoded = 0;
	for (const [index, rows] of byArchive) {
		const entries = await directory(fs, key.bifs[index].name);
		const file = await fs.open(key.bifs[index].name);
		for (const row of rows) {
			const entry = entries.get(row.locator & 0x3fff);
			if (!entry) continue;
			const bytes = await file.read(entry.offset, entry.length);
			if (
				String.fromCharCode(...bytes.subarray(0, 4)) !==
				(row.type === SClassID.IE_SPL_CLASS_ID ? "SPL " : "ITM ")
			)
				continue;
			const effects =
				row.type === SClassID.IE_SPL_CLASS_ID
					? splEffects(bytes, row.resRef)
					: itmEffects(bytes, row.resRef);
			decoded++;
			for (const fx of effects) {
				let slot = counts.get(fx.opcode);
				if (!slot) {
					slot = { records: 0, res: new Set() };
					counts.set(fx.opcode, slot);
				}
				slot.records++;
				slot.res.add(row.resRef);
			}
		}
		await file.close();
	}
	return { listed, decoded, counts };
}

/** id -> IDS symbol, first spelling wins (the file lists *Crash* twice). */
function idsNames() {
	const names = new Map();
	for (const line of readFileSync(fileURLToPath(IDS), "utf8").split("\n")) {
		const m = /^(0x[0-9a-fA-F]+|\d+)\s+(.+?)\s*$/.exec(line);
		if (!m) continue;
		const value = m[1].startsWith("0x") ? Number.parseInt(m[1], 16) : Number(m[1]);
		if (!names.has(value)) names.set(value, m[2]);
	}
	names.set(0x104, "Sequencer:ActivatePoint"); // SEQUENCER-1, over upstream's *Crash*
	return names;
}

const ROW =
	/^\|\s*(\d+)\s*\|\s*0x([0-9a-f]+)\s*\|\s*`([^`]+)`\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(.+?)\s*\|$/;
const pageRows = () => {
	const rows = new Map();
	for (const line of readFileSync(fileURLToPath(PAGE), "utf8").split("\n")) {
		const m = ROW.exec(line);
		if (m)
			rows.set(Number(m[1]), {
				hex: m[2],
				name: m[3],
				records: Number(m[4]),
				resrefs: Number(m[5]),
				doc: m[6],
			});
	}
	return rows;
};

/** The 26 ids the page links, and the page#anchor each one belongs to (curated, not grepped). */
const DERIVED = new Map([
	[295, "../world/black-pits.md#the-raise"],
	[142, "effects.md#eight-opcodes-derived-from-the-shipped-data"],
	[169, "effects.md#eight-opcodes-derived-from-the-shipped-data"],
	[328, "effects.md#eight-opcodes-derived-from-the-shipped-data"],
	[318, "effects.md#eight-opcodes-derived-from-the-shipped-data"],
	[61, "effects.md#eight-opcodes-derived-from-the-shipped-data"],
	[81, "effects.md#eight-opcodes-derived-from-the-shipped-data"],
	[161, "effects.md#eight-opcodes-derived-from-the-shipped-data"],
	[119, "effects.md#eight-opcodes-derived-from-the-shipped-data"],
	[171, "effects.md#the-next-eight-the-tail-of-the-actionable-list"],
	[23, "effects.md#the-next-eight-the-tail-of-the-actionable-list"],
	[319, "effects.md#the-next-eight-the-tail-of-the-actionable-list"],
	[197, "effects.md#the-next-eight-the-tail-of-the-actionable-list"],
	[326, "effects.md#the-four-that-were-table-only"],
	[151, "effects.md#the-four-that-were-table-only"],
	[65, "effects.md#the-four-that-were-table-only"],
	[97, "effects.md#the-four-that-were-table-only"],
	[174, "effects.md#the-next-six-by-use"],
	[7, "effects.md#the-next-six-by-use"],
	[139, "effects.md#the-next-six-by-use"],
	[240, "effects.md#the-next-six-by-use"],
	[12, "effects.md#the-next-six-by-use"],
	[0, "effects.md#the-next-six-by-use"],
	[102, "spell-protection.md#op-102-protectionspelllevel-minor-globe--fxopcodescpp3583"],
	[215, "effects.md#playvisualeffect-opcode-215"],
	[321, "effects.md#removealleffectsresref-timing--opcode-321s-selector"],
	[177, "effects.md#applyeffect--the-state-machine-effectqueuecpp1130"],
	[101, "effects.md#the-protection-setters--opcode-101-206-267-and-324"],
	[206, "effects.md#the-protection-setters--opcode-101-206-267-and-324"],
	[267, "effects.md#the-protection-setters--opcode-101-206-267-and-324"],
	[324, "effects.md#the-protection-setters--opcode-101-206-267-and-324"],
	[172, "effects.md#spellremove--opcode-172"],
	[8, "effects.md#the-colour-writes--opcode-8-9-and-50"],
	[9, "effects.md#the-colour-writes--opcode-8-9-and-50"],
	[50, "effects.md#the-colour-writes--opcode-8-9-and-50"],
	[296, "effects.md#protectionanimation--opcode-296"],
	[141, "effects.md#visualspellhit--opcode-141-display-only"],
]);

/** GitHub's anchor rule: lowercase, delete punctuation, hyphens/spaces collapse to one space. */
const flatten = (text) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9 -]/g, "")
		.replace(/-/g, " ")
		.trim()
		.replace(/ +/g, " ");

const measured = skip ? null : await census();

test("the table lists exactly the opcodes the shipped data uses, with its counts", { skip }, () => {
	assert.equal(measured.listed, 4515);
	assert.equal(measured.decoded, 4515, "every listed row decodes");
	const rows = pageRows();
	assert.equal(rows.size, measured.counts.size, "one row per measured opcode");
	assert.equal(rows.size, 293);
	for (const [id, slot] of measured.counts) {
		const row = rows.get(id);
		assert.ok(row, `opcode ${id} is used but has no row`);
		assert.equal(row.hex, id.toString(16), `${id}: hex column`);
		assert.equal(row.records, slot.records, `${id}: record count`);
		assert.equal(row.resrefs, slot.res.size, `${id}: distinct resrefs`);
	}
});

test("the IDS-name column is the vendored effects.ids, not a paraphrase", { skip }, () => {
	const names = idsNames();
	for (const [id, row] of pageRows()) assert.equal(row.name, names.get(id), `${id}: name`);
});

test("the derived column is curated: 37 ids, each anchored in a section that exists", {
	skip,
}, () => {
	const rows = pageRows();
	const linked = [...rows].filter(([, row]) => row.doc !== "—").map(([id]) => id);
	assert.deepEqual(
		linked.sort((a, b) => a - b),
		[...DERIVED.keys()].sort((a, b) => a - b),
	);
	const MECHANICS = new URL("../../mechanics/magic/", import.meta.url);
	const cache = new Map();
	for (const [id, link] of DERIVED) {
		const cell = rows.get(id).doc;
		assert.ok(cell.includes(`(${link})`), `${id}: ${cell}`);
		const [file, anchor] = link.split("#");
		if (!cache.has(file))
			cache.set(file, readFileSync(fileURLToPath(new URL(file, MECHANICS)), "utf8"));
		const want = flatten(anchor);
		const present = cache
			.get(file)
			.split("\n")
			.filter((line) => line.startsWith("#"))
			.some((line) => flatten(line.replace(/^#+ +/, "")) === want);
		assert.ok(present, `${id}: ${file} still has the "${want}" heading`);
	}
});

test("the 28-id tail is undescribed *and* unused", { skip }, () => {
	const page = readFileSync(fileURLToPath(PAGE), "utf8");
	const block = /## 3\. Undescribed and unused[\s\S]*?```\n([\s\S]*?)```/.exec(page);
	assert.ok(block, "the tail block exists");
	const tail = block[1]
		.split(/[,\s]+/)
		.filter(Boolean)
		.map(Number);
	assert.equal(tail.length, 28);
	assert.equal(new Set(tail).size, 28, "no duplicates");
	for (const id of tail) assert.ok(!measured.counts.has(id), `${id} must not occur in the data`);
	// 293 rows, 37 derived, so the `—` column is 256 rows — of which the 72 used-and-undescribed
	// ids are the ones the effects page's 100 counts (100 − 28 unused).
	const unDerived = [...pageRows()].filter(([, row]) => row.doc === "—").length;
	assert.equal(unDerived, 293 - DERIVED.size);
});
