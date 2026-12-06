// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 18 (plan §5.2): the six small remaining marker/stat rows —
// the disabled Crash slots (260, 336, 365, 366), ChangeBardSong (251),
// CriticalHitModifier (301), DamageAnimation (170), ForceSurgeModifier (280) and
// Protection:Turn (297).
//
// fx-pin: *Crash* DisplayEyesOverlay MakeUnselectable ChangeBardSong CriticalHitModifier DamageAnimation ForceSurgeModifier Protection:Turn

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_RESULT,
	GFFlags,
	IE,
	ITEM_AT,
	MOD_TYPE,
	OpcodeRegistry,
} from "../src/index.js";

const EFFECTS = {
	170: "DamageAnimation",
	251: "ChangeBardSong",
	260: "*Crash*",
	280: "ForceSurgeModifier",
	297: "Protection:Turn",
	301: "CriticalHitModifier",
	336: "DisplayEyesOverlay",
	365: "MakeUnselectable",
	366: "Spell:ApplySpellOnMove",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
	return -1;
};

function setup(ctx = {}) {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes({ resolveEffect, hasFeature: () => false, ...ctx }));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

function actor() {
	const a = new Actor({});
	a.fxqueue = new EffectQueue({ resolveEffect });
	a.fxqueue.Owner = a;
	return a;
}

test("ops 260/336/365/366 are the disabled crash slots — a plain no-op (FXOpcodes.cpp:7240)", () => {
	const reg = setup();
	const a = actor();
	for (const opcode of [260, 336, 365, 366]) {
		const desc = reg.getOpcodeDesc(opcode);
		assert.ok(desc, `op ${opcode} is registered`);
		assert.equal(
			desc.fn(null, a, fx({ Opcode: opcode, Parameter1: 1, Parameter2: 2 }), {}),
			FX_RESULT.NOT_APPLIED,
			`op ${opcode} must not crash and must not stick`,
		);
	}
	assert.equal(reg.getOpcodeDesc(260).name, "*Crash*");
	assert.equal(reg.getOpcodeDesc(365).name, "MakeUnselectable");
});

test("op 251 ChangeBardSong sets BardSong and purges the other song rows (FXOpcodes.cpp:7042)", () => {
	const reg = setup();
	const a = actor();
	// one live BardSong effect and a spellbook with 4 song slots
	a.fxqueue.effects.push(a.fxqueue.createEffect(251, 0, 1, 0));
	const removed = [];
	a.fxqueue.removeAllEffectsWithParam = (op, param) => removed.push([op, param]);
	a.spellbook = { getSpellInfoSize: () => 4 };

	assert.equal(
		reg.getOpcodeDesc(251).fn(null, a, fx({ Opcode: 251, Resource: "SPCL920", Parameter2: 2 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.BardSong, "SPCL920");
	assert.deepEqual(
		removed,
		[
			[251, 0],
			[251, 1],
			[251, 3],
		],
		"every slot except Parameter2 is removed",
	);
});

test("op 251 does nothing when there is no existing song or no song slots (FXOpcodes.cpp:7050)", () => {
	const reg = setup();
	const a = actor();
	const removed = [];
	a.fxqueue.removeAllEffectsWithParam = (op, param) => removed.push([op, param]);
	a.spellbook = { getSpellInfoSize: () => 4 };

	// no ChangeBardSong row yet ⇒ the purge loop is skipped, but the song is set
	reg.getOpcodeDesc(251).fn(null, a, fx({ Opcode: 251, Resource: "NEW" }), {});
	assert.deepEqual(removed, []);
	assert.equal(a.BardSong, "NEW");

	// with a row but an empty songbook the loop is skipped too
	a.fxqueue.effects.push(a.fxqueue.createEffect(251, 0, 0, 0));
	a.spellbook = { getSpellInfoSize: () => 0 };
	reg.getOpcodeDesc(251).fn(null, a, fx({ Opcode: 251, Resource: "NEW2" }), {});
	assert.deepEqual(removed, []);
	assert.equal(a.BardSong, "NEW2");
});

test("op 251 uses the iwd2 song type under RULES_3ED (FXOpcodes.cpp:7047)", () => {
	const seen = [];
	const reg = setup({
		hasFeature: (f) => f === GFFlags.RULES_3ED,
	});
	const a = actor();
	a.fxqueue.effects.push(a.fxqueue.createEffect(251, 0, 0, 0));
	a.fxqueue.removeAllEffectsWithParam = () => {};
	a.spellbook = {
		getSpellInfoSize: (mask) => {
			seen.push(mask);
			return 0;
		},
	};
	reg.getOpcodeDesc(251).fn(null, a, fx({ Opcode: 251, Resource: "X" }), {});
	assert.equal(seen.length, 1);
	assert.notEqual(seen[0], 0, "1 << songType is a real bit mask");
});

test("op 301 CriticalHitModifier forwards through the eligibility filter (FXOpcodes.cpp:7840)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(301);
	const wi = { item: { Name: "SW1H01", ItemType: 5 }, extHeader: { AttackType: ITEM_AT.MELEE } };

	const a = actor();
	a.weaponInfo = [wi, null];
	a.usedLeftHand = 0;
	a.setBase(IE.IE_CRITICALHITBONUS, 10);
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 301, Parameter1: 5, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_CRITICALHITBONUS), 15);

	// Parameter2 1 = "only on the currently hitting weapon" — a different resref fails
	const b = actor();
	b.weaponInfo = [wi, null];
	b.usedLeftHand = 0;
	assert.equal(
		desc.fn(null, b, fx({ Opcode: 301, Parameter1: 5, Parameter2: 1, SourceRef: "SW2H01" }), {}),
		FX_RESULT.NOT_APPLIED,
		"a resref mismatch is not applied",
	);
	assert.equal(
		desc.fn(null, b, fx({ Opcode: 301, Parameter1: 5, Parameter2: 1, SourceRef: "sw1h01" }), {}),
		FX_RESULT.APPLIED,
		"the resref compare is case-insensitive (Actor.cpp:7323)",
	);

	// IsVariable selects the attack type: 2 wants a bow/projectile
	const c = actor();
	c.weaponInfo = [wi, null];
	c.usedLeftHand = 0;
	assert.equal(
		desc.fn(null, c, fx({ Opcode: 301, Parameter1: 5, IsVariable: 2 }), {}),
		FX_RESULT.NOT_APPLIED,
		"a melee weapon fails the IsVariable 2 (bow) check",
	);
});

