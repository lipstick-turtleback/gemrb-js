// Pins for the gate-table half of scripts/check-doc-commands.mjs.
//
// The gate table in docs/engine/README.md is a map of `npm run check`: one row per chain step, in
// chain order, naming the same executable with the same flags. Each row is checked here against a
// synthetic tree, so the laws do not depend on the real chain's current length. The command-claim
// half (stale `npm run` names, dead `scripts/*.mjs` paths) lives in check-doc-commands.test.js.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
	chainSteps,
	checkGateTable,
	GATE_FLOOR,
	ROOT,
	sameStep,
	stepLabel,
	stepPath,
	tableStep,
} from "./check-doc-commands.mjs";

/** A throwaway tree with the given relative files. */
function tree(files) {
	const root = mkdtempSync(join(tmpdir(), "grb-doccmd-"));
	for (const [path, body] of Object.entries(files)) {
		const target = join(root, path);
		mkdirSync(join(target, ".."), { recursive: true });
		writeFileSync(target, body);
	}
	return root;
}

const TABLE = "docs/engine/README.md";
test("the real gate table names every gate in the check chain", () => {
	const report = checkGateTable();
	assert.ok(report.gates >= GATE_FLOOR, `only ${report.gates} gate(s) parsed from the chain`);
	assert.deepEqual(report.missing, [], "a gate runs in `npm run check` but has no table row");
	assert.deepEqual(report.dead, [], "a table row names a test that does not exist");
});

