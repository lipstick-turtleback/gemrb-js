// SPDX-License-Identifier: GPL-2.0-or-later
// check-found-issues.test.js — pins the ledger guard (rule 18).
//
// The guard exists because the ledger contradicted itself: FA-23 stayed `open` for
// eleven rounds after its fix, and ST-10/ST-6/ST-8 each carried an `open` row beside
// their own `fixed` row. The tests below build fixture ledgers in exactly those
// shapes, because a guard that cannot reproduce the defect it was written for is
// decoration.
//
// One parsing case matters more than the rest: a finding cell may quote code with a
// pipe in it (`Flags & SF_HOSTILE || …`), so a positional split on `|` reports the
// wrong status. The status is read from the *last* cell, and a case pins that.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
	ARCHIVE,
	disposition,
	FIXED_CEILING,
	FLOORS,
	LIVE,
	parseRows,
	scanLedger,
} from "./check-found-issues.mjs";

const ROOT = join(import.meta.dirname, "..");
const HEAD =
	"| Id | Severity | Port location | Oracle | Finding | Status |\n| -- | -- | -- | -- | -- | -- |\n";
const NO_FLOORS = { total: 0, archive: 0 };

/** A ledger row with the pipes the real file uses. */
const row = (id, status, finding = "A finding.") =>
	`| ${id} | P2 | a.js | \`X.cpp:1\` | ${finding} | ${status} |`;

/** Build a throwaway repo: the two ledgers under docs/engine. */
function fixture(liveRows, archiveRows) {
	const root = mkdtempSync(join(tmpdir(), "grb-ledger-"));
	const write = (path, rows) => {
		mkdirSync(join(root, dirname(path)), { recursive: true });
		writeFileSync(join(root, path), `# Ledger\n\n## section\n\n${HEAD}${rows.join("\n")}\n`);
	};
	write(LIVE, liveRows);
	write(ARCHIVE, archiveRows);
	return root;
}

test("the repository's ledgers are consistent", () => {
	const { live, archive, problems } = scanLedger(ROOT);
	assert.deepEqual(problems, []);
	// The r2160 migration moved 78 all-fixed sections to the archive, so the two counts
	// crossed; both floors live in the guard and are asserted below.
	assert.ok(live.length + archive.length >= FLOORS.total, `live rows ${live.length}`);
	assert.ok(archive.length >= FLOORS.archive, `archive rows ${archive.length}`);
	assert.equal(disposition("*`open` (blocked: needs IWD2 data)*"), "open");
});

test("the status is the last cell, even when the finding quotes a pipe", () => {
	const text = `${HEAD}${row("FM-1", "`open`", "nonHostile is `!(Flags & SF_HOSTILE) || damage`")}\n`;
	const rows = parseRows(text);
	assert.equal(rows.length, 1);
	assert.equal(rows[0].id, "FM-1");
	assert.equal(rows[0].disposition, "open");
	assert.match(rows[0].status, /`open`/u);
});

