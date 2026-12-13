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
import test from "node:test";
import { firstDifference, verificationCollapsed } from "./port-status.mjs";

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
