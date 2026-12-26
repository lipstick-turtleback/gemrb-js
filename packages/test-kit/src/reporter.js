// SPDX-License-Identifier: GPL-2.0-or-later
//
// Test reporter: problems only (owner directive, 2026-12-03).
//
// A full run is ~900 test files, so a reporter that narrates passes is unreadable. This
// one forwards only failures, the run summary, interrupted/coverage notices, error-level
// diagnostics, and the memory lines that the per-test probe (packages/test-kit/src/memory-probe.js
// via packages/test-kit/src/memory-policy.js) decides are *problems* — a test adding more than
// 200 MB, a leak-tagged jump, or a per-file summary worth reading. A clean run prints
// the totals line and nothing else.
//
// The [mem] lines arrive on the test-file process' stderr inside `test:stderr` events, so
// they are lifted out and re-emitted as `test:diagnostic` events (a bare string yielded
// upstream is swallowed by the reporter pipeline) for the spec renderer to print.
//
// One deliberate exception to "problems only": a progress line every 100 finished test
// cases (owner directive, 2026-12-03). A full run takes ~75 s and a quiet reporter cannot
// be told apart from a hung one, so the run proves it is alive — still one short line per
// 100 tests, never a per-test narration.
import { Readable } from "node:stream";
import { spec } from "node:test/reporters";

/** How many finished test cases between two progress lines (owner directive). */
export const PROGRESS_EVERY = 100;

/**
 * The periodic liveness line: how far the run is and whether anything has failed yet.
 * Skipped cases are their own count — a run that is all skips is not progress silently
 * passing.
 * @param {{ total: number, passed: number, failed: number, skipped: number }} counts
 * @returns {string}
 */
export function progressLine({ total, passed, failed, skipped }) {
	// No trailing newline: the diagnostic renderer adds exactly one (the memory lines do the same).
	return `[progress] ${total} tests done: ${passed} passed, ${failed} failed, ${skipped} skipped`;
}

/**
 * Wrap one line as a `test:diagnostic` event: a bare string yielded upstream would be
 * swallowed by the reporter pipeline, so every house line travels as a diagnostic.
 * @param {string} message
 */
function diagnostic(message) {
	return {
		type: "test:diagnostic",
		data: { message, nesting: 0, level: "info", file: "", line: 0, column: 0 },
	};
}

export default async function* report(source) {
	let totals;
	let memoryLinesReported = 0;
	// Finished test *cases* (suites and files are not counted — they close after their cases).
	const progress = { total: 0, passed: 0, failed: 0, skipped: 0 };
	function* memoryLines(data) {
		for (const line of String(data?.message ?? "").split("\n")) {
			if (!line.startsWith("[mem]")) continue;
			memoryLinesReported++;
			yield diagnostic(line);
		}
	}
	async function* problems() {
		for await (const event of source) {
			const { type, data } = event;
			if (type === "test:summary" && data.file === undefined) totals = data;
			if (type === "test:stderr") {
				// Everything else the test processes write to stderr is dropped on purpose:
				// the probe and the failure events carry what matters.
				yield* memoryLines(data);
				continue;
			}
			if (type === "test:pass" || type === "test:fail") {
				// `details.type` is "test" for a case, "suite" for a file/suite wrapper — only
				// the leaf result advances the count, so every 100 is 100 real tests.
				if (data.details?.type === "test") {
					progress.total += 1;
					if (type === "test:fail") progress.failed += 1;
					else if (data.skip !== undefined || data.todo !== undefined) progress.skipped += 1;
					else progress.passed += 1;
					if (progress.total % PROGRESS_EVERY === 0) yield diagnostic(progressLine(progress));
				}
			}
			if (
				type === "test:fail" ||
				type === "test:summary" ||
				type === "test:coverage" ||
				type === "test:interrupted" ||
				(type === "test:diagnostic" && data.level === "error")
			)
				yield event;
		}
	}
	yield* Readable.from(problems()).pipe(new spec());
	if (totals) {
		const { passed, failed, skipped, cancelled, todo } = totals.counts;
		yield `Tests: ${passed} passed, ${failed} failed, ${skipped} skipped, ${cancelled} cancelled, ${todo} todo (${(totals.duration_ms / 1000).toFixed(2)} s)\n`;
		if (memoryLinesReported === 0) {
			yield "Memory: clean (no test added > 200 MB, no file near the ceiling).\n";
		}
	}
}
