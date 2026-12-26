// r1440 — rule-12: AREImporter's "No tile map available." ERROR (AREImporter.cpp:396
// and :1445, the day/night GetMap branches) fires when the host-injected tileMap is
// missing. Upstream also fails the load there; the port logs and tolerates null
// (tests mount areas without a tile map) — the deviation is noted at the log site.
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
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";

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

const record = { name: "AR0000", header: {}, entities: {} };

test("r1440 importArea without a tileMap logs 'No tile map available.' (AREImporter.cpp:396/:1445)", () => {
	const { lines, result } = capture(() => importArea(record, { gameData: {} }));
	assert.ok(result, "port tolerates the null tileMap");
	assert.ok(
		lines.some((l) => l === "ERROR [AREImporter] No tile map available."),
		JSON.stringify(lines),
	);
});

test("r1440 importArea with a tileMap does not log it", () => {
	const { lines, result } = capture(() =>
		importArea(record, { gameData: {}, tileMap: { addInfoPoint() {}, addDoor() {} } }),
	);
	assert.ok(result);
	assert.ok(!lines.some((l) => l.includes("No tile map available")), JSON.stringify(lines));
});
