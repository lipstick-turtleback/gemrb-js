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
	checkDocCommands,
	checkGateTable,
	FLOOR,
	GATE_FLOOR,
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