test("one Id open and resolved in the live file is a contradiction", () => {
	const root = fixture([row("ST-10", "`disproven`"), row("ST-10", "`open`")], []);
	try {
		const { problems } = scanLedger(root, { floors: NO_FLOORS });
		assert.equal(problems.length, 1);
		assert.equal(problems[0].id, "ST-10");
		assert.match(problems[0].why, /one Id cannot be both/u);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a row still open after the archive recorded its fix is an error", () => {
	const root = fixture([row("FA-23", "`open`")], [row("FA-23", "`fixed r2108`")]);
	try {
		const { problems } = scanLedger(root, { floors: NO_FLOORS });
		assert.equal(problems.length, 1);
		assert.equal(problems[0].id, "FA-23");
		assert.match(problems[0].why, /archive already records its fix/u);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("an Id resolved twice with different dispositions is an error", () => {
	const root = fixture([], [row("GS-3", "`fixed r1900`"), row("GS-3", "`disproven r1963`")]);
	try {
		const { problems } = scanLedger(root, { floors: NO_FLOORS });
		assert.equal(problems.length, 1);
		assert.match(problems[0].why, /different dispositions \(fixed, disproven\)/u);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a consistent ledger and an Id in both files with one open row are clean", () => {
	const root = fixture(
		[row("FM-1", "`open`"), row("ST-21", "`open` (recorded)")],
		[row("FA-23", "`fixed r2108`"), row("ST-10", "`fixed r1920`")],
	);
	try {
		assert.deepEqual(scanLedger(root, { floors: NO_FLOORS }).problems, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a parse that finds too few rows fails instead of reporting a clean ledger", () => {
	const root = fixture([row("FM-1", "`open`")], [row("FA-1", "`fixed r1`")]);
	try {
		const { problems } = scanLedger(root);
		assert.equal(problems.length, 2);
		assert.match(problems[0].why, new RegExp(`below the ${FLOORS.total} floor`, "u"));
		assert.match(problems[1].why, new RegExp(`below the ${FLOORS.archive} floor`, "u"));
		// The floors moved when the id rule was widened: 472 archive rows and 7 live rows were
		// invisible to the old regex, so the whole corpus was 967 rows while the files held 1496.
		assert.deepEqual(FLOORS, { total: 1496, archive: 1444 });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("disposition reads the ledger's real spellings", () => {
	assert.equal(disposition("**fixed r1887** (`it held the wrong slot`)"), "fixed");
	assert.equal(disposition("`disproven r1963`"), "disproven");
	assert.equal(disposition("`verified clean r2118`"), "verified");
	assert.equal(disposition("`documented r1959`"), "other");
	assert.equal(disposition("`open` — 27/70 names fixed"), "open");
});

test("a wave row is a row: the audit id scheme is parsed and checked", () => {
	// Waves 16 and 17 file one row per auditor finding under `W<wave>-S<slice>-<nn>`.
	// Until wave 17's close the parser's id pattern was `^[A-Z]{2,4}-\d+$`, so all of
	// them were skipped: 45 wave-16 rows and 36 wave-17 rows carried a status that no
	// instrument read, and the ledger's row count did not move when they were filed.
	const rows = parseRows(
		`${HEAD}${row("W17-S6-01", "open")}\n${row("W16-S1-01", "fixed r1766")}\n`,
	);
	assert.deepEqual(
		rows.map((r) => [r.id, r.disposition]),
		[
			["W17-S6-01", "open"],
			["W16-S1-01", "fixed"],
		],
	);
	const root = fixture([row("W17-S4-01", "open")], [row("W17-S4-01", "fixed r2200")]);
	try {
		const { problems } = scanLedger(root, { floors: NO_FLOORS });
		assert.equal(problems.length, 1, "a wave row must be able to contradict itself");
		assert.equal(problems[0].id, "W17-S4-01");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a fixed row left in the open ledger is refused once the ceiling is passed", () => {
	const rows = (n) => Array.from({ length: n }, (_, i) => row(`FX-${i}`, "`fixed r2000`", "Done."));
	const ceiling = fixture(rows(FIXED_CEILING), []);
	assert.deepEqual(scanLedger(ceiling, { floors: NO_FLOORS }).problems, []);
	const over = fixture(rows(FIXED_CEILING + 1), []);
	const { problems } = scanLedger(over, { floors: NO_FLOORS });
	assert.equal(problems.length, 1);
	assert.match(problems[0].why, /above the 0 ceiling/);
	rmSync(ceiling, { recursive: true, force: true });
	rmSync(over, { recursive: true, force: true });
});

test("an id is any upper-case word chain ending in a number — the shape, not three listed schemes", () => {
	// The guard used to accept only `[A-Z]{2,4}-\d+` and two wave/round schemes, which silently
	// ignored 472 archive rows and 7 live ones (INDEX-1, ANCHOR-1, FLAKE-1, DONOTJUMP-1,
	// CITE-AA-1, MAPREND-DOC-1, TSTOP-1) until a count refused to move.
	const ids = [
		"FA-23",
		"ST-10",
		"W16-S1-01",
		"R20-DOC-01",
		"DONOTJUMP-1",
		"MAPREND-DOC-1",
		"CITE-AA-1",
		"S2-04-2",
	];
	const rows = parseRows(`${HEAD}${ids.map((id) => row(id, "`open`")).join("\n")}\n`);
	assert.deepEqual(
		rows.map((r) => r.id),
		ids,
	);
	// Not ids: prose, a bare word, a status word, a number alone.
	const notIds = ["Resolution", "open", "42", "R20", "see note"];
	const none = parseRows(`${HEAD}${notIds.map((id) => row(id, "`open`")).join("\n")}\n`);
	assert.deepEqual(none, []);
});

test("a row renamed to <id>-2 no longer collides with the id it was renamed from", () => {
	const root = fixture([], [row("S2-04", "`fixed r1749`"), row("S2-04-2", "`disproven`")]);
	try {
		const { problems } = scanLedger(root, { floors: NO_FLOORS });
		assert.deepEqual(problems, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
