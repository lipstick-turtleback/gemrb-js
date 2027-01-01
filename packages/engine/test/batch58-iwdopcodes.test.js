// Batch 58 IWDOpcodes stage 1 (round 434): fx_draw_upon_holy_might (84),
// fx_ironskins (da), fx_cold_damage (ea), fx_crushing_damage (ed) — the
// IWD-specific effect opcodes riding the Actor state/stat/damage engine.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ieVarsMap } from "@gemrb-js/formats/core/ie_types.js";

import {
	buildIwdOpcodes,
	DAMAGE,
	FX_DURATION,
	FX_RESULT,
	IE,
	OpcodeParams,
	OpcodeRegistry,
	PI,
} from "../src/index.js";

const mkTarget = () => {
	const stats = { [IE.IE_STR]: 10, [IE.IE_CON]: 10, [IE.IE_DEX]: 10, [IE.IE_STONESKINS]: 0 };
	const bases = {};
	return {
		stats,
		spellStates: new Set(),
		icons: [],
		damageArgs: null,
		getStat(s) {
			return stats[s] ?? 0;
		},
		setStat(s, v) {
			stats[s] = v;
		},
		getBase(s) {
			return bases[s] ?? 0;
		},
		setBase(s, v) {
			bases[s] = v;
		},
		stateGet(mod) {
			return stats[IE.IE_STATE_ID] & mod;
		},
		stateSet(mod) {
			stats[IE.IE_STATE_ID] |= mod;
		},
		setSpellState(ss) {
			if (this.spellStates.has(ss)) return true;
			this.spellStates.add(ss);
			return false;
		},
		addPortraitIcon(i) {
			this.icons.push(i);
		},
		damage(...args) {
			this.damageArgs = args;
		},
	};
};
// GemRB binds opcode numbers in Globals::Init from effects.ids (EffectQueue.cpp:
// 65–123); the descriptor table itself starts with opcode == -1.
const registry = new OpcodeRegistry();
registry.registerOpcodes(buildIwdOpcodes());
registry.init({
	132: "DrawUponHolyMight",
	218: "IronSkins",
	234: "ColdDamage",
	237: "CrushingDamage",
});
const getDesc = (name) => registry.findEffect(name);

test("IWD opcode registration (IWDOpcodes.cpp)", () => {
	assert.equal(getDesc("DrawUponHolyMight").opcode, 0x84);
	assert.equal(getDesc("IronSkins").opcode, 0xda);
	assert.equal(getDesc("ColdDamage").opcode, 0xea);
	assert.equal(getDesc("CrushingDamage").opcode, 0xed);
});

test("fx_draw_upon_holy_might adds STR/CON/DEX (IWDOpcodes.cpp:416–424)", () => {
	const t = mkTarget();
	const res = getDesc("DrawUponHolyMight").fn(null, t, { Parameter1: 2 });
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(t.getStat(IE.IE_STR), 12);
	assert.equal(t.getStat(IE.IE_CON), 12);
	assert.equal(t.getStat(IE.IE_DEX), 12);
	assert.equal(getDesc("DrawUponHolyMight").fn(null, t, { Parameter1: 2 }), FX_RESULT.NOT_APPLIED);
});

test("fx_ironskins ironskins branch (IWDOpcodes.cpp:440–448)", () => {
	const t = mkTarget();
	const res = getDesc("IronSkins").fn(null, t, { Parameter1: 5, Parameter2: 1 });
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(t.getStat(IE.IE_STONESKINS), 5);
	assert.ok(t.spellStates.has(OpcodeParams.SS_IRONSKIN));
	assert.ok(t.icons.includes(PI.IRONSKIN));
});

test("fx_ironskins stoneskins branch (IWDOpcodes.cpp:451–464)", () => {
	const t = mkTarget();
	const fx = { Parameter1: 0, Parameter2: 0, FirstApply: true, CasterLevel: 20, Parameter3: 0 };
	const res = getDesc("IronSkins").fn(null, t, fx);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(fx.Parameter3, 150, "CasterLevel*10 capped at 150");
	assert.ok(t.spellStates.has(OpcodeParams.SS_STONESKIN));
	assert.ok(t.icons.includes(PI.STONESKIN_IWD));
});

