// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	importSpell,
	parseSpl,
} from "../../../packages/engine/src/plugins/SPLImporter/SPLImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

test("indexed BG2:EE abilities retain level breakpoints, zero counts and overlapping feature references", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const targets = Array(10).fill(0),
		reused = [],
		firstHigh = [];
	let files = 0,
		headers = 0,
		zero = 0,
		multiple = 0,
		casting = 0,
		withCast = 0;
	const levels = {};
	for await (const file of indexedBG2EE((e) => e.type === 0x3ee)) {
		const name = file.name.toUpperCase();
		const p = parseSpl(file),
			spell = importSpell(p);
		const data = new DataView(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength);
		files++;
		assert.equal(p.version, 1);
		assert.equal(p.flags & 64, 0);
		// spl-format.md's fixed-header table: the ability table is (offset A at 0x64, count N at
		// 0x68), so N is the header's own word — a parser that read the count from the wrong
		// offset, or clamped it, would disagree here on some shipped spell.
		assert.equal(p.extHeaders.length, data.getUint16(0x68, true), `${name}: N at 0x68`);
		if (p.extHeaders.length > 1) multiple++;
		if (p.castingFeatures.length) withCast++;
		const used = new Set();
		for (const [i, fx] of p.castingFeatures.entries()) {
			assert.equal(fx.target, 1);
			casting++;
			used.add(p.castingFeatureOffset + i);
		}
		if (p.extHeaders[0].requiredLevel > 1) firstHigh.push([name, p.extHeaders[0].requiredLevel]);
		if (name === "SPWI112" || name === "SPWI304")
			levels[name] = p.extHeaders.map((h) => h.requiredLevel);
		for (const [i, h] of p.extHeaders.entries()) {
			headers++;
			const base = p.extHeaderOffset + 40 * i;
			if (!data.getUint8(base + 13)) zero++;
			assert.equal(h.targetNumber, data.getUint8(base + 13) || 1);
			assert.equal(data.getUint16(base + 20, true), 0);
			assert.ok(h.requiredLevel <= 255);
			assert.equal(spell.getHeaderIndexFromLevel(h.requiredLevel), i);
			if (i > 0) assert.equal(spell.getHeaderIndexFromLevel(h.requiredLevel - 1), i - 1);
			for (const [j, fx] of h.effects.entries()) {
				targets[fx.target]++;
				const k = h.featureOffset + j;
				if (used.has(k)) reused.push([name, k]);
				used.add(k);
			}
		}
	}
	assert.deepEqual(
		{ files, headers, zero, multiple, casting, withCast },
		{ files: 1648, headers: 4184, zero: 4183, multiple: 263, casting: 50, withCast: 37 },
	);
	assert.deepEqual(targets, [0, 13185, 17093, 601, 135, 15, 437, 0, 8, 7]);
	assert.deepEqual(firstHigh, [["SPWI999", 5]]);
	assert.deepEqual(
		reused.sort(([a], [b]) => a.localeCompare(b)),
		[
			["OHBWI302", 0],
			["OHBWI304", 1],
		],
	);
	assert.deepEqual(levels, { SPWI112: [1, 3, 5, 7, 9], SPWI304: [1, 6, 7, 8, 9, 10] });
});
