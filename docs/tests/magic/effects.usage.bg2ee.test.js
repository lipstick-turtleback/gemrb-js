// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §5 "Eight opcodes derived from the shipped data": the census
// behind that table is measured here instead of asserted in prose.
// Method: open the BG2:EE install's own `chitin.key`, walk **every** SPL and ITM row it lists, decode
// the record with the real importers (SPLImporter/ITMImporter) — casting features plus extended
// headers for spells, equipping features plus abilities for items — and count opcodes. Nothing is
// sampled: `decoded` must equal the KEY's row count, so a record that fails to parse fails the test
// rather than shrinking the denominator.
// Oracle for the counts: this is data, not behaviour. The handler spans that give each of the eight
// ids its meaning are on the page (FXOpcodes.cpp:4649/5226/8324/8128/2736/3299/5115/3885) and their
// behaviour is driven in effects.opcodes.test.js; this file only measures how often the shipped
// records use them.
// Re-run: npm run mem:guard -- --limit 4G --label magic-usage -- node --test \
//   docs/tests/magic/effects.usage.bg2ee.test.js
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { parseItm } from "../../../packages/engine/src/plugins/ITMImporter/ITMImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";
import { parseSpl } from "../../../packages/engine/src/plugins/SPLImporter/SPLImporter.js";

const BLOBS = new URL("../../../_blobs_/", import.meta.url);
const DIR = "Baldur's Gate II Enhanced Edition/";
const skip = !existsSync(fileURLToPath(new URL(`${DIR}chitin.key`, BLOBS))) && "BG2:EE absent";

/** The BIF file table, first entry per locator (BIFImporter.cpp:149–157). */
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

/** Walk both classes once; bounded by the KEY, one archive open at a time. */
async function scan() {
	const fs = new NodeFilesystem(fileURLToPath(new URL(DIR, BLOBS)));
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const byArchive = new Map();
	const listed = [];
	const types = new Set([SClassID.IE_SPL_CLASS_ID, SClassID.IE_ITM_CLASS_ID]);
	for (const row of key.resources.values()) {
		if (!types.has(row.type)) continue;
		listed.push(row.resRef);
		const { bifIndex } = splitLocator(row.locator);
		if (!byArchive.has(bifIndex)) byArchive.set(bifIndex, []);
		byArchive.get(bifIndex).push({ ...row, resRef: row.resRef });
	}
	const counts = new Map();
	let decoded = 0;
	const failed = [];
	for (const [index, rows] of byArchive) {
		const entries = await directory(fs, key.bifs[index].name);
		const file = await fs.open(key.bifs[index].name);
		for (const row of rows) {
			const entry = entries.get(row.locator & 0x3fff);
			if (!entry) {
				failed.push(row.resRef);
				continue;
			}
			const bytes = await file.read(entry.offset, entry.length);
			const sig = String.fromCharCode(...bytes.subarray(0, 4));
			const want = row.type === SClassID.IE_SPL_CLASS_ID ? "SPL " : "ITM ";
			if (sig !== want) {
				failed.push(row.resRef);
				continue;
			}
			const effects =
				want === "SPL " ? splEffects(bytes, row.resRef) : itmEffects(bytes, row.resRef);
			decoded++;
			for (const fx of effects) {
				let entryCount = counts.get(fx.opcode);
				if (!entryCount) {
					entryCount = { records: 0, res: new Set() };
					counts.set(fx.opcode, entryCount);
				}
				entryCount.records++;
				entryCount.res.add(row.resRef);
			}
		}
		await file.close();
	}
	return { listed, decoded, failed, counts };
}

const census = await (skip ? null : scan());

test("every SPL and ITM row of the retail KEY decodes", { skip }, () => {
	assert.equal(census.failed.length, 0, `undecodable rows: ${census.failed.slice(0, 5)}`);
	assert.equal(census.decoded, census.listed.length, "no record is skipped and none is sampled");
	assert.equal(census.listed.length, 4515, "SPL + ITM rows in chitin.key");
	assert.equal(census.decoded, 4515, "every listed row decoded");
});

test("the shipped data uses 293 distinct effect opcodes", { skip }, () => {
	assert.equal(census.counts.size, 293);
});

test("the eight derived opcodes keep their measured reach", { skip }, () => {
	const use = (id) => {
		const row = census.counts.get(id);
		assert.ok(row, `opcode ${id} is used by no shipped record`);
		return [row.records, row.res.size];
	};
	// records / distinct resrefs, as printed in the page's table.
	assert.deepEqual(use(142), [1875, 593], "Icon:Display");
	assert.deepEqual(use(169), [870, 137], "Icon:Disable");
	assert.deepEqual(use(328), [1182, 106], "State:Set");
	assert.deepEqual(use(318), [198, 63], "Stat:SetStat");
	assert.deepEqual(use(61), [1548, 362], "AlchemyModifier");
	assert.deepEqual(use(81), [81, 41], "Cure:Deafness");
	assert.deepEqual(use(161), [137, 121], "Cure:Panic");
	assert.deepEqual(use(119), [79, 7], "MirrorImage");
});

test("the second batch's eight keep their measured reach", { skip }, () => {
	const use = (id) => {
		const row = census.counts.get(id);
		assert.ok(row, `opcode ${id} is used by no shipped record`);
		return [row.records, row.res.size];
	};
	assert.deepEqual(use(197), [186, 6], "Bounce:Projectile");
	assert.deepEqual(use(171), [180, 41], "Spell:Add");
	assert.deepEqual(use(23), [133, 117], "MoraleModifier");
	assert.deepEqual(use(319), [123, 123], "Usability:ItemUsability");
	assert.deepEqual(use(326), [89, 20], "ApplyEffectsList");
	assert.deepEqual(use(151), [87, 87], "ReplaceCreature");
	assert.deepEqual(use(65), [86, 43], "State:Blur");
	assert.deepEqual(use(97), [69, 7], "StrengthBonusModifier");
});

test("the most-used single opcode is still PlaySound", { skip }, () => {
	const top = [...census.counts.entries()].sort((a, b) => b[1].records - a[1].records)[0];
	assert.deepEqual([top[0], top[1].records], [174, 3040], "0xae playsound");
});
