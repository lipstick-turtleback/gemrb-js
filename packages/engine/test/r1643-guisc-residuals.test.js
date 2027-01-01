// r1643 pins (report: docs/engine/archive/audits/audit-wave9-report.md, wave-9 guisc rows):
//  - w9-GUISC-14: `GUICommon.LocationPressed` (GUICommon.py:73–83) had no port, so the
//    `Location` keymap row (the `X` "where am I" key, unhardcoded/shared keymap) resolved to
//    the dispatcher's "not available" warning and did nothing;
//  - its `GemRB.GetAreaInfo` (GUIScript.cpp:12719–12731) was missing from the facade too.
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
import { locationPressed } from "../src/GUIScripts/GUICommon.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

/** Capture the engine log while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => lines.push(`${m.owner}: ${m.message}`),
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	return lines;
}

test("r1643 w9-GUISC-14: LocationPressed resolves through the engine dispatch", () => {
	assert.equal(typeof resolveGUIScriptFunction("GUICommon", "LocationPressed"), "function");
});

test("r1643 w9-GUISC-14: the message window gets the mouse/area markup (GUICommon.py:77–79)", () => {
	const appended = [];
	const svc = {
		getAreaInfo: () => ({ CurrentArea: "AR0601", PositionX: 1234, PositionY: 567 }),
		getView: (name, id) =>
			name === "MsgSys" && id === 0 ? { appendText: (t) => appended.push(t) } : null,
	};
	const lines = captureLogs(() => locationPressed(svc));
	assert.deepEqual(lines, [], "a bound message window is not a refusal");
	assert.deepEqual(appended, [
		"[color=ff0000]Mouse:[/color] x=1234, y=567\n[color=ff0000]Area:[/color] AR0601\n",
	]);
});

test("r1643 w9-GUISC-14: no MsgSys yet falls back to upstream's print (GUICommon.py:81)", () => {
	const svc = {
		getAreaInfo: () => ({ CurrentArea: "AR0601", PositionX: 7, PositionY: 8 }),
		getView: () => null,
	};
	const lines = captureLogs(() => locationPressed(svc));
	assert.deepEqual(lines, ["GUICommon: AR0601 [7.8]"]);
});

test("r1643 w9-GUISC-14: a facade without GetAreaInfo names the miss (rule 12)", () => {
	const lines = captureLogs(() => locationPressed({}));
	assert.match(lines.join("\n"), /LocationPressed: GemRB\.GetAreaInfo is unavailable/);
});
