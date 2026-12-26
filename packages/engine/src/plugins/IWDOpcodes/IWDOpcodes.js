// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/IWDOpcodes/IWDOpcodes.cpp
// Purpose: IWDOpcodes implementation for resource or engine plugin behavior.
// Readiness: 99% (partial)
// Priority: wave 3
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { FX_DURATION, FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef, isStar } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
// Faithful 1:1 port of GemRB plugins/IWDOpcodes/IWDOpcodes.cpp (round 434, wave 3, extended
// since): every active EffectDesc row is registered (113/113, 0 missing — wave-14 census §4.1),
// e.g. fx_draw_upon_holy_might (84), fx_ironskins (da), fx_cold_damage (ea), fx_crushing_damage
// (ed). They ride the Actor state/stat/damage engine + the OpcodeRegistry dispatch, following
// the FXOpcodes pattern.
//
// The EffectFunction signature is (Owner, target, fx) → FX_RESULT; global reads arrive via the
// ctx captured by buildIwdOpcodes. The file's other declared functions (the helper limb) are
// what the ledger's 113/224 partial figure counts.
import { personalDistance, withinPersonalRange } from "../../core/Core.js";
import { GUIColors } from "../../core/DisplayMessage.js";
import {
	BASE_ADD,
	BASE_SET,
	BASE_SUB,
	FX_RESULT,
	STAT_ADD,
	STAT_BIT_OR,
	STAT_GET,
	STAT_MOD,
	STAT_SET,
	STAT_SUB,
} from "../../core/EffectQueue.js";
import { SevenEyes } from "../../core/GameData.js";
import { idAlignment } from "../../core/GameScript/StatTriggerLinks.js";
import { getTokenDictionary } from "../../core/Interface.js"; // core->GetTokenDictionary (Interface.cpp:2016–2019)
import { EFFECT_FLAGS, makeEffectDesc } from "../../core/OpcodeRegistry.js";
import { Actor, MOD_TYPE, PanicMode } from "../../core/Scriptable/Actor.js";
import { ModalFeat } from "../../core/Scriptable/PCStatStruct.js";
import {
	IF,
	TEF_PROCESSED_EFFECTS,
	TRIGGER,
	TriggerEntry,
} from "../../core/Scriptable/Scriptable.js";
import { IE_IWD2_SPELL_INNATE, LS_MEMO } from "../../core/Spellbook.js";
import { DAMAGE } from "../../includes/damages.js";
import { Feat } from "../../includes/ie_feats.js";
import { OpcodeParams, PI } from "../../includes/opcode_params.js";
import { OV } from "../../includes/overlays.js";
import { HCStrings } from "../../includes/strrefs.js";

/** HandleBonus (FXOpcodes.cpp:876–890) — the save-throw/bonus-stat helper. */
function handleBonus(target, stat, mod, timingMode, ctx) {
	const reverse = ctx.hasFeature(GFFlags.REVERSE_TOHIT);
	if (timingMode === FX_DURATION.INSTANT_PERMANENT) {
		if (reverse) BASE_SUB(target, stat, mod);
		else BASE_ADD(target, stat, mod);
		return;
	}
	if (reverse) STAT_SUB(target, stat, mod);
	else STAT_ADD(target, stat, mod);
}

/** HandleSaveBoni (IWDOpcodes.cpp:362–370) — bonus to all saves (iwd2 + 2ed). */
function handleSaveBoni(target, value, mode, ctx) {
	handleBonus(target, IE.IE_SAVEFORTITUDE, value, mode, ctx);
	handleBonus(target, IE.IE_SAVEREFLEX, value, mode, ctx);
	handleBonus(target, IE.IE_SAVEWILL, value, mode, ctx);
	// make it compatible with 2nd edition.
	handleBonus(target, IE.IE_SAVEVSBREATH, value, mode, ctx);
	handleBonus(target, IE.IE_SAVEVSSPELL, value, mode, ctx);
}

/** fx_recitation (IWDOpcodes.cpp:750–769). */
function fx_recitation(_owner, target, fx, ctx) {
	let value;
	if (fx.Parameter2) {
		if (target.setSpellState(OpcodeParams.SS_BADRECIT)) return FX_RESULT.NOT_APPLIED;
		target.extstateSet(IE.EXTSTATE_REC_BAD);
		value = -2;
	} else {
		if (target.setSpellState(OpcodeParams.SS_GOODRECIT)) return FX_RESULT.NOT_APPLIED;
		target.extstateSet(IE.EXTSTATE_RECITATION);
		value = 2;
	}
	target.ToHit.HandleFxBonus(value, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	handleSaveBoni(target, value, fx.TimingMode, ctx);
	return FX_RESULT.APPLIED;
}

/** fx_recitation_bad (IWDOpcodes.cpp:771–780). */
function fx_recitation_bad(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_BADRECIT)) return FX_RESULT.NOT_APPLIED;
	target.extstateSet(IE.EXTSTATE_REC_BAD);
	target.ToHit.HandleFxBonus(-2, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	handleSaveBoni(target, -2, fx.TimingMode, ctx);
	return FX_RESULT.APPLIED;
}

