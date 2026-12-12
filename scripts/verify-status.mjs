// SPDX-License-Identifier: GPL-2.0-or-later
// Verification-status tracker for the mechanical-port population.
// Three greppable marker tiers (owner decision, round 724):
//   unchecked  — "unverified, mechanically translated" (bulk import, not yet reviewed).
//                Two spellings are counted: the runtime warn
//                console.warn("unverified, mechanically translated: X") and the JSDoc
//                comment "Unverified, mechanically translated." (owner r3 "add comments").
//   reviewed   — JSDoc "reviewed against upstream"                       (code-review proven faithful to GemRB)
//   verified   — JSDoc "verified, unit-tested (<name>.test.js)"           (pinned by a headless unit test, AGENTS.md r8)
//                r1693 (W10-SVC-29): the "verified" tier is only counted when the marker NAMES a
//                test file that actually exists under packages/engine/test. The old regex counted
//                the phrase alone, so a false marker inflated the reported parity with no test
//                behind it; unpinned markers are now reported separately instead of counted.
// Appends a "Verification status" section to docs/engine/port-status.md (the single source of truth).
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { disposition, LIVE, parseRows } from "./check-found-issues.mjs";
import { loadManifest } from "./manifest-io.mjs";
import { countMarkers } from "./verify-status-core.mjs";

const root = "packages/engine/src";
const files = [];
(function walk(dir) {
	for (const e of readdirSync(dir)) {
		const p = join(dir, e);
		if (statSync(p).isDirectory()) walk(p);
		else if (p.endsWith(".js")) files.push(p);
	}
})(root);

let unchecked = 0,
	reviewed = 0,
	verified = 0,
	prose = 0;
const unpinned = [];
const perFile = [];
for (const f of files) {
	const counts = countMarkers(readFileSync(f, "utf8"));
	const { u, r, v } = { u: counts.unchecked, r: counts.reviewed, v: counts.verified };
	if (u + r + v > 0) perFile.push({ f, u, r, v });
	unchecked += u;
	reviewed += r;
	verified += v;
	prose += counts.prose;
	for (const p of counts.unpinned) unpinned.push({ f, named: p.named });
}
perFile.sort((a, b) => b.u + b.r + b.v - (a.u + a.r + a.v));

// Structural LOC-weighted coverage, computed from the ledger (same law as
// port-status.mjs "Realistic coverage"): full ported/verified files + assessed
// partial slices. Replaces the former hardcoded figure so it never goes stale.
const manifest = loadManifest();
const DONE = new Set(["ported", "verified"]);
const mustPort = Object.values(manifest.files).filter(
	(r) => r.kind === "port" || r.kind === "parser",
);
const mustPortLoc = mustPort.reduce((s, r) => s + r.loc, 0);
const doneLoc = mustPort.filter((r) => DONE.has(r.status)).reduce((s, r) => s + r.loc, 0);
let assessedDoneLoc = 0;
for (const r of mustPort.filter((r) => r.status === "partial")) {
	if (r.portPercent != null) assessedDoneLoc += (r.loc * r.portPercent) / 100;
}
const realisticDoneLoc = doneLoc + assessedDoneLoc;
const locPct = (n) => (mustPortLoc ? ((100 * n) / mustPortLoc).toFixed(1) : "0.0");
const structuralPct = locPct(realisticDoneLoc);
const remainingPct = locPct(mustPortLoc - realisticDoneLoc);

// The tiers count TESTS. They cannot see a divergence the audits found, so the
// section has to carry the ledger's open rows itself (wave 17 filed 52 while this
// table read "proven 100.0%").
let openFindings = 0;
let openP2 = 0;
try {
	const ledger = readFileSync(LIVE, "utf8");
	const lines = ledger.split("\n");
	for (const row of parseRows(ledger)) {
		if (row.disposition !== "open") continue;
		openFindings++;
		const sev = (lines[row.line - 1] ?? "").split("|").map((c) => c.trim())[2] ?? "";
		if (sev.startsWith("P2")) openP2++;
	}
} catch (error) {
	console.error(`verify-status: cannot read ${LIVE}: ${error.message}`);
}

