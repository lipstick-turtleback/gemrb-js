// r1422 — rule-12: TLKImporter::OpenAux ERROR-logs "Cannot open tlk override!"
// (TLKImporter.cpp:66–68, owner "TlkImporter" — upstream's casing) when no TOH
// stream is supplied; the port returned false silently.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { TLKImporter } from "../src/plugins/TLKImporter/TLKImporter.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

test("r1422 openAux without a TOH stream logs Cannot open tlk override! (TLKImporter.cpp:68)", () => {
	const tlk = new TLKImporter({});
	const { lines, result } = capture(() => tlk.openAux(null, null));
	assert.equal(result, false);
	assert.ok(
		lines.some(
			(l) => l.startsWith("ERROR [TlkImporter]") && l.includes("Cannot open tlk override!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	assert.equal(tlk.overrideTlk, null);
});
