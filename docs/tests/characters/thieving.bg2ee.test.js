// SPDX-License-Identifier: GPL-2.0-or-later
// Stock BG2:EE STRMOD/STRMODEX: the bend-bars column the bash difficulty is rolled
// against (mechanics/characters/thieving.md). The engine computes
// strmod[2 × 26 + str] + strmodex[2 × 101 + ex] (Interface.cpp:3955–3970), so the
// tables' own row count is part of the arithmetic and is pinned here too.
import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "../../../packages/engine/src/plugins/2DAImporter/2DAImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

test("stock BG2:EE strength tables give a human at most +45 to bend bars", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const tables = {};
	for await (const file of indexedBG2EE(
		(e) => e.type === 0x3f4 && (e.resRef === "STRMOD" || e.resRef === "STRMODEX"),
	)) {
		tables[file.name] = parse2da(new TextDecoder().decode(file.bytes), file.name);
	}
	const strmod = tables.STRMOD;
	const strmodex = tables.STRMODEX;
	// MaximumAbility is 25, so strmod has rows 0…25 and the column stride is 26
	assert.equal(strmod.rowCount, 26);
	assert.equal(strmodex.rowCount, 101);
	const cell = (tm, row, column) => Number.parseInt(tm.queryField(row, column), 10);
	// GetStrengthBonus(column 2 = bend bars / lift gates, value, ex)
	const bendBars = (value, ex = 0) =>
		cell(strmod, Math.min(value, 25), 2) +
		(value === 18 ? cell(strmodex, Math.min(ex, 100), 2) : 0);
	assert.equal(bendBars(10), 10);
	assert.equal(bendBars(17), 18);
	// the only ability with an extension row: 18/00 is +20, 18/50 +25, 18/100 +45
	assert.equal(bendBars(18, 0), 20);
	assert.equal(bendBars(18, 50), 25);
	assert.equal(bendBars(18, 100), 45);
	assert.equal(bendBars(19), 50, "19 already exceeds every 18/xx");
	// a bash rolls 1d10 + that bonus, so the best a human can roll is 55
	const best = (value, ex) => 10 + bendBars(value, ex);
	assert.equal(best(18, 0), 30);
	assert.equal(best(18, 100), 55);
	// ... and difficulty 56 is therefore bash-proof for an unmodified human
	assert.equal(55 < 56, true);
});
