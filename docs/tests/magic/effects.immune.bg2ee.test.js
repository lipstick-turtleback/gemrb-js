// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §"The protection setters — opcode 101, 206, 267 and 324"
// and §"`Spell:Remove` — opcode 172": the shapes the page quotes about the *shipped* BG2:EE data,
// measured rather than asserted. The oracle spans for the behaviour are in effects.immune.test.js;
// this file only answers "what does retail actually put in those fields?".
//  - 101 (`FXOpcodes.cpp:3565–3569`): the blocked opcode lives in Parameter2 (`MATCH_PARAM2`,
//    `EffectQueue.cpp:1314`), so every one of the 2329 records must have Parameter1 == 0 while
//    Parameter2 carries the blocked ids.
//  - 206 (`:5890–5898`): no parameter is read — Parameter2 is 0 in most records and Parameter1 is
//    `0xFFFFFFFF` or an arbitrary number in the rest.
//  - 267 (`:7332–7336`): Parameter1 is a strref and never 0; a second, nonzero Parameter2 rides
//    along in many records and the handler discards it.
//  - 324 (`:8216–8262`): Parameter2 is the `spellprot` row index, Parameter1 the operand.
//  - 172 (`:5259–5281`): the `Parameter2` histogram and the 7/8-character resref split that decides
//    `onlyknown` (`Resource.length() == 8`).
// Method: the same bounded walk as effects.usage.bg2ee.test.js — the install's own `chitin.key`,
// every SPL and ITM row, the real importers, nothing sampled.
// Re-run: npm run mem:guard -- --limit 4G --label magic-37-immune-data -- node --test \
//   docs/tests/magic/effects.immune.bg2ee.test.js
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

/** Every op-101/172/206/267/324 record in the install, one `{ opcode, parameter1, parameter2, resource }`. */
async function scan() {
	const fs = new NodeFilesystem(fileURLToPath(new URL(DIR, BLOBS)));
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const WANTED = new Set([101, 172, 206, 267, 324]);
	const byArchive = new Map();
	const types = new Set([SClassID.IE_SPL_CLASS_ID, SClassID.IE_ITM_CLASS_ID]);
	for (const row of key.resources.values()) {
		if (!types.has(row.type)) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!byArchive.has(bifIndex)) byArchive.set(bifIndex, []);
		byArchive.get(bifIndex).push(row);
	}
	const found = [];
	let decoded = 0;
	for (const [index, rows] of byArchive) {
		const entries = await directory(fs, key.bifs[index].name);
		const file = await fs.open(key.bifs[index].name);
		for (const row of rows) {
			const entry = entries.get(row.locator & 0x3fff);
			if (!entry) continue;
			const bytes = await file.read(entry.offset, entry.length);
			const want = row.type === SClassID.IE_SPL_CLASS_ID ? "SPL " : "ITM ";
			if (String.fromCharCode(...bytes.subarray(0, 4)) !== want) continue;
			decoded++;
			const effects =
				want === "SPL " ? splEffects(bytes, row.resRef) : itmEffects(bytes, row.resRef);
			for (const fx of effects) if (WANTED.has(fx.opcode)) found.push(fx);
		}
		await file.close();
	}
	return { decoded, found };
}

const census = await (skip ? null : scan());
const rows = (opcode) => (census?.found ?? []).filter((fx) => fx.opcode === opcode);
const histogram = (list, key) => {
	const out = new Map();
	for (const fx of list) out.set(fx[key], (out.get(fx[key]) ?? 0) + 1);
	return out;
};

test("the walk decodes the whole install", { skip }, () => {
	assert.equal(census.decoded, 4515, "every SPL and ITM row of the retail KEY");
});

test("101: Parameter1 is always 0, and Parameter2 carries 58 distinct blocked opcodes", {
	skip,
}, () => {
	const list = rows(101);
	assert.equal(list.length, 2329);
	assert.deepEqual(
		list.filter((fx) => fx.parameter1 !== 0).length,
		0,
		"the protected opcode is never in Parameter1",
	);
	const blocked = histogram(list, "parameter2");
	assert.equal(blocked.size, 58);
	assert.deepEqual([...blocked].sort((a, b) => a[0] - b[0]).slice(0, 4), [
		[1, 2],
		[3, 49],
		[5, 110],
		[6, 1],
	]);
	assert.equal(blocked.get(299), 5, "the tail of the range op 101 blocks");
});

test("206: no parameter is read, so the data carries none", { skip }, () => {
	const list = rows(206);
	assert.equal(list.length, 2346);
	assert.equal(histogram(list, "parameter2").get(0), 1587, "Parameter2 is 0 in 1587 records");
	assert.equal(
		list.filter((fx) => fx.parameter1 === 0xffffffff).length,
		1413,
		"and Parameter1 is 0xFFFFFFFF in 1413 of them — a field nothing reads",
	);
});

test("267: Parameter1 is a strref in every record, and Parameter2 is junk the handler zeroes", {
	skip,
}, () => {
	const list = rows(267);
	assert.equal(list.length, 2275);
	assert.equal(list.filter((fx) => !fx.parameter1).length, 0, "a 267 record always names a string");
	assert.ok(
		list.filter((fx) => fx.parameter2 !== 0).length > 0,
		"and many carry a second value the handler discards (:7332–7336)",
	);
});

test("324: Parameter2 indexes the spellprot row, Parameter1 is the operand", { skip }, () => {
	const list = rows(324);
	assert.equal(list.length, 436);
	const types = [...histogram(list, "parameter2").keys()].sort((a, b) => a - b);
	assert.deepEqual(types, [0, 2, 15, 19, 22, 25, 43, 55, 76, 77, 104, 105, 106, 113, 144]);
	assert.equal(
		list.filter((fx) => fx.parameter2 === 104).length,
		133,
		"the 'anything' row is the busiest — its operand is Parameter1",
	);
});

test("172: the Parameter2 histogram and the 7/8-character split behind onlyknown", { skip }, () => {
	const list = rows(172);
	assert.equal(list.length, 1011);
	assert.deepEqual(
		[...histogram(list, "parameter2")].sort((a, b) => a[0] - b[0]),
		[
			[0, 977],
			[1, 17],
			[3, 17],
		],
		"3 is not a case, so it takes the default arm with 0",
	);
	const lengths = histogram(
		list.map((fx) => ({ len: String(fx.resource).length })),
		"len",
	);
	assert.deepEqual(
		[...lengths].sort((a, b) => a[0] - b[0]),
		[
			[7, 950],
			[8, 61],
		],
		"`onlyknown = Resource.length() == 8` fires for 61 records, not for 950",
	);
});
