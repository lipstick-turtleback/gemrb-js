// r1517 — fx_overlay (PSTOpcodes.cpp:745–1018, opcode 0xc9 "Overlay"). PST's catch-all shield/buff
// opcode: Parameter2 selects the spell, the first apply rewrites the timing and copies a whole stack
// of component effects, then the handler attaches the spell's VVC cell and replays per-mode
// bookkeeping every tick (stone-skin counter, damage reflection to the last hitter, the
// guardian-mantle immunity bit, duplication, the antimagic shell's second VVC).
//
// The recording target below stands in for Actor: every seam the handler reaches is a spy, so the
// assertions read as the effect stack upstream writes.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { FX_RESIST } from "@gemrb-js/formats/core/Effect.js";
import { buildPstOpcodes, FX_DURATION, FX_RESULT, IE } from "../src/index.js";

const desc = (ctx = {}) => buildPstOpcodes(ctx).find((d) => d.name === "Overlay");

const makeCtx = (over = {}) => {
	const rec = { created: [], applied: [], sounds: [] };
	const ctx = {
		defaultTicksPerSec: 15,
		getGameTime: () => 100,
		getGame: () => ({ gameTime: 100 }),
		roll: (d, _s, adj) => (adj | 0) + d,
		getSpellAbilityDie: () => 6,
		hourSec: 300,
		createEffect: (name, p1, p2, timingMode) => ({
			name,
			Parameter1: p1,
			Parameter2: p2,
			TimingMode: timingMode,
		}),
		createEffectCopy: (fx, name, p1, p2) => {
			const e = { name, Parameter1: p1, Parameter2: p2, SourceRef: fx.SourceRef };
			rec.created.push(e);
			return e;
		},
		applyEffect: (effect) => rec.applied.push(effect),
		playSound: (res) => rec.sounds.push(res),
		getScriptedAnimation: () => null,
		...over,
	};
	return { ctx, rec };
};

const makeTarget = (over = {}) => {
	const rec = {
		copies: [],
		statSets: [],
		states: [],
		vvc: [],
		removedProjectiles: [],
		pulseLookups: [],
	};
	const target = {
		objects: { LastHitter: 0 },
		LastDamage: 0,
		LastDamageType: 0,
		stats: {},
		applyEffectCopy: (fx, ref, _owner, p1, p2) => rec.copies.push({ ref, p1, p2 }),
		fxqueue: {
			removeAllEffectsWithProjectile: (p) => rec.removedProjectiles.push(p),
			hasEffectWithSource: (ref, src) => {
				rec.pulseLookups.push({ ref, src });
				return null;
			},
		},
		hasVVCCell: () => rec.vvc.length > 0,
		getVVCCells: () => rec.vvc.filter((c) => c.resource === fxResource),
		addVVCell: (cell) => rec.vvc.push(cell),
		setStat: (s, v) => rec.statSets.push({ stat: s, value: v }),
		stateSet: (s) => rec.states.push(s),
		getStat: (s) => target.stats[s] ?? 0,
		getCurrentArea: () => null,
		getMatchingTrigger: () => null,
		...over,
	};
	return { target, rec };
};
let fxResource = "";

const mkFx = (over = {}) => {
	const fx = {
		FirstApply: 0,
		Parameter2: 0,
		Parameter3: 0,
		Projectile: 0,
		Duration: 0,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		CasterLevel: 10,
		Power: 5,
		Source: 7,
		SourceRef: "SPSHIELD",
		Resource: "SPSHIELD",
		SavingThrowBonus: 0,
		...over,
	};
	fxResource = fx.Resource;
	return fx;
};

// A cell list the handler can iterate; `active` starts false so activation is observable.
const withCell = (resource = "SPSHIELD") => [{ resource, active: false }];

test("r1517: Overlay is registered like upstream (0xc9, no flags)", () => {
	const d = desc();
	assert.ok(d, "Overlay must be registered");
	assert.equal(d.opcode, -1); // seeded -1 upstream; 0xc9 from effects.ids at init
	assert.equal(d.flags, 0); // EffectDesc("Overlay", fx_overlay, 0, -1)
});

