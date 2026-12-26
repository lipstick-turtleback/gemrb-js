// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/casting-time.md § "The other clock" / the CastingSpeedModifier arm:
// the page used to say the retail reach of `Parameter2 == 2` was unmeasured. This file measures it.
// Method: read each install's own `chitin.key`, walk **every** SPL and ITM row it lists, decode the
// record with the real importers (SPLImporter/ITMImporter) and count the op-189 effects by their
// `Parameter2`. Nothing is sampled: the decoded count must equal the KEY count, and the only
// allowed skip is the demo's zero-filled `MISCBF` stub (asserted by name).
// Oracle for the opcode's meaning: `FXOpcodes.cpp:5556–5564` (fx_castingspeed_modifier, 0xbd) and
// IESDP `_opcodes/op189.html` — Type 0 increments MENTALSPEED, Type 1 sets every spell's casting
// time, Type 2 caps a casting time above the value ("tested only for BGEE", says its note).
// Re-run: npm run mem:guard -- --limit 3G --label casting-corpus -- node --test \
//   docs/tests/magic/casting-time.corpus.test.js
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

const CASTING_SPEED = 189; // 0xbd, unhardcoded/bg2ee/effects.ids:191
const BLOBS = new URL("../../../_blobs_/", import.meta.url);
const INSTALLS = {
	bg2ee: "Baldur's Gate II Enhanced Edition/",
	demo: "bg2-demo/game/",
};
// The demo counts as missing outside `npm run test:demo` (GRB_TEST_DATA=1).
const missing = Object.entries(INSTALLS).filter(
	([label, dir]) =>
		(label === "demo" && process.env.GRB_TEST_DATA !== "1") ||
		!existsSync(fileURLToPath(new URL(`${dir}chitin.key`, BLOBS))),
);
const absent = (label) => missing.some(([k]) => k === label);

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

/** Walk one class of resource in one install; bounded by the KEY, one archive open at a time. */
async function scan(dir, type, decode) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(dir, BLOBS)));
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const byArchive = new Map();
	let listed = 0;
	for (const row of key.resources.values()) {
		if (row.type !== type) continue;
		listed++;
		const { bifIndex } = splitLocator(row.locator);
		if (!byArchive.has(bifIndex)) byArchive.set(bifIndex, []);
		byArchive.get(bifIndex).push(row);
	}
	const byParameter2 = new Map();
	const carriers = new Map();
	const skipped = [];
	let decoded = 0;
	for (const [index, rows] of byArchive) {
		const entries = await directory(fs, key.bifs[index].name);
		const file = await fs.open(key.bifs[index].name);
		for (const { resRef, locator } of rows) {
			const entry = entries.get(locator & 0x3fff);
			if (!entry) {
				skipped.push(resRef);
				continue;
			}
			const bytes = await file.read(entry.offset, entry.length);
			let effects;
			try {
				effects = decode(bytes, resRef);
			} catch (error) {
				skipped.push(resRef);
				continue;
			}
			decoded++;
			for (const fx of effects) {
				if (fx.opcode !== CASTING_SPEED) continue;
				byParameter2.set(fx.parameter2, (byParameter2.get(fx.parameter2) ?? 0) + 1);
				carriers.set(
					resRef.toUpperCase(),
					[fx.parameter1, fx.parameter2].map((v) => v >>> 0),
				);
			}
		}
		await file.close();
	}
	return { listed, decoded, skipped, byParameter2, carriers };
}

let census;
async function corpus() {
	census ??= Promise.all(
		Object.entries(INSTALLS)
			.filter(([label]) => !absent(label))
			.map(async ([label, dir]) => [
				label,
				{
					spl: await scan(dir, SClassID.IE_SPL_CLASS_ID, splEffects),
					itm: await scan(dir, SClassID.IE_ITM_CLASS_ID, itmEffects),
				},
			]),
	).then(Object.fromEntries);
	return census;
}

test("BG2:EE: every shipped SPL and ITM is decoded, and op 189 appears eight times", {
	skip: absent("bg2ee") ? "no BG2:EE install" : false,
}, async () => {
	const { bg2ee } = await corpus();
	assert.equal(bg2ee.spl.listed, 1648, "SPL rows in the retail chitin.key");
	assert.equal(bg2ee.spl.decoded, 1648, "every one of them decodes — no sampling");
	assert.equal(bg2ee.itm.listed, 2867);
	assert.equal(bg2ee.itm.decoded, 2867);
	assert.deepEqual(bg2ee.spl.skipped, []);
	assert.deepEqual(bg2ee.itm.skipped, []);
	// the five spell-side records: MARW201 (a four-header monster ability, +1..+4) and
	// SPWM104's −2 (0xfffffffe), all Type 0
	assert.deepEqual(
		Object.fromEntries(bg2ee.spl.carriers),
		{ MARW201: [4, 0], SPWM104: [4294967294, 0] },
		"MARW201 is visited four times; the last write wins, the count below is what matters",
	);
	assert.deepEqual(Object.fromEntries(bg2ee.itm.carriers), {
		AMUL21: [1, 0],
		DWCHAN01: [1, 0],
		WA2ROBE: [4, 0],
	});
});

test("the demo: the same eight-record picture on the classic discs", {
	skip: absent("demo") ? "the demo runs only under `npm run test:demo` with its data" : false,
}, async () => {
	const { demo } = await corpus();
	assert.equal(demo.spl.listed, 965);
	assert.equal(demo.spl.decoded, 965);
	assert.equal(demo.itm.listed, 1942);
	assert.equal(demo.itm.decoded, 1941, "one row is not an ITM at all");
	assert.deepEqual(demo.itm.skipped, ["MISCBF"], "the demo's zero-filled stub entry");
	assert.deepEqual(Object.fromEntries(demo.spl.carriers), {
		MARW201: [4, 0],
		SPWM104: [4294967294, 0],
	});
	assert.deepEqual(Object.fromEntries(demo.itm.carriers), { AMUL21: [1, 0], DWCHAN01: [1, 0] });
});

test("no shipped record anywhere carries Parameter2 == 2 — the cap arm never fires", {
	skip: missing.length ? `missing ${missing.map(([k]) => k).join(", ")}` : false,
}, async () => {
	const data = await corpus();
	const counts = [];
	for (const [label, sides] of Object.entries(data)) {
		for (const [kind, side] of Object.entries(sides)) {
			const total = [...side.byParameter2.values()].reduce((a, b) => a + b, 0);
			counts.push([`${label}.${kind}`, total, Object.fromEntries(side.byParameter2)]);
		}
	}
	// 5 + 3 + 5 + 2 op-189 records in the whole two-install corpus, every one of them Type 0.
	assert.deepEqual(counts, [
		["bg2ee.spl", 5, { 0: 5 }],
		["bg2ee.itm", 3, { 0: 3 }],
		["demo.spl", 5, { 0: 5 }],
		["demo.itm", 2, { 0: 2 }],
	]);
	const capRecords = counts.reduce((sum, [, , by]) => sum + (by[2] ?? 0), 0);
	const setRecords = counts.reduce((sum, [, , by]) => sum + (by[1] ?? 0), 0);
	assert.equal(capRecords, 0, "Parameter2 == 2 (IESDP Type 2, the cap)");
	assert.equal(setRecords, 0, "Parameter2 == 1 (IESDP Type 1, set every spell's time)");
	assert.equal(
		missing.length,
		0,
		`both installs were read (missing: ${missing.map(([k]) => k).join(",")})`,
	);
});
