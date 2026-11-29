// r1405 — rule-12: TLKImporter's two remaining upstream logs restored:
//  - Open: "Too many strings ({}), increase OVERRIDE_START." (TLKImporter.cpp:88–89)
//    when the strref count reaches the custom-string range
//  - UpdateString: "Custom string is not supported by this game format."
//    (:349) when no override TOH exists
// (The TOH/TOT side is already covered: TlkOverride logs + throws, caught by the
// aux loader; "Not a valid TLK File" throws and is logged by the resource memo.)
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ieStrRef } from "../src/core/ie_types.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { parseTlkSync, TLKImporter } from "../src/plugins/TLKImporter/TLKImporter.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

function tlkFile(count) {
	const bytes = new Uint8Array(18 + count * 26 + 16);
	bytes.set([0x54, 0x4c, 0x4b, 0x20, 0x56, 0x31, 0x20, 0x20], 0); // "TLK V1  "
	const dv = new DataView(bytes.buffer);
	dv.setUint16(8, 0, true); // language
	dv.setUint32(10, count, true);
	dv.setUint32(14, 18 + count * 26, true); // strings offset
	return { name: "dialog.tlk", size: bytes.length, readSync: (o, n) => bytes.subarray(o, o + n) };
}

test("r1405 parseTlkSync: count >= OVERRIDE_START logs 'Too many strings' (TLKImporter.cpp:88–89)", () => {
	const { lines } = capture(() => {
		try {
			parseTlkSync(tlkFile(ieStrRef.OVERRIDE_START));
		} catch {
			// the oversized table also trips the size guard — the log must precede it
		}
	});
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [TLKImporter]") &&
				l.includes(`Too many strings (${ieStrRef.OVERRIDE_START}), increase OVERRIDE_START.`),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// control: a normal table stays silent
	const ok = capture(() => parseTlkSync(tlkFile(100)));
	assert.equal(ok.result.count, 100);
	assert.ok(!ok.lines.some((l) => l.includes("Too many strings")));
});

test("r1405 updateString without override logs 'Custom string is not supported' (TLKImporter.cpp:349)", () => {
	const imp = new TLKImporter({}); // no auxOptions -> no override table can form
	const { lines, result } = capture(() => imp.updateString(42, "hi"));
	assert.equal(result, ieStrRef.INVALID);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [TLKImporter]") &&
				l.includes("Custom string is not supported by this game format."),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});
