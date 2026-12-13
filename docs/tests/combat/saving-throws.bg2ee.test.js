// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseSpl } from "../../../packages/engine/src/plugins/SPLImporter/SPLImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

test("stock BG2:EE distinct referenced SPL features preserve masks and signed bonuses", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const counts = {
		files: 0,
		rows: 0,
		selected: 0,
		mr: 0,
		negative: 0,
		positive: 0,
		upper: 0,
		multi: 0,
		highSpecial: 0,
	};
	const samples = {};
	for await (const file of indexedBG2EE((e) => e.type === 0x3ee)) {
		const spell = parseSpl(file);
		counts.files++;
		const rows = new Map();
		function add(first, effects) {
			for (const [i, fx] of effects.entries()) rows.set(first + i, fx);
		}
		add(spell.castingFeatureOffset, spell.castingFeatures);
		for (const h of spell.extHeaders) add(h.featureOffset, h.effects);
		const bytes = new DataView(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength);
		for (const [i, fx] of rows) {
			const offset = bytes.getUint32(0x6a, true) + 48 * i;
			const mask = fx.savingThrowType,
				bonus = fx.savingThrowBonus | 0;
			assert.equal(mask, bytes.getUint32(offset + 36, true));
			assert.equal(bonus, bytes.getInt32(offset + 40, true));
			counts.rows++;
			const low = mask & 31;
			if (low) {
				counts.selected++;
				if (low & (low - 1)) counts.multi++;
				if (fx.resistance === 1) counts.mr++;
				if (bonus < 0) counts.negative++;
				if (bonus > 0) counts.positive++;
			} else if (mask) counts.upper++;
			if (fx.isSaveForHalfDamage) counts.highSpecial++;
			const name = file.name.toUpperCase();
			if ((name === "SPWI213" && i === 0) || (name === "SPWI304" && i === 1))
				samples[name] = [fx.opcode, mask, bonus, fx.resistance];
		}
	}
	assert.deepEqual(counts, {
		files: 1648,
		rows: 31529,
		selected: 3052,
		mr: 2649,
		negative: 1256,
		positive: 207,
		upper: 127,
		multi: 0,
		highSpecial: 0,
	});
	assert.deepEqual(samples, { SPWI213: [39, 4, 2, 1], SPWI304: [12, 0x1000001, 0, 1] });
});
