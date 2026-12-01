// SPDX-License-Identifier: GPL-2.0-or-later
//
// Test reporter: problems only (owner directive, 2026-12-03).
//
// A full run is ~900 test files, so a reporter that narrates passes is unreadable. This
// one forwards only failures, the run summary, interrupted/coverage notices, error-level
// diagnostics, and the memory lines that the per-test probe (scripts/test-memory-probe.mjs
// via scripts/test-memory-policy.mjs) decides are *problems* — a test adding more than
// 200 MB, a leak-tagged jump, or a per-file summary worth reading. A clean run prints
// the totals line and nothing else.
//
// The [mem] lines arrive on the test-file process' stderr inside `test:stderr` events, so
// they are lifted out and re-emitted as `test:diagnostic` events (a bare string yielded
// upstream is swallowed by the reporter pipeline) for the spec renderer to print.
import { Readable } from "node:stream";
import { spec } from "node:test/reporters";

export default async function* report(source) {
	let totals;
	let memoryLinesReported = 0;
	function* memoryLines(data) {
		for (const line of String(data?.message ?? "").split("\n")) {
			if (!line.startsWith("[mem]")) continue;
			memoryLinesReported++;
			yield {
				type: "test:diagnostic",
				data: { message: line, nesting: 0, level: "info", file: "", line: 0, column: 0 },
			};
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
