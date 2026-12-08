// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 13 (plan §5.2): the state/overlay rows that write one
// state bit or one stat — State:Blur (65), State:Confused (128),
// Overlay:Entangle (154), Overlay:MinorGlobe (155), Overlay:ShieldGlobe (156),
// Overlay:Grease (158), FreeAction (163), DisableOverlay (291), and
// Protection:Backstab (292, the three-game flagging).
//
// fx-pin: State:Blur State:Confused Overlay:Entangle Overlay:MinorGlobe Overlay:ShieldGlobe Overlay:Grease FreeAction DisableOverlay Protection:Backstab

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	IE,
	OpcodeParams,
	OpcodeRegistry,
	PI,
} from "../src/index.js";

const EFFECTS = {
	65: "State:Blur",
	128: "State:Confused",
	154: "Overlay:Entangle",
	155: "Overlay:MinorGlobe",
	156: "Overlay:ShieldGlobe",
	158: "Overlay:Grease",
	163: "FreeAction",
	176: "MovementRateModifier2",
	291: "DisableOverlay",
	292: "Protection:Backstab",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
	return -1;
};

function setup(overrides = {}) {
	const hasFeature = overrides.hasFeature ?? (() => false);
	const reg = new OpcodeRegistry();
	const ctx = { hasFeature, resolveEffect, ...overrides.ctx };
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

function actor(services = { resolveEffect }) {
	const a = new Actor({});
	a.fxqueue = new EffectQueue(services);
	a.fxqueue.Owner = a;
	return a;
}

test("op 65 State:Blur sets STATE_BLUR and returns FX_PERMANENT (FXOpcodes.cpp:2794)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(
		reg.getOpcodeDesc(65).fn(null, a, fx({ Opcode: 65 }), { hasFeature: () => false }),
		FX_RESULT.PERMANENT,
	);
	assert.equal(Boolean(a.stateGet(IE.STATE_BLUR)), true);

	// death stops it
	const dead = actor();
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		reg.getOpcodeDesc(65).fn(null, dead, fx({ Opcode: 65 }), { hasFeature: () => false }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(Boolean(dead.stateGet(IE.STATE_BLUR)), false);

	// Instant/Permanent lands in the base state, not the transient one
	const permanent = actor();
	reg
		.getOpcodeDesc(65)
		.fn(null, permanent, fx({ Opcode: 65, TimingMode: FX_DURATION.INSTANT_PERMANENT }), {
			hasFeature: () => false,
		});
	assert.equal((permanent.BaseStats[IE.IE_STATE_ID] & IE.STATE_BLUR) !== 0, true, "BASE_STATE_SET");
});

