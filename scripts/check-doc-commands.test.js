// Pins for scripts/check-doc-commands.mjs.
//
// A page that tells the reader to run something makes a claim about the tree. Nothing checked
// it, and the tree carried one `npm run` name that no longer existed plus eight `scripts/*.mjs`
// paths named as evidence and since deleted. The gate must (a) see the real tree clean, (b)
// report a stale name with its page and line, (c) leave history alone, and (d) stay honest when
// a line marks the command as retired.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
	chainGates,
	chainSteps,
	checkDocCommands,
	checkGateTable,
	FLOOR,
	GATE_FLOOR,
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

const PACKAGE = JSON.stringify({ scripts: { check: "x", "test:docs": "y" } });

test("the real docs tree names only commands that exist", () => {
	const report = checkDocCommands();
	assert.ok(
		report.commands >= FLOOR,
		`the scan sees ${report.commands} command claims (floor ${FLOOR}) — a broken scanner must not look clean`,
	);
	assert.deepEqual(report.missing, []);
});

test("a stale npm script and a deleted scripts/ path are reported with page and line", () => {
	const root = tree({
		"package.json": PACKAGE,
		"scripts/real.mjs": "// real\n",
		"docs/page.md":
			"ok npm run check\n\nnpm run gone:away\nsee scripts/real.mjs and `scripts/gone.mjs`\n",
	});
	try {
		const report = checkDocCommands(root);
		assert.equal(report.pages, 1);
		assert.deepEqual(
			report.missing.map((m) => [m.line, m.name, m.kind]),
			[
				[3, "npm run gone:away", "npm"],
				[4, "scripts/gone.mjs", "path"],
			],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("history keeps its dead commands, and a line may mark a command retired", () => {
	const root = tree({
		"package.json": PACKAGE,
		"docs/engine/archive/old.md": "npm run test:e2e\nsee scripts/probe-gone.mjs\n",
		"docs/engine/decisions.md": "npm run test:e2e\n",
		"docs/engine/found-issues-archive.md": "see scripts/probe-gone.mjs\n",
		"docs/live.md":
			"npm run test:e2e — retired, e2e is skipped (rule 8)\nsee scripts/gone.mjs, removed in round 900\n",
	});
	try {
		assert.deepEqual(checkDocCommands(root).missing, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a command claim inside a code fence is checked too", () => {
	const root = tree({
		"package.json": PACKAGE,
		"docs/page.md": "```sh\nnpm run check\nnpm run missing:name\n```\n",
	});
	try {
		assert.deepEqual(
			checkDocCommands(root).missing.map((m) => m.name),
			["npm run missing:name"],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

// ── the gate table in docs/engine/README.md ─────────────────────────────────────────────────
// The table is the reader's map from "what is gated" to "which gate". It cannot live in
// docs/tests/ (coverage.js refuses a test with no mechanics page), so its consistency rule lives
// here: every gate in the `check` chain has a row, and every test a row names exists.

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
		assert.deepEqual(report.missing, ["gate-b"]);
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
	assert.equal(
		steps.length,
		25,
		`the chain parses ${steps.length} step(s) — the scan and package.json disagree`,
	);
	assert.deepEqual(steps[0], { name: "biome", flags: "check ." }, "step 1 is the tool row");
	assert.deepEqual(steps.at(-1), { name: "verify-status.mjs", flags: "--strict" });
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
		assert.deepEqual(report.missing, ["gate-b"], "the basename rule still reports gate-b");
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

test("tableStep reads the executable out of a row, and ignores everything that is not one", () => {
	assert.deepEqual(tableStep("| 6 | `port-depth.mjs --check` | class | — |"), {
		row: 6,
		name: "port-depth.mjs",
		flags: "--check",
	});
	assert.deepEqual(tableStep('| 2 | `prettier --check "**/*.md"` | class | tool |'), {
		row: 2,
		name: "prettier",
		flags: '--check "**/*.md"',
	});
	assert.equal(tableStep("| --- | --- | --- | --- |"), null);
	assert.equal(tableStep("A paragraph about `gate-a.mjs`."), null);
	// A row whose gate cell is not a code span still yields a step, so it mismatches loudly.
	assert.deepEqual(tableStep("| 3 | engine-purity.mjs | class | — |"), {
		row: 3,
		name: "engine-purity.mjs",
		flags: "",
	});
});