/** fx_draw_upon_holy_might (IWDOpcodes.cpp:416–425) — iwd2. */
function fx_draw_upon_holy_might(_owner, target, fx) {
	if (target.setSpellState(OpcodeParams.SS_HOLYMIGHT)) return FX_RESULT.NOT_APPLIED;
	STAT_ADD(target, IE.IE_STR, fx.Parameter1);
	STAT_ADD(target, IE.IE_CON, fx.Parameter1);
	STAT_ADD(target, IE.IE_DEX, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

/** fx_ironskins (IWDOpcodes.cpp:430–459) — ironskins / stoneskins (iwd2). */
function fx_ironskins(_owner, target, fx) {
	if (fx.Parameter2) {
		// ironskins
		const tmp = STAT_GET(target, IE.IE_STONESKINS);
		if (fx.Parameter1 > tmp) STAT_SET(target, IE.IE_STONESKINS, fx.Parameter1);
		target.setSpellState(OpcodeParams.SS_IRONSKIN);
		target.addPortraitIcon(PI.IRONSKIN);
		return FX_RESULT.APPLIED;
	}
	// stoneskins (iwd2)
	if (fx.FirstApply) {
		let tmp = fx.CasterLevel * 10;
		if (tmp > 150) tmp = 150;
		fx.Parameter3 = tmp;
	}
	if (!fx.Parameter3) return FX_RESULT.NOT_APPLIED;
	if (target.setSpellState(OpcodeParams.SS_STONESKIN)) return FX_RESULT.NOT_APPLIED;
	target.setGradient?.(14);
	target.addPortraitIcon(PI.STONESKIN_IWD);
	return FX_RESULT.APPLIED;
}

/** fx_cold_damage (IWDOpcodes.cpp:474–478). */
function fx_cold_damage(owner, target, fx) {
	target.damage(
		fx.Parameter1,
		DAMAGE.DAMAGE_COLD,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_crushing_damage (IWDOpcodes.cpp:518–522). */
function fx_crushing_damage(owner, target, fx) {
	target.damage(
		fx.Parameter1,
		DAMAGE.DAMAGE_CRUSHING,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_vampiric_touch (IWDOpcodes.cpp:552–582) — damage donor, heal receiver. */
function fx_vampiric_touch(owner, target, fx) {
	if (!owner || owner === target) return FX_RESULT.NOT_APPLIED;
	let receiver;
	let donor;
	if (fx.Parameter2 === 0) {
		receiver = owner;
		donor = target;
	} else if (fx.Parameter2 === 1) {
		receiver = target;
		donor = owner;
	} else {
		return FX_RESULT.NOT_APPLIED;
	}
	const damage = donor.damage(
		fx.Parameter1,
		DAMAGE.DAMAGE_MAGIC,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	receiver.setBase(IE.IE_HITPOINTS, receiver.getBase(IE.IE_HITPOINTS) + damage);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_chill_touch (IWDOpcodes.cpp:485–492) — cold damage + undead panic. */
function fx_chill_touch(owner, target, fx) {
	target.damage(
		fx.Parameter1,
		DAMAGE.DAMAGE_COLD,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	if (target.getStat(IE.IE_GENERAL) === IE.GEN_UNDEAD) {
		target.panic?.(owner, 1 /* PanicMode::RunAway */);
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_chill_touch_panic (IWDOpcodes.cpp:496–515) — iwd2 helpless/stun or panic. */
function fx_chill_touch_panic(_owner, target, fx, ctx) {
	const state = fx.Parameter2 ? IE.STATE_HELPLESS | IE.STATE_STUNNED : IE.STATE_PANIC;
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.baseStateSet(state);
	else target.stateSet(state);
	if (ctx.hasFeature?.(GFFlags.ENHANCED_EFFECTS)) target.addPortraitIcon(PI.PANIC);
	return FX_RESULT.PERMANENT;
}

/** fx_remove_effects (IWDOpcodes.cpp:834–851). */
function fx_remove_effects(_owner, target, fx) {
	switch (fx.Parameter2) {
		case 1:
			target.fxqueue.removeAllEffects(fx.Resource, FX_DURATION.INSTANT_WHILE_EQUIPPED);
			break;
		case 2:
			target.fxqueue.removeAllEffects(fx.Resource, FX_DURATION.INSTANT_LIMITED);
			break;
		default:
			target.fxqueue.removeAllEffects(fx.Resource);
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_fade_rgb (IWDOpcodes.cpp:462–471). */
function fx_fade_rgb(_owner, target, fx) {
	const speed = (fx.Parameter2 >> 16) & 0xff;
	target.setColorMod(0xff, RGBModifier.ADD, speed, Color.fromBGRA(fx.Parameter1), speed);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_lich_touch (IWDOpcodes.cpp:784–799) — cold dice damage + hold conversion. */
function fx_lich_touch(owner, target, fx, ctx) {
	if (target.getStat(IE.IE_GENERAL) === IE.GEN_UNDEAD) return FX_RESULT.NOT_APPLIED;
	const damage = ctx.roll(fx.DiceThrown, fx.DiceSides, 0); // DICE_ROLL(0)
	target.damage(
		damage,
		DAMAGE.DAMAGE_COLD,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	// convert to hold creature.
	fx.Opcode = ctx.resolveEffect("State:Hold");
	fx.Duration = fx.Parameter1;
	fx.TimingMode = FX_DURATION.INSTANT_LIMITED;
	fx.prepareDuration?.(ctx.getGameTime?.());
	return FX_RESULT.APPLIED;
}

/** fx_blinding_orb (IWDOpcodes.cpp:803–831) — fire damage + blind on failed save. */
function fx_blinding_orb(owner, target, fx, ctx) {
	let damage = fx.Parameter1;
	// IWDOpcodes.cpp:806–810 — `damage` is an `ieDword`, so the undead doubling wraps at
	// 2^32 before the save's `damage / 2` (both unsigned). A raw JS `*=` kept 64-bit
	// precision, and 0xFFFFFFFB doubled then halved reached Damage() as 4294967291 where
	// the oracle passes 2147483643 (CBT14-1, r2104).
	if (target.getStat(IE.IE_GENERAL) === IE.GEN_UNDEAD) damage = Math.imul(damage, 2) >>> 0;
	// check saving throw (fortitude for EE, spell otherwise).
	const st = ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)
		? target.getSavingThrow(2, 0, fx)
		: target.getSavingThrow(0, 0, fx);
	if (st) {
		target.damage(
			Math.floor(damage / 2),
			DAMAGE.DAMAGE_FIRE,
			owner,
			MOD_TYPE.ADDITIVE,
			fx.IsVariable,
			fx.SavingThrowType,
		);
		return FX_RESULT.NOT_APPLIED;
	}
	target.damage(
		damage,
		DAMAGE.DAMAGE_FIRE,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	// convert effect to a blind effect.
	fx.Opcode = ctx.resolveEffect("State:Blind");
	fx.Duration = ctx.roll(1, 6, 0);
	fx.TimingMode = FX_DURATION.INSTANT_LIMITED;
	fx.prepareDuration?.(ctx.getGameTime());
	return FX_RESULT.APPLIED;
}

/** fx_ac_vs_damage_type_modifier_iwd2 (IWDOpcodes.cpp:374–410) — AC by type. */
function fx_ac_vs_damage_type_modifier_iwd2(_owner, target, fx, ctx) {
	const type = fx.Parameter2; // a bitmask, but handled as discrete cases
	switch (type) {
		case 0: // generic
			target.AC.HandleFxBonus(fx.Parameter1, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
			break;
		case 1: // armor
			target.AC.SetArmorBonus(fx.Parameter1, 0);
			break;
		case 2: // deflection
			target.AC.SetDeflectionBonus(fx.Parameter1, 0);
			break;
		case 3: // shield
			target.AC.SetShieldBonus(fx.Parameter1, 0);
			break;
		case 4: // crushing
			handleBonus(target, IE.IE_ACCRUSHINGMOD, fx.Parameter1, fx.TimingMode, ctx);
			break;
		case 5: // piercing
			handleBonus(target, IE.IE_ACPIERCINGMOD, fx.Parameter1, fx.TimingMode, ctx);
			break;
		case 6: // slashing
			handleBonus(target, IE.IE_ACSLASHINGMOD, fx.Parameter1, fx.TimingMode, ctx);
			break;
		case 7: // missile
			handleBonus(target, IE.IE_ACMISSILEMOD, fx.Parameter1, fx.TimingMode, ctx);
			break;
	}
	return FX_RESULT.PERMANENT;
}

// Summoning 2da tables (IWDOpcodes.cpp:584–651).
const IWD_AD = 2;

const animate_dead_2da = ["ADEAD", "ADEADL"];

const IWD_SM2 = 11;

const summon_monster_2da = [
	"SLIZARD",
	"STROLLS",
	"SSHADOW",
	"ISTALKE",
	"CFELEMW",
	"CEELEMW",
	"CWELEMW",
	"CFELEMP",
	"CEELEMP",
	"CWELEMP",
	"CEELEMM",
];

const IWD_MSC = 13;

const iwd_monster_2da = [
	"MSUMMO1",
	"MSUMMO2",
	"MSUMMO3",
	"MSUMMO4",
	"MSUMMO5",
	"MSUMMO6",
	"MSUMMO7",
	"ASUMMO1",
	"ASUMMO2",
	"ASUMMO3",
	"GINSECT",
	"CDOOM",
	"MSUMMOM",
];

const IWD_SSM = 3;

const summon_shadow_monster_2da = ["SMONSTE", "DSMONST", "SHADES"];

const EAM_SOURCEALLY = 0; // Interface.h:197

const EAM_SOURCEENEMY = 1; // Interface.h:198

const EAM_ENEMY = 2; // Interface.h:199

const EAM_ALLY = 3; // Interface.h:200

const EAM_DEFAULT = 5; // Interface.h:202

const eamods = [EAM_DEFAULT, EAM_SOURCEALLY, EAM_SOURCEENEMY]; // IWDOpcodes.cpp:1035

/** fx_animate_dead (IWDOpcodes.cpp:588–613). */
function fx_animate_dead(owner, target, fx, ctx) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if (!target.getCurrentArea()) return FX_RESULT.APPLIED;
	if (fx.Parameter2 >= IWD_AD) fx.Parameter2 = 0;
	const [monster, , areahit] = ctx.getResRefFrom2DA(animate_dead_2da[fx.Parameter2]);
	// the monster should appear near the effect position.
	const newfx = ctx.createUnsummonEffect(fx);
	ctx.summonCreature(monster, areahit, owner, target, fx.Pos, EAM_SOURCEALLY, fx.Parameter1, newfx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_summon_monster2 (IWDOpcodes.cpp:653–670). */
function fx_summon_monster2(owner, target, fx, ctx) {
	if (fx.Parameter2 >= IWD_SM2) fx.Parameter2 = 0;
	const [monster, , areahit] = ctx.getResRefFrom2DA(summon_monster_2da[fx.Parameter2]);
	const newfx = ctx.createUnsummonEffect(fx);
	ctx.summonCreature(monster, areahit, owner, target, fx.Pos, EAM_SOURCEALLY, fx.Parameter1, newfx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_iwd_monster_summoning (IWDOpcodes.cpp:532–549). */
function fx_iwd_monster_summoning(owner, target, fx, ctx) {
	if (fx.Parameter2 >= IWD_MSC) fx.Parameter2 = 0;
	const [monster, , areahit] = ctx.getResRefFrom2DA(iwd_monster_2da[fx.Parameter2]);
	const newfx = ctx.createUnsummonEffect(fx);
	ctx.summonCreature(monster, areahit, owner, target, fx.Pos, EAM_SOURCEALLY, fx.Parameter1, newfx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_summon_shadow_monster (IWDOpcodes.cpp:731–748). */
function fx_summon_shadow_monster(owner, target, fx, ctx) {
	if (fx.Parameter2 >= IWD_SSM) fx.Parameter2 = 0;
	const [monster, , areahit] = ctx.getResRefFrom2DA(summon_shadow_monster_2da[fx.Parameter2]);
	const newfx = ctx.createUnsummonEffect(fx);
	ctx.summonCreature(monster, areahit, owner, target, fx.Pos, EAM_SOURCEALLY, fx.Parameter1, newfx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_burning_blood (IWDOpcodes.cpp:673–693) — iwd fire/ice blood damage. */
function fx_burning_blood(owner, target, fx) {
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	const damage = fx.Parameter2 === 1 ? DAMAGE.DAMAGE_COLD : DAMAGE.DAMAGE_FIRE;
	target.damage(fx.Parameter1, damage, owner, MOD_TYPE.ADDITIVE, fx.IsVariable, fx.SavingThrowType);
	STAT_SET(target, IE.IE_CHECKFORBERSERK, 1);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_burning_blood2 (IWDOpcodes.cpp:695–724) — how/iwd2 counter-based. */
function fx_burning_blood2(owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	if (ctx.getGameTime() % ctx.roundSec()) return FX_RESULT.APPLIED;
	if (!fx.Parameter1) return FX_RESULT.NOT_APPLIED;
	fx.Parameter1--; // Parameter1 is a counter, not a damage modifier
	const damage = fx.Parameter2 === 1 ? DAMAGE.DAMAGE_COLD : DAMAGE.DAMAGE_FIRE;
	target.damage(
		ctx.roll(fx.DiceThrown, fx.DiceSides, 0),
		damage,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	STAT_SET(target, IE.IE_CHECKFORBERSERK, 1);
	return FX_RESULT.APPLIED;
}

/** fx_salamander_aura (IWDOpcodes.cpp:854–914) — periodic area damage aura. */
function fx_salamander_aura(owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	const time = ctx.getGameTime();
	if (fx.Parameter4 === time || time % ctx.roundSec()) return FX_RESULT.APPLIED;
	fx.Parameter4 = time;
	let damage;
	let mystat;
	switch (fx.Parameter2) {
		case 1:
			damage = DAMAGE.DAMAGE_COLD;
			mystat = IE.IE_RESISTCOLD;
			break;
		case 2:
			damage = DAMAGE.DAMAGE_ELECTRICITY;
			mystat = IE.IE_RESISTELECTRICITY;
			break;
		case 3:
			damage = DAMAGE.DAMAGE_ACID;
			mystat = IE.IE_RESISTACID;
			break;
		default:
			damage = DAMAGE.DAMAGE_FIRE;
			mystat = IE.IE_RESISTFIRE;
			break;
	}
	const area = target.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	let i = area.getActorCount(true);
	while (i--) {
		const victim = area.getActor(i, true);
		if (personalDistance(target, victim) > 20) continue;
		if (victim.getSafeStat(mystat) >= 100) continue; // 100% resistance immune
		const newfx = ctx.createEffect(
			"Damage",
			fx.Parameter1,
			damage << 16,
			FX_DURATION.INSTANT_PERMANENT,
		);
		newfx.Target = 2; // FX_TARGET_PRESET
		newfx.Power = fx.Power;
		newfx.DiceThrown = fx.DiceThrown;
		newfx.DiceSides = fx.DiceSides;
		newfx.Resource = fx.Resource;
		ctx.applyEffect(newfx, victim, owner);
	}
	return FX_RESULT.APPLIED;
}

/** fx_umberhulk_gaze (IWDOpcodes.cpp:920–972) — confusion gaze. */
function fx_umberhulk_gaze(owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	fx.TimingMode = FX_DURATION.AFTER_EXPIRES;
	fx.Duration = ctx.getGameTime() + ctx.roundSec();
	const area = target.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	let i = area.getActorCount(true);
	while (i--) {
		const victim = area.getActor(i, true);
		if (target === victim) continue;
		if (personalDistance(target, victim) > 300) continue;
		// golem/umber hulk/minotaur/blind are immune.
		if (ctx.checkIWDTargeting(owner, victim, 0, 17, fx)) continue;
		if (ctx.checkIWDTargeting(owner, victim, 0, 27, fx)) continue;
		if (ctx.checkIWDTargeting(owner, victim, 0, 29, fx)) continue;
		if (ctx.checkIWDTargeting(owner, victim, 0, 23, fx)) continue;
		const newfx1 = ctx.createEffectCopy(fx, "State:Confused", 0, 0);
		newfx1.TimingMode = FX_DURATION.INSTANT_LIMITED;
		newfx1.Duration = fx.Parameter1;
		const newfx2 = ctx.createEffectCopy(fx, "Protection:Spell2", 0, 0);
		newfx2.TimingMode = FX_DURATION.INSTANT_LIMITED;
		newfx2.Duration = fx.Parameter1;
		newfx2.Resource = fx.SourceRef;
		ctx.applyEffect(newfx1, victim, owner);
		ctx.applyEffect(newfx2, victim, owner);
	}
	return FX_RESULT.APPLIED;
}

/** fx_zombielord_aura (IWDOpcodes.cpp:976–1030) — fear aura, eye-of-mind dispel. */
function fx_zombielord_aura(owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	if (target.getStat(IE.IE_EXTSTATE_ID) & IE.EXTSTATE_EYE_MIND) {
		target.fxqueue.removeAllEffects("EyeOfTheMind");
		target.spellbook.removeSpell(SevenEyes[0]); // EYE_MIND
		target.setBaseBit(IE.IE_EXTSTATE_ID, IE.EXTSTATE_EYE_MIND, false);
		return FX_RESULT.ABORT;
	}
	fx.TimingMode = FX_DURATION.AFTER_EXPIRES;
	fx.Duration = ctx.getGameTime() + ctx.roundSec();
	const area = target.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	let i = area.getActorCount(true);
	while (i--) {
		const victim = area.getActor(i, true);
		if (target === victim) continue;
		if (personalDistance(target, victim) > 20) continue;
		if (ctx.checkIWDTargeting(owner, victim, 0, 27, fx)) continue; // golem
		if (ctx.checkIWDTargeting(owner, victim, 0, 1, fx)) continue; // undead
		const newfx1 = ctx.createEffectCopy(fx, "State:Panic", 0, 0);
		newfx1.TimingMode = FX_DURATION.INSTANT_LIMITED;
		newfx1.Duration = fx.Parameter1;
		const newfx2 = ctx.createEffectCopy(fx, "Protection:Spell2", 0, 0);
		newfx2.TimingMode = FX_DURATION.INSTANT_LIMITED;
		newfx2.Duration = fx.Parameter1;
		newfx2.Resource = fx.SourceRef;
		ctx.applyEffect(newfx1, victim, owner);
		ctx.applyEffect(newfx2, victim, owner);
	}
	return FX_RESULT.APPLIED;
}

/** fx_avatar_removal (IWDOpcodes.cpp:1071–1076). */
function fx_avatar_removal(_owner, target, _fx, ctx) {
	BASE_SET(target, IE.IE_AVATARREMOVAL, 1);
	if (ctx.useAsLibrary) return FX_RESULT.APPLIED; // IWDOpcodes.cpp:1074 — a bool, not a call
	return FX_RESULT.NOT_APPLIED;
}

/** fx_remove_seven_eyes (IWDOpcodes.cpp:1340–1352). */
function fx_remove_seven_eyes(_owner, target, _fx) {
	for (let i = 0; i < 7; i++) target.spellbook.removeSpell(SevenEyes[i]);
	target.setBaseBit(IE.IE_EXTSTATE_ID, IE.EXTSTATE_SEVEN_EYES, false);
	return FX_RESULT.NOT_APPLIED;
}

// The seven eye handlers are uniform (IWDOpcodes.cpp:1249–1338): set the spell
// state, set the ext-state bit, and learn the eye spell on first apply.
const eyeHandler = (spellState, extState, eyeIndex) => (_owner, target, fx) => {
	if (target.setSpellState(spellState)) return FX_RESULT.APPLIED;
	target.setBaseBit(IE.IE_EXTSTATE_ID, extState, true);
	if (fx.FirstApply) target.learnSpell(SevenEyes[eyeIndex], LS_MEMO);
	return FX_RESULT.APPLIED;
};

/** fx_eye_of_the_mind (IWDOpcodes.cpp:1249–1259) — ported from the upstream handler. */
const fx_eye_of_the_mind = eyeHandler(OpcodeParams.SS_EYEMIND, IE.EXTSTATE_EYE_MIND, 0);

/** fx_eye_of_the_sword (IWDOpcodes.cpp:1261–1271) — ported from the upstream handler. */
const fx_eye_of_the_sword = eyeHandler(OpcodeParams.SS_EYESWORD, IE.EXTSTATE_EYE_SWORD, 1);

/** fx_eye_of_the_mage (IWDOpcodes.cpp:1274–1284) — ported from the upstream handler. */
const fx_eye_of_the_mage = eyeHandler(OpcodeParams.SS_EYEMAGE, IE.EXTSTATE_EYE_MAGE, 2);

/** fx_eye_of_venom (IWDOpcodes.cpp:1287–1297) — ported from the upstream handler. */
const fx_eye_of_venom = eyeHandler(OpcodeParams.SS_EYEVENOM, IE.EXTSTATE_EYE_VENOM, 3);

/** fx_eye_of_the_spirit (IWDOpcodes.cpp:1300–1310) — ported from the upstream handler. */
const fx_eye_of_the_spirit = eyeHandler(OpcodeParams.SS_EYESPIRIT, IE.EXTSTATE_EYE_SPIRIT, 4);

/** fx_eye_of_fortitude (IWDOpcodes.cpp:1313–1323) — ported from the upstream handler. */
const fx_eye_of_fortitude = eyeHandler(OpcodeParams.SS_EYEFORTITUDE, IE.EXTSTATE_EYE_FORT, 5);

/** fx_eye_of_stone (IWDOpcodes.cpp:1326–1336) — ported from the upstream handler. */
const fx_eye_of_stone = eyeHandler(OpcodeParams.SS_EYESTONE, IE.EXTSTATE_EYE_STONE, 6);

// The IWD2 skill modifiers are eight separate upstream handlers
// (IWDOpcodes.cpp:1943–2006), each a five-line STAT_MOD body. Written out one by
// one, in upstream order, so every handler carries its own cite; the shared
// `skillHandler` factory this replaces cited a stale span (1149–1247) and hid
// the per-opcode identity from the depth census.
/** IWD2 UseMagicDevice — IWDOpcodes.cpp:1943–1948. */
function fx_use_magic_device_modifier(_owner, target, fx) {
	STAT_MOD(target, IE.IE_MAGICDEVICE, fx);
	return FX_RESULT.APPLIED;
}

/** IWD2 AnimalEmpathy (GemRB extension) — IWDOpcodes.cpp:1953–1958. */
function fx_animal_empathy_modifier(_owner, target, fx) {
	STAT_MOD(target, IE.IE_ANIMALS, fx);
	return FX_RESULT.APPLIED;
}

/** IWD2 Bluff (GemRB extension) — IWDOpcodes.cpp:1961–1966. */
function fx_bluff_modifier(_owner, target, fx) {
	STAT_MOD(target, IE.IE_BLUFF, fx);
	return FX_RESULT.APPLIED;
}

/** IWD2 Concentration (GemRB extension) — IWDOpcodes.cpp:1969–1974. */
function fx_concentration_modifier(_owner, target, fx) {
	STAT_MOD(target, IE.IE_CONCENTRATION, fx);
	return FX_RESULT.APPLIED;
}

/** IWD2 Diplomacy (GemRB extension) — IWDOpcodes.cpp:1977–1982. */
function fx_diplomacy_modifier(_owner, target, fx) {
	STAT_MOD(target, IE.IE_DIPLOMACY, fx);
	return FX_RESULT.APPLIED;
}

/** IWD2 Intimidate (GemRB extension) — IWDOpcodes.cpp:1985–1990. */
function fx_intimidate_modifier(_owner, target, fx) {
	STAT_MOD(target, IE.IE_INTIMIDATE, fx);
	return FX_RESULT.APPLIED;
}

/** IWD2 Search (GemRB extension) — IWDOpcodes.cpp:1993–1998. */
function fx_search_modifier(_owner, target, fx) {
	STAT_MOD(target, IE.IE_SEARCH, fx);
	return FX_RESULT.APPLIED;
}

/** IWD2 Spellcraft (GemRB extension) — IWDOpcodes.cpp:2001–2006. */
function fx_spellcraft_modifier(_owner, target, fx) {
	STAT_MOD(target, IE.IE_SPELLCRAFT, fx);
	return FX_RESULT.APPLIED;
}

/** fx_turn_undead2 (IWDOpcodes.cpp:1566–1642) — verified, unit-tested (r1590-iwdopcodes-turnundead.test.js). */
function fx_turn_undead2(owner, target, fx, ctx) {
	if (fx.FirstApply) ctx.playSound("ACT_06");
	target.setSpellState(OpcodeParams.SS_TURNED);
	if (fx.Parameter2 === 4) {
		const turner = ctx.getCasterObject?.();
		if (!(turner instanceof Actor)) {
			log(
				LogLevel.ERROR,
				"IwdOpcodes",
				"fx_turn_undead2: missing caster for {} on {}",
				fx.SourceRef,
				target.getName?.(),
			);
			return FX_RESULT.NOT_APPLIED;
		}
		const check = turner.luckyRoll(1, 20, 1) + turner.getAbilityBonus(IE.IE_CHR);
		const levelMod = check < 10 ? Math.trunc((check - 9) / 3) - 1 : Math.trunc((check - 10) / 3);
		const maxTurnableLevel = Math.max(
			0,
			Math.min(50, turner.getStat(IE.IE_TURNUNDEADLEVEL) + levelMod),
		);
		const levelSum = target.getStat(IE.IE_CLASSLEVELSUM);
		if (maxTurnableLevel < levelSum) {
			// IWDOpcodes.cpp:1583–1584 — `core->GetTokenDictionary()["RESOURCE"] = StringFromASCII(
			// fx->SourceRef)`: the *token* store `<RESOURCE>` expands from, not the GUI dictionary
			// (wave 19 W19-S4-06; the same law as W19-S4-03 in EffectQueue/FXOpcodes).
			getTokenDictionary().set("RESOURCE", String(fx.SourceRef ?? ""));
			ctx.displayConstantStringName(HCStrings.ResResisted, GUIColors.WHITE, target);
			return FX_RESULT.NOT_APPLIED;
		}
		fx.Parameter2 = idAlignment(turner, IE.AL_EVIL)
			? Number(fx.CasterLevel <= levelSum * 2)
			: Number(fx.CasterLevel <= levelSum * 2) + 2;
	}
	const turnedBy = () => {
		if (!owner) {
			log(
				LogLevel.ERROR,
				"IwdOpcodes",
				"fx_turn_undead2: missing owner for turnedby on {}",
				target.getName?.(),
			);
			return false;
		}
		target.addTrigger(new TriggerEntry(TRIGGER.turnedby, owner.getGlobalID()));
		return true;
	};
	switch (fx.Parameter2) {
		case 0:
			fx.Opcode = ctx.resolveEffect("ControlUndead");
			fx.Parameter2 = 4;
			ctx.displayStringName?.(ieStrRef.COMMANDED, GUIColors.WHITE, target); // IWDOpcodes.cpp:1604
			if (!turnedBy()) return FX_RESULT.NOT_APPLIED;
			break;
		case 1:
			target.setSpellState(OpcodeParams.SS_REBUKED);
			if (fx.FirstApply) {
				if (!turnedBy()) return FX_RESULT.NOT_APPLIED;
				ctx.displayStringName?.(ieStrRef.REBUKED, GUIColors.WHITE, target); // IWDOpcodes.cpp:1611
			}
			target.AC.HandleFxBonus(-2, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
			break;
		case 2:
			if (fx.FirstApply && !turnedBy()) return FX_RESULT.NOT_APPLIED;
			target.LastDamageType |= DAMAGE.DAMAGE_CHUNKING;
			target.die(owner);
			break;
		case 3:
			if (fx.FirstApply) {
				if (!turnedBy()) return FX_RESULT.NOT_APPLIED;
				ctx.displayStringName?.(ieStrRef.TURNED, GUIColors.WHITE, target); // IWDOpcodes.cpp:1625
			}
			target.panic(owner, PanicMode.RunAway);
			break;
		default:
			if (fx.Parameter1) target.turn(owner, fx.Parameter1);
			else if (owner instanceof Actor) target.turn(owner, owner.getStat(IE.IE_TURNUNDEADLEVEL));
			else {
				log(
					LogLevel.ERROR,
					"IwdOpcodes",
					"fx_turn_undead2: non-Actor owner for turn level on {}",
					target.getName?.(),
				);
				return FX_RESULT.NOT_APPLIED;
			}
			break;
	}
	return FX_RESULT.APPLIED;
}

/** fx_turn_undead3 (IWDOpcodes.cpp:1646–1700) — verified, unit-tested (r1590-iwdopcodes-turnundead.test.js). */
function fx_turn_undead3(_owner, target, _fx, ctx) {
	if (!(target instanceof Actor)) return FX_RESULT.NOT_APPLIED;
	const area = target.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	const turner = target;
	const check = turner.luckyRoll(1, 20, 1) + turner.getAbilityBonus(IE.IE_CHR);
	const levelMod = check < 10 ? Math.trunc((check - 9) / 3) - 1 : Math.trunc((check - 10) / 3);
	const maxTurnableLevel = turner.getStat(IE.IE_TURNUNDEADLEVEL) + levelMod;
	let maxTurnedLevels = turner.luckyRoll(2, 6, 2) + turner.getAbilityBonus(IE.IE_CHR);
	if (turner.hasFeat(Feat.ImprovedTurning)) maxTurnedLevels += 2;
	const flags = GA.NO_SELF | GA.NO_DEAD | GA.NO_LOS | GA.NO_UNSCHEDULED;
	const targets = area.getAllActorsInRadius(
		target.Pos,
		flags,
		Math.trunc(turner.getVisualRange() / 2),
		turner,
	);
	const turnUndeadStat = turner.getStat(IE.IE_TURNUNDEADLEVEL);
	const evil = idAlignment(turner, IE.AL_EVIL);
	for (const subTarget of targets) {
		if (
			subTarget.getStat(IE.IE_GENERAL) !== IE.GEN_UNDEAD ||
			subTarget.hasSpellState(OpcodeParams.SS_TURNED)
		)
			continue;
		const levelSum = subTarget.getStat(IE.IE_CLASSLEVELSUM);
		// Upstream intentionally never reduces maxTurnedLevels per target.
		if (maxTurnableLevel < levelSum || maxTurnedLevels < levelSum) continue;
		let turningSpell;
		if (evil) turningSpell = turnUndeadStat < levelSum * 2 ? "EffTU2" : "EffTU1";
		else turningSpell = turnUndeadStat < levelSum * 2 ? "EffTU4" : "EffTU3";
		// The boot spell-application seam is shared with this plugin (wired in
		// boot.js's fxctx as of r1455); the guard stays as a rule-12 log for bare ctxs.
		if (!ctx.applySpell) {
			log(
				LogLevel.ERROR,
				"IwdOpcodes",
				"fx_turn_undead3: missing applySpell seam for '{}'",
				turningSpell,
			);
			continue;
		}
		ctx.applySpell(turningSpell, subTarget, target, turnUndeadStat);
	}
	return FX_RESULT.APPLIED;
}

const AE_REPEAT = 1;

const AE_TARGETEXCL = 2;

/** fx_area_effect (IWDOpcodes.cpp:2424–2476) — verified, unit-tested (r1591-iwdopcodes-areaeffect-projectile.test.js). */
function fx_area_effect(owner, target, fx, ctx) {
	const game = ctx.getGame();
	if (target?.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	const map = target ? target.getCurrentArea() : game?.getCurrentArea?.();
	if (!map) return fx.Parameter2 & AE_REPEAT ? FX_RESULT.APPLIED : FX_RESULT.NOT_APPLIED;
	if (fx.FirstApply) {
		fx.Parameter3 = Math.imul(fx.Parameter3 || 1, ctx.defaultTicksPerSec) >>> 0; // IWDOpcodes.cpp:2447–2449
		fx.Parameter4 = 0;
	}
	const gameTime = game?.gameTime ?? ctx.getGameTime();
	if (fx.Parameter4 >= gameTime) return FX_RESULT.APPLIED;
	fx.Parameter4 = (gameTime + fx.Parameter3) >>> 0; // IWDOpcodes.cpp:2458
	const makeQueue = ctx.makeQueue ?? ctx.makeEffectQueue;
	if (!makeQueue || !ctx.applyEffectQueue) {
		// boot.js's fxctx supplies both since r1455 (IWDOpcodes.cpp:2466–2469);
		// the guard stays as a rule-12 log for bare ctxs.
		log(
			LogLevel.ERROR,
			"IwdOpcodes",
			"fx_area_effect: missing effect-block queue seams for '{}'",
			fx.Resource,
		);
		return FX_RESULT.NOT_APPLIED;
	}
	const base = ctx.getSpell?.(fx.Resource, true);
	if (!base) {
		log(LogLevel.ERROR, "IwdOpcodes", "fx_area_effect: missing spell '{}'", fx.Resource);
		return FX_RESULT.NOT_APPLIED;
	}
	let spell;
	try {
		spell = base.clone();
	} finally {
		// Port addition: balance each cached lookup in this repeating effect (IWDOpcodes.cpp:2458–2465).
		ctx.freeSpell?.(base, fx.Resource, false);
	}
	const queue = spell.getEffectBlock(owner, fx.Pos, 0, fx.CasterLevel, 0, {
		...ctx,
		makeQueue,
		applyEffectQueue: ctx.applyEffectQueue,
	});
	queue.setOwner(owner);
	queue.affectAllInRange(
		map,
		fx.Pos,
		0,
		0,
		Math.trunc(fx.Parameter1 / 16),
		fx.Parameter2 & AE_TARGETEXCL ? target : null,
	);
	return fx.Parameter2 & AE_REPEAT ? FX_RESULT.APPLIED : FX_RESULT.NOT_APPLIED;
}

/** fx_projectile_use_effect_list (IWDOpcodes.cpp:2666–2695) — verified, unit-tested (r1591-iwdopcodes-areaeffect-projectile.test.js). */
function fx_projectile_use_effect_list(owner, target, fx, ctx) {
	if (!owner) return FX_RESULT.NOT_APPLIED;
	const map = owner.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	const base = ctx.getSpell?.(fx.Resource, true);
	if (!base) {
		log(
			LogLevel.ERROR,
			"IwdOpcodes",
			"fx_projectile_use_effect_list: missing spell '{}'",
			fx.Resource,
		);
		return FX_RESULT.NOT_APPLIED;
	}
	const pro = ctx.getProjectileByIndex?.(fx.Parameter2);
	if (!pro) {
		log(
			LogLevel.ERROR,
			"IwdOpcodes",
			"fx_projectile_use_effect_list: missing projectile {}",
			fx.Parameter2,
		);
		return FX_RESULT.NOT_APPLIED;
	}
	const makeQueue = ctx.makeQueue ?? ctx.makeEffectQueue;
	if (!makeQueue || !ctx.applyEffectQueue) {
		// boot.js's fxctx supplies both since r1455 (IWDOpcodes.cpp:2686);
		// the guard stays as a rule-12 log for bare ctxs.
		log(
			LogLevel.ERROR,
			"IwdOpcodes",
			"fx_projectile_use_effect_list: missing effect-block queue seams for '{}'",
			fx.Resource,
		);
		return FX_RESULT.NOT_APPLIED;
	}
	const spell = base.clone();
	pro.setEffects(
		spell.getEffectBlock(owner, fx.Pos, 0, fx.CasterLevel, fx.Parameter2, {
			...ctx,
			makeQueue,
			applyEffectQueue: ctx.applyEffectQueue,
		}),
	);
	pro.setCaster(fx.CasterID, fx.CasterLevel);
	map.addProjectile(pro, fx.Pos, target ? target.getGlobalID() : fx.Pos, false);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_suppress_hp (IWDOpcodes.cpp:1721–1727). */
function fx_suppress_hp(_owner, target, _fx) {
	if (target.setSpellState(OpcodeParams.SS_NOHPINFO)) return FX_RESULT.APPLIED;
	target.extstateSet(IE.EXTSTATE_NO_HP);
	return FX_RESULT.APPLIED;
}

/** fx_hopelessness (IWDOpcodes.cpp:2013–2025). */
function fx_hopelessness(_owner, target, _fx) {
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED;
	if (target.setSpellState(OpcodeParams.SS_HOPELESSNESS)) return FX_RESULT.NOT_APPLIED;
	target.addPortraitIcon(PI.HOPELESS);
	target.stateSet(IE.STATE_HELPLESS);
	return FX_RESULT.APPLIED;
}

/** fx_nausea (IWDOpcodes.cpp:2071–2089). */
function fx_nausea(owner, target, fx, ctx) {
	// create the helpless effect only once (upstream FIXME: unsure part).
	if (!fx.Parameter3 && owner) {
		const newfx = ctx.createEffect("State:Helpless", fx.Parameter1, 1, fx.TimingMode);
		newfx.Power = fx.Power;
		ctx.applyEffect(newfx, target, owner);
		fx.Parameter3 = 1;
	}
	if (target.setSpellState(OpcodeParams.SS_NAUSEA)) return FX_RESULT.APPLIED;
	target.addPortraitIcon(PI.NAUSEA);
	target.stateSet(IE.STATE_HELPLESS | IE.STATE_SLEEP);
	return FX_RESULT.APPLIED;
}

/** fx_enfeeblement (IWDOpcodes.cpp:2093–2100). */
function fx_enfeeblement(_owner, target, _fx) {
	if (target.setSpellState(OpcodeParams.SS_ENFEEBLED)) return FX_RESULT.APPLIED;
	target.addPortraitIcon(PI.ENFEEBLEMENT);
	STAT_ADD(target, IE.IE_STR, -15);
	return FX_RESULT.APPLIED;
}

/** fx_fireshield (IWDOpcodes.cpp:2103–2126) — fire/ice shield + hit payload. */
function fx_fireshield(_owner, target, fx, ctx) {
	if (fx.Parameter2) {
		if (target.setSpellState(OpcodeParams.SS_ICESHIELD)) return FX_RESULT.APPLIED;
		target.addPortraitIcon(PI.ICESHIELD);
		target.setOverlay(OV.OV_ICESHIELD1);
	} else {
		if (target.setSpellState(OpcodeParams.SS_FIRESHIELD)) return FX_RESULT.APPLIED;
		target.addPortraitIcon(PI.FIRESHIELD);
		target.setOverlay(OV.OV_FIRESHIELD1);
	}
	// a CastSpellOnCondition effect for the payload (bg2 style).
	if (fx.FirstApply) {
		const fx2 = ctx.createEffect(
			"CastSpellOnCondition",
			1,
			OpcodeParams.COND_GOTHIT,
			FX_DURATION.ABSOLUTE,
		); // CHU-87: PI has none
		fx2.Duration = fx.Duration;
		fx2.Source = fx.Source;
		fx2.Resource = fx.Resource;
		ctx.applyEffect(fx2, target, target);
	}
	return FX_RESULT.APPLIED;
}

/** fx_death_ward (IWDOpcodes.cpp:2129–2136). */
function fx_death_ward(_owner, target, _fx) {
	if (target.setSpellState(OpcodeParams.SS_DEATHWARD)) return FX_RESULT.APPLIED;
	target.addPortraitIcon(PI.DEATHWARD);
	return FX_RESULT.APPLIED;
}

/** fx_barkskin (IWDOpcodes.cpp:2358–2380) — level-scaled AC bonus. */
function fx_barkskin(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_BARKSKIN)) return FX_RESULT.APPLIED;
	let bonus;
	if (fx.CasterLevel > 6) bonus = fx.CasterLevel > 12 ? 5 : 4;
	else bonus = 3;
	target.AC.HandleFxBonus(bonus, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.BARKSKIN);
		target.setGradient(2);
	}
	return FX_RESULT.APPLIED;
}

/** fx_free_action_iwd2 (IWDOpcodes.cpp:2479–2496). */
function fx_free_action_iwd2(_owner, target, _fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_FREEACTION)) return FX_RESULT.APPLIED;
	// immunity to entangle/web/grease/hold/slow/movement is coded in those effects.
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.FREEACTION);
		target.setColorMod(0xff, RGBModifier.ADD, 30, new Color(0x80, 0x60, 0x60, 0));
	}
	return FX_RESULT.APPLIED;
}

/** fx_holy_power (IWDOpcodes.cpp:2139–2150). */
function fx_holy_power(_owner, target, _fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_HOLYPOWER)) return FX_RESULT.APPLIED;
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.HOLYPOWER);
		target.setColorMod(0xff, RGBModifier.ADD, 20, new Color(0x80, 0x80, 0x80, 0));
	}
	STAT_ADD(target, IE.IE_DAMAGEBONUS, 4);
	return FX_RESULT.APPLIED;
}

/** fx_righteous_wrath (IWDOpcodes.cpp:2153–2168). */
function fx_righteous_wrath(_owner, target, fx, ctx) {
	if (fx.Parameter2) {
		if (target.setSpellState(OpcodeParams.SS_RIGHTEOUS2)) return FX_RESULT.APPLIED;
	} else if (target.setSpellState(OpcodeParams.SS_RIGHTEOUS)) return FX_RESULT.APPLIED;
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.RIGHTEOUS);
		target.setColorMod(0xff, RGBModifier.ADD, 30, new Color(0xd7, 0xb6, 0, 0));
	}
	return FX_RESULT.APPLIED;
}

/** fx_slippery_mind (IWDOpcodes.cpp:3008–3013) — dispel charm. */
function fx_slippery_mind(_owner, target, _fx) {
	target.fxqueue.removeAllEffects("Charm");
	return FX_RESULT.NOT_APPLIED;
}

/** fx_bane (IWDOpcodes.cpp:3178–3194) — the reverse of bless. */
function fx_bane(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_BANE)) return FX_RESULT.NOT_APPLIED;
	if (fx.FirstApply) target.fxqueue.removeAllEffects("BlessNonCumulative");
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.BANE);
		target.setColorMod(0xff, RGBModifier.ADD, 20, new Color(0, 0, 0x80, 0));
	}
	const mod = fx.Parameter1 | 0; // signed()
	target.ToHit.HandleFxBonus(-mod, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	STAT_ADD(target, IE.IE_MORALEBREAK, -mod);
	return FX_RESULT.APPLIED;
}

/** fx_lower_resistance (IWDOpcodes.cpp:3140–3174) — magic resistance drain. */
function fx_lower_resistance(_owner, target, fx) {
	let modifier;
	switch (fx.Parameter2) {
		case 1: // IWD2-like, stronger effects not canceled
			target.setSpellState(OpcodeParams.SS_LOWERRESIST);
			modifier = Math.min(fx.CasterLevel * 2, 50);
			break;
		case 2: // GemRB style, non-cumulative
			if (target.setSpellState(OpcodeParams.SS_LOWERRESIST)) return FX_RESULT.APPLIED;
			modifier = fx.Parameter1;
			break;
		case 3: // GemRB style, cumulative
			target.setSpellState(OpcodeParams.SS_LOWERRESIST);
			modifier = fx.Parameter1;
			break;
		default: // original IWD2 style
			if (target.setSpellState(OpcodeParams.SS_LOWERRESIST)) return FX_RESULT.APPLIED;
			modifier = Math.min(fx.CasterLevel * 2, 50);
			break;
	}
	STAT_SUB(target, IE.IE_RESISTMAGIC, modifier);
	return FX_RESULT.APPLIED;
}

/** fx_smite_evil (IWDOpcodes.cpp:3016–3026) — paladin CHR to-hit + level damage. */
function fx_smite_evil(_owner, target, fx) {
	target.setSpellState(OpcodeParams.SS_SMITEEVIL);
	const chrmod = target.getAbilityBonus(IE.IE_CHR);
	if (chrmod > 0)
		target.ToHit.HandleFxBonus(chrmod, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	STAT_ADD(target, IE.IE_DAMAGEBONUS, target.getPaladinLevel?.() ?? 0);
	return FX_RESULT.APPLIED;
}

/** fx_unconsciousness (IWDOpcodes.cpp:2500–2512). */
function fx_unconsciousness(_owner, target, fx, ctx) {
	target.stateSet(IE.STATE_HELPLESS | IE.STATE_SLEEP);
	if (fx.Parameter2) target.setSpellState(OpcodeParams.SS_NOAWAKE);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) target.addPortraitIcon(PI.UNCONSCIOUS);
	return FX_RESULT.APPLIED;
}

/** fx_bleeding_wounds (IWDOpcodes.cpp:2383–2417) — periodic poison damage. */
function fx_bleeding_wounds(owner, target, fx, ctx) {
	let damage = fx.Parameter1;
	let tmp;
	switch (fx.Parameter2) {
		case 0: // Parameter1 per round
			tmp = ctx.roundSec();
			break;
		case 1: // Parameter1 per second
			tmp = 1;
			break;
		case 2: // 1 hitpoint each Parameter1 seconds
			tmp = fx.Parameter1;
			damage = 1;
			break;
		default: // Parameter1 per round, but the type is unknown
			tmp = ctx.roundSec();
			log(LogLevel.ERROR, "IWDOpcodes", "Unknown type in fx_bleeding_wounds: {}!", fx.Parameter2); // IWDOpcodes.cpp:2405
			break;
	}
	tmp *= ctx.defaultTicksPerSec;
	if (tmp && ctx.getGameTime() % tmp) return FX_RESULT.APPLIED;
	target.damage(
		damage,
		DAMAGE.DAMAGE_POISON,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	target.addPortraitIcon(PI.BLEEDING);
	return FX_RESULT.APPLIED;
}

/** fx_cutscene (IWDOpcodes.cpp:1801–1807) — set the GEM_ACTIVE local. */
function fx_cutscene(_owner, _target, _fx, ctx) {
	const game = ctx.getGame();
	game.locals.set("GEM_ACTIVE", 1);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_protection_from_evil (IWDOpcodes.cpp:2028–2040). */
function fx_protection_from_evil(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_PROTFROMEVIL)) return FX_RESULT.APPLIED;
	target.addPortraitIcon(PI.PROTFROMEVIL);
	// +2 to all saving throws and AC; control immunity is handled in fx_control.
	handleSaveBoni(target, 2, fx.TimingMode, ctx);
	target.AC.SetDeflectionBonus(2, 0);
	return FX_RESULT.APPLIED;
}

/** fx_armor_of_faith (IWDOpcodes.cpp:2043–2067) — all-type damage resistance. */
function fx_armor_of_faith(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_ARMOROFFAITH)) return FX_RESULT.APPLIED;
	if (!fx.Parameter1) fx.Parameter1 = 1;
	const resists = [
		IE.IE_RESISTFIRE,
		IE.IE_RESISTCOLD,
		IE.IE_RESISTELECTRICITY,
		IE.IE_RESISTACID,
		IE.IE_MAGICDAMAGERESISTANCE,
		IE.IE_RESISTSLASHING,
		IE.IE_RESISTCRUSHING,
		IE.IE_RESISTPIERCING,
		IE.IE_RESISTMISSILE,
		IE.IE_RESISTPOISON,
		IE.IE_RESISTMAGICCOLD,
		IE.IE_RESISTMAGICFIRE,
	];
	for (const stat of resists) STAT_ADD(target, stat, fx.Parameter1);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) target.addPortraitIcon(PI.FAITHARMOR);
	return FX_RESULT.APPLIED;
}

/** UndepleteSourceInnate (IWDOpcodes.cpp) — refund the source innate's charge. */
function undepleteSourceInnate(target, fx) {
	target.spellbook.chargeSpell(fx.SourceRef, IE_IWD2_SPELL_INNATE);
}

/** fx_power_attack (IWDOpcodes.cpp:3203–3228) — IWD2 modal PowerAttack feat.
 * Reviewed against upstream r1455. */

function fx_power_attack(_owner, target, fx, ctx) {
	if (!target.hasFeat(Feat.PowerAttack)) return FX_RESULT.NOT_APPLIED;
	if (!target.PCStats) return FX_RESULT.NOT_APPLIED;
	const x = target.PCStats.ExtraSettings[ModalFeat.POWERATTACK];
	if (x) {
		if (target.setSpellState(OpcodeParams.SS_POWERATTACK + x)) {
			undepleteSourceInnate(target, fx);
			return FX_RESULT.NOT_APPLIED; // don't reapply
		}
		if (fx.FirstApply) {
			// disable mutually exclusive feats
			target.PCStats.ExtraSettings[ModalFeat.EXPERTISE] = 0;
			ctx.displayConstantStringNameString(
				HCStrings.UsingFeat,
				GUIColors.WHITE,
				HCStrings.PowerAttack,
				target,
			);
			undepleteSourceInnate(target, fx);
		}
		return FX_RESULT.APPLIED;
	}
	ctx.displayConstantStringNameString(
		HCStrings.StoppedFeat,
		GUIColors.WHITE,
		HCStrings.PowerAttack,
		target,
	);
	undepleteSourceInnate(target, fx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_expertise (IWDOpcodes.cpp:3231–3261) — IWD2 modal Expertise feat (base attack
 * bonus → dodge AC). Reviewed against upstream r1455. */

function fx_expertise(_owner, target, fx, ctx) {
	if (!target.hasFeat(Feat.Expertise)) return FX_RESULT.NOT_APPLIED;
	if (!target.PCStats) return FX_RESULT.NOT_APPLIED;
	const x = target.PCStats.ExtraSettings[ModalFeat.EXPERTISE];
	if (x) {
		if (target.setSpellState(OpcodeParams.SS_EXPERTISE + x)) {
			undepleteSourceInnate(target, fx);
			return FX_RESULT.NOT_APPLIED; // don't reapply
		}
		if (fx.FirstApply) {
			// disable mutually exclusive feats
			target.PCStats.ExtraSettings[ModalFeat.POWERATTACK] = 0;
			ctx.displayConstantStringNameString(
				HCStrings.UsingFeat,
				GUIColors.WHITE,
				HCStrings.Expertise,
				target,
			);
			undepleteSourceInnate(target, fx);
		}
		target.AC.SetGenericBonus(x);
		return FX_RESULT.APPLIED;
	}
	ctx.displayConstantStringNameString(
		HCStrings.StoppedFeat,
		GUIColors.WHITE,
		HCStrings.Expertise,
		target,
	);
	undepleteSourceInnate(target, fx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_rapid_shot (IWDOpcodes.cpp:3338–3366) — IWD2 modal RapidShot feat (-2 to hit).
 * Reviewed against upstream r1455. */

function fx_rapid_shot(_owner, target, fx, ctx) {
	// rapid shot doesn't work for npcs?
	if (!target.hasFeat(Feat.RapidShot)) return FX_RESULT.NOT_APPLIED;
	if (!target.PCStats) return FX_RESULT.NOT_APPLIED;
	if (target.PCStats.ExtraSettings[ModalFeat.RAPIDSHOT]) {
		if (target.setSpellState(OpcodeParams.SS_RAPIDSHOT)) {
			undepleteSourceInnate(target, fx);
			return FX_RESULT.NOT_APPLIED; // don't apply it twice
		}
		target.ToHit.HandleFxBonus(-2, false);
		if (fx.FirstApply) {
			ctx.displayConstantStringNameString(
				HCStrings.UsingFeat,
				GUIColors.WHITE,
				HCStrings.RapidShot,
				target,
			);
			undepleteSourceInnate(target, fx);
		}
		return FX_RESULT.APPLIED;
	}
	// stop rapidshot
	ctx.displayConstantStringNameString(
		HCStrings.StoppedFeat,
		GUIColors.WHITE,
		HCStrings.RapidShot,
		target,
	);
	undepleteSourceInnate(target, fx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_arterial_strike (IWDOpcodes.cpp:3265–3298) — IWD2 modal ArterialStrike feat
 * (sets the backstab spell). Reviewed against upstream r1455. */

function fx_arterial_strike(_owner, target, fx, ctx) {
	// arterial strike doesn't work for npcs?
	if (!target.hasFeat(Feat.ArterialStrike)) return FX_RESULT.NOT_APPLIED;
	if (!target.PCStats) return FX_RESULT.NOT_APPLIED;
	if (target.PCStats.ExtraSettings[ModalFeat.ARTERIAL]) {
		if (target.setSpellState(OpcodeParams.SS_ARTERIAL)) {
			undepleteSourceInnate(target, fx);
			return FX_RESULT.NOT_APPLIED; // don't apply it twice
		}
		if (fx.FirstApply) {
			if (!fx.Resource) fx.Resource = "ARTSTR";
			// disable mutually exclusive feats
			target.PCStats.ExtraSettings[ModalFeat.HAMSTRING] = 0;
			ctx.displayConstantStringNameString(
				HCStrings.UsingFeat,
				GUIColors.WHITE,
				HCStrings.Arterial,
				target,
			);
			undepleteSourceInnate(target, fx);
		}
		if (isStar(target.BackstabResRef)) target.BackstabResRef = fx.Resource;
		return FX_RESULT.APPLIED;
	}
	// stop arterial
	ctx.displayConstantStringNameString(
		HCStrings.StoppedFeat,
		GUIColors.WHITE,
		HCStrings.Arterial,
		target,
	);
	undepleteSourceInnate(target, fx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_hamstring (IWDOpcodes.cpp:3302–3335) — IWD2 modal HamString feat (sets the
 * backstab spell). Reviewed against upstream r1455. */

function fx_hamstring(_owner, target, fx, ctx) {
	// hamstring doesn't work for npcs?
	if (!target.hasFeat(Feat.Hamstring)) return FX_RESULT.NOT_APPLIED;
	if (!target.PCStats) return FX_RESULT.NOT_APPLIED;
	if (target.PCStats.ExtraSettings[ModalFeat.HAMSTRING]) {
		if (target.setSpellState(OpcodeParams.SS_HAMSTRING)) {
			undepleteSourceInnate(target, fx);
			return FX_RESULT.NOT_APPLIED; // don't apply it twice
		}
		if (fx.FirstApply) {
			if (!fx.Resource) fx.Resource = "HAMSTR";
			// disable mutually exclusive feats
			target.PCStats.ExtraSettings[ModalFeat.ARTERIAL] = 0;
			ctx.displayConstantStringNameString(
				HCStrings.UsingFeat,
				GUIColors.WHITE,
				HCStrings.Hamstring,
				target,
			);
			undepleteSourceInnate(target, fx);
		}
		if (isStar(target.BackstabResRef)) target.BackstabResRef = fx.Resource;
		return FX_RESULT.APPLIED;
	}
	// stop hamstring
	ctx.displayConstantStringNameString(
		HCStrings.StoppedFeat,
		GUIColors.WHITE,
		HCStrings.Hamstring,
		target,
	);
	undepleteSourceInnate(target, fx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_damage_reduction (IWDOpcodes.cpp:2844–2850) — generic effect consumed by
 * Actor::GetDamageReduction; default the reduction amount (5/+N formula).
 * Reviewed against upstream r1455. */

function fx_damage_reduction(_owner, _target, fx) {
	// most uses have damage corresponding to this formula (eg. 5/+1, 15/+3)
	if (!fx.Parameter1) fx.Parameter1 = 5 * fx.Parameter2;
	return FX_RESULT.APPLIED;
}

/** fx_missile_damage_reduction (IWDOpcodes.cpp:2968–2974) — as fx_damage_reduction,
 * for missiles. Reviewed against upstream r1455. */

function fx_missile_damage_reduction(_owner, _target, fx) {
	if (!fx.Parameter1) fx.Parameter1 = 5 * fx.Parameter2;
	return FX_RESULT.APPLIED;
}

/** fx_heroic_inspiration (IWDOpcodes.cpp:2882–2896) — while below half HP, +1 to hit /
 * damage / all saves and the heroic icon. Reviewed against upstream r1455. */

function fx_heroic_inspiration(_owner, target, fx, ctx) {
	if (target.getSafeStat(IE.IE_HITPOINTS) * 2 >= target.getSafeStat(IE.IE_MAXHITPOINTS))
		return FX_RESULT.APPLIED;
	target.addPortraitIcon(PI.HEROIC);
	// +1 bab and damage
	STAT_ADD(target, IE.IE_DAMAGEBONUS, 1);
	STAT_ADD(target, IE.IE_HITBONUS, 1);
	// +1 to all saves
	handleSaveBoni(target, 1, fx.TimingMode, ctx);
	return FX_RESULT.APPLIED;
}

/** fx_blink (IWDOpcodes.cpp:2741–2776) — pulsating translucence (like invisibility),
 * mage spell failure + etherealness, blink/emptybody icon. Reviewed against upstream r1455. */

function fx_blink(_owner, target, fx) {
	if (target.setSpellState(OpcodeParams.SS_BLINK)) return FX_RESULT.APPLIED;
	// pulsating translucence (like with invisibility)
	let trans = fx.Parameter4;
	if (fx.Parameter3) {
		if (trans >= 240) fx.Parameter3 = 0;
		else trans += 16;
	} else {
		if (trans <= 32) fx.Parameter3 = 1;
		else trans -= 16;
	}
	fx.Parameter4 = trans;
	STAT_SET(target, IE.IE_TRANSLUCENT, trans);
	STAT_ADD(target, IE.IE_SPELLFAILUREMAGE, 20);
	STAT_ADD(target, IE.IE_ETHEREALNESS, 50); // how likely are people to miss us?
	if (fx.Parameter2) {
		target.addPortraitIcon(PI.EMPTYBODY);
		return FX_RESULT.APPLIED;
	}
	// how likely are we to miss others? Combined in the same stat
	STAT_ADD(target, IE.IE_ETHEREALNESS, 20 << 8);
	target.addPortraitIcon(PI.BLINK);
	return FX_RESULT.APPLIED;
}

/** fx_disguise (IWDOpcodes.cpp:2854–2879) — set/restore the avatar animation id.
 * Reviewed against upstream r1455. */

function fx_disguise(_owner, target, fx) {
	if (fx.Parameter1) {
		if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) {
			BASE_SET(target, IE.IE_ANIMATION_ID, fx.Parameter1);
		} else {
			STAT_SET(target, IE.IE_ANIMATION_ID, fx.Parameter1);
		}
		return FX_RESULT.PERMANENT;
	}
	const anim = target.getBase(IE.IE_ANIMATION_ID); // BASE_GET
	if (anim >= 0x6000 && anim <= 0x6fff) {
		STAT_SET(target, IE.IE_ANIMATION_ID, anim & 0x600f);
		return FX_RESULT.APPLIED;
	}
	if (anim >= 0x5000 && anim <= 0x5fff) {
		STAT_SET(target, IE.IE_ANIMATION_ID, anim & 0x500f);
		return FX_RESULT.APPLIED;
	}
	// set avatar anim?
	return FX_RESULT.NOT_APPLIED;
}

/** fx_prayer (IWDOpcodes.cpp:615–635) — IWD2 Prayer2: ±1 to hit and all saves,
 * good/bad prayer extended state. Reviewed against upstream r1455. */

function fx_prayer(_owner, target, fx, ctx) {
	let value;
	if (fx.Parameter2) {
		if (target.setSpellState(OpcodeParams.SS_BADPRAYER)) return FX_RESULT.NOT_APPLIED;
		target.extstateSet(IE.EXTSTATE_PRAYER_BAD);
		value = -1;
	} else {
		if (target.setSpellState(OpcodeParams.SS_GOODPRAYER)) return FX_RESULT.NOT_APPLIED;
		target.extstateSet(IE.EXTSTATE_PRAYER);
		value = 1;
	}
	target.ToHit.HandleFxBonus(value, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	// bonus to all saves
	handleSaveBoni(target, value, fx.TimingMode, ctx);
	return FX_RESULT.APPLIED;
}

/** fx_curse (IWDOpcodes.cpp:637–646) — IWD2 Curse2: −1 to hit and all saves,
 * bad-prayer extended state. Reviewed against upstream r1455. */

function fx_curse(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_BADPRAYER)) return FX_RESULT.NOT_APPLIED;
	target.extstateSet(IE.EXTSTATE_PRAYER_BAD);
	target.ToHit.HandleFxBonus(-1, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	// bonus to all saves
	handleSaveBoni(target, -1, fx.TimingMode, ctx);
	return FX_RESULT.APPLIED;
}

/** fx_tenser_transformation (IWDOpcodes.cpp:2977–3004) — IWD2 Tenser's Transformation:
 * temporary HP, +4 AC, caster-level/2 to hit, +5 fortitude, +str/con. Reviewed
 * against upstream r1456. */

function fx_tenser_transformation(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_TENSER)) return FX_RESULT.APPLIED;
	if (fx.FirstApply) {
		fx.Parameter3 = ctx.roll(fx.CasterLevel, 6, 0);
		fx.Parameter4 = ctx.roll(2, 4, 0);
		fx.Parameter5 = ctx.roll(2, 4, 0);
		BASE_ADD(target, IE.IE_HITPOINTS, fx.Parameter3); // FIXME: permanent
	}
	target.AC.HandleFxBonus(4, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	// FIXME: should actually increase the base so extra attacks can be gained
	target.ToHit.HandleFxBonus(
		Math.trunc(fx.CasterLevel / 2),
		fx.TimingMode === FX_DURATION.INSTANT_PERMANENT,
	);
	handleBonus(target, IE.IE_SAVEFORTITUDE, 5, fx.TimingMode, ctx);
	STAT_ADD(target, IE.IE_MAXHITPOINTS, fx.Parameter3);
	STAT_ADD(target, IE.IE_STR, fx.Parameter4);
	STAT_ADD(target, IE.IE_CON, fx.Parameter5);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.TENSER);
		target.setGradient(0x3e);
	}
	return FX_RESULT.APPLIED;
}

/** fx_globe_invulnerability (IWDOpcodes.cpp:3107–3134) — IWD2 minor/major globe of
 * invulnerability (spell-state + minor-globe stat + overlay/icon). Reviewed
 * against upstream r1456. */

function fx_globe_invulnerability(_owner, target, fx, ctx) {
	let state;
	let icon;
	let value;
	let overlay;
	if (fx.Parameter2) {
		state = OpcodeParams.SS_MAJORGLOBE;
		icon = PI.MAJORGLOBE;
		value = 30; // if globe is needed, use 31
		overlay = OV.OV_GLOBE;
	} else {
		state = OpcodeParams.SS_MINORGLOBE;
		icon = PI.MINORGLOBE;
		value = 14; // if globe is needed use 15
		overlay = OV.OV_MINORGLOBE;
	}
	if (target.setSpellState(state)) return FX_RESULT.APPLIED;
	STAT_BIT_OR(target, IE.IE_MINORGLOBE, value);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(icon);
		target.setOverlay(overlay);
	}
	return FX_RESULT.APPLIED;
}

/** fx_storm_shell (IWDOpcodes.cpp:2539–2551) — IWD2 Storm Shell: +15 fire/cold/electricity
 * resistance. Reviewed against upstream r1455. */

function fx_storm_shell(_owner, target, _fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_STORMSHELL)) return FX_RESULT.APPLIED;
	STAT_ADD(target, IE.IE_RESISTFIRE, 15);
	STAT_ADD(target, IE.IE_RESISTCOLD, 15);
	STAT_ADD(target, IE.IE_RESISTELECTRICITY, 15);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.setOverlay(OV.OV_STORMSHELL);
	}
	return FX_RESULT.APPLIED;
}

/** fx_tortoise_shell (IWDOpcodes.cpp:2720–2738) — IWD2 Tortoise Shell: immobility (held +
 * helpless) unless Parameter2 opts out. Reviewed against upstream r1455. */

function fx_tortoise_shell(_owner, target, fx, ctx) {
	if (!fx.Parameter1) return FX_RESULT.NOT_APPLIED;
	if (target.setSpellState(OpcodeParams.SS_TORTOISE)) return FX_RESULT.NOT_APPLIED;
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.TORTOISE);
		target.setOverlay(OV.OV_TORTOISE);
	}
	// gemrb extension: potentially avoid the immobility
	if (!fx.Parameter2) {
		target.setSpellState(OpcodeParams.SS_HELD);
		target.stateSet(IE.STATE_HELPLESS);
	}
	return FX_RESULT.APPLIED;
}

/** fx_aegis (IWDOpcodes.cpp:2576–2624) — IWD2 Aegis: physical/elemental/magic resistance,
 * +2 saves, stoneskins floor. Reviewed against upstream r1455. */

function fx_aegis(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_AEGIS)) return FX_RESULT.APPLIED;
	// physical damage reduction
	STAT_ADD(target, IE.IE_RESISTSLASHING, 10);
	STAT_ADD(target, IE.IE_RESISTCRUSHING, 10);
	STAT_ADD(target, IE.IE_RESISTPIERCING, 10);
	// elemental damage reduction
	STAT_ADD(target, IE.IE_RESISTFIRE, 15);
	STAT_ADD(target, IE.IE_RESISTCOLD, 15);
	STAT_ADD(target, IE.IE_RESISTELECTRICITY, 15);
	STAT_ADD(target, IE.IE_RESISTACID, 15);
	// magic resistance
	STAT_ADD(target, IE.IE_RESISTMAGIC, 3);
	// saving throws
	handleSaveBoni(target, 2, fx.TimingMode, ctx);
	if (fx.FirstApply) fx.Parameter1 = 8;
	const tmp = STAT_GET(target, IE.IE_STONESKINS);
	if (fx.Parameter1 > tmp) STAT_SET(target, IE.IE_STONESKINS, fx.Parameter1);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.AEGIS);
		target.setColorMod(0xff, RGBModifier.ADD, 30, new Color(0x80, 0x60, 0x60, 0));
		target.setGradient(14);
	}
	return FX_RESULT.APPLIED;
}

/** fx_resilient_sphere (IWDOpcodes.cpp:2345–2355) — IWD2 Resilient Sphere: held + helpless
 * (the combined SS_HELD|SS_RESILIENT spell-state value is kept verbatim). Reviewed
 * against upstream r1456. */

function fx_resilient_sphere(_owner, target, _fx, ctx) {
	target.setSpellState(OpcodeParams.SS_HELD | OpcodeParams.SS_RESILIENT);
	target.stateSet(IE.STATE_HELPLESS);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.RESILIENT);
		target.setOverlay(OV.OV_RESILIENT);
	}
	return FX_RESULT.APPLIED;
}

/** fx_protection_from_elements (IWDOpcodes.cpp:2554–2571) — IWD2 Protection From Elements:
 * +15 fire/cold/acid/electricity (+2ed magic fire/cold) resistance. Reviewed
 * against upstream r1456. */

function fx_protection_from_elements(_owner, target, _fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_ELEMPROT)) return FX_RESULT.APPLIED;
	target.addPortraitIcon(PI.ELEMPROT);
	STAT_ADD(target, IE.IE_RESISTFIRE, 15);
	STAT_ADD(target, IE.IE_RESISTCOLD, 15);
	STAT_ADD(target, IE.IE_RESISTACID, 15);
	STAT_ADD(target, IE.IE_RESISTELECTRICITY, 15);
	// compatible with 2nd ed
	STAT_ADD(target, IE.IE_RESISTMAGICFIRE, 15);
	STAT_ADD(target, IE.IE_RESISTMAGICCOLD, 15);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.setColorMod(0xff, RGBModifier.ADD, 0x4f, new Color(0, 0, 0xc0, 0));
	}
	return FX_RESULT.APPLIED;
}

