// r1928 — the method census as the report's measured column (LB-1).
//
// `scripts/port-methods.mjs` used to run only as a CLI. The generated report needs the same
// numbers beside the hand `portPercent`, because the two say different things: the census
// counts upstream method *names* that resolve in the engine, the hand percentage assesses
// body fidelity. LB-1 is that the hand values lag the census (68 % vs 87/87 on
// `core/Inventory.cpp`), and the fix is to publish both rather than to guess a new number.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { censusMethods } from "./port-methods.mjs";

test("r1928: every upstream method of the class-based partial files resolves", () => {
	const rows = censusMethods();
	assert.ok(rows.length >= 20, `only ${rows.length} files measured`);
	for (const r of rows) {
		assert.equal(r.missing, 0, `${r.rel} is missing ${r.missingMethods.join(", ")}`);
		assert.equal(r.methodPercent, 100, `${r.rel} does not resolve 100% of its methods`);
	}
	const total = rows.reduce((s, r) => s + r.total, 0);
	const present = rows.reduce((s, r) => s + r.present, 0);
	assert.equal(present, total);
	// Pinned so a ledger/oracle change that drops a name fails loudly instead of
	// silently shrinking the measured population.
	assert.equal(total, 1259);
});

test("r1928: a single-file census keeps the hand percentage beside the measurement", () => {
	const rows = censusMethods({ only: "core/Inventory.cpp" });
	assert.equal(rows.length, 1, "the filter selects exactly one record");
	const [inv] = rows;
	assert.equal(inv.rel, "core/Inventory.cpp");
	assert.equal(inv.total, 87);
	assert.equal(inv.present, 87);
	assert.deepEqual(inv.missingMethods, []);
	assert.equal(typeof inv.oldPercent, "number", "the ledger assessment is still reported");
	assert.equal(typeof inv.loc, "number");
});

test("r1928: an unknown file selects nothing rather than falling back to everything", () => {
	assert.deepEqual(censusMethods({ only: "core/NotAFile.cpp" }), []);
});
