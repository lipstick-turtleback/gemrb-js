// SPDX-License-Identifier: GPL-2.0-or-later
// check-decisions-log.test.js — pins the decision-log archive gate.
//
// AGENTS.md rule 7 makes `decisions.md` append-only and moves older entries, verbatim, into
// `docs/engine/archive/decisions/` once the log passes ~500–700 lines, listing each moved file in
// the archive README. Until this gate nothing noticed the log growing past 1,000 lines, or an
// entry being deleted instead of moved. The cases build small fixture logs because the real tree
// is inside the rule today (376 lines live, 31 archived files, 0 violations).

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { audit, CEILING, countLines, FLOOR, LOG, MOVE_AT, ROOT } from "./check-decisions-log.mjs";

/** `count` newline-terminated lines of filler. */
const lines = (count) =>
	`${Array.from({ length: count }, (_, i) => `entry ${i + 1}`).join("\n")}\n`;

/**
 * A fixture tree: a live log and archived files.
 * @param {{live?: number, archived?: Record<string, number>}} spec
 */
function tree({ live = 10, archived = {} }) {
	const root = mkdtempSync(join(tmpdir(), "decisions-log-"));
	const write = (rel, text) => {
		const full = join(root, rel);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, text);
	};
	write(LOG, lines(live));
	for (const [name, count] of Object.entries(archived))
		write(`docs/engine/archive/decisions/${name}`, lines(count));
	return root;
}

/** Audit a fixture against a floor small enough to be meaningful there. */
const run = (root, floor = { live: 5, archived: 5, total: 30 }) => {
	try {
		return audit({ root, floor });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
};

test("a log inside the ceiling with every archived file indexed is clean", () => {
	const result = run(tree({ live: 10, archived: { "rounds-1-50.md": 20 } }));
	assert.deepEqual(result.violations, []);
	assert.equal(result.live, 10);
	assert.equal(result.archived, 20);
	assert.equal(result.total, 30);
});

test("past the ceiling the gate fails with the file, the count and the convention", () => {
	assert.equal(CEILING, 700, "the outer edge of rule 7's ~500–700");
	assert.equal(MOVE_AT, 500, "the point at which the move is due, named in the message");
	const result = run(tree({ live: 701, archived: { "rounds-1-50.md": 20 } }));
	assert.deepEqual(
		result.violations.filter((violation) => violation.kind === "over-ceiling"),
		[{ kind: "over-ceiling", file: LOG, detail: "701 lines, ceiling 700" }],
	);
});

test("a log that shrank without the archive growing is an entry deleted, not moved", () => {
	// Ten lines live, twenty archived; drop seven live lines and add nothing.
	const result = run(tree({ live: 3, archived: { "rounds-1-50.md": 20 } }));
	assert.deepEqual(
		result.violations.filter((violation) => violation.kind === "shrink"),
		[{ kind: "shrink", file: LOG, detail: "23 line(s) across log and archive, floor 30" }],
	);
});

test("the same shrink is clean when the archive grew by what the log lost", () => {
	const result = run(tree({ live: 6, archived: { "rounds-1-50.md": 24 } }));
	assert.deepEqual(result.violations, []);
	assert.equal(result.total, 30, "a verbatim move keeps the sum, an append raises it");
});

test("reading nothing is a broken reader, not a clean log", () => {
	const result = run(tree({ live: 0, archived: {} }), { live: 5, archived: 5, total: 0 });
	const kinds = result.violations.map((violation) => violation.kind);
	assert.ok(kinds.includes("floor-live"), kinds.join(","));
	assert.ok(kinds.includes("floor-archive"), kinds.join(","));
});

test("the real tree is inside the rule, above the floor, and fully indexed", () => {
	const result = audit({ root: ROOT });
	assert.deepEqual(result.violations, []);
	assert.ok(result.live <= CEILING, `${result.live} live lines`);
	assert.ok(result.live >= FLOOR.live, `${result.live} live lines read`);
	assert.ok(result.archived >= FLOOR.archived, `${result.archived} archived lines read`);
	assert.ok(result.total >= FLOOR.total, `${result.total} lines across log and archive`);
	assert.ok(result.files.length > 0, "the archive is read");
});

test("line counting matches `wc -l`: a trailing newline does not add a line", () => {
	assert.equal(countLines("a\nb\n"), 2);
	assert.equal(countLines("a\nb"), 1);
	assert.equal(countLines(""), 0);
});
