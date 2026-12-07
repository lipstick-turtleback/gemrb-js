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
import { loadManifest } from "./manifest-io.mjs";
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

test("r1945: the measured population is explicit, so a finished file stays measured (LB-4)", () => {
	const rows = censusMethods();
	const manifest = loadManifest();
	const flagged = Object.entries(manifest.files)
		.filter(([, rec]) => rec.methodsCensus === true)
		.map(([rel]) => rel)
		.sort();
	assert.equal(flagged.length, 20, "twenty class-based files opt in to the census");
	assert.deepEqual(
		rows.map((r) => r.rel).sort(),
		flagged,
		"the census measures exactly the flagged records — not `status === partial`",
	);
	for (const rel of flagged) {
		const rec = manifest.files[rel];
		assert.equal(rec.kind, "port", `${rel} is a mechanical port`);
		assert.ok(rec.target, `${rel} names its target file`);
	}
	// `core/Scriptable/Container.cpp` is `ported` (r1944/1945) and must stay in the
	// population: a status flip used to drop it, shrinking the evidence.
	const container = rows.find((r) => r.rel === "core/Scriptable/Container.cpp");
	assert.ok(container, "a ported file is still measured");
	assert.equal(container.missing, 0);
	assert.equal(container.total, 13);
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