const total = unchecked + reviewed + verified;
const pct = (n) => (total ? ((100 * n) / total).toFixed(1) : "0.0");
const lines = [
	"<!-- VERIFICATION_STATUS_START -->",
	"## Verification status (mechanical ports)",
	"",
	"Marker tiers: **unchecked** (`unverified, mechanically translated` — runtime warn or JSDoc comment) →",
	"**reviewed** (`reviewed against upstream`, code-review proven faithful) →",
	"**verified** (`verified, unit-tested`, pinned by a headless unit test).",
	"",
	`| Tier | Count | Share |`,
	`| --- | --- | --- |`,
	`| unchecked (transcribed, never checked) | ${unchecked} | ${pct(unchecked)}% |`,
	`| reviewed (code-review proven faithful) | ${reviewed} | ${pct(reviewed)}% |`,
	`| verified (named headless test exists) | ${verified} | ${pct(verified)}% |`,
	`| unsupported \`verified\` markers (no test named, or the named file is missing) | ${unpinned.length} | — |`,
	...(prose
		? [
				`| prose \`verified rNNNN\` claims (a round tag, no test file — outside the population above) | ${prose} | — |`,
			]
		: []),
	`| **total** | **${total}** | 100% |`,
	"",
	...(prose
		? [
				`**${prose} method(s) claim verification in prose this report cannot check** (r1858): the marker`,
				"reads `— verified r1332.` instead of naming a test file, so neither the tracker nor a reader saw it.",
				"Each one is re-pinned to a test (`verified, unit-tested (x.test.js)`) or re-worded to `reviewed",
				"against upstream` — never silently dropped (`docs/engine/archive/audits/audit-prose-markers-2026-12-06.md`).",
				"",
			]
		: []),
	`**Realistic working parity — ${openFindings ? "three" : "two"} separate gaps:**`,
	`1. **Structural:** engine-wide faithful-port coverage is ~${structuralPct}% LOC; the "Remaining`,
	`   (realistic)" line above is the ~${remainingPct}% LOC still un-transcribed (unported slices of the`,
	`   partial files). Filling every \`not implemented:\` stub ≠ 100% structural coverage.`,
	`2. **Verification:** the ${total} bulk-translated methods all have bodies, but "has a body" ≠`,
	`   "works". Only **${reviewed + verified} (${pct(reviewed + verified)}%) are proven** (${reviewed} code-review,`,
	`   ${verified} test-pinned); **${unchecked} (${pct(unchecked)}%) are unverified** and may carry bugs.`,
	...(unpinned.length
		? [
				`   ${unpinned.length} further \`verified\` marker(s) name no test that exists, so they are NOT`,
				"   counted in the proven figure (r1693 W10-SVC-29); see the list below.",
			]
		: []),
	`   The engine is **not ready**: finish transcribing the remaining LOC, then verify the unchecked`,
	`   ports, wire their injected services, and pin the behavior with headless tests.`,
	...(openFindings
		? [
				`   **Third gap — known divergences:** ${openFindings} open row(s) in [\`found-issues.md\`](found-issues.md)`,
				`   (${openP2} of them P2) are proven differences against the oracle in code this table counts as`,
				`   verified. A marker records that a test exists, never that the law is right, so the proven`,
				`   figure above is an upper bound: treat it as "no unchecked transcription", not "no bug".`,
			]
		: []),
	"",
	...(unpinned.length
		? [
				"<details>",
				`<summary>Unsupported \`verified\` markers (${unpinned.length}) — add the pinning test or drop the marker</summary>`,
				"",
				`${unpinned.filter((p) => p.named === "(no test named)").length} marker(s) name no test at all;`,
				`${unpinned.filter((p) => p.named !== "(no test named)").length} name a test file that does not exist.`,
				"",
				"| File | Marker names |",
				"| --- | --- |",
				...unpinned
					.slice(0, 40)
					.map(({ f, named }) => `| ${f.replace("packages/engine/src/", "")} | ${named} |`),
				...(unpinned.length > 40
					? [`| … | ${unpinned.length - 40} more (see the console log) |`]
					: []),
				"",
				"</details>",
				"",
			]
		: []),
	...(perFile.length
		? [
				"<details>",
				`<summary>Per-file marker counts (${perFile.length} files)</summary>`,
				"",
				"| File | unchecked | reviewed | verified |",
				"| --- | --- | --- | --- |",
				...perFile.map(
					({ f, u, r, v }) => `| ${f.replace("packages/engine/src/", "")} | ${u} | ${r} | ${v} |`,
				),
				"",
				"</details>",
			]
		: []),
	"",
	"<!-- VERIFICATION_STATUS_END -->",
	"",
];

