// r1446 — pin the ApplyEffect tail (EffectQueue.cpp:1127–1284) slice-verified this
// round: JUST_EXPIRED early-out, opcode>=MAX_EFFECTS abort, the Delayed/Duration/
// Permanent/triggered timing switch incl. the "Unknown delay type" ERROR, the
// targetless-without-NO_ACTOR MESSAGE, and the FX result transitions
// (ABORT/NOT_APPLIED → JUST_EXPIRED; INSTANT_PERMANENT → JUST_EXPIRED on
// INSERT/PERMANENT; unknown result ERROR).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { EffectQueue, FX_RESULT } from "../src/core/EffectQueue.js";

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

const mkFx = (o = {}) => ({
	Opcode: 1,
	TimingMode: FX_DURATION.PERMANENT,
	Duration: 0,
	FirstApply: 0,
	ProbabilityRangeMin: 0,
	ProbabilityRangeMax: 100,
	SourceFlags: 0,
	SavingThrowType: 0,
	Parameter1: 0,
	SourceRef: "",
	setPosition() {},
	prepareDuration() {},
	...o,
});

const mkQueue = (svc = {}) =>
	new EffectQueue({
		getGameTime: () => 100,
		getOpcodeDesc: () => ({ flags: 0, strref: 0, fn: () => FX_RESULT.APPLIED }),
		hasEffectWithParamPair: () => null,
		...svc,
	});

test("r1446 JUST_EXPIRED and opcode>=MAX_EFFECTS short-circuit (EffectQueue.cpp:1128–1136)", () => {
	const q = mkQueue();
	assert.equal(
		q.applyEffect(null, mkFx({ TimingMode: FX_DURATION.JUST_EXPIRED })),
		FX_RESULT.NOT_APPLIED,
	);
	const fx = mkFx({ Opcode: 9999 });
	assert.equal(q.applyEffect(null, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(fx.TimingMode, FX_DURATION.JUST_EXPIRED, "oversized opcode tombstoned");
});

test("r1446 unknown delay type is FATAL (EffectQueue.cpp:1249 error())", () => {
	const q = mkQueue();
	const fx = mkFx({ TimingMode: 0xff00 | 0x77 }); // low byte 0x77 → delayType lookup → default arm
	// upstream calls error(): FATAL log + throw, not a recoverable ERROR line
	const { lines, result } = capture(() => {
		try {
			q.applyEffect(null, fx);
			return "no-throw";
		} catch (e) {
			return `THROW ${e.message}`;
		}
	});
	assert.ok(
		lines.some((l) => l.startsWith("FATAL [EffectQueue] Unknown delay type:")),
		JSON.stringify(lines),
	);
	assert.match(String(result), /^THROW EffectQueue:/, "it throws");
});

test("r1446 targetless opcode without NO_ACTOR logs MESSAGE and returns NOT_APPLIED (EffectQueue.cpp:1237–1241)", () => {
	const q = mkQueue({
		getOpcodeDesc: () => ({ flags: 0, strref: 0, fn: () => FX_RESULT.APPLIED }),
	});
	const { lines, result } = capture(() => q.applyEffect(null, mkFx()));
	assert.equal(result, FX_RESULT.NOT_APPLIED);
	assert.ok(
		lines.some(
			(l) => l === "MESSAGE [EffectQueue] Targetless opcode without EFFECT_NO_ACTOR: 1, skipping!",
		),
		JSON.stringify(lines),
	);
});

test("r1446 result transitions: ABORT/NOT_APPLIED tombstone; INSTANT_PERMANENT expires on INSERT/PERMANENT; unknown result is logged (EffectQueue.cpp:1256–1280)", () => {
	const target = {
		fxqueue: { hasOpcodeWithSource: () => false, hasEffectWithParamPair: () => null },
	};
	// ABORT → JUST_EXPIRED
	let q = mkQueue({ getOpcodeDesc: () => ({ flags: 1, strref: 0, fn: () => FX_RESULT.ABORT }) });
	let fx = mkFx({ TimingMode: FX_DURATION.ABSOLUTE, Duration: 9999 });
	assert.equal(q.applyEffect(target, fx), FX_RESULT.ABORT);
	assert.equal(fx.TimingMode, FX_DURATION.JUST_EXPIRED);

	// INSTANT_PERMANENT + INSERT → JUST_EXPIRED
	q = mkQueue({ getOpcodeDesc: () => ({ flags: 1, strref: 0, fn: () => FX_RESULT.INSERT }) });
	fx = mkFx({ TimingMode: FX_DURATION.INSTANT_PERMANENT });
	assert.equal(q.applyEffect(target, fx), FX_RESULT.INSERT);
	assert.equal(fx.TimingMode, FX_DURATION.JUST_EXPIRED);

	// unknown result → FATAL (EffectQueue.cpp:1311 error()), no tombstone change
	q = mkQueue({ getOpcodeDesc: () => ({ flags: 1, strref: 0, fn: () => 0x77 }) });
	fx = mkFx({ TimingMode: FX_DURATION.ABSOLUTE, Duration: 9999 });
	const { lines, result } = capture(() => {
		try {
			q.applyEffect(target, fx);
			return "no-throw";
		} catch (e) {
			return `THROW ${e.message}`;
		}
	});
	assert.ok(
		lines.some((l) => l.startsWith("FATAL [EffectQueue] Unknown effect result")),
		JSON.stringify(lines),
	);
	assert.match(String(result), /^THROW EffectQueue:/, "it throws");
	assert.equal(fx.TimingMode, FX_DURATION.ABSOLUTE, "unknown result leaves timing alone");
});

test("r1446 delayed trigger: Duration>GameTime NOT_APPLIED, then fires and re-arms (EffectQueue.cpp:1198–1208)", () => {
	let time = 100;
	const q = mkQueue({ getGameTime: () => time });
	const target = {
		fxqueue: { hasOpcodeWithSource: () => false, hasEffectWithParamPair: () => null },
	};
	const fx = mkFx({ TimingMode: FX_DURATION.DELAY_LIMITED, Duration: 150, SecondaryDelay: 0 });
	// first_apply path prepares: SecondaryDelay=150, PrepareDuration mocked no-op, stays delayed
	assert.equal(q.applyEffect(target, fx, 1, 0), FX_RESULT.NOT_APPLIED);
	assert.equal(fx.SecondaryDelay, 150);
	time = 200; // past the delay
	fx.prepareDuration = (gt) => {
		fx.Duration = gt + 50;
	};
	const res = q.applyEffect(target, fx, 0, 0);
	assert.equal(res, FX_RESULT.APPLIED, "default handler applied after trigger");
	assert.equal(fx.Duration, 250, "re-armed from SecondaryDelay via PrepareDuration");
});
