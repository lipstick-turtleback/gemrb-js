// r1418 — rule-12: CachedDirectoryImporter::Refresh ERROR-logs duplicate
// (case-insensitive) filenames (DirectoryImporter.cpp:74–77) — was a comment-only
// guard. Also pins the case-insensitive cache lookup law (CstrLessCI set).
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
import { setPlatformFilesystem } from "../src/core/System/VFS.js";
import { CachedDirectoryImporter } from "../src/plugins/DirectoryImporter/DirectoryImporter.js";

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

test("r1418 Refresh logs Duplicate-files ERROR on case-colliding names (DirectoryImporter.cpp:76)", () => {
	const fakeFs = {
		isDirectorySync: (p) => p === "/dup" || p === "/",
		existsSync: (p) => p.startsWith("/dup/"),
		listSync: (p) => (p === "/dup" ? ["ONE.TXT", "one.txt", "TWO.TXT"] : []),
	};
	setPlatformFilesystem(fakeFs);
	try {
		const imp = new CachedDirectoryImporter();
		const { lines, result } = capture(() => imp.open("/dup", "test"));
		assert.equal(result, true);
		assert.ok(
			lines.some(
				(l) =>
					l.startsWith("ERROR [CachedDirectoryImporter]") &&
					l.includes("Duplicate 'one.txt' files in '/dup' directory"),
			),
			`got: ${JSON.stringify(lines)}`,
		);
		// case-insensitive lookup keeps the first-seen display name
		assert.ok(imp.hasResource("one", { getExt: () => "txt" }), "lowercase query hits ONE.TXT");
		assert.equal(imp.cache.get("one.txt"), "ONE.TXT", "first entry wins, like std::set emplace");
	} finally {
		setPlatformFilesystem(null);
	}
});
