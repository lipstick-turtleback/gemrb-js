// r1412 — rule-12: TISImporter::GetTilePaletted ERROR-logs a tile index beyond the
// data before returning the shared blank tile (TISImporter.cpp:160) — the port
// returned the blank silently (comment-only).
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
import { parseTis } from "../src/plugins/TISImporter/TISImporter.js";

/** A headerless paletted TIS with `n` tiles (same shape as terrain-tilemap.test.js). */
function tisBytes(n) {
	const bytes = new Uint8Array(n * (1024 + 4096));
	for (let i = 0; i < n; i++) {
		const o = i * (1024 + 4096);
		bytes[o + 4 * 1 + 2] = i;
		bytes.fill(1, o + 1024, o + 1024 + 4096);
	}
	return bytes;
}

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

test("r1412 getTileSprite past the data logs the corrupt-WED ERROR and returns the blank tile (TISImporter.cpp:160)", () => {
	const tis = parseTis({ name: "TEST.TIS", bytes: tisBytes(3) });
	const { lines, result } = capture(() => tis.getTileSprite(99));
	assert.ok(result, "still returns the shared blank tile");
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [TISImporter]") &&
				l.includes("Corrupt WED file encountered; couldn't find any more tiles at tile 99"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// in-range tiles stay silent
	const ok = capture(() => tis.getTileSprite(2));
	assert.ok(
		!ok.lines.some((l) => l.includes("Corrupt WED file")),
		`got: ${JSON.stringify(ok.lines)}`,
	);
});
