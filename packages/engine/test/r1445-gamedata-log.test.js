// r1445 — GameData::ReadResRefTable's missing-table guard is upstream's verbatim
// ERROR "Cannot find {}.2da." (GameData.cpp:627) — was a rephrased WARNING
// ("ReadResRefTable could not load {}").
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
import { GameData } from "../src/core/GameData.js";

function capture(fn) {
	const lines = [];
	toggleLogging(false, true);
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
		toggleLogging(false, true);
	}
}

test("r1445 readResRefTable logs upstream verbatim 'Cannot find {}.2da.' as ERROR (GameData.cpp:627)", () => {
	const gd = new GameData({ services: {} });
	gd.loadTable = () => null;
	const data = ["x"];
	const { lines, result } = capture(() => gd.readResRefTable("nosuchtable", data));
	assert.equal(result, false);
	assert.deepEqual(data, [], "table cleared upstream before the failed load");
	assert.deepEqual(lines, ["ERROR [GameData] Cannot find nosuchtable.2da."]);
});
