// W19-S3-03 + W19-S3-05 — `Actor.dumpMaxValues` reads the field the actor has, and stops
// claiming parity with a body that upstream never compiles.
//
// Oracle: Actor.cpp:5028–5041 — the whole definition is inside `#if 0`, so it is never built
// and nothing calls it (that is the only `dumpMaxValues` in the oracle). The port keeps it as
// a diagnostic, which means the only law worth pinning is the one it reads: `maximumValues`,
// the `MAXIMUM_VALUES` array the constructor installs (Actor.js:1023, clamped in `getStat`).
// `maximum_values` is the dead block's spelling and exists nowhere in the port.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Actor, MAXIMUM_VALUES } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

/** An Actor whose `stats` symbol table names each index, so the trace is readable. */
const actor = () =>
	new Actor({
		loadSymbol: (table) => (table === "stats" ? { getValue: (i) => `stat${i}` } : null),
	});

test("dumpMaxValues logs the cap out of maximumValues, not an undefined member (W19-S3-03)", () => {
	const a = actor();
	a.maximumValues = [11, 22, 33, 44];
	const { lines } = captureLogs(() => a.dumpMaxValues());
	assert.ok(lines.length >= 4, `a line per stat; got ${lines.length}`);
	assert.ok(
		lines.some((l) => l.includes("0(stat0) 11")),
		`the first row prints the cap 11; got ${JSON.stringify(lines.slice(0, 2))}`,
	);
	// The constructor's own table is what a plain actor traces, capped by MAXIMUM_VALUES[0].
	const fresh = actor();
	const second = captureLogs(() => fresh.dumpMaxValues());
	assert.ok(
		second.lines.some((l) => l.includes(`0(stat0) ${MAXIMUM_VALUES[0]}`)),
		"the default table is MAXIMUM_VALUES itself",
	);
});

test("dumpMaxValues says nothing without a stats symbol table (Actor.cpp:5031)", () => {
	const a = new Actor({ loadSymbol: () => null });
	const { lines } = captureLogs(() => a.dumpMaxValues());
	assert.deepEqual(lines, []);
});

test("the dumpMaxValues doc block no longer claims verified parity (W19-S3-05)", async () => {
	// The claim is the defect here, so the pin reads the source: the marker must name the
	// `#if 0` and must not present the method as verified upstream behaviour.
	const { readFile } = await import("node:fs/promises");
	const src = await readFile(new URL("../src/core/Scriptable/Actor.js", import.meta.url), "utf8");
	const start = src.indexOf("/**\n\t * dumpMaxValues");
	assert.notEqual(start, -1, "the doc block is still there");
	const block = src.slice(start, src.indexOf("*/", start));
	assert.ok(block.includes("#if 0"), "it names the dead upstream body");
	assert.ok(
		!block.includes("verified, unit-tested"),
		`no "verified" marker over a #if 0 body; got ${JSON.stringify(block)}`,
	);
	const flat = block.replace(/\s*\*\s*/g, " "); // unwrap the JSDoc margins
	assert.ok(flat.includes("no parity claim"), "and says what it is instead");
});
