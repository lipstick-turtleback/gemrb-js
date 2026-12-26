// SPDX-License-Identifier: GPL-2.0-or-later
// HOST28-1 (r2119) — the host runs the teardown it now has.
//
// `eng.dispose()` is the port's `~Interface` (Interface.cpp:676–699) and it is what releases the
// boot's module-level closures (CACHE28-2/6). Until this round the host's per-boot teardown called
// `eng.cache.dispose()` only, so the old graph stayed reachable until the *next* boot reached its
// step 0 — two full graphs at peak on a "second game load in one page" (158.7 MB heap + 246.7 MB
// ArrayBuffers on a 6-area re-boot, measured in the round-28 teardown audit).
//
// The host is a browser module with no headless entry point, so — like the other host pins in this
// suite (`packages/host/test/facade-shadow.test.js`, `wave17-s6-gamecheck.test.js`) — it is pinned by
// reading the source: the teardown must call the engine's dispose, and must stop the frame loop
// first so no callback touches the torn-down interface.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

test("HOST28-1: the per-boot teardown runs the engine's own dispose", () => {
	const main = source("apps/game/main.js");
	const teardown = main.slice(
		main.indexOf("const teardown = () => {"),
		main.indexOf("activeTeardown = teardown;"),
	);
	assert.ok(teardown.length > 0, "the host still registers a per-boot teardown");
	assert.match(
		teardown,
		/\n\t\teng\.dispose\(\);/,
		"~Interface (Interface.cpp:676–699), not just the resource cache",
	);
	// The frame loop must be stopped before the interface is torn down: `frame()` re-arms itself
	// before running its body, so a pending callback after dispose would drive a dead engine.
	const stop = teardown.indexOf("loopCtl.stopped = true");
	const dispose = teardown.indexOf("eng.dispose();");
	assert.ok(stop >= 0, "the teardown stops the frame loop");
	assert.ok(stop < dispose, "the loop stops before the teardown runs");
	assert.doesNotMatch(
		teardown,
		/\n\t\teng\.cache\.dispose\(\);/,
		"the cache-only teardown is gone, not kept beside the new one",
	);
});
