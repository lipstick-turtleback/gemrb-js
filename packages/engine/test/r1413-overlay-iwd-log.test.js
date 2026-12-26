// r1413 — rule-12: fx_overlay_iwd's default branch ERROR-logs "fx_overlay_iwd
// called with unknown mode: {}" (IWDOpcodes.cpp:2338) — was a comment-only guard.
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
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";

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

test("r1413 fx_overlay_iwd logs unknown mode (IWDOpcodes.cpp:2338), known modes stay silent", () => {
	const descs = buildIwdOpcodes({});
	const desc = descs.find((d) => d.name === "Overlay2");
	assert.ok(desc, "Overlay2 (fx_overlay_iwd) registered");
	const target = { setOverlay() {}, getStat: () => 0, setStat() {} };
	const bad = capture(() => desc.fn({}, target, { Parameter1: 0, Parameter2: 99 }));
	assert.ok(
		bad.lines.some(
			(l) =>
				l.startsWith("ERROR [IWDOpcodes]") &&
				l.includes("fx_overlay_iwd called with unknown mode: 99"),
		),
		`got: ${JSON.stringify(bad.lines)}`,
	);
	const ok = capture(() => desc.fn({}, target, { Parameter1: 0, Parameter2: 0 }));
	assert.ok(!ok.lines.some((l) => l.includes("unknown mode")), `got: ${JSON.stringify(ok.lines)}`);
});
