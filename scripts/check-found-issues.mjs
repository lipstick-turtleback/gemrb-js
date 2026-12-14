#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Found-issues ledger guard (AGENTS.md rule 18): every verification finding gets a
// row, and a fixed row moves to `found-issues-archive.md` in the same session so the
// open file stays short. The rule had no instrument, and the ledger proved why it
// needs one: **FA-23 stayed `open` for eleven rounds after its fix landed** (the
// svc-facade census closed at r2108 when `r2066-svc-names.test.js` emptied its
// `UNBOUND` allowlist), and **ST-10 carried both an `open` row and its own
// `fixed r1920` row** — the same Id asserting two opposite things in one file, so a
// reader could not tell whether the store captions worked.
//
// The guard is deliberately narrow: it checks the ledger's *bookkeeping*, not whether
// a finding is true. A row is a markdown table line whose first cell is an Id
// (`FA-23`, `ST-10`, `UAL-1`, …) and whose **last** cell is the status — last, not
// sixth, because cells legitimately quote code containing `|` (`a || b`), which makes
// a positional split lie about the columns.
//
// Three failures:
//   1. live: one Id both `open` and resolved — the same file contradicting itself;
//   2. live `open` while the archive already holds a resolved row for that Id;
//   3. one Id resolved twice with different dispositions (a fix and a re-open whose
//      re-open never reached the live file).
// Vocabulary is *not* enforced: the ledger's statuses carry prose ("`open` (blocked:
// needs IWD2 data)", "**fixed r1887** (`it…`") and tightening it would rewrite history
// rather than check it. The counts are printed so a shrinking corpus is visible.

import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** The open ledger and its archive. */
export const LIVE = "docs/engine/found-issues.md";
export const ARCHIVE = "docs/engine/found-issues-archive.md";

// Closing findings transfers rows between files. The combined floor survives an empty live ledger.
export const FLOORS = { total: 1496, archive: 1444 };
export const FIXED_CEILING = 0;

