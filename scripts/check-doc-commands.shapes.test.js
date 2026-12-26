// Pins for how scripts/check-doc-commands.mjs reads a chain step and a table row.
//
// The chain is a string of `&&` steps and the table is markdown: the reader must find the same
// executable in `node --max-old-space-size=1024 scripts/x.mjs --check`, `node --test x.test.js`,
// `node --test scripts/*.test.js` and a `packages/engine-docs/test/` script, and must not confuse a bare
// `coverage.js` row with `packages/engine-docs/test/coverage.js`. The row↔step comparison lives in
// check-doc-commands.rows.test.js.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
	chainSteps,
	checkGateTable,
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

test("tableStep reads the executable out of a row, and ignores everything that is not one", () => {
	assert.deepEqual(tableStep("| 6 | `port-depth.mjs --check` | class | — |"), {
		row: 6,
		name: "port-depth.mjs",
		file: "port-depth.mjs",
		dir: "scripts",
		flags: "--check",
	});
	assert.deepEqual(tableStep('| 2 | `prettier --check "**/*.md"` | class | tool |'), {
		row: 2,
		name: "prettier",
		file: "prettier",
		dir: "",
		flags: '--check "**/*.md"',
	});
	// A script outside `scripts/` keeps its tree, so `coverage.js` cannot mean `scripts/coverage.js`.
	assert.deepEqual(tableStep("| 22 | `packages/engine-docs/test/coverage.js` | class | — |"), {
		row: 22,
		name: "coverage.js",
		file: "coverage.js",
		dir: "packages/engine-docs/test",
		flags: "",
	});
	assert.equal(tableStep("| --- | --- | --- | --- |"), null);
	assert.equal(tableStep("A paragraph about `gate-a.mjs`."), null);
	// A row whose gate cell is not a code span still yields a step, so it mismatches loudly.
	assert.deepEqual(tableStep("| 3 | engine-purity.mjs | class | — |"), {
		row: 3,
		name: "engine-purity.mjs",
		file: "engine-purity.mjs",
		dir: "scripts",
		flags: "",
	});
});

// ---------------------------------------------------------------------------------------------------
// Wave 16: the chain's other trees. `npm run check` is not only `scripts/*.mjs` — `packages/engine-docs/test/coverage.js`
// is a chain step with no row because the parser only knew `scripts/`, and a test glob (`scripts/*.test.js`)
// would have parsed as a tool called `scripts`. A step outside `scripts/` keeps its directory in both the
// chain and the row, so a row can never point at a same-named file in another tree.

test("a packages/engine-docs/test step gets its row, spelled with its tree", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: {
				check:
					"node scripts/gate-a.mjs && node --max-old-space-size=1024 packages/engine-docs/test/coverage.js",
			},
		}),
		"packages/engine-docs/test/coverage.js": "// inventory\n",
		[TABLE]:
			"| 1 | `gate-a.mjs` | class | — |\n| 2 | `packages/engine-docs/test/coverage.js` | class | — |\n",
	});
	try {
		const steps = chainSteps(root);
		assert.deepEqual(steps[1], {
			name: "coverage.js",
			file: "coverage.js",
			dir: "packages/engine-docs/test",
			flags: "",
			kind: "script",
		});
		const report = checkGateTable(root);
		assert.deepEqual(report.mismatch, [], "the row is the step");
		assert.deepEqual(report.missing, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a bare coverage.js row does not stand in for packages/engine-docs/test/coverage.js", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: { check: "node packages/engine-docs/test/coverage.js" },
		}),
		"packages/engine-docs/test/coverage.js": "// inventory\n",
		// A real file, a real basename — and the wrong tree. The reader would open `scripts/coverage.js`
		// (or nothing at all) and never find the step.
		[TABLE]: "| 1 | `coverage.js` | class | — |\n",
	});
	try {
		const report = checkGateTable(root);
		assert.deepEqual(report.mismatch, [
			{ row: 1, chain: "packages/engine-docs/test/coverage.js", table: "coverage.js" },
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a test step — a glob or one file — is a step like any other", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: {
				check:
					"node scripts/gate-a.mjs && node --test scripts/*.test.js && node packages/engine-docs/test/x.test.js",
			},
		}),
		"scripts/one.test.js": "// t\n",
		"packages/engine-docs/test/x.test.js": "// t\n",
		[TABLE]:
			"| 1 | `gate-a.mjs` | class | — |\n| 2 | `scripts/*.test.js` | class | — |\n| 3 | `packages/engine-docs/test/x.test.js` | class | — |\n",
	});
	try {
		const steps = chainSteps(root);
		assert.deepEqual(
			steps.map((step) => [step.kind, step.dir, step.file]),
			[
				["script", "scripts", "gate-a.mjs"],
				["test", "scripts", "*.test.js"],
				["test", "packages/engine-docs/test", "x.test.js"],
			],
		);
		const report = checkGateTable(root);
		assert.deepEqual(report.mismatch, [], "both test shapes match their rows");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("sameStep: the scripts/ rows may print a bare basename, nothing else may", () => {
	const step = (dir, file, flags = "") => ({ dir, file, flags });
	assert.equal(
		sameStep(step("scripts", "port-depth.mjs", "--check"), step("", "port-depth.mjs", "--check")),
		true,
	);
	assert.equal(
		sameStep(step("packages/engine-docs/test", "coverage.js"), step("", "coverage.js")),
		false,
	);
	assert.equal(
		sameStep(
			step("packages/engine-docs/test", "coverage.js"),
			step("packages/engine-docs/test", "coverage.js"),
		),
		true,
	);
	assert.equal(sameStep(step("scripts", "x.mjs", "--check"), step("scripts", "x.mjs")), false);
	assert.equal(sameStep(step("scripts", "x.mjs"), step("scripts", "y.mjs")), false);
	assert.equal(sameStep(null, step("scripts", "x.mjs")), false);
});

test("node's own flags are not part of the step a row must reproduce", () => {
	const root = tree({
		"package.json": JSON.stringify({
			scripts: {
				check:
					"node scripts/gate-a.mjs && node --test --test-reporter=spec scripts/one.test.js && node --max-old-space-size=1024 packages/engine-docs/test/x.js",
			},
		}),
		"scripts/one.test.js": "// t\n",
		"packages/engine-docs/test/x.js": "// x\n",
		[TABLE]:
			"| 1 | `gate-a.mjs` | c | — |\n| 2 | `one.test.js` | c | — |\n| 3 | `packages/engine-docs/test/x.js` | c | — |\n",
	});
	try {
		const steps = chainSteps(root);
		assert.deepEqual(
			steps.map((step) => [step.dir, step.file, step.flags]),
			[
				["scripts", "gate-a.mjs", ""],
				["scripts", "one.test.js", ""],
				["packages/engine-docs/test", "x.js", ""],
			],
		);
		assert.deepEqual(
			checkGateTable(root).mismatch,
			[],
			"the flag is node's, the row names the file",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("stepPath keeps the tree, stepLabel adds the flags", () => {
	assert.equal(
		stepPath({ dir: "packages/engine-docs/test", file: "coverage.js" }),
		"packages/engine-docs/test/coverage.js",
	);
	assert.equal(stepPath({ dir: "scripts", file: "gate-a.mjs" }), "gate-a.mjs");
	assert.equal(stepPath(null), "(nothing)");
	assert.equal(
		stepLabel({ dir: "scripts", file: "port-depth.mjs", flags: "--check" }),
		"port-depth.mjs --check",
	);
	assert.equal(stepLabel({ dir: "", file: "biome", flags: "check ." }), "biome check .");
});
