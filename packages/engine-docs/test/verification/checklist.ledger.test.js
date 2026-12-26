// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: packages/engine-docs/mechanics/verification/checklist.md §"Where results go"
//
// The page makes four checkable statements about the ledger gate rather than about the
// engine: the number of bookkeeping slips `npm run check:ledger` fails on, the two row
// floors it counts through, and the `fixed` ceiling of the live file. All four are
// constants in `scripts/check-found-issues.mjs` (FLOORS/FIXED_CEILING, :37–38) and the
// four problem arms at :122–166; the page restates them for the reader, so this fixture
// keeps the restatement equal to the script. A drifted page number fails here, not in a
// reader's head.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { FIXED_CEILING, FLOORS } from "../../../../scripts/check-found-issues.mjs";

const PAGE = "packages/engine-docs/mechanics/verification/checklist.md";
const page = fs.readFileSync(PAGE, "utf8");

test("the page's ledger floors and fixed ceiling are the script's constants", () => {
	// scripts/check-found-issues.mjs:37–38
	assert.deepEqual([...Object.keys(FLOORS)].sort(), ["archive", "total"]);
	assert.equal(FLOORS.total, 220);
	assert.equal(FLOORS.archive, 150);
	assert.equal(FIXED_CEILING, 0);
	// The page states both floors and the ceiling, so neither side can drift alone.
	assert.match(page, /220 rows across live \+ archive, 150 in the archive/u);
	assert.match(page, /`FIXED_CEILING` is 0/u);
});

test("the page counts four bookkeeping slips, and the script has four non-floor arms", () => {
	const script = fs.readFileSync("scripts/check-found-issues.mjs", "utf8");
	// Every problem is one `problems.push`; two of them are the row floors (:96, :103),
	// so the rest are the bookkeeping slips the page counts.
	const pushes = (script.match(/problems\.push\(/gu) || []).length;
	const floors = (script.match(/below the \$\{floors\./gu) || []).length;
	assert.equal(floors, 2, "the two floor arms");
	assert.equal(pushes, 6, "six problem arms in total");
	assert.equal(pushes - floors, 4, "four bookkeeping slips (:122, :136, :149, :161)");
	assert.match(page, /fails on four bookkeeping slips/u);
	// Each slip is named on the page, in the script's own words.
	assert.match(page, /one Id both open and\s+resolved in the same file/u);
	assert.match(page, /a live `open` while the archive already records the fix/u);
	assert.match(page, /one Id resolved twice with different dispositions/u);
	assert.match(page, /a `fixed` row still in the live\s+file/u);
	// And the script really is the source of those four: its own messages.
	assert.match(script, /one Id cannot be both/u);
	assert.match(script, /still open at line .* but the archive already records its fix/u);
	assert.match(script, /resolved twice with different dispositions/u);
	assert.match(script, /a fixed row moves to the archive verbatim in the round that fixes it/u);
});