test("op 170 DamageAnimation is a presentation seam returning FX_NOT_APPLIED (FXOpcodes.cpp:5233)", () => {
	const reg = setup();
	const a = actor();
	const calls = [];
	a.playDamageAnimation = (...args) => calls.push(args);
	assert.equal(
		reg.getOpcodeDesc(170).fn(null, a, fx({ Opcode: 170, Parameter1: 0, Parameter2: 3 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(calls, [[3, true]], "PlayDamageAnimation(Parameter2, !Parameter1)");

	calls.length = 0;
	reg.getOpcodeDesc(170).fn(null, a, fx({ Opcode: 170, Parameter1: 1, Parameter2: 4 }), {});
	assert.deepEqual(
		calls,
		[[4, false]],
		"a non-zero Parameter1 (the gemrb extension) flips the flag",
	);
});

test("op 280 ForceSurgeModifier is STAT_MOD_VAR(IE_FORCESURGE, MOD_ABSOLUTE) (FXOpcodes.cpp:7587)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(280);

	// MOD_TYPE.ABSOLUTE is what the macro passes as the *value*, Parameter2 is the mode
	assert.equal(MOD_TYPE.ABSOLUTE, 1);
	const absolute = actor();
	absolute.setBase(IE.IE_FORCESURGE, 40);
	desc.fn(null, absolute, fx({ Opcode: 280, Parameter1: 99, Parameter2: MOD_TYPE.ABSOLUTE }), {});
	assert.equal(absolute.getStat(IE.IE_FORCESURGE), 1, "the value is the macro's 1, not Parameter1");

	// with an ADDITIVE mode the same 1 is added to the base instead
	const additive = actor();
	additive.setBase(IE.IE_FORCESURGE, 40);
	desc.fn(null, additive, fx({ Opcode: 280, Parameter1: 99, Parameter2: MOD_TYPE.ADDITIVE }), {});
	assert.equal(additive.getStat(IE.IE_FORCESURGE), 41);
});

test("op 297 Protection:Turn sets IE_NOTURNABLE from Parameter2 (FXOpcodes.cpp:7759)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(
		reg.getOpcodeDesc(297).fn(null, a, fx({ Opcode: 297, Parameter2: 1 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_NOTURNABLE), 1);

	a.setStat(IE.IE_NOTURNABLE, 1);
	reg.getOpcodeDesc(297).fn(null, a, fx({ Opcode: 297, Parameter2: 0 }), {});
	assert.equal(a.getStat(IE.IE_NOTURNABLE), 0, "STAT_SET clears it");
});

test("CountEffects normalises a literal -1 to the 0xffffffff wildcard (FX-16, EffectQueue.cpp:2211)", () => {
	const a = actor();
	a.fxqueue.effects.push(a.fxqueue.createEffect(251, 0, 1, 0));
	a.fxqueue.effects.push(a.fxqueue.createEffect(251, 0, 3, 0));

	// the C++ call `CountEffects(ref, -1, -1)` passes two ieDword -1s, i.e. "any"
	assert.equal(a.fxqueue.countEffects(251, -1, -1), 2, "both rows are counted");
	assert.equal(a.fxqueue.countEffects(251, 0xffffffff, 0xffffffff), 2);
	assert.equal(a.fxqueue.countEffects(251, 0, 1), 1, "a real Parameter1 still filters");
	assert.equal(a.fxqueue.countEffects(251, 0, 9), 0);
});

test("op 251's purge loop actually runs now that CountEffects counts (FX-16)", () => {
	const reg = setup();
	const a = actor();
	a.fxqueue.effects.push(a.fxqueue.createEffect(251, 0, 1, 0));
	const removed = [];
	a.fxqueue.removeAllEffectsWithParam = (op, param) => removed.push([op, param]);
	a.spellbook = { getSpellInfoSize: () => 2 };

	reg.getOpcodeDesc(251).fn(null, a, fx({ Opcode: 251, Resource: "SONG", Parameter2: 1 }), {});
	assert.deepEqual(removed, [[251, 0]], "the non-current song slot is removed");
});