/** fx_energy_drain (IWDOpcodes.cpp:2699–2717) — IWD2 Energy Drain: −5 HP/level, level drain,
 * −param1 to all saves, −5 max HP/level. Reviewed against upstream r1455. */

function fx_energy_drain(_owner, target, fx, ctx) {
	if (!fx.Parameter1) return FX_RESULT.NOT_APPLIED;
	if (fx.FirstApply) {
		// hitpoints don't have base/modified, only current
		BASE_SUB(target, IE.IE_HITPOINTS, fx.Parameter1 * 5);
	}
	// if there is another energy drain effect (level drain), add them up
	STAT_ADD(target, IE.IE_LEVELDRAIN, fx.Parameter1);
	// bonus to all saves
	handleSaveBoni(target, -fx.Parameter1, fx.TimingMode, ctx);
	STAT_SUB(target, IE.IE_MAXHITPOINTS, fx.Parameter1 * 5);
	return FX_RESULT.APPLIED;
}

/** fx_executioner_eyes (IWDOpcodes.cpp:2627–2640) — IWD2 Executioner's Eyes: +4 critical-hit
 * bonus and +4 to hit. Reviewed against upstream r1455. */

function fx_executioner_eyes(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_EXECUTIONER)) return FX_RESULT.APPLIED;
	STAT_ADD(target, IE.IE_CRITICALHITBONUS, 4);
	target.ToHit.HandleFxBonus(4, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.EXECUTIONER);
		target.setGradient(8);
	}
	return FX_RESULT.APPLIED;
}

