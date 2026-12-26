// SPDX-License-Identifier: GPL-2.0-or-later
// PosixFile::write on a read-only stream: fwrite's 0 is right, but it must be named
// (AGENTS.md rule 12 — a silent failure hid "the host opened the file read-only").

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { PosixFile } from "../src/core/Streams/PosixFile.js";

test("PosixFile.write on a read-only stream returns 0 and reports it", () => {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`),
		flush() {},
	});
	const previous = getMainLogLevel();
	try {
		setMainLogLevel(LogLevel.ERROR);
		const file = new PosixFile();
		assert.equal(file.write(new Uint8Array([1, 2, 3])), 0, "fwrite's count stays 0");
	} finally {
		setMainLogLevel(previous);
	}
	assert.match(lines.join("\n"), /read-only stream/);
});
