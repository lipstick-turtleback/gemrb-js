// SPDX-License-Identifier: GPL-2.0-or-later
// Test-environment defaults (owner directive, r1628): the BG2:EE real-data checks
// are the DEFAULT real-data target — every `npm test` run includes them unless
// explicitly disabled (GRB_TEST_EE=0). Classic-BG2 demo checks (GRB_TEST_DATA=1)
// are NOT default: enable them only when EE data is confirmed working and before
// a final commit (`npm run test:data`).
//
// Loaded via `node --test --import ./scripts/test-env.mjs` in the test scripts,
// so the flag is set before any test file is imported.

// ── Unguarded-run preflight (AGENTS.md rule 22, owner hard rule) ────────────────
// The 250 ms RSS watchdog in scripts/mem-guard.mjs is the only ceiling that covers
// a *synchronous* allocation spin (a timer cannot fire inside one). So a bare
// `node --test` — however well meant — can still take the whole machine down; that
// is exactly how a 120 GB tree happened. This hook runs inside every test process,
// before any test file is imported, and refuses to start unless a guard launched it
// (`GRB_MEM_GUARDED=1`, set by scripts/mem-guard.mjs). Refuse loudly, never silently.
if (process.env.GRB_MEM_GUARDED !== "1") {
	process.stderr.write(
		"[mem][refused] this test process was not started by the memory guard.\n" +
			"  A bare `node --test` has no process-tree RSS ceiling: a synchronous leak inside a\n" +
			"  test can grow to tens of GB before V8 notices (Buffers/ArrayBuffers are not the JS heap).\n" +
			"  Run it guarded instead (rule 22):\n" +
			`    npm test\n` +
			`    npm run mem:guard -- --limit 4G --label <name> -- node --max-old-space-size=1024 --test \\\n` +
			`      --import ./scripts/test-env.mjs --import ./scripts/test-memory-probe.mjs ${process.argv.slice(2).join(" ") || "<files>"}\n`,
	);
	process.exit(70);
}

// ── In-process caps ride with this file (CHU-18) ───────────────────────────────────
// `npm test` also passes these two with `--import`, but a guarded single-file run
// (`npm run mem:guard -- … --import ./scripts/test-env.mjs --test <file>`) used to load
// only this file. Without the assert bounds, one failing `assert.equal(<ScrollBar>, null)`
// ran for 116 s and reached 3.07 GiB of tree RSS. With them, the same failure is a 600-char
// message in 5 ms. Every test process imports this file (it refuses to start otherwise),
// so loading the caps here covers every run. ES modules are cached by URL, so the
// `--import` copies in package.json and these imports execute once.
await import("./test-assert-bounds.mjs");
await import("./test-memory-probe.mjs");

if (process.env.GRB_TEST_EE === undefined) process.env.GRB_TEST_EE = "1";

// Deterministic dice for the whole suite (r1650): the live engine now seeds the
// RNG from the clock, exactly like upstream (RNG.cpp:19–35), so a session's rolls
// differ run to run. Tests need the opposite — pin the injected-RNG law's fixed
// stream here, once, for every test file; a test that wants another seed calls
// seedInstance() itself.
const { seedInstance } = await import("../packages/engine/src/core/RNG.js");
seedInstance(5489);
