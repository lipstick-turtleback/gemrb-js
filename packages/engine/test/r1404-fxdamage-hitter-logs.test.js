// r1404 — rule-12: fx_damage's two upstream logs restored (FXOpcodes.cpp:1395–1410):
//  - the Parameter3 hitter extension now lives in exported applyHitterExtension
//    (handlers.js, wired as boot's addHitterTrigger): a non-actor caster logs
//    ERROR "LastHitter (type {}) falling back to target: {}." (:1401) and sets
//    LastHitter to the target's own global ID (:1404)
//  - the 3ED invulnerable-target skip logs DEBUG "Attacking invulnerable target,
//    skipping!" (:1408) — was a silent NOT_APPLIED
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { FX_RESULT } from "../src/core/EffectQueue.js";
import { OpcodeRegistry } from "../src/core/OpcodeRegistry.js";
import { ScriptableType } from "../src/index.js";
import { applyHitterExtension, buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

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

test("r1404 applyHitterExtension: non-actor caster logs ERROR and falls back to target (FXOpcodes.cpp:1401–1404)", () => {
	const target = {
		Type: ScriptableType.ST_ACTOR,
		getGlobalID: () => 77,
		getName: () => "Victim",
		objects: {},
		addTrigger: () => {},
	};
	const { lines } = capture(() => applyHitterExtension(target, { Type: 5 })); // not ST_ACTOR
	assert.equal(target.objects.LastHitter, 77, "falls back to the target's own ID");
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [Actor]") &&
				l.includes("LastHitter (type 5) falling back to target: Victim."),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// null caster logs type -1
	const t2 = {
		Type: ScriptableType.ST_ACTOR,
		getGlobalID: () => 9,
		getName: () => "V2",
		objects: {},
	};
	const l2 = capture(() => applyHitterExtension(t2, null));
	assert.ok(l2.lines.some((l) => l.includes("LastHitter (type -1) falling back to target: V2.")));
	assert.equal(t2.objects.LastHitter, 9);
});

test("r1404 applyHitterExtension: actor caster sets HitBy trigger + LastHitter silently (FXOpcodes.cpp:1396–1399)", () => {
	const triggers = [];
	const target = {
		Type: ScriptableType.ST_ACTOR,
		getGlobalID: () => 77,
		objects: {},
		addTrigger: (t) => triggers.push(t),
	};
	const caster = { Type: ScriptableType.ST_ACTOR, getGlobalID: () => 42 };
	const { lines } = capture(() => applyHitterExtension(target, caster));
	assert.equal(target.objects.LastHitter, 42);
	assert.equal(triggers.length, 1);
	assert.ok(!lines.some((l) => l.includes("LastHitter")), "no fallback log for actor casters");
});

test("r1404 fx_damage: 3ED invulnerable target logs DEBUG skip (FXOpcodes.cpp:1408)", () => {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes({ hasFeature: (f) => f === GFFlags.RULES_3ED }));
	reg.init({ 12: "Damage" });
	const desc = reg.getOpcodeDesc(12);
	assert.ok(desc, "Damage opcode registered");
	const target = {
		Type: ScriptableType.ST_ACTOR,
		getStat: (s) => (s === IE.IE_MC_FLAGS ? IE.MC_INVULNERABLE : 0),
		damage: () => {
			throw new Error("must not reach Damage");
		},
	};
	const fx = {
		Opcode: 12,
		Parameter1: 10,
		Parameter2: 0,
		Parameter3: 0,
		IsVariable: 0,
		SavingThrowType: 0,
	};
	const { lines, result } = capture(() => desc.fn(null, target, fx));
	assert.equal(result, FX_RESULT.NOT_APPLIED);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("DEBUG [fx_damage]") && l.includes("Attacking invulnerable target, skipping!"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});
