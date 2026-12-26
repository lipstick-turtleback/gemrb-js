// SPDX-License-Identifier: GPL-2.0-or-later
// r2277 (DMA-1): fx_set_panic_state's flight (FXOpcodes.cpp:1891–1911) — the action, its
// round-long marker, and the rule-12 logs where upstream would assert (:1905).
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { panicFleeCore } from "../src/boot.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""} ${m.level} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

function fakeTarget(current = null) {
	return {
		InParty: 0,
		front: [],
		released: 0,
		verbal: [],
		getScriptName: () => "BANDIT",
		verbalConstant(type, count) {
			this.verbal.push([type, count]);
		},
		getCurrentAction: () => current,
		releaseCurrentAction() {
			this.released++;
		},
		addActionInFront(action) {
			this.front.push(action);
		},
	};
}

const compiler = {
	generateActionDirect: (text, caster) => ({ text, caster, int0Parameter: 0, int2Parameter: 0 }),
	generateAction: (text) => ({ text, int0Parameter: 0, int2Parameter: 0 }),
};

test("panic flight: RunAwayFromNoInterrupt from the caster, one round, marked as our own", () => {
	const previous = { int2Parameter: 1 };
	const target = fakeTarget(previous);
	const caster = { name: "caster" };
	panicFleeCore(target, caster, { compiler, roundSize: 100, vbSpecialCount: 3 });
	assert.deepEqual(target.verbal, [[1, 3]]);
	assert.equal(target.released, 1, "the previous round's flight is replaced");
	assert.equal(target.front.length, 1);
	const [action] = target.front;
	assert.equal(action.text, "RunAwayFromNoInterrupt([-1],300)");
	assert.equal(action.caster, caster);
	assert.equal(action.int0Parameter, 100);
	assert.equal(action.int2Parameter, 1);
	// IWD map dimensions use the interruptible flight; no caster → RandomWalk
	const iwd = fakeTarget();
	panicFleeCore(iwd, caster, { compiler, roundSize: 100, iwdMapDimensions: true });
	assert.equal(iwd.front[0].text, "RunAwayFrom([-1],300)");
	const lost = fakeTarget();
	panicFleeCore(lost, null, { compiler, roundSize: 100 });
	assert.equal(lost.front[0].text, "RandomWalk()");
});

test("panic flight logs instead of returning silently (rule 12, DMA-1)", () => {
	const noCompiler = fakeTarget();
	const a = captureLogs(() => panicFleeCore(noCompiler, null, { compiler: null, roundSize: 100 }));
	assert.equal(noCompiler.front.length, 0);
	assert.ok(
		a.some(
			(l) => l.includes("no script compiler") && l.includes("RandomWalk()") && l.includes("BANDIT"),
		),
		a.join("\n"),
	);
	const broken = fakeTarget();
	const failing = { generateActionDirect: () => null, generateAction: () => null };
	const b = captureLogs(() =>
		panicFleeCore(broken, { name: "c" }, { compiler: failing, roundSize: 100 }),
	);
	assert.equal(broken.front.length, 0);
	assert.ok(
		b.some((l) => l.includes("could not generate") && l.includes("RunAwayFromNoInterrupt")),
		b.join("\n"),
	);
});
