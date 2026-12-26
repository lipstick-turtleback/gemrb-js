// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 3 (plan §5.2): the protection/icon cluster — the next rows of
// docs/engine/archive/audits/audit-fxopcodes-depth-2026-12-06.md §4 by BG2:EE usage after batch 2
// (Icon:Remove 563 · Protection:Spell3-adjacent Protection:SpellLevelDec 413 ·
// ScriptingState 395 · Protection:SpellLevel 303).

import assert from "node:assert/strict";
import test from "node:test";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_RESULT,
	IE,
	IMM,
	LogLevel,
	OpcodeRegistry,
	OV,
	PI,
} from "../src/index.js";

const EFFECTS = {
	102: "Protection:SpellLevel",
	201: "Protection:SpellLevelDec",
	240: "Icon:Remove",
	243: "Icon:Display",
	282: "ScriptingState",
};

/** Registry + ctx with the seams the handlers call. */
function setup({ sounds = [] } = {}) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature: () => false,
		playSound: (ref, _target) => sounds.push(ref),
		resolveEffect: (name) => {
			for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
			return -1;
		},
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

/** Collect "owner message" strings while `fn` runs (rule 12 pins need the log). */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage: (m) => lines.push(`${m.owner ?? ""} ${m.message ?? ""}`),
		flush() {},
	};
	const previous = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
		setMainLogLevel(previous);
	}
	return lines;
}

/** Actor with a real queue so the queue-side laws are exercised, not stubbed. */
function actorWithFx(reg, effects = []) {
	const queue = new EffectQueue({ getOpcodeDesc: (op) => reg.getOpcodeDesc(op) });
	const a = new Actor({});
	a.fxqueue = queue;
	queue.Owner = a;
	for (const e of effects) queue.addEffect(e);
	return a;
}

test("op 240 Icon:Remove drops every Icon:Display effect with that Parameter2 (FXOpcodes.cpp:6951–6956)", () => {
	const reg = setup();
	const a = actorWithFx(reg, [
		fx({ Opcode: 243, Parameter2: PI.CONFUSED, TimingMode: 1 }),
		fx({ Opcode: 243, Parameter2: PI.CONFUSED, TimingMode: 1 }),
		fx({ Opcode: 243, Parameter2: PI.RIGID, TimingMode: 1 }),
	]);
	assert.equal(
		reg.getOpcodeDesc(240).fn(null, a, fx({ Opcode: 240, Parameter2: PI.CONFUSED })),
		FX_RESULT.NOT_APPLIED,
		"upstream returns FX_NOT_APPLIED, so the remover never sticks (:6955)",
	);
	const live = a.fxqueue.effects.filter((e) => e.TimingMode !== 11);
	assert.equal(live.length, 1, "both CONFUSED icons went; the RIGID one stayed");
	assert.equal(live[0].Parameter2, PI.RIGID);
});

