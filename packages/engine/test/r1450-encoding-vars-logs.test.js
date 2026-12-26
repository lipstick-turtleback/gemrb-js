// r1450 — Interface boot-log fidelity: LoadEncoding is silent on a missing stream
// (Interface.cpp:1620–1622) — the ERROR "Cannot load encoding from {}." belongs to the
// Interface::Init caller (:493, now wired in boot.js), and only for a non-default
// encoding; InitializeVarsWithINI's failure is likewise caller-logged as
// "Unable to set dictionary default values!" (:446, boot.js). The helper used to log
// a rephrased ERROR itself ("Loading encoding definition failed for ...").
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
import { initializeVarsWithINI, loadEncoding } from "../src/core/Interface.js";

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

test("r1450 loadEncoding: missing stream returns false silently (Interface.cpp:1620-1622; caller logs :493)", () => {
	const { lines, result } = capture(() =>
		loadEncoding({
			config: { GameType: "bg2", Encoding: "default" },
			gamedata: { getResourceStream: () => null },
		}),
	);
	assert.equal(result, false);
	assert.ok(
		!lines.some((l) => l.includes("encoding")),
		`LoadEncoding itself is silent upstream: ${JSON.stringify(lines)}`,
	);
});

test("r1450 loadEncoding: EE short-circuits to UTF-8 without any stream (Interface.cpp:1610-1614)", () => {
	const { result } = capture(() =>
		loadEncoding({
			config: { GameType: "bg2ee", Encoding: "default" },
			gamedata: { getResourceStream: () => null },
		}),
	);
	assert.equal(result, true);
});

test("r1450 initializeVarsWithINI: plugin-unavailable refusal returns false (caller logs :446)", () => {
	const { result } = capture(() =>
		initializeVarsWithINI({
			dictionary: new Map(),
			config: {},
			isAvailable: () => false,
		}),
	);
	assert.equal(result, false, "upstream returns false; boot.js logs the WARNING");
});
