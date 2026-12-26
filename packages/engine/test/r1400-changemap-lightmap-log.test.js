// r1400 — rule-12: Map::ChangeMap's night-lightmap fallback now logs the upstream
// WARNING (Map.cpp:3460–3462): when ChangeMap fails for the night tileset, GemRB
// falls back to the day lightmap and says so. The port did the fallback silently.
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
import { AreaMap } from "../src/core/Map.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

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

function mkMap(changeMapTileset) {
	const m = new AreaMap("AR9999", null, {
		AreaType: AREA_TYPE.EXTENDED_NIGHT,
		changeMapTileset,
	});
	m.DayNight = true; // currently day
	m.tileMap = { stub: true };
	return m;
}

test("r1400 changeMap: failed night swap logs 'Invalid night lightmap' and falls back to day (Map.cpp:3460)", () => {
	const calls = [];
	const m = mkMap((map, day) => {
		calls.push(day);
		return day; // night (false) swap FAILS, day (true) succeeds
	});
	const { lines } = capture(() => m.changeMap(false));
	assert.deepEqual(calls, [false, true], "night attempted, then day fallback");
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("WARNING [Map]") &&
				l.includes("Invalid night lightmap, falling back to day lightmap."),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1400 changeMap: successful night swap stays silent; non-extended-night returns false", () => {
	const m = mkMap(() => true);
	const ok = capture(() => m.changeMap(false));
	assert.equal(ok.result, true);
	assert.ok(!ok.lines.some((l) => l.includes("Invalid night lightmap")));

	const plain = new AreaMap("AR9998", null, { AreaType: 0, changeMapTileset: () => true });
	const no = capture(() => plain.changeMap(false));
	assert.equal(no.result, false, "not EXTENDED_NIGHT -> no change (Map.cpp:3452)");
	assert.ok(!no.lines.some((l) => l.includes("Invalid night lightmap")));
});