test("op 65 PST non-cumulative branch removes the old blur by source only for SourceType 2 (FXOpcodes.cpp:2814–2822)", () => {
	const pst = setup({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	const a = actor();
	a.stateSet(IE.STATE_BLUR);
	const removed = [];
	a.fxqueue.removeAllEffectsBySource = (ref) => removed.push(ref);

	pst.getOpcodeDesc(65).fn(null, a, fx({ Opcode: 65, SourceType: 2, SourceRef: "SPWI216" }), {
		hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS,
	});
	assert.deepEqual(removed, ["SPWI216"], "the source overload, not the opcode one");

	// SourceType 1 is cumulative
	removed.length = 0;
	pst.getOpcodeDesc(65).fn(null, a, fx({ Opcode: 65, SourceType: 1, SourceRef: "SPWI216" }), {
		hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS,
	});
	assert.deepEqual(removed, []);

	// without PST_STATE_FLAGS the same effect is cumulative too
	const bg2 = setup();
	bg2.getOpcodeDesc(65).fn(null, a, fx({ Opcode: 65, SourceType: 2, SourceRef: "SPWI216" }), {
		hasFeature: () => false,
	});
	assert.deepEqual(removed, []);
});

test("op 65 ENHANCED_EFFECTS adds the blur portrait icon (FXOpcodes.cpp:2828–2831)", () => {
	const reg = setup({ hasFeature: (f) => f === GFFlags.ENHANCED_EFFECTS });
	const a = actor();
	const icons = [];
	a.addPortraitIcon = (i) => icons.push(i);
	reg.getOpcodeDesc(65).fn(null, a, fx({ Opcode: 65 }), {
		hasFeature: (f) => f === GFFlags.ENHANCED_EFFECTS,
	});
	assert.deepEqual(icons, [PI.BLUR]);

	// plain BG2 does not add it
	const plain = setup();
	const b = actor();
	const none = [];
	b.addPortraitIcon = (i) => none.push(i);
	plain.getOpcodeDesc(65).fn(null, b, fx({ Opcode: 65 }), { hasFeature: () => false });
	assert.deepEqual(none, []);
});

test("op 128 State:Confused: bloodrage veto, DELAY_PERMANENT base state, PERMANENT result (FXOpcodes.cpp:4188)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(
		reg.getOpcodeDesc(128).fn(null, a, fx({ Opcode: 128 }), { hasFeature: () => false }),
		FX_RESULT.PERMANENT,
	);
	assert.equal(Boolean(a.stateGet(IE.STATE_CONFUSED)), true);

	const delayed = actor();
	reg
		.getOpcodeDesc(128)
		.fn(null, delayed, fx({ Opcode: 128, TimingMode: FX_DURATION.DELAY_PERMANENT }), {
			hasFeature: () => false,
		});
	assert.equal(
		(delayed.BaseStats[IE.IE_STATE_ID] & IE.STATE_CONFUSED) !== 0,
		true,
		"BASE_STATE_SET",
	);

	const raging = actor();
	raging.setSpellState(OpcodeParams.SS_BLOODRAGE);
	assert.equal(
		reg.getOpcodeDesc(128).fn(null, raging, fx({ Opcode: 128 }), { hasFeature: () => false }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(Boolean(raging.stateGet(IE.STATE_CONFUSED)), false);
});

test("op 128 only iwd2 (ENHANCED_EFFECTS) shows the confused icon (FXOpcodes.cpp:4200–4206)", () => {
	const reg = setup({ hasFeature: (f) => f === GFFlags.ENHANCED_EFFECTS });
	const a = actor();
	const icons = [];
	a.addPortraitIcon = (i) => icons.push(i);
	reg.getOpcodeDesc(128).fn(null, a, fx({ Opcode: 128 }), {
		hasFeature: (f) => f === GFFlags.ENHANCED_EFFECTS,
	});
	assert.deepEqual(icons, [PI.CONFUSED]);
});

test("op 154 Overlay:Entangle: free-action/aegis vetoes and the Parameter2 default of 1 (FXOpcodes.cpp:5013)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(reg.getOpcodeDesc(154).fn(null, a, fx({ Opcode: 154 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_ENTANGLE), 1, "0 is raised to 1");

	// IE_ENTANGLE is capped at 1 by the stat table (Actor.cpp SetStat clamp)
	assert.equal(new Actor({}).maximumValues[IE.IE_ENTANGLE], 1);
	const valued = actor();
	reg.getOpcodeDesc(154).fn(null, valued, fx({ Opcode: 154, Parameter2: 3 }), {});
	assert.equal(valued.getStat(IE.IE_ENTANGLE), 1, "clamped to the stat maximum");

	for (const ss of [OpcodeParams.SS_FREEACTION, OpcodeParams.SS_AEGIS]) {
		const blocked = actor();
		blocked.setSpellState(ss);
		assert.equal(
			reg.getOpcodeDesc(154).fn(null, blocked, fx({ Opcode: 154 }), {}),
			FX_RESULT.NOT_APPLIED,
			`spell state ${ss} vetoes entangle`,
		);
		assert.equal(blocked.getStat(IE.IE_ENTANGLE), 0);
	}
});

test("op 155 Overlay:MinorGlobe or-ises bit 0 of IE_MINORGLOBE and vanishes on death (FXOpcodes.cpp:5027)", () => {
	const reg = setup();
	const a = actor();
	a.setBase(IE.IE_MINORGLOBE, 0b1100); // resisted levels live in bits 2+
	assert.equal(reg.getOpcodeDesc(155).fn(null, a, fx({ Opcode: 155 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_MINORGLOBE), 0b1101, "bit 0 added, higher bits preserved");

	const dead = actor();
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		reg.getOpcodeDesc(155).fn(null, dead, fx({ Opcode: 155 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(dead.getStat(IE.IE_MINORGLOBE), 0);
});

test("op 156 Overlay:ShieldGlobe writes IE_SHIELDGLOBE 1 and vanishes on death (FXOpcodes.cpp:5040)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(reg.getOpcodeDesc(156).fn(null, a, fx({ Opcode: 156 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_SHIELDGLOBE), 1);

	const dead = actor();
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		reg.getOpcodeDesc(156).fn(null, dead, fx({ Opcode: 156 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(dead.getStat(IE.IE_SHIELDGLOBE), 0);
});

test("op 158 Overlay:Grease sets SS_GREASE + IE_GREASE 1, vetoed by free action/aegis (FXOpcodes.cpp:5066)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(reg.getOpcodeDesc(158).fn(null, a, fx({ Opcode: 158 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.hasSpellState(OpcodeParams.SS_GREASE), true);
	assert.equal(a.getStat(IE.IE_GREASE), 1);

	for (const ss of [OpcodeParams.SS_FREEACTION, OpcodeParams.SS_AEGIS]) {
		const blocked = actor();
		blocked.setSpellState(ss);
		assert.equal(
			reg.getOpcodeDesc(158).fn(null, blocked, fx({ Opcode: 158 }), {}),
			FX_RESULT.NOT_APPLIED,
		);
		assert.equal(blocked.hasSpellState(OpcodeParams.SS_GREASE), false);
	}
});

test("op 163 FreeAction removes MovementRateModifier2 (0xb0) by opcode, not by source (FXOpcodes.cpp:5140)", () => {
	const reg = setup();
	const a = actor({ resolveEffect });
	const slow = a.fxqueue.createEffect(176, 0, 0, FX_DURATION.INSTANT_LIMITED);
	const other = a.fxqueue.createEffect(128, 0, 0, FX_DURATION.INSTANT_LIMITED);
	a.fxqueue.effects.push(slow, other);

	assert.equal(
		reg.getOpcodeDesc(163).fn(null, a, fx({ Opcode: 163 }), { resolveEffect }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(slow.TimingMode, FX_DURATION.JUST_EXPIRED, "the 0xb0 row is expired, not spliced");
	assert.equal(other.TimingMode, FX_DURATION.INSTANT_LIMITED, "an unrelated opcode is untouched");
});

test("op 291 DisableOverlay writes IE_DISABLEOVERLAY from Parameter2 (FXOpcodes.cpp:7713)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(new Actor({}).maximumValues[IE.IE_DISABLEOVERLAY], 1);
	assert.equal(
		reg.getOpcodeDesc(291).fn(null, a, fx({ Opcode: 291, Parameter2: 3 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_DISABLEOVERLAY), 1, "3 clamps to the stat maximum 1");

	a.setStat(IE.IE_DISABLEOVERLAY, 7);
	reg.getOpcodeDesc(291).fn(null, a, fx({ Opcode: 291, Parameter2: 0 }), {});
	assert.equal(a.getStat(IE.IE_DISABLEOVERLAY), 0, "STAT_SET, not STAT_ADD");
});

test("op 292 Protection:Backstab flags all three games' backstab protection (FXOpcodes.cpp:7720)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(
		reg.getOpcodeDesc(292).fn(null, a, fx({ Opcode: 292, Parameter2: 2 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(new Actor({}).maximumValues[IE.IE_DISABLEBACKSTAB], 1);
	assert.equal(a.getStat(IE.IE_DISABLEBACKSTAB), 1, "bg2 stat (2 clamps to 1)");
	assert.equal(Boolean(a.extstateGet(IE.EXTSTATE_NO_BACKSTAB)), true, "how extstate");
	assert.equal(a.hasSpellState(OpcodeParams.SS_NOBACKSTAB), true, "iwd2 spell state");
});