test("fx_cold_damage / fx_crushing_damage (IWDOpcodes.cpp:483–531)", () => {
	const t = mkTarget();
	const owner = {};
	const fx = { Parameter1: 7, IsVariable: 0, SavingThrowType: 0 };
	assert.equal(getDesc("ColdDamage").fn(owner, t, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(t.damageArgs[0], 7);
	assert.equal(t.damageArgs[1], DAMAGE.DAMAGE_COLD);
	assert.equal(getDesc("CrushingDamage").fn(owner, t, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(t.damageArgs[1], DAMAGE.DAMAGE_CRUSHING);
});

// ── stage 2: vampiric_touch / chill_touch / chill_touch_panic ──────────────

const mkCombatant = (hp = 20) => {
	const bases = { [IE.IE_HITPOINTS]: hp };
	return {
		bases,
		damageReturn: 5,
		getBase(s) {
			return bases[s] ?? 0;
		},
		setBase(s, v) {
			bases[s] = v;
		},
		damage() {
			return this.damageReturn;
		},
	};
};

test("fx_vampiric_touch transfers damage to healing (IWDOpcodes.cpp:561–589)", () => {
	const owner = mkCombatant(20);
	const target = mkCombatant(30);
	const res = getDesc("VampiricTouch").fn(owner, target, { Parameter1: 5, Parameter2: 0 });
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(owner.getBase(IE.IE_HITPOINTS), 25, "owner heals the damage");
	// self-target → not applied
	assert.equal(
		getDesc("VampiricTouch").fn(owner, owner, { Parameter1: 5, Parameter2: 0 }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(
		getDesc("VampiricTouch").fn(null, target, { Parameter1: 5, Parameter2: 0 }),
		FX_RESULT.NOT_APPLIED,
	);
});

test("fx_chill_touch panics undead (IWDOpcodes.cpp:489–496)", () => {
	const t = mkTarget();
	t.stats[IE.IE_GENERAL] = IE.GEN_UNDEAD;
	let panicked = false;
	t.panic = () => (panicked = true);
	getDesc("ChillTouch").fn({}, t, { Parameter1: 3, IsVariable: 0, SavingThrowType: 0 });
	assert.equal(panicked, true);
	assert.equal(t.damageArgs[1], DAMAGE.DAMAGE_COLD);
});

test("fx_chill_touch_panic state branches (IWDOpcodes.cpp:498–516)", () => {
	const t = mkTarget();
	t.baseState = 0;
	t.baseStateSet = (m) => (t.baseState |= m);
	const fx = { Parameter2: 1, TimingMode: FX_DURATION.INSTANT_PERMANENT };
	assert.equal(getDesc("ChillTouchPanic").fn(null, t, fx), FX_RESULT.PERMANENT);
	assert.ok(t.baseState & IE.STATE_HELPLESS);
	assert.ok(t.baseState & IE.STATE_STUNNED);
	const t2 = mkTarget();
	t2.stats[IE.IE_STATE_ID] = 0;
	getDesc("ChillTouchPanic").fn(null, t2, { Parameter2: 0, TimingMode: 0 });
	assert.ok(t2.stateGet(IE.STATE_PANIC), "timed → panic state");
});

// ── stage 3: recitation / recitation_bad (HandleSaveBoni) ──────────────────

const mkRecTarget = () => {
	const stats = { [IE.IE_SAVEFORTITUDE]: 10, [IE.IE_SAVEVSBREATH]: 10 };
	const bases = { [IE.IE_SAVEFORTITUDE]: 10 };
	return {
		stats,
		bases,
		spellStates: new Set(),
		extstate: 0,
		toHit: null,
		getStat: (s) => stats[s] ?? 0,
		setStat: (s, v) => (stats[s] = v),
		getBase: (s) => bases[s] ?? 0,
		setBase: (s, v) => (bases[s] = v),
		setSpellState(ss) {
			if (this.spellStates.has(ss)) return true;
			this.spellStates.add(ss);
			return false;
		},
		extstateSet(m) {
			this.extstate |= m;
		},
		ToHit: {
			HandleFxBonus(mod, perm) {
				this.args = [mod, perm];
			},
		},
	};
};

test("fx_recitation good/bad + save boni (IWDOpcodes.cpp:759–778)", () => {
	const t = mkRecTarget();
	const res = getDesc("Recitation").fn(null, t, { Parameter2: 0, TimingMode: 0 });
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(t.spellStates.has(OpcodeParams.SS_GOODRECIT));
	assert.ok(t.extstate & IE.EXTSTATE_RECITATION);
	assert.deepEqual(t.ToHit.args, [2, false]);
	assert.equal(t.getStat(IE.IE_SAVEFORTITUDE), 12, "non-reverse → +2");
	assert.equal(
		getDesc("Recitation").fn(null, t, { Parameter2: 0, TimingMode: 0 }),
		FX_RESULT.NOT_APPLIED,
	);
});

test("fx_recitation_bad applies -2 (IWDOpcodes.cpp:780–789)", () => {
	const t = mkRecTarget();
	const res = getDesc("RecitationBad").fn(null, t, { TimingMode: FX_DURATION.INSTANT_PERMANENT });
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(t.extstate & IE.EXTSTATE_REC_BAD);
	// HELD-IWD-1: the record stays, so even a permanent one leaves the base alone
	assert.deepEqual(t.ToHit.args, [-2, false]);
	assert.equal(t.getStat(IE.IE_SAVEFORTITUDE), 8);
	assert.equal(t.getBase(IE.IE_SAVEFORTITUDE), 10);
});

// ── stage 4: remove_effects / fade_rgb ──────────────────────────────────────

test("fx_remove_effects timing branches (IWDOpcodes.cpp:843–860)", () => {
	const calls = [];
	const t = { fxqueue: { removeAllEffects: (res, timing) => calls.push([res, timing]) } };
	getDesc("RemoveEffects").fn(null, t, { Resource: "SPIN", Parameter2: 1 });
	assert.deepEqual(calls[0], ["SPIN", FX_DURATION.INSTANT_WHILE_EQUIPPED]);
	getDesc("RemoveEffects").fn(null, t, { Resource: "SPIN", Parameter2: 2 });
	assert.deepEqual(calls[1], ["SPIN", FX_DURATION.INSTANT_LIMITED]);
	getDesc("RemoveEffects").fn(null, t, { Resource: "SPIN", Parameter2: 0 });
	assert.deepEqual(calls[2], ["SPIN", undefined]);
});

test("fx_fade_rgb color mod (IWDOpcodes.cpp:467–474)", () => {
	let mod = null;
	const t = { setColorMod: (...args) => (mod = args) };
	const res = getDesc("Color:FadeRGB").fn(null, t, { Parameter1: 0xff0000ff, Parameter2: 5 << 16 });
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(mod[0], 0xff);
	assert.equal(mod[2], 5, "speed from Parameter2 high byte");
	assert.equal(mod[4], 5);
});

// ── stage 5: lich_touch ─────────────────────────────────────────────────────

test("fx_lich_touch undead immunity + hold conversion (IWDOpcodes.cpp:791–807)", () => {
	const t = mkTarget();
	t.stats[IE.IE_GENERAL] = IE.GEN_UNDEAD;
	assert.equal(getDesc("LichTouch").fn({}, t, {}), FX_RESULT.NOT_APPLIED, "undead immune");
	const t2 = mkTarget();
	t2.stats[IE.IE_GENERAL] = 0;
	let dmg = null;
	t2.damage = (d, type) => (dmg = [d, type]);
	let prepared = null;
	const fx = {
		DiceThrown: 2,
		DiceSides: 6,
		Parameter1: 30,
		IsVariable: 0,
		SavingThrowType: 0,
		prepareDuration: (time) => (prepared = time),
	};
	const descs = buildIwdOpcodes({
		roll: (d, s) => d * s,
		resolveEffect: () => 175,
		getGameTime: () => 100,
	});
	const res = descs.find((d) => d.name === "LichTouch").fn({}, t2, fx);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.deepEqual(dmg, [12, DAMAGE.DAMAGE_COLD]);
	assert.equal(fx.Opcode, 175, "converted to hold");
	assert.equal(fx.Duration, 30);
	assert.equal(fx.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(prepared, 100);
});

// ── stage 6: blinding_orb ───────────────────────────────────────────────────

test("fx_blinding_orb save halves damage, fail blinds (IWDOpcodes.cpp:812–841)", () => {
	const mk = (save) => {
		const t = mkTarget();
		t.stats[IE.IE_GENERAL] = 0;
		t.dmg = null;
		t.damage = (d, type) => (t.dmg = [d, type]);
		t.getSavingThrow = () => save;
		return t;
	};
	const descs = buildIwdOpcodes({ resolveEffect: () => 74, roll: () => 4, getGameTime: () => 50 });
	const blinding = descs.find((d) => d.name === "BlindingOrb");
	// saved → half damage, not applied
	const t1 = mk(true);
	assert.equal(
		blinding.fn({}, t1, { Parameter1: 10, IsVariable: 0, SavingThrowType: 0 }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(t1.dmg, [5, DAMAGE.DAMAGE_FIRE]);
	// failed → full damage + blind
	const t2 = mk(false);
	const fx = { Parameter1: 10, IsVariable: 0, SavingThrowType: 0, prepareDuration: () => {} };
	assert.equal(blinding.fn({}, t2, fx), FX_RESULT.APPLIED);
	assert.deepEqual(t2.dmg, [10, DAMAGE.DAMAGE_FIRE]);
	assert.equal(fx.Opcode, 74);
	assert.equal(fx.Duration, 4);
	// undead doubles damage
	const t3 = mk(true);
	t3.stats[IE.IE_GENERAL] = IE.GEN_UNDEAD;
	blinding.fn({}, t3, { Parameter1: 10, IsVariable: 0, SavingThrowType: 0 });
	assert.equal(t3.dmg[0], 10, "undead 20 halved to 10");
});

// ── stage 7: ac_vs_damage_type ──────────────────────────────────────────────

test("fx_ac_vs_damage_type_modifier_iwd2 branches (IWDOpcodes.cpp:371–404)", () => {
	const calls = [];
	const t = {
		AC: {
			HandleFxBonus: (mod, perm) => calls.push(["fx", mod, perm]),
			SetArmorBonus: (b) => calls.push(["armor", b]),
			SetDeflectionBonus: (b) => calls.push(["deflection", b]),
			SetShieldBonus: (b) => calls.push(["shield", b]),
		},
		getStat: () => 0,
		setStat: (s, v) => (t.stats[s] = v),
		stats: {},
	};
	const ac = getDesc("ACVsDamageTypeModifierIWD2");
	assert.equal(
		ac.fn(null, t, { Parameter1: 2, Parameter2: 0, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
		FX_RESULT.PERMANENT,
	);
	assert.deepEqual(calls[0], ["fx", 2, true]);
	ac.fn(null, t, { Parameter1: 3, Parameter2: 1 });
	assert.deepEqual(calls[1], ["armor", 3]);
	ac.fn(null, t, { Parameter1: 4, Parameter2: 4, TimingMode: 0 }); // crushing → stat mod
	assert.equal(t.stats[IE.IE_ACCRUSHINGMOD], 4);
});

// ── stage 8: animate_dead / summon_monster2 ─────────────────────────────────

test("fx_animate_dead summon gates (IWDOpcodes.cpp:596–622)", () => {
	const summoned = [];
	const descs = buildIwdOpcodes({
		getResRefFrom2DA: (name) => [name, "hit", "areahit"],
		createUnsummonEffect: () => ({ unsummon: true }),
		summonCreature: (monster, areahit) => summoned.push([monster, areahit]),
	});
	const ad = descs.find((d) => d.name === "AnimateDead");
	assert.equal(ad.fn({}, null, {}), FX_RESULT.NOT_APPLIED, "no target");
	assert.equal(ad.fn({}, { getCurrentArea: () => null }, {}), FX_RESULT.APPLIED, "no area");
	const target = { getCurrentArea: () => ({}) };
	assert.equal(
		ad.fn({}, target, { Parameter2: 0, Parameter1: 1, Pos: { x: 0, y: 0 } }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(summoned[0], ["ADEAD", "areahit"]);
});

test("fx_summon_monster2 uses the 2da table (IWDOpcodes.cpp:662–679)", () => {
	const summoned = [];
	const descs = buildIwdOpcodes({
		getResRefFrom2DA: (name) => [name, "hit", "areahit"],
		createUnsummonEffect: () => ({}),
		summonCreature: (monster) => summoned.push(monster),
	});
	const sm = descs.find((d) => d.name === "SummonMonster2");
	sm.fn({}, {}, { Parameter2: 2, Parameter1: 1, Pos: { x: 0, y: 0 } });
	assert.equal(summoned[0], "SSHADOW");
	sm.fn({}, {}, { Parameter2: 99, Parameter1: 1, Pos: { x: 0, y: 0 } });
	assert.equal(summoned[1], "SLIZARD", "out-of-range resets to 0");
});

// ── stage 9: iwd_monster_summoning / summon_shadow_monster ──────────────────

test("fx_iwd_monster_summoning + fx_summon_shadow_monster (IWDOpcodes.cpp:535–756)", () => {
	const summoned = [];
	const descs = buildIwdOpcodes({
		getResRefFrom2DA: (name) => [name, "hit", "areahit"],
		createUnsummonEffect: () => ({}),
		summonCreature: (monster) => summoned.push(monster),
	});
	descs
		.find((d) => d.name === "IWDMonsterSummoning")
		.fn({}, {}, { Parameter2: 10, Parameter1: 1, Pos: { x: 0, y: 0 } });
	assert.equal(summoned[0], "GINSECT");
	descs
		.find((d) => d.name === "SummonShadowMonster")
		.fn({}, {}, { Parameter2: 2, Parameter1: 1, Pos: { x: 0, y: 0 } });
	assert.equal(summoned[1], "SHADES");
	descs
		.find((d) => d.name === "SummonShadowMonster")
		.fn({}, {}, { Parameter2: 99, Parameter1: 1, Pos: { x: 0, y: 0 } });
	assert.equal(summoned[2], "SMONSTE", "out-of-range resets to 0");
});

// ── stage 10: burning_blood / burning_blood2 ────────────────────────────────

test("fx_burning_blood fire/ice + berserk (IWDOpcodes.cpp:681–699)", () => {
	const t = mkTarget();
	t.stats[IE.IE_STATE_ID] = 0;
	t.dmg = null;
	t.damage = (d, type) => (t.dmg = [d, type]);
	const bb = getDesc("BurningBlood");
	assert.equal(
		bb.fn({}, t, { Parameter1: 5, Parameter2: 0, IsVariable: 0, SavingThrowType: 0 }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(t.dmg, [5, DAMAGE.DAMAGE_FIRE]);
	assert.equal(t.getStat(IE.IE_CHECKFORBERSERK), 1);
	bb.fn({}, t, { Parameter1: 5, Parameter2: 1, IsVariable: 0, SavingThrowType: 0 });
	assert.equal(t.dmg[1], DAMAGE.DAMAGE_COLD, "Parameter2=1 → ice");
	t.stats[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(bb.fn({}, t, { Parameter1: 5, Parameter2: 0 }), FX_RESULT.NOT_APPLIED);
});

test("fx_burning_blood2 counter + timing (IWDOpcodes.cpp:701–729)", () => {
	const t = mkTarget();
	t.stats[IE.IE_STATE_ID] = 0;
	t.dmg = null;
	t.damage = (d) => (t.dmg = d);
	const descs = buildIwdOpcodes({ getGameTime: () => 6, roundSec: () => 6, roll: (d, s) => d * s });
	const bb2 = descs.find((d) => d.name === "BurningBlood2");
	const fx = {
		Parameter1: 2,
		Parameter2: 0,
		DiceThrown: 1,
		DiceSides: 4,
		IsVariable: 0,
		SavingThrowType: 0,
	};
	assert.equal(bb2.fn({}, t, fx), FX_RESULT.APPLIED);
	assert.equal(fx.Parameter1, 1, "counter decremented");
	assert.equal(t.dmg, 4);
	// off-tick → applied without damage
	assert.equal(bb2.fn({}, t, { ...fx, Parameter1: 1 }), FX_RESULT.APPLIED);
});

// ── stage 11: salamander_aura ───────────────────────────────────────────────

test("fx_salamander_aura area damage + resistance (IWDOpcodes.cpp:862–914)", () => {
	const applied = [];
	const near = { Pos: { x: 5, y: 0 }, getSafeStat: () => 0 };
	const immune = { Pos: { x: 5, y: 0 }, getSafeStat: () => 100 };
	const far = { Pos: { x: 500, y: 0 }, getSafeStat: () => 0 };
	const t = mkTarget();
	t.stats[IE.IE_STATE_ID] = 0;
	t.Pos = { x: 0, y: 0 };
	t.getCurrentArea = () => ({ getActorCount: () => 3, getActor: (i) => [near, immune, far][i] });
	const descs = buildIwdOpcodes({
		getGameTime: () => 6,
		roundSec: () => 6,
		createEffect: (name, p1, p2) => ({ name, p1, p2 }),
		applyEffect: (_fx, victim) => applied.push(victim),
	});
	const sa = descs.find((d) => d.name === "SalamanderAura");
	const fx = {
		Parameter4: 0,
		Parameter2: 0,
		Parameter1: 3,
		Power: 1,
		DiceThrown: 1,
		DiceSides: 6,
		Resource: "R",
	};
	assert.equal(sa.fn({}, t, fx), FX_RESULT.APPLIED);
	assert.equal(applied.length, 1, "only near non-immune victim");
	assert.equal(applied[0], near);
	assert.equal(fx.Parameter4, 6, "last-tick recorded");
});

// ── stage 12: umberhulk_gaze / zombielord_aura ──────────────────────────────

test("fx_umberhulk_gaze confusion + protection (IWDOpcodes.cpp:916–959)", () => {
	const applied = [];
	const victim = { Pos: { x: 5, y: 0 } };
	const t = mkTarget();
	t.stats[IE.IE_STATE_ID] = 0;
	t.Pos = { x: 0, y: 0 };
	t.getCurrentArea = () => ({ getActorCount: () => 1, getActor: () => victim });
	const descs = buildIwdOpcodes({
		getGameTime: () => 6,
		roundSec: () => 6,
		createEffectCopy: (_fx, name) => ({ name }),
		applyEffect: (fx) => applied.push(fx.name),
	});
	const fx = { Parameter1: 30, SourceRef: "src" };
	assert.equal(descs.find((d) => d.name === "UmberHulkGaze").fn({}, t, fx), FX_RESULT.APPLIED);
	assert.deepEqual(applied, ["State:Confused", "Protection:Spell2"]);
	assert.equal(fx.TimingMode, FX_DURATION.AFTER_EXPIRES);
});

test("fx_zombielord_aura eye-of-mind dispel (IWDOpcodes.cpp:961–1009)", () => {
	const removed = [];
	const t = mkTarget();
	t.stats[IE.IE_STATE_ID] = 0;
	t.stats[IE.IE_EXTSTATE_ID] = IE.EXTSTATE_EYE_MIND;
	t.fxqueue = { removeAllEffects: (name) => removed.push(name) };
	t.spellbook = { removeSpell: (s) => removed.push(s) };
	t.setBaseBit = () => {};
	const descs = buildIwdOpcodes({});
	assert.equal(descs.find((d) => d.name === "ZombieLordAura").fn({}, t, {}), FX_RESULT.ABORT);
	assert.ok(removed.some((what) => what.name === "EyeOfTheMind"));
	assert.ok(removed.includes("spin126"), "EYE_MIND spell removed");
});

// ── stage 13: avatar_removal / seven eyes ───────────────────────────────────

test("fx_avatar_removal sets the base stat (IWDOpcodes.cpp:1080–1085)", () => {
	const t = mkTarget();
	assert.equal(getDesc("AvatarRemoval").fn(null, t, {}), FX_RESULT.NOT_APPLIED);
	assert.equal(t.getBase(IE.IE_AVATARREMOVAL), 1);
	// core->config.UseAsLibrary is a bool every reader tests as a value (r2060).
	const descs = buildIwdOpcodes({ useAsLibrary: true });
	assert.equal(
		descs.find((d) => d.name === "AvatarRemoval").fn(null, mkTarget(), {}),
		FX_RESULT.APPLIED,
	);
});

test("fx_remove_seven_eyes removes all 7 spells (IWDOpcodes.cpp:1349–1361)", () => {
	const removed = [];
	let bit = null;
	const t = {
		spellbook: { removeSpell: (s) => removed.push(s) },
		setBaseBit: (_stat, v, set) => (bit = [v, set]),
	};
	assert.equal(getDesc("RemoveSevenEyes").fn(null, t, {}), FX_RESULT.NOT_APPLIED);
	assert.equal(removed.length, 7);
	assert.deepEqual(bit, [IE.EXTSTATE_SEVEN_EYES, false]);
});

test("eye handlers set state + learn spell (IWDOpcodes.cpp:1258–1347)", () => {
	const learned = [];
	let bit = null;
	const t = {
		setSpellState: () => false,
		setBaseBit: (_stat, v, set) => (bit = [v, set]),
		learnSpell: (s, mode) => learned.push([s, mode]),
	};
	const descs = buildIwdOpcodes({});
	assert.equal(
		descs.find((d) => d.name === "EyeOfTheMind").fn(null, t, { FirstApply: true }),
		FX_RESULT.APPLIED,
	);
	assert.deepEqual(bit, [IE.EXTSTATE_EYE_MIND, true]);
	assert.deepEqual(learned[0], ["spin126", 8]);
	// already-set spell state → applied without re-learning
	const t2 = { setSpellState: () => true, setBaseBit: () => {}, learnSpell: () => {} };
	assert.equal(
		descs.find((d) => d.name === "EyeOfStone").fn(null, t2, { FirstApply: true }),
		FX_RESULT.APPLIED,
	);
});

// ── stage 14: IWD2 skill modifiers ──────────────────────────────────────────

test("IWD2 skill modifiers — STAT_MOD(IE_DIPLOMACY) (IWDOpcodes.cpp:1985) and its siblings (1943–2006) — call the port's newStat seam", () => {
	const calls = [];
	const t = { newStat: (stat, mod, type) => calls.push([stat, mod, type]) };
	const cases = [
		["UseMagicDeviceModifier", IE.IE_MAGICDEVICE],
		["AnimalEmpathyModifier", IE.IE_ANIMALS],
		["BluffModifier", IE.IE_BLUFF],
		["ConcentrationModifier", IE.IE_CONCENTRATION],
		["DiplomacyModifier", IE.IE_DIPLOMACY],
		["IntimidateModifier", IE.IE_INTIMIDATE],
		["SearchModifier", IE.IE_SEARCH],
		["SpellcraftModifier", IE.IE_SPELLCRAFT],
	];
	for (const [name, stat] of cases) {
		assert.equal(getDesc(name).fn(null, t, { Parameter1: 5, Parameter2: 1 }), FX_RESULT.APPLIED);
		assert.deepEqual(calls[calls.length - 1], [stat, 5, 1]);
	}
});

// ── stage 15: suppress_hp / hopelessness / nausea / enfeeblement ────────────

test("fx_suppress_hp + fx_hopelessness (IWDOpcodes.cpp:1726–2029)", () => {
	let ext = null;
	const t = { setSpellState: () => false, extstateSet: (m) => (ext = m) };
	assert.equal(getDesc("SuppressHP").fn(null, t, {}), FX_RESULT.APPLIED);
	assert.equal(ext, IE.EXTSTATE_NO_HP);
	const icons = [];
	let state = 0;
	const t2 = {
		hasSpellState: (ss) => ss === OpcodeParams.SS_BLOODRAGE,
		setSpellState: () => false,
		addPortraitIcon: (i) => icons.push(i),
		stateSet: (m) => (state |= m),
	};
	assert.equal(getDesc("Hopelessness").fn(null, t2, {}), FX_RESULT.NOT_APPLIED, "bloodrage immune");
	t2.hasSpellState = () => false;
	assert.equal(getDesc("Hopelessness").fn(null, t2, {}), FX_RESULT.APPLIED);
	assert.equal(state, IE.STATE_HELPLESS);
	assert.ok(icons.includes(PI.HOPELESS));
});

test("fx_nausea helpless-once + sleep, fx_enfeeblement STR drain (IWDOpcodes.cpp:2076–2105)", () => {
	const applied = [];
	let state = 0;
	const t = {
		setSpellState: () => false,
		addPortraitIcon: () => {},
		stateSet: (m) => (state |= m),
	};
	const descs = buildIwdOpcodes({
		createEffect: (name) => ({ name }),
		applyEffect: (fx) => applied.push(fx.name),
	});
	const fx = { Parameter3: 0, Parameter1: 5, Power: 1, TimingMode: 0 };
	assert.equal(descs.find((d) => d.name === "Nausea").fn({}, t, fx), FX_RESULT.APPLIED);
	assert.deepEqual(applied, ["State:Helpless"]);
	assert.equal(fx.Parameter3, 1);
	assert.equal(state, IE.STATE_HELPLESS | IE.STATE_SLEEP);
	const t2 = mkTarget();
	assert.equal(getDesc("Enfeeblement").fn(null, t2, {}), FX_RESULT.APPLIED);
	assert.equal(t2.getStat(IE.IE_STR), -5, "10 - 15");
});

// ── stage 16: fireshield / death_ward / barkskin / free_action ──────────────

test("fx_fireshield fire/ice + payload, fx_death_ward (IWDOpcodes.cpp:2107–2140)", () => {
	const overlays = [];
	const applied = [];
	const t = {
		setSpellState: () => false,
		addPortraitIcon: () => {},
		setOverlay: (o) => overlays.push(o),
	};
	const descs = buildIwdOpcodes({
		createEffect: (name, p1, p2) => ({ name, Parameter1: p1, Parameter2: p2 }),
		applyEffect: (fx) => applied.push(fx),
	});
	const fx = { Parameter2: 0, FirstApply: true, Duration: 50, Source: "s", Resource: "r" };
	assert.equal(descs.find((d) => d.name === "FireShield").fn(null, t, fx), FX_RESULT.APPLIED);
	assert.deepEqual(
		applied.map((e) => e.name),
		["CastSpellOnCondition"],
	);
	// :2118 — COND_GOTHIT (0); the port passed the undefined `PI.COND_GOTHIT` (CHU-87).
	assert.equal(applied[0].Parameter2, 0);
	assert.equal(overlays.length, 1);
	const t2 = { setSpellState: () => false, addPortraitIcon: () => {} };
	assert.equal(getDesc("DeathWard").fn(null, t2, {}), FX_RESULT.APPLIED);
});

test("fx_barkskin level-scaled AC, fx_free_action (IWDOpcodes.cpp:2221–2279)", () => {
	const ac = [];
	const t = {
		setSpellState: () => false,
		AC: { HandleFxBonus: (b, p) => ac.push([b, p]) },
		addPortraitIcon: () => {},
		setGradient: () => {},
	};
	const descs = buildIwdOpcodes({ hasFeature: () => true });
	descs.find((d) => d.name === "BarkSkin").fn(null, t, { CasterLevel: 1, TimingMode: 0 });
	assert.deepEqual(ac[0], [3, false]);
	descs
		.find((d) => d.name === "BarkSkin")
		.fn(null, { ...t, setSpellState: () => false }, { CasterLevel: 8, TimingMode: 0 });
	assert.equal(ac[1][0], 4);
	descs
		.find((d) => d.name === "BarkSkin")
		.fn(null, { ...t, setSpellState: () => false }, { CasterLevel: 13, TimingMode: 0 });
	assert.equal(ac[2][0], 5);
	let mod = null;
	const t2 = {
		setSpellState: () => false,
		addPortraitIcon: () => {},
		setColorMod: (...a) => (mod = a),
	};
	assert.equal(descs.find((d) => d.name === "FreeAction2").fn(null, t2, {}), FX_RESULT.APPLIED);
	assert.equal(mod[2], 30, "colormod speed");
});

// ── stage 17: holy_power / righteous_wrath / slippery_mind ──────────────────

test("fx_holy_power damage bonus, fx_righteous_wrath (IWDOpcodes.cpp:2157–2188)", () => {
	const t = mkTarget();
	assert.equal(getDesc("HolyPower").fn(null, t, {}), FX_RESULT.APPLIED);
	assert.equal(t.getStat(IE.IE_DAMAGEBONUS), 4);
	const t2 = { setSpellState: () => false, addPortraitIcon: () => {}, setColorMod: () => {} };
	const descs = buildIwdOpcodes({ hasFeature: () => true });
	assert.equal(
		descs.find((d) => d.name === "RighteousWrath").fn(null, t2, { Parameter2: 0 }),
		FX_RESULT.APPLIED,
	);
	assert.equal(
		descs
			.find((d) => d.name === "RighteousWrath")
			.fn(null, { ...t2, setSpellState: () => false }, { Parameter2: 1 }),
		FX_RESULT.APPLIED,
	);
});

test("fx_slippery_mind dispels charm (IWDOpcodes.cpp:2547–2552)", () => {
	const removed = [];
	const t = { fxqueue: { removeAllEffects: (name) => removed.push(name) } };
	assert.equal(getDesc("SlipperyMind").fn(null, t, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(removed, ["Charm"]);
});

// ── stage 18: bane / lower_resistance / smite_evil ──────────────────────────

test("fx_bane tohit/morale penalty (IWDOpcodes.cpp:2687–2704)", () => {
	const removed = [];
	const tohit = [];
	const t = mkTarget();
	t.fxqueue = { removeAllEffects: (n) => removed.push(n) };
	t.ToHit = { HandleFxBonus: (b, p) => tohit.push([b, p]) };
	assert.equal(
		getDesc("Bane").fn(null, t, { Parameter1: 2, FirstApply: true, TimingMode: 0 }),
		FX_RESULT.APPLIED,
	);
	assert.deepEqual(removed, ["BlessNonCumulative"]);
	assert.deepEqual(tohit[0], [-2, false]);
	assert.equal(t.getStat(IE.IE_MORALEBREAK), -2);
});

test("fx_lower_resistance modes (IWDOpcodes.cpp:2647–2685)", () => {
	const t = mkTarget();
	t.stats[IE.IE_RESISTMAGIC] = 60;
	// mode 0: caster level * 2 capped at 50
	assert.equal(
		getDesc("LowerResistance").fn(null, t, { Parameter2: 0, CasterLevel: 30 }),
		FX_RESULT.APPLIED,
	);
	assert.equal(t.getStat(IE.IE_RESISTMAGIC), 10, "60 - 50");
	// mode 2: non-cumulative, second apply is a no-op
	const t2 = mkTarget();
	t2.stats[IE.IE_RESISTMAGIC] = 60;
	getDesc("LowerResistance").fn(null, t2, { Parameter2: 2, Parameter1: 15 });
	assert.equal(t2.getStat(IE.IE_RESISTMAGIC), 45);
	getDesc("LowerResistance").fn(null, t2, { Parameter2: 2, Parameter1: 15 });
	assert.equal(t2.getStat(IE.IE_RESISTMAGIC), 45, "spell state blocks re-apply");
});

test("fx_smite_evil CHR tohit + paladin damage (IWDOpcodes.cpp:2554–2565)", () => {
	const tohit = [];
	const t = mkTarget();
	t.getAbilityBonus = () => 3;
	t.getPaladinLevel = () => 5;
	t.ToHit = { HandleFxBonus: (b) => tohit.push(b) };
	assert.equal(getDesc("SmiteEvil").fn(null, t, { TimingMode: 0 }), FX_RESULT.APPLIED);
	assert.deepEqual(tohit, [3]);
	assert.equal(t.getStat(IE.IE_DAMAGEBONUS), 5);
});

// ── stage 19: unconsciousness / bleeding_wounds ─────────────────────────────

test("fx_unconsciousness helpless/sleep (IWDOpcodes.cpp:2281–2294)", () => {
	let state = 0;
	const states = [];
	const t = {
		stateSet: (m) => (state |= m),
		setSpellState: (ss) => states.push(ss),
		addPortraitIcon: () => {},
	};
	assert.equal(getDesc("Unconsciousness").fn(null, t, { Parameter2: 1 }), FX_RESULT.APPLIED);
	assert.equal(state, IE.STATE_HELPLESS | IE.STATE_SLEEP);
	assert.ok(states.includes(OpcodeParams.SS_NOAWAKE));
});

test("fx_bleeding_wounds periodic poison (IWDOpcodes.cpp:2390–2421)", () => {
	const dmg = [];
	const t = { damage: (d, type) => dmg.push([d, type]), addPortraitIcon: () => {} };
	const descs = buildIwdOpcodes({
		getGameTime: () => 90,
		roundSec: () => 6,
		defaultTicksPerSec: 15,
	});
	const bw = descs.find((d) => d.name === "BleedingWounds");
	// mode 0: per round (6*15=90), GameTime 90 % 90 == 0 → damage
	assert.equal(
		bw.fn({}, t, { Parameter1: 3, Parameter2: 0, IsVariable: 0, SavingThrowType: 0 }),
		FX_RESULT.APPLIED,
	);
	assert.deepEqual(dmg[0], [3, DAMAGE.DAMAGE_POISON]);
	// mode 2: 1 hp each Parameter1 seconds (2*15=30), 90 % 30 == 0 → 1 damage
	bw.fn({}, t, { Parameter1: 2, Parameter2: 2, IsVariable: 0, SavingThrowType: 0 });
	assert.deepEqual(dmg[1], [1, DAMAGE.DAMAGE_POISON]);
	// off-tick → no damage
	const descs2 = buildIwdOpcodes({
		getGameTime: () => 91,
		roundSec: () => 6,
		defaultTicksPerSec: 15,
	});
	const before = dmg.length;
	descs2
		.find((d) => d.name === "BleedingWounds")
		.fn({}, t, { Parameter1: 3, Parameter2: 0, IsVariable: 0, SavingThrowType: 0 });
	assert.equal(dmg.length, before, "off-tick no damage");
});

// ── stage 20: cutscene / protection_from_evil / armor_of_faith ──────────────

test("fx_cutscene sets GEM_ACTIVE (IWDOpcodes.cpp:1810), in fx_cutscene (:1801–1807)", () => {
	const game = { locals: new ieVarsMap() };
	const descs = buildIwdOpcodes({ getGame: () => game });
	assert.equal(descs.find((d) => d.name === "CutScene").fn(null, null, {}), FX_RESULT.NOT_APPLIED);
	assert.equal(game.locals.find("GEM_ACTIVE")?.value, 1, "where scripts look for it");
});

test("fx_protection_from_evil +2 saves/AC — SetDeflectionBonus (IWDOpcodes.cpp:2041)", () => {
	const defl = [];
	const t = mkTarget();
	t.AC = { SetDeflectionBonus: (b, m) => defl.push([b, m]) };
	assert.equal(getDesc("ProtectionFromEvil").fn(null, t, { TimingMode: 0 }), FX_RESULT.APPLIED);
	assert.deepEqual(defl[0], [2, 0]);
});

test("fx_armor_of_faith all-type resistance (IWDOpcodes.cpp:2031–2063)", () => {
	const t = mkTarget();
	assert.equal(getDesc("ArmorOfFaith").fn(null, t, { Parameter1: 0 }), FX_RESULT.APPLIED);
	assert.equal(t.getStat(IE.IE_RESISTFIRE), 1, "Parameter1 defaults to 1");
	assert.equal(t.getStat(IE.IE_RESISTSLASHING), 1);
	assert.equal(t.getStat(IE.IE_MAGICDAMAGERESISTANCE), 1);
	const t2 = mkTarget();
	getDesc("ArmorOfFaith").fn(null, t2, { Parameter1: 5 });
	assert.equal(t2.getStat(IE.IE_RESISTCOLD), 5);
});
