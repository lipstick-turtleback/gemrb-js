// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 10 (plan §5.2): the cure family. Ten `Cure:*` rows share
// one shape — cure the base state, expire the effect(s) that carry it, drop the
// portrait icon — so they are pinned table-wise.
//
// fx-pin: Cure:Poison Cure:Disease Cure:Blind Cure:Confusion Cure:Silence Cure:Stun Cure:Feeblemind Cure:Berserk Cure:Infravision Cure:Deafness

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_RESULT,
	IE,
	OpcodeRegistry,
	PI,
} from "../src/index.js";

// opcode → [Cure name, base state it clears or null, effects it expires (by name),
//            portrait icons it drops]
const CURES = new Map([
	[11, ["Cure:Poison", IE.STATE_POISONED, ["State:Poisoned"], [PI.POISONED]]],
	// Cure:Disease does NOT clear STATE_DISEASED: the bit is really STATE_DEACTIVATED
	// (FXOpcodes.cpp:3261–3263), it clears the feeblemind state instead.
	[
		79,
		[
			"Cure:Disease",
			IE.STATE_FEEBLE,
			["State:Diseased", "State:Feeblemind"],
			[PI.DISEASED, PI.FEEBLEMIND],
		],
	],
	[75, ["Cure:Blind", IE.STATE_BLIND, ["State:Blind"], []]],
	[242, ["Cure:Confusion", IE.STATE_CONFUSED, ["State:Confused"], [PI.CONFUSED, PI.RIGID]]],
	[48, ["Cure:Silence", IE.STATE_SILENCED, ["State:Silenced"], []]],
	[46, ["Cure:Stun", IE.STATE_STUNNED, ["State:Stun", "State:HoldNoIcon"], [PI.HELD, PI.HOPELESS]]],
	[77, ["Cure:Feeblemind", IE.STATE_FEEBLE, ["State:Feeblemind"], [PI.FEEBLEMIND]]],
	[4, ["Cure:Berserk", IE.STATE_BERSERK, ["State:Berserk"], []]],
	[64, ["Cure:Infravision", IE.STATE_INFRA, ["State:Infravision"], []]],
	// Cure:Deafness only removes the effect — deafness lives in a spell state, so there
	// is no base-state bit to clear (FXOpcodes.cpp:3299–3303).
	[81, ["Cure:Deafness", null, ["State:Deafness"], []]],
]);

// every effect name the cures reference must resolve, or the removal is a no-op
const EFFECT_IDS = {
	// the cure rows (real BG2:EE numbers)
	4: "Cure:Berserk",
	11: "Cure:Poison",
	46: "Cure:Stun",
	48: "Cure:Silence",
	64: "Cure:Infravision",
	75: "Cure:Blind",
	77: "Cure:Feeblemind",
	79: "Cure:Disease",
	81: "Cure:Deafness",
	242: "Cure:Confusion",
	// the state / icon effects the cures expire (real numbers too — the registry rejects
	// anything past its own table, so fabricated ids silently resolve to -2)
	3: "State:Berserk",
	25: "State:Poisoned",
	38: "State:Silenced",
	45: "State:Stun",
	63: "State:Infravision",
	74: "State:Blind",
	76: "State:Feeblemind",
	78: "State:Diseased",
	80: "State:Deafness",
	109: "State:HoldNoIcon",
	128: "State:Confused",
	142: "Icon:Display",
};

function setup() {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature: () => false,
		resolveEffect: (name) => {
			for (const [n, id] of Object.entries(EFFECT_IDS)) if (id === name) return Number(n);
			return -1;
		},
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECT_IDS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

/** A queue pre-loaded with one effect per name and one portrait icon per icon id. */
function loadedQueue(reg, names, icons) {
	const queue = new EffectQueue({ getOpcodeDesc: (op) => reg.getOpcodeDesc(op) });
	for (const name of names) {
		queue.addEffect(fx({ Opcode: reg.resolveEffect(name), SourceRef: "SPWI999", TimingMode: 1 }));
	}
	for (const icon of icons) {
		queue.addEffect(fx({ Opcode: 142, Parameter2: icon, TimingMode: 1, SourceRef: "SPWI999" }));
	}
	return queue;
}

test("each Cure row clears its base state, expires its effects and drops its icons", () => {
	const reg = setup();
	for (const [op, [name, state, names, icons]] of CURES) {
		const desc = reg.getOpcodeDesc(op);
		assert.equal(desc?.name, name, `op ${op} must register ${name}`);
		const a = new Actor({});
		const queue = loadedQueue(reg, names, icons);
		a.fxqueue = queue;
		queue.Owner = a;
		if (state !== null) a.baseStateSet(state);
		assert.equal(
			desc.fn(null, a, fx({ Opcode: op })),
			FX_RESULT.NOT_APPLIED,
			`${name} is an instant (:1361 etc.)`,
		);
		if (state !== null) {
			assert.equal(
				a.getBase(IE.IE_STATE_ID) & state,
				0,
				`${name} clears its base state bit (BASE_STATE_CURE)`,
			);
		}
		const live = queue.effects.filter((e) => e.TimingMode !== 11);
		assert.equal(live.length, 0, `${name} expires every effect it names (and the icons)`);
	}
});

test("Cure:Confusion keeps the icons unless Parameter2 is zero (FXOpcodes.cpp:6974–6980)", () => {
	const reg = setup();
	const a = new Actor({});
	const queue = loadedQueue(reg, ["State:Confused"], [PI.CONFUSED, PI.RIGID]);
	a.fxqueue = queue;
	queue.Owner = a;
	reg.getOpcodeDesc(242).fn(null, a, fx({ Opcode: 242, Parameter2: 1 }));
	const live = queue.effects.filter((e) => e.TimingMode !== 11);
	assert.equal(live.length, 2, "Parameter2 != 0 leaves both portrait icons in place");
	assert.equal(queue.effects[0].TimingMode, 11, "the confusion effect itself still expires");
});

test("Cure:Disease clears the feeblemind state, not STATE_DISEASED (FXOpcodes.cpp:3261–3275)", () => {
	const reg = setup();
	const a = new Actor({});
	a.fxqueue = loadedQueue(reg, [], []);
	a.fxqueue.Owner = a;
	a.baseStateSet(IE.STATE_FEEBLE);
	a.baseStateSet(IE.STATE_DEACTIVATED);
	reg.getOpcodeDesc(79).fn(null, a, fx({ Opcode: 79 }));
	assert.equal(a.getBase(IE.IE_STATE_ID) & IE.STATE_FEEBLE, 0, "the feeblemind bit is cleared");
	assert.notEqual(
		a.getBase(IE.IE_STATE_ID) & IE.STATE_DEACTIVATED,
		0,
		"STATE_DEACTIVATED (the bit GemRB calls 'diseased') is left alone — upstream's own comment",
	);
});

test("the cure rows number ten and every one resolves through the registry", () => {
	assert.equal(CURES.size, 10);
	const reg = setup();
	for (const [op, [name]] of CURES) assert.equal(reg.getOpcodeDesc(op)?.name, name);
});
