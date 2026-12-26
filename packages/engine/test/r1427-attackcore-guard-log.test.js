// r1427 — rule-12: AttackCore's upstream assert(attacker)/assert(target)
// (GSUtils.cpp:1519–1520) was a silent return in the port; it now logs a WARNING
// naming which operand is missing. The rest of AttackCore was re-verified
// against GSUtils.cpp:1517–1605 (immobile/puppet/self/invisible-dead/unusable
// guards, weapon range +10 for doors/containers, war-cry gate, MoveNearerTo
// approach, bash-lock branch, FaceTarget + LastTarget(Persistent) + PerformAttack)
// — faithful.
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
import { attackCore } from "../src/core/GameScript/GSUtils.js";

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

test("r1427 attackCore without attacker/target logs a WARNING instead of the silent return", () => {
	const runtime = {};
	const noActor = { Type: 2 }; // not ST_ACTOR
	const withTarget = { Type: 0 };
	const a = capture(() => attackCore(noActor, withTarget, 0, runtime));
	assert.ok(
		a.lines.some((l) => l.startsWith("WARNING [AttackCore]") && l.includes("no attacker")),
		`got: ${JSON.stringify(a.lines)}`,
	);
	const b = capture(() => attackCore(null, withTarget, 0, runtime));
	assert.ok(
		b.lines.some((l) => l.includes("no attacker")),
		`got: ${JSON.stringify(b.lines)}`,
	);
	const c = capture(() => attackCore({ Type: 0 }, null, 0, runtime));
	assert.ok(
		c.lines.some((l) => l.includes("no target")),
		`got: ${JSON.stringify(c.lines)}`,
	);
});
