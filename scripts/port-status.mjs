// port-status.mjs — renders docs/engine/port-status.md, the single
// human-readable porting-progress report. Source of truth: port-manifest.json
// (mechanical `files` ledger + curated `entries` + `pending` queue).
//
// NEVER edit port-status.md by hand — run `npm run port:status` (or
// `npm run port:report` to rescan the oracle first).
//
// Usage: node scripts/port-status.mjs
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadManifest } from "./manifest-io.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const manifest = loadManifest();
const files = manifest.files ?? {};
const entries = manifest.entries ?? [];
const pending = manifest.pending ?? [];
const meta = manifest.meta ?? {};

// ---------------------------------------------------------------------------
// Tallies
// ---------------------------------------------------------------------------

const DONE = new Set(["ported", "verified"]);
const byStatus = {};
const byKind = {};
for (const rec of Object.values(files)) {
	byStatus[rec.status] = (byStatus[rec.status] ?? 0) + 1;
	byKind[rec.kind] = (byKind[rec.kind] ?? 0) + 1;
}

// The "must port" denominator: faithful counterparts (port) + format parsers.
// seam/replaced files are tracked separately (boundary contracts, not code).
const mustPort = Object.entries(files).filter(([, r]) => r.kind === "port" || r.kind === "parser");
const mustPortLoc = mustPort.reduce((s, [, r]) => s + r.loc, 0);
const doneLoc = mustPort.filter(([, r]) => DONE.has(r.status)).reduce((s, [, r]) => s + r.loc, 0);
const partialLoc = mustPort
	.filter(([, r]) => r.status === "partial")
	.reduce((s, [, r]) => s + r.loc, 0);
const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) : "0.0");

// ---------------------------------------------------------------------------
// Realistic LOC-weighted coverage. The file-count headline overstates progress:
// a 12k-LOC file at 68% is not "done". Weight each partial file by its assessed
// portPercent; unassessed partials (portPercent null) are counted as 0 (a lower
// bound) and reported separately so the range is honest.
// ---------------------------------------------------------------------------
const partialRecs = mustPort.filter(([, r]) => r.status === "partial");
let assessedDoneLoc = 0;
let unassessedLoc = 0;
let unassessedCount = 0;
for (const [, r] of partialRecs) {
	if (r.portPercent == null) {
		unassessedLoc += r.loc;
		unassessedCount++;
	} else {
		assessedDoneLoc += (r.loc * r.portPercent) / 100;
	}
}
const realisticDoneLoc = doneLoc + assessedDoneLoc;
const realisticRemainingLoc = mustPortLoc - realisticDoneLoc;
// Upper bound if every unassessed partial were already fully ported.
const optimisticDoneLoc = realisticDoneLoc + unassessedLoc;

// Prioritized remaining work: remaining LOC = loc * (1 - portPercent/100),
// unassessed partials count their full LOC. Largest remaining effort first.
const remainingWork = partialRecs
	.map(([rel, r]) => ({
		rel,
		loc: r.loc,
		wave: r.wave,
		portPercent: r.portPercent,
		remainingLoc: r.portPercent == null ? r.loc : r.loc * (1 - r.portPercent / 100),
		notes: r.notes ?? "",
	}))
	.sort((a, b) => b.remainingLoc - a.remainingLoc);

// Wave rollup
const waves = {};
for (const rec of Object.values(files)) {
	if (!waves[rec.wave]) {
		waves[rec.wave] = {
			files: 0,
			loc: 0,
			done: 0,
			doneLoc: 0,
			partial: 0,
			notStarted: 0,
			seam: 0,
			replaced: 0,
		};
	}
	const w = waves[rec.wave];
	w.files++;
	w.loc += rec.loc;
	if (rec.kind === "seam") w.seam++;
	else if (rec.kind === "replaced") w.replaced++;
	else if (DONE.has(rec.status)) {
		w.done++;
		w.doneLoc += rec.loc;
	} else if (rec.status === "partial") w.partial++;
	else w.notStarted++;
}

const WAVE_NAMES = {
	0: "Foundations (streams, RNG, geometry, utils)",
	1: "Data & formats (items, spells, stores, timers, importers)",
	2: "Scriptables (Actor, Movable, doors/containers/infopoints)",
	3: "Effects (EffectQueue + all opcode plugins)",
	4: "GameScript (actions, triggers, objects, matching)",
	5: "Orchestration (Game, Map, Interface, world map)",
	6: "Projectiles & animation law",
	7: "Host seams (GUI/Video/Audio boundaries, input)",
	8: "Campaign, variants & leftovers",
};

