#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// `npm run test:demo` — the classic BG2 demo checks, kept out of the standard suite.
//
// Every test that reads `_blobs_/bg2-demo/game` skips unless GRB_TEST_DATA=1, so plain
// `npm test` never touches the demo. This runner picks the test files that mention the
// demo or that gate on GRB_TEST_DATA, and runs only those with GRB_TEST_DATA=1. It must
// itself run under scripts/mem-guard.mjs (AGENTS.md rule 22): the package script wraps it,
// and test-env.mjs refuses to start a test process without GRB_MEM_GUARDED=1.
import { spawnSync } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";

const DEMO_KEY = "_blobs_/bg2-demo/game/chitin.key";
if (!existsSync(DEMO_KEY)) {
	// rule 12: say why nothing ran — the demo tests assume the data is there under GRB_TEST_DATA=1
	console.error(`test:demo: ${DEMO_KEY} is missing — restore the BG2 demo to run these tests`);
	process.exit(1);
}

const PATTERNS = [
	"packages/**/*.test.js",
	"apps/**/*.test.js",
	"scripts/**/*.test.js",
	"docs/tests/**/*.test.js",
];
const MARKER = /bg2-demo|GRB_TEST_DATA/u;

// bound: one pass over a finite glob result
const files = PATTERNS.flatMap((pattern) => globSync(pattern))
	.filter((file) => !file.includes("node_modules"))
	.filter((file) => MARKER.test(readFileSync(file, "utf8")))
	.sort();
if (files.length === 0) {
	console.error("test:demo: no test file mentions bg2-demo or GRB_TEST_DATA — nothing to run");
	process.exit(1);
}
console.log(`test:demo: ${files.length} file(s) reference the BG2 demo`);

const result = spawnSync(
	process.execPath,
	[
		"--max-old-space-size=1024",
		"--test",
		"--test-concurrency=4",
		"--test-timeout=180000",
		"--import",
		"./scripts/test-env.mjs",
		"--import",
		"./scripts/test-memory-probe.mjs",
		"--import",
		"./scripts/test-assert-bounds.mjs",
		"--test-reporter=./scripts/test-reporter.mjs",
		...files,
	],
	{ stdio: "inherit", env: { ...process.env, GRB_TEST_DATA: "1" } },
);
if (result.error) {
	console.error(`test:demo: could not start the test runner: ${result.error.message}`);
	process.exit(1);
}
if (result.status !== 0)
	console.error(`test:demo: test runner exited with ${result.status ?? result.signal}`);
process.exit(result.status ?? 1);