test("op 201 Protection:SpellLevelDec below one plays EFF_E02 and applies nothing (FXOpcodes.cpp:5840–5847)", () => {
	const sounds = [];
	const reg = setup({ sounds });
	const a = actorWithFx(reg);
	const desc = reg.getOpcodeDesc(201);
	assert.equal(desc.fn(null, a, fx({ Opcode: 201, Parameter1: 0 })), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(
		sounds,
		["EFF_E02"],
		"the default sound is used when the effect names no Resource",
	);
	assert.equal(a.getStat(IE.IE_IMMUNITY) & IMM.LEVEL_DEC, 0, "no immunity bit below one");

	// with a Resource the sound comes from it
	sounds.length = 0;
	desc.fn(null, a, fx({ Opcode: 201, Parameter1: 0, Resource: "EFF_CUSTOM" }));
	assert.deepEqual(sounds, ["EFF_CUSTOM"]);
});

test("op 201 at one or more sets the level-dec immunity, the bounce icon and the spelltrap overlay (FXOpcodes.cpp:5848–5852)", () => {
	const reg = setup();
	const a = actorWithFx(reg);
	const icons = [];
	const overlays = [];
	a.addPortraitIcon = (icon) => icons.push(icon);
	a.setOverlay = (overlay) => overlays.push(overlay);
	assert.equal(
		reg.getOpcodeDesc(201).fn(null, a, fx({ Opcode: 201, Parameter1: 3 })),
		FX_RESULT.APPLIED,
	);
	assert.deepEqual(icons, [PI.BOUNCE2]);
	assert.deepEqual(overlays, [OV.OV_SPELLTRAP]);
	// Upstream's own quirk, pinned so nobody "fixes" it into a divergence:
	// maximum_values[IE_IMMUNITY] is 255 (Actor.cpp:1504–1524), so STAT_BIT_OR's 0x400 is
	// clamped away by SetStat (Actor.cpp:2524). The stat ends at 255, not 0x400.
	assert.equal(IMM.LEVEL_DEC, 0x400);
	assert.equal(
		a.getStat(IE.IE_IMMUNITY),
		255,
		"the immunity word is clamped by maximum_values[203] = 255 exactly as upstream is",
	);
});

test("op 282 ScriptingState writes IE_SCRIPTINGSTATE1 + Parameter2 and rejects above 100 (FXOpcodes.cpp:7603–7615)", () => {
	const reg = setup();
	const a = actorWithFx(reg);
	const desc = reg.getOpcodeDesc(282);
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 282, Parameter1: 7, Parameter2: 5 })),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_SCRIPTINGSTATE1 + 5), 7, "STAT_SET on the indexed scripting state");
	assert.equal(a.getStat(IE.IE_SCRIPTINGSTATE1 + 6), 0, "no neighbour is touched");

	const before = a.getStat(IE.IE_SCRIPTINGSTATE1 + 101);
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 282, Parameter1: 9, Parameter2: 101 })),
		FX_RESULT.NOT_APPLIED,
		"the original engine crashed past its bounds; GemRB allows only <= 100 (:7609–7611)",
	);
	assert.equal(a.getStat(IE.IE_SCRIPTINGSTATE1 + 101), before, "nothing is written past the guard");

	// Parameter2 100 is inside the guard but addresses index 256 — one past MAX_STATS.
	// Upstream writes out of bounds (FXOpcodes.cpp:7613); the port drops it and logs (rule 12).
	const logged = captureLogs(() => {
		assert.equal(
			desc.fn(null, a, fx({ Opcode: 282, Parameter1: 4, Parameter2: 100 })),
			FX_RESULT.APPLIED,
		);
	});
	assert.equal(
		logged.filter((l) => l.includes("past MAX_STATS")).length,
		1,
		`the out-of-range write is reported, not swallowed: ${logged.join(" | ")}`,
	);
	assert.equal(a.getStat(IE.IE_SCRIPTINGSTATE1 + 99), 0, "no neighbour takes the value instead");
});

test("op 102 Protection:SpellLevel covers levels 0–9 and refuses 10+ (FXOpcodes.cpp:3572–3586)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(102);
	const a = actorWithFx(reg);
	assert.equal(desc.fn(null, a, fx({ Opcode: 102, Parameter1: 9 })), FX_RESULT.APPLIED);
	assert.equal(
		a.getStat(IE.IE_MINORGLOBE) & (1 << 9),
		1 << 9,
		"STAT_BIT_OR(IE_MINORGLOBE, 1 << value) — level 9 is the last one",
	);
	assert.equal(
		a.getStat(IE.IE_IMMUNITY) & IMM.LEVEL,
		IMM.LEVEL,
		"the level immunity bit rides along",
	);

	const b = actorWithFx(reg);
	assert.equal(desc.fn(null, b, fx({ Opcode: 102, Parameter1: 10 })), FX_RESULT.NOT_APPLIED);
	assert.equal(b.getStat(IE.IE_MINORGLOBE), 0, "10 is outside the minor globe");
	assert.equal(b.getStat(IE.IE_IMMUNITY) & IMM.LEVEL, 0);
});

test("op 102 level 0 still sets the first minor-globe bit — the `value <= 9` bound, not `> 0` (FXOpcodes.cpp:3577)", () => {
	const reg = setup();
	const a = actorWithFx(reg);
	assert.equal(
		reg.getOpcodeDesc(102).fn(null, a, fx({ Opcode: 102, Parameter1: 0 })),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_MINORGLOBE) & 1, 1);
});