// ---------------------------------------------------------------------------
// Live opcode census — @grb/engine: the faithful 1:1 FXOpcodes port (the single
// live behavioral layer). Counted by binding buildFxOpcodes() against the real
// bg2 effects.ids and tallying how many of the 324 opcodes resolve to a handler.
// @grb/sim is archived to _archive_/sim (hints-only, owner directive); its
// behavioral ledger entries are re-mapped to engine incrementally.
// ---------------------------------------------------------------------------

// Parse bg2 effects.ids → { opcode: name } + the total count.
function loadEffectsIds() {
	const idsPath = join(ROOT, "_blobs_/gemrb-master/gemrb/unhardcoded/bg2/effects.ids");
	if (!existsSync(idsPath)) return null;
	const map = new Map();
	for (const line of readFileSync(idsPath, "utf8").split("\n")) {
		const m = line.match(/^0x([0-9a-f]+)\s+(\S+)/i);
		if (m) map.set(Number.parseInt(m[1], 16), m[2]);
	}
	return map;
}

const idsMap = loadEffectsIds();
const idsTotal = idsMap ? idsMap.size : null;

let engineLine = "engine opcode census unavailable";
try {
	const { OpcodeRegistry, buildFxOpcodes } = await import("@grb/engine");
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	if (idsMap) reg.init(idsMap);
	const bound = reg.opcodes.filter(Boolean).length;
	const descs = buildFxOpcodes().length;
	engineLine = idsTotal
		? `**${bound} / ${idsTotal}** BG2 opcodes bound to a faithful handler (${pct(bound, idsTotal)}%) — ${descs} registered EffectDesc names. This is the roadmap target layer (waves 3+).`
		: `**${descs}** faithful EffectDesc handlers registered (oracle effects.ids absent — cannot bind opcodes).`;
} catch (e) {
	engineLine = `engine opcode census unavailable: ${e.message}`;
}

// @grb/sim is archived (hints-only); no live census. The faithful engine above
// is the single behavioral layer now.
const simLine =
	"archived to `_archive_/sim` (hints-only) — superseded by the faithful `@grb/engine` port; its behavioral ledger entries are re-mapped to engine incrementally.";

// ---------------------------------------------------------------------------
// Hygiene: curated entries pointing at missing files
// ---------------------------------------------------------------------------