/** fx_alicorn_lance (IWDOpcodes.cpp:3052–3063) — IWD2 Alicorn Lance: −2 AC, color glow.
 * Reviewed against upstream r1455. */

function fx_alicorn_lance(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_ALICORNLANCE)) return FX_RESULT.APPLIED;
	// no portrait icon
	target.AC.HandleFxBonus(-2, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	// color glow
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.setColorMod(0xff, RGBModifier.ADD, 1, new Color(0xb9, 0xb9, 0xb9, 0));
	}
	return FX_RESULT.APPLIED;
}

/** fx_entropy_shield (IWDOpcodes.cpp:2517–2536) — IWD2 Entropy Shield: projectile immunity
 * list from a 2DA. Reviewed against upstream r1455. */

function fx_entropy_shield(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_ENTROPY)) return FX_RESULT.APPLIED;
	if (!fx.Resource) fx.Resource = "ENTROPY";
	// immunity to certain projectiles
	const entropyProjectileList = ctx.getListFrom2DA(fx.Resource);
	for (const pro of entropyProjectileList) {
		target.addProjectileImmunity(pro);
	}
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.ENTROPY);
		// entropy shield overlay
		target.setOverlay(OV.OV_ENTROPY);
		target.setColorMod(0xff, RGBModifier.ADD, 30, new Color(0x40, 0xc0, 0x40, 0));
	}
	return FX_RESULT.APPLIED;
}