// An id is one or more upper-case words, then a hyphen and a number: `FA-23`, `ST-10`, `W16-S1-01`,
// `R20-DOC-01`, `DONOTJUMP-1`, `MAPREND-DOC-1`. The rule used to be three hand-listed schemes with
// a `{2,4}`-letter prefix, and every scheme added later stayed invisible until somebody noticed the
// count did not move: wave 17 filed 36 rows and the count stayed put, r2208 filed eleven and the
// generated page still said seven. Wave 4 did it again — `INDEX-1`, `ANCHOR-1`, `FLAKE-1`,
// `DONOTJUMP-1`, `CITE-AA-1` and `TSTOP-1` are all five-plus letters and none of them was counted —
// so the *shape* is the rule now, not a list of the schemes that happened to exist.
const ID = /^(?:[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+)$/u;

/**
 * The disposition a status cell records.
 * @param {string} cell
 * @returns {"open" | "fixed" | "disproven" | "verified" | "other"}
 */
export function disposition(cell) {
	const text = cell.replaceAll("*", "").replaceAll("`", "").trim().toLowerCase();
	if (text.startsWith("open")) return "open";
	if (text.startsWith("fixed")) return "fixed";
	if (text.startsWith("disproven")) return "disproven";
	if (text.startsWith("verified")) return "verified";
	return "other";
}

/**
 * Every ledger row in a file.
 * @param {string} text file contents
 * @returns {{ id: string, status: string, line: number, disposition: string }[]}
 */
export function parseRows(text) {
	const rows = [];
	text.split("\n").forEach((line, index) => {
		if (!line.startsWith("|")) return;
		const cells = line.split("|").map((cell) => cell.trim());
		// cells[0] and the last cell are empty (the outer pipes).
		const id = cells[1];
		if (!ID.test(id ?? "")) return;
		const status = [...cells].reverse().find((cell) => cell !== "") ?? "";
		rows.push({ id, status, line: index + 1, disposition: disposition(status) });
	});
	return rows;
}

/**
 * Check the two ledgers against each other.
 * @param {string} root repository root
 * @param {{ floors?: { total: number, archive: number }, fixedCeiling?: number }} [options]
 * @returns {{
 *   live: ReturnType<typeof parseRows>, archive: ReturnType<typeof parseRows>,
 *   problems: { file: string, id: string, why: string }[]
 * }}
 */
export function scanLedger(root, { floors = FLOORS, fixedCeiling = FIXED_CEILING } = {}) {
	const live = parseRows(readFileSync(join(root, LIVE), "utf8"));
	const archive = parseRows(readFileSync(join(root, ARCHIVE), "utf8"));
	const problems = [];
	if (live.length + archive.length < floors.total) {
		problems.push({
			file: LIVE,
			id: "—",
			why: `${live.length + archive.length} combined rows, below the ${floors.total} floor — the parse is broken`,
		});
	}
	if (archive.length < floors.archive) {
		problems.push({
			file: ARCHIVE,
			id: "—",
			why: `${archive.length} rows, below the ${floors.archive} floor — the parse is broken`,
		});
	}
	const byId = (rows) => {
		const map = new Map();
		for (const row of rows) {
			const list = map.get(row.id) ?? [];
			list.push(row);
			map.set(row.id, list);
		}
		return map;
	};
	const liveById = byId(live);
	const archiveById = byId(archive);
	// Rule 18: a fixed row belongs in the archive, so the open file stays short and readable.
	const fixedCount = live.filter((row) => row.disposition === "fixed").length;
	if (fixedCount > fixedCeiling) {
		problems.push({
			file: LIVE,
			id: "—",
			why:
				`${fixedCount} fixed rows in the open ledger, above the ${fixedCeiling} ceiling — ` +
				"a fixed row moves to the archive verbatim in the round that fixes it (rule 18)",
		});
	}
	for (const [id, rows] of liveById) {
		const open = rows.filter((row) => row.disposition === "open");
		const resolved = rows.filter(
			(row) => row.disposition !== "open" && row.disposition !== "other",
		);
		if (open.length > 0 && resolved.length > 0) {
			problems.push({
				file: LIVE,
				id,
				why:
					`${open.length} open row(s) at line ${open.map((r) => r.line).join(", ")} ` +
					`beside ${resolved.length} resolved row(s) at line ${resolved.map((r) => r.line).join(", ")} — ` +
					"one Id cannot be both; move the fixed row to the archive",
			});
		}
		const archived = (archiveById.get(id) ?? []).filter(
			(row) => row.disposition !== "open" && row.disposition !== "other",
		);
		if (open.length > 0 && archived.length > 0) {
			problems.push({
				file: LIVE,
				id,
				why: `still open at line ${open[0].line} but the archive already records its fix`,
			});
		}
	}
	for (const [id, rows] of archiveById) {
		const kinds = new Set(
			rows.map((row) => row.disposition).filter((kind) => kind !== "open" && kind !== "other"),
		);
		if (kinds.size > 1) {
			problems.push({
				file: ARCHIVE,
				id,
				why: `resolved twice with different dispositions (${[...kinds].join(", ")})`,
			});
		}
	}
	return { live, archive, problems };
}

if (import.meta.main) {
	const { live, archive, problems } = scanLedger(ROOT);
	for (const p of problems) console.log(`ERROR ${p.file} [${p.id}] ${p.why}`);
	const count = (rows, kind) => rows.filter((row) => row.disposition === kind).length;
	console.log(
		`\nfound-issues ledger: ${problems.length} problem(s) — live ${live.length} rows ` +
			`(${count(live, "open")} open, ${count(live, "fixed")} fixed / ${FIXED_CEILING} allowed), ` +
			`archive ${archive.length} rows (${count(archive, "fixed")} fixed)`,
	);
	process.exit(problems.length > 0 ? 1 : 0);
}
