// SPDX-License-Identifier: GPL-2.0-or-later
// port-methods-coverage.test.js — pins CO-2: the method census must carry its denominator.
//
// Every wave report quotes "1 259/1 259 methods, 0 missing". The census only scans the ledger
// records that opt in (`methodsCensus: true`) *and* are `kind: "port"` — 20 of 492 records and
// 20 of the 177 oracle TUs that declare class methods. The counted line now travels with the
// TOTAL, so the ratio cannot be quoted bare again.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { loadManifest } from "./manifest-io.mjs";
import {
	censusCoverage,
	censusMethods,
	formatCoverage,
	oracleTusWithClassMethods,
} from "./port-methods.mjs";

const SCRIPT = new URL("./port-methods.mjs", import.meta.url).pathname;
// One census for the whole file: every case reads the same measured population.
const ROWS = censusMethods();

test("the coverage counts partition the ledger: measured + outside = every record", () => {
	const rows = ROWS;
	const coverage = censusCoverage(rows);
	const manifest = loadManifest();
	const records = Object.keys(manifest.files).length;
	assert.equal(coverage.records, records, "every ledger record is counted");
	assert.equal(coverage.measured, rows.length, "the measured population is the census's rows");
	const outside = Object.values(coverage.outsideByKind).reduce((a, b) => a + b, 0);
	assert.equal(
		coverage.measured + outside,
		coverage.records,
		"nothing falls between the measured and the excluded",
	);
	assert.deepEqual(
		coverage.skipped,
		[],
		"no record opts in and is then skipped — a skipped opt-in is a ledger defect, not a number",
	);
	assert.equal(
		coverage.methods,
		rows.reduce((sum, r) => sum + r.total, 0),
		"the method total is the census's own",
	);
	assert.equal(
		coverage.missing,
		rows.reduce((sum, r) => sum + r.missing, 0),
		"the missing total is the census's own",
	);
});

test("the excluded kinds are named, not swallowed (the 1 259/1 259 shape)", () => {
	const coverage = censusCoverage(ROWS);
	for (const kind of ["port", "seam", "parser"]) {
		assert.ok(coverage.outsideByKind[kind] > 0, `${kind} records sit outside the census`);
	}
	assert.ok(
		coverage.measured < coverage.records,
		"the measured population is smaller than the ledger — that is the denominator",
	);
});

test("formatCoverage states both denominators and the skipped count", () => {
	const coverage = censusCoverage();
	const line = formatCoverage(coverage);
	assert.match(line, /^CENSUS: \d+\/\d+ method names, \d+ missing across \d+ ledger files/);
	assert.ok(line.includes(`covers ${coverage.optedIn} of ${coverage.records}`));
	for (const [kind, count] of Object.entries(coverage.outsideByKind)) {
		assert.ok(line.includes(`${kind} ${count}`), `${kind} is named with its count`);
	}
	if (coverage.oracleTus !== null) {
		assert.ok(
			line.includes(`${coverage.measured} of ${coverage.oracleTus} oracle TUs`),
			"the oracle-TU denominator is quoted",
		);
	}
	assert.ok(line.includes(`Skipped opted-in records: ${coverage.skipped.length}`));
});

test("oracleTusWithClassMethods is the population the audit quoted (177 at this checkout)", () => {
	const tus = oracleTusWithClassMethods();
	if (tus === null) {
		assert.ok(true, "no oracle checkout: the line says so instead of guessing (rule 2)");
		return;
	}
	assert.ok(tus > 0, "the oracle declares class methods somewhere");
	assert.ok(tus > censusCoverage().measured, "the census covers a fraction of those TUs");
});

test("an opted-in record the census cannot measure is reported with its reason", () => {
	const rows = ROWS;
	const dropped = rows[0].rel;
	const coverage = censusCoverage(rows.filter((r) => r.rel !== dropped));
	assert.equal(coverage.skipped.length, 1, "the dropped record is counted, not forgotten");
	assert.equal(coverage.skipped[0].rel, dropped);
	assert.ok(coverage.skipped[0].reason.length > 0, "the reason is stated");
	assert.match(formatCoverage(coverage), /Skipped opted-in records: 1/);
});

test("the CLI prints the counted line right after TOTAL (CO-2)", () => {
	const out = spawnSync(process.execPath, [SCRIPT], {
		encoding: "utf8",
		maxBuffer: 32 * 1024 * 1024,
	});
	assert.equal(out.status, 0, out.stderr);
	const lines = out.stdout.trimEnd().split("\n");
	const total = lines.findIndex((line) => line.startsWith("TOTAL:"));
	assert.ok(total >= 0, "the TOTAL line is still printed");
	assert.match(lines[total + 1], /^CENSUS: /, "and it never travels alone");
	const coverage = censusCoverage();
	assert.ok(
		lines[total + 1].includes(`${coverage.optedIn} of ${coverage.records} ledger records`),
		"the printed denominator is the measured one",
	);
});
