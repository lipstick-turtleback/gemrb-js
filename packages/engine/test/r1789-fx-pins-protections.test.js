// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 1 (plan §5.2): the protection family's top-used rows get a
// direct pin each. Rows come from docs/engine/archive/audits/audit-fxopcodes-depth-2026-12-06.md §4
// (used by shipped BG2:EE data, no test applied the opcode before this file).

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	MAX_TIMING_MODE,
	OpcodeRegistry,
} from "../src/index.js";

// A real BG2:EE `effects.ids` slice around the pinned opcodes (real numbers).
const EFFECTS = {
	267: "Protection:String",
	321: "RemoveEffectsByResource",
};

/** Registry bound to the FX table + that id slice, like boot's OpcodeRegistry.init. */
function registry() {
	const reg = new OpcodeRegistry();
	const ctx = {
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

/** An actor whose fxqueue is a real EffectQueue over the same registry. */
function actorWithFx(effects) {
	const reg = registry();
	const queue = new EffectQueue({ getOpcodeDesc: (op) => reg.getOpcodeDesc(op) });
	const a = new Actor({});
	a.fxqueue = queue;
	queue.Owner = a;
	for (const e of effects) queue.addEffect(e);
	return { a, reg, queue };
}

test("op 267 Protection:String zeroes Parameter2 and reports FX_APPLIED (FXOpcodes.cpp:7332–7336)", () => {
	const desc = registry().getOpcodeDesc(267);
	assert.equal(desc.name, "Protection:String");
	const effect = fx({ Opcode: 267, Parameter2: 7 });
	assert.equal(
		desc.fn(null, new Actor({}), effect),
		FX_RESULT.APPLIED,
		"upstream returns FX_APPLIED so the marker stays in the queue (:7335)",
	);
	assert.equal(
		effect.Parameter2,
		0,
		"Parameter2 is forced to 0 so fx_display_string keeps its own use (:7333)",
	);
});

test("op 321 RemoveEffectsByResource expires the matching SourceRef only, mode 0 = all (FXOpcodes.cpp:8197–8201)", () => {
	const { a, reg, queue } = actorWithFx([
		fx({ Opcode: 267, SourceRef: "spwi102", TimingMode: FX_DURATION.INSTANT_LIMITED }),
		fx({ Opcode: 267, SourceRef: "spwi102", TimingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED }),
		fx({
			Opcode: 267,
			SourceRef: "spwi102",
			TimingMode: FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
		}),
		fx({ Opcode: 267, SourceRef: "otherSpell", TimingMode: FX_DURATION.INSTANT_LIMITED }),
	]);
	const desc = reg.getOpcodeDesc(321);
	assert.equal(desc.name, "RemoveEffectsByResource");
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 321, Resource: "spwi102", Parameter2: 0 })),
		FX_RESULT.NOT_APPLIED,
		"upstream returns FX_NOT_APPLIED, so the trigger itself is dropped (:8200)",
	);
	assert.deepEqual(
		queue.effects.map((e) => e.TimingMode),
		[
			FX_DURATION.JUST_EXPIRED,
			FX_DURATION.JUST_EXPIRED,
			FX_DURATION.JUST_EXPIRED,
			FX_DURATION.INSTANT_LIMITED,
		],
		"mode 0 removes every matching effect whatever its timing (EffectQueue.cpp:1487–1489)",
	);
});

test("op 321 mode 1 keeps only equipping effects and mode 2 only timed ones (EffectQueue.cpp:1478–1490)", () => {
	const run = (parameter2) => {
		const { a, reg, queue } = actorWithFx([
			fx({ Opcode: 267, SourceRef: "spell", TimingMode: FX_DURATION.INSTANT_LIMITED }),
			fx({ Opcode: 267, SourceRef: "spell", TimingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED }),
			fx({
				Opcode: 267,
				SourceRef: "spell",
				TimingMode: FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
			}),
		]);
		reg
			.getOpcodeDesc(321)
			.fn(null, a, fx({ Opcode: 321, Resource: "spell", Parameter2: parameter2 }));
		return queue.effects.map((e) => e.TimingMode === FX_DURATION.JUST_EXPIRED);
	};
	assert.deepEqual(run(1), [false, true, false], "mode 1 = equipping effects only (:1483–1485)");
	assert.deepEqual(
		run(2),
		[true, false, false],
		"mode 2 = drop the equipping and after-bonus ones (:1487–1489)",
	);
	assert.equal(MAX_TIMING_MODE, 12, "MAX_TIMING_MODE is JUST_EXPIRED + 1 (Effect.h:45)");
});

test("op 321 truncates the mode sum to ieByte, so a large Parameter2 wraps into a sane timing (FXOpcodes.cpp:8199)", () => {
	// MAX_TIMING_MODE + 245 = 257; ieByte (`unsigned char`, ie_types.h:26) keeps 1, i.e.
	// FX_DURATION_INSTANT_PERMANENT — the sane-timing branch (EffectQueue.cpp:1477–1480).
	const parameter2 = 245;
	assert.equal((MAX_TIMING_MODE + parameter2) & 0xff, FX_DURATION.INSTANT_PERMANENT);
	const { a, reg, queue } = actorWithFx([
		fx({ Opcode: 267, SourceRef: "spell", TimingMode: FX_DURATION.INSTANT_PERMANENT }),
		fx({ Opcode: 267, SourceRef: "spell", TimingMode: FX_DURATION.INSTANT_LIMITED }),
	]);
	reg
		.getOpcodeDesc(321)
		.fn(null, a, fx({ Opcode: 321, Resource: "spell", Parameter2: parameter2 }));
	assert.deepEqual(
		queue.effects.map((e) => e.TimingMode),
		[FX_DURATION.JUST_EXPIRED, FX_DURATION.INSTANT_LIMITED],
		"only the timing mode named by the truncated byte is removed",
	);
});
