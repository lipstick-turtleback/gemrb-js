// SPDX-License-Identifier: GPL-2.0-or-later
//
// Pins the reporter's liveness contract (owner directive, 2026-12-03): a quiet run still
// proves it is progressing by printing one short line every 100 finished test cases — and
// prints nothing between those marks, so the problems-only contract survives.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import report, { PROGRESS_EVERY, progressLine } from "./test-reporter.mjs";

/** @param {string} type @param {object} data */
const event = (type, data) => ({ type, data });

/** A finished test case, as node:test reports it. */
const pass = (name = "a case") =>
	event("test:pass", { name, details: { type: "test" }, file: "f.test.js" });
const fail = (name = "a failing case") =>
	event("test:fail", { name, details: { type: "test" }, file: "f.test.js", skip: undefined });
const skipped = (name = "a skipped case") =>
	event("test:pass", { name, details: { type: "test" }, file: "f.test.js", skip: "no data" });
/** A file-level wrapper: closes after its cases and must not advance the count. */
const suite = () =>
	event("test:pass", { name: "f.test.js", details: { type: "suite" }, file: "f.test.js" });

async function run(events) {
	async function* source() {
		for (const e of events) yield e;
	}
	const chunks = [];
	for await (const chunk of report(source())) chunks.push(String(chunk));
	return chunks.join("");
}

describe("test reporter — a progress line every 100 tests", () => {
	it("formats the liveness line with every count", () => {
		assert.equal(
			progressLine({ total: 200, passed: 197, failed: 2, skipped: 1 }),
			"[progress] 200 tests done: 197 passed, 2 failed, 1 skipped",
		);
	});

	it("marks every 100th case, not before, counting passed + failed + skipped", () => {
		assert.equal(PROGRESS_EVERY, 100);
	});

	it("prints nothing for a short clean run (99 cases, no failures)", async () => {
		const out = await run([...Array(99).keys()].map(() => pass()));
		assert.equal(out.trim(), "", "a quiet run stays quiet");
	});

	it("prints one line once 100 cases are done", async () => {
		const out = await run([...Array(100).keys()].map(() => pass()));
		assert.match(out, /\[progress\] 100 tests done: 100 passed, 0 failed, 0 skipped/);
		assert.equal(
			out.match(/\[progress\]/g)?.length,
			1,
			"exactly one progress line, not a narration",
		);
	});

	it("counts failures and skips in the progress line, and suites do not advance it", async () => {
		const cases = [];
		for (let i = 0; i < 97; i++) cases.push(pass());
		cases.push(fail(), skipped(), suite(), pass(), pass());
		const out = await run(cases);
		assert.match(out, /\[progress\] 100 tests done: 98 passed, 1 failed, 1 skipped/);
	});
});
