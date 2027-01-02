// SPDX-License-Identifier: GPL-2.0-or-later
// Test-environment defaults (owner directive, r1628): the BG2:EE real-data checks
// are the DEFAULT real-data target — every `npm test` run includes them unless
// explicitly disabled (GRB_TEST_EE=0). Classic-BG2 demo checks (GRB_TEST_DATA=1)
// are NOT default: enable them only when EE data is confirmed working and before
// a final commit (`npm run test:data`).
//
// The checks of IWD:EE (GRB_TEST_IWDEE) are default too where the game is installed.
//
// The runner (run.js) loads it with `--import`, so the flag is set before any test file is imported.

import { existsSync } from "node:fs";
import { gameFolder } from "./game-folder.js";

// ── Unguarded-run preflight (AGENTS.md rule 22, owner hard rule) ────────────────
// The 250 ms RSS watchdog in packages/test-kit/src/mem-guard.js is the only ceiling that covers
// a *synchronous* allocation spin (a timer cannot fire inside one). So a bare
// `node --test` — however well meant — can still take the whole machine down; that
// is exactly how a 120 GB tree happened. This hook runs inside every test process,
// before any test file is imported, and refuses to start unless a guard launched it
// (`GRB_MEM_GUARDED=1`, set by packages/test-kit/src/mem-guard.js). Refuse loudly, never silently.
if (process.env.GRB_MEM_GUARDED !== "1") {
	process.stderr.write(
		"[mem][refused] this test process was not started by the memory guard.\n" +
			"  A bare `node --test` has no process-tree RSS ceiling: a synchronous leak inside a\n" +
			"  test can grow to tens of GB before V8 notices (Buffers/ArrayBuffers are not the JS heap).\n" +
			"  Run it guarded instead (rule 22):\n" +
			`    npm test\n` +
			`    npm run test:files -- ${process.argv.slice(2).join(" ") || "<files>"}\n`,
	);
	process.exit(70);
}

// ── In-process caps ride with this file (CHU-18) ───────────────────────────────────
// Every run loads this file, so the caps come with it. Without the assert bounds, one failing `assert.equal(<ScrollBar>, null)`
// ran for 116 s and reached 3.07 GiB of tree RSS. With them, the same failure is a 600-char
// message in 5 ms.
await import("./assert-bounds.js");
await import("./memory-probe.js");

// No test may read the player's own folder (~/Documents): its portraits and overrides would change results, and macOS
// holds the process until the person answers whether it may (OWNFOLDER-1).
process.env.GRB_USER_PROFILE ??= "";

if (process.env.GRB_TEST_EE === undefined) process.env.GRB_TEST_EE = "1";
// Icewind Dale is not on every machine that has the other two: its checks run where it is.
if (process.env.GRB_TEST_IWDEE === undefined)
	process.env.GRB_TEST_IWDEE = existsSync(gameFolder("Icewind Dale Enhanced Edition/chitin.key"))
		? "1"
		: "0";
