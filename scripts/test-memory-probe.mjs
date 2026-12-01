/**
 * test-memory-probe.mjs — per-test memory accounting for the whole suite (AGENTS.md
 * rule 22: "no Node process may exceed 4 GB", and rule 21: hunt leaks, do not hide
 * them). Loaded with `--import` by `npm test`, so every test-file process reports:
 *
 *   [mem] <test name>  rss=…M (+…)M  heap=…M  ab=…M      ← only when it matters
 *   [mem][leak] …      when one test jumps past the warning threshold
 *   [mem] summary <file>  peak=…M net=…M  top growers: …  ← always, at process end
 *
 * The point is naming the culprit: a suite that ends at 3 GB tells you nothing, while
 * "this test grew the process by 1.8 GB" points straight at the leak. Readings come
 * from `process.memoryUsage()` before/after every test via node:test's global
 * `afterEach`, so nothing about the tests themselves changes.
 *
 * Thresholds (env): GRB_TEST_MEM_WARN_MB (default 50, a per-test jump worth a line),
 * GRB_TEST_MEM_LEAK_MB (default 250, a jump that is called a leak).
 *
 * Safety: the probe only observes. Every path is wrapped — a probe that throws would
 * corrupt the suite (rule 12 applies to it too: failures are logged, never silent).
 */

import { basename } from "node:path";
import { afterEach } from "node:test";

const MB = 1024 * 1024;
const WARN_MB = Number(process.env.GRB_TEST_MEM_WARN_MB ?? 50);
const LEAK_MB = Number(process.env.GRB_TEST_MEM_LEAK_MB ?? 250);
const TOP = 8;

const file = basename(process.argv[1] ?? "unknown");
const startedAt = snapshot();
let previous = startedAt;
let peakRss = startedAt.rss;
const jumps = [];
const log = (line) => process.stderr.write(`${line}\n`);

function snapshot() {
	const m = process.memoryUsage();
	return { rss: m.rss, heap: m.heapUsed, ab: m.arrayBuffers, at: Date.now() };
}

const mb = (bytes) => Math.round(bytes / MB);
const signed = (bytes) => `${bytes >= 0 ? "+" : "-"}${mb(Math.abs(bytes))}M`;

function report(name, now, before) {
	peakRss = Math.max(peakRss, now.rss);
	const deltaRss = now.rss - before.rss;
	const deltaAb = now.ab - before.ab;
	jumps.push({ name, deltaRss, deltaAb });
	const loud = Math.max(mb(deltaRss), mb(deltaAb)) >= LEAK_MB;
	if (!loud && Math.max(mb(deltaRss), mb(deltaAb)) < WARN_MB) return;
	const tag = loud ? "[mem][leak]" : "[mem]";
	log(
		`${tag} ${file} › ${name}  rss=${mb(now.rss)}M (${signed(deltaRss)})  heap=${mb(now.heap)}M  ab=${mb(now.ab)}M`,
	);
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
		const growers = [...jumps]
			.sort(
				(a, b) => Math.max(mb(b.deltaRss), mb(b.deltaAb)) - Math.max(mb(a.deltaRss), mb(a.deltaAb)),
			)
			.filter((j) => Math.max(mb(j.deltaRss), mb(j.deltaAb)) >= WARN_MB)
			.slice(0, TOP)
			.map((j) => `${j.name.slice(0, 60)} (${signed(j.deltaRss)} rss / ${signed(j.deltaAb)} ab)`);
		log(
			`[mem] summary ${file}  peak=${mb(peakRss)}M net=${signed(net)}` +
				(growers.length
					? `  top: ${growers.join(" · ")}`
					: "  (no test grew the process past the warning threshold)"),
		);
		if (mb(peakRss) > 3500) {
			log(
				`[mem][leak] ${file} peaked at ${mb(peakRss)}M — that is at the 4 GB ceiling; find the leak`,
			);
		}
	} catch (err) {
		log(`[mem] probe summary failed: ${err?.message ?? err}`);
	}
});
