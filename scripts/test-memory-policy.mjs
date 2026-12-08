// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * test-memory-policy.mjs — when does the suite say anything about memory? (AGENTS.md
 * rule 22: the run must prove it stayed under the ceiling; rule 12: a failure is never
 * silent.)
 *
 * The per-test memory accounting (scripts/test-memory-probe.mjs) exists to *name a
 * leak*, not to narrate the run: every test-file process reports its own numbers, so a
 * chatty policy means ~one line per test file even when nothing is wrong. The policy
 * below is therefore "quiet unless it matters": a per-test line only when one test adds
 * more than the warning threshold (default **200 MB**, owner directive 2026-12-03), a
 * per-file summary only when the file peaked near the 1 GB heap cap, grew overall, or
 * hid a leak-tagged test. A clean run prints nothing about memory at all.
 *
 * Kept as a pure module (no side effects, no node:test import) so the thresholds are
 * pinned by `scripts/test-memory-policy.test.js` instead of being verified by eyeballing
 * a full-suite log.
 */

const DEFAULT_WARN_MB = 200; // a single test adding this much is worth a line
const DEFAULT_LEAK_MB = 500; // a single test adding this much is called a leak
const DEFAULT_PEAK_MB = 1000; // per-file process peak near the 1 GB heap cap (rule 19)

function envMb(env, name, fallback) {
	const raw = env?.[name];
	if (raw === undefined || raw === "") return fallback;
	const value = Number(raw);
	if (!Number.isFinite(value) || value < 0) return fallback;
	return value;
}

/**
 * Read the three thresholds from the environment.
 * GRB_TEST_MEM_WARN_MB (default 200), GRB_TEST_MEM_LEAK_MB (default 500),
 * GRB_TEST_MEM_PEAK_MB (default 1000).
 */
export function thresholdsFromEnv(env = process.env) {
	const warnMb = envMb(env, "GRB_TEST_MEM_WARN_MB", DEFAULT_WARN_MB);
	const leakMb = envMb(env, "GRB_TEST_MEM_LEAK_MB", DEFAULT_LEAK_MB);
	return {
		warnMb,
		leakMb: Math.max(leakMb, warnMb), // a leak is never quieter than a warning
		peakMb: envMb(env, "GRB_TEST_MEM_PEAK_MB", DEFAULT_PEAK_MB),
	};
}

/**
 * Verdict for one test's growth, in whole MB (the unit the log lines print).
 * `quiet` — below the warning threshold, say nothing.
 * `loud`  — at or above the leak threshold, tag it `[mem][leak]`.
 */
export function jumpVerdict({ deltaRss = 0, deltaAb = 0, thresholds }) {
	const mb = (bytes) => Math.round(bytes / (1024 * 1024));
	const growthMb = Math.max(mb(deltaRss), mb(deltaAb));
	return {
		growthMb,
		quiet: growthMb < thresholds.warnMb,
		loud: growthMb >= thresholds.leakMb,
	};
}

/**
 * Does this test file deserve a summary line at all? Only when something is wrong or
 * close to it: a leak-tagged test, a process peak near the heap cap, or overall growth
 * past the warning threshold.
 */
export function summaryWorthReporting({ peakMb = 0, netMb = 0, leakJumps = 0, thresholds }) {
	return leakJumps > 0 || peakMb >= thresholds.peakMb || netMb >= thresholds.warnMb;
}

/** Per-file peak at the hard 4 GB tree ceiling — always reported (rule 22). */
export const CEILING_MB = 3500;
