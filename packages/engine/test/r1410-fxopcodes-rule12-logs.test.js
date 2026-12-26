// r1410 — rule-12: two opcode-handler upstream logs restored:
//  - fx_uncanny_dodge ERROR-logs on a negative Parameter1 (FXOpcodes.cpp:8095,
//    owner "FXOPCodes" — upstream's own typo, kept verbatim); the port had the
//    guard but no log.
//  - fx_bleeding_wounds ERROR-logs "Unknown type in fx_bleeding_wounds: {}!"
//    (IWDOpcodes.cpp:2405) for Parameter2 outside 0/1/2; case 0 (per round) stays
//    silent like upstream.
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
import { Actor } from "../src/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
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

test("r1410 fx_uncanny_dodge logs on negative modifiers (FXOpcodes.cpp:8098)", () => {
	const descs = buildFxOpcodes();
	const desc = descs.find((d) => d.name === "UncannyDodge");
	assert.ok(desc, "UncannyDodge desc registered");
	const target = new Actor({ getString: () => "" });
	const { lines } = capture(() => desc.fn(null, target, { Parameter1: -5, Parameter2: 0 }));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [FXOPCodes]") &&
				l.includes("fx_uncanny_dodge does not support negative modifiers!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// non-negative values stay silent
	const ok = capture(() => desc.fn(null, target, { Parameter1: 3, Parameter2: 0 }));
	assert.ok(!ok.lines.some((l) => l.includes("uncanny_dodge")), `got: ${JSON.stringify(ok.lines)}`);
});

test("r1410 fx_bleeding_wounds logs unknown Parameter2, keeps 0 silent (IWDOpcodes.cpp:2405)", () => {
	const descs = buildIwdOpcodes({ getGameTime: () => 0, roundSec: () => 6 });
	const desc = descs.find((d) => d.name === "BleedingWounds");
	assert.ok(desc, "BleedingWounds desc registered");
	const target = { damage() {}, addPortraitIcon() {} };
	const fx = { Parameter1: 2, Parameter2: 99, IsVariable: 0, SavingThrowType: 0 };
	const bad = capture(() => desc.fn({}, target, fx));
	assert.ok(
		bad.lines.some(
			(l) =>
				l.startsWith("ERROR [IWDOpcodes]") && l.includes("Unknown type in fx_bleeding_wounds: 99!"),
		),
		`got: ${JSON.stringify(bad.lines)}`,
	);
	const zero = capture(() =>
		desc.fn({}, target, { Parameter1: 2, Parameter2: 0, IsVariable: 0, SavingThrowType: 0 }),
	);
	assert.ok(
		!zero.lines.some((l) => l.includes("Unknown type in fx_bleeding_wounds")),
		`got: ${JSON.stringify(zero.lines)}`,
	);
});