test("r1517: no target, and no VVC cell, both mean NOT_APPLIED", () => {
	const { ctx } = makeCtx();
	assert.equal(desc(ctx).fn(null, null, mkFx()), FX_RESULT.NOT_APPLIED);

	const { target } = makeTarget();
	assert.equal(desc(ctx).fn(null, target, mkFx({ FirstApply: 1 })), FX_RESULT.NOT_APPLIED);
});

test("r1517: mode 1 (shield) converts the timing and copies the six save/AC effects", () => {
	const { ctx } = makeCtx();
	const { target, rec } = makeTarget();
	rec.vvc = withCell();
	const fx = mkFx({ FirstApply: 1, Parameter2: 1 });

	const result = desc(ctx).fn(null, target, fx);

	// ConvertTiming: seconds -> ticks at defaultTicksPerSec, and the mode becomes INSTANT_LIMITED.
	assert.equal(fx.Duration, 25 * 10 * 15);
	assert.equal(fx.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.deepEqual(
		rec.copies.map((c) => [c.ref, c.p1, c.p2]),
		[
			["ACVsDamageTypeModifier", 3, 16],
			["SaveVsBreathModifier", 1, 0],
			["SaveVsDeathModifier", 1, 0],
			["SaveVsPolyModifier", 1, 0],
			["SaveVsSpellsModifier", 1, 0],
			["SaveVsWandsModifier", 1, 0],
		],
	);
	assert.equal(result, FX_RESULT.APPLIED);
	assert.equal(rec.vvc[0].active, true, "the cell is switched on");
});

test("r1517: ConvertTiming adds GameTime only for an absolute mode", () => {
	const { ctx } = makeCtx({ getGameTime: () => 100 });
	const absolute = makeTarget();
	absolute.rec.vvc = withCell();
	const fxAbs = mkFx({ FirstApply: 1, Parameter2: 4, TimingMode: FX_DURATION.ABSOLUTE });
	desc(ctx).fn(null, absolute.target, fxAbs);
	assert.equal(fxAbs.Duration, (50 + 5 * 10) * 15 + 100);

	const limited = makeTarget();
	limited.rec.vvc = withCell();
	const fxLim = mkFx({ FirstApply: 1, Parameter2: 4 });
	desc(ctx).fn(null, limited.target, fxLim);
	assert.equal(fxLim.Duration, (50 + 5 * 10) * 15);
});

test("r1517: mode 0 (cloak of warding) arms the stone-skin counter and flags the stat", () => {
	const { ctx } = makeCtx({ roll: (d, _s, adj) => (adj | 0) + d });
	const { target, rec } = makeTarget();
	rec.vvc = withCell();
	const fx = mkFx({ FirstApply: 1, Parameter2: 0 });
	desc(ctx).fn(null, target, fx);

	// RAND(3, 12) draws from the engine RNG (not ctx.roll), then adds the caster level.
	assert.ok(
		fx.Parameter3 >= 3 + 10 && fx.Parameter3 <= 12 + 10,
		`Parameter3 ${fx.Parameter3} must be RAND(3,12)+CL`,
	);
	assert.deepEqual(rec.statSets, [{ stat: IE.IE_STONESKINS, value: 1 }]);
});

test("r1517: mode 0 with no charges left returns NOT_APPLIED", () => {
	const { ctx } = makeCtx();
	const { target, rec } = makeTarget();
	rec.vvc = withCell();
	assert.equal(
		desc(ctx).fn(null, target, mkFx({ Parameter2: 0, Parameter3: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
});

test("r1517: mode 2 removes its own stacks, then reflects damage once per pending hit", () => {
	const { ctx, rec: crec } = makeCtx({ roll: (d, _s, adj) => (adj | 0) + d });
	const hitter = { getGlobalID: () => 42 };
	const { target, rec } = makeTarget();
	target.objects.LastHitter = 42;
	target.getCurrentArea = () => ({ getActorByGlobalID: () => hitter });
	target.getMatchingTrigger = () => ({ flags: 0 });
	target.Pos = { x: 0, y: 0 };
	hitter.Pos = { x: 1, y: 1 };
	rec.vvc = withCell();
	const fx = mkFx({ FirstApply: 1, Parameter2: 2, Projectile: 99 });

	const result = desc(ctx).fn(null, target, fx);

	// Upstream zeroes fx->Projectile for the call but still passes `tmp` (:782–785).
	assert.deepEqual(rec.removedProjectiles, [99]);
	assert.equal(fx.Projectile, 99, "the projectile is restored");
	assert.equal(fx.Parameter3, 0xffffffff, "unlimited charges");
	// The trailing switch runs on the first apply too, so a pending hit is already reflected.
	assert.equal(crec.applied.length, 1);
	assert.equal(crec.applied[0].name, "Damage");
	// ctx.roll here is the `(d, s, adj) => d + adj` stub, so Roll(2,6,0) yields 2.
	assert.equal(crec.applied[0].Parameter1, 2);
	assert.equal(result, FX_RESULT.APPLIED);
});

test("r1517: mode 3 (pain mirror) reflects LastDamage and stops at zero charges", () => {
	const { ctx, rec: crec } = makeCtx();
	const hitter = { getGlobalID: () => 42, Pos: { x: 0, y: 0 } };
	const { target, rec } = makeTarget();
	target.objects.LastHitter = 42;
	target.LastDamage = 7;
	target.LastDamageType = 4;
	target.Pos = { x: 0, y: 0 };
	target.getCurrentArea = () => ({ getActorByGlobalID: () => hitter });
	target.getMatchingTrigger = () => ({ flags: 0 });
	rec.vvc = withCell();
	const fx = mkFx({ Parameter2: 3, Parameter3: 1 });

	const result = desc(ctx).fn(null, target, fx);

	assert.equal(crec.applied.length, 1);
	assert.equal(crec.applied[0].name, "Damage");
	assert.equal(crec.applied[0].Parameter1, 7);
	assert.equal(crec.applied[0].Parameter2, 4 << 16);
	assert.equal(fx.Parameter3, 0, "the single charge is spent");
	assert.equal(result, FX_RESULT.NOT_APPLIED, "an exhausted mirror terminates the effect");
});

test("r1517: modes 4 and 6 set the guardian immunity bit and the duplication state", () => {
	const { ctx } = makeCtx();
	const four = makeTarget();
	four.rec.vvc = withCell();
	desc(ctx).fn(null, four.target, mkFx({ Parameter2: 4 }));
	// STAT_BIT_OR writes through newStat; the fake target records the stat it was asked for.
	assert.ok(four.rec.statSets.length > 0 || four.target.stats[IE.IE_IMMUNITY] === 0x80000000);

	const six = makeTarget();
	six.rec.vvc = withCell();
	desc(ctx).fn(null, six.target, mkFx({ Parameter2: 6 }));
	assert.deepEqual(six.rec.states, [IE.STATE_EE_DUPL]);
});

test("r1517: mode 7 (armor) fixes the permanent AC effect by hand", () => {
	const { ctx, rec: crec } = makeCtx();
	const { target, rec } = makeTarget();
	rec.vvc = withCell();
	desc(ctx).fn(null, target, mkFx({ FirstApply: 1, Parameter2: 7 }));

	// PSTOpcodes.cpp:806 uses fx_colorchange_ref = Color:SetRGBGlobal (r1702 P0-1)
	assert.deepEqual(rec.copies, [{ ref: "Color:SetRGBGlobal", p1: 0x825a2800, p2: 0xffffffff }]);
	assert.equal(crec.applied.length, 1);
	const ac = crec.applied[0];
	assert.equal(ac.name, "ACVsDamageTypeModifier");
	assert.equal(ac.Parameter1, 6);
	assert.equal(ac.Parameter2, 16);
	assert.equal(ac.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(ac.Duration, 0xffff);
	assert.equal(ac.Resistance, FX_RESIST.NO_RESIST_CAN_DISPEL);
	assert.equal(ac.Parameter3, 8 + 10);
});

test("r1517: mode 8 (antimagic shell) applies the dispel/miscast/protection stack", () => {
	const { ctx, rec: crec } = makeCtx();
	const { target, rec } = makeTarget();
	rec.vvc = withCell();
	desc(ctx).fn(null, target, mkFx({ FirstApply: 1, Parameter2: 8 }));

	assert.equal(crec.applied[0].name, "DispelEffects");
	assert.equal(crec.applied[0].Power, 10);
	const refs = rec.copies.map((c) => [c.ref, c.p1, c.p2]);
	assert.deepEqual(refs.slice(0, 2), [
		["MiscastMagicModifier", 100, 0],
		["MiscastMagicModifier", 100, 1],
	]);
	assert.deepEqual(
		refs.slice(2, 11).map((c) => c[1]),
		[1, 2, 3, 4, 5, 6, 7, 8, 9],
	);
	assert.ok(refs.slice(2, 11).every((c) => c[0] === "Protection:SpellLevel"));
	assert.deepEqual(refs[11], ["MagicDamageResistanceModifier", 100, 0]);
	assert.deepEqual(refs[12], ["SetStatus", 1, IE.STATE_ANTIMAGIC]);
});

test("r1517: mode 17 (strength) clamps to the limit and retimes the pulse effect", () => {
	const { ctx, rec: crec } = makeCtx({ roll: () => 3 });
	const pulse = { TimingMode: FX_DURATION.INSTANT_LIMITED, Duration: 0 };
	const { target, rec } = makeTarget();
	target.stats[IE.IE_STR] = 10;
	target.fxqueue.hasEffectWithSource = (ref, src) => {
		rec.pulseLookups.push({ ref, src });
		return pulse;
	};
	rec.vvc = withCell();
	// duration is the strength limit (minus one) for the eff-v1 strength spells.
	const fx = mkFx({
		FirstApply: 1,
		Parameter2: 17,
		Duration: 22,
		SavingThrowBonus: 4,
		Projectile: 227,
	});

	desc(ctx).fn(null, target, fx);

	// STR 10 + Roll 3 stays under the limit (Duration-1 = 21), so the bonus passes through.
	// PSTOpcodes.cpp:926 looks the pulse up by fx_colorpulse_ref = Color:PulseRGBGlobal
	assert.deepEqual(rec.pulseLookups, [{ ref: "Color:PulseRGBGlobal", src: "SPSHIELD" }]);
	// Upstream sets ABSOLUTE first, which makes ConvertTiming bake GameTime in, and ConvertTiming
	// then overwrites the mode with INSTANT_LIMITED (:920–923 + :735–743).
	assert.equal(pulse.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(pulse.Duration, 5 * 10 * 15 + 100);
	// variant 4 (improved strength) clears the other two strength projectiles, then its own.
	// The variant clears the two sibling strength projectiles, then this effect's own (tmp, :936–941).
	assert.deepEqual(rec.removedProjectiles, [222, 286, 227]);
	assert.equal(fx.Duration, 5 * 10);
	assert.deepEqual(rec.copies, [{ ref: "StrengthModifier", p1: 3, p2: 0 }]);
	assert.equal(crec.applied.length, 0);

	// Above the limit the bonus is clamped to the excess: STR 20 + 3 = 23 -> 23 - 21 = 2.
	const clamped = makeTarget();
	clamped.target.stats[IE.IE_STR] = 20;
	clamped.rec.vvc = withCell();
	const clampFx = mkFx({ FirstApply: 1, Parameter2: 17, Duration: 22, SavingThrowBonus: 4 });
	desc(makeCtx({ roll: () => 3 }).ctx).fn(null, clamped.target, clampFx);
	assert.deepEqual(clamped.rec.copies, [{ ref: "StrengthModifier", p1: 2, p2: 0 }]);
});

test("r1517: the VVC cell is attached once and then reactivated, never re-created", () => {
	let loads = 0;
	const cell = {
		resource: "SPSHIELD",
		active: false,
		setBlend() {},
		playOnce() {},
		setEffectOwned() {},
		detachTwin: () => null,
	};
	const sca = { ...cell, setDefaultDuration() {} };
	const { ctx } = makeCtx({
		getScriptedAnimation: () => {
			loads++;
			return sca;
		},
	});
	const { target, rec } = makeTarget();
	const fx = mkFx({ FirstApply: 1, Parameter2: 4 });

	desc(ctx).fn(null, target, fx);
	assert.equal(loads, 1);
	assert.equal(rec.vvc.length, 1);

	// Second tick: the cell already exists, so nothing is loaded again and it stays active.
	fx.FirstApply = 0;
	desc(ctx).fn(null, target, fx);
	assert.equal(loads, 1, "HasVVCCell prevents a reload");
	assert.equal(rec.vvc[0].active, true);
});
