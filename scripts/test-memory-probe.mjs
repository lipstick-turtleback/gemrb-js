// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * test-memory-probe.mjs — per-test memory accounting for the whole suite (AGENTS.md
 * rule 22: "no Node process may exceed 4 GB", and rule 21: hunt leaks, do not hide
 * them). Loaded with `--import` by `npm test`, so every test-file process can report:
 *
 *   [mem] <test name>  rss=…M (+…)M  heap=…M  ab=…M            ← one test added > 200 MB
 *   [mem][leak] …                                              ← one test added > 500 MB
 *   [mem] summary <file>  peak=…M net=…M  top: …               ← only if the file is a problem
 *
 * **Quiet by default** (owner directive, 2026-12-03): a clean run prints nothing about
 * memory. Only *problems* are reported — a test that adds more than 200 MB of RSS or
 * ArrayBuffers in one instance (that is the per-test leak signal worth naming), a file
 * whose process peaked near the 1 GB heap cap, a file that grew overall, or a peak at
 * the 4 GB tree ceiling. The thresholds live in scripts/test-memory-policy.mjs and are
 * overridable: GRB_TEST_MEM_WARN_MB (200), GRB_TEST_MEM_LEAK_MB (500),
 * GRB_TEST_MEM_PEAK_MB (1000).
 *
 * The point is naming the culprit: a suite that ends at 3 GB tells you nothing, while
 * "this test grew the process by 1.8 GB" points straight at the leak. Readings come
 * from `process.memoryUsage()` before/after every test via node:test's global
 * `afterEach`, so nothing about the tests themselves changes.
 *
 * Termination / retention (rule 21): the per-test record is capped — only jumps past the
 * warning threshold are kept, and at most MAX_RECORDS of them — so a long file cannot
 * grow this probe's own array without bound.
 *
 * Safety: the probe only observes. Every path is wrapped — a probe that throws would
 * corrupt the suite (rule 12 applies to it too: failures are logged, never silent).
 */

import { basename } from "node:path";
import { afterEach } from "node:test";
import {
	CEILING_MB,
	jumpVerdict,
	rssCeilingMbFromEnv,
	summaryWorthReporting,
	thresholdsFromEnv,
} from "./test-memory-policy.mjs";

const MB = 1024 * 1024;
const MAX_RECORDS = 32; // only noteworthy jumps are kept, and only this many
const TOP = 5;
const thresholds = thresholdsFromEnv();
const hardMb = rssCeilingMbFromEnv();
/** How often the in-process ceiling samples RSS; cheap (`process.memoryUsage.rss()`). */
const CEILING_SAMPLE_MS = 100;

const file = basename(process.argv[1] ?? "unknown");
const startedAt = snapshot();
let previous = startedAt;
let peakRss = startedAt.rss;
let leakJumps = 0;
const jumps = [];
const log = (line) => process.stderr.write(`${line}\n`);

function snapshot() {
	const m = process.memoryUsage();
	return { rss: m.rss, heap: m.heapUsed, ab: m.arrayBuffers, at: Date.now() };
}

const mb = (bytes) => Math.round(bytes / MB);

/** Only a jump past the warning threshold is logged or retained (quiet by default). */
function report(name, now, before) {
	peakRss = Math.max(peakRss, now.rss);
	const deltaRss = now.rss - before.rss;
	const deltaAb = now.ab - before.ab;
	const verdict = jumpVerdict({ deltaRss, deltaAb, thresholds });
	if (verdict.quiet) return; // below 200 MB: not a problem, stay silent
	if (verdict.loud) leakJumps++;
	if (jumps.length < MAX_RECORDS) jumps.push({ name, deltaRss, deltaAb });
	const tag = verdict.loud ? "[mem][leak]" : "[mem]";
	log(
		`${tag} ${file} › ${name}  rss=${mb(now.rss)}M (${signed(deltaRss)})  heap=${mb(now.heap)}M  ab=${mb(now.ab)}M`,
	);
}

function signed(bytes) {
	return `${bytes >= 0 ? "+" : "-"}${mb(Math.abs(bytes))}M`;
}

// ── In-process RSS ceiling (rule 22) ───────────────────────────────────────────
// The wrapper guard samples the process tree from outside every 250 ms and is the
// only defence against a *synchronous* spin; this sampler is the defence that
// travels with the process. It catches the common case (per-tick retention: a test
// that leaks a View/animation/array every iteration while yielding), so a leak dies
// at a named ceiling inside the process even if the wrapper was bypassed.
if (hardMb > 0) {
	const sampler = setInterval(() => {
		try {
			const rssMb = Math.round(process.memoryUsage.rss() / MB);
			if (rssMb < hardMb) return;
			const heapMb = mb(process.memoryUsage().heapUsed);
			log(
				`[mem][ceiling] ${file}: RSS ${rssMb}M ≥ in-process ceiling ${hardMb}M ` +
					`(heap ${heapMb}M) — killing this process (rule 22; GRB_TEST_MEM_HARD_MB). ` +
					`A leak this fast is a loop retaining per iteration: find it, do not raise the cap.`,
			);
			process.exit(137);
		} catch (err) {
			log(`[mem] ceiling sampler failed: ${err.message}`);
		}
	}, CEILING_SAMPLE_MS);
	// Never keep a finished test file alive; it still fires while tests run.
	sampler.unref?.();
} else {
	log("[mem] in-process RSS ceiling DISABLED by GRB_TEST_MEM_HARD_MB=0 (rule 22 violation)");
}

try {
	afterEach((t) => {
		try {
			const now = snapshot();
			report(t?.name ?? "(unnamed test)", now, previous);
			previous = now;
		} catch (err) {
			log(`[mem] probe failed after a test: ${err.message}`);
		}
	});
} catch (err) {
	log(`[mem] could not register the per-test hook (no node:test context?): ${err.message}`);
}

process.on("exit", () => {
	try {
		const now = snapshot();
		const net = now.rss - startedAt.rss;
		const peakMb = mb(peakRss);
		if (peakMb > CEILING_MB) {
			log(`[mem][leak] ${file} peaked at ${peakMb}M — that is at the 4 GB ceiling; find the leak`);
		}
		// Quiet unless this file is a problem: no summary line for a healthy file, so the
		// suite output stays readable across ~900 test files.
		if (!summaryWorthReporting({ peakMb, netMb: mb(net), leakJumps, thresholds })) return;
		const growers = [...jumps]
			.sort(
				(a, b) => Math.max(mb(b.deltaRss), mb(b.deltaAb)) - Math.max(mb(a.deltaRss), mb(a.deltaAb)),
			)
			.slice(0, TOP)
			.map((j) => `${j.name.slice(0, 60)} (${signed(j.deltaRss)} rss / ${signed(j.deltaAb)} ab)`);
		log(
			`[mem] summary ${file}  peak=${peakMb}M net=${signed(net)}` +
				(growers.length ? `  top: ${growers.join(" · ")}` : ""),
		);
	} catch (err) {
		log(`[mem] probe summary failed: ${err?.message ?? err}`);
	}
});
