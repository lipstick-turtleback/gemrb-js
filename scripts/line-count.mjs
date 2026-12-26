// SPDX-License-Identifier: GPL-2.0-or-later
// line-count.mjs — the one physical line count the tooling shares.
//
// `text.split("\n").length` is wrong for every file that ends with a newline,
// which is every file in the oracle and nearly every file in this repo: the final
// newline *terminates* the last line, it does not start another, so the split
// leaves an empty tail that counts as line N+1. Two gates were reading that
// figure (wave 39):
//   · `check-spec-cites.mjs` let a cite one line past EOF resolve
//     (`Tooltip.cpp:109–129` in a 128-line file), which is the r2159 overrun
//     class it exists to catch;
//   · `port-ledger.mjs` overstated every `loc` in `docs/engine/ledger/` by one,
//     and that figure feeds the depth percentages in the generated
//     `port-status.md` (492 phantom lines across the oracle).
// Count with this helper instead, and end a fixture file with a newline so the
// test exercises the real shape.

/**
 * Physical line count, the way an editor numbers the file.
 * @param {string} text file contents
 * @returns {number} lines; 0 for an empty file
 */
export function lineCount(text) {
	if (!text) return 0;
	const spliced = text.split("\n").length;
	return text.endsWith("\n") ? spliced - 1 : spliced;
}