const broken = [];
let archivedSimEntries = 0;
for (const e of entries) {
	// Legacy @grb/sim entries are archived hints (_archive_/sim), re-mapped to
	// engine incrementally (owner directive) — not "broken", just historical.
	if (/(?:packages\/sim\/|_archive_\/sim\/)/.test(`${e.target} ${(e.tests ?? []).join(" ")}`)) {
		archivedSimEntries++;
		continue;
	}
	for (const t of [e.target, ...(e.tests ?? [])]) {
		if (!t) continue;
		// targets/tests may join several paths with " + " and carry annotations;
		// extract every path-like token (archived ones keep their _archive_/ prefix) and check each.
		for (const m of String(t).matchAll(
			/(?:_archive_\/)?(?:packages|apps|e2e)\/[\w./-]+\.(?:jsx|js|mjs|html)/g,
		)) {
			if (!existsSync(join(ROOT, m[0])))
				broken.push(`\`${String(e.source).slice(0, 60)}…\` → ${m[0]}`);
		}
	}
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

const L = [];
L.push(
	`<!-- GENERATED by scripts/port-status.mjs from port-manifest.json — do not edit by hand. Run: npm run port:report -->`,
);
L.push(``);
L.push(`# Port status — single source of truth`);
L.push(``);
L.push(
	`Round **${meta.round ?? "?"}** · ${meta.updated ?? meta.ledgerGenerated ?? ""} · strategy: [full-port-roadmap.md](./full-port-roadmap.md) · history: [decisions.md](./decisions.md)`,
);
L.push(``);
L.push(`Every GemRB core/plugin source file is accounted for in the mechanical ledger`);
L.push(
	`(the split \`port-manifest*.json\` files, regenerated by \`npm run port:ledger\`). This page is`,
);
L.push(`the only place progress is reported; other docs link here instead of duplicating it.`);
L.push(``);
L.push(`## Completeness`);
L.push(``);
L.push(`| Measure | Value |`);
L.push(`| --- | --- |`);
L.push(
	`| Oracle source files (core + plugins + includes, .cpp/.h) | ${Object.keys(files).length} |`,
);
L.push(`| Oracle lines of code | ${meta.oracleLoc?.toLocaleString("en-US") ?? "?"} |`);
L.push(
	`| Must-port files (kind port + parser) | ${mustPort.length} (${mustPortLoc.toLocaleString("en-US")} LOC) |`,
);
L.push(
	`| Faithful counterparts done (ported + verified) | ${mustPort.filter(([, r]) => DONE.has(r.status)).length} files · ${doneLoc.toLocaleString("en-US")} LOC · **${pct(doneLoc, mustPortLoc)}%** |`,
);
L.push(
	`| Behavioral coverage exists, 1:1 counterpart pending (partial) | ${mustPort.filter(([, r]) => r.status === "partial").length} files · ${partialLoc.toLocaleString("en-US")} LOC · ${pct(partialLoc, mustPortLoc)}% |`,
);
L.push(
	`| Not started | ${mustPort.filter(([, r]) => r.status === "not-started").length} files · ${(mustPortLoc - doneLoc - partialLoc).toLocaleString("en-US")} LOC |`,
);
L.push(
	`| Host seams (GUI/Video/Audio boundaries) | ${byKind.seam ?? 0} files — interface ported, implementation host-side |`,
);
L.push(
	`| Deliberately replaced (drivers, Python GUI, movies, profiler) | ${byKind.replaced ?? 0} files — reasons in the ledger |`,
);
L.push(``);
L.push(
	`Status vocabulary: \`not-started\` → \`partial\` (behavioral coverage in sim/core, no structural 1:1 counterpart) → \`ported\` (faithful counterpart) → \`verified\` (+ unit tests pinning the law).`,
);
L.push(``);
L.push(`### Realistic coverage (LOC-weighted)`);
L.push(``);
L.push(`The file-count headline overstates progress — a 12k-LOC file at 68% is not done.`);
L.push(`Weighting each partial file by its assessed \`portPercent\` gives the honest figure:`);
L.push(``);
L.push(`| Measure | LOC | % of must-port |`);
L.push(`| --- | --- | --- |`);
L.push(
	`| **Realistic done** (full files + assessed partial slices) | ${Math.round(realisticDoneLoc).toLocaleString("en-US")} | **${pct(realisticDoneLoc, mustPortLoc)}%** |`,
);
L.push(
	`| Remaining (realistic) | ${Math.round(realisticRemainingLoc).toLocaleString("en-US")} | ${pct(realisticRemainingLoc, mustPortLoc)}% |`,
);
L.push(
	`| · of which unassessed partials (${unassessedCount} files, counted as 0 above) | ${unassessedLoc.toLocaleString("en-US")} | ${pct(unassessedLoc, mustPortLoc)}% |`,
);
L.push(``);
L.push(
	`Because ${unassessedCount} partial files (${unassessedLoc.toLocaleString("en-US")} LOC) have behavioral coverage but no assessed faithful-port percentage, the true figure lies in the range **${pct(realisticDoneLoc, mustPortLoc)}% (conservative) – ${pct(optimisticDoneLoc, mustPortLoc)}% (if all unassessed partials were complete)**. Assessing those files is the top priority to tighten the estimate.`,
);
L.push(``);
L.push(
	`> ⚠️ **This is "has a body", not "works".** The LOC figure counts mechanically-translated but *unverified* code as done. See **Verification status** below for the proven-vs-unchecked breakdown — working parity is much lower, and the engine is not ready until the unchecked ports are verified and test-pinned.`,
);
L.push(``);
L.push(`### Effect-queue opcode census (live)`);
L.push(``);
L.push(`The faithful engine is the single live behavioral layer (roadmap §2):`);
L.push(``);
L.push(`- **Faithful engine** (\`@grb/engine\`, the 1:1 target): ${engineLine}`);
L.push(`- **Legacy behavioral sim** (\`@grb/sim\`, archived hints-only): ${simLine}`);
L.push(``);
L.push(`Unregistered opcodes stay queued inert — upstream ABORT parity (EffectQueue.cpp:1228).`);
L.push(``);
L.push(`## Waves (default queue; rounds may pull files forward when a behavior demands it)`);
L.push(``);
L.push(`| Wave | Scope | Files | LOC | Done | Partial | Not started | Seam/replaced | LOC done |`);
L.push(`| --- | --- | --- | --- | --- | --- | --- | --- | --- |`);
for (const w of Object.keys(waves).sort((a, b) => a - b)) {
	const v = waves[w];
	L.push(
		`| ${w} | ${WAVE_NAMES[w] ?? ""} | ${v.files} | ${v.loc.toLocaleString("en-US")} | ${v.done} | ${v.partial} | ${v.notStarted} | ${v.seam + v.replaced} | ${pct(v.doneLoc, v.loc)}% |`,
	);
}
L.push(``);
L.push(`## Pending work queue (prioritized)`);
L.push(``);
L.push(`The canonical "what is left" list. Detail/analysis lives in the linked docs;`);
L.push(`status changes happen here (port-manifest.json → pending).`);
L.push(``);
L.push(`| Priority | Item | Detail | Source |`);
L.push(`| --- | --- | --- | --- |`);
for (const p of pending) {
	L.push(
		`| ${p.priority} | **${p.title}** | ${p.detail}${p.cites?.length ? ` (${p.cites.join("; ")})` : ""} | ${p.source ?? ""} |`,
	);
}
L.push(``);
L.push(`## Prioritized remaining work (by remaining LOC)`);
L.push(``);
L.push(`The canonical "what is left" queue, ordered by remaining effort`);
L.push(`(\`loc × (1 − portPercent/100)\`; unassessed partials count their full LOC).`);
L.push(`Assess the unassessed files first to tighten the realistic estimate.`);
L.push(``);
L.push(`| # | File | Remaining LOC | Total LOC | Ported | Wave | Progress |`);
L.push(`| --- | --- | --- | --- | --- | --- | --- |`);
remainingWork.slice(0, 30).forEach((x, i) => {
	const note = x.notes
		? x.notes.replace(/\|/g, "/").slice(0, 120)
		: "_unassessed — behavioral coverage only_";
	const pp = x.portPercent == null ? "?" : `${x.portPercent}%`;
	L.push(
		`| ${i + 1} | \`${x.rel}\` | ${Math.round(x.remainingLoc).toLocaleString("en-US")} | ${x.loc.toLocaleString("en-US")} | ${pp} | ${x.wave} | ${note} |`,
	);
});
L.push(``);
L.push(`## Curated behavioral ledger (entries)`);
L.push(``);
const eTally = {};
for (const e of entries) eTally[e.status] = (eTally[e.status] ?? 0) + 1;
L.push(
	`${entries.length} source→target mappings: ${Object.entries(eTally)
		.sort((a, b) => b[1] - a[1])
		.map(([k, v]) => `${v} ${k}`)
		.join(
			", ",
		)}. These record the behavioral port milestones (rounds 1–${meta.round ?? "?"}); the mechanical ledger above records structural completeness. Full list: the \`entries\` arrays across the split ledger files (see \`scripts/manifest-io.mjs\`).`,
);
L.push(``);
if (archivedSimEntries) {
	L.push(
		`> ${archivedSimEntries} legacy \`@grb/sim\` entries are archived hints (\`_archive_/sim\`), re-mapped to \`@grb/engine\` incrementally as each subsystem's decode + behavior lands in the engine plugins (owner directive). They are historical coverage notes, not live targets.`,
	);
	L.push(``);
}
if (broken.length) {
	L.push(`### Hygiene warnings`);
	L.push(``);
	for (const b of broken) L.push(`- missing target/test: ${b}`);
	L.push(``);
}
L.push(`## Where everything lives`);
L.push(``);
L.push(`| Question | Answer |`);
L.push(`| --- | --- |`);
L.push(`| What is done / what is left? | **this page** (generated from port-manifest.json) |`);
L.push(`| How do we get to 100%? | [full-port-roadmap.md](./full-port-roadmap.md) |`);
L.push(`| Why was X ported this way? | [decisions.md](./decisions.md) (append-only history) |`);
L.push(
	`| What is the law for subsystem X? | [specs/](./specs/) (behavior specs with GemRB cites) |`,
);
L.push(`| How does the audit work? | [parity-recheck-plan.md](./parity-recheck-plan.md) |`);
L.push(`| Player-facing rules & coverage? | [mechanics/index.md](./mechanics/index.md) |`);
L.push(`| Format parser details? | [format-coverage.md](./format-coverage.md) |`);
L.push(``);

const out = join(ROOT, "docs/engine/port-status.md");
writeFileSync(out, L.join("\n"));
console.log(`wrote docs/engine/port-status.md (${L.length} lines)`);
console.log(
	`must-port: ${pct(doneLoc, mustPortLoc)}% full-file done, ${pct(partialLoc, mustPortLoc)}% partial · realistic (LOC-weighted): ${pct(realisticDoneLoc, mustPortLoc)}% done, ${unassessedCount} unassessed partials`,
);
if (broken.length) console.log(`hygiene: ${broken.length} broken entry paths`);
