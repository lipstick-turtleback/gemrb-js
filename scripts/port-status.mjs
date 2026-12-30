// port-status.mjs — renders docs/engine/port-status.md, the single
// human-readable porting-progress report. Source of truth: docs/engine/ledger/port-manifest.json
// (mechanical `files` ledger + curated `entries` + `pending` queue).
//
// NEVER edit port-status.md by hand — run `npm run port:status` (or
// `npm run port:report` to rescan the oracle first).
//
// Usage: node scripts/port-status.mjs
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { readDifferences } from "./beyond-gemrb.mjs";
import { disposition, LIVE, parseRows } from "./check-found-issues.mjs";
import { loadManifest } from "./manifest-io.mjs";
import { censusMethods } from "./port-methods.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const manifest = loadManifest();
const files = manifest.files ?? {};
const entries = manifest.entries ?? [];
const pending = manifest.pending ?? [];
const meta = manifest.meta ?? {};

/**
 * The open verification findings, read from the ledger the audits write
 * (`docs/engine/found-issues.md`, rule 18). `verified` in this report means "a named
 * test exists" — never "no known divergence" — so the report has to carry the count
 * itself: wave 17 filed 52 rows while every generated percentage still read "100%
 * proven". A row is `| Id | Sev | port locations | oracle | finding | status |`, so the
 * severity is the second cell, the ports are the third, and the disposition comes from
 * the shared parser (the last cell).
 * @returns {{ rows: number, bySeverity: Record<string, number>, files: number }}
 */
