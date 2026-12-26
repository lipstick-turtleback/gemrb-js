// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: packages/engine-docs/mechanics/verification/checklist.md
//
// The checklist is the audit's index: other records cite its case IDs, and a reviewer works
// through it section by section. Nothing pinned its shape, so a merge could duplicate a case,
// invent an ID typo, or drop a case under no section at all and the page would still read fine.
// This test pins the bookkeeping only — whether a case's subject is right is the auditor's job.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const PAGE = new URL("../../mechanics/verification/checklist.md", import.meta.url);
/** A case line: `- [ ] **COM-02 THAC0/defense.** …` (the body may run on). */
const CASE = /^- \[ \] \*\*([A-Z0-9]{3,6})-(\d{2}) ([^*]+?)\.\*\* ?(.*)$/;
/**
 * Section headings that own cases, in the order the audit works through them. The
 * "Setup and evidence" section states the procedure and owns no case, so it is not here.
 */
const SECTIONS = [
	"## P0 — character creation, data, and opening",
	"## P0 — world clock, script execution, and player orders",
	"## P0 — melee, ranged combat, defenses, and damage",
	"## P0 — casting, saves, effects, and rest",
	"## P1 — items, thieving, stores, and travel",
	"## P1 — dialogue, advancement, and persistence",
	"## P1 — HUD and interaction parity",
	"## End-to-end gates",
];
/** The ID prefixes the checklist uses; a new family has to be added here on purpose. */
const PREFIXES = new Set([
	"BOOT",
	"COM",
	"E2E",
	"HUD",
	"ITEM",
	"MAG",
	"NAV",
	"NEW",
	"QUEST",
	"REP",
	"REST",
	"SAVE",
	"SIM",
	"STORE",
	"THIEF",
	"TRAVEL",
	"XP",
]);

function cases() {
	const lines = readFileSync(PAGE, "utf8").split("\n");
	const out = [];
	let section = null;
	lines.forEach((line, index) => {
		if (line.startsWith("## ")) section = line.trim();
		const match = CASE.exec(line);
		if (!match) return;
		out.push({
			id: `${match[1]}-${match[2]}`,
			prefix: match[1],
			title: match[3],
			body: match[4],
			section,
			line: index + 1,
		});
	});
	return { out, lines };
}

test("every case has a unique, well-formed ID under a section that owns it", () => {
	const { out, lines } = cases();
	assert.ok(out.length >= 40, `only ${out.length} cases found — the parser or the page changed`);
	const seen = new Map();
	for (const c of out) {
		assert.ok(
			PREFIXES.has(c.prefix),
			`${c.id} uses an unknown prefix "${c.prefix}" (line ${c.line})`,
		);
		assert.ok(SECTIONS.includes(c.section), `${c.id} (line ${c.line}) sits under "${c.section}"`);
		assert.ok(!seen.has(c.id), `${c.id} appears twice: line ${seen.get(c.id)} and line ${c.line}`);
		seen.set(c.id, c.line);
	}
});

test("every section carries at least one case", () => {
	const { out } = cases();
	const populated = new Set(out.map((c) => c.section));
	assert.deepEqual(
		SECTIONS.filter((section) => !populated.has(section)),
		[],
		"an empty section means the audit order lost a step",
	);
});

test("every case states its instruction, not just a title", () => {
	const { out, lines } = cases();
	for (const c of out) {
		// Either the same line carries the instruction, or the next line continues it.
		const next = (lines[c.line] ?? "").trim();
		const carried = c.body.trim().length > 0 || (next.length > 0 && !next.startsWith("- ["));
		assert.ok(carried, `${c.id} (line ${c.line}) has a title and no instruction`);
		assert.ok(c.title.trim().length > 2, `${c.id} (line ${c.line}) has no title`);
	}
});

test("the case IDs stay in numeric order inside each prefix family", () => {
	const { out } = cases();
	const byPrefix = new Map();
	for (const c of out) {
		const list = byPrefix.get(c.prefix) ?? [];
		list.push(c.id);
		byPrefix.set(c.prefix, list);
	}
	for (const [prefix, ids] of byPrefix) {
		assert.deepEqual(
			ids,
			[...ids].sort(),
			`${prefix} cases are not in numeric order: ${ids.join(", ")}`,
		);
	}
});
