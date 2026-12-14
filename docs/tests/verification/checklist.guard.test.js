// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: docs/engine/mechanics/verification/checklist.md
//
// The checklist opens with "run the chapter tests with `npm run test:docs`", and a wave-6
// re-read gave that line the reason it was missing: the npm script launches
// scripts/mem-guard.mjs (a 250 ms process-tree RSS watchdog — the only ceiling that covers a
// synchronous allocation spin), and scripts/test-env.mjs refuses a process the guard did not
// start, before any test file is imported. Both halves are *checkable* and neither was
// checked, so an audit could have followed the page's advice with a bare `node --test` and
// nothing would have complained until the machine died. This file pins the mechanism, not the
// paragraph: the page merely has to keep saying it exists.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const ROOT = new URL("../../../", import.meta.url);
const PAGE = new URL("../../engine/mechanics/verification/checklist.md", import.meta.url);
const ENV = new URL("scripts/test-env.mjs", ROOT);

/** `package.json`'s `test:docs` command line. */
function testDocs() {
	return JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8")).scripts["test:docs"];
}

test("test:docs runs the chapter tests under the memory guard", () => {
	const cmd = testDocs();
	assert.match(cmd, /scripts\/mem-guard\.mjs/u, "test:docs must launch the guard");
	assert.match(cmd, /--label test:docs\b/u, "the guard needs a label for its RSS report");
	assert.match(cmd, /--limit \d+[MG]\b/u, "a guard without a ceiling guards nothing");
	assert.match(cmd, /--import \.\/scripts\/test-env\.mjs/u, "test-env is the refusal hook");
	assert.match(cmd, /docs\/tests\/\*\*\/\*\.test\.js/u, "test:docs runs the chapter tests");
	assert.ok(!/^\s*node\s/u.test(cmd), "test:docs must not be a bare `node --test`");
});

test("the guard's marker reaches a test process, and only the guard can set it", () => {
	// This suite runs under `npm test`, so the marker is present in this process…
	assert.equal(process.env.GRB_MEM_GUARDED, "1");
	// …and no test-side helper assigns it, or the refusal below would be forgeable.
	const source = readFileSync(ENV, "utf8");
	assert.equal(
		source.match(/process\.env\.GRB_MEM_GUARDED\s*=[^=]/gu),
		null,
		"scripts/test-env.mjs must not assign GRB_MEM_GUARDED itself",
	);
});

test("an unguarded process is refused before it can import a test file", async () => {
	// Two shapes, because the refusal's exit code depends on who launched the process:
	//   - importing test-env directly exits 70 (the refusal's own status);
	//   - a bare `node --test` has the runner wrap that child, so the runner reports the file
	//     as failed and exits 1 — the page states exactly this, which is why both are pinned.
	// `--import` takes a specifier: a bare absolute path is read as a package name.
	const env = new URL("scripts/test-env.mjs", ROOT).href;
	const chapter = fileURLToPath(new URL("./checklist.test.js", import.meta.url));
	const unguarded = {
		env: { ...process.env, GRB_MEM_GUARDED: "", NODE_TEST_CONTEXT: undefined },
		timeout: 20000,
	};
	const run = (args) =>
		promisify(execFile)(process.execPath, args, unguarded).then(
			({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
			(error) => ({
				code: error.code ?? error.signal,
				stdout: error.stdout ?? "",
				stderr: error.stderr ?? "",
			}),
		);
	const [direct, runner] = await Promise.all([
		run(["--import", env, "-e", "process.stdout.write('ran')"]),
		run(["--import", env, "--test", chapter]),
	]);

	assert.equal(direct.code, 70, `a direct unguarded import must exit 70, not ${direct.code}`);
	assert.match(
		direct.stderr,
		/\[mem\]\[refused\] this test process was not started by the memory guard/u,
	);
	assert.equal(direct.stdout, "", "the refusal must precede every statement of the loaded module");

	assert.notEqual(runner.code, 0, "a bare `node --test` must not pass");
	// The runner captures its per-file child, so the refusal reaches the reporter's own
	// stream — stdout for the default reporter, stderr when the child cannot be spawned.
	assert.match(
		`${runner.stdout}${runner.stderr}`,
		/\[mem\]\[refused\]/u,
		"the runner surfaces the refusal, not a passing file",
	);
	assert.doesNotMatch(
		runner.stdout,
		/case has a unique/u,
		"the chapter test must not have started",
	);
});

test("the page states both the guarded command and the refusal", () => {
	const page = readFileSync(PAGE, "utf8");
	assert.match(
		page,
		/npm run mem:guard -- --label docs-<area> --limit 2G/u,
		"the single-file command",
	);
	assert.match(page, /\[mem\]\[refused\]/u, "the refusal an auditor will hit");
	assert.match(page, /scripts\/mem-guard\.mjs/u, "the guard the npm script launches");
});
