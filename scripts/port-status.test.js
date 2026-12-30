// SPDX-License-Identifier: GPL-2.0-or-later
// port-status.test.js — pins the drift check that guards the generated progress report
// (rule 7: status lives in one generated place).
//
// The check exists because the report could contradict itself: its header line reads the
// open-findings count from the ledger, while the `Verification status` section below it is
// written by `verify-status.mjs` — and nothing in `npm run check` ever regenerated the page.
// Wave 5 found the header claiming "31 rows" above a section that printed 38.
//
// The one property that matters is that the check must NOT be fooled by the section it does
// not own: a fresh `verify-status` run rewrites text between its markers on every check, so a
// compare that did not collapse that section would fail on every run (noisy, then ignored) and
// one that collapsed too much would pass a stale header (silent). Both directions are pinned.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LEDGER_FILES } from "./manifest-io.mjs";
import {
	firstDifference,
	lastDecisionDay,
	STATUS_STAGES,
	statusVocabulary,
	verificationCollapsed,
} from "./port-status.mjs";

const MARK = "<!-- VERIFICATION_STATUS -->";
const section = (body) =>
	`<!-- VERIFICATION_STATUS_START -->\n${body}\n<!-- VERIFICATION_STATUS_END -->`;

test("the verification section collapses to its marker, whatever it says", () => {
	const first = `# Report\n\n${section("| verified | 900 |")}\n\n## Tail\n`;
	const second = `# Report\n\n${section("| verified | 901 |\n| reviewed | 2 |")}\n\n## Tail\n`;
	assert.equal(verificationCollapsed(first), `# Report\n\n${MARK}\n\n## Tail\n`);
	assert.equal(verificationCollapsed(second), verificationCollapsed(first));
});

test("a legacy report with the section appended and no markers collapses too", () => {
	const legacy = "# Report\n\nbody\n\n## Verification status\n\n| verified | 900 |\n";
	assert.equal(verificationCollapsed(legacy), `# Report\n\nbody\n\n${MARK}\n`);
	assert.equal(verificationCollapsed("# Report\n\nbody\n"), "# Report\n\nbody\n");
});

test("drift outside the section is reported at the line it starts", () => {
	const committed = `# Report\n\n- **Open findings:** **31 rows**\n\n${section("| verified | 900 |")}\n`;
	const expected = `# Report\n\n- **Open findings:** **38 rows**\n\n${MARK}\n`;
	const drift = firstDifference(committed, expected);
	assert.equal(drift.line, 3);
	assert.match(drift.committed, /31 rows/u);
	assert.match(drift.expected, /38 rows/u);
});

test("the same page with a rewritten verification section is not drift", () => {
	const expected = `# Report\n\nbody\n\n${MARK}\n`;
	const committed = `# Report\n\nbody\n\n${section("| verified | 900 |")}\n`;
	assert.equal(firstDifference(committed, expected).line, 0);
});

test("a page that ends early is drift at the first missing line", () => {
	const expected = "# Report\na\nb\nc\n";
	const committed = "# Report\na\nb\n";
	const drift = firstDifference(committed, expected);
	assert.equal(drift.line, 4);
	assert.equal(drift.committed, "(missing)");
	assert.equal(drift.expected, "c");
});

// ---------------------------------------------------------------------------------------------------
// Wave 15: the vocabulary is data, not prose. The page printed four statuses while 28 ledger records
// carried `done`, so a reader could see a value on the page that no line explained. `statusVocabulary`
// renders from the ledger and refuses a value it cannot describe.

const PAGE = new URL("../docs/engine/port-status.md", import.meta.url);
const LIVE_LOG = new URL("../docs/engine/decisions.md", import.meta.url);

/** status → file count, straight from the three ledgers. */
function ledgerStatuses() {
	const counts = {};
	for (const name of LEDGER_FILES) {
		const manifest = JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"));
		for (const record of Object.values(manifest.files ?? {}))
			counts[record.status] = (counts[record.status] ?? 0) + 1;
	}
	return counts;
}

test("the vocabulary names every status the ledger holds, with its count", () => {
	const counts = ledgerStatuses();
	const text = statusVocabulary(counts).join("\n");
	for (const [status, count] of Object.entries(counts)) {
		assert.match(text, new RegExp(`\`${status}\` \\(${count}\\)`), `${status} is described`);
	}
	// The four stages keep their order in the chain even though the counts arrive unordered.
	const chain = STATUS_STAGES.map((s) => text.indexOf(`\`${s}\` (${counts[s]})`));
	assert.deepEqual(
		[...chain].sort((a, b) => a - b),
		chain,
		"the stages appear in order",
	);
});

test("a status the vocabulary does not know is refused, not printed without a meaning", () => {
	assert.throws(
		() => statusVocabulary({ partial: 1, wip: 2 }),
		/unknown status wip/,
		"the unknown value is named in the failure",
	);
	assert.throws(() => statusVocabulary({ partial: 1, wip: 2 }), /add it to STATUS_MEANING/);
	// A status with a zero count is simply absent from the ledger's tally, not an error.
	assert.doesNotThrow(() => statusVocabulary({ partial: 0, ported: 3 }));
});

test("the rendered page carries the vocabulary the ledger implies", () => {
	const page = readFileSync(PAGE, "utf8");
	const counts = ledgerStatuses();
	assert.match(page, /<details><summary>Status vocabulary<\/summary>/, "the block exists");
	for (const [status, count] of Object.entries(counts)) {
		assert.match(page, new RegExp(`\`${status}\` \\(${count}\\) — `), `${status} on the page`);
	}
	// The sentence about unassessed partials must not claim the host-side records are all unassessed:
	// 16 are partial and only some carry no percentage.
	const line = page.split("\n").find((l) => l.includes("must-port partial files"));
	assert.ok(line, "the unassessed sentence exists");
	const claimed = Number(/\((\d+) of them unassessed\)/.exec(line)?.[1] ?? -1);
	assert.ok(claimed >= 0, "the sentence names how many host-side partials are unassessed");
});

test("the last decision is a date in either shape of the log", () => {
	// The log began with bullet entries and grew into sections; the archiving of the bullets on
	// 2026-12-31 must not leave the report saying "Last decision: ?".
	const bullets = "- **2026-12-24 · an entry**\n- **2026-12-26 · another**\n";
	assert.equal(lastDecisionDay(bullets), "2026-12-26");
	const sections = "## 2026-12-30 · A save's empty preview\n\n## 2026-12-31 · The menu\n";
	assert.equal(lastDecisionDay(sections), "2026-12-31");
	// A log holding both keeps the newest, and a log with no dated entry has none to report.
	assert.equal(lastDecisionDay(bullets + sections), "2026-12-31");
	assert.equal(lastDecisionDay("# Design decision log\n\nno entries yet\n"), undefined);
	// The live log always has one (the report prints it on its first line).
	assert.match(lastDecisionDay(readFileSync(LIVE_LOG, "utf8")), /^\d{4}-\d\d-\d\d$/);
});
