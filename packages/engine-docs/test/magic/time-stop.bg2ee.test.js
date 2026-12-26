// SPDX-License-Identifier: GPL-2.0-or-later
// The BG2:EE row of packages/engine-docs/mechanics/magic/time-stop.md's spell survey, re-derived from the
// installed chitin.key rather than copied: 1648 indexed SPL, all 1648 carrying the exact
// eight-byte "SPL V1  " signature, 7 files that reference opcode 231, at most one such record per
// file, the raw timing-0 durations 8/14/20/28/36/72 and one timing-1 record whose raw duration is
// zero (the table's ambiguous "0" — IWD:EE's "none" is the absence of a timing-1 record).
// The walk is the page's own three steps: header fields at 0x64/0x68 (ability table address and
// count), 0x6A (feature pool address), 0x6E/0x70 (casting index and count); 40-byte abilities with
// the effect count at +30 and first index at +32; 48-byte feature records with the opcode word at
// +0, the timing byte at +12 and the duration dword at +14 (SPLImporter.cpp:124–129,202–215).
import assert from "node:assert/strict";
import test from "node:test";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const SPL = {
	abilityTable: 0x64,
	abilityCount: 0x68,
	featurePool: 0x6a,
	castStart: 0x6e,
	castCount: 0x70,
};
const ABILITY_SIZE = 40;
const FEATURE_SIZE = 48;
const TIMESTOP = 231;

test("stock BG2:EE: the survey row — 1648 SPL, 7 with opcode 231, timing 0 at 8/14/20/28/36/72", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const survey = { files: 0, exact: 0, with231: 0, durations: new Map() };
	const decoder = new TextDecoder("latin1");
	for await (const { name, bytes } of indexedBG2EE((entry) => entry.type === 0x3ee)) {
		survey.files++;
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		assert.equal(decoder.decode(bytes.subarray(0, 8)), "SPL V1  ", `${name}: signature`);
		survey.exact++;
		const abilityOffset = view.getUint32(SPL.abilityTable, true);
		const abilityCount = view.getUint16(SPL.abilityCount, true);
		const poolOffset = view.getUint32(SPL.featurePool, true);
		// The page's union of the casting range and every ability's range, each index once.
		const indices = new Set();
		const take = (first, count) => {
			for (let i = 0; i < count; i++) indices.add(first + i);
		};
		take(view.getUint16(SPL.castStart, true), view.getUint16(SPL.castCount, true));
		for (let i = 0; i < abilityCount; i++) {
			const at = abilityOffset + i * ABILITY_SIZE;
			assert.ok(at + ABILITY_SIZE <= bytes.byteLength, `${name}: ability ${i} inside the file`);
			take(view.getUint16(at + 32, true), view.getUint16(at + 30, true));
		}
		let hits = 0;
		for (const index of indices) {
			const at = poolOffset + index * FEATURE_SIZE;
			assert.ok(at + FEATURE_SIZE <= bytes.byteLength, `${name}: feature ${index} inside`);
			if (view.getUint16(at, true) !== TIMESTOP) continue;
			hits++;
			const timing = view.getUint8(at + 12);
			if (!survey.durations.has(timing)) survey.durations.set(timing, new Set());
			survey.durations.get(timing).add(view.getUint32(at + 14, true));
		}
		assert.ok(hits <= 1, `${name}: one referenced opcode-231 record at most`);
		if (hits) survey.with231++;
	}
	assert.equal(survey.files, 1648, "indexed SPL of type 0x03EE");
	assert.equal(survey.exact, 1648, "every one has the exact signature");
	assert.equal(survey.with231, 7, "files that reference opcode 231");
	assert.deepEqual(
		[...survey.durations.keys()].sort((a, b) => a - b),
		[0, 1],
	);
	assert.deepEqual(
		[...survey.durations.get(0)].sort((a, b) => a - b),
		[8, 14, 20, 28, 36, 72],
		"timing 0 duration fields, in seconds",
	);
	assert.deepEqual([...survey.durations.get(1)], [0], "one raw timing-1 duration field of 0");
});