test("a gate added to the chain without a row is reported", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: { check: "node scripts/gate-a.mjs && node scripts/gate-b.mjs --check" },
		}),
		[TABLE]: "| 1 | `gate-a.mjs` | class | `gate-a.test.js` |\n",
		"scripts/gate-a.test.js": "// pin\n",
	});
	try {
		const report = checkGateTable(root);
		assert.equal(report.gates, 2);
		assert.deepEqual(report.missing, ["gate-b.mjs"], "the empty row is named with its file");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a row whose test file is gone is reported with its line", () => {
	const root = tree({
		"package.json": JSON.stringify({ scripts: { check: "node scripts/gate-a.mjs" } }),
		[TABLE]: "# gates\n\n| 1 | `gate-a.mjs` | class | `gone-away.test.js` |\n",
	});
	try {
		const report = checkGateTable(root);
		assert.deepEqual(report.dead, [{ name: "gone-away.test.js", line: 3 }]);
		assert.deepEqual(report.missing, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a table that is gone is a failure, not a clean run", () => {
	const root = tree({
		"package.json": JSON.stringify({ scripts: { check: "node scripts/gate-a.mjs" } }),
	});
	try {
		assert.equal(checkGateTable(root).absent, true);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a row may carry the gate's flags inside the same code span", () => {
	const root = tree({
		"package.json": JSON.stringify({ scripts: { check: "node scripts/gate-a.mjs --check" } }),
		[TABLE]: "| 1 | `gate-a.mjs --check` | class | — |\n",
	});
	try {
		assert.deepEqual(checkGateTable(root).missing, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

// ---------------------------------------------------------------------------------------------------
// Wave 14: a row must BE the chain step it sits in — same executable, same flags, same position. The
// first version matched a basename anywhere on the page, so a row could name a real script the chain
// no longer calls (or drop the `--check` that makes the gate fail) and the page still read as a map
// of `npm run check`.

test("the real table matches the real chain row by row, flags included", () => {
	const report = checkGateTable();
	assert.deepEqual(report.mismatch, [], "a row is not the chain step in its position");
	const steps = chainSteps();
	// No fixed count: the chain grows, and a hard number here would fail for the wrong reason. What
	// must hold is that every step is a file the reader can open, that the ends are what they are,
	// and that the table has exactly one row per step (the mismatch loop already proves the pairing).
	assert.ok(steps.length >= 20, `the chain parses ${steps.length} step(s)`);
	for (const step of steps) {
		if (step.kind === "tool" || step.file.includes("*")) continue;
		assert.ok(
			statSync(join(ROOT, step.dir, step.file), { throwIfNoEntry: false }),
			`${step.dir}/${step.file} exists`,
		);
	}
	assert.equal(steps[0].file, "biome", "step 1 is the tool row");
	assert.equal(steps[0].flags, "check .");
	assert.equal(steps.at(-1).file, "verify-status.mjs");
	assert.equal(steps.at(-1).flags, "--strict");
});

test("a row that names a real file the chain does not run is a mismatch", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: { check: "node scripts/gate-a.mjs && node scripts/gate-b.mjs" },
		}),
		// `gate-c.mjs` exists (see below) and reads like a gate — but `npm run check` never calls it.
		"scripts/gate-c.mjs": "// real, uncalled\n",
		[TABLE]: "| 1 | `gate-a.mjs` | class | — |\n| 2 | `gate-c.mjs` | class | — |\n",
	});
	try {
		const report = checkGateTable(root);
		// The older claim still fires on its own: gate-b is named nowhere on this page.
		assert.deepEqual(report.missing, ["gate-b.mjs"], "the name rule still reports gate-b");
		assert.deepEqual(report.mismatch, [{ row: 2, chain: "gate-b.mjs", table: "gate-c.mjs" }]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a row that drops the flag the chain passes is a mismatch (the gate would not fail)", () => {
	const root = tree({
		"package.json": JSON.stringify({ scripts: { check: "node scripts/gate-a.mjs --check" } }),
		[TABLE]: "| 1 | `gate-a.mjs` | class | — |\n",
	});
	try {
		// `gate-a.mjs` without `--check` reports and exits 0 — exactly the weaker half of the row.
		assert.deepEqual(checkGateTable(root).mismatch, [
			{ row: 1, chain: "gate-a.mjs --check", table: "gate-a.mjs" },
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the order is a claim too: a swapped pair is two mismatches", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: { check: "node scripts/gate-a.mjs && node scripts/gate-b.mjs" },
		}),
		[TABLE]: "| 1 | `gate-b.mjs` | class | — |\n| 2 | `gate-a.mjs` | class | — |\n",
	});
	try {
		assert.deepEqual(checkGateTable(root).mismatch, [
			{ row: 1, chain: "gate-a.mjs", table: "gate-b.mjs" },
			{ row: 2, chain: "gate-b.mjs", table: "gate-a.mjs" },
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a chain step with no row at all is a mismatch, not only a missing name", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: { check: "node scripts/gate-a.mjs && node scripts/gate-b.mjs" },
		}),
		// gate-b is mentioned in prose, so the old basename rule passed it; the row itself is absent.
		[TABLE]: "| 1 | `gate-a.mjs` | class | — |\n\nSee `gate-b.mjs` for the rest.\n",
	});
	try {
		const report = checkGateTable(root);
		assert.deepEqual(report.missing, []);
		assert.deepEqual(report.mismatch, [{ row: 2, chain: "gate-b.mjs", table: "(no row)" }]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a dropped row is one defect at its own number, and the rows below keep theirs", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: {
				check: "node scripts/gate-a.mjs && node scripts/gate-b.mjs && node scripts/gate-c.mjs",
			},
		}),
		// Row 2 was deleted, rows 3 and 4 were not renumbered: the defect is the hole at 2, and row 3
		// still names chain step 3. Pairing by array index would blame row 3 for row 2's absence.
		[TABLE]: "| 1 | `gate-a.mjs` | class | — |\n| 3 | `gate-c.mjs` | class | — |\n",
	});
	try {
		const report = checkGateTable(root);
		assert.deepEqual(report.mismatch, [{ row: 2, chain: "gate-b.mjs", table: "(no row)" }]);
		assert.deepEqual(report.missing, ["gate-b.mjs"], "the row is gone, so the name is missing too");
		assert.deepEqual(report.order, [], "the numbers still ascend");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a row printed out of numeric order is reported with its line", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: {
				check: "node scripts/gate-a.mjs && node scripts/gate-b.mjs && node scripts/gate-c.mjs",
			},
		}),
		// Every number appears once and every number names its own step, so only the printed order is
		// wrong — and a table that reads 1, 3, 2 is not a map of a chain a reader can follow.
		[TABLE]:
			"| 1 | `gate-a.mjs` | c | — |\n| 3 | `gate-c.mjs` | c | — |\n| 2 | `gate-b.mjs` | c | — |\n",
	});
	try {
		const report = checkGateTable(root);
		assert.deepEqual(report.mismatch, []);
		assert.deepEqual(report.order, [{ row: 2, line: 3, previous: 3 }]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a row with no chain step is reported as extra, not swallowed", () => {
	const root = tree({
		"package.json": JSON.stringify({ scripts: { check: "node scripts/gate-a.mjs" } }),
		[TABLE]: "| 1 | `gate-a.mjs` | c | — |\n| 2 | `gate-b.mjs` | c | — |\n",
	});
	try {
		const report = checkGateTable(root);
		assert.deepEqual(report.mismatch, [], "step 1 still matches its row");
		assert.deepEqual(report.extra, [{ row: 2, table: "gate-b.mjs" }]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