const report = "docs/engine/port-status.md";
const marker = "<!-- VERIFICATION_STATUS -->";
let md = readFileSync(report, "utf8");
const sectionPattern = /<!-- VERIFICATION_STATUS_START -->[\s\S]*?<!-- VERIFICATION_STATUS_END -->/;
if (sectionPattern.test(md)) {
	md = md.replace(sectionPattern, marker);
} else {
	// Older reports appended this section at the end and have no markers.
	md = md.split("\n## Verification status (mechanical ports)")[0].replace(/\s+$/, "");
}
const section = lines.join("\n").trim();
writeFileSync(report, md.includes(marker) ? md.replace(marker, section) : `${md}\n${section}`);
console.log(
	`verify-status: ${total} mechanical ports — unchecked ${unchecked} (${pct(unchecked)}%), reviewed ${reviewed}, verified ${verified} (test-pinned) · unsupported verified markers ${unpinned.length} · prose \`verified rNNNN\` claims outside the population ${prose} · proven ${pct(reviewed + verified)}% (engine NOT ready; "ported %" counts unverified bodies)`,
);

// --- the ratchet (plan §7.1 step 4) --------------------------------------
// The report is generated, so a marker can silently regress the proven tier: a new
// "verified, unit-tested" with no test behind it, or a test file renamed under a marker
// that still names the old name. `--strict` (wired into `npm run check`) compares the two
// numbers that must only move in one direction against a committed baseline. It never
// writes the report — `npm run port:report` does that — and it never raises the bar
// silently: an improvement only prints the command that lowers the baseline.
const BASELINE = "docs/engine/verification-baseline.json";
const argv = process.argv.slice(2);
if (argv.includes("--strict") || argv.includes("--update-baseline")) {
	let baseline = null;
	try {
		baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
	} catch (error) {
		if (error.code !== "ENOENT")
			console.error(`verify-status: cannot read ${BASELINE}: ${error.message}`);
	}
	const current = { verified, unsupported: unpinned.length };
	if (argv.includes("--update-baseline") || !baseline) {
		writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
		console.log(
			`verify-status: baseline ${argv.includes("--update-baseline") ? "updated" : "written"} — ${verified} verified, ${unpinned.length} unsupported`,
		);
	} else {
		const regressions = [];
		if (verified < baseline.verified)
			regressions.push(`verified ${baseline.verified} → ${verified} (a pin was lost)`);
		if (unpinned.length > baseline.unsupported)
			regressions.push(
				`unsupported markers ${baseline.unsupported} → ${unpinned.length} (a false "verified" appeared)`,
			);
		if (regressions.length) {
			console.error(`verify-status --strict: verification regressed — ${regressions.join("; ")}`);
			console.error(`verify-status --strict: fix the marker, or lower ${BASELINE} deliberately`);
			process.exit(1);
		}
		if (verified > baseline.verified || unpinned.length < baseline.unsupported)
			console.log(
				`verify-status --strict: improved to ${verified} verified / ${unpinned.length} unsupported — run \`node scripts/verify-status.mjs --update-baseline\` to ratchet`,
			);
	}
}
