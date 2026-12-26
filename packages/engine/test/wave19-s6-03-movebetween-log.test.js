// Wave 19 W19-S6-03 (and the facade arms this round touched) — the shared action cores keep
// their observable side effects.
//
// `MoveBetweenAreasCore` (GSUtils.cpp:1382–1417) logs its entry unconditionally, *before* the
// map switch and before any failure path: `Log(MESSAGE, "GameScript", "MoveBetweenAreas: {} to
// {} [{}.{}] face: {}", …)` (:1384–1386). The port had ported every limb but the log, so a
// travelling actor was invisible in the console exactly when a script travel failed.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	flushLogs,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { moveBetweenAreasCore } from "../src/core/GameScript/GSUtils.js";

const lines = [];
const writer = {
	writeLogMessage(msg) {
		if (msg.owner === "GameScript") lines.push(msg.message);
	},
	flush() {},
};

/**
 * A minimal travelling actor already standing in the destination area, so
 * `area != map1->GetScriptRef()` is false and the move takes the no-switch path — the log
 * still fires first, which is the law (GSUtils.cpp:1384 logs before the `if`).
 */
function actor() {
	return {
		getShortName: () => "Minsc",
		getScriptName: () => "minsc",
		getGlobalID: () => 7,
		getCurrentArea: () => ({ getScriptRef: () => "AR0601", removeActor() {} }),
		setPosition() {},
		setStance() {},
		setOrientation() {},
		InParty: false,
	};
}

test("W19-S6-03: moveBetweenAreasCore logs its entry before anything else (GSUtils.cpp:1384)", () => {
	const level = getMainLogLevel();
	setMainLogLevel(LogLevel.MESSAGE, { retoss: false });
	toggleLogging(true);
	addLogWriter(writer);
	lines.length = 0;
	try {
		const ok = moveBetweenAreasCore(
			{ getMap: () => null, services: {} },
			actor(),
			"AR0601",
			{ x: 1200, y: 800 },
			4,
			true,
		);
		flushLogs();
		assert.equal(ok, true, "a same-area move still completes");
		assert.equal(lines.length, 1, "exactly one entry line");
		assert.match(
			lines[0],
			/^MoveBetweenAreas: Minsc to AR0601 \[1200\.800\] face: 4$/,
			"the oracle's fields, in the oracle's order",
		);
	} finally {
		removeLogWriter(writer);
		setMainLogLevel(level, { retoss: false });
	}
});