/** fx_beholder_dispel_magic (IWDOpcodes.cpp:1851–1876) — beholder dispel gaze: cast the
 * dispel spell on nearby actors. Reviewed against upstream r1455. */

function fx_beholder_dispel_magic(owner, target, fx, ctx) {
	if (!fx.Resource) fx.Resource = "SPIN164";
	// if the target is dead, this effect ceases to exist
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	const area = target.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	let i = area.getActorCount(true);
	while (i--) {
		const victim = area.getActor(i, true);
		if (target === victim) continue;
		if (personalDistance(target, victim) < 300) {
			ctx.applySpell(fx.Resource, victim, owner, fx.Power);
		}
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_jackalwere_gaze (IWDOpcodes.cpp:1913–1938) — jackalwere gaze: cast the spell on nearby
 * actors. Reviewed against upstream r1455. */

function fx_jackalwere_gaze(owner, target, fx, ctx) {
	if (!fx.Resource) fx.Resource = "SPIN179";
	// if the target is dead, this effect ceases to exist
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	const area = target.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	let i = area.getActorCount(true);
	while (i--) {
		const victim = area.getActor(i, true);
		if (target === victim) continue;
		if (personalDistance(target, victim) < 300) {
			ctx.applySpell(fx.Resource, victim, owner, fx.Power);
		}
	}
	return FX_RESULT.APPLIED;
}

/** fx_summon_ally (IWDOpcodes.cpp:2171–2176) — summon the resource creature as an ally.
 * Reviewed against upstream r1455. */

function fx_summon_ally(owner, target, fx, ctx) {
	const newfx = ctx.createUnsummonEffect(fx);
	ctx.summonCreature(fx.Resource, fx.Resource2, owner, target, fx.Pos, EAM_ALLY, 0, newfx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_summon_enemy (IWDOpcodes.cpp:2179–2184) — summon the resource creature as an enemy.
 * Reviewed against upstream r1455. */

function fx_summon_enemy(owner, target, fx, ctx) {
	const newfx = ctx.createUnsummonEffect(fx);
	ctx.summonCreature(fx.Resource, fx.Resource2, owner, target, fx.Pos, EAM_ENEMY, 0, newfx);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_overlay_iwd (IWDOpcodes.cpp:2286–2342) — IWD1 Overlay2: set the overlay by mode
 * (mode 0 also sets the minor-globe stat). Reviewed against upstream r1455. */

function fx_overlay_iwd(_owner, target, fx) {
	const type = fx.Parameter2;
	switch (type) {
		case 0:
			STAT_BIT_OR(target, IE.IE_MINORGLOBE, 1);
			target.setOverlay(OV.OV_GLOBE);
			break;
		case 1:
			target.setOverlay(OV.OV_SHROUD);
			break;
		case 2:
			target.setOverlay(OV.OV_ANTIMAGIC);
			break;
		case 3:
			target.setOverlay(OV.OV_RESILIENT);
			break;
		case 4:
			target.setOverlay(OV.OV_NORMALMISS);
			break;
		case 5:
			target.setOverlay(OV.OV_CLOAKFEAR);
			break;
		case 6:
			target.setOverlay(OV.OV_ENTROPY);
			break;
		case 7:
			target.setOverlay(OV.OV_FIREAURA);
			break;
		case 8:
			target.setOverlay(OV.OV_FROSTAURA);
			break;
		case 9:
			target.setOverlay(OV.OV_INSECT);
			break;
		case 10:
			target.setOverlay(OV.OV_STORMSHELL);
			break;
		case 11:
			target.setOverlay(OV.OV_LATH1);
			target.setOverlay(OV.OV_LATH2);
			break;
		case 12:
			target.setOverlay(OV.OV_GLATH1);
			target.setOverlay(OV.OV_GLATH2);
			break;
		case 13:
			target.setOverlay(OV.OV_SEVENEYES);
			target.setOverlay(OV.OV_SEVENEYES2);
			break;
		default:
			log(LogLevel.ERROR, "IWDOpcodes", "fx_overlay_iwd called with unknown mode: {}", type); // IWDOpcodes.cpp:2338
			break;
	}
	return FX_RESULT.APPLIED;
}

/** fx_visual_effect_iwd2 (IWDOpcodes.cpp:2235–2282) — IWD2 visual effect: set the overlay by
 * type, bit-oring the matching entangle/globe/grease/web stat. Reviewed
 * against upstream r1456. */

function fx_visual_effect_iwd2(_owner, target, fx) {
	const type = fx.Parameter2;
	if (type < 32) {
		switch (type) {
			case OV.OV_ENTANGLE:
				STAT_BIT_OR(target, IE.IE_ENTANGLE, 1);
				break;
			case OV.OV_SHIELDGLOBE:
				STAT_BIT_OR(target, IE.IE_SHIELDGLOBE, 1);
				break;
			case OV.OV_GREASE:
				STAT_BIT_OR(target, IE.IE_GREASE, 1);
				break;
			case OV.OV_WEB:
				STAT_BIT_OR(target, IE.IE_WEB, 1);
				break;
			case OV.OV_MINORGLOBE:
			case OV.OV_GLOBE:
				STAT_BIT_OR(target, IE.IE_MINORGLOBE, 1);
				break;
			case OV.OV_SEVENEYES:
				target.setOverlay(OV.OV_SEVENEYES2);
				break;
			case OV.OV_LATH1:
				target.setOverlay(OV.OV_LATH2);
				break;
			case OV.OV_GLATH1:
				target.setOverlay(OV.OV_GLATH2);
				break;
			case OV.OV_BOUNCE: // TODO: blur
			case OV.OV_BOUNCE2: // TODO: invisibility
				// why tf is this an overlay in iwd2?
				return FX_RESULT.NOT_APPLIED;
			case OV.OV_FIRESHIELD1:
				target.setOverlay(OV.OV_FIRESHIELD2);
				break;
			case OV.OV_ICESHIELD1:
				target.setOverlay(OV.OV_ICESHIELD2);
				break;
		}
		// the sanctuary stat is handled in SetOverlay
		target.setOverlay(type);
		return FX_RESULT.APPLIED;
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_persistent_use_effect_list (IWDOpcodes.cpp:2779–2789) — cast the resource spell on the
 * target every Parameter1 ticks. Reviewed against upstream r1455. */

function fx_persistent_use_effect_list(owner, target, fx, ctx) {
	if (fx.Parameter3) {
		fx.Parameter3--;
	} else {
		ctx.applySpell(fx.Resource, target, owner, fx.Power);
		fx.Parameter3 = fx.Parameter1;
	}
	return FX_RESULT.APPLIED;
}

/** fx_summon_creature2 (IWDOpcodes.cpp:1037–1068) — summon Parameter1 copies of the resource
 * creature, alignment mode from Parameter2 (3 = at source). Reviewed against upstream r1455. */

function fx_summon_creature2(owner, target, fx, ctx) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if (!target.getCurrentArea()) return FX_RESULT.APPLIED;
	// summon creature (resource), play vvc (resource2)
	let eamod = EAM_DEFAULT;
	if (fx.Parameter2 < 3) eamod = eamods[fx.Parameter2];
	let pos = target.Pos;
	// IWDOpcodes.cpp:1058 — `while (fx->Parameter1--)`: upstream trusts the field, and a corrupt
	// value would spawn actors until the process dies. IWD2 data asks for one or two summons, so
	// the port clamps (rule 21) and says so; the field still ends at 0xFFFFFFFF like upstream's
	// terminating post-decrement, because it is persisted with the effect.
	const asked = fx.Parameter1 >>> 0;
	const count = Math.min(asked, MAX_SUMMON_CREATURE2);
	if (asked > count)
		log(
			LogLevel.WARNING,
			"IwdOpcodes",
			"fx_summon_creature2: Parameter1 {} exceeds the {} summons one effect may make; clamped (rule 21)",
			asked,
			MAX_SUMMON_CREATURE2,
		);
	for (let n = 0; n < count; n++) {
		if (fx.Parameter2 === 3) {
			// summon at source
			pos = owner.Pos;
		} else if (fx.Target === FX_TARGET.PRESET) {
			pos = fx.Pos;
		}
		const newfx = ctx.createUnsummonEffect(fx);
		ctx.summonCreature(fx.Resource, fx.Resource2, owner, target, pos, eamod, 0, newfx);
	}
	if (asked) fx.Parameter1 = 0xffffffff; // the final `while (fx->Parameter1--)` test
	return FX_RESULT.NOT_APPLIED;
}

/** Rule-21 ceiling for `fx_summon_creature2`: enough for every authored IWD2 summon, far below a
 * value that could exhaust memory if a corrupt Parameter1 reaches the handler. */
const MAX_SUMMON_CREATURE2 = 64;

/** fx_restoration (IWDOpcodes.cpp:3029–3049) — IWD2 Restoration: strip the diseased states and
 * detrimental ability-score modifiers. Reviewed against upstream r1455. */

function fx_restoration(_owner, target, _fx, ctx) {
	const disease = ctx.resolveEffect("State:Diseased");
	for (const p of [4, 5, 6, 7, 8, 9, 13, 14, 15]) {
		target.fxqueue.removeAllEffectsWithParam(disease, p);
	}
	target.fxqueue.removeAllDetrimentalEffects("StrengthModifier", target.getBase(IE.IE_STR));
	target.fxqueue.removeAllDetrimentalEffects("IntelligenceModifier", target.getBase(IE.IE_INT));
	target.fxqueue.removeAllDetrimentalEffects("WisdomModifier", target.getBase(IE.IE_WIS));
	target.fxqueue.removeAllDetrimentalEffects("ConstitutionModifier", target.getBase(IE.IE_CON));
	target.fxqueue.removeAllDetrimentalEffects("DexterityModifier", target.getBase(IE.IE_DEX));
	target.fxqueue.removeAllDetrimentalEffects("CharismaModifier", target.getBase(IE.IE_CHR));
	return FX_RESULT.NOT_APPLIED;
}

/** fx_barbarian_rage (IWDOpcodes.cpp:2904–2919) — IWD2 Barbarian Rage: tireless at level 20,
 * otherwise apply the FATIGUE malus spell just before expiry. Reviewed against upstream r1455.
 * The `FATIGUE` resref is a file-scope static above the handler (IWDOpcodes.cpp:2903), which is
 * why the body cite sits one line outside this function's span. */

function fx_barbarian_rage(_owner, target, fx, ctx) {
	// tireless rage (no fatigue)
	if ((target.getBarbarianLevel?.() ?? 0) >= 20) return FX_RESULT.NOT_APPLIED;
	// apply a spell with the maluses just as we're about to expire
	// (currently -2 str, -2 dex, fatigue icon)
	if (ctx.getGameTime() + 1 === fx.Duration) {
		// GetCasterObject() (EffectQueue.h:83)
		const caster = ctx.getGame()?.getActorByGlobalID?.(fx.CasterID);
		ctx.applySpell("FATIGUE", target, caster, 0); // FatigueRef (IWDOpcodes.cpp:2903)
	}
	return FX_RESULT.APPLIED;
}

/** ApplyDamageNearby (IWDOpcodes.cpp:319–341) — apply a damage effect to every other
 * actor within personal distance 20. Reviewed against upstream r1455. */

function applyDamageNearby(owner, target, fx, damagetype, ctx) {
	// applyeffectcopy on everyone near us
	const area = target.getCurrentArea();
	if (!area) return;
	let i = area.getActorCount(true);
	while (i--) {
		const victim = area.getActor(i, true);
		// not sure if this is needed
		if (target === victim) continue;
		if (personalDistance(target, victim) < 20) {
			// CreateEffect, not CreateEffectCopy (IWDOpcodes.cpp:331) — a fresh Effect
			// (EffectQueue.cpp:307–323), so Resistance/SourceRef/PrimaryType stay 0.
			const newfx = ctx.createEffect(
				"Damage",
				fx.Parameter1,
				damagetype << 16,
				FX_DURATION.INSTANT_PERMANENT,
			);
			newfx.Target = FX_TARGET.PRESET;
			newfx.Power = fx.Power;
			newfx.DiceThrown = fx.DiceThrown;
			newfx.DiceSides = fx.DiceSides;
			newfx.Resource = fx.Resource;
			newfx.SourceRef = fx.SourceRef;
			ctx.applyEffect(newfx, victim, owner);
		}
	}
}

/** fx_vitriolic_sphere (IWDOpcodes.cpp:1703–1718) — IWD2 Vitriolic Sphere: periodic acid damage
 * to the target and nearby actors, decrementing the dice charges. Reviewed
 * against upstream r1456. */

function fx_vitriolic_sphere(owner, target, fx, ctx) {
	// timing
	if (ctx.getGameTime() % 6) return FX_RESULT.APPLIED;
	target.damage(
		fx.Parameter1,
		DAMAGE.DAMAGE_ACID,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	fx.DiceThrown -= 2;
	if ((fx.DiceThrown | 0) < 1) return FX_RESULT.NOT_APPLIED;
	// also damage people nearby?
	applyDamageNearby(owner, target, fx, DAMAGE.DAMAGE_ACID, ctx);
	return FX_RESULT.APPLIED;
}

/** fx_shroud_of_flame (IWDOpcodes.cpp:1408–1459) — IWD2/HOW Shroud of Flame: color mod, then
 * periodic fire damage to the target and nearby actors. Reviewed against upstream r1456. */

function fx_shroud_of_flame(_owner, target, fx, ctx) {
	// if the target is dead, this effect ceases to exist
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	// how has special duration applied with a fixed delay (3s): 1 round/2 levels
	const time = ctx.getGameTime();
	if (fx.FirstApply) {
		fx.Duration = time + fx.Parameter1 * ctx.roundSec();
		fx.TimingMode = FX_DURATION.INSTANT_LIMITED;
	}
	target.extstateSet(IE.EXTSTATE_SHROUD);
	// directly modifying the color of the target
	if (fx.Parameter2 === 1) {
		target.setColorMod(0xff, RGBModifier.ADD, -1, new Color(0, 0, 0x96, 0));
	} else {
		target.setColorMod(0xff, RGBModifier.ADD, -1, new Color(0x96, 0, 0, 0));
	}
	// timing
	if (fx.Parameter4 === time || time % ctx.roundSec()) return FX_RESULT.APPLIED;
	fx.Parameter4 = time;
	// inflicts damage calculated by dice values+parameter1; creates damage opcode on
	// everyone around. fx->Parameter2 - 0 fire, 1 - ice
	const damagetype = DAMAGE.DAMAGE_FIRE;
	// shroud of flames does not have the dice fields set
	if (fx.Parameter1 === 0) fx.Parameter1 = ctx.roll(2, 6, 0);
	// GetCasterObject() (EffectQueue.h:83)
	const caster = ctx.getGame()?.getActorByGlobalID?.(fx.CasterID);
	target.damage(
		fx.Parameter1,
		damagetype,
		caster,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	fx.Parameter1 = ctx.roll(1, 4, 0);
	applyDamageNearby(caster, target, fx, damagetype, ctx);
	fx.Parameter1 = 0;
	return FX_RESULT.APPLIED;
}

/** fx_shroud_of_flame2 (IWDOpcodes.cpp:1467–1505) — IWD2 Shroud of Flame (spell-state variant):
 * color mod, then periodic effsof1/effsof2 spell casts. Reviewed against upstream r1456.
 * The `effsof1`/`effsof2` resrefs are file-scope statics above the handler
 * (IWDOpcodes.cpp:1460–1464), which is why the body cite sits outside this function's span. */

function fx_shroud_of_flame2(_owner, target, fx, ctx) {
	// if the target is dead, this effect ceases to exist
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	if (target.setSpellState(OpcodeParams.SS_FLAMESHROUD)) return FX_RESULT.APPLIED;
	target.extstateSet(IE.EXTSTATE_SHROUD); // just for compatibility
	target.setColorMod(0xff, RGBModifier.ADD, 10, new Color(0xa0, 0, 0, 0));
	// timing
	const time = ctx.getGameTime();
	if (!fx.FirstApply && (fx.Parameter4 === time || time % ctx.roundSec())) return FX_RESULT.APPLIED;
	fx.Parameter4 = time;
	// apply resource on owner (actually, this should be a list of triggers)
	const firedmg = fx.Resource || "effsof1"; // resref_sof1 (IWDOpcodes.cpp:1463)
	// GetCasterObject() (EffectQueue.h:83)
	const caster = ctx.getGame()?.getActorByGlobalID?.(fx.CasterID);
	ctx.applySpell(firedmg, target, caster, fx.Power);
	ctx.applySpell(fx.Resource2 || "effsof2", target, caster, fx.Power); // resref_sof2
	return FX_RESULT.APPLIED;
}

/** fx_rod_of_smithing (IWDOpcodes.cpp:1813–1845) — IWD2 Rod of Smithing: 5% chance of instant
 * death (golems) or 8d3 damage (outsiders), else 1d8+3 to golems. Reviewed
 * against upstream r1456. */

function fx_rod_of_smithing(owner, target, fx, ctx) {
	let damage = 0;
	const fivePercent = ctx.roll(1, 100, 0) < 5;
	if (ctx.checkIWDTargeting(owner, target, 0, 27, fx)) {
		// golem
		if (fivePercent) {
			// instant death
			damage = -1;
		} else {
			damage = ctx.roll(1, 8, 3);
		}
	} else if (ctx.checkIWDTargeting(owner, target, 0, 92, fx)) {
		// outsider
		if (fivePercent) damage = ctx.roll(8, 3, 0);
	}
	if (damage) {
		let newfx;
		if (damage < 0) {
			// create death effect (chunked death) — CreateEffect, not a copy
			// (IWDOpcodes.cpp:1835): fresh Effect, Resistance/SourceRef/PrimaryType 0.
			newfx = ctx.createEffect("Death", 0, 8, FX_DURATION.INSTANT_PERMANENT);
		} else {
			// create damage effect (blunt) (IWDOpcodes.cpp:1838)
			newfx = ctx.createEffect("Damage", damage, 0, FX_DURATION.INSTANT_PERMANENT);
		}
		ctx.applyEffect(newfx, target, owner);
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_mace_of_disruption (IWDOpcodes.cpp:1732–1792) — IWD2 Mace of Disruption: race/level-based
 * chance to destroy undead / outer-planar creatures. Reviewed against upstream r1456. */

function fx_mace_of_disruption(owner, target, fx, ctx) {
	const race = target.getStat(IE.IE_RACE);
	// golem / outer planar gets hit
	let chance = 0;
	switch (race) {
		case 164: // tanari
			chance = 5;
			break;
		case 108:
		case 115:
		case 167: // ghoul, skeleton, undead
			switch (target.getStat(IE.IE_LEVEL)) {
				case 1:
				case 2:
				case 3:
				case 4:
					chance = 100;
					break;
				case 5:
					chance = 95;
					break;
				case 6:
					chance = 80;
					break;
				case 7:
					chance = 65;
					break;
				case 8:
				case 9:
					chance = 50;
					break;
				case 10:
					chance = 35;
					break;
				default:
					chance = 20;
					break;
			}
			break;
		default:
			break;
	}
	if (chance < ctx.roll(1, 100, 0)) return FX_RESULT.NOT_APPLIED;
	// both effects are CreateEffect, not copies (IWDOpcodes.cpp:1779/1785).
	let newfx = ctx.createEffect("IWDVisualSpellHit", 0, 8, FX_DURATION.INSTANT_PERMANENT);
	newfx.Target = FX_TARGET.PRESET;
	newfx.Power = fx.Power;
	ctx.applyEffect(newfx, target, owner);
	newfx = ctx.createEffect("Death", 0, 8, FX_DURATION.INSTANT_PERMANENT);
	newfx.Target = FX_TARGET.PRESET;
	newfx.Power = fx.Power;
	ctx.applyEffect(newfx, target, owner);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_harpy_wail (IWDOpcodes.cpp:1880–1909) — harpy wail: play the wail sound, then cast the
 * spell on nearby actors. Reviewed against upstream r1456. */

function fx_harpy_wail(owner, target, fx, ctx) {
	if (!fx.Resource) fx.Resource = "SPIN166";
	if (!fx.Resource2) fx.Resource2 = "EFF_P111";
	// if the target is dead, this effect ceases to exist
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	// GetAudioPlayback().Play(Resource2, AudioPreset::Spatial, SFXChannel::Monster, Pos)
	// IWDOpcodes.cpp:1894 — `Play(Resource2, AudioPreset::Spatial, SFXChannel::Monster, Pos)`.
	// The port passed the *names*, and `getVolumeByChannel` indexes by the enum, so the
	// channel volume came back undefined and the write was refused (CBT14-2, r2104).
	ctx.playSound(fx.Resource2, target.Pos, AudioPreset.SPATIAL, SFXChannel.MONSTER);
	const area = target.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	let i = area.getActorCount(true);
	while (i--) {
		const victim = area.getActor(i, true);
		if (target === victim) continue;
		if (personalDistance(target, victim) < 300) {
			ctx.applySpell(fx.Resource, victim, owner, fx.Power);
		}
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_summon_pomab (IWDOpcodes.cpp:1081–1119) — summon the pomab (protection from magic) table
 * creatures at the listed positions. Reviewed against upstream r1456. */

function fx_summon_pomab(owner, target, fx, ctx) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if (!target.getCurrentArea()) return FX_RESULT.APPLIED;
	const tableResRef = fx.Resource || "pomab"; // gemrb extension: Resource overrides
	const tab = ctx.loadTable(tableResRef);
	if (!tab) return FX_RESULT.NOT_APPLIED;
	const cnt = tab.getRowCount() - 1;
	if (cnt < 2) return FX_RESULT.NOT_APPLIED;
	const real = ctx.roll(1, cnt, -1); // RAND(0, cnt - 1)
	const resrefs = [tab.queryField(0, 0), tab.queryField(0, 1)];
	for (let i = 0; i < cnt; i++) {
		const p = { x: tab.queryFieldSigned(i + 1, 0), y: tab.queryFieldSigned(i + 1, 1) };
		ctx.summonCreature(
			resrefs[real !== i ? 1 : 0],
			fx.Resource2,
			owner,
			target,
			p,
			EAM_DEFAULT,
			0,
			null,
			false,
		);
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_call_lightning (IWDOpcodes.cpp:3066–3104) — IWD2/HOW Call Lightning: periodically strike a
 * random seen enemy with the resource spell or electricity dice. Reviewed
 * against upstream r1456. */

function fx_call_lightning(_owner, target, fx, ctx) {
	// this effect ceases to affect dead targets (probably on frozen and stoned too)
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	let ret = FX_RESULT.APPLIED;
	const map = target.getCurrentArea();
	if (!map) return ret;
	if (fx.Parameter1 <= 1) ret = FX_RESULT.NOT_APPLIED;
	// timing
	fx.TimingMode = FX_DURATION.DELAY_PERMANENT;
	fx.Duration = ctx.getGameTime() + 10 * ctx.roundSec();
	fx.Parameter1--;
	// calculate victim (an opponent of target)
	const victim = map.getRandomEnemySeen(target);
	if (!victim) {
		ctx.displayConstantStringName(HCStrings.LightningDissipate, GUIColors.WHITE, target);
		return ret;
	}
	// iwd2 style
	if (fx.Resource) {
		ctx.applySpell(fx.Resource, victim, target, fx.Power);
		return ret;
	}
	// how style
	victim.damage(
		ctx.roll(fx.DiceThrown, fx.DiceSides, 0), // DICE_ROLL(0)
		DAMAGE.DAMAGE_ELECTRICITY,
		target,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	return ret;
}

const AT_OUTDOOR = 1; // Map.h:69 (MapEnv)

const AT_DAYNIGHT = 2; // Map.h:70

const AT_EXTENDED_NIGHT = 0x40; // Map.h:75

/** fx_day_blindness (IWDOpcodes.cpp:2793–2841) — IWD2 Day Blindness: daylight penalties for
 * dark elves / duergar. Reviewed against upstream r1456. */

function fx_day_blindness(owner, target, fx, ctx) {
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	// extended night IS needed, even though IWD2's extended night isn't the same as
	// in BG2 (no separate tileset)
	if ((map.AreaType & (AT_OUTDOOR | AT_DAYNIGHT | AT_EXTENDED_NIGHT)) === AT_EXTENDED_NIGHT)
		return FX_RESULT.NOT_APPLIED;
	// drop the effect when day came
	if (!ctx.getGame()?.isDay?.()) return FX_RESULT.NOT_APPLIED;
	// don't let it work twice
	if (target.setSpellState(OpcodeParams.SS_DAYBLINDNESS)) return FX_RESULT.NOT_APPLIED;
	// medium hack (better than original); the original used explicit race/subrace values
	let penalty;
	// the original engine let the effect stay on non-affected races, doing the same so
	// the spell state sticks
	if (ctx.checkIWDTargeting(owner, target, 0, 82, fx))
		penalty = 1; // dark elf
	else if (ctx.checkIWDTargeting(owner, target, 0, 84, fx))
		penalty = 2; // duergar
	else return FX_RESULT.APPLIED;
	target.addPortraitIcon(PI.DAYBLINDNESS);
	// saving throw penalty (bigger is better in iwd2)
	handleSaveBoni(target, -penalty, fx.TimingMode, ctx);
	target.ToHit.HandleFxBonus(-penalty, false);
	// decrease all skills by the penalty
	for (let i = 0; i < 32; i++) {
		const stat = target.getSkillStat(i);
		if (stat < 0) break;
		STAT_SUB(target, stat, penalty);
	}
	return FX_RESULT.APPLIED;
}

/** fx_soul_eater (IWDOpcodes.cpp:1355–1405) — IWD2 Soul Eater: soul damage; on a kill summon a
 * souleatr and grant the caster +1 str/dex/con for a turn. Reviewed against upstream r1456. */

function fx_soul_eater(owner, target, fx, ctx) {
	if (target.getStat(IE.IE_EXTSTATE_ID) & IE.EXTSTATE_EYE_SPIRIT) {
		target.fxqueue.removeAllEffects("EyeOfTheSpirit");
		target.spellbook.removeSpell(SevenEyes[4]); // EYE_SPIRIT
		target.setBaseBit(IE.IE_EXTSTATE_ID, IE.EXTSTATE_EYE_SPIRIT, false);
		return FX_RESULT.ABORT;
	}
	// Soul Eater has no effect on undead, constructs, and elemental creatures, but
	// this is handled in the spells via fx_resist_spell_and_message
	let damage = fx.Parameter1;
	// the how spell has it set to 0, so use the damage from the description
	if (!damage) damage = ctx.roll(3, 8, 0);
	target.damage(
		damage,
		DAMAGE.DAMAGE_SOULEATER,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	// the original checked IE_GENERAL for GEN_DEAD, but we set both at the same time
	if (target.getInternalFlag() & IF.REALLYDIED) {
		const [monster, , areahit] = ctx.getResRefFrom2DA("souleatr");
		// the monster should appear near the effect position
		const newfx = ctx.createUnsummonEffect(fx);
		ctx.summonCreature(
			monster,
			areahit,
			owner,
			target,
			fx.Pos,
			EAM_SOURCEALLY,
			fx.Parameter1,
			newfx,
		);
		// for each kill the caster receives a +1 bonus to Str, Dex and Con for 1 turn
		const actor = owner instanceof Actor ? owner : null;
		if (actor) {
			for (const ref of ["StrengthModifier", "DexterityModifier", "ConstitutionModifier"]) {
				// CreateEffect per stat, not a copy (IWDOpcodes.cpp:1391/1395/1399).
				const bonus = ctx.createEffect(ref, 1, MOD_TYPE.ADDITIVE, FX_DURATION.INSTANT_LIMITED);
				bonus.Duration = ctx.turnSec();
				ctx.applyEffect(bonus, actor, owner);
			}
		}
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_cloak_of_fear (IWDOpcodes.cpp:1196–1243) — IWD2/HOW Cloak of Fear: periodic fear gaze on
 * nearby actors (or the resource spell). Reviewed against upstream r1456. */

function fx_cloak_of_fear(owner, target, fx, ctx) {
	// if the target is dead, this effect ceases to exist
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	if (!fx.Parameter1) return FX_RESULT.NOT_APPLIED;
	if (target.getStat(IE.IE_EXTSTATE_ID) & IE.EXTSTATE_EYE_MIND) {
		target.fxqueue.removeAllEffects("EyeOfTheMind");
		target.spellbook.removeSpell(SevenEyes[0]); // EYE_MIND
		target.setBaseBit(IE.IE_EXTSTATE_ID, IE.EXTSTATE_EYE_MIND, false);
		return FX_RESULT.ABORT;
	}
	// timing (set up next fire)
	fx.TimingMode = FX_DURATION.DELAY_PERMANENT;
	// not rounds, that's the total duration!
	fx.Duration = ctx.getGameTime() + 3 * ctx.defaultTicksPerSec;
	fx.Parameter1--;
	// iwd2 style
	if (fx.Resource) {
		ctx.applySpell(fx.Resource, target, owner, fx.Power);
		return FX_RESULT.APPLIED;
	}
	// collect targets and apply effect on targets
	const area = target.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	let i = area.getActorCount(true);
	while (i--) {
		const victim = area.getActor(i, true);
		if (target === victim) continue;
		if (personalDistance(target, victim) < 20) {
			// how style (probably better would be to provide effcof.spl) — CreateEffect,
			// not a copy (IWDOpcodes.cpp:1236).
			const newfx = ctx.createEffect("UmberHulkGaze", 0, 8, FX_DURATION.INSTANT_PERMANENT);
			newfx.Power = fx.Power;
			// upstream applies to the target, not the victim (kept verbatim)
			ctx.applyEffect(newfx, target, owner);
		}
	}
	return FX_RESULT.APPLIED;
}

/** fx_effects_on_struck (IWDOpcodes.cpp:2645–2663) — when struck, cast the resource spell back at
 * the last hitter if a hitby trigger matches and it is in spell range. Reviewed
 * against upstream r1456. */

function fx_effects_on_struck(owner, target, fx, ctx) {
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	const actor = map.getActorByGlobalID(target.objects.LastHitter);
	if (!actor) return FX_RESULT.APPLIED;
	const entry = target.getMatchingTrigger(TRIGGER.hitby, TEF_PROCESSED_EFFECTS);
	if (entry) {
		const dist = ctx.getSpellDistance(fx.Resource, target, actor.Pos);
		if (!dist) return FX_RESULT.APPLIED;
		if (personalDistance(target, actor) > dist) return FX_RESULT.APPLIED;
		ctx.applySpell(fx.Resource, actor, owner, fx.Power);
	}
	return FX_RESULT.APPLIED;
}

/** fx_animal_rage (IWDOpcodes.cpp:1508–1563) — IWD2 Animal Rage: spell-state mode, or the
 * berserk check + attack the first enemy in sight. Reviewed against upstream r1456. */

function fx_animal_rage(_owner, target, fx, ctx) {
	// param2==1 sets only the spell state
	if (fx.Parameter2) {
		target.setSpellState(OpcodeParams.SS_ANIMALRAGE);
		target.extstateSet(IE.EXTSTATE_ANIMAL_RAGE);
		return FX_RESULT.APPLIED;
	}
	// the state check is done after the parameter differentiation (original quirk)
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	// param2==0 doesn't set the spell state
	// don't do anything if already berserking
	if (target.getStat(IE.IE_BERSERKSTAGE1)) return FX_RESULT.APPLIED;
	// it has 5% of going berserk
	STAT_SET(target, IE.IE_CHECKFORBERSERK, 1);
	// and attacks the first enemy in sight; timing
	if (ctx.getGameTime() % 6) return FX_RESULT.APPLIED;
	// if enemy is in sight, attack them
	if (!target.objects.LastTarget) {
		// depends on whom it considers enemy
		const eaValue = target.getStat(IE.IE_EA) < IE.EA_EVILCUTOFF ? IE.EA_ENEMY : IE.EA_ALLY;
		const enemy = { objectParameter: { objectFields: [eaValue] } };
		// see the nearest enemy
		if (ctx.seeCore(target, enemy, 4)) {
			target.faceTarget(target.getCurrentArea()?.getActorByGlobalID(target.objects.LastSeen));
		}
	}
	return FX_RESULT.APPLIED;
}

/** fx_cleave (IWDOpcodes.cpp:2924–2965) — IWD2 Cleave feat: on kill, redirect the attack count to
 * a nearby enemy and swing again. Reviewed against upstream r1456. */

function fx_cleave(_owner, target, fx, ctx) {
	// just remain dormant after first apply for the remaining duration (possibly
	// disabling more cleaves)
	if (!fx.FirstApply) return FX_RESULT.APPLIED;
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	// reset attackcount to a previous number and hack the current opponent to another
	// enemy nearby; SeeCore returns the closest living enemy
	const eaValue = target.getStat(IE.IE_EA) < IE.EA_EVILCUTOFF ? IE.EA_ENEMY : IE.EA_ALLY;
	const enemies = { objectParameter: { objectFields: [eaValue] } };
	if (ctx.seeCore(target, enemies, 4)) {
		const enemy = map.getActorByGlobalID(target.objects.LastSeen);
		const weaponRange = target.getWeaponRange(target.usedLeftHand);
		if (enemy && withinPersonalRange(enemy, target, weaponRange)) {
			target.attackcount = fx.Parameter1;
			target.Timers.lastAttack = 0;
			target.Timers.nextAttack = ctx.getGameTime();
			target.faceTarget(enemy);
			target.objects.LastTarget = target.objects.LastSeen;
			target.objects.LastTargetPersistent = target.objects.LastSeen;
			target.performAttack(ctx.getGameTime());
			// Cleave feat adds another level attack; uses the max tohit bonus (tested),
			// but the game always displayed "level 1"
			const oldFeedBack = ctx.getDictionaryValue("EnableRollFeedback", 0);
			ctx.setDictionaryValue("EnableRollFeedback", 1);
			ctx.displayRollStringName(ieStrRef.ROLL20, GUIColors.WHITE, target, target.ToHit.GetTotal());
			ctx.setDictionaryValue("EnableRollFeedback", oldFeedBack);
			// linger around for more
			return FX_RESULT.APPLIED;
		}
	}
	// no opponent found, nothing to do
	return FX_RESULT.NOT_APPLIED;
}

/** fx_control_undead (IWDOpcodes.cpp:1124–1192) — IWD2 Control Undead: charm/dominate an undead
 * creature (blood rage / prot-from-evil immune). Reviewed against upstream r1456. */

function fx_control_undead(owner, target, fx, ctx) {
	// blood rage berserking gives immunity to charm (in iwd2)
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED;
	// protection from evil gives immunity to charm (in iwd2)
	if (target.hasSpellState(OpcodeParams.SS_PROTFROMEVIL)) return FX_RESULT.NOT_APPLIED;
	if (fx.Parameter1 && target.getStat(IE.IE_GENERAL) !== fx.Parameter1)
		return FX_RESULT.NOT_APPLIED;
	if (target.getStat(IE.IE_EXTSTATE_ID) & IE.EXTSTATE_EYE_MIND) {
		target.fxqueue.removeAllEffects("EyeOfTheMind");
		target.spellbook.removeSpell(SevenEyes[0]); // EYE_MIND
		target.setBaseBit(IE.IE_EXTSTATE_ID, IE.EXTSTATE_EYE_MIND, false);
		return FX_RESULT.ABORT;
	}
	let enemyally = true;
	const caster = target.getCurrentArea()?.getActorByGlobalID(fx.CasterID);
	const caster2 = caster instanceof Actor ? caster : null;
	if (caster2) enemyally = caster2.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF; // or evilcutoff?
	// do this only on first use
	if (fx.FirstApply) {
		const actor = owner instanceof Actor ? owner : null;
		if (actor) {
			fx.CasterID = actor.getGlobalID();
			enemyally = actor.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF; // or evilcutoff?
		}
		switch (fx.Parameter2) {
			case 0: // charmed (target neutral after charm)
				ctx.displayConstantStringName(HCStrings.Charmed, GUIColors.WHITE, target);
				break;
			case 1: // charmed (target hostile after charm)
				ctx.displayConstantStringName(HCStrings.Charmed, GUIColors.WHITE, target);
				target.setBase(IE.IE_EA, IE.EA_ENEMY);
				break;
			case 2: // controlled by cleric
				ctx.displayConstantStringName(HCStrings.Controlled, GUIColors.WHITE, target);
				target.setSpellState(OpcodeParams.SS_DOMINATION);
				break;
			case 3: // controlled by cleric (hostile after charm)
				ctx.displayConstantStringName(HCStrings.Controlled, GUIColors.WHITE, target);
				target.setBase(IE.IE_EA, IE.EA_ENEMY);
				target.setSpellState(OpcodeParams.SS_DOMINATION);
				break;
			case 4: // turn undead
				ctx.displayConstantStringName(HCStrings.Controlled, GUIColors.WHITE, target);
				target.setBase(IE.IE_EA, IE.EA_ENEMY);
				target.setStat(IE.IE_MORALE, 0, 0);
				target.setSpellState(OpcodeParams.SS_DOMINATION);
				break;
		}
	}
	target.stateSet(IE.STATE_CHARMED);
	target.setStat(IE.IE_EA, enemyally ? IE.EA_ENEMY : IE.EA_CHARMED, 1); // STAT_SET_PCF
	// don't stick if permanent
	return FX_RESULT.PERMANENT;
}

/** fx_control (IWDOpcodes.cpp:2188–2230) — IWD2 Control (charm): prot-from-evil deflects,
 * slippery-mind save, then charm with the caster's EA alignment. Reviewed
 * against upstream r1456. */

function fx_control(_owner, target, fx, ctx) {
	// prot from evil deflects it
	if (target.fxqueue.hasEffect("ProtectionFromEvil")) return FX_RESULT.NOT_APPLIED;
	// check for slippery mind feat success
	if (fx.FirstApply && target.hasFeat(Feat.SlipperyMind)) {
		fx.Parameter3 = 1;
		fx.Parameter4 = ctx.getGameTime() + ctx.roundSec();
	}
	if (fx.Parameter3 && fx.Parameter4 < ctx.getGameTime()) {
		fx.Parameter3 = 0;
		if (target.getSavingThrow(4, 0, fx)) return FX_RESULT.NOT_APPLIED;
	}
	let enemyally = true;
	// GetCasterObject() (EffectQueue.h:83)
	const caster = ctx.getGame()?.getActorByGlobalID?.(fx.CasterID);
	const actor = caster instanceof Actor ? caster : null;
	if (actor) enemyally = actor.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF;
	if (fx.FirstApply) {
		switch (fx.Parameter2) {
			case 0:
				ctx.displayConstantStringName(HCStrings.Charmed, GUIColors.WHITE, target);
				break;
			case 1:
				ctx.displayConstantStringName(HCStrings.DireCharmed, GUIColors.WHITE, target);
				break;
			default:
				ctx.displayConstantStringName(HCStrings.Controlled, GUIColors.WHITE, target);
				break;
		}
	}
	target.stateSet(IE.STATE_CHARMED);
	target.setStat(IE.IE_EA, enemyally ? IE.EA_ENEMY : IE.EA_CHARMED, 0); // STAT_SET
	return FX_RESULT.APPLIED;
}

/** buildIwdOpcodes(ctx) — the EffectDesc registration table for this slice. */
export function buildIwdOpcodes(ctx = {}) {
	const c = {
		hasFeature: () => false,
		roll: (d, _s, adj) => (adj | 0) + d,
		resolveEffect: () => -1,
		getGameTime: () => 0,
		getGame: () => ({ locals: {} }),
		getResRefFrom2DA: () => ["", "", ""],
		createUnsummonEffect: () => ({}),
		summonCreature: () => {},
		roundSec: () => 6,
		turnSec: () => 60,
		defaultTicksPerSec: 15, // core->Time.defaultTicksPerSec (a value, not a call)
		createEffect: () => ({}),
		applyEffect: () => {},
		checkIWDTargeting: () => false,
		createEffectCopy: () => ({}),
		useAsLibrary: false, // core->config.UseAsLibrary is a bool (IWDOpcodes.cpp:1074)
		displayConstantStringNameString: () => {},
		displayConstantStringName: () => {},
		getListFrom2DA: () => [],
		applySpell: () => {},
		playSound: () => {},
		loadTable: () => null,
		getSpellDistance: () => 0,
		seeCore: () => 0,
		getDictionaryValue: (_key, def) => def,
		setDictionaryValue: () => {},
		setDictionary: () => {},
		getCasterObject: () => null,
		getSpell: () => null,
		getProjectileByIndex: () => null,
		makeQueue: null,
		makeEffectQueue: null,
		applyEffectQueue: null,
		displayStringName: () => {},
		displayRollStringName: () => {},
		...ctx,
	};
	const wrap = (fn) => (owner, target, fx) => fn(owner, target, fx, c);
	return [
		makeEffectDesc("DrawUponHolyMight", wrap(fx_draw_upon_holy_might), 0, -1),
		makeEffectDesc("IronSkins", wrap(fx_ironskins), 0, -1),
		makeEffectDesc("ColdDamage", wrap(fx_cold_damage), EFFECT_FLAGS.DICED, -1),
		makeEffectDesc("CrushingDamage", wrap(fx_crushing_damage), EFFECT_FLAGS.DICED, -1),
		makeEffectDesc("VampiricTouch", wrap(fx_vampiric_touch), EFFECT_FLAGS.DICED, -1),
		makeEffectDesc("ChillTouch", wrap(fx_chill_touch), 0, -1),
		makeEffectDesc("ChillTouchPanic", wrap(fx_chill_touch_panic), 0, -1),
		makeEffectDesc("Recitation", wrap(fx_recitation), 0, -1),
		makeEffectDesc("RecitationBad", wrap(fx_recitation_bad), 0, -1),
		makeEffectDesc("RemoveEffects", wrap(fx_remove_effects), 0, -1),
		makeEffectDesc("Color:FadeRGB", wrap(fx_fade_rgb), 0, -1),
		makeEffectDesc("LichTouch", wrap(fx_lich_touch), EFFECT_FLAGS.NO_LEVEL_CHECK, -1),
		makeEffectDesc("BlindingOrb", wrap(fx_blinding_orb), EFFECT_FLAGS.DICED, -1),
		makeEffectDesc("ACVsDamageTypeModifierIWD2", wrap(fx_ac_vs_damage_type_modifier_iwd2), 0, -1),
		makeEffectDesc("AnimateDead", wrap(fx_animate_dead), 0, -1),
		makeEffectDesc("SummonMonster2", wrap(fx_summon_monster2), EFFECT_FLAGS.NO_ACTOR, -1),
		makeEffectDesc(
			"IWDMonsterSummoning",
			wrap(fx_iwd_monster_summoning),
			EFFECT_FLAGS.DICED | EFFECT_FLAGS.NO_ACTOR,
			-1,
		),
		makeEffectDesc(
			"SummonShadowMonster",
			wrap(fx_summon_shadow_monster),
			EFFECT_FLAGS.NO_ACTOR,
			-1,
		),
		makeEffectDesc("BurningBlood", wrap(fx_burning_blood), EFFECT_FLAGS.DICED, -1),
		makeEffectDesc("BurningBlood2", wrap(fx_burning_blood2), EFFECT_FLAGS.NO_LEVEL_CHECK, -1),
		makeEffectDesc("SalamanderAura", wrap(fx_salamander_aura), 0, -1),
		makeEffectDesc("UmberHulkGaze", wrap(fx_umberhulk_gaze), 0, -1),
		makeEffectDesc("ZombieLordAura", wrap(fx_zombielord_aura), 0, -1),
		makeEffectDesc("AvatarRemoval", wrap(fx_avatar_removal), 0, -1),
		makeEffectDesc("EyeOfTheMind", wrap(fx_eye_of_the_mind), 0, -1),
		makeEffectDesc("EyeOfTheSword", wrap(fx_eye_of_the_sword), 0, -1),
		makeEffectDesc("EyeOfTheMage", wrap(fx_eye_of_the_mage), 0, -1),
		makeEffectDesc("EyeOfVenom", wrap(fx_eye_of_venom), 0, -1),
		makeEffectDesc("EyeOfTheSpirit", wrap(fx_eye_of_the_spirit), 0, -1),
		makeEffectDesc("EyeOfFortitude", wrap(fx_eye_of_fortitude), 0, -1),
		makeEffectDesc("EyeOfStone", wrap(fx_eye_of_stone), 0, -1),
		makeEffectDesc("RemoveSevenEyes", wrap(fx_remove_seven_eyes), 0, -1),
		makeEffectDesc("UseMagicDeviceModifier", wrap(fx_use_magic_device_modifier), 0, -1),
		makeEffectDesc("AnimalEmpathyModifier", wrap(fx_animal_empathy_modifier), 0, -1),
		makeEffectDesc("BluffModifier", wrap(fx_bluff_modifier), 0, -1),
		makeEffectDesc("ConcentrationModifier", wrap(fx_concentration_modifier), 0, -1),
		makeEffectDesc("DiplomacyModifier", wrap(fx_diplomacy_modifier), 0, -1),
		makeEffectDesc("IntimidateModifier", wrap(fx_intimidate_modifier), 0, -1),
		makeEffectDesc("SearchModifier", wrap(fx_search_modifier), 0, -1),
		makeEffectDesc("SpellcraftModifier", wrap(fx_spellcraft_modifier), 0, -1),
		makeEffectDesc("SuppressHP", wrap(fx_suppress_hp), 0, -1),
		makeEffectDesc("Hopelessness", wrap(fx_hopelessness), 0, -1),
		makeEffectDesc("Nausea", wrap(fx_nausea), 0, -1),
		makeEffectDesc("Enfeeblement", wrap(fx_enfeeblement), 0, -1),
		makeEffectDesc("FireShield", wrap(fx_fireshield), 0, -1),
		makeEffectDesc("DeathWard", wrap(fx_death_ward), 0, -1),
		makeEffectDesc("BarkSkin", wrap(fx_barkskin), 0, -1),
		makeEffectDesc("FreeAction2", wrap(fx_free_action_iwd2), 0, -1),
		makeEffectDesc("HolyPower", wrap(fx_holy_power), 0, -1),
		makeEffectDesc("RighteousWrath", wrap(fx_righteous_wrath), 0, -1),
		makeEffectDesc("SlipperyMind", wrap(fx_slippery_mind), 0, -1),
		makeEffectDesc("Bane", wrap(fx_bane), 0, -1),
		makeEffectDesc("LowerResistance", wrap(fx_lower_resistance), 0, -1),
		makeEffectDesc("SmiteEvil", wrap(fx_smite_evil), 0, -1),
		makeEffectDesc("Unconsciousness", wrap(fx_unconsciousness), 0, -1),
		makeEffectDesc("BleedingWounds", wrap(fx_bleeding_wounds), 0, -1),
		makeEffectDesc("CutScene", wrap(fx_cutscene), EFFECT_FLAGS.NO_ACTOR, -1),
		makeEffectDesc("ProtectionFromEvil", wrap(fx_protection_from_evil), 0, -1),
		makeEffectDesc("ArmorOfFaith", wrap(fx_armor_of_faith), 0, -1),
		makeEffectDesc("PowerAttack", wrap(fx_power_attack), 0, -1),
		makeEffectDesc("Expertise", wrap(fx_expertise), 0, -1),
		makeEffectDesc("ArterialStrike", wrap(fx_arterial_strike), 0, -1),
		makeEffectDesc("HamString", wrap(fx_hamstring), 0, -1),
		makeEffectDesc("RapidShot", wrap(fx_rapid_shot), 0, -1),
		makeEffectDesc("DamageReduction", wrap(fx_damage_reduction), 0, -1),
		makeEffectDesc("HeroicInspiration", wrap(fx_heroic_inspiration), 0, -1),
		makeEffectDesc("MissileDamageReduction", wrap(fx_missile_damage_reduction), 0, -1),
		makeEffectDesc("Blink", wrap(fx_blink), 0, -1),
		makeEffectDesc("Disguise", wrap(fx_disguise), 0, -1),
		makeEffectDesc("Prayer2", wrap(fx_prayer), 0, -1),
		makeEffectDesc("Curse2", wrap(fx_curse), 0, -1),
		makeEffectDesc("TensersTransformation", wrap(fx_tenser_transformation), 0, -1),
		makeEffectDesc("GlobeInvulnerability", wrap(fx_globe_invulnerability), 0, -1),
		makeEffectDesc("StormShell", wrap(fx_storm_shell), 0, -1),
		makeEffectDesc("Aegis", wrap(fx_aegis), 0, -1),
		makeEffectDesc("TortoiseShell", wrap(fx_tortoise_shell), 0, -1),
		makeEffectDesc("ResilientSphere", wrap(fx_resilient_sphere), 0, -1),
		makeEffectDesc("ProtectionFromElements", wrap(fx_protection_from_elements), 0, -1),
		makeEffectDesc("EnergyDrain", wrap(fx_energy_drain), 0, -1),
		makeEffectDesc("ExecutionerEyes", wrap(fx_executioner_eyes), 0, -1),
		makeEffectDesc("AlicornLance", wrap(fx_alicorn_lance), 0, -1),
		makeEffectDesc("EntropyShield", wrap(fx_entropy_shield), 0, -1),
		makeEffectDesc("BeholderDispelMagic", wrap(fx_beholder_dispel_magic), 0, -1),
		makeEffectDesc("JackalWereGaze", wrap(fx_jackalwere_gaze), 0, -1),
		makeEffectDesc("SummonAlly", wrap(fx_summon_ally), EFFECT_FLAGS.NO_ACTOR, -1),
		makeEffectDesc("SummonEnemy", wrap(fx_summon_enemy), EFFECT_FLAGS.NO_ACTOR, -1),
		makeEffectDesc("Overlay2", wrap(fx_overlay_iwd), 0, -1),
		makeEffectDesc("VisualEffectIWD2", wrap(fx_visual_effect_iwd2), 0, -1),
		makeEffectDesc("PersistentUseEffectList", wrap(fx_persistent_use_effect_list), 0, -1),
		makeEffectDesc(
			"SummonCreature2",
			wrap(fx_summon_creature2),
			EFFECT_FLAGS.DICED | EFFECT_FLAGS.PRESET_TARGET,
			-1,
		),
		makeEffectDesc("Restoration", wrap(fx_restoration), 0, -1),
		makeEffectDesc("BarbarianRage", wrap(fx_barbarian_rage), 0, -1),
		makeEffectDesc("VitriolicSphere", wrap(fx_vitriolic_sphere), EFFECT_FLAGS.DICED, -1),
		makeEffectDesc("ShroudOfFlame", wrap(fx_shroud_of_flame), 0, -1),
		makeEffectDesc("ShroudOfFlame2", wrap(fx_shroud_of_flame2), 0, -1),
		makeEffectDesc("RodOfSmithing", wrap(fx_rod_of_smithing), 0, -1),
		makeEffectDesc("MaceOfDisruption", wrap(fx_mace_of_disruption), 0, -1),
		makeEffectDesc("HarpyWail", wrap(fx_harpy_wail), 0, -1),
		makeEffectDesc("SummonPomab", wrap(fx_summon_pomab), 0, -1),
		makeEffectDesc("CallLightning", wrap(fx_call_lightning), 0, -1),
		makeEffectDesc("DayBlindness", wrap(fx_day_blindness), 0, -1),
		makeEffectDesc("SoulEater", wrap(fx_soul_eater), EFFECT_FLAGS.NO_LEVEL_CHECK, -1),
		makeEffectDesc("CloakOfFear", wrap(fx_cloak_of_fear), 0, -1),
		makeEffectDesc("EffectsOnStruck", wrap(fx_effects_on_struck), 0, -1),
		makeEffectDesc("AnimalRage", wrap(fx_animal_rage), 0, -1),
		makeEffectDesc("Cleave", wrap(fx_cleave), 0, -1),
		makeEffectDesc("ControlUndead", wrap(fx_control_undead), 0, -1),
		makeEffectDesc("ControlUndead2", wrap(fx_control_undead), 0, -1),
		makeEffectDesc("Control2", wrap(fx_control), 0, -1),
		// Handlers ported earlier but never named in this table (r1514). Upstream binds every
		// opcode by name from effects.ids, so a missing EffectDesc is an unreachable opcode —
		// the ports below were dead code until these four entries existed.
		makeEffectDesc("TurnUndead2", wrap(fx_turn_undead2), 0, -1), // IWDOpcodes.cpp:206
		makeEffectDesc("TurnUndead3", wrap(fx_turn_undead3), 0, -1), // IWDOpcodes.cpp:279
		makeEffectDesc("AreaEffect", wrap(fx_area_effect), EFFECT_FLAGS.NO_ACTOR, -1), // IWDOpcodes.cpp:241
		makeEffectDesc("ProjectileUseEffectList", wrap(fx_projectile_use_effect_list), 0, -1), // IWDOpcodes.cpp:251
	];
}
