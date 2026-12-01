// SPDX-License-Identifier: GPL-2.0-or-later
import { Readable } from "node:stream";
import { spec } from "node:test/reporters";

export default async function* report(source) {
	let totals;
	// Rule 22: surface the per-test memory accounting (scripts/test-memory-probe.mjs)
	// that every test-file process writes to stderr, so a leak is named in the normal
	// suite output instead of being discovered by a killed run.
	// Emitted as `test:diagnostic` events so the spec reporter renders them; a bare
	// string yielded upstream is swallowed by the reporter pipeline.
	function* memoryLines(data) {
		for (const line of String(data?.message ?? "").split("\n")) {
			if (!line.startsWith("[mem]")) continue;
			yield {
				type: "test:diagnostic",
				data: { message: line, nesting: 0, level: "info", file: "", line: 0, column: 0 },
			};
		}
	}
	async function* failures() {
		for await (const event of source) {
			const { type, data } = event;
			if (type === "test:summary" && data.file === undefined) totals = data;
			if (type === "test:stderr") {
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
	yield* Readable.from(failures()).pipe(new spec());
	if (totals) {
		const { passed, failed, skipped, cancelled, todo } = totals.counts;
		yield `Tests: ${passed} passed, ${failed} failed, ${skipped} skipped, ${cancelled} cancelled, ${todo} todo (${(totals.duration_ms / 1000).toFixed(2)} s)\n`;
	}
}