function openFindings() {
	let text;
	try {
		text = readFileSync(join(ROOT, LIVE), "utf8");
	} catch (error) {
		console.error(`port-status: cannot read the found-issues ledger: ${error.message}`);
		return { rows: 0, bySeverity: {}, files: 0 };
	}
	const lines = text.split("\n");
	const open = parseRows(text).filter((row) => row.disposition === "open");
	const bySeverity = {};
	const paths = new Set();
	for (const row of open) {
		const cells = (lines[row.line - 1] ?? "").split("|").map((c) => c.trim());
		// The severity cell carries prose (`P3 (blocks 2b)`, `P4 (measurement)`, `low`), so the
		// bucket comes from the leading `Pn` and anything else lands in `other` — the buckets must
		// always sum to the row count. r2208: the four off-vocabulary cells made the page print
		// "7 rows (0 P0 · 0 P1 · 0 P2 · 3 P3)", a total contradicted by its own parts.
		const severity = /^P\d/u.exec(cells[2] ?? "")?.[0] ?? "other";
		bySeverity[severity] = (bySeverity[severity] ?? 0) + 1;
		for (const m of (cells[3] ?? "").matchAll(/`([\w./-]+\.(?:js|mjs|cpp|h|py))(?::[^`]*)?`/g)) {
			paths.add(m[1]);
		}
	}
	return { rows: open.length, bySeverity, files: paths.size };
}
const openDebt = openFindings();

/**
 * The round the page reports: the highest `rNNNN` the append-only decision log names, or
 * `meta.round` when the log cannot be read. The manifest field is hand-maintained and had drifted
 * thirty rounds behind (r2177 while HEAD was r2207) — the header of the page AGENTS.md rule 7 calls
 * the single source of truth stated a round no one had worked in (r2208, R20-CO-02).
 * @returns {number|null}
 */
function latestRound() {
	let fromLog = 0;
	try {
		const text = readFileSync(join(ROOT, "docs/engine/decisions.md"), "utf8");
		for (const m of text.matchAll(/\br(\d{3,5})\b/gu)) fromLog = Math.max(fromLog, Number(m[1]));
	} catch (error) {
		console.error(`port-status: cannot read the decision log: ${error.message}`);
	}
	return Math.max(fromLog, Number(meta.round ?? 0)) || null;
}
const round = latestRound();

/**
 * The newest date of a decision log, in either of the two shapes the log has carried: the bullet
 * entries (`- **2026-12-24 · …`) and the sections it grew into (`## 2026-12-31 · …`). Reading only
 * the first reported "?" the moment the bullets were archived (2026-12-31).
 * @param {string} text the whole log
 * @returns {string|undefined}
 */
export function lastDecisionDay(text) {
	return [...text.matchAll(/^(?:- \*\*|## )(\d{4}-\d\d-\d\d)/gmu)]
		.map(([, day]) => day)
		.sort()
		.at(-1);
}

/** The date of the newest entry of the decision log; rounds stopped being numbered on 2026-12-23. */
function latestDay() {
	try {
		const text = readFileSync(join(ROOT, "docs/engine/decisions.md"), "utf8");
		return lastDecisionDay(text);
	} catch (error) {
		console.error(`port-status: cannot read the decision log: ${error.message}`);
		return null;
	}
}
// P5 is a real severity in this ledger — a latent difference with no player-visible state
// (round 54's OPT53-7/OPT53-9 are the first two open rows to carry it; the archive has more).
// Only P0–P3 print when they are zero; every deeper bucket prints when a row landed in it, so
// the line's parts always sum to its own total.
const ZERO_BUCKETS = new Set(["P0", "P1", "P2", "P3"]);
const severityBuckets = ["P0", "P1", "P2", "P3", "P4", "P5"]
	.filter((s) => ZERO_BUCKETS.has(s) || (openDebt.bySeverity[s] ?? 0) > 0)
	.concat((openDebt.bySeverity.other ?? 0) > 0 ? ["other"] : []);
const severityLine = severityBuckets.map((s) => `${openDebt.bySeverity[s] ?? 0} ${s}`).join(" · ");

// ---------------------------------------------------------------------------
// Tallies
// ---------------------------------------------------------------------------

/**
 * The statuses that mean "the body is finished". `done` is the host-side spelling the seam and
 * replaced records use (`core/Audio/*`, `plugins/SDLVideo/*`, `plugins/GUIScript/GUIScript.cpp`);
 * it counts the same as `ported` so a must-port record marked `done` can never fall through to
 * "Not started" in the completeness table (wave 15: 28 records carried it and `DONE` did not).
 */
const DONE = new Set(["ported", "verified", "done"]);
/**
 * The four porting stages, in order, and the one host-side status that is not a stage. Every status
 * the ledger holds must appear here: `statusVocabulary` refuses an unknown one instead of printing a
 * page whose legend is silent about a value the tables show (rule 12).
 */
export const STATUS_STAGES = ["not-started", "partial", "ported", "verified"];
export const STATUS_MEANING = {
	"not-started": "no body yet",
	partial: "behavioral coverage exists, no structural 1:1 counterpart",
	ported: "faithful counterpart",
	verified: "ported + unit tests pinning the law",
	done: "host-side counterpart finished (seam/replaced records; same weight as ported)",
};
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

/**
 * The `<details>` vocabulary, rendered from the statuses the ledger actually holds: every stage with
 * its file count, then the host-side spelling if any record uses it. An unknown status throws — a
 * page whose legend is silent about a value its own tables print is the defect this replaces (wave
 * 15: 28 records said `done` and no line on the page named it).
 * @param {Record<string, number>} byStatus status → file count, from the ledger
 * @returns {string[]} markdown lines, `<details>` included
 */
export function statusVocabulary(byStatus) {
	const unknown = Object.keys(byStatus).filter((status) => !(status in STATUS_MEANING));
	if (unknown.length) {
		throw new Error(
			`port-status: unknown status ${unknown.join(", ")} — add it to STATUS_MEANING (and the legend) ` +
				"before the report can describe the ledger",
		);
	}
	const count = (status) => (byStatus[status] ? ` (${byStatus[status]})` : "");
	const present = Object.keys(byStatus).sort();
	const ordered = [...STATUS_STAGES, ...present.filter((s) => !STATUS_STAGES.includes(s))];
	// The chain first (a reader scans the order), then one line per value, so a meaning never has to
	// share a line with the arrow that orders it.
	const chain = STATUS_STAGES.filter((s) => byStatus[s])
		.map((s) => `\`${s}\`${count(s)}`)
		.join(" → ");
	const lines = [`<details><summary>Status vocabulary</summary>`, ``, `${chain}.`, ``];
	for (const status of ordered) {
		if (!byStatus[status]) continue;
		lines.push(`- \`${status}\`${count(status)} — ${STATUS_MEANING[status]}`);
	}
	lines.push("", `</details>`);
	return lines;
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
// Live opcode census — @gemrb-js/engine: the faithful 1:1 FXOpcodes port (the single
// live behavioral layer). Counted by binding buildFxOpcodes() against the real
// bg2 effects.ids and tallying how many of the 324 opcodes resolve to a handler.
// @grb/sim was archived to _archive_/sim and the whole _archive_ tree was deleted
// after 26dbfabf (owner directive); its ledger rows are historical hints.
// ---------------------------------------------------------------------------

// Parse bg2 effects.ids → { opcode: name } + the total count.
function loadEffectsIds() {
	const idsPath = join(ROOT, "_refs_/gemrb-master/gemrb/unhardcoded/bg2/effects.ids");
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
	const { OpcodeRegistry, buildFxOpcodes } = await import("@gemrb-js/engine");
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
	"retired — superseded by the faithful `@gemrb-js/engine` port; the `_archive_/` tree was deleted after commit `26dbfabf` (recover it from git history), and its ledger rows stay as historical hints.";

// ---------------------------------------------------------------------------
// Hygiene: curated entries pointing at missing files
// ---------------------------------------------------------------------------

const broken = [];
let archivedSimEntries = 0;
for (const e of entries) {
	// Legacy @grb/sim entries are archived hints (_archive_/sim), re-mapped to
	// engine incrementally (owner directive) — historical, but their paths must still
	// exist: wave-15 W15-33 found 89 rows naming the deleted packages/sim|core.
	if (e.status === "archived") archivedSimEntries++;
	// `removed` records a deliberate deletion (r1629 deleted the area census); its
	// `target` cell is the prose that explains why, so the path tokens inside it must
	// not be checked for existence — that produced a permanent "missing target" warning
	// on the single source of truth until wave 17.
	if (e.status === "removed") continue;
	for (const t of [e.target, ...(e.tests ?? [])]) {
		if (!t) continue;
		// targets/tests may join several paths with " + " and carry annotations;
		// extract every path-like token (archived ones keep their _archive_/ prefix) and check each.
		for (const m of String(t).matchAll(
			/(?:_archive_\/sim|(?:_archive_\/)?(?:packages|apps|e2e))\/[\w./-]+\.(?:jsx|js|mjs|html)/g,
		)) {
			// `_archive_/…` paths name the deleted archive tree (last in 26dbfabf): they are
			// history, not files that can be checked on disk.
			if (m[0].startsWith("_archive_/")) continue;
			if (!existsSync(join(ROOT, m[0])))
				broken.push(`\`${String(e.source).slice(0, 60)}…\` → ${m[0]}`);
		}
	}
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

const REPORT_DIR = join(ROOT, "docs/engine");
const priorityOrder = ["P0", "P1", "P2", "P3"];
const pendingByPriority = Object.fromEntries(
	priorityOrder.map((priority) => [
		priority,
		pending.filter((p) => p.priority === priority).length,
	]),
);
const queueSummary = priorityOrder
	.filter((priority) => pendingByPriority[priority] > 0)
	.map((priority) => `${pendingByPriority[priority]} ${priority}`)
	.join(" · ");

function clip(text, max) {
	const clean = String(text ?? "")
		.replace(/\s+/g, " ")
		.trim();
	if (clean.length <= max) return clean;
	const cut = clean.slice(0, max);
	const space = cut.lastIndexOf(" ");
	return `${cut.slice(0, space > max * 0.6 ? space : max).trim()}…`;
}

function summarize(text, max = 240) {
	const clean = String(text ?? "")
		.replace(/\s+/g, " ")
		.trim();
	const remaining = clean.match(/Remaining:\s*([\s\S]*?)(?:\.\s|$)/)?.[1];
	return clip(remaining ? `Remaining: ${remaining}` : clean, max);
}

function sourceLink(source = "") {
	const label = String(source);
	const token = label.match(/(?:docs\/[\w./-]+\.(?:md|json)|AGENTS\.md|[\w-]+\.md)/)?.[0];
	if (!token) return `\`${source}\``;
	const candidates = [
		join(ROOT, token),
		join(REPORT_DIR, token),
		join(ROOT, "docs/engine/archive", token),
	];
	const found = candidates.find((candidate) => existsSync(candidate));
	if (!found) return `\`${source}\``;
	let href = relative(REPORT_DIR, found).replaceAll("\\", "/");
	if (!href.startsWith(".")) href = `./${href}`;
	if (found === join(REPORT_DIR, "port-status.md")) {
		const sectionAnchors = {
			"Verification status": "verification-status-mechanical-ports",
			"Prioritized remaining work": "prioritized-remaining-work-by-remaining-loc",
		};
		const section = label.match(/\(([^)]+)\)/)?.[1];
		if (sectionAnchors[section]) href += `#${sectionAnchors[section]}`;
	}
	return `[${source}](${href})`;
}

function citeMarkdown(cites = []) {
	return cites.map((cite) => `\`${cite}\``).join(", ");
}

const L = [];
L.push(
	`<!-- GENERATED by scripts/port-status.mjs from docs/engine/ledger/port-manifest.json — do not edit by hand. Run: npm run port:report -->`,
);
L.push(``);
L.push(`# Port status — single source of truth`);
L.push(``);
L.push(
	`Last decision: **${latestDay() ?? "?"}** · [beyond GemRB](./beyond-gemrb.md) · [what is left](./remaining-parts-plan.md) · [decision history](./decisions.md)`,
);
L.push(``);
L.push(
	`**Jump to:** [pending queue](#pending-work-queue-prioritized) · [remaining files](#prioritized-remaining-work-by-remaining-loc) · [verification](#verification-status-mechanical-ports)`,
);
L.push(``);
L.push(
	`Every GemRB core/plugin source file is accounted for in the ledger, \`docs/engine/ledger/\`. This page is the generated progress report; other docs link here instead of duplicating status.`,
);
L.push(``);
L.push(
	`The percentages say how much of GemRB's structure is here. They do not say how well the game plays or looks: where GemRB itself is wrong or stops short, the port follows the game's own data and art, and no upstream line counts that.`,
);
L.push(``);
L.push(`## At a glance`);
L.push(``);
L.push(
	`- **Beyond GemRB:** **${readDifferences(ROOT).length} differences**, each with a ledger row and a test: see [\`beyond-gemrb.md\`](beyond-gemrb.md).`,
);
L.push(
	`- **Realistic structural coverage:** **${pct(realisticDoneLoc, mustPortLoc)}%** (${Math.round(realisticDoneLoc).toLocaleString("en-US")} / ${mustPortLoc.toLocaleString("en-US")} must-port LOC).`,
);
L.push(
	`- **Remaining structural work:** **${Math.round(realisticRemainingLoc).toLocaleString("en-US")} LOC** across ${partialRecs.length} partial files.`,
);
L.push(`- **Pending work queue:** ${pending.length} items (${queueSummary}).`);
L.push(
	`- **Open verification findings:** **${openDebt.rows} rows** (${severityLine}) across ${openDebt.files} files — \`verified\` means "a named test exists", never "no known divergence": see [\`found-issues.md\`](found-issues.md).`,
);
L.push(
	`- **Method-name inventory:** \`npm run port:methods\` (\`--audit\` for every name) — the line-weight estimate above is a \`portPercent\` judgement, not a list of unresolved upstream functions; the census resolves each upstream method name against the engine (target file, a relocated sibling module, or a documented folded port).`,
);
L.push(`- **BG2 effect opcodes:** ${engineLine.replace(/\*\*/g, "")}`);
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
L.push(...statusVocabulary(byStatus));
L.push(``);
L.push(`### Realistic coverage (LOC-weighted)`);
L.push(``);
L.push(
	`Full files count at 100%; each partial file contributes its assessed \`portPercent\`. This avoids treating a large partial file as complete.`,
);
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
if (unassessedCount > 0) {
	L.push(
		`Because ${unassessedCount} partial files (${unassessedLoc.toLocaleString("en-US")} LOC) have no assessed faithful-port percentage, the true figure lies between **${pct(realisticDoneLoc, mustPortLoc)}% (conservative)** and **${pct(optimisticDoneLoc, mustPortLoc)}% (if all were complete)**. Assessing them is the next estimate-tightening task.`,
	);
} else {
	// The sentence is about the must-port denominator. Say so, and say what the host-side partials
	// are: 16 seam records are also `partial`, and only some of them carry a percentage (wave 15
	// measured 11 with null), so "they carry no percentage" would have been false for the other five.
	const hostPartials = Object.entries(files).filter(
		([, r]) => r.status === "partial" && r.kind !== "port" && r.kind !== "parser",
	);
	const hostUnassessed = hostPartials.filter(([, r]) => r.portPercent == null).length;
	L.push(
		`All must-port partial files have an assessed faithful-port percentage, so the realistic figure ` +
			`has no unassessed range.` +
			(hostPartials.length
				? ` ${hostPartials.length} host-side records are also \`partial\` ` +
					`(${hostUnassessed} of them unassessed); they sit outside this denominator, so no ` +
					"figure above depends on them."
				: ""),
	);
}
L.push(``);
L.push(
	`> **Important:** structural coverage means "has a ported body", not "works". The verification section below separates code-review and test-pinned law from unchecked transcription.`,
);
L.push(``);
// Measured function-body depth (plan §3.1.4). The figure is produced by
// port-depth.mjs (through port-ledger), never hand-written; this section only
// renders it, lowest first, because low depth is where reading pays.
const depthRows = Object.entries(files)
	.filter(([, r]) => r.status === "partial" && r.depthPercent != null)
	.sort((a, b) => a[1].depthPercent - b[1].depthPercent);
if (depthRows.length) {
	L.push(`### Measured depth (function-body census)`);
	L.push(``);
	L.push(
		`How much of each upstream function body's *shape* the port carries: branch points, LOC and game-type checks per function, weighted by upstream size (\`npm run port:depth\`, produced by \`scripts/port-depth.mjs\` through \`npm run port:ledger\`). **Depth is not parity** — a port can reproduce a law with fewer branches by delegating or reading a table — so this column ranks reading; the hand \`portPercent\` stays the estimate until the census is reviewed function by function.`,
	);
	L.push(``);
	L.push(`| Upstream file | Measured depth | Hand portPercent | LOC |`);
	L.push(`| --- | --- | --- | --- |`);
	for (const [rel, r] of depthRows) {
		L.push(
			`| ${sourceLink(rel)} | **${r.depthPercent}%** | ${r.portPercent ?? "—"}% | ${r.loc.toLocaleString("en-US")} |`,
		);
	}
	L.push(``);
	L.push(
		`Clearing a \`SHALLOW\`/\`FEATURE-DROP\`/\`STUB\` flag is a branch-level read plus a pinning test, never a threshold change (plan §14).`,
	);
	L.push(``);
}
// Method presence (measured, r1928/LB-1). The census counts upstream method *names*
// that resolve in the engine — a measurement, unlike the hand `portPercent`, which
// assesses body fidelity. Both are published so the "remaining LOC" figure is read
// with the fact that no method is absent.
const methodRows = censusMethods();
if (methodRows.length) {
	const methodTotal = methodRows.reduce((s, r) => s + r.total, 0);
	const methodPresent = methodRows.reduce((s, r) => s + r.present, 0);
	const methodMissing = methodTotal - methodPresent;
	L.push(`### Method presence (measured)`);
	L.push(``);
	L.push(
		`Every upstream method name of the class-based partial files, resolved against the engine (\`npm run port:methods\`, \`scripts/port-methods.mjs\`): target file, a relocated sibling module, or a documented folded port. **This counts names, not bodies** — it answers "is anything absent?", not "is the body faithful?", which is what the hand \`portPercent\` above and the verification section below measure.`,
	);
	L.push(``);
	L.push(`| Upstream file | Methods present | Hand portPercent | Missing |`);
	L.push(`| --- | --- | --- | --- |`);
	for (const r of [...methodRows].sort((a, b) => b.loc - a.loc)) {
		L.push(
			`| ${sourceLink(r.rel)} | ${r.present}/${r.total} (${r.methodPercent}%) | ${r.oldPercent ?? "—"}% | ${r.missing} |`,
		);
	}
	L.push(``);
	L.push(
		`**Total: ${methodPresent}/${methodTotal} methods present, ${methodMissing} missing across ${methodRows.length} files.** Where a hand percentage sits far below its presence row, the note trail in the ledger is the arbiter — see \`LB-1\` in [\`found-issues.md\`](found-issues.md).`,
	);
	L.push(``);
}
L.push(`### Effect-queue opcode census (live)`);
L.push(``);
L.push(`- **Faithful engine** (\`@gemrb-js/engine\`): ${engineLine}`);
L.push(`- **Legacy sim:** ${simLine}`);
L.push(``);
L.push(`Unregistered opcodes stay queued inert — upstream ABORT parity (EffectQueue.cpp:1231).`);
L.push(``);
L.push(`<!-- VERIFICATION_STATUS -->`);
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
L.push(
	`${pending.length} current work contracts (${queueSummary}). Each item links to its governing doc; long detail and oracle cites stay collapsed.`,
);
L.push(``);
const sortedPending = [...pending].sort((a, b) => {
	const priority = priorityOrder.indexOf(a.priority) - priorityOrder.indexOf(b.priority);
	return priority || String(a.title).localeCompare(String(b.title));
});
for (const p of sortedPending) {
	const detail = String(p.detail ?? "").trim();
	const cites = p.cites ?? [];
	const focus = p.summary ?? summarize(detail);
	L.push(`### ${p.priority} · ${p.title}`);
	L.push(``);
	L.push(`**Focus:** ${focus}`);
	L.push(``);
	L.push(`**Source:** ${sourceLink(p.source)}`);
	L.push(``);
	if (!p.summary && (detail.length > 360 || cites.length > 5)) {
		L.push(
			`<details><summary>Full detail${cites.length ? ` and ${cites.length} oracle cites` : ""}</summary>`,
		);
		L.push(``);
		L.push(detail);
		if (cites.length) {
			L.push(``);
			L.push(`**Oracle cites:** ${citeMarkdown(cites)}`);
		}
		L.push(``);
		L.push(`</details>`);
	} else {
		if (!p.summary && detail && detail !== focus) {
			L.push(detail);
			L.push(``);
		}
		if (cites.length > 5) {
			L.push(`<details><summary>${cites.length} oracle cites</summary>`);
			L.push(``);
			L.push(citeMarkdown(cites));
			L.push(``);
			L.push(`</details>`);
		} else if (cites.length) {
			L.push(`**Oracle cites:** ${citeMarkdown(cites)}`);
			L.push(``);
		}
	}
	L.push(``);
}
L.push(``);
L.push(`## Prioritized remaining work (by remaining LOC)`);
L.push(``);
L.push(
	`Top ${Math.min(20, remainingWork.length)} of ${remainingWork.length} partial files, ordered by \`loc × (1 − portPercent/100)\`; unassessed partials count their full LOC. The complete ledger remains in \`docs/engine/ledger/\`.`,
);
L.push(``);
L.push(`| # | File | Remaining LOC | Total LOC | Ported | Wave | Current coverage |`);
L.push(`| --- | --- | --- | --- | --- | --- | --- |`);
remainingWork.slice(0, 20).forEach((x, i) => {
	const note = x.notes
		? clip(x.notes.replace(/\|/g, "/"), 110)
		: "Unassessed — behavioral coverage only";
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
		)}. These record the behavioral port milestones (rounds 1–${round ?? "?"}); the mechanical ledger above records structural completeness. Full list: the \`entries\` arrays across the split ledger files (see \`scripts/manifest-io.mjs\`).`,
);
L.push(``);
if (archivedSimEntries) {
	L.push(
		`> ${archivedSimEntries} legacy \`@grb/sim\` entries are archived hints (\`_archive_/sim\`, deleted after commit \`26dbfabf\`), re-mapped to \`@gemrb-js/engine\` incrementally as each subsystem's decode + behavior lands in the engine plugins (owner directive). They are historical coverage notes, not live targets.`,
	);
	L.push(``);
}
if (openDebt.rows) {
	L.push(`### Open verification findings`);
	L.push(``);
	L.push(
		`**${openDebt.rows} open rows** (${severityLine}) across ${openDebt.files} files, filed by the parity-audit waves in [\`found-issues.md\`](found-issues.md).`,
	);
	L.push(``);
	L.push(
		`They are the difference between *transcribed* and *faithful*: a file can be \`ported\` (a body exists), \`verified\` (a named test pins it) and still carry an open P2 divergence, because the marker tiers count tests, not parity. Wave 17 (2026-12-08) re-statused the four files an open P2 disproved (\`${["core/MoviePlayer.cpp", "core/Streams/FileCache.cpp", "plugins/AREImporter/AREImporter.cpp", "core/Spell.cpp"].join("`, `")}\`) from \`verified\` back to \`ported\`. Read the ledger before trusting any percentage on this page.`,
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
L.push(`- **What is left:** [remaining-parts-plan.md](./remaining-parts-plan.md)`);
L.push(`- **Where the port goes further than GemRB:** [beyond-gemrb.md](./beyond-gemrb.md)`);
L.push(`- **Why a port was made:** [decisions.md](./decisions.md) (append-only history)`);
L.push(
	`- **Subsystem law:** [mechanics/](../../packages/engine-docs/mechanics/index.md) (GemRB-cited rendering and gameplay mechanics, rule 25)`,
);
L.push(`- **Audit method:** [parity-recheck-plan.md](./parity-recheck-plan.md)`);
L.push(
	`- **Player-facing rules:** [mechanics/index.md](../../packages/engine-docs/mechanics/index.md)`,
);
L.push(``);

const out = join(ROOT, "docs/engine/port-status.md");

/**
 * `--check` compares the page the ledger would produce with the committed one and fails on drift,
 * comparing the generator's own text only: the `Verification status` section between the markers is
 * `scripts/verify-status.mjs`'s to write, so it is collapsed back to the marker before the compare.
 * Without this the header could lag the body it sits above — wave 5 found `:16` still claiming
 * "31 rows" while the section below it printed 38, because nothing in `npm run check` ever
 * regenerated the page (a gate that only rewrites its own section cannot notice the rest).
 */
function verificationCollapsed(text) {
	const marker = "<!-- VERIFICATION_STATUS -->";
	const sectionPattern =
		/<!-- VERIFICATION_STATUS_START -->[\s\S]*?<!-- VERIFICATION_STATUS_END -->/;
	if (sectionPattern.test(text)) return text.replace(sectionPattern, marker);
	// Older reports appended the section at the end and have no markers at all.
	const at = text.indexOf("\n## Verification status");
	return at < 0 ? text : `${text.slice(0, at)}\n${marker}\n`;
}

/**
 * The first line where the committed report and the rendered one differ, 1-based, or 0 when they
 * agree. A trailing newline is Prettier's, not the generator's.
 * @param {string} committed
 * @param {string} expected
 * @returns {{ line: number, committed: string, expected: string }}
 */
function firstDifference(committed, expected) {
	const was = verificationCollapsed(committed).trimEnd().split("\n");
	const should = expected.trimEnd().split("\n");
	const index = was.findIndex((text, i) => text !== should[i]);
	if (index < 0) {
		// Same prefix: one side ran out of lines.
		if (was.length === should.length) return { line: 0, committed: "", expected: "" };
		const line = Math.min(was.length, should.length) + 1;
		return {
			line,
			committed: was[line - 1] ?? "(missing)",
			expected: should[line - 1] ?? "(missing)",
		};
	}
	return { line: index + 1, committed: was[index], expected: should[index] };
}

// Importable for its helpers (`scripts/port-status.test.js`); only the entry point writes or checks.
const isEntryPoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntryPoint) {
	if (process.argv.includes("--check")) {
		let current = "";
		try {
			current = readFileSync(out, "utf8");
		} catch (error) {
			console.error(`port-status --check: cannot read the report: ${error.message}`);
			process.exit(1);
		}
		const { line, committed, expected } = firstDifference(current, L.join("\n"));
		if (line) {
			console.error(
				`port-status --check: docs/engine/port-status.md is stale at line ${line}\n  committed: ${committed.slice(0, 160)}\n  ledger:    ${expected.slice(0, 160)}\n  run \`npm run port:status\` and commit the report (rule 7: status lives in one generated place).`,
			);
			process.exit(1);
		}
		console.log(
			`port-status --check: docs/engine/port-status.md matches the ledger (${L.length} lines)`,
		);
	} else {
		// Keep the `Verification status` section `verify-status.mjs` wrote: regenerating the page
		// without it breaks every anchor into `#verification-status-mechanical-ports` until the
		// next `npm run verify:status`, and `npm run port:status` on its own is a normal way to
		// refresh the ledger figures.
		let preserved = "";
		try {
			preserved =
				/<!-- VERIFICATION_STATUS_START -->[\s\S]*?<!-- VERIFICATION_STATUS_END -->/.exec(
					readFileSync(out, "utf8"),
				)?.[0] ?? "";
		} catch {
			// No previous page: the fresh one simply has the marker, as a first generation should.
		}
		const body = preserved
			? L.join("\n").replace("<!-- VERIFICATION_STATUS -->", preserved)
			: L.join("\n");
		writeFileSync(out, body);
		console.log(
			`wrote docs/engine/port-status.md (${L.length} lines${preserved ? ", verification section preserved" : ""})`,
		);
	}
}
console.log(
	`must-port: ${pct(doneLoc, mustPortLoc)}% full-file done, ${pct(partialLoc, mustPortLoc)}% partial · realistic (LOC-weighted): ${pct(realisticDoneLoc, mustPortLoc)}% done, ${unassessedCount} unassessed partials`,
);
if (broken.length) console.log(`hygiene: ${broken.length} broken entry paths`);

export { firstDifference, verificationCollapsed };
