// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * memory-policy.js — when does the suite say anything about memory? (AGENTS.md
 * rule 22: the run must prove it stayed under the ceiling; rule 12: a failure is never
 * silent.)
 *
 * The per-test memory accounting (packages/test-kit/src/memory-probe.js) exists to *name a
 * leak*, not to narrate the run: every test-file process reports its own numbers, so a
 * chatty policy means ~one line per test file even when nothing is wrong. The policy
 * below is therefore "quiet unless it matters": a per-test line only when one test adds
 * more than the warning threshold (default **200 MB**, owner directive 2026-12-03), a
 * per-file summary only when the file peaked near the 1 GB heap cap, grew overall, or
 * hid a leak-tagged test. A clean run prints nothing about memory at all.
 *
 * Kept as a pure module (no side effects, no node:test import) so the thresholds are
 * pinned by `packages/test-kit/test/memory-policy.test.js` instead of being verified by eyeballing
 * a full-suite log.
 */

const DEFAULT_WARN_MB = 200; // a single test adding this much is worth a line
const DEFAULT_LEAK_MB = 500; // a single test adding this much is called a leak
const DEFAULT_PEAK_MB = 1000; // per-file process peak near the 1 GB heap cap (rule 19)
const DEFAULT_HARD_MB = 1280; // in-process RSS ceiling: above heap cap + slack, far below 4 GB
const HARD_MIN_MB = 128; // never set a ceiling so low that a healthy file cannot load
const HARD_MAX_MB = 4096; // the tree ceiling is absolute (rule 22): refuse more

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

/**
 * In-process RSS ceiling for one test-file process (MB).
 * `GRB_TEST_MEM_HARD_MB` (default **1280**): the JS heap is capped at 1 GB by
 * `--max-old-space-size`, but Buffers/ArrayBuffers/native memory escape that cap —
 * so `packages/test-kit/src/memory-probe.js` also samples RSS from *inside* the process and
 * kills it at this ceiling. Clamped to [128, 4096]: a ceiling above the 4 GB tree
 * limit would never be the thing that stops the run, and a tiny one fails healthy
 * files. `0` disables it and must say so (rule 12).
 */
export function rssCeilingMbFromEnv(env = process.env) {
	const value = envMb(env, "GRB_TEST_MEM_HARD_MB", DEFAULT_HARD_MB);
	if (value === 0) return 0;
	return Math.min(Math.max(value, HARD_MIN_MB), HARD_MAX_MB);
}
