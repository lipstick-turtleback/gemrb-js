// Verification-status tracker for the mechanical-port population.
// Three greppable marker tiers (owner decision, round 724):
//   unchecked  — console.warn("unverified, mechanically translated: X")  (bulk import, not yet reviewed)
//   reviewed   — JSDoc "reviewed against upstream"                       (code-review proven faithful to GemRB)
//   verified   — JSDoc "verified, unit-tested"                           (pinned by a headless unit test, AGENTS.md r8)
// Appends a "Verification status" section to docs/engine/port-status.md (the single source of truth).
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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
	verified = 0;
const perFile = [];
for (const f of files) {
	const txt = readFileSync(f, "utf8");
	const u = (txt.match(/unverified, mechanically translated:/g) || []).length;
	const r = (txt.match(/reviewed against upstream/g) || []).length;
	const v = (txt.match(/verified, unit-tested/g) || []).length;
	if (u + r + v > 0) perFile.push({ f, u, r, v });
	unchecked += u;
	reviewed += r;
	verified += v;
}
perFile.sort((a, b) => b.u + b.r + b.v - (a.u + a.r + a.v));

const total = unchecked + reviewed + verified;
const pct = (n) => (total ? ((100 * n) / total).toFixed(1) : "0.0");
const lines = [
	"",
	"## Verification status (mechanical ports)",
	"",
	"Marker tiers: **unchecked** (`unverified, mechanically translated:` runtime warn) →",
	"**reviewed** (`reviewed against upstream`, code-review proven faithful) →",
	"**verified** (`verified, unit-tested`, pinned by a headless unit test).",
	"",
	`| Tier | Count | Share |`,
	`| --- | --- | --- |`,
	`| unchecked (transcribed, never checked) | ${unchecked} | ${pct(unchecked)}% |`,
	`| reviewed (code-review proven faithful) | ${reviewed} | ${pct(reviewed)}% |`,
	`| verified (headless unit test pins it) | ${verified} | ${pct(verified)}% |`,
	`| **total** | **${total}** | 100% |`,
	"",
	`**Realistic working parity — two separate gaps:**`,
	`1. **Structural:** engine-wide faithful-port coverage is ~83.6% LOC; the "Remaining`,
	`   (realistic)" line above is the ~16.4% LOC still un-transcribed (unported slices of the`,
	`   partial files). Filling every \`not implemented:\` stub ≠ 100% structural coverage.`,
	`2. **Verification:** the ${total} bulk-translated methods all have bodies, but "has a body" ≠`,
	`   "works". Only **${reviewed + verified} (${pct(reviewed + verified)}%) are proven** (${reviewed} code-review,`,
	`   ${verified} test-pinned); **${unchecked} (${pct(unchecked)}%) are unverified** and may carry bugs.`,
	`The engine is **not ready**: finish transcribing the remaining LOC, then verify the unchecked`,
	`ports, wire their injected services, and pin the behavior with headless tests.`,
	"",
	"| File | unchecked | reviewed | verified |",
	"| --- | --- | --- | --- |",
	...perFile.map(
		({ f, u, r, v }) => `| ${f.replace("packages/engine/src/", "")} | ${u} | ${r} | ${v} |`,
	),
	"",
];

const report = "docs/engine/port-status.md";
let md = readFileSync(report, "utf8");
// strip any previously appended section, then re-append
md = md.split("\n## Verification status (mechanical ports)")[0].replace(/\s+$/, "");
writeFileSync(report, md + "\n" + lines.join("\n"));
console.log(
	`verify-status: ${total} mechanical ports — unchecked ${unchecked} (${pct(unchecked)}%), reviewed ${reviewed}, verified ${verified} · proven ${pct(reviewed + verified)}% (engine NOT ready; "ported %" counts unverified bodies)`,
);
