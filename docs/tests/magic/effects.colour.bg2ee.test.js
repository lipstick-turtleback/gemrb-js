// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §"The colour writes — opcode 8, 9 and 50",
// §"`Protection:Animation` — opcode 296" and §"`VisualSpellHit` — opcode 141 (display-only)": the
// numbers the prose quotes about the *shipped* BG2:EE data, measured rather than asserted.
//  - Colour writes: `Parameter2 & 0xff` locations and `(Parameter2 >> 16) & 0xff` speeds, plus the
//    `0xff` global slot (`FXOpcodes.cpp:1304–1332`, `:2491–2500`; `Actor.cpp:8120–8152`).
//  - 296: the resrefs the `PlayVisualEffect` scan compares (case-insensitively, `FXOpcodes.cpp:6136–6139`),
//    their item/spell split, and the fact that `Parameter2` is not read by that record.
//  - 141: its type range and `Parameter1` anchor distribution, and the negative with a positive control:
//    BG2:EE ships **no** `shtable.2da`, so on this install every record takes GemRB's
//    `Unhandled Type` arm (`FXOpcodes.cpp:4612–4640`).
// Method: the same `indexedBG2EE` walk as the other `.bg2ee` chapter tests — every SPL and ITM row of
// the retail KEY, decoded through the real importers, nothing sampled.
// Re-run: GRB_TEST_DATA=1 npm run mem:guard -- --limit 4G --label magic38-colour-data -- node --test \
//   docs/tests/magic/effects.colour.bg2ee.test.js
import assert from "node:assert/strict";
import test from "node:test";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { parseItm } from "../../../packages/engine/src/plugins/ITMImporter/ITMImporter.js";
import { parseSpl } from "../../../packages/engine/src/plugins/SPLImporter/SPLImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const WANT = new Set([141, 296, 9, 8, 50]);
const SPL = SClassID.IE_SPL_CLASS_ID;
const ITM = SClassID.IE_ITM_CLASS_ID;
const TWO_DA = 0x3f4;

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

const found = [];
const twoDas = [];
let twoDaSignatures = 0;
let splCount = 0;
let itmCount = 0;
for await (const file of indexedBG2EE(
	(e) => e.type === SPL || e.type === ITM || e.type === TWO_DA,
)) {
	const signature = String.fromCharCode(...file.bytes.subarray(0, 4));
	if (signature === "SPL ") {
		splCount++;
		for (const fx of splEffects(file.bytes, file.name))
			if (WANT.has(fx.opcode)) found.push({ ...fx, from: "SPL" });
	} else if (signature === "ITM ") {
		itmCount++;
		for (const fx of itmEffects(file.bytes, file.name))
			if (WANT.has(fx.opcode)) found.push({ ...fx, from: "ITM" });
	} else {
		// Every 0x3f4 resource, decodable or not: the negative must cover the superset.
		twoDas.push(file.name.toLowerCase());
		if (signature === "2DA ") twoDaSignatures++;
	}
}

const by = (opcode) => found.filter((fx) => fx.opcode === opcode);
const histogram = (list, key) => {
	const out = new Map();
	for (const item of list) out.set(key(item), (out.get(key(item)) ?? 0) + 1);
	return out;
};
const top = (map, n = 2) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);

test("the walk decodes the install and sees its 2DA resources", () => {
	assert.equal(splCount, 1648, "SPL rows in chitin.key");
	assert.equal(itmCount, 2867, "ITM rows");
	assert.ok(twoDaSignatures > 0, "the 2DA arm decoded resources");
	// Positive control for the negative below: a 2DA this install certainly ships.
	assert.ok(twoDas.includes("clswpbon"), "clswpbon.2da is among them");
});

test("BG2:EE ships no shtable.2da, so op 141 is inert on this install", () => {
	assert.equal(twoDas.length, 611, "0x3f4 resources in the base KEY");
	assert.equal(twoDaSignatures, 457, "of which 457 carry the 2DA signature");
	assert.equal(
		twoDas.filter((name) => name === "shtable").length,
		0,
		"the table GemRB reads for op 141 is absent",
	);
	assert.equal(by(141).length, 1132, "yet the shipped records use the opcode heavily");
});

test("op 141: 32 distinct types over 0…39 and an effect-point anchor almost always", () => {
	const list = by(141);
	assert.equal(list.length, 1132);
	assert.equal(new Set(list.map((fx) => fx.from)).size, 2, "both spell and item records");
	const types = histogram(list, (fx) => fx.parameter2);
	assert.equal(types.size, 32);
	assert.deepEqual([Math.min(...types.keys()), Math.max(...types.keys())], [0, 39]);
	assert.equal(types.get(0), 17, "type 0 in 17 records");
	assert.equal(
		list.filter((fx) => fx.parameter1 === 0).length,
		1131,
		"Parameter1 is the anchor flag and retail leaves it 0",
	);
});

test("op 296: item-borne (408/569), 13 resref spellings collapsing to 8 names", () => {
	const list = by(296);
	assert.equal(list.length, 569);
	const sources = histogram(list, (fx) => fx.from);
	assert.deepEqual([sources.get("SPL"), sources.get("ITM")], [161, 408]);
	const resources = histogram(list, (fx) => String(fx.resource));
	assert.equal(resources.size, 13);
	const folded = new Set([...resources.keys()].map((name) => name.toLowerCase()));
	assert.equal(folded.size, 8, "five case pairs plus three single spellings");
	assert.ok(folded.has("spmindat") && folded.has("spconfus") && folded.has("cdhorror"));
	assert.equal(
		list.filter((fx) => fx.parameter2 !== 0).length > 0,
		true,
		"Parameter2 carries values no reader consults",
	);
	assert.equal(histogram(list, (fx) => fx.timingMode).get(2), 406, "equipping");
});

test("op 9: the location byte, the global 0xff slot and the speed byte", () => {
	const list = by(9);
	assert.equal(list.length, 495);
	const locations = histogram(list, (fx) => fx.parameter2 & 0xff);
	assert.equal(locations.get(0xff), 181, "the global slot");
	assert.deepEqual(
		[...locations.keys()].sort((a, b) => a - b),
		[0, 1, 2, 3, 4, 5, 6, 16, 17, 18, 20, 21, 37, 52, 53, 255],
	);
	const speeds = histogram(list, (fx) => (fx.parameter2 >> 16) & 0xff);
	assert.deepEqual(top(speeds), [
		[20, 145],
		[30, 42],
	]);
});

test("op 8 ignores the speed byte; op 50 always writes the global slot", () => {
	const steady = by(8);
	assert.equal(steady.length, 296);
	assert.deepEqual(
		[...histogram(steady, (fx) => (fx.parameter2 >> 16) & 0xff).keys()],
		[0],
		"no shipped op-8 record carries a speed — the handler forces -1 anyway",
	);
	const brief = by(50);
	assert.equal(brief.length, 243);
	const low = histogram(brief, (fx) => fx.parameter2 & 0xff);
	assert.deepEqual(top(low, 3), [
		[0, 228],
		[255, 14],
		[2, 1],
	]);
	assert.deepEqual(top(histogram(brief, (fx) => (fx.parameter2 >> 16) & 0xff)), [
		[20, 111],
		[25, 101],
	]);
});
