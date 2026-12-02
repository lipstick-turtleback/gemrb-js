// SPDX-License-Identifier: GPL-2.0-or-later
//
// Pins the quiet-by-default memory accounting policy (AGENTS.md rule 8: every ported
// piece gets a headless pin; rule 22: the suite reports problems, not narration).
// Owner directive, 2026-12-03: report only problems and tests that add more than 200 MB.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	CEILING_MB,
	jumpVerdict,
	summaryWorthReporting,
	thresholdsFromEnv,
} from "./test-memory-policy.mjs";

const MB = 1024 * 1024;

describe("test memory policy — quiet unless it matters", () => {
	it("defaults to the owner thresholds: 200 MB warn, 500 MB leak, 1000 MB peak", () => {
		const t = thresholdsFromEnv({});
		assert.equal(t.warnMb, 200);
		assert.equal(t.leakMb, 500);
		assert.equal(t.peakMb, 1000);
	});

	it("reads the env overrides and never lets the leak tag be quieter than the warning", () => {
		const t = thresholdsFromEnv({
			GRB_TEST_MEM_WARN_MB: "50",
			GRB_TEST_MEM_LEAK_MB: "20",
			GRB_TEST_MEM_PEAK_MB: "800",
		});
		assert.equal(t.warnMb, 50);
		assert.equal(t.leakMb, 50);
		assert.equal(t.peakMb, 800);
	});

	it("ignores junk thresholds instead of silencing the probe", () => {
		const t = thresholdsFromEnv({ GRB_TEST_MEM_WARN_MB: "banana", GRB_TEST_MEM_LEAK_MB: "-5" });
		assert.equal(t.warnMb, 200);
		assert.equal(t.leakMb, 500);
	});

	it("keeps typical test growth (60 MB) silent", () => {
		const thresholds = thresholdsFromEnv({});
		const v = jumpVerdict({ deltaRss: 60 * MB, deltaAb: 0, thresholds });
		assert.equal(v.growthMb, 60);
		assert.equal(v.quiet, true);
		assert.equal(v.loud, false);
	});

	it("reports a test that adds more than 200 MB, without calling it a leak yet", () => {
		const thresholds = thresholdsFromEnv({});
		const v = jumpVerdict({ deltaRss: 210 * MB, deltaAb: 0, thresholds });
		assert.equal(v.quiet, false);
		assert.equal(v.loud, false);
	});

	it("tags a single-test jump past 500 MB as a leak, even when RSS is flat and ArrayBuffers grew", () => {
		const thresholds = thresholdsFromEnv({});
		const v = jumpVerdict({ deltaRss: 0, deltaAb: 640 * MB, thresholds });
		assert.equal(v.quiet, false);
		assert.equal(v.loud, true);
	});

	it("says nothing about a healthy file", () => {
		const thresholds = thresholdsFromEnv({});
		assert.equal(
			summaryWorthReporting({ peakMb: 174, netMb: 173, leakJumps: 0, thresholds }),
			false,
		);
	});

	it("summarises a file that grew overall, hit the heap cap, or hid a leak jump", () => {
		const thresholds = thresholdsFromEnv({});
		assert.equal(
			summaryWorthReporting({ peakMb: 300, netMb: 220, leakJumps: 0, thresholds }),
			true,
		);
		assert.equal(
			summaryWorthReporting({ peakMb: 1000, netMb: 10, leakJumps: 0, thresholds }),
			true,
		);
		assert.equal(summaryWorthReporting({ peakMb: 300, netMb: 5, leakJumps: 1, thresholds }), true);
	});

	it("keeps the 4 GB-ceiling warning as its own line", () => {
		assert.ok(CEILING_MB < 4096 && CEILING_MB > 3000);
	});
});
