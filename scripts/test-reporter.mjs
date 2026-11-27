// SPDX-License-Identifier: GPL-2.0-or-later
import { Readable } from "node:stream";
import { spec } from "node:test/reporters";

export default async function* report(source) {
	let totals;
	async function* failures() {
		for await (const event of source) {
			const { type, data } = event;
			if (type === "test:summary" && data.file === undefined) totals = data;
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
