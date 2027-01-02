// GemRB port metadata (generated)
// Upstream: plugins/FXOpcodes/FXOpcodes.cpp
// Purpose: Apply the shared Infinity Engine spell and item effect opcodes.
// Readiness: 99% (partial)
// Priority: wave 3
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/FXOpcodes handlers (round 329, wave 3, extended every
// wave since). Every active EffectDesc row in FXOpcodes.cpp is registered here under the same
// handler name (375/375, 0 missing — wave-14 census §4.1), riding the Actor NewStat/NewBase
// engine + the OpcodeRegistry dispatch; the file's other declared functions (the helper limb:
// GetEffect/ResolveEffect-style statics) are what the ledger's 375/666 partial figure counts.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The EffectFunction signature is (Owner, target, fx) → FX_RESULT (EffectQueue.h:
// 116). The global reads upstream handlers make (core->HasFeature, core->Roll,
// gamedata->GetSpellAbilityDie, EffectRef resolution) arrive via the `ctx`
// captured by buildFxOpcodes — keeping the 3-arg dispatch signature faithful.
//
// STAT_MOD/BASE_MOD/STAT_BIT_OR macros (EffectQueue.h:87–118) map to the Actor
// methods. Handlers return FX_RESULT values.

import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { FX_DURATION, FX_TARGET, MAX_TIMING_MODE } from "@gemrb-js/formats/core/Effect.js";
import { GFFlags, setBits } from "@gemrb-js/formats/core/globals.js";
import { resRefEquals, variableEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	clampToOrientation,
	getOrient,
	MAX_ORIENT,
	reflectOrientation,
} from "@gemrb-js/formats/core/Orientation.js";
import { RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import {
	Color,
	ColorBlack,
	ColorBlue,
	ColorGreen,
	ColorMagenta,
	ColorRed,
	ColorWhite,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { getSpellDistance, IE_SPL, resolveSpellNumber } from "@gemrb-js/formats/core/Spell.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { AV_BUFFET_IMMUNITY } from "../../core/CharAnimations.js";
import {
	distance,
	personalDistanceScriptables,
	ScriptableType,
	withinPersonalRange,
	withinRange,
} from "../../core/Core.js";
import { GUIColors } from "../../core/DisplayMessage.js";
import {
	BASE_ADD,
	BASE_MOD,
	BASE_MUL,
	BASE_SET,
	BASE_SUB,
	BNC,
	EFFECT_FLAGS,
	EffectQueue,
	FX_RESULT,
	IMM,
	matchIds,
	RL,
	STAT_ADD,
	STAT_BIT_OR,
	STAT_BIT_OR_PCF,
	STAT_MOD,
	STAT_MUL,
	STAT_SET,
	STAT_SET_PCF,
	STAT_SUB,
} from "../../core/EffectQueue.js";
import { SELECT_QUIET } from "../../core/Game.js";
import {
	ENEMY_SEES_ORIGIN,
	getNearestEnemyOf,
	getNearestOf,
	moveBetweenAreasCore,
	ORIGIN_SEES_ENEMY,
} from "../../core/GameScript/GSUtils.js";
import { DSF } from "../../core/GameScript/ScriptFlags.js";
import { getTokenDictionary } from "../../core/Interface.js"; // Interface.cpp:2021–2024
import {
	ASI,
	IE_INV_ITEM,
	Inventory,
	SLOT_EFFECT,
	SLOT_ONLYINVENTORY,
} from "../../core/Inventory.js";
import { makeEffectDesc } from "../../core/OpcodeRegistry.js";
import { PolymorphCache } from "../../core/PolymorphCache.js";
import { getStartOffsetFor, ProHeights, Projectile } from "../../core/Projectile.js";
import { Actor, DamageFlags, LR, MAX_STATS, MOD_TYPE, Modal } from "../../core/Scriptable/Actor.js";
import { IE_ANI } from "../../core/Scriptable/Movable.js";
import {
	IF,
	SCR,
	TEF_PROCESSED_EFFECTS,
	TRIGGER,
	TriggerEntry,
	UNSELECTABLE,
} from "../../core/Scriptable/Scriptable.js";
import { IE_VVC, P_HOLD } from "../../core/ScriptedAnimation.js";
import { eyesLeft, spendEye } from "../../core/SevenEyes.js";
import {
	HS_DEPLETE,
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_SONG,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	LS_MEMO,
	LS_STATS,
	MAX_SPELL_LEVEL,
} from "../../core/Spellbook.js";
import { corrects } from "../../games/index.js";
import { DAMAGE } from "../../includes/damages.js";
import { Feat } from "../../includes/ie_feats.js";
import { OpcodeParams, PI } from "../../includes/opcode_params.js";
import { OV } from "../../includes/overlays.js";
import { HCStrings } from "../../includes/strrefs.js";

/**
 * HandleBonus (FXOpcodes.cpp:883–897) — the save-throw / bonus-stat helper.
 * BG2 sets ReverseToHit=1 (gemrb.ini:146), so the SUB arms fire: a positive
 * (beneficial) Parameter1 LOWERS the descending save stat. INSTANT_PERMANENT
 * writes the base, otherwise the modified value.
 */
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

/** The five saving throws HandleBonus moves together, in upstream's order (FXOpcodes.cpp:6244–6248). */
const SAVE_STATS = [
	IE.IE_SAVEVSDEATH,
	IE.IE_SAVEVSWANDS,
	IE.IE_SAVEVSPOLY,
	IE.IE_SAVEVSBREATH,
	IE.IE_SAVEVSSPELL,
];

/**
 * The saving throw bonus of an effect that stays in the queue (returns FX_APPLIED).
 *
 * Port deviation (rule 25; DRAIN-SAVES-1): upstream passes the timing to HandleBonus
 * (FXOpcodes.cpp:1786–1790, 4227–4231, 6213–6217), so an INSTANT_PERMANENT one writes the
 * BASE saves — and, being kept, writes them again on every refresh. One hit of a vampire
 * (39 retail items drain with timing 1) ran the saves to the worst value in seconds, and
 * Restoration, which only removes the effect, could not bring them back. A kept effect
 * moves the current value alone and ends with its record.
 */
function handleHeldSaves(target, mod, ctx) {
	for (const stat of SAVE_STATS) handleBonus(target, stat, mod, FX_DURATION.INSTANT_LIMITED, ctx);
}

/**
 * HandlePercentageDamage (FXOpcodes.cpp:965–975) — on first apply of a percent
 * DoT, spread the total (% of max HP) across the remaining one-second intervals
 * by rewriting Parameter1 to the per-tick amount. Returns the total damage.
 */
export function handlePercentageDamage(fx, target, ctx) {
	let damage = 0;
	if (fx.Parameter2 === OpcodeParams.RPD_PERCENT && fx.FirstApply) {
		const ticksPerSec = ticksPerSecond(ctx);
		const gameTime = coreGameTime(ctx);
		// FXOpcodes.cpp:970–971 — ieDword sub wraps mod 2^32; stat_t*ieDword product wraps before the unsigned /100
		const seconds = Math.trunc(((fx.Duration - gameTime) >>> 0) / ticksPerSec);
		damage = Math.trunc((Math.imul(target.getStat(IE.IE_MAXHITPOINTS), fx.Parameter1) >>> 0) / 100);
		// seconds is >= 1 for a live duration; guard 0 to avoid a divide-by-zero
		fx.Parameter1 = Math.trunc(damage / (seconds || 1));
	}
	return damage;
}

/**
 * The save-throw modifiers (ops 33–37): HandleBonus + FX_PERMANENT. One body serves
 * five upstream functions — SaveVsDeathModifier (FXOpcodes.cpp:2151–2157),
 * SaveVsWandsModifier (FXOpcodes.cpp:2160–2166), SaveVsPolyModifier
 * (FXOpcodes.cpp:2169–2175), SaveVsBreathModifier (FXOpcodes.cpp:2178–2184) and
 * SaveVsSpellsModifier (FXOpcodes.cpp:2187–2193).
 */
function makeSaveModifier(stat) {
	return (_owner, target, fx, ctx) => {
		handleBonus(target, stat, fx.Parameter1, fx.TimingMode, ctx);
		return FX_RESULT.PERMANENT;
	};
}

/**
 * STAT_MOD-only modifiers that return FX_APPLIED (no saved base variant): one body
 * for HideInShadowsModifier (FXOpcodes.cpp:7582–7587) and DetectIllusionsModifier
 * (FXOpcodes.cpp:7590–7595).
 */
function makeStatModApplied(stat) {
	return (_owner, target, fx) => {
		STAT_MOD(target, stat, fx);
		return FX_RESULT.APPLIED;
	};
}

// The main-stat EffectRef names, indexed by (stat − IE_STR): str, strextra→str,
// int, wis, dex, con, chr (FXOpcodes.cpp HandleMainStatBonus).
const MAIN_STAT_REF_NAMES = [
	"StrengthModifier",
	"StrengthModifier",
	"IntelligenceModifier",
	"WisdomModifier",
	"DexterityModifier",
	"ConstitutionModifier",
	"CharismaModifier",
];

/**
 * HandleMainStatBonus (FXOpcodes.cpp) — the 3ed highest-bonus-wins rule. Inert
 * on BG2 (RULES_3ED false → early return); ported faithfully for iwd2.
 */
function handleMainStatBonus(target, stat, fx, ctx) {
	if (!ctx.hasFeature(GFFlags.RULES_3ED) || fx.Parameter2 !== MOD_TYPE.ADDITIVE) return;
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) return; // potion of holy transference
	let bonus = fx.Parameter1 | 0; // FXOpcodes.cpp:907 — `int bonus = fx->Parameter1`
	if (!bonus && fx.Parameter3 !== 0) {
		bonus = fx.Parameter3;
		fx.Parameter3 = 0;
	}
	if (!bonus) return;
	const effOpcode = ctx.resolveEffect(MAIN_STAT_REF_NAMES[stat - IE.IE_STR]);
	if (effOpcode < 0) return;
	if (target.fxqueue.countEffects(effOpcode, fx.Parameter1, fx.Parameter2) === 1) return;
	const maxMalus = target.fxqueue.maxParam1(effOpcode, false);
	const maxBonus = target.fxqueue.maxParam1(effOpcode, true);
	if (bonus > 0 && bonus > maxBonus) return;
	if (bonus < 0 && bonus < maxMalus) return;
	// not the extreme bonus — annul it this tick, stash for restore
	fx.Parameter1 = 0;
	fx.Parameter3 = bonus;
}

/**
 * The common main-ability modifier body (fx_intelligence/wisdom/constitution
 * _modifier): HandleMainStatBonus, then BASE_MOD (permanent) or STAT_MOD,
 * FX_PERMANENT. `pre` runs the per-stat quirks (STR/DEX/CHR).
 *
 * Six upstream functions share it: FXOpcodes.cpp:1271–1298 (charisma),
 * FXOpcodes.cpp:1351–1363 (constitution), FXOpcodes.cpp:1533–1551 (dexterity),
 * FXOpcodes.cpp:1726–1738 (intelligence), FXOpcodes.cpp:2352–2385 (strength),
 * FXOpcodes.cpp:2488–2500 (wisdom).
 */
function makeMainStatModifier(stat, pre) {
	return (_owner, target, fx, ctx) => {
		if (pre) pre(target, fx, ctx);
		handleMainStatBonus(target, stat, fx, ctx);
		if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) BASE_MOD(target, stat, fx);
		else STAT_MOD(target, stat, fx);
		return FX_RESULT.PERMANENT;
	};
}

// fx_strength_modifier quirk (FXOpcodes.cpp:2352): p2==3 → roll the spellpower
// die (how/pst); iwd clamps to 18. Inert on BG2 (p2 is 0/1/2).
function strPre(target, fx, ctx) {
	if (fx.Parameter2 === 3) {
		fx.Parameter1 = ctx.roll(1, ctx.getSpellAbilityDie(target, 1), 0);
		fx.Parameter2 = MOD_TYPE.ADDITIVE;
	}
	if (fx.Parameter2 === 3 && ctx.hasFeature(GFFlags.IWD_MAP_DIMENSIONS)) {
		const cap =
			fx.TimingMode === FX_DURATION.INSTANT_PERMANENT
				? target.getBase(IE.IE_STR)
				: target.getStat(IE.IE_STR);
		if (cap + fx.Parameter1 > 18) fx.Parameter1 = 18 - cap;
	}
}
// fx_dexterity_modifier quirk (how cat's grace).
function dexPre(target, fx, ctx) {
	if (fx.Parameter2 === 3) {
		fx.Parameter1 = ctx.roll(1, ctx.getSpellAbilityDie(target, 0), 0);
		fx.Parameter2 = 0;
	}
}
// fx_charisma_modifier quirk (pst non-stacking + diced Friends).
function chrPre(target, fx, ctx) {
	if (ctx.hasFeature(GFFlags.PST_STATE_FLAGS) && fx.SourceType === 2) {
		// FXOpcodes.cpp:1279–1283 calls RemoveAllEffects(ResRef), i.e. the SOURCE removal
		// (EffectQueue.cpp:1424) that also walks the spell's SPECIAL_UNDO features — not the
		// opcode overload. Passing the ResRef to removeAllEffects() resolved it as an effect
		// name, found nothing (-1) and returned, so the PST de-dup was dead.
		const tmp = fx.SourceRef;
		fx.SourceRef = "";
		target.fxqueue.removeAllEffectsBySource(tmp);
		fx.SourceRef = tmp;
	}
	if (fx.FirstApply === 1 && fx.Parameter1 === 0 && fx.Parameter2 === 0) {
		fx.Parameter1 = ctx.roll(fx.DiceThrown, fx.DiceSides, 0);
	}
}

// fx_ac_vs_damage_type_modifier per-type bits (FXOpcodes.cpp:1029–1040): the
// mask 1/2/4/8 → ACCRUSHING/ACMISSILE/ACPIERCING/ACSLASHING via HandleBonus.
// BG2 ReverseToHit=1 → SUB arms (round-308 dig); mask 0 generic + mask 16 cap
// are the ArmorClass-object paths (Actor AC slice, later) — here only the
// per-type bits, which write the modifier stats directly.
/**
 * `core->Time.defaultTicksPerSec` (FXOpcodes.cpp:3092–3095 and seven sibling sites). Upstream
 * reads a member of the Core object; a context without one is a boot bug, so the BG2 value is
 * the fallback but the refusal is named once (rule 12; wave-14 S4-05).
 */
let warnedTicksPerSec = false;
function ticksPerSecond(ctx) {
	const ticks = ctx.time?.defaultTicksPerSec;
	if (typeof ticks === "number" && ticks > 0) return ticks;
	if (!warnedTicksPerSec) {
		warnedTicksPerSec = true;
		log(
			LogLevel.WARNING,
			"FXOpcodes",
			"no Time.defaultTicksPerSec seam: timing effects with BG2's 15 ticks/s (FXOpcodes.cpp:3092–3095)",
		);
	}
	return 15;
}

/** `core->GetGame()->GameTime` (FXOpcodes.cpp:3090–3095). A missing game clock makes the
 * `GameTime % period` gates always fire, i.e. tick damage every cycle: name it once instead
 * of damaging silently (rule 12; wave-14 S4-05). */
let warnedGameTime = false;
function coreGameTime(ctx) {
	const time = ctx.game?.gameTime;
	if (typeof time === "number") return time;
	if (!warnedGameTime) {
		warnedGameTime = true;
		log(
			LogLevel.WARNING,
			"FXOpcodes",
			"no Game::GameTime seam: timed effect damage fires every cycle (FXOpcodes.cpp:3090–3095)",
		);
	}
	return 0;
}

const AC_TYPE_BITS = [
	[1, IE.IE_ACCRUSHINGMOD],
	[2, IE.IE_ACMISSILEMOD],
	[4, IE.IE_ACPIERCINGMOD],
	[8, IE.IE_ACSLASHINGMOD],
];
function fxAcVsDamageTypePerType(_owner, target, fx, ctx) {
	// fx_ac_vs_damage_type_modifier (FXOpcodes.cpp:987–1042)
	if (fx.IsVariable) {
		// has a second weapon or shield — cannot deflect arrows
		// FXOpcodes.cpp:990–998 calls these unconditionally — an Actor always owns its
		// inventory, and the optional chains hid a stub target instead of failing (wave-14 S4-04).
		const shield = target.inventory.getShieldSlot();
		if (shield > 0 && !target.inventory.isSlotEmpty(shield)) return FX_RESULT.APPLIED;
		// has a two-handed weapon equipped
		const wslot = Inventory.getWeaponSlot();
		if (wslot > 0) {
			const item = target.inventory.getSlotItem(wslot);
			if (item && item.Flags & IE_INV_ITEM.TWOHANDED) return FX_RESULT.APPLIED;
		}
	}
	const type = fx.Parameter2;
	if (type === 0) {
		// generic bonus
		target.AC.HandleFxBonus(fx.Parameter1, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
		return FX_RESULT.PERMANENT;
	}
	if (type === 16) {
		// natural AC — armor sets the natural cap (leather 8, plate 3, ...)
		if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) {
			if (target.AC.GetNatural() > (fx.Parameter1 | 0)) target.AC.SetNatural(fx.Parameter1);
		} else if (target.AC.GetTotal() > (fx.Parameter1 | 0)) {
			// fine-grained: reuse the deflection bonus (iwd2 has its own version)
			target.AC.SetDeflectionBonus((fx.Parameter1 | 0) - target.AC.GetNatural());
		}
		return FX_RESULT.INSERT;
	}
	for (const [bit, stat] of AC_TYPE_BITS) {
		if (type & bit) {
			// HandleBonus (FXOpcodes.cpp:884–899): ReverseToHit games subtract,
			// others add — not a hardcoded BG2 negation.
			handleBonus(target, stat, fx.Parameter1, fx.TimingMode, ctx);
		}
	}
	return FX_RESULT.PERMANENT;
}

/**
 * The shared BASE_MOD/STAT_MOD + FX_PERMANENT pattern (FXOpcodes.cpp) — used by
 * the elemental/physical resistances (registered with EFFECT_SPECIAL_UNDO) AND
 * the skill modifiers (OpenLocks/FindTraps/PickPockets/Fatigue/Intoxication/
 * Tracking, registered with flag 0). INSTANT_PERMANENT → BASE_MOD, else STAT_MOD.
 *
 * One body, sixteen upstream functions, each cited with its file name because the
 * census reads a range's first number only:
 * FXOpcodes.cpp:2078–2088 (acid), FXOpcodes.cpp:2091–2101 (cold),
 * FXOpcodes.cpp:2104–2114 (electricity), FXOpcodes.cpp:2117–2127 (fire),
 * FXOpcodes.cpp:3337–3345 (magical fire), FXOpcodes.cpp:3348–3356 (magical cold),
 * FXOpcodes.cpp:3359–3367 (slashing), FXOpcodes.cpp:3370–3378 (crushing),
 * FXOpcodes.cpp:3381–3389 (piercing), FXOpcodes.cpp:3392–3400 (missiles),
 * FXOpcodes.cpp:3403–3411 (OpenLocks), FXOpcodes.cpp:3414–3422 (FindTraps),
 * FXOpcodes.cpp:3425–3433 (PickPockets), FXOpcodes.cpp:3436–3444 (Fatigue),
 * FXOpcodes.cpp:3447–3455 (Intoxication), FXOpcodes.cpp:3458–3466 (Tracking).
 */
function makeBaseOrStatModifier(stat) {
	return (_owner, target, fx) => {
		if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) BASE_MOD(target, stat, fx);
		else STAT_MOD(target, stat, fx);
		return FX_RESULT.PERMANENT;
	};
}

// fx_lore_modifier (op 0x15) — mode 2 is "guaranteed identification" (absolute 100).
/** fxLoreModifier (FXOpcodes.cpp:1816–1832). */
function fxLoreModifier(_owner, target, fx) {
	let mode = fx.Parameter2;
	let value = fx.Parameter1;
	if (mode === 2) {
		mode = MOD_TYPE.ABSOLUTE;
		value = 100;
	}
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.newBase(IE.IE_LORE, value, mode);
	else target.newStat(IE.IE_LORE, value, mode);
	return FX_RESULT.PERMANENT;
}

// fx_luck_modifier (op 0x16) — pst dices it on first apply; else BASE/STAT_MOD.
/** fxLuckModifier (FXOpcodes.cpp:1835–1854). */
function fxLuckModifier(_owner, target, fx, ctx) {
	if (fx.FirstApply === 1 && fx.Parameter1 === 0 && fx.Parameter2 === 0) {
		fx.Parameter1 = ctx.roll(fx.DiceThrown, fx.DiceSides, 0);
	}
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) BASE_MOD(target, IE.IE_LUCK, fx);
	else STAT_MOD(target, IE.IE_LUCK, fx);
	return FX_RESULT.PERMANENT;
}

// fx_alchemy_modifier (op 0x3d) — p2: 0 add, 1 set, 2 set 100 (guaranteed).
/** fxAlchemyModifier (FXOpcodes.cpp:2748–2764). */
function fxAlchemyModifier(owner, target, fx, ctx) {
	if (corrects(ctx, "SPELLGLOW-1")) return fxFadeRGB(owner, target, fx);
	switch (fx.Parameter2) {
		case 0:
			STAT_ADD(target, IE.IE_ALCHEMY, fx.Parameter1);
			break;
		case 1:
			STAT_SET(target, IE.IE_ALCHEMY, fx.Parameter1);
			break;
		case 2:
			STAT_SET(target, IE.IE_ALCHEMY, 100);
			break;
		default:
			break;
	}
	return FX_RESULT.APPLIED;
}

// fx_magic_damage_resistance_modifier (op 31, FXOpcodes.cpp:2130) — no saved
// base variant, so always STAT_MOD + FX_APPLIED (not PERMANENT).
function fxMagicDamageResistance(_owner, target, fx) {
	STAT_MOD(target, IE.IE_MAGICDAMAGERESISTANCE, fx);
	return FX_RESULT.APPLIED;
}

// fx_magic_resistance_modifier (op 166, FXOpcodes.cpp) — STAT_MOD + FX_APPLIED;
// iwd2 monk Diamond Soul adds level×IsVariable on first apply.
function fxMagicResistance(_owner, target, fx, ctx) {
	if (ctx.hasFeature(GFFlags.RULES_3ED) && fx.FirstApply) {
		fx.Parameter1 += target.getMonkLevel() * fx.IsVariable; // FXOpcodes.cpp:5204
	}
	STAT_MOD(target, IE.IE_RESISTMAGIC, fx);
	return FX_RESULT.APPLIED;
}

// fx_poison_resistance_modifier (op 173, FXOpcodes.cpp) — EE always increments
// (additive), else STAT_MOD; FX_APPLIED.
/** fxPoisonResistance (FXOpcodes.cpp:5313–5323). */
function fxPoisonResistance(_owner, target, fx, ctx) {
	if (ctx.hasFeature(GFFlags.HAS_EE_EFFECTS))
		target.newStat(IE.IE_RESISTPOISON, fx.Parameter1, MOD_TYPE.ADDITIVE);
	else STAT_MOD(target, IE.IE_RESISTPOISON, fx);
	return FX_RESULT.APPLIED;
}

// --- state setters / cures (FXOpcodes.cpp) ---------------------------------

/**
 * The Eye of Fortitude (Seven Eyes) prelude shared by several state setters
 * (FXOpcodes.cpp:2200, 2403, 3060, 3279). Returns true → the caller ABORTs.
 * On BG2 the EyeOfFortitude ref is unregistered (resolveEffect → -2) and the
 * EXTSTATE bit is never set, so this is inert; ported faithfully for iwd2/pst.
 */
function eyeOfFortitude(target, ctx) {
	if (!target.extstateGet(IE.EXTSTATE_EYE_FORT)) return false;
	spendEye(target, OpcodeParams.EYE_FORT);
	return true;
}

// fx_set_nondetection_state (op 0x45) / fx_cure_nondetection_state (0x46)
/** fxSetNondetection (FXOpcodes.cpp:2937–2946). */
function fxSetNondetection(_o, target, fx) {
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.baseStateSet(IE.STATE_NONDET);
	else target.stateSet(IE.STATE_NONDET);
	return FX_RESULT.PERMANENT;
}
/** fxCureNondetection (FXOpcodes.cpp:2950–2956). */
function fxCureNondetection(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_NONDET);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Nondetection"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_berserk_state (0x04, FXOpcodes.cpp:1138).
function fxCureBerserk(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_BERSERK);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Berserk"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_blind_state (0x4b, FXOpcodes.cpp:3129).
function fxCureBlind(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_BLIND);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Blind"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_infravision_state (0x40, FXOpcodes.cpp:2811).
function fxCureInfravision(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_INFRA);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Infravision"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_poisoned_state (0x0b, FXOpcodes.cpp:1367) — all three steps in bg2/iwd2.
function fxCurePoison(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_POISONED);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Poisoned"));
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.POISONED);
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_diseased_state (0x4f, FXOpcodes.cpp:3275) — the disease bit is really
// STATE_DEACTIVATED, so it removes the effect directly; also cures feeblemind.
function fxCureDisease(_o, target, _fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Diseased"));
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.DISEASED);
	// also cures feeblemind, duplicating fx_cure_feebleminded_state
	target.baseStateCure(IE.STATE_FEEBLE);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Feeblemind"));
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.FEEBLEMIND);
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_confused_state (0xf2, FXOpcodes.cpp:6994) — HoW removes the confused
// icon; param2 disables icon removal (rigid thinking too).
function fxCureConfused(_o, target, fx, ctx) {
	target.baseStateCure(IE.STATE_CONFUSED);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Confused"));
	if (!fx.Parameter2) {
		target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.CONFUSED);
		target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.RIGID);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_frozen_state (0x0e, FXOpcodes.cpp:1522) — defrost revives to 1 HP.
function fxCureFrozen(_o, target, _fx) {
	if (target.stateGet(IE.STATE_FROZEN) && target.getStat(IE.IE_HITPOINTS) < 1) {
		target.setBase(IE.IE_HITPOINTS, 1);
	}
	target.baseStateCure(IE.STATE_FROZEN);
	return FX_RESULT.NOT_APPLIED;
}

// fx_set_silenced_state (op 0x26) / fx_cure_silenced_state (0x30)
/** fxSetSilenced (FXOpcodes.cpp:2196–2213). */
function fxSetSilenced(_o, target, fx, ctx) {
	if (eyeOfFortitude(target, ctx)) return FX_RESULT.ABORT;
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.baseStateSet(IE.STATE_SILENCED);
	else target.stateSet(IE.STATE_SILENCED);
	return FX_RESULT.PERMANENT;
}
/** fxCureSilenced (FXOpcodes.cpp:2479–2485). */
function fxCureSilenced(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_SILENCED);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Silenced"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_set_deaf_state (op 0x50) / fx_cure_deaf_state (0x51)
/** fxSetDeaf (FXOpcodes.cpp:3290–3307). */
function fxSetDeaf(_o, target, _fx, ctx) {
	if (eyeOfFortitude(target, ctx)) return FX_RESULT.ABORT;
	// adopted IWD2 method: spell failure handled internally via the spell state
	if (target.setSpellState(OpcodeParams.SS_DEAF)) return FX_RESULT.APPLIED;
	target.extstateSet(IE.EXTSTATE_DEAF); // iwd1/how needs this
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) target.addPortraitIcon(PI.DEAFNESS);
	return FX_RESULT.APPLIED;
}
/** fxCureDeaf (FXOpcodes.cpp:3311–3315). */
function fxCureDeaf(_o, target, _fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Deafness"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_set_infravision_state (op 0x3f, FXOpcodes.cpp:2798).
function fxSetInfravision(_o, target, fx) {
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.baseStateSet(IE.STATE_INFRA);
	else target.stateSet(IE.STATE_INFRA);
	return FX_RESULT.PERMANENT;
}

// fx_set_confused_state (op 0x80, FXOpcodes.cpp:4203) — bloodrage veto; the
// portrait icon only under ENHANCED_EFFECTS (rigid thinking uses a different one).
function fxSetConfused(_o, target, fx, ctx) {
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED;
	if (fx.TimingMode === FX_DURATION.DELAY_PERMANENT) target.baseStateSet(IE.STATE_CONFUSED);
	else target.stateSet(IE.STATE_CONFUSED);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) target.addPortraitIcon(PI.CONFUSED);
	return FX_RESULT.PERMANENT;
}

// fx_visual_range_modifier (op 0x42, FXOpcodes.cpp:7288).
function fxVisualRange(_o, target, fx) {
	STAT_MOD(target, IE.IE_VISUALRANGE, fx);
	return FX_RESULT.APPLIED;
}

// fx_sex_modifier (op 0x47, FXOpcodes.cpp:2959) — param2 sets directly, else toggle.
function fxSex(_o, target, fx) {
	let value;
	if (fx.Parameter2) {
		value = fx.Parameter1;
	} else {
		if (target.getStat(IE.IE_SEX_CHANGED)) return FX_RESULT.NOT_APPLIED;
		STAT_SET(target, IE.IE_SEX_CHANGED, 1);
		value = target.getStat(IE.IE_SEX);
		value = value === IE.SEX_MALE ? IE.SEX_FEMALE : IE.SEX_MALE;
	}
	STAT_SET(target, IE.IE_SEX, value);
	return FX_RESULT.APPLIED;
}

// fx_ids_modifier (op 0x48 "AIIdentifierModifier", FXOpcodes.cpp:2982).
function fxIds(_o, target, fx) {
	let stat;
	switch (fx.Parameter2) {
		case 0:
			stat = IE.IE_EA;
			break;
		case 1:
			stat = IE.IE_GENERAL;
			break;
		case 2:
			stat = IE.IE_RACE;
			break;
		case 3:
			stat = IE.IE_CLASS;
			break;
		case 4:
			stat = IE.IE_SPECIFIC;
			break;
		case 5:
			stat = IE.IE_SEX;
			break;
		case 6:
			stat = IE.IE_ALIGNMENT;
			break;
		default:
			return FX_RESULT.NOT_APPLIED;
	}
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) BASE_SET(target, stat, fx.Parameter1);
	else STAT_SET(target, stat, fx.Parameter1);
	return FX_RESULT.PERMANENT;
}

// fx_morale_modifier (op 0x17, FXOpcodes.cpp:1857).
function fxMorale(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_BERSERK)) return FX_RESULT.NOT_APPLIED;
	// EEs toggle via fx.Special, but 0 is bg2, so they use the game flag instead
	if (ctx.hasFeature(GFFlags.FIXED_MORALE_OPCODE)) {
		BASE_SET(target, IE.IE_MORALE, 10);
		return FX_RESULT.NOT_APPLIED;
	}
	if (target.shouldModifyMorale()) STAT_MOD(target, IE.IE_MORALE, fx);
	return FX_RESULT.APPLIED;
}

// fx_damage_bonus_modifier2 (op 0x49 iwd/iwd2, FXOpcodes.cpp:3033) — only the
// flat bonus (type 0) has a stat; typed boni are applied when dealing damage.
/** fxDamageBonus2 (FXOpcodes.cpp:3036–3065). */
function fxDamageBonus2(_o, target, fx) {
	switch (fx.Parameter2) {
		case 0:
			STAT_MOD(target, IE.IE_DAMAGEBONUS, fx);
			break;
		case 1:
		case 2:
		case 3:
		case 4:
		case 5:
		case 6:
		case 7:
		case 8:
		case 9:
		case 10:
		case 11:
		case 12:
		case 13:
			break; // no stat to save to
		default:
			return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.APPLIED;
}

// fx_damage_bonus_modifier (op 0x49, FXOpcodes.cpp:3020).
function fxDamageBonus(_o, target, fx, ctx) {
	if (ctx.hasFeature(GFFlags.IWD2_SCRIPTNAME)) return fxDamageBonus2(_o, target, fx);
	STAT_MOD(target, IE.IE_DAMAGEBONUS, fx);
	// the basestat is not saved, so no FX_PERMANENT
	return FX_RESULT.APPLIED;
}

// fx_attackspeed_modifier (op 0xbe, FXOpcodes.cpp:5597).
function fxAttackSpeed(_o, target, fx) {
	STAT_MOD(target, IE.IE_PHYSICALSPEED, fx);
	return FX_RESULT.APPLIED;
}

// fx_missile_to_hit_modifier (op 0x11e, FXOpcodes.cpp:5212).
function fxMissileHit(_o, target, fx) {
	STAT_MOD(target, IE.IE_MISSILEHITBONUS, fx);
	return FX_RESULT.APPLIED;
}

// fx_missile_damage_modifier (op 0x120, FXOpcodes.cpp:7699).
function fxMissileDamage(_o, target, fx) {
	STAT_MOD(target, IE.IE_MISSILEDAMAGE, fx);
	return FX_RESULT.APPLIED;
}

// fx_disable_chunk_modifier (op 0x127, FXOpcodes.cpp:7785).
function fxDisableChunk(_o, target, fx) {
	STAT_SET(target, IE.IE_DISABLECHUNKING, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_can_use_any_item_modifier (op 0x12e, FXOpcodes.cpp:7886).
function fxCanUseAnyItem(_o, target, fx) {
	STAT_SET(target, IE.IE_CANUSEANYITEM, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_always_backstab_modifier (op 0x12f, FXOpcodes.cpp:7896).
function fxAlwaysBackstab(_o, target, fx) {
	STAT_SET(target, IE.IE_ALWAYSBACKSTAB, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_attacks_per_round_modifier (op 0x01, FXOpcodes.cpp:1046) — the APR encoding:
// non-percent values clamp to [-10,10], double, then fold back by 11.
function fxAttacksPerRound(_o, target, fx) {
	let tmp = fx.Parameter1 | 0;
	if (fx.Parameter2 !== MOD_TYPE.PERCENT) {
		if (tmp > 10) tmp = 10;
		else if (tmp < -10) tmp = -10;
		tmp <<= 1;
		if (tmp > 10) tmp -= 11;
		else if (tmp < -10) tmp += 11;
	}
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT)
		target.newBase(IE.IE_NUMBEROFATTACKS, tmp, fx.Parameter2);
	else target.newStat(IE.IE_NUMBEROFATTACKS, tmp, fx.Parameter2);
	return FX_RESULT.PERMANENT;
}

// fx_cure_sleep_state (op 0x02 "Cure:Sleep"/Awaken, FXOpcodes.cpp:1071).
/** fxCureSleep (FXOpcodes.cpp:1073–1081). */
function fxCureSleep(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_SLEEP);
	// FXOpcodes.cpp:794 — upstream's fx_set_sleep_state_ref is "State:Helpless" (0x27
	// in bg2/bg2ee effects.ids; "State:Sleep" only exists as 0x11d in iwd/how/iwd2).
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Helpless"));
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.SLEEP);
	target.setStance(IE_ANI.GET_UP);
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_invisible_state (op 0x2f, FXOpcodes.cpp:2462) — nondetection and the
// game state-override block the cure; PST uses a different invisibility bit.
function fxCureInvisible(_o, target, _fx, ctx) {
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (!target.stateGet(IE.STATE_NONDET) && !game?.stateOverrideFlag && !game?.stateOverrideTime) {
		if (ctx.hasFeature(GFFlags.PST_STATE_FLAGS)) target.baseStateCure(IE.STATE_PST_INVIS);
		else target.baseStateCure(IE.STATE_INVISIBLE | IE.STATE_INVIS2);
		target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Invisible"));
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_protection_from_turn (op 0x129, FXOpcodes.cpp:7794).
function fxProtectionTurn(_o, target, fx) {
	STAT_SET(target, IE.IE_NOTURNABLE, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_no_circle_state (op 0x11f, FXOpcodes.cpp:7707).
function fxNoCircle(_o, target) {
	STAT_SET(target, IE.IE_NOCIRCLE, 1);
	return FX_RESULT.APPLIED;
}

// fx_fist_to_hit_modifier (op 0x120, FXOpcodes.cpp:7714).
/** fxFistHit (FXOpcodes.cpp:7715–7720). */
function fxFistHit(_o, target, fx) {
	STAT_MOD(target, IE.IE_FISTHIT, fx);
	return FX_RESULT.APPLIED;
}

// fx_fist_damage_modifier (op 0x121, FXOpcodes.cpp:7723).
function fxFistDamage(_o, target, fx) {
	STAT_MOD(target, IE.IE_FISTDAMAGE, fx);
	return FX_RESULT.APPLIED;
}

// fx_set_slowed_state (op 0x28, FXOpcodes.cpp:2259) — free action/aegis veto;
// haste is cured instead, already-slowed is a no-op, else halve APR/speed.
function fxSetSlowed(_o, target, _fx, ctx) {
	if (target.hasSpellState(OpcodeParams.SS_FREEACTION)) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_AEGIS)) return FX_RESULT.NOT_APPLIED;
	if (target.stateGet(IE.STATE_HASTED)) {
		target.baseStateCure(IE.STATE_HASTED);
		target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Hasted"));
		target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.HASTED);
	} else if (target.stateGet(IE.STATE_SLOWED)) {
		return FX_RESULT.NOT_APPLIED;
	} else {
		target.stateSet(IE.STATE_SLOWED);
		target.addPortraitIcon(PI.SLOWED);
		STAT_MUL(target, IE.IE_NUMBEROFATTACKS, 50);
		STAT_MUL(target, IE.IE_MOVEMENTRATE, 50);
		STAT_SUB(target, IE.IE_MENTALSPEED, 2);
	}
	return FX_RESULT.PERMANENT;
}

// The disease SLOW arm (FXOpcodes.cpp:3211–3234), shared by RPD_SLOW and the
// RPD_CONTAGION fallthrough. Returns true when free action/aegis aborts it.
function diseaseSlowArm(owner, target, fx, ctx) {
	if (ctx.hasFeature(GFFlags.RULES_3ED)) {
		if (target.hasSpellState(OpcodeParams.SS_FREEACTION)) return true;
		if (target.hasSpellState(OpcodeParams.SS_AEGIS)) return true;
		STAT_SUB(target, IE.IE_ARMORCLASS, 2);
		STAT_SUB(target, IE.IE_TOHIT, 2);
		STAT_SUB(target, IE.IE_DAMAGEBONUS, 2);
		STAT_SUB(target, IE.IE_SAVEREFLEX, 2);
		STAT_MUL(target, IE.IE_MOVEMENTRATE, 50);
	} else {
		fxSetSlowed(owner, target, fx, ctx); // bg2 normal slow
	}
	return false;
}

// fx_set_diseased_state (op 0x4e, FXOpcodes.cpp:3163) — the RPD disease modes:
// timed damage (seconds/percent/points), stat drains, slow/contagion, mold.
function fxSetDiseased(owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))
		return FX_RESULT.NOT_APPLIED;
	const count = target.fxqueue.countEffects(
		ctx.resolveEffect("State:Diseased"),
		fx.Parameter1,
		fx.Parameter2,
		fx.Resource,
	);
	if (count > 1) return FX_RESULT.APPLIED;

	let damage = 0;
	let damageType = DAMAGE.DAMAGE_POISON;
	const ticksPerSec = ticksPerSecond(ctx);
	const gameTime = coreGameTime(ctx);
	// Parameter4 is an optional frequency multiplier
	const aRound = Math.imul(fx.Parameter4 || 1, ticksPerSec) >>> 0; // FXOpcodes.cpp:3179
	handlePercentageDamage(fx, target, ctx);

	switch (fx.Parameter2) {
		case OpcodeParams.RPD_SECONDS:
			damage = 1;
			// FXOpcodes.cpp:3186 — ieDword*int product wraps mod 2^32
			if (
				fx.Parameter1 &&
				gameTime % target.getAdjustedTime(Math.imul(fx.Parameter1, aRound) >>> 0)
			)
				return FX_RESULT.APPLIED;
			break;
		case OpcodeParams.RPD_PERCENT: // handled in handlePercentageDamage
		case OpcodeParams.RPD_POINTS:
			damage = fx.Parameter1;
			if (gameTime % target.getAdjustedTime(aRound)) return FX_RESULT.APPLIED;
			break;
		case OpcodeParams.RPD_STR:
			STAT_SUB(target, IE.IE_STR, fx.Parameter1);
			break;
		case OpcodeParams.RPD_DEX:
			STAT_SUB(target, IE.IE_DEX, fx.Parameter1);
			break;
		case OpcodeParams.RPD_CON:
			STAT_SUB(target, IE.IE_CON, fx.Parameter1);
			break;
		case OpcodeParams.RPD_INT:
			STAT_SUB(target, IE.IE_INT, fx.Parameter1);
			break;
		case OpcodeParams.RPD_WIS:
			STAT_SUB(target, IE.IE_WIS, fx.Parameter1);
			break;
		case OpcodeParams.RPD_CHA:
			STAT_SUB(target, IE.IE_CHR, fx.Parameter1);
			break;
		case OpcodeParams.RPD_CONTAGION: // iwd2 aggregate of STR/DEX/CHR, then the slow arm
			STAT_SUB(target, IE.IE_STR, fx.Parameter1 ? fx.Parameter1 : 2);
			STAT_SUB(target, IE.IE_DEX, fx.Parameter1 ? fx.Parameter1 : 2);
			STAT_SUB(target, IE.IE_CHR, fx.Parameter1 ? fx.Parameter1 : 2);
			if (diseaseSlowArm(owner, target, fx, ctx)) return FX_RESULT.NOT_APPLIED;
			target.addPortraitIcon(PI.SLOWED);
			break;
		case OpcodeParams.RPD_SLOW:
			if (diseaseSlowArm(owner, target, fx, ctx)) return FX_RESULT.NOT_APPLIED;
			target.addPortraitIcon(PI.SLOWED);
			break;
		case OpcodeParams.RPD_MOLD2:
		case OpcodeParams.RPD_MOLD: // mold touch (how)
			target.extstateSet(IE.EXTSTATE_MOLD);
			target.setSpellState(OpcodeParams.SS_MOLDTOUCH);
			if (gameTime % target.getAdjustedTime(aRound)) return FX_RESULT.APPLIED;
			if (fx.Parameter1 < 1) return FX_RESULT.NOT_APPLIED;
			damage = ctx.roll(fx.Parameter1--, 6, 0);
			damageType = DAMAGE.DAMAGE_MAGIC;
			break;
		case OpcodeParams.RPD_PEST: // cloud of pestilence (iwd2)
		case OpcodeParams.RPD_DOLOR: // dolorous decay (iwd2)
			break;
		default:
			damage = 1;
			if (gameTime % target.getAdjustedTime(aRound)) return FX_RESULT.APPLIED;
			break;
	}
	const caster = ctx.getCasterObject ? ctx.getCasterObject(fx) : null;
	if (damage) target.damage(damage, damageType, caster);
	if (fx.IsVariable) target.addPortraitIcon(fx.IsVariable);
	target.setSpellState(OpcodeParams.SS_DISEASED);
	return FX_RESULT.APPLIED;
}

// The Eye of Venom (Seven Eyes) prelude (FXOpcodes.cpp:1940), mirroring
// eyeOfFortitude. Returns true → the caller ABORTs.
function eyeOfVenom(target, ctx) {
	if (!target.extstateGet(IE.EXTSTATE_EYE_VENOM)) return false;
	spendEye(target, OpcodeParams.EYE_VENOM);
	return true;
}

// fx_set_poisoned_state (op 0x19, FXOpcodes.cpp:1933) — the RPD poison modes:
// rounds/turns/seconds/percent/points timed damage, snakebite paralysis, envenom.
function fxSetPoisoned(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	if (eyeOfVenom(target, ctx)) return FX_RESULT.ABORT;
	// don't stack, only run one of the same at a time
	const poisonedRef = ctx.resolveEffect("State:Poisoned");
	const count = target.fxqueue.countEffects(poisonedRef, fx.Parameter1, fx.Parameter2, fx.Resource);
	if (count > 1 && target.fxqueue.getEffectOrder(poisonedRef, fx) < count) return FX_RESULT.APPLIED;

	target.stateSet(IE.STATE_POISONED);
	target.addPortraitIcon(fx.IsVariable ? fx.IsVariable : PI.POISONED);

	let damage = 0;
	let tmp = fx.Parameter1;
	let roundScale = 1;
	const ticksPerSec = ticksPerSecond(ctx);
	const gameTime = coreGameTime(ctx);
	const aRound = Math.imul(fx.Parameter4 || 1, ticksPerSec) >>> 0; // FXOpcodes.cpp:1963
	const timeStep = target.getAdjustedTime(aRound);
	const totalDamage = handlePercentageDamage(fx, target, ctx);
	// ensure at least 1 damage, but shorten the duration when rounding up
	if (fx.Parameter2 === OpcodeParams.RPD_PERCENT) {
		if (fx.FirstApply) {
			fx.Parameter5 = totalDamage;
			if (fx.Parameter1 === 0) fx.Parameter1++;
		} else if (gameTime % timeStep === 0) {
			if ((fx.Parameter5 | 0) <= 0) return FX_RESULT.ABORT;
			fx.Parameter5 = (fx.Parameter5 - fx.Parameter1) >>> 0; // FXOpcodes.cpp:1974 — unsigned pool
		}
	}

	const caster = ctx.getCasterObject ? ctx.getCasterObject(fx) : null;
	const roundSec = ctx.time?.round_sec ?? 0;
	const turnSec = ctx.time?.turn_sec ?? 0;
	switch (fx.Parameter2) {
		case OpcodeParams.RPD_ROUNDS:
			tmp = roundSec;
			damage = ctx.hasFeature(GFFlags.HAS_EE_EFFECTS) ? fx.Parameter3 : fx.Parameter1;
			break;
		case OpcodeParams.RPD_TURNS:
			tmp = turnSec;
			damage = fx.Parameter1;
			break;
		case OpcodeParams.RPD_SECONDS:
			roundScale = roundSec;
			damage = 1;
			break;
		case OpcodeParams.RPD_PERCENT: // handled in handlePercentageDamage
		case OpcodeParams.RPD_POINTS:
			tmp = 1; // hit points per second
			damage = fx.Parameter1;
			break;
		case OpcodeParams.RPD_SNAKE: // iwd2 snakebite (poison causing paralysis)
			STAT_SET(target, IE.IE_HELD, 1);
			target.addPortraitIcon(PI.HELD);
			target.setSpellState(OpcodeParams.SS_HELD);
			target.stateSet(IE.STATE_HELPLESS);
			if (fx.FirstApply)
				ctx.displayConstantStringName?.(HCStrings.StateHeld, GUIColors.WHITE, target);
			break;
		case OpcodeParams.RPD_7:
			damage = fx.Parameter1;
			tmp = fx.Parameter3;
			break;
		case OpcodeParams.RPD_ENVENOM: {
			// call the constitution effect like it was this one (don't queue it):
			// a poison effect could be removed and there is a portrait icon
			const conOp = ctx.resolveEffect("ConstitutionModifier");
			const newfx = target.fxqueue.createEffectCopy(fx, conOp, fx.Parameter1, 0);
			if (newfx) target.fxqueue.applyEffect(target, newfx, fx.FirstApply, 0);
			damage = 0;
			tmp = 1;
			break;
		}
		default:
			tmp = 1;
			damage = 1;
			break;
	}
	// FXOpcodes.cpp:1991,2030–2033 — multiply in tick_t with no 32-bit narrowing.
	const interval = tmp * roundScale * timeStep;
	if (Number.isSafeInteger(interval)) {
		if (interval && gameTime % interval) return FX_RESULT.APPLIED;
	} else {
		const wideInterval = BigInt.asUintN(64, BigInt(tmp) * BigInt(roundScale) * BigInt(timeStep));
		if (wideInterval && BigInt(gameTime) % wideInterval) return FX_RESULT.APPLIED;
	}
	if (damage) target.damage(damage, DAMAGE.DAMAGE_POISON, caster);
	return FX_RESULT.APPLIED;
}

// fx_set_hasted_state (op 0x10, FXOpcodes.cpp:1555) — cures slow, doubles move
// rate, and cramps the three haste types into IE_IMPROVEDHASTE (highest wins).
function fxSetHasted(_o, target, fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Slowed"));
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.SLOWED);
	let oldType = -2;
	let newType = -2; // lowest priority by default
	if (target.getStat(IE.IE_STATE_ID) & IE.STATE_HASTED) {
		oldType = target.getStat(IE.IE_IMPROVEDHASTE) | 0;
	}
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) {
		target.baseStateCure(IE.STATE_SLOWED);
		target.baseStateSet(IE.STATE_HASTED);
	} else {
		target.stateCure(IE.STATE_SLOWED);
		target.stateSet(IE.STATE_HASTED);
	}
	target.newStat(IE.IE_MOVEMENTRATE, 200, MOD_TYPE.PERCENT);
	// the number of attacks is handled separately after effects are applied
	switch (fx.Parameter2) {
		case 0: // normal haste
			target.addPortraitIcon(PI.HASTED);
			newType = 0;
			STAT_ADD(target, IE.IE_PHYSICALSPEED, 2); // -2 initiative
			break;
		case 1: // improved haste
			target.addPortraitIcon(PI.IMPROVEDHASTE);
			newType = 1;
			STAT_ADD(target, IE.IE_PHYSICALSPEED, 2);
			break;
		case 2: // speed haste only
			target.addPortraitIcon(PI.HASTED);
			newType = -1; // SCS detects imp. haste by stat > 0, so this fails
			break;
	}
	if (newType > oldType) STAT_SET(target, IE.IE_IMPROVEDHASTE, newType); // improved > normal > weak > none
	return FX_RESULT.PERMANENT;
}

// fx_set_regenerating_state (op 0x62, FXOpcodes.cpp:3490) — the RPD regen modes:
// timed healing (turns/rounds/seconds/percent/points) with a Parameter5 next-heal
// latch; no heal on first apply (anti cheat-heal) or for freshly-created actors.
function fxSetRegenerating(_o, target, fx, ctx) {
	let tmp = fx.Parameter1;
	const gameTime = coreGameTime(ctx);
	const ticksPerSec = ticksPerSecond(ctx);
	const roundSec = ctx.time?.round_sec ?? 0;
	const roundsPerTurn = ctx.time?.rounds_per_turn ?? 0;
	const aRound = Math.imul(fx.Parameter4 || 1, ticksPerSec) >>> 0; // FXOpcodes.cpp:3497 — ieDword before haste/slow
	const timeStep = target.getAdjustedTime(aRound);

	if (!fx.FirstApply) {
		// multiple calls at the same gameTime → skip until the next heal tick
		if (fx.Parameter5 >= gameTime) return FX_RESULT.APPLIED;
	}
	handlePercentageDamage(fx, target, ctx);

	let damage;
	switch (fx.Parameter2) {
		case OpcodeParams.RPD_TURNS: // param3 hp every param1 turns (→rounds→seconds)
			tmp = Math.imul(Math.imul(tmp, roundsPerTurn), roundSec);
			fx.Parameter5 = (gameTime + Math.imul(tmp, timeStep)) >>> 0; // FXOpcodes.cpp:3519 — ieDword wrap
			damage = fx.Parameter3 ? fx.Parameter3 : 1;
			break;
		case OpcodeParams.RPD_ROUNDS: // param3 hp every param1 rounds (→seconds)
			tmp = Math.imul(tmp, roundSec);
			fx.Parameter5 = (gameTime + Math.imul(tmp, timeStep)) >>> 0; // FXOpcodes.cpp:3519 — ieDword wrap
			damage = fx.Parameter3 ? fx.Parameter3 : 1;
			break;
		case OpcodeParams.RPD_SECONDS: // param3 hp every param1 seconds
			fx.Parameter5 = (gameTime + Math.imul(tmp, timeStep)) >>> 0; // FXOpcodes.cpp:3519 — ieDword wrap
			damage = fx.Parameter3 ? fx.Parameter3 : 1;
			break;
		case OpcodeParams.RPD_PERCENT: // handled in handlePercentageDamage
		case OpcodeParams.RPD_POINTS: // param1 hp every second
			damage = fx.Parameter1;
			fx.Parameter5 = (gameTime + timeStep) >>> 0; // FXOpcodes.cpp:3528 — ieDword wrap
			break;
		default:
			fx.Parameter5 = (gameTime + timeStep) >>> 0; // FXOpcodes.cpp:3528 — ieDword wrap
			damage = fx.Parameter3 ? fx.Parameter3 : 1;
			break;
	}
	// iwd2: x hp per 1 round
	if (fx.Parameter2 === OpcodeParams.RPD_ROUNDS && ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		damage = fx.Parameter1;
		fx.Parameter5 = (gameTime + Math.imul(roundSec, timeStep)) >>> 0; // FXOpcodes.cpp:3537 — ieDword wrap
	}
	// no heal on first apply (cheat-heal guard) or for just-created actors
	if (fx.FirstApply || target.Timers.checkHP === 2) return FX_RESULT.APPLIED;
	target.newBase(IE.IE_HITPOINTS, damage, MOD_TYPE.ADDITIVE);
	if (fx.IsVariable) target.addPortraitIcon(fx.IsVariable);
	return FX_RESULT.APPLIED;
}

// fx_set_blind_state (op 0x4a, FXOpcodes.cpp:3068) — eye-of-fortitude abort, PST
// power-word-blind + EE duration rolls, the -4/-2 AC/ToHit penalty (unless the
// BlindFight feat), and the iwd2 50% concealment miss chance.
function fxSetBlind(_o, target, fx, ctx) {
	if (eyeOfFortitude(target, ctx)) return FX_RESULT.ABORT;
	const gameTime = coreGameTime(ctx);
	const ticksPerSec = ticksPerSecond(ctx);
	// pst power word blind projectile support
	if (fx.Parameter2 === 1) {
		fx.Parameter2 = 0;
		let stat = target.getSafeStat(IE.IE_HITPOINTS);
		if (stat < 25) stat = ctx.roll(1, 240, 150);
		else if (stat < 50) stat = ctx.roll(1, 120, 70);
		else if (stat < 100) stat = ctx.roll(1, 30, 15);
		else stat = 0;
		fx.Duration = gameTime + stat;
	}
	// ees added iwd-style duration randomization
	if (ctx.hasFeature(GFFlags.HAS_EE_EFFECTS) && fx.Parameter2) {
		const newDuration = ctx.roll(fx.Parameter2 & 0x0000ffff, fx.Parameter2 & 0xffff0000, 0);
		fx.Duration = gameTime + newDuration * ticksPerSec;
	}
	// don't do this effect twice (bug exists in BG2, fixed in IWD2)
	const reverse = ctx.hasFeature(GFFlags.REVERSE_TOHIT);
	if (!target.stateGet(IE.STATE_BLIND)) {
		target.stateSet(IE.STATE_BLIND);
		// the feat normally exists only in IWD2, but won't hurt
		// target->HasFeat(Feat::BlindFight) (:3105) — the bit, not the mapped stat.
		if (!target.hasFeat?.(Feat.BlindFight)) {
			target.addPortraitIcon(PI.BLIND);
			if (reverse) {
				// BG2. Port deviation (rule 25; DRAIN-SAVES-1): the effect stays in the queue, so
				// a permanent one must not write the base (:3109–3113) again on every refresh.
				target.AC.HandleFxBonus(-4, false);
				target.ToHit.HandleFxBonus(-4, false);
			} else {
				// IWD2 (no dex bonus to AC is handled in core)
				target.AC.HandleFxBonus(-2, false);
			}
		}
	}
	// unaffected by the blind fighting feat
	if (!reverse) STAT_ADD(target, IE.IE_ETHEREALNESS, 50 << 8); // 50% miss chance
	// upstream: should be FX_PERMANENT, but the code is a mess here
	return FX_RESULT.APPLIED;
}

// fx_set_invisible_state (op 0x14, FXOpcodes.cpp:1743) — normal/improved/weak
// invisibility, the EE save bonuses, and the translucent fade bookkeeping.
function fxSetInvisible(_o, target, fx, ctx) {
	const permanent = fx.TimingMode === FX_DURATION.INSTANT_PERMANENT;
	switch (fx.Parameter2) {
		case 0: // normal
			if (ctx.hasFeature(GFFlags.PST_STATE_FLAGS)) target.stateSet(IE.STATE_PST_INVIS);
			else target.stateSet(IE.STATE_INVISIBLE);
			if (fx.FirstApply || !permanent) target.ToHit.HandleFxBonus(4, permanent);
			break;
		case 1: // improved
			// the originals' improved invisibility spells included two opcodes
			if (fx.FirstApply && ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) {
				const invisOp = ctx.resolveEffect("State:Invisible");
				const copy = target.fxqueue?.createEffectCopy(fx, invisOp, 0, 0);
				if (copy) target.fxqueue.applyEffect(target, copy);
			}
			// becomes weak invisibility once detected (Actor.cureInvisibility)
			target.stateSet(IE.STATE_INVIS2);
			break;
		case 2: // EE weak invisibility (iwd2 sets the main state instead)
			if (ctx.hasFeature(GFFlags.RULES_3ED)) target.stateSet(IE.STATE_INVISIBLE);
			else target.stateSet(IE.STATE_INVIS2);
			break;
		default:
			break;
	}
	if (fx.Parameter2 > 0 && ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) {
		// hardcoded save bonuses in the ees to avoid stacking issues
		handleHeldSaves(target, 4, ctx);
	}
	let trans = fx.Parameter4;
	if (fx.Parameter3) {
		if (trans >= 240) fx.Parameter3 = 0;
		else trans += 4;
	} else {
		if (trans <= 160) fx.Parameter3 = 1;
		else trans -= 4;
	}
	fx.Parameter4 = trans;
	STAT_SET(target, IE.IE_TRANSLUCENT, trans);
	// upstream: probably FX_PERMANENT, but TRANSLUCENT has no saved base stat
	return FX_RESULT.APPLIED;
}

// fx_backstab_modifier (op 0x107, FXOpcodes.cpp:7296) — the original engine
// rewrites INSTANT_PERMANENT to INSTANT_PERMANENT_AFTER_BONUSES (kept as-is).
function fxBackstab(_o, target, fx) {
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) {
		fx.TimingMode = FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES;
	}
	STAT_MOD(target, IE.IE_BACKSTABDAMAGEMULTIPLIER, fx);
	return FX_RESULT.APPLIED;
}

// fx_castinglevel_modifier (op 0xbf, FXOpcodes.cpp:5605) — a resource key means
// a percentual (multiplicative) modifier, else an absolute set.
function fxCastingLevel(_o, target, fx) {
	switch (fx.Parameter2) {
		case 0:
			if (fx.Resource) STAT_MUL(target, IE.IE_CASTINGLEVELBONUSMAGE, fx.Parameter1);
			else STAT_SET(target, IE.IE_CASTINGLEVELBONUSMAGE, fx.Parameter1);
			break;
		case 1:
			if (fx.Resource) STAT_MUL(target, IE.IE_CASTINGLEVELBONUSCLERIC, fx.Parameter1);
			else STAT_SET(target, IE.IE_CASTINGLEVELBONUSCLERIC, fx.Parameter1);
			break;
		default:
			return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.APPLIED;
}

// fx_spell_duration_modifier (op 0x63, FXOpcodes.cpp:3552).
function fxSpellDuration(_o, target, fx) {
	switch (fx.Parameter2) {
		case 0:
			STAT_SET(target, IE.IE_SPELLDURATIONMODMAGE, fx.Parameter1);
			break;
		case 1:
			STAT_SET(target, IE.IE_SPELLDURATIONMODPRIEST, fx.Parameter1);
			break;
		case 2: // bard song (EE only), handled when resolving durations
			break;
		default:
			return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.APPLIED;
}

// fx_set_unconscious_state (op 0x27 "State:Sleep", FXOpcodes.cpp:2217) — blood
// rage / iwd2 elven immunity, the sleep + stand-up animation stance effects,
// the HELPLESS|SLEEP state and the no-awaken spell states.
function fxSetUnconscious(owner, target, fx, ctx) {
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED;
	// elven progeny is immune in iwd2
	const race = target.getStat(IE.IE_RACE);
	if (ctx.hasFeature(GFFlags.RULES_3ED) && (race === 2 || race === 3)) return FX_RESULT.NOT_APPLIED;
	const gameTime = coreGameTime(ctx);
	const ticksPerSec = ticksPerSecond(ctx);
	if (fx.FirstApply) {
		target.applyEffectCopy(fx, "AnimationStateChange", owner, 0, IE_ANI.SLEEP);
		const stanceOp = ctx.resolveEffect("AnimationStateChange");
		const standUp = target.fxqueue?.createEffect(
			stanceOp,
			0,
			IE_ANI.GET_UP,
			FX_DURATION.DELAY_LIMITED,
		);
		if (standUp) {
			standUp.Duration = Math.trunc((fx.Duration - gameTime) / ticksPerSec);
			target.fxqueue.applyEffect(target, standUp);
		}
	}
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) {
		target.baseStateSet(IE.STATE_HELPLESS | IE.STATE_SLEEP); // don't awaken on damage
	} else {
		target.stateSet(IE.STATE_HELPLESS | IE.STATE_SLEEP);
		// Port deviation (rule 25; SLEEPWAKE-1): upstream lets nobody wake but in the Enhanced Editions. The spell of
		// IWD2 says that damage wakes, and its engine looks at the parameter too.
		const byParameter = ctx.hasFeature(GFFlags.HAS_EE_EFFECTS) || corrects(ctx, "SLEEPWAKE-1");
		if (fx.Parameter2 || !byParameter) {
			target.setSpellState(OpcodeParams.SS_NOAWAKE);
			target.extstateSet(IE.EXTSTATE_DOESNT_AWAKEN_ON_DAMAGE);
		}
		if (fx.IsVariable) target.setSpellState(OpcodeParams.SS_PRONE);
		// else the creature is backlisted (original hack to avoid stun-then-death)
		target.addPortraitIcon(PI.SLEEP);
	}
	target.InterruptCasting = true;
	return FX_RESULT.PERMANENT;
}

// fx_animation_stance (op 0x8a "AnimationStateChange", FXOpcodes.cpp:4529) —
// works only on living actors.
function fxAnimationStance(_o, target, fx) {
	if (!target.stateGet(IE.STATE_DEAD)) target.setStance(fx.Parameter2);
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_panic_state (op 0xa1, FXOpcodes.cpp:5142).
function fxCurePanic(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_PANIC);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Panic"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_protection_school (op 0xcc, FXOpcodes.cpp:5899).
function fxProtectionSchool(_o, target) {
	STAT_BIT_OR(target, IE.IE_IMMUNITY, IMM.SCHOOL);
	target.setOverlay(OV.OV_SPELLTRAP);
	return FX_RESULT.APPLIED;
}

// fx_protection_secondary_type (op 0xcd, FXOpcodes.cpp:5908).
function fxProtectionSecondaryType(_o, target) {
	STAT_BIT_OR(target, IE.IE_IMMUNITY, IMM.SECTYPE);
	target.setOverlay(OV.OV_SPELLTRAP);
	return FX_RESULT.APPLIED;
}

// fx_resist_spell (op 0xce "Protection:Spell", FXOpcodes.cpp:5917) — only the
// first apply (Resource == SourceRef) aborts the incoming spell.
function fxResistSpell(_o, target, fx) {
	if (!resRefEquals(fx.Resource, fx.SourceRef)) {
		STAT_BIT_OR(target, IE.IE_IMMUNITY, IMM.RESOURCE);
		return FX_RESULT.APPLIED;
	}
	return FX_RESULT.ABORT;
}

// fx_protection_school_dec (op 0xdf, FXOpcodes.cpp:6371) — decrementing school
// protection; Parameter1 < 1 plays the remove effect and drops.
function fxProtectionSchoolDec(_o, target, fx, ctx) {
	if (fx.Parameter1 < 1) {
		playRemoveEffect(target, fx, ctx);
		return FX_RESULT.NOT_APPLIED;
	}
	STAT_BIT_OR(target, IE.IE_IMMUNITY, IMM.SCHOOL_DEC);
	target.setOverlay(OV.OV_SPELLTRAP);
	return FX_RESULT.APPLIED;
}

// fx_protection_secondary_type_dec (op 0xe0, FXOpcodes.cpp:6384).
/** fxProtectionSecondaryTypeDec (FXOpcodes.cpp:6415–6426). */
function fxProtectionSecondaryTypeDec(_o, target, fx, ctx) {
	if (fx.Parameter1 < 1) {
		playRemoveEffect(target, fx, ctx);
		return FX_RESULT.NOT_APPLIED;
	}
	STAT_BIT_OR(target, IE.IE_IMMUNITY, IMM.SECTYPE_DEC);
	target.setOverlay(OV.OV_BOUNCE);
	return FX_RESULT.APPLIED;
}

// fx_bounce_opcode (op 0xc6, FXOpcodes.cpp:5835).
function fxBounceOpcode(_o, target) {
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.OPCODE);
	target.addPortraitIcon(PI.BOUNCE2);
	return FX_RESULT.APPLIED;
}

// fx_bounce_spelllevel (op 0xc7, FXOpcodes.cpp:5844).
function fxBounceSpellLevel(_o, target) {
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.LEVEL);
	target.addPortraitIcon(PI.BOUNCE2);
	return FX_RESULT.APPLIED;
}

// fx_bounce_spelllevel_dec (op 0xc8, FXOpcodes.cpp:5853).
function fxBounceSpellLevelDec(_o, target, fx, ctx) {
	if (fx.Parameter1 < 1 || target.stateGet(IE.STATE_DEAD)) {
		playRemoveEffect(target, fx, ctx, "EFF_E02");
		return FX_RESULT.NOT_APPLIED;
	}
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.LEVEL_DEC);
	target.addPortraitIcon(PI.BOUNCE);
	return FX_RESULT.APPLIED;
}

// fx_bounce_school (op 0xca, FXOpcodes.cpp:251,5880).
function fxBounceSchool(_o, target) {
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.SCHOOL);
	target.addPortraitIcon(PI.BOUNCE2);
	return FX_RESULT.APPLIED;
}

// fx_bounce_secondary_type (op 0xca, FXOpcodes.cpp:5890).
function fxBounceSecondaryType(_o, target) {
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.SECTYPE);
	target.addPortraitIcon(PI.BOUNCE2);
	return FX_RESULT.APPLIED;
}

// fx_bounce_spell (op 0xcf, FXOpcodes.cpp:5961).
function fxBounceSpell(_o, target) {
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.RESOURCE);
	return FX_RESULT.APPLIED;
}

// fx_bounce_spell_dec (FXOpcodes.cpp:5970) — fictional opcode (not in the original).
function fxBounceSpellDec(_o, target, fx, ctx) {
	if (fx.Parameter1 < 1) {
		playRemoveEffect(target, fx, ctx, "EFF_E02");
		return FX_RESULT.NOT_APPLIED;
	}
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.RESOURCE_DEC);
	return FX_RESULT.APPLIED;
}

// fx_bounce_school_dec (op 0xe1, FXOpcodes.cpp:6429).
function fxBounceSchoolDec(_o, target, fx, ctx) {
	if (fx.Parameter1 < 1) {
		playRemoveEffect(target, fx, ctx);
		return FX_RESULT.NOT_APPLIED;
	}
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.SCHOOL_DEC);
	target.addPortraitIcon(PI.BOUNCE2);
	return FX_RESULT.APPLIED;
}

// fx_bounce_secondary_type_dec (op 0xe2, FXOpcodes.cpp:6443).
function fxBounceSecondaryTypeDec(_o, target, fx, ctx) {
	if (fx.Parameter1 < 1) {
		playRemoveEffect(target, fx, ctx);
		return FX_RESULT.NOT_APPLIED;
	}
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.SECTYPE_DEC);
	target.addPortraitIcon(PI.BOUNCE2);
	return FX_RESULT.APPLIED;
}

// fx_cure_leveldrain (op 0xe0 "Cure:LevelDrain", FXOpcodes.cpp:6387) — restoration.
function fxCureLevelDrain(_o, target, _fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("LevelDrainModifier"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_leveldrain_modifier (op 0xd8, FXOpcodes.cpp:6230) — drain levels: max HP,
// saves, to-hit, skills and lore; current HP drops on first apply.
function fxLevelDrain(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	// never subtract more than the maximum hitpoints
	let x = target.getStat(IE.IE_MAXHITPOINTS) - 1;
	const mod = fx.Parameter1 | 0;
	if (mod * 4 < x) x = mod * 4;
	STAT_ADD(target, IE.IE_LEVELDRAIN, mod);
	STAT_SUB(target, IE.IE_MAXHITPOINTS, x);
	handleHeldSaves(target, -mod, ctx);
	// to-hit is recalculated by class, but estimate it; same for skills
	STAT_SUB(target, IE.IE_TOHIT, Math.trunc(mod / 2));
	for (const stat of [
		IE.IE_STEALTH,
		IE.IE_TRAPS,
		IE.IE_PICKPOCKET,
		IE.IE_HIDEINSHADOWS,
		IE.IE_DETECTILLUSIONS,
		IE.IE_SETTRAPS,
	]) {
		STAT_SUB(target, stat, 20 * mod);
	}
	STAT_SUB(target, IE.IE_LORE, mod);
	target.addPortraitIcon(PI.LEVELDRAIN);
	// current hitpoints have no base/modified, only current — drop on first apply
	if (fx.FirstApply) BASE_SUB(target, IE.IE_HITPOINTS, x);
	return FX_RESULT.APPLIED;
}

// fx_left_to_hit_modifier (op 0x131 "OffhandHitModifier", FXOpcodes.cpp:7917).
function fxOffhandHit(_o, target, fx) {
	STAT_MOD(target, IE.IE_HITBONUSLEFT, fx);
	return FX_RESULT.APPLIED;
}

// fx_right_to_hit_modifier (op 0x132 "RightHitModifier", FXOpcodes.cpp:7926).
function fxRightHit(_o, target, fx) {
	STAT_MOD(target, IE.IE_HITBONUSRIGHT, fx);
	return FX_RESULT.APPLIED;
}

// fx_to_hit_modifier (op 0x133 "ToHitModifier", FXOpcodes.cpp:2563) — additive
// via HandleFxBonus, absolute/percent set the base or the fx bonus delta.
function fxToHit(_o, target, fx) {
	const permanent = fx.TimingMode === FX_DURATION.INSTANT_PERMANENT;
	switch (fx.Parameter2) {
		default:
		case MOD_TYPE.ADDITIVE:
			target.ToHit.HandleFxBonus(fx.Parameter1, permanent);
			break;
		case MOD_TYPE.ABSOLUTE:
			if (permanent) target.ToHit.SetBase(fx.Parameter1);
			else target.ToHit.SetFxBonus(fx.Parameter1 - target.ToHit.GetBase(), MOD_TYPE.ADDITIVE);
			break;
		case MOD_TYPE.PERCENT: {
			// FXOpcodes.cpp:2582 — int * ieDword promotes to unsigned: product wraps mod 2^32 before /100
			const percentage = Math.trunc(((target.ToHit.GetBase() * fx.Parameter1) >>> 0) / 100);
			if (permanent) target.ToHit.SetBase(percentage);
			else target.ToHit.SetFxBonus(percentage - target.ToHit.GetBase(), MOD_TYPE.ADDITIVE);
			break;
		}
	}
	return FX_RESULT.PERMANENT;
}

// fx_movement_modifier (op 0x7e "MovementRateModifier", FXOpcodes.cpp:4103) —
// free action/aegis veto, cutscene no-op, bg1 rate fixups, EE stacking mode 5.
function fxMovementRate(_o, target, fx, ctx) {
	if (target.hasSpellState(OpcodeParams.SS_FREEACTION)) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_AEGIS)) return FX_RESULT.NOT_APPLIED;
	if (ctx.inCutSceneMode()) return FX_RESULT.APPLIED;
	// bg1 crashes on 13+; 9&10 == 8, 11 (boots of speed) ~= 15
	if (ctx.hasFeature(GFFlags.BREAKABLE_WEAPONS) && fx.Parameter2 === MOD_TYPE.ABSOLUTE) {
		switch (fx.Parameter1) {
			case 9:
			case 10:
				fx.Parameter1 = 8;
				break;
			case 11:
			case 30:
				fx.Parameter1 = 15;
				break;
		}
	}
	const value = target.getStat(IE.IE_MOVEMENTRATE);
	// EE mode 5: multiplicative stacking percentage (not base, so it stacks)
	if (ctx.hasFeature(GFFlags.HAS_EE_EFFECTS) && fx.Parameter2 === 5) {
		// FXOpcodes.cpp:4134 — Parameter1 * stat is an ieDword product (wraps
		// mod 2^32) before the /100.
		target.newStat(
			IE.IE_MOVEMENTRATE,
			Math.trunc((Math.imul(fx.Parameter1, target.getStat(IE.IE_MOVEMENTRATE)) >>> 0) / 100),
			MOD_TYPE.ABSOLUTE,
		);
	} else {
		STAT_MOD(target, IE.IE_MOVEMENTRATE, fx);
	}
	if (value < target.getStat(IE.IE_MOVEMENTRATE)) target.addPortraitIcon(PI.HASTED);
	return FX_RESULT.APPLIED;
}

// fx_castingspeed_modifier (op 0xbd "CastingSpeedModifier", FXOpcodes.cpp:5584).
function fxCastingSpeed(_o, target, fx) {
	STAT_MOD(target, IE.IE_MENTALSPEED, fx);
	// BGEE2 param2==2 (cap casting time) is handled in the user
	return FX_RESULT.APPLIED;
}

// fx_minimum_hp_modifier (op 0xd0, FXOpcodes.cpp:5984).
function fxMinimumHP(_o, target, fx) {
	STAT_MOD(target, IE.IE_MINHITPOINTS, fx);
	return FX_RESULT.APPLIED;
}

// fx_set_traps_modifier (op 0x115, FXOpcodes.cpp:7598).
function fxSetTraps(_o, target, fx) {
	STAT_MOD(target, IE.IE_SETTRAPS, fx);
	return FX_RESULT.APPLIED;
}

// fx_to_hit_bonus_modifier (op 0x116 "ToHitBonusModifier", FXOpcodes.cpp:7605).
function fxToHitBonus(_o, target, fx) {
	STAT_MOD(target, IE.IE_HITBONUS, fx);
	return FX_RESULT.PERMANENT; // FXOpcodes.cpp:7609 — INSTANT_PERMANENT expires after one apply
}

// fx_remove_curse (op 0x1a, FXOpcodes.cpp:2041) — unequip + drop cursed items
// (or just the PST jumble-curse effect when Parameter2 == 1).
function fxRemoveCurse(_o, target, fx, ctx) {
	if (fx.Parameter2 === 1) {
		// pst specific, other games don't use parameters
		target.fxqueue.removeAllEffects(ctx.resolveEffect("JumbleCurse"));
		return FX_RESULT.NOT_APPLIED;
	}
	const inv = target.inventory;
	const { querySlotEffects } = inv.svc();
	let i = inv.getSlotCount();
	while (i--) {
		// does this slot need unequipping
		if (!querySlotEffects(i)) continue;
		const slotItem = inv.getSlotItem(i);
		if (fx.Resource && !resRefEquals(slotItem?.ItemResRef, fx.Resource)) continue;
		if (!(inv.getItemFlag(i) & IE_INV_ITEM.CURSED)) continue;
		if (inv.unEquipItem(i, true)) {
			const tmp = inv.removeItem(i);
			if (inv.addSlotItem(tmp, -3) !== ASI.SUCCESS) {
				// couldn't place in inventory → put back and drop in the area
				inv.setSlotItem(tmp, i);
				target.dropItem?.(i, 0);
			}
		}
	}
	target.fxqueue.removeAllEffects(ctx.resolveEffect("ApplyEffectCurse"));
	return FX_RESULT.NOT_APPLIED;
}

// Resurrect helper (FXOpcodes.cpp:948–960) — move to the caster's area if needed,
// then revive. Shared by raise-dead / mass-raise-dead / resurrection.
function resurrectCore(owner, target, fx, ctx) {
	const caster = (ctx.getCasterObject ? ctx.getCasterObject(fx) : null) ?? owner;
	const area = caster?.getCurrentArea();
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (area && target.getCurrentArea() !== area) {
		moveBetweenAreasCore(game, target, area.getScriptRef(), fx.Pos, fx.Parameter2, true);
	}
	target.resurrect(fx.Pos);
}

// fx_mass_raise_dead (op 0x130, FXOpcodes.cpp:7903) — revive the whole party.
function fxMassRaiseDead(owner, _target, fx, ctx) {
	const game = ctx.game ?? owner?.services?.game;
	let i = game?.getPartySize(false) ?? 0;
	while (i--) {
		const actor = game.getPC(i, false);
		if (actor) resurrectCore(owner, actor, fx, ctx);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_dead_state (op 0x20 "Cure:Death", FXOpcodes.cpp:2140) — raise dead /
// resurrection; only when the target is dead (else variables get wrong).
function fxCureDead(owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) resurrectCore(owner, target, fx, ctx);
	return FX_RESULT.NOT_APPLIED;
}

// fx_death (op 0x0d "Death"/Death2/Death3, FXOpcodes.cpp:1425) — the death magic
// damage-type switch, eye-of-the-spirit / death-ward guards, then Damage + Die.
function fxDeath(_o, target, fx, ctx) {
	if (target.extstateGet(IE.EXTSTATE_EYE_SPIRIT)) {
		spendEye(target, OpcodeParams.EYE_SPIRIT);
		return FX_RESULT.ABORT;
	}
	// iwd2 death magic (Death2) is blocked by an active death ward
	if (target.fxqueue?.hasEffect?.("DeathWard")) {
		if (fx.Opcode === ctx.resolveEffect("Death2")) return FX_RESULT.NOT_APPLIED;
	}
	let damagetype = 0;
	switch (fx.Parameter2) {
		case 1:
			if (!target.getStat(IE.IE_DISABLECHUNKING)) target.baseStateSet(IE.STATE_FLAME);
			damagetype = DAMAGE.DAMAGE_FIRE;
			break;
		case 2:
		case 4: // "normal" death
			damagetype = DAMAGE.DAMAGE_CRUSHING;
			break;
		case 8: // CheckOnDeath handles the actual chunking
			damagetype = DAMAGE.DAMAGE_CRUSHING | DAMAGE.DAMAGE_CHUNKING;
			ctx.playSound?.("GORE", target?.Pos, AudioPreset.SPATIAL, SFXChannel.HITS);
			break;
		case 16:
			target.baseStateSet(IE.STATE_PETRIFIED);
			damagetype = DAMAGE.DAMAGE_CRUSHING;
			break;
		case 32:
			target.baseStateSet(IE.STATE_FROZEN);
			damagetype = DAMAGE.DAMAGE_COLD;
			break;
		case 64:
			if (!target.getStat(IE.IE_DISABLECHUNKING)) target.baseStateSet(IE.STATE_PETRIFIED);
			damagetype = DAMAGE.DAMAGE_CRUSHING | DAMAGE.DAMAGE_CHUNKING;
			ctx.playSound?.("GORE2", target?.Pos, AudioPreset.SPATIAL, SFXChannel.HITS);
			break;
		case 128:
			if (!target.getStat(IE.IE_DISABLECHUNKING)) target.baseStateSet(IE.STATE_FROZEN);
			damagetype = DAMAGE.DAMAGE_COLD | DAMAGE.DAMAGE_CHUNKING;
			ctx.playSound?.("GORE2", target?.Pos, AudioPreset.SPATIAL, SFXChannel.HITS);
			break;
		case 256:
			damagetype = DAMAGE.DAMAGE_ELECTRICITY;
			break;
		case 512: // disintegration
			damagetype = DAMAGE.DAMAGE_DISINTEGRATE;
			break;
		case 1024: // destruction
		default:
			damagetype = DAMAGE.DAMAGE_ACID;
	}
	if (target.getStat(IE.IE_DISABLECHUNKING)) damagetype &= ~DAMAGE.DAMAGE_CHUNKING;
	if (damagetype !== DAMAGE.DAMAGE_COLD) {
		// these two bits are turned off on death
		target.baseStateCure(IE.STATE_FROZEN | IE.STATE_PETRIFIED);
	}
	if (target.shouldModifyMorale()) BASE_SET(target, IE.IE_MORALE, 10);
	const giveXP = !ctx.inCutSceneMode(); // don't give xp in cutscenes
	const killer = ctx.getCasterObject ? ctx.getCasterObject(fx) : null;
	target.damage(0, damagetype, killer);
	target.die(killer, giveXP); // death has a damage type too
	// FXOpcodes.cpp:1514–1516: DeathWindowPlot only once the party is down
	if (ctx.game?.everyoneDead?.()) ctx.onEveryoneDead?.();
	return FX_RESULT.NOT_APPLIED;
}

// fx_power_word_kill (op 0xd1, FXOpcodes.cpp:5993) — kill if a stat is below a
// limit (default 60 HP); eye-of-the-spirit aborts.
function fxPowerWordKill(owner, target, fx, ctx) {
	let limit = 60;
	if (target.extstateGet(IE.EXTSTATE_EYE_SPIRIT)) {
		spendEye(target, OpcodeParams.EYE_SPIRIT);
		return FX_RESULT.ABORT;
	}
	if (fx.Parameter1) limit = fx.Parameter1;
	// normally hitpoints, but gemrb allows any stat
	const stat = target.getStat(fx.Parameter2 & 0xffff);
	if (stat < limit) target.die(owner);
	return FX_RESULT.NOT_APPLIED;
}

// fx_kill_creature_type (op 0x37, FXOpcodes.cpp:2595) — IDS match converts this
// effect into a normal Death (Parameter2 4).
function fxKillCreatureType(_o, target, fx, ctx) {
	if (matchIds(target, fx.Parameter2, fx.Parameter1, ctx)) {
		fx.Opcode = ctx.resolveEffect("Death");
		fx.TimingMode = FX_DURATION.INSTANT_PERMANENT;
		fx.Parameter1 = 0;
		fx.Parameter2 = 4;
		return FX_RESULT.APPLIED;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_power_word_sleep (op 0xd9, FXOpcodes.cpp:6272) — sleep if a stat is below a
// limit (default 20), translated into a State:Sleep effect.
function fxPowerWordSleep(owner, target, fx, ctx) {
	let limit = 20;
	if (fx.Parameter1) limit = fx.Parameter1;
	const stat = target.getStat(fx.Parameter2 & 0xffff);
	let x = fx.Parameter2 >>> 16; // rounds — ieDword >> 16 is logical (FXOpcodes.cpp:6282, TIM25-F2)
	if (!x) x = 5;
	if (stat > limit) return FX_RESULT.NOT_APPLIED;
	const gameTime = coreGameTime(ctx);
	const roundSize = ctx.time?.round_size ?? 0;
	fx.Duration = gameTime + x * roundSize;
	fx.TimingMode = FX_DURATION.ABSOLUTE;
	// FXOpcodes.cpp:6292 resolves fx_set_sleep_state_ref = "State:Helpless" (:794), NOT
	// "State:Sleep". Both `State:Helpless` and `State:Sleep` are bound in the bg2 and bg2ee
	// effect tables (`effects.ids:41`, both to 0x27), so the resolve succeeds either way;
	// the name is what matters, not a fallback (TIM25-F5, r2115).
	fx.Opcode = ctx.resolveEffect("State:Helpless");
	if (!ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) fx.Parameter2 = 0;
	return fxSetUnconscious(owner, target, fx, ctx);
}

// fx_alignment_invert (op 0x38, FXOpcodes.cpp:2613) — switch good/evil and/or
// lawful/chaotic via the compressed alignment lookup tables.
const AL_SWITCH_BOTH = [0, 0x33, 0x32, 0x31, 0, 0x23, 0x22, 0x21, 0, 0x13, 0x12, 0x11];
const AL_SWITCH_LAW = [0, 0x31, 0x32, 0x33, 0, 0x21, 0x22, 0x23, 0, 0x11, 0x12, 0x13];
const AL_SWITCH_GOOD = [0, 0x13, 0x12, 0x11, 0, 0x23, 0x22, 0x21, 0, 0x33, 0x32, 0x31];
/** fxAlignmentInvert (FXOpcodes.cpp:2618–2646). */
function fxAlignmentInvert(_o, target, fx) {
	let newalign = target.getStat(IE.IE_ALIGNMENT);
	if (!newalign) return FX_RESULT.APPLIED; // unset, do nothing
	// compress: GNE is the first 2 bits, LNC the 4/5 bits
	newalign = (newalign & IE.AL_GE_MASK) | (((newalign & IE.AL_LC_MASK) - 0x10) >> 2);
	switch (fx.Parameter2) {
		default:
			newalign = AL_SWITCH_BOTH[newalign];
			break;
		case 1: // switch good/evil
			newalign = AL_SWITCH_GOOD[newalign];
			break;
		case 2: // switch lawful/chaotic
			newalign = AL_SWITCH_LAW[newalign];
			break;
	}
	STAT_SET(target, IE.IE_ALIGNMENT, newalign);
	return FX_RESULT.APPLIED;
}

// fx_alignment_change (op 0x39, FXOpcodes.cpp:2648).
/** fxAlignmentChange (FXOpcodes.cpp:2649–2654). */
function fxAlignmentChange(_o, target, fx) {
	STAT_SET(target, IE.IE_ALIGNMENT, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_power_word_stun (op 0xd2, FXOpcodes.cpp:6019) — stun if a stat is below a
// limit (default 90), duration scaled by the stat, translated to State:Stun.
function fxPowerWordStun(owner, target, fx, ctx) {
	let limit = 90;
	if (fx.Parameter1) limit = fx.Parameter1;
	let stat = target.getStat(fx.Parameter2 & 0xffff);
	const x = fx.Parameter2 >>> 16; // dice sides — logical, not sign-extending (FXOpcodes.cpp:6030, TIM25-F1)
	if (stat > limit) return FX_RESULT.NOT_APPLIED;
	// delay is 1dx/2dx/3dx depending on the current stat
	stat = Math.trunc((stat * 3 + limit - 1) / limit);
	stat = ctx.roll(stat, x ? x : 4, 0) * (ctx.time?.round_size ?? 0);
	fx.Duration = coreGameTime(ctx) + stat;
	fx.TimingMode = FX_DURATION.ABSOLUTE;
	fx.Opcode = ctx.resolveEffect("State:Stun");
	return fxSetStun(owner, target, fx, ctx);
}

// fx_set_charmed_state (op 0x05 "State:Charmed"/ControlCreature, FXOpcodes.cpp:1148)
// — the charm/dire-charm/domination/thrall EA modes with the caster-enemy and
// player-charmed latches stored in DiceThrown/DiceSides.
function fxSetCharmed(owner, target, fx, ctx) {
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_PROTFROMEVIL)) return FX_RESULT.NOT_APPLIED;
	if (fx.Parameter1 && target.getStat(IE.IE_GENERAL) !== fx.Parameter1)
		return FX_RESULT.NOT_APPLIED;
	if (target.extstateGet(IE.EXTSTATE_EYE_MIND)) {
		spendEye(target, OpcodeParams.EYE_MIND);
		return FX_RESULT.ABORT;
	}
	// suppress all but the newest charm effect on the queue
	const charmedRef = ctx.resolveEffect("State:Charmed");
	const count = target.fxqueue.countEffects(charmedRef, -1, -1);
	if (count > 1 && target.fxqueue.getEffectOrder(charmedRef, fx) < count)
		return FX_RESULT.PERMANENT;

	let playercharmed;
	let casterenemy;
	if (fx.FirstApply) {
		target.clearActions(); // when charmed, the target forgets its current action
		const caster = (ctx.getCasterObject ? ctx.getCasterObject(fx) : null) ?? owner;
		casterenemy =
			caster?.Type === ScriptableType.ST_ACTOR ? caster.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF : true;
		if (!fx.DiceThrown) fx.DiceThrown = casterenemy ? 1 : 0;
		playercharmed = target.InParty;
		fx.DiceSides = playercharmed ? 1 : 0;
	} else {
		casterenemy = !!fx.DiceThrown;
		playercharmed = !!fx.DiceSides;
	}

	// FXOpcodes.cpp:1203–1257 — the display sits **above** each `case 100N` label ("intentional
	// fallthrough"), so Parameter2 = 1000…1005 prints nothing at all; IESDP op005 lists the six
	// as "no Feedback". The port had merged `case N` with `case 100N`, so every 100N charm also
	// printed Charmed/DireCharmed/Controlled (C-F1, r2110).
	const display = (str) => {
		if (fx.FirstApply) ctx.displayConstantStringName?.(str, GUIColors.WHITE, target);
	};
	switch (fx.Parameter2) {
		case 0: // charmed (neutral after charm)
			display(HCStrings.Charmed);
			break;
		case 1000:
			break;
		case 1: // charmed (hostile after charm)
			display(HCStrings.Charmed);
			if (!target.InParty) target.setBaseNoPCF(IE.IE_EA, IE.EA_ENEMY);
			break;
		case 1001:
			if (!target.InParty) target.setBaseNoPCF(IE.IE_EA, IE.EA_ENEMY);
			break;
		case 2: // dire charmed (neutral after charm)
			display(HCStrings.DireCharmed);
			break;
		case 1002:
			break;
		case 3: // dire charmed (hostile after charm)
			display(HCStrings.DireCharmed);
			if (!target.InParty) target.setBaseNoPCF(IE.IE_EA, IE.EA_ENEMY);
			break;
		case 1003:
			if (!target.InParty) target.setBaseNoPCF(IE.IE_EA, IE.EA_ENEMY);
			break;
		case 4: // controlled by cleric
			display(HCStrings.Controlled);
			if (!target.InParty) target.setBaseNoPCF(IE.IE_EA, IE.EA_ENEMY);
			target.setSpellState(OpcodeParams.SS_DOMINATION);
			break;
		case 1004:
			if (!target.InParty) target.setBaseNoPCF(IE.IE_EA, IE.EA_ENEMY);
			target.setSpellState(OpcodeParams.SS_DOMINATION);
			break;
		case 5: // thrall
			display(HCStrings.Charmed);
			STAT_SET(target, IE.IE_EA, IE.EA_ENEMY);
			STAT_SET(target, IE.IE_THRULLCHARM, 1);
			return FX_RESULT.PERMANENT;
		case 1005:
			STAT_SET(target, IE.IE_EA, IE.EA_ENEMY);
			STAT_SET(target, IE.IE_THRULLCHARM, 1);
			return FX_RESULT.PERMANENT;
	}
	target.stateSet(IE.STATE_CHARMED);
	if (playercharmed) {
		target.setStat(IE.IE_EA, casterenemy ? IE.EA_CHARMEDPC : IE.EA_CHARMED, 1);
	} else {
		target.setStat(IE.IE_EA, casterenemy ? IE.EA_ENEMY : IE.EA_CHARMED, 1);
	}
	return FX_RESULT.PERMANENT; // don't stick if permanent
}

// fx_imprisonment (op 0xd3, FXOpcodes.cpp:6047) — avatar removal + portrait icon;
// odd special-casing for (fake) familiars via IsVariable.
function fxImprisonment(_o, target, fx, ctx) {
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (target.getBase(IE.IE_EA) === IE.EA_FAMILIAR) {
		if (fx.IsVariable === 1) {
			target.getCurrentArea()?.removeActor(target);
			return FX_RESULT.NOT_APPLIED;
		} else if (fx.IsVariable === 2) {
			target.baseStateSet(IE.STATE_DEAD);
			target.setBase(IE.IE_EA, IE.EA_NEUTRAL);
			target.setPersistent(-1);
			return FX_RESULT.NOT_APPLIED;
		} else if (fx.IsVariable === 3) {
			target.setBase(IE.IE_EA, IE.EA_NEUTRAL);
			target.setPersistent(-1);
		} else {
			if (game) {
				game.familiarBlock = false;
				game.FamiliarOwner = 0;
			}
			target.getCurrentArea()?.removeActor(target);
			return FX_RESULT.NOT_APPLIED;
		}
	}
	STAT_SET(target, IE.IE_AVATARREMOVAL, 1);
	target.addPortraitIcon(PI.PRISON);
	target.sendDiedTrigger();
	target.stop();
	if (target.InParty) game?.leaveParty(target);
	return FX_RESULT.APPLIED;
}

// fx_freedom (op 0xd4 "Cure:Imprisonment", FXOpcodes.cpp:6078) — free from
// imprisonment and maze.
function fxFreedom(_o, target, _fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Imprisonment"));
	target.fxqueue.removeAllEffects(ctx.resolveEffect("Maze"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_maze (op 0xd5, FXOpcodes.cpp:6086) — combat-only version (Parameter2) or
// the INT-based lucky-roll duration; avatar removal + MAZE icon + stop.
/** fxMaze (FXOpcodes.cpp:6087–6116). */
function fxMaze(_o, target, fx, ctx) {
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (fx.Parameter2) {
		// this version of maze works only in combat
		if (!fx.FirstApply && !game?.combatCounter) return FX_RESULT.NOT_APPLIED;
	} else if (fx.FirstApply) {
		// maze dice number/size from the intelligence bonus table (columns 3/4)
		const stat = target.getSafeStat(IE.IE_INT);
		const size = ctx.gameData?.getIntelligenceBonus(3, stat) ?? 0;
		const dice = ctx.gameData?.getIntelligenceBonus(4, stat) ?? 0;
		const roundSize = ctx.time?.round_size ?? 0;
		fx.Duration = (game?.gameTime ?? 0) + target.luckyRoll(dice, size, 0, LR.NEGATIVE) * roundSize;
		// fix DELAY_PERMANENT to a non-oneshot (bg2 spwi813)
		fx.TimingMode = FX_DURATION.INSTANT_LIMITED;
	}
	if (ctx.inCutSceneMode()) return FX_RESULT.APPLIED;
	STAT_SET(target, IE.IE_AVATARREMOVAL, 1);
	target.addPortraitIcon(PI.MAZE);
	target.stop();
	return FX_RESULT.APPLIED;
}

// fx_avatar_removal_modifier (op 0x13b, FXOpcodes.cpp:8066).
function fxAvatarRemoval(_o, target, fx) {
	STAT_SET(target, IE.IE_AVATARREMOVAL, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_cure_intoxication (op 0xa4, FXOpcodes.cpp:5174).
function fxCureIntoxication(_o, target, _fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("IntoxicationModifier"));
	BASE_SET(target, IE.IE_INTOXICATION, 0);
	return FX_RESULT.NOT_APPLIED;
}

// fx_cure_sanctuary_state (op 0xa0, FXOpcodes.cpp:5132).
function fxCureSanctuary(_o, target, _fx, ctx) {
	STAT_SET(target, IE.IE_SANCTUARY, 0);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("Overlay:Sanctuary"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_unpause_caster (op 0xa3 "Cure:CasterHold", FXOpcodes.cpp:7418).
function fxCureCasterHold(_o, target, _fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("PauseTarget"));
	target.setWait(0); // unsure, but makes sense
	return FX_RESULT.NOT_APPLIED;
}

// fx_damageluck_modifier (op 0xfa, FXOpcodes.cpp:7067).
function fxDamageLuck(_o, target, fx) {
	STAT_MOD(target, IE.IE_DAMAGELUCK, fx);
	return FX_RESULT.APPLIED;
}

// fx_cure_petrified_state (op 0x2b, FXOpcodes.cpp:2334) — cure petrification;
// iwd2 auto-joins exportable non-party actors back (no dialog available).
function fxCurePetrification(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_PETRIFIED);
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (
		ctx.hasFeature(GFFlags.RULES_3ED) &&
		!target.InParty &&
		target.getBase(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE
	) {
		game?.joinParty(target, 0);
		target.setBase(IE.IE_EA, IE.EA_PC);
		target.setScript("DEFAULT", 4 /* AI_SCRIPT_LEVEL */, true);
		target.setScript("", 5 /* SCR_RACE */, true);
		target.setScript("", 6 /* SCR_GENERAL */, true);
		target.setScript("DPLAYER2", 7 /* SCR_DEFAULT */, false);
		// the spell doesn't do it
		target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.PETRIFIED);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_set_aid_state (op 0x81 "AidNonCumulative", FXOpcodes.cpp:4227) — temporary
// HP + saves + to-hit/damage; non-cumulative.
function fxSetAid(_o, target, fx, ctx) {
	if (!fx.Parameter2) fx.Parameter2 = ctx.roll(fx.Parameter1, 8, 0);
	if (target.stateGet(IE.STATE_AID)) return FX_RESULT.NOT_APPLIED; // aid is non cumulative
	target.stateSet(IE.STATE_AID);
	target.setSpellState(OpcodeParams.SS_AID);
	STAT_ADD(target, IE.IE_MAXHITPOINTS, fx.Parameter2);
	// this better happens after increasing maxhitpoints
	if (fx.FirstApply) BASE_ADD(target, IE.IE_HITPOINTS, fx.Parameter2);
	handleHeldSaves(target, fx.Parameter1, ctx);
	// bless effect too
	target.ToHit.HandleFxBonus(fx.Parameter1, false); // a kept effect (DRAIN-SAVES-1)
	STAT_ADD(target, IE.IE_DAMAGEBONUS, fx.Parameter1);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.AID);
		target.setColorMod?.(0xff, RGBModifier.ADD, 30, new Color(50, 50, 50, 0));
	}
	return FX_RESULT.APPLIED;
}

// fx_set_bless_state (op 0x82 "BlessNonCumulative", FXOpcodes.cpp:4259) —
// to-hit/damage/morale; non-cumulative, removes Bane on first apply.
function fxSetBless(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_BLESS)) return FX_RESULT.NOT_APPLIED; // bless is non cumulative
	if (fx.FirstApply) target.fxqueue.removeAllEffects(ctx.resolveEffect("Bane"));
	target.stateSet(IE.STATE_BLESS);
	target.setSpellState(OpcodeParams.SS_BLESS);
	target.ToHit.HandleFxBonus(fx.Parameter1, false); // a kept effect (DRAIN-SAVES-1)
	STAT_ADD(target, IE.IE_DAMAGEBONUS, fx.Parameter1);
	if (target.shouldModifyMorale()) STAT_ADD(target, IE.IE_MORALE, fx.Parameter1);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.BLESS);
		target.setColorMod?.(0xff, RGBModifier.ADD, 30, new Color(0xc0, 0x80, 0, 0));
	}
	return FX_RESULT.APPLIED;
}

// fx_set_chant_state (op 0x83 "ChantNonCumulative", FXOpcodes.cpp:4283).
function fxSetChant(_o, target, fx) {
	if (target.stateGet(IE.STATE_CHANT)) return FX_RESULT.NOT_APPLIED; // chant is non cumulative
	target.stateSet(IE.STATE_CHANT);
	target.setSpellState(OpcodeParams.SS_GOODCHANT);
	STAT_ADD(target, IE.IE_LUCK, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_set_holy_state (op 0x84 "HolyNonCumulative", FXOpcodes.cpp:4296) — holy
// power: STR/CON/DEX; non-cumulative.
function fxSetHoly(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_HOLY)) return FX_RESULT.NOT_APPLIED; // holy power is non cumulative
	target.stateSet(IE.STATE_HOLY);
	// setting the spell state to be compatible with iwd2
	target.setSpellState(OpcodeParams.SS_HOLYMIGHT);
	STAT_ADD(target, IE.IE_STR, fx.Parameter1);
	STAT_ADD(target, IE.IE_CON, fx.Parameter1);
	STAT_ADD(target, IE.IE_DEX, fx.Parameter1);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) {
		target.addPortraitIcon(PI.HOLY);
		target.setColorMod?.(0xff, RGBModifier.ADD, 30, new Color(0x80, 0x80, 0x80, 0));
	}
	return FX_RESULT.APPLIED;
}

// fx_luck_cumulative (op 0x85 "LuckCumulative", FXOpcodes.cpp:4331).
function fxLuckCumulative(_o, target, fx) {
	target.setSpellState(OpcodeParams.SS_LUCK);
	STAT_ADD(target, IE.IE_LUCK, fx.Parameter1);
	STAT_ADD(target, IE.IE_DAMAGELUCK, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_experience_modifier (op 0x68, FXOpcodes.cpp:3609).
function fxExperience(_o, target, fx) {
	BASE_MOD(target, IE.IE_XP, fx);
	return FX_RESULT.NOT_APPLIED;
}

// fx_explore_modifier (op 0x10c in effects.ids — 0x126 is ExistanceDelayModifier; FXOpcodes.cpp:320, :7372; FOG21-F3, r2111).
function fxExplore(_o, target, fx) {
	if (fx.Parameter2) STAT_SET(target, IE.IE_EXPLORE, fx.Parameter1);
	else STAT_SET(target, IE.IE_EXPLORE, 1);
	return FX_RESULT.APPLIED;
}

// fx_auracleansing_modifier (op 0xbc, FXOpcodes.cpp:5576).
function fxAuraCleansing(_o, target, fx) {
	STAT_SET(target, IE.IE_AURACLEANSING, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_morale_break_modifier (op 0x6a, FXOpcodes.cpp:3648) — permanent morale
// break doesn't stick.
/** fxMoraleBreak (FXOpcodes.cpp:3650–3658). */
function fxMoraleBreak(_o, target, fx) {
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) BASE_MOD(target, IE.IE_MORALEBREAK, fx);
	else STAT_MOD(target, IE.IE_MORALEBREAK, fx);
	return FX_RESULT.PERMANENT;
}

// fx_gold_modifier (op 0x69, FXOpcodes.cpp:3618) — non-party gold stat; party
// gold lives on the game object.
function fxGold(_o, target, fx, ctx) {
	if (!target.InParty) {
		STAT_MOD(target, IE.IE_GOLD, fx);
		return FX_RESULT.NOT_APPLIED;
	}
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	// PartyGold is ieDword (Game.h:257) and AddGold takes an int, so the two party
	// branches do unsigned arithmetic (product wraps mod 2^32) and only then read the
	// result as signed — FX-17 (r1807).
	const partyGold = game?.partyGold ?? 0;
	let gold;
	switch (fx.Parameter2) {
		case MOD_TYPE.ADDITIVE:
			// FXOpcodes.cpp:3632 — `gold = fx->Parameter1;` into an `int gold`, so a
			// negative parameter stays negative on the classic-bg1 path too.
			gold = ctx.hasFeature(GFFlags.FIXED_MORALE_OPCODE) ? -(fx.Parameter1 | 0) : fx.Parameter1 | 0;
			break;
		case MOD_TYPE.ABSOLUTE:
			gold = ((fx.Parameter1 - partyGold) >>> 0) | 0;
			break;
		case MOD_TYPE.PERCENT:
			gold = ((((Math.imul(partyGold, fx.Parameter1) >>> 0) / 100) >>> 0) - partyGold) | 0;
			break;
		default:
			gold = -(fx.Parameter1 | 0);
			break;
	}
	game?.addGold(gold);
	return FX_RESULT.NOT_APPLIED;
}

// fx_reputation_modifier (op 0x6c, FXOpcodes.cpp:3672) — individual reputation,
// or the EE party-reputation modes (Parameter2 >= 3, lower limit 100).
function fxReputation(_o, target, fx, ctx) {
	if (fx.Parameter2 < 3) {
		STAT_MOD(target, IE.IE_REPUTATION, fx);
	} else {
		const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
		// Reputation is ieDword (Game.h:261) and SetReputation takes ieDword, so the
		// `Parameter1 * 10` and `Reputation * Parameter1` products wrap mod 2^32 —
		// FX-17 (r1807).
		const rep = game?.reputation ?? 0;
		const p1 = fx.Parameter1 >>> 0;
		if (fx.Parameter2 === 3) game?.setReputation((rep + Math.imul(p1, 10)) >>> 0, 100);
		else if (fx.Parameter2 === 4) game?.setReputation(Math.imul(p1, 10) >>> 0, 100);
		else game?.setReputation(((Math.imul(rep, p1) >>> 0) / 100) >>> 0, 100);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_melee_to_hit_modifier (op 0x11c, FXOpcodes.cpp:7683).
function fxMeleeHit(_o, target, fx) {
	STAT_MOD(target, IE.IE_MELEETOHIT, fx);
	return FX_RESULT.APPLIED;
}

// fx_melee_damage_modifier (op 0x11d, FXOpcodes.cpp:7691).
function fxMeleeDamage(_o, target, fx) {
	STAT_MOD(target, IE.IE_MELEEDAMAGE, fx);
	return FX_RESULT.APPLIED;
}

// fx_strength_bonus_modifier (op 0x60, FXOpcodes.cpp:3479) — exceptional strength.
function fxStrengthBonus(_o, target, fx) {
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) BASE_MOD(target, IE.IE_STREXTRA, fx);
	else STAT_MOD(target, IE.IE_STREXTRA, fx);
	return FX_RESULT.APPLIED;
}

// fx_checkforberserk_modifier (op 0xf5, FXOpcodes.cpp:7036).
function fxCheckForBerserk(_o, target, fx) {
	STAT_SET(target, IE.IE_CHECKFORBERSERK, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_berserkstage1_modifier (op 0xf6, FXOpcodes.cpp:7042).
/** fxBerserkStage1 (FXOpcodes.cpp:7043–7048). */
function fxBerserkStage1(_o, target, fx) {
	STAT_SET(target, IE.IE_BERSERKSTAGE1, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_berserkstage2_modifier (op 0xf7, FXOpcodes.cpp:7048) — also sets the berserk state.
/** fxBerserkStage2 (FXOpcodes.cpp:7050–7056). */
function fxBerserkStage2(_o, target, fx) {
	STAT_SET(target, IE.IE_BERSERKSTAGE2, fx.Parameter2);
	target.stateSet(IE.STATE_BERSERK);
	return FX_RESULT.APPLIED;
}

// fx_dontjump_modifier (op 0xb8, FXOpcodes.cpp:5510).
function fxDontJump(_o, target, fx) {
	STAT_SET(target, IE.IE_DONOTJUMP, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_offscreenai_modifier (op 0x125, FXOpcodes.cpp:7768) — also activates.
function fxOffscreenAI(_o, target, fx) {
	STAT_SET(target, IE.IE_ENABLEOFFSCREENAI, fx.Parameter2);
	target.activate();
	return FX_RESULT.APPLIED;
}

// fx_existence_delay_modifier (op 0x126, FXOpcodes.cpp:7775).
/** fxExistenceDelay (FXOpcodes.cpp:7776–7780). */
function fxExistenceDelay(_o, target, fx) {
	STAT_SET(target, IE.IE_EXISTANCEDELAY, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_npc_bump (op 0x12c, FXOpcodes.cpp:7867) — unknown effect, known stat position.
function fxNPCBump(_o, target, fx) {
	STAT_MOD(target, IE.IE_NPCBUMP, fx);
	return FX_RESULT.APPLIED;
}

// fx_generic_effect (FXOpcodes.cpp:5989) — handled in the most appropriate place
// elsewhere in the engine; the effect just sticks.
function fxGenericEffect() {
	return FX_RESULT.APPLIED;
}

// fx_level_modifier (op 0x61, FXOpcodes.cpp:3469).
function fxLevel(_o, target, fx) {
	STAT_MOD(target, IE.IE_LEVEL, fx);
	return FX_RESULT.APPLIED;
}

// fx_force_surge_modifier (op 0x118, FXOpcodes.cpp:7622) — absolute set.
function fxForceSurge(_o, target, fx) {
	// FXOpcodes.cpp:7625 + EffectQueue.h:102 — STAT_MOD_VAR(IE_FORCESURGE, MOD_ABSOLUTE):
	// value is the MOD_ABSOLUTE constant (1), the mode is Parameter2.
	target.newStat(IE.IE_FORCESURGE, MOD_TYPE.ABSOLUTE, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_wild_surge_modifier (op 0x119, FXOpcodes.cpp:7630).
function fxWildSurge(_o, target, fx) {
	STAT_MOD(target, IE.IE_SURGEMOD, fx);
	return FX_RESULT.APPLIED;
}

// fx_turnlevel_modifier (op 0x121, FXOpcodes.cpp:8242).
function fxTurnLevel(_o, target, fx) {
	STAT_MOD(target, IE.IE_TURNUNDEADLEVEL, fx);
	return FX_RESULT.APPLIED;
}

// fx_set_concealment (op 0x123, FXOpcodes.cpp:8104) — melee (low byte) or
// ranged (high byte) concealment on IE_ETHEREALNESS.
function fxSetConcealment(_o, target, fx) {
	const concealment = fx.Parameter1 & 0x64;
	if (fx.Parameter2 === 0) STAT_ADD(target, IE.IE_ETHEREALNESS, concealment);
	else STAT_ADD(target, IE.IE_ETHEREALNESS, concealment << 8);
	return FX_RESULT.APPLIED;
}

// fx_miscast_magic_modifier (op 0x3c, FXOpcodes.cpp:2707) — spell failure /
// dead magic by caster type, with the gemrb set-value extensions (6/7/8).
function fxMiscastMagic(_o, target, fx) {
	switch (fx.Parameter2) {
		case 3:
			STAT_SET(target, IE.IE_DEADMAGIC, 1);
			STAT_ADD(target, IE.IE_SPELLFAILUREMAGE, fx.Parameter1);
			break;
		case 0:
			STAT_ADD(target, IE.IE_SPELLFAILUREMAGE, fx.Parameter1);
			break;
		case 4:
			STAT_SET(target, IE.IE_DEADMAGIC, 1);
			STAT_ADD(target, IE.IE_SPELLFAILUREPRIEST, fx.Parameter1);
			break;
		case 1:
			STAT_ADD(target, IE.IE_SPELLFAILUREPRIEST, fx.Parameter1);
			break;
		case 5:
			STAT_SET(target, IE.IE_DEADMAGIC, 1);
			STAT_ADD(target, IE.IE_SPELLFAILUREINNATE, fx.Parameter1);
			break;
		case 2:
			STAT_ADD(target, IE.IE_SPELLFAILUREINNATE, fx.Parameter1);
			break;
		case 6:
			STAT_SET(target, IE.IE_SPELLFAILUREMAGE, fx.Parameter1);
			break;
		case 7:
			STAT_SET(target, IE.IE_SPELLFAILUREPRIEST, fx.Parameter1);
			break;
		case 8:
			STAT_SET(target, IE.IE_SPELLFAILUREINNATE, fx.Parameter1);
			break;
		default:
			return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.APPLIED;
}

// fx_bonus_wizard_spells (op 0x2a "WizardSpellSlotsModifier", FXOpcodes.cpp:2303)
// — Parameter2 0 doubles slots up to Parameter1; 0x200 doubles at Parameter1
// (HoW); else a level bitfield adds Parameter1 slots per set level.
function fxBonusWizardSpells(_o, target, fx) {
	const book = target.spellbook ?? target.services.spellbook;
	if (!fx.Parameter2) {
		for (let j = 0; j < fx.Parameter1 && j < MAX_SPELL_LEVEL; j++) {
			book.setMemorizableSpellsCount(0, IE_SPELL_TYPE_WIZARD, j, true);
		}
		return FX_RESULT.APPLIED;
	}
	if (fx.Parameter2 === 0x200) {
		// FXOpcodes.cpp:2317–2321 — unsigned j = P1-1 wraps at P1=0 and skips.
		const j = (fx.Parameter1 - 1) >>> 0;
		if (j < MAX_SPELL_LEVEL) book.setMemorizableSpellsCount(0, IE_SPELL_TYPE_WIZARD, j, true);
	}
	let i = 1;
	for (let j = 0; j < MAX_SPELL_LEVEL; j++) {
		if (fx.Parameter2 & i)
			book.setMemorizableSpellsCount(fx.Parameter1, IE_SPELL_TYPE_WIZARD, j, true);
		i <<= 1;
	}
	return FX_RESULT.APPLIED;
}

// fx_bonus_priest_spells (op 0x40 "PriestSpellSlotsModifier", FXOpcodes.cpp:2767)
// — as wizard, but the HoW 0x200 branch adds Parameter1 (not doubles) and returns.
function fxBonusPriestSpells(_o, target, fx) {
	const book = target.spellbook ?? target.services.spellbook;
	if (!fx.Parameter2) {
		for (let j = 0; j < fx.Parameter1 && j < MAX_SPELL_LEVEL; j++) {
			book.setMemorizableSpellsCount(0, IE_SPELL_TYPE_PRIEST, j, true);
		}
		return FX_RESULT.APPLIED;
	}
	if (fx.Parameter2 === 0x200) {
		// FXOpcodes.cpp:2767+ — the 0x200 branch has no bounds check upstream
		// either, but P1=0 wraps to 0xffffffff as unsigned and would index -1.
		const j = (fx.Parameter1 - 1) >>> 0;
		book.setMemorizableSpellsCount(fx.Parameter1, IE_SPELL_TYPE_PRIEST, j, true);
		return FX_RESULT.APPLIED;
	}
	let i = 1;
	for (let j = 0; j < MAX_SPELL_LEVEL; j++) {
		if (fx.Parameter2 & i)
			book.setMemorizableSpellsCount(fx.Parameter1, IE_SPELL_TYPE_PRIEST, j, true);
		i <<= 1;
	}
	return FX_RESULT.APPLIED;
}

// fx_scripting_state (op 0x11a, FXOpcodes.cpp:7638) — only positive indices <= 100.
function fxScriptingState(_o, target, fx) {
	if (fx.Parameter2 > 100) return FX_RESULT.NOT_APPLIED;
	// Port addition (rule 12): FXOpcodes.cpp:7648 writes IE_SCRIPTINGSTATE1 + Parameter2
	// straight into Modified[], so Parameter2 100 addresses index 256 — one past the
	// MAX_STATS-sized array (Actor.h:41). Upstream writes out of bounds there; the port's
	// SetStat guard drops it, which would otherwise be silent. Still FX_APPLIED, because
	// upstream's return value does not depend on the write.
	const stat = IE.IE_SCRIPTINGSTATE1 + fx.Parameter2;
	if (stat >= MAX_STATS) {
		log(
			LogLevel.WARNING,
			"FXOpcodes",
			"ScriptingState: index {} (IE_SCRIPTINGSTATE1 + {}) is past MAX_STATS {}; write dropped (FXOpcodes.cpp:7648 writes out of bounds)",
			stat,
			fx.Parameter2,
			MAX_STATS,
		);
		return FX_RESULT.APPLIED;
	}
	STAT_SET(target, stat, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_ignore_dialogpause_modifier (op 0xc2, FXOpcodes.cpp:5753).
function fxIgnoreDialogPause(_o, target, fx) {
	STAT_SET(target, IE.IE_IGNOREDIALOGPAUSE, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_identify (op 0x95, FXOpcodes.cpp:4849) — party members start the identify screen.
function fxIdentify(_o, target, _fx, ctx) {
	if (target.InParty) {
		BASE_SET(target, IE.IE_IDENTIFYMODE, 1);
		ctx.setEventFlag?.(64 /* EF_IDENTIFY */);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_title_modifier (op 0x120, FXOpcodes.cpp:7732).
function fxTitle(_o, target, fx) {
	if (fx.Parameter2) STAT_SET(target, IE.IE_TITLE2, fx.Parameter1);
	else STAT_SET(target, IE.IE_TITLE1, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_set_blur_state (op 0x41, FXOpcodes.cpp:2820) — death stops it; PST
// non-stacking removes the old spell for renewed duration.
function fxSetBlur(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	if (
		ctx.hasFeature(GFFlags.PST_STATE_FLAGS) &&
		target.stateGet(IE.STATE_BLUR) &&
		fx.SourceType === 2
	) {
		// FXOpcodes.cpp:2830–2834 — again RemoveAllEffects(ResRef), the source overload
		// (EffectQueue.cpp:1424), not the opcode one.
		const tmp = fx.SourceRef;
		fx.SourceRef = "";
		target.fxqueue.removeAllEffectsBySource(tmp);
		fx.SourceRef = tmp;
	}
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.baseStateSet(IE.STATE_BLUR);
	else target.stateSet(IE.STATE_BLUR);
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) target.addPortraitIcon(PI.BLUR);
	return FX_RESULT.PERMANENT;
}

// fx_set_stat (op 0x124 "Stat:SetStat", FXOpcodes.cpp:8163) — generic stat set
// with the EE stat translation (400 → encumbrance, 387+ → damage bonus type).
const DAMAGE_MOD_MAP = [4, 2, 9, 3, 1, 8, 6, 5, 10, 7, 11, 12, 13];
/** fxSetStat (FXOpcodes.cpp:8163–8190). */
function fxSetStat(owner, target, fx, ctx) {
	let stat = fx.Parameter2 & 0x0000ffff;
	const type = fx.Parameter2 >>> 16; // ieDword >> 16 logical, then narrowed to ieWord (FXOpcodes.cpp:8169, TIM25-F3)
	if ((stat > 255 && stat < 387) || stat > 400) return FX_RESULT.NOT_APPLIED;
	if (stat === 400) {
		stat = IE.IE_ENCUMBRANCE;
	} else if (stat >= 387) {
		stat = DAMAGE_MOD_MAP[stat - 387];
		fx.Opcode = ctx.resolveEffect("DamageBonusModifier2");
		fx.Parameter2 = stat;
		return fxDamageBonus2(owner, target, fx);
	}
	target.newStat(stat, fx.Parameter1, type);
	return FX_RESULT.APPLIED;
}

// FXOpcodes.cpp:860–881 — the gradients of stone and ice, and SetGradient.
const FX_STONE_GRADIENT = 72; // also used for petrification
const FX_IWD_STONE_GRADIENT = 14; // for stoneskin, not petrification
const FX_ICE_GRADIENT = 71;
const fxFullstone = Object.freeze(new Array(7).fill(FX_STONE_GRADIENT));
const fxIwdFullstone = Object.freeze(new Array(7).fill(FX_IWD_STONE_GRADIENT));
const fxFullwhite = Object.freeze(new Array(7).fill(FX_ICE_GRADIENT));

/** SetGradient (FXOpcodes.cpp:867–881): each gradient goes into the body's byte of IE_COLORS+i, or
 * into all four (weapon, shield and helmet too); then the animation keeps these colours. */
function setGradient(target, gradients, equipment) {
	for (let i = 0; i < 7; i++) {
		let gradient = gradients[i];
		if (equipment) {
			gradient |= gradient << 16;
			gradient |= gradient << 8;
		} else {
			gradient |= target.getStat(IE.IE_COLORS + i) & ~0xff;
		}
		STAT_SET(target, IE.IE_COLORS + i, gradient >>> 0);
	}
	target.setLockedPalette(gradients, equipment);
}

// fx_set_sanctuary_state (op 0x99, FXOpcodes.cpp:5018) — the sanctuary overlay;
// the locked-palette presentation rides a seam.
function fxSetSanctuary(_o, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_SANCTUARY)) return FX_RESULT.NOT_APPLIED;
	if (!fx.Parameter2) fx.Parameter2 = 1;
	STAT_SET(target, IE.IE_SANCTUARY, fx.Parameter2);
	// bg2 gives more than iwd2, so the EE flag gates the locked palette
	if (!ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) target.setLockedPalette(fxFullwhite); // :5034
	return FX_RESULT.APPLIED;
}

// fx_set_entangle_state (op 0x9a, FXOpcodes.cpp:5040).
function fxSetEntangle(_o, target, fx) {
	if (target.hasSpellState(OpcodeParams.SS_FREEACTION)) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_AEGIS)) return FX_RESULT.NOT_APPLIED;
	if (!fx.Parameter2) fx.Parameter2 = 1;
	STAT_SET_PCF(target, IE.IE_ENTANGLE, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_set_minorglobe_state (op 0x9b, FXOpcodes.cpp:5054) — globe bit 0, resisted
// levels in bits 2+.
function fxSetMinorGlobe(_o, target) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	STAT_BIT_OR_PCF(target, IE.IE_MINORGLOBE, 1);
	return FX_RESULT.APPLIED;
}

// fx_set_shieldglobe_state (op 0x9c, FXOpcodes.cpp:5067).
function fxSetShieldGlobe(_o, target) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	STAT_SET_PCF(target, IE.IE_SHIELDGLOBE, 1);
	return FX_RESULT.APPLIED;
}

// fx_set_web_state (op 0x9d, FXOpcodes.cpp:5078) — web + held + helpless.
function fxSetWeb(_o, target) {
	if (target.hasSpellState(OpcodeParams.SS_FREEACTION)) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_AEGIS)) return FX_RESULT.NOT_APPLIED;
	target.setSpellState(OpcodeParams.SS_WEB);
	STAT_SET_PCF(target, IE.IE_WEB, 1); // attack penalty in IWD2
	STAT_SET(target, IE.IE_HELD, 1);
	target.stateSet(IE.STATE_HELPLESS);
	return FX_RESULT.APPLIED;
}

// fx_set_grease_state (op 0x9e, FXOpcodes.cpp:5093) — movement rate is set by
// separate opcodes in all engines.
function fxSetGrease(_o, target) {
	if (target.hasSpellState(OpcodeParams.SS_FREEACTION)) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_AEGIS)) return FX_RESULT.NOT_APPLIED;
	target.setSpellState(OpcodeParams.SS_GREASE);
	STAT_SET_PCF(target, IE.IE_GREASE, 1);
	return FX_RESULT.APPLIED;
}

// fx_mirror_image_modifier (op 0x9f, FXOpcodes.cpp:5106) — mirror images;
// Parameter2 selects the reflection spell state.
function fxMirrorImage(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	if (!fx.Parameter1) return FX_RESULT.NOT_APPLIED;
	if (ctx.hasFeature(GFFlags.PST_STATE_FLAGS)) target.stateSet(IE.STATE_PST_MIRROR);
	else target.stateSet(IE.STATE_MIRROR);
	if (fx.Parameter2) target.setSpellState(OpcodeParams.SS_REFLECTION);
	else target.setSpellState(OpcodeParams.SS_MIRRORIMAGE);
	// no such stat in the original IE
	STAT_SET(target, IE.IE_MIRRORIMAGES, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_stoneskin_modifier (op 0xd7, FXOpcodes.cpp:6298) — stoneskin/ironskin;
// the gradient presentation rides a seam.
function fxStoneskin(_o, target, fx, ctx) {
	if (!fx.Parameter1) {
		playRemoveEffect(target, fx, ctx, "EFF_E02");
		return FX_RESULT.NOT_APPLIED;
	}
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	// bg2 style stoneskin; EE supports hybrid games via spell states
	if (ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) {
		// Port deviation (rule 25; STONEDICE-1): the dice fall once. Upstream rolls them at every
		// refresh of the creature and adds them to the amount, so the skins never run out.
		if (fx.Parameter2 && fx.FirstApply)
			fx.Parameter1 = ctx.roll(fx.DiceThrown, fx.DiceSides, fx.Parameter1);
		target.setSpellState(OpcodeParams.SS_STONESKIN);
	} else if (fx.Parameter2) {
		target.setSpellState(OpcodeParams.SS_IRONSKIN); // iwds differentiate iron skins
	} else {
		target.setSpellState(OpcodeParams.SS_STONESKIN);
	}
	if (ctx.hasFeature(GFFlags.IWD_REST_SPAWNS)) setGradient(target, fxIwdFullstone, true);
	else setGradient(target, fxFullstone, false);
	STAT_SET(target, IE.IE_STONESKINS, fx.Parameter1);
	target.addPortraitIcon(PI.STONESKIN);
	return FX_RESULT.APPLIED;
}

// The color opcodes (FXOpcodes.cpp:1302–2525) — SetColorMod/SetColor are
// presentation seams; HackColorEffects is the off-hand gradient fixup.
function fxSetColorGradient(_o, target, fx) {
	target.fxqueue?.hackColorEffects?.(target, fx);
	target.setColor?.(fx.Parameter2, fx.Parameter1);
	return FX_RESULT.APPLIED;
}
/** fxSetColorRGB (FXOpcodes.cpp:1311–1319). */
function fxSetColorRGB(_o, target, fx) {
	target.fxqueue?.hackColorEffects?.(target, fx);
	target.setColorMod?.(fx.Parameter2 & 0xff, RGBModifier.ADD, -1, Color.fromBGRA(fx.Parameter1));
	return FX_RESULT.APPLIED;
}
/** fxSetColorRGBGlobal (FXOpcodes.cpp:1321–1328). */
function fxSetColorRGBGlobal(_o, target, fx) {
	target.setColorMod?.(0xff, RGBModifier.ADD, -1, Color.fromBGRA(fx.Parameter1));
	return FX_RESULT.APPLIED;
}
/** fxSetColorPulseRGB (FXOpcodes.cpp:1331–1339). */
function fxSetColorPulseRGB(_o, target, fx) {
	target.fxqueue?.hackColorEffects?.(target, fx);
	const speed = (fx.Parameter2 >> 16) & 0xff;
	target.setColorMod?.(fx.Parameter2 & 0xff, RGBModifier.ADD, speed, Color.fromBGRA(fx.Parameter1));
	return FX_RESULT.APPLIED;
}
/** fxSetColorPulseRGBGlobal (FXOpcodes.cpp:1342–1348). */
function fxSetColorPulseRGBGlobal(_o, target, fx) {
	const speed = (fx.Parameter2 >> 16) & 0xff;
	target.setColorMod?.(0xff, RGBModifier.ADD, speed, Color.fromBGRA(fx.Parameter1));
	return FX_RESULT.APPLIED;
}
function fxBriefRGB(_o, target, fx) {
	const speed = (fx.Parameter2 >> 16) & 0xff;
	// FXOpcodes.cpp:2508–2510 — Color::FromBGRA(Parameter1) (not a raw dword) and an
	// explicit phase 0, which LOCKS GlobalColorMod (locked = !phase, Actor.cpp:8168).
	target.setColorMod?.(0xff, RGBModifier.ADD, speed, Color.fromBGRA(fx.Parameter1), 0);
	return FX_RESULT.NOT_APPLIED;
}
/**
 * Port deviation (rule 25; SPELLGLOW-1): "Creature RGB color fade" of the Enhanced Editions, a TODO in FXOpcodes.cpp:2747, which
 * treats it as their predecessors' AlchemyModifier. IESDP: the creature is in the colour at once, the colour fades, and no
 * effect stays. So it is fxBriefRGB from the middle of its wave.
 */
function fxFadeRGB(_owner, target, fx) {
	const speed = (fx.Parameter2 >> 16) & 0xff;
	const glow = target.getAnims?.()?.GlobalColorMod;
	if (glow && speed) {
		const rgb = Color.fromBGRA(fx.Parameter1);
		// locked, or the next look at the effects would end it (CharAnimations.cpp:536)
		Object.assign(glow, { locked: true, type: RGBModifier.ADD, speed, phase: speed, rgb });
	}
	return FX_RESULT.NOT_APPLIED;
}
/** fxDarkenRGB (FXOpcodes.cpp:2515–2522). */
function fxDarkenRGB(_o, target, fx) {
	target.fxqueue?.hackColorEffects?.(target, fx);
	target.setColorMod?.(fx.Parameter2 & 0xff, RGBModifier.TINT, -1, Color.fromBGRA(fx.Parameter1));
	return FX_RESULT.APPLIED;
}
/** fxGlowRGB (FXOpcodes.cpp:2525–2534). */
function fxGlowRGB(_o, target, fx) {
	target.fxqueue?.hackColorEffects?.(target, fx);
	target.setColorMod?.(
		fx.Parameter2 & 0xff,
		RGBModifier.BRIGHTEN,
		-1,
		Color.fromBGRA(fx.Parameter1),
	);
	return FX_RESULT.APPLIED;
}

// fx_remove_effect (op 0x151 "RemoveEffect", FXOpcodes.cpp:8573) — by resource,
// by param (the 0x151 special case), or by opcode.
function fxRemoveEffect(_o, target, fx) {
	if (fx.Resource) {
		target.fxqueue.removeAllEffectsWithResource(fx.Parameter2, fx.Resource);
	} else if (fx.Opcode === 0x151 && fx.Parameter1 !== 0xffffffff) {
		target.fxqueue.removeAllEffectsWithParam(fx.Parameter2, fx.Parameter1);
	} else {
		target.fxqueue.removeAllEffects(fx.Parameter2);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_remove_immunity (op 0x10a, FXOpcodes.cpp:7357) — remove a Protection:Spell
// effect by resource.
function fxRemoveImmunity(_o, target, fx, ctx) {
	target.fxqueue.removeAllEffectsWithResource(ctx.resolveEffect("Protection:Spell"), fx.Resource);
	return FX_RESULT.NOT_APPLIED;
}

// fx_dispel_school (op 0xdc, FXOpcodes.cpp:6340).
function fxDispelSchool(_o, target, fx) {
	target.fxqueue.removeLevelEffects(fx.Parameter1, RL.MATCHSCHOOL, fx.Parameter2, target);
	return FX_RESULT.NOT_APPLIED;
}

// fx_dispel_secondary_type (op 0xdd, FXOpcodes.cpp:6346).
function fxDispelSecondaryType(_o, target, fx) {
	target.fxqueue.removeLevelEffects(fx.Parameter1, RL.MATCHSECTYPE, fx.Parameter2, target);
	return FX_RESULT.NOT_APPLIED;
}

// fx_dispel_school_one (op 0xe5, FXOpcodes.cpp:6458) — remove first only.
function fxDispelSchoolOne(_o, target, fx) {
	target.fxqueue.removeLevelEffects(
		fx.Parameter1,
		RL.MATCHSCHOOL | RL.REMOVEFIRST,
		fx.Parameter2,
		target,
	);
	return FX_RESULT.NOT_APPLIED;
}

// fx_dispel_secondary_type_one (op 0xe6, FXOpcodes.cpp:6466).
function fxDispelSecondaryTypeOne(_o, target, fx) {
	target.fxqueue.removeLevelEffects(
		fx.Parameter1,
		RL.MATCHSECTYPE | RL.REMOVEFIRST,
		fx.Parameter2,
		target,
	);
	return FX_RESULT.NOT_APPLIED;
}

// fx_protection_spelllevel (op 0x66, FXOpcodes.cpp:3584) — minor-globe bit per
// level (<= 9) + the level immunity.
function fxProtectionSpellLevel(_o, target, fx) {
	const value = fx.Parameter1;
	if (value <= 9) {
		STAT_BIT_OR(target, IE.IE_MINORGLOBE, 1 << value);
		STAT_BIT_OR(target, IE.IE_IMMUNITY, IMM.LEVEL);
		return FX_RESULT.APPLIED;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_protection_spelllevel_dec (op 0xc9, FXOpcodes.cpp:250,5866–5868) — decrementing
// spell-level protection. The non-decrementing `Protection:SpellLevel` is op 0x66
// (FXOpcodes.cpp:150), so this is its own opcode, not a variant of it.
function fxProtectionSpellLevelDec(_o, target, fx, ctx) {
	if (fx.Parameter1 < 1) {
		playRemoveEffect(target, fx, ctx, "EFF_E02");
		return FX_RESULT.NOT_APPLIED;
	}
	STAT_BIT_OR(target, IE.IE_IMMUNITY, IMM.LEVEL_DEC);
	target.addPortraitIcon(PI.BOUNCE2);
	target.setOverlay(OV.OV_SPELLTRAP);
	return FX_RESULT.APPLIED;
}

// fx_no_backstab_modifier (op 0x124 "Protection:Backstab", FXOpcodes.cpp:7755).
function fxProtectionBackstab(_o, target, fx) {
	STAT_SET(target, IE.IE_DISABLEBACKSTAB, fx.Parameter2); // bg2
	target.extstateSet(IE.EXTSTATE_NO_BACKSTAB); // how
	target.setSpellState(OpcodeParams.SS_NOBACKSTAB); // iwd2
	return FX_RESULT.APPLIED;
}

// fx_protection_from_tracking (op 0x134, FXOpcodes.cpp:7962).
function fxProtectionTracking(_o, target, fx) {
	STAT_MOD(target, IE.IE_NOTRACKING, fx);
	return FX_RESULT.APPLIED;
}

// fx_set_chantbad_state (op 0x89 "ChantBadNonCumulative", FXOpcodes.cpp:4516).
function fxChantBad(_o, target, fx) {
	if (target.stateGet(IE.STATE_CHANTBAD)) return FX_RESULT.NOT_APPLIED; // non cumulative
	target.stateSet(IE.STATE_CHANTBAD);
	target.setSpellState(OpcodeParams.SS_BADCHANT);
	STAT_SUB(target, IE.IE_LUCK, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_chaos_shield_modifier (op 0x12b, FXOpcodes.cpp:7853).
function fxChaosShield(_o, target, fx) {
	STAT_ADD(target, IE.IE_CHAOSSHIELD, fx.Parameter1);
	if (fx.Parameter2) target.addPortraitIcon(PI.CSHIELD);
	else target.addPortraitIcon(PI.CSHIELD2);
	target.setOverlay(OV.OV_BOUNCE);
	return FX_RESULT.APPLIED;
}

// fx_force_visible (op 0x88, FXOpcodes.cpp:4482) — cure invisibility + the
// mislead puppet fix.
function fxForceVisible(_o, target, _fx, ctx) {
	if (ctx.hasFeature(GFFlags.PST_STATE_FLAGS)) target.baseStateCure(IE.STATE_PST_INVIS);
	else target.baseStateCure(IE.STATE_INVISIBLE);
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("State:Invisible"), 0);
	if (ctx.hasFeature(GFFlags.RULES_3ED)) {
		target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("State:Invisible"), 2);
	}
	// fix the hiding puppet while mislead bug
	if (target.getSafeStat(IE.IE_PUPPETTYPE) === 1) {
		target.Modified[IE.IE_PUPPETTYPE] = 0;
		const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
		const puppet = game?.getActorByGlobalID?.(target.getSafeStat(IE.IE_PUPPETID));
		const puppetmarker = puppet?.fxqueue?.hasEffect?.("PuppetMarker");
		if (puppetmarker) puppetmarker.Parameter2 = 0;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_luck_non_cumulative (op 0x86 "LuckNonCumulative", FXOpcodes.cpp:4316).
function fxLuckNonCumulative(_o, target, fx) {
	if (target.stateGet(IE.STATE_LUCK)) return FX_RESULT.NOT_APPLIED; // non cumulative
	target.stateSet(IE.STATE_LUCK);
	target.setSpellState(OpcodeParams.SS_LUCK);
	STAT_ADD(target, IE.IE_LUCK, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_cure_slow_state (op 0xa3 "FreeAction", FXOpcodes.cpp:5167) — removes the
// MovementRateModifier2 effects.
function fxFreeAction(_o, target, _fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("MovementRateModifier2"));
	return FX_RESULT.NOT_APPLIED;
}

// fx_remove_portrait_icon (op 0xf0 "Icon:Remove", FXOpcodes.cpp:6985).
function fxRemovePortraitIcon(_o, target, fx, ctx) {
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), fx.Parameter2);
	return FX_RESULT.NOT_APPLIED;
}

// fx_modify_global_variable (op 0x109, FXOpcodes.cpp:7329) — set/increment a
// game global; the IWD empty-resource hack returns to Lonelywood.
function fxModifyGlobalVariable(_o, target, fx, ctx) {
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (!fx.IsVariable) {
		fx.VariableName = fx.Resource + fx.Resource2 + fx.Resource3 + fx.Resource4;
		fx.IsVariable = 1;
	}
	if (!fx.Resource) fx.VariableName = "RETURN_TO_LONELYWOOD";
	const key = fx.Resource;
	if (fx.Parameter2) game?.locals?.incrementOrCreate(key, fx.Parameter1, false);
	else game?.locals?.set(key, fx.Parameter1);
	return FX_RESULT.NOT_APPLIED;
}

// fx_modify_local_variable (op 0x135, FXOpcodes.cpp:7970).
function fxModifyLocalVariable(_o, target, fx) {
	if (!fx.IsVariable) {
		fx.VariableName = fx.Resource + fx.Resource2 + fx.Resource3 + fx.Resource4;
		fx.IsVariable = 1;
	}
	const key = fx.Resource;
	if (fx.Parameter2) target.locals.incrementOrCreate(key, fx.Parameter1, false);
	else target.locals.set(key, fx.Parameter1);
	return FX_RESULT.NOT_APPLIED;
}

/** Rule-21 guard: no spellbook holds this many memorized copies of one resref. */
const MAX_DEPLETE_ATTEMPTS = 1024;

// fx_remove_spell (op 0xac/172 "Spell:Remove" on BG2:EE, not the 0x93 Spell:Learn;
// FXOpcodes.cpp:5286) — the poor IE design: an 8-char resource removes known spells.
function fxRemoveSpell(_o, target, fx) {
	const book = target.spellbook ?? target.services.spellbook;
	switch (fx.Parameter2) {
		default: {
			const onlyknown = fx.Resource.length === 8;
			book.removeSpell(fx.Resource, onlyknown);
			break;
		}
		case 1: {
			// FXOpcodes.cpp:5301–5303 — `do {} while (HaveSpell(…, HS_DEPLETE))`: at least ONE
			// deplete attempt, then one per remaining copy. Each success consumes a memorized
			// instance, so `countSpells + 1` bounds the loop (Spellbook.cpp:187–215) — plus the
			// rule-21 absolute guard, because upstream's do-while trusts HaveSpell to go false.
			const copies = Math.max(0, Number(book.countSpells?.(fx.Resource) ?? 0) || 0);
			const limit = Math.min(copies, MAX_DEPLETE_ATTEMPTS) + 1;
			for (let n = 0; n < limit; n++) {
				if (!book.haveSpell(fx.Resource, HS_DEPLETE)) break;
			}
			break;
		}
		case 2: {
			// FXOpcodes.cpp:5304–5307 — `while (fx->Parameter1--)`: the persisted effect field
			// is the counter, and the post-decrement on the terminating test leaves 0xffffffff
			// behind. r1688 W10-OPC-10: the port used a local counter, so the field was never
			// mutated.
			const asked = fx.Parameter1 >>> 0;
			const attempts = Math.min(asked, MAX_DEPLETE_ATTEMPTS);
			if (asked > attempts)
				log(
					LogLevel.WARNING,
					"FXOpcodes",
					"Spell:Remove: Parameter1 {} exceeds the {} deplete attempts a spellbook can hold; clamped (rule 21)",
					asked,
					MAX_DEPLETE_ATTEMPTS,
				);
			for (let n = 0; n < attempts; n++) book.haveSpell(fx.Resource, HS_DEPLETE);
			fx.Parameter1 = 0xffffffff; // the final `while (fx->Parameter1--)` test
			break;
		}
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_timeless_modifier (op 0x136 "TimelessState", FXOpcodes.cpp:7993).
function fxTimeless(_o, target, fx) {
	STAT_SET(target, IE.IE_DISABLETIMESTOP, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_learn_spell (op 0x93 "Spell:Learn", FXOpcodes.cpp:196,4814) — Parameter1 toggles
// the LS_STATS chance-to-learn roll (gemrb lets you skip the XP).
function fxLearnSpell(_o, target, fx) {
	target.learnSpell(fx.Resource, fx.Parameter1 ^ LS_STATS);
	return FX_RESULT.NOT_APPLIED;
}

// fx_playsound (op 0xac, FXOpcodes.cpp:5326) — spatial sound; instant.
function fxPlaySound(_o, target, fx, ctx) {
	if (target && target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	// FXOpcodes.cpp:5333–5338 — target ⇒ Spatial preset on the Hits channel at
	// the target's position; no target ⇒ ScreenAction preset.
	ctx.playSound?.(
		fx.Resource,
		target?.Pos,
		target ? AudioPreset.SPATIAL : AudioPreset.SCREEN_ACTION,
		SFXChannel.HITS,
	);
	return FX_RESULT.NOT_APPLIED;
}

/** Report an unwired SrcManager seam once per resource (r1688 W10-OPC-3, rule 12). */
const srcSeamReported = new Set();
function SrcSeamReport(resource) {
	if (srcSeamReported.has(resource)) return;
	srcSeamReported.add(resource);
	if (srcSeamReported.size > 64) srcSeamReported.clear(); // bounded (rule 21)
	log(
		LogLevel.WARNING,
		"FXOpcodes",
		"fx_display_string: SrcManager.GetSrc seam missing; the SRC list for {} cannot be read (GameData.h:263)",
		resource,
	);
}

// fx_display_string (op 0x8b, FXOpcodes.cpp:4543–4567) — the strref display with the
// protection-from-display-string guard; the src/2da random text rides seams.
function fxDisplayString(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	if (fx.Resource) {
		// gamedata->SrcManager.GetSrc(fx->Resource) (:4550) — GameData.h:263. The SRC vector
		// parses itself (SrcMgr.cpp:24–46), so no importer plugin is involved upstream either;
		// an absent resource yields an EMPTY vector and falls through to the 2DA list.
		const srcManager = ctx.gameData?.SrcManager;
		if (!srcManager) {
			// r1688 W10-OPC-3 (rule 12): upstream always has SrcManager (GameData.h:263), so a
			// missing seam silently loses the whole SRC display path; say it once per resource.
			SrcSeamReport(fx.Resource);
		}
		// called on the manager: getSrc keeps its cache on `this` (SRC-THIS-1)
		const strList = srcManager?.getSrc(fx.Resource);
		if (strList && !strList.isEmpty()) {
			const str = strList.randomRef(); // :4531 RandomRef (weighted)
			if (fx.IsVariable) {
				// mrttaunt.src has placeholder text but valid audio, so enable just sound
				// (:4532–4536): the string's sound ref, Spatial, SFXChannel::Actions, target->Pos.
				const block = ctx.getStringBlock?.(str);
				if (block)
					ctx.playSound?.(block.Sound, target.Pos, AudioPreset.SPATIAL, SFXChannel.ACTIONS);
				else
					log(
						LogLevel.WARNING,
						"FXOpcodes",
						"fx_display_string: no GetStringBlock service for strref {} (src {})",
						str,
						fx.Resource,
					);
			} else {
				fx.Parameter1 = str >>> 0; // :4538
				ctx.displayStringCore?.(target, str, DSF.HEAD); // :4560
				// :4540 — the only place upstream writes this colour: the "you hear a voice"
				// overhead text takes Parameter2's tint (Selectable.h:23 overColor).
				target.overColor = new Color(fx.Parameter2);
			}
			return FX_RESULT.NOT_APPLIED;
		}
		// random text for other games
		const rndstr2 = ctx.gameData?.getListFrom2DA?.(fx.Resource) ?? [];
		if (rndstr2.length) fx.Parameter1 = rndstr2[RAND(0, rndstr2.length - 1)];
	}
	const guarded = target.fxqueue?.hasEffectWithParamPair?.(
		ctx.resolveEffect("Protection:String"),
		fx.Parameter1,
		0,
	);
	if (!guarded)
		ctx.displayStringName?.(
			fx.Parameter1,
			GUIColors.WHITE,
			target,
			STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
		); // :4553
	return FX_RESULT.NOT_APPLIED;
}

// fx_screenshake (op 0x10d, FXOpcodes.cpp:7385) — the shake vector by mode.
function fxScreenShake(_o, target, fx, ctx) {
	const game = ctx.game ?? target?.services?.game;
	// FXOpcodes.cpp:7390 — `fx->TimingMode != FX_PERMANENT` where FX_PERMANENT is the
	// return-code constant 2 (EffectQueue.h:34), i.e. timing mode 2, not 1.
	// `count` is an int fed from ieDword arithmetic (unsigned subtract, then the
	// int assignment), so the difference wraps mod 2^32 before it is read signed.
	const count =
		fx.TimingMode !== 2
			? ((fx.Duration - (game?.gameTime ?? 0)) >>> 0) | 0
			: (ctx.time?.round_size ?? 0);
	// The shake vector is a `Point` — `int x, y` (Region.h:28–60) — so every
	// ieDword assignment converts to int32 (FXOpcodes.cpp:7395–7409). Mode 2's
	// `fx->Parameter1 >> 16` is the *unsigned* shift on an ieDword, not a signed one.
	let x;
	let y;
	switch (fx.Parameter2) {
		default:
		case 0:
			x = fx.Parameter1 | 0;
			y = fx.Parameter1 | 0;
			break;
		case 1:
			x = fx.Parameter1 | 0;
			y = -(fx.Parameter1 | 0) | 0; // -signed(fx->Parameter1), int32 wrap on INT_MIN
			break;
		case 2: // gemrb addition
			x = fx.Parameter1 & 0xffff;
			y = (fx.Parameter1 >>> 0) >>> 16;
			break;
	}
	ctx.setScreenShake?.(x, y, count);
	return FX_RESULT.NOT_APPLIED;
}

// fx_sparkle (op 0x29, FXOpcodes.cpp:2286) — map sparkle (presentation seam).
function fxSparkle(_o, target, fx, ctx) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	ctx.sparkle?.(map, fx.Duration, fx.Parameter1, fx.Parameter2, fx.Pos, fx.Parameter3);
	return FX_RESULT.NOT_APPLIED; // FXOpcodes.cpp:2299 — the effect must not stick
}

// fx_play_visual_effect (op 0xd6, FXOpcodes.cpp:6150) — VVC playback; dead
// actors lose it, the sticky mode reactivates existing cells.
// FXOpcodes.cpp:6150–6220 — sticky actor overlays and one-shot area cells.
function fxPlayVisualEffect(_o, target, fx, ctx) {
	if (!target || target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	if (
		target.fxqueue?.hasEffectWithResource?.(ctx.resolveEffect("Protection:Animation"), fx.Resource)
	) {
		return FX_RESULT.APPLIED; // suppressed by opcode 0x128
	}
	// Sticky (Parameter2): reactivate an existing cell instead of stacking a new one
	// each re-apply (FXOpcodes.cpp:6171–6179) — otherwise the effect accumulates a
	// trail of VVCs as the target moves.
	if (fx.Parameter2) {
		const existing = target.getVVCCells?.(fx.Resource) ?? [];
		if (existing.length) {
			for (const vvc of existing) vvc.active = true;
			return FX_RESULT.APPLIED;
		}
		if (!fx.FirstApply) return FX_RESULT.NOT_APPLIED;
	}
	const sca = ctx.gameData?.getScriptedAnimation(fx.Resource, false);
	if (!sca) return FX_RESULT.NOT_APPLIED;

	if (fx.TimingMode !== FX_DURATION.INSTANT_PERMANENT) {
		const gameTime = ctx.game.gameTime;
		sca.setDefaultDuration((fx.Duration - gameTime) >>> 0);
		const hold = sca.anims[P_HOLD * MAX_ORIENT];
		if (!(sca.SequenceFlags & IE_VVC.LOOP) && hold) {
			fx.Duration = (gameTime + hold.getFrameCount()) >>> 0;
		}
	}

	if (fx.Parameter2 === 1) {
		sca.setEffectOwned(true);
		target.addVVCell(sca);
		return FX_RESULT.APPLIED;
	}

	if (fx.Parameter2 === 2) {
		const source = fx.Source;
		const hasSource = source.x !== 0 || source.y !== 0;
		if (hasSource && map.hasVVCCell(fx.Resource, source)) return FX_RESULT.NOT_APPLIED;
		sca.setPos(hasSource ? source : fx.Pos);
	} else {
		sca.setPos(new Point(target.Pos.x + sca.XOffset, target.Pos.y + sca.YOffset));
	}
	// Port deviation (rule 25; BODYMIDDLE-1): the map draws its effects with a height of 0 (Map.cpp:1095), so
	// one that stands at a creature without following it takes the height along
	if (sca.SequenceFlags & IE_VVC.HEIGHT) sca.ZOffset += target.bodyMiddle();
	sca.playOnce();
	map.addVVCell(sca);
	return FX_RESULT.NOT_APPLIED;
}

// fx_visual_spell_hit (op 0x8d, FXOpcodes.cpp:4631–4663) — the shtable VVC by type,
// a one-shot area cell: at the target (Parameter1) or the effect point. Always
// FX_NOT_APPLIED, so it never lingers in the queue re-spawning every tick.
function fxVisualSpellHit(_o, target, fx, ctx) {
	const gameData = ctx.gameData;
	if (gameData && !gameData.spellHits.length)
		gameData.readResRefTable("shtable", gameData.spellHits);
	// remove effect if map is not loaded
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	const spellHits = gameData?.spellHits ?? [];
	if (fx.Parameter2 < spellHits.length) {
		const art = spellHits[fx.Parameter2];
		if (!art) return FX_RESULT.NOT_APPLIED; // a kind without a picture
		// Port addition (rule 25; HITPUFF-1): the original draws every kind with a projectile (IESDP, op141-bgee). Where
		// only the record knows the colors, as for the puffs, the port does as well. It carries no effects.
		if (!gameData.exists(art, SClassID.IE_BAM_CLASS_ID, true)) {
			const pro = gameData.exists(art, SClassID.IE_PRO_CLASS_ID, true)
				? ctx.getProjectileByName?.(art)
				: null;
			if (pro) {
				const at = fx.Parameter1 ? target.Pos : fx.Pos;
				pro.setCaster(target.getGlobalID(), 0); // for the height of a dragon
				map.addProjectile(pro, at, at);
				return FX_RESULT.NOT_APPLIED;
			}
		}
		const sca = gameData.getScriptedAnimation(art, false);
		// remove effect if animation doesn't exist
		if (!sca) return FX_RESULT.NOT_APPLIED;
		sca.setPos(fx.Parameter1 ? target.Pos : fx.Pos);
		// Port deviation (rule 25; SPELLHIT-1). FXOpcodes.cpp:4653 adds 45 to all of them, "empirical value to match
		// original". It fits the plain pictures of the elements. A record brings its own height (SHAIR: 32), and
		// the pictures after them stand on the ground, such as Flame Strike.
		if (fx.Parameter2 < 32 && !gameData.exists(art, SClassID.IE_VVC_CLASS_ID, true))
			sca.ZOffset += 45;
		if (fx.Parameter2 < 32) {
			const tmp = fx.Parameter2 >> 2;
			if (tmp) sca.setFullPaletteIdx(tmp);
		}
		sca.setBlend();
		sca.playOnce();
		map.addVVCell(sca);
	} else {
		log(LogLevel.ERROR, "FXOpcodes", `fx_visual_spell_hit: Unhandled Type: ${fx.Parameter2}`);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_cast_spell (op 0x92 "Spell:Cast", FXOpcodes.cpp:4768) — mode 0 forces a
// ForceSpellRES action (non-actor targets at a point); mode 1/2 directly cast.
function fxCastSpell(owner, target, fx) {
	if (owner.Type === ScriptableType.ST_ACTOR && !owner.validTarget(GA.NO_DEAD)) {
		return FX_RESULT.NOT_APPLIED; // prevent eg. True Sight continuing after death
	}
	const map = owner.getCurrentArea();
	const allowsNATarget = !target && map;
	let nonActor = false;
	if (allowsNATarget) {
		const tmap = map.tileMap;
		nonActor ||= !!tmap?.getContainerByPosition(fx.Pos);
		nonActor ||= !!tmap?.getDoorByPosition(fx.Pos);
		nonActor ||= !!tmap?.getInfoPoint(fx.Pos, false);
	}
	const runtime = owner.services.scriptRuntime;
	if (fx.Parameter2 === 0 || nonActor) {
		// no deplete, no interrupt, caster or provided level
		const tmp = `ForceSpellRES("${fx.Resource}",[-1],${fx.Parameter1})`;
		let target2 = nonActor ? map.getScriptable(fx.Pos, 0) : null;
		if (!target2) target2 = target;
		if (!target2) return FX_RESULT.NOT_APPLIED;
		const action = runtime?.generateActionDirect(tmp, target2);
		if (action) owner.addActionInFront(action);
		owner.immediateEvent();
	} else if (fx.Parameter2 === 1) {
		// no deplete, instant, no interrupt, caster level
		const old = owner.SpellResRef;
		owner.directlyCastSpell(target, fx.Resource, fx.CasterLevel, true, false);
		owner.setSpellResRef(old);
	} else {
		// ees introduce 2: provided level
		const old = owner.SpellResRef;
		owner.directlyCastSpell(target, fx.Resource, fx.Parameter1, true, false);
		owner.setSpellResRef(old);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_cast_spell_point (op 0x94 "Spell:CastPoint", FXOpcodes.cpp:4825).
function fxCastSpellPoint(owner, _target, fx) {
	const runtime = owner.services.scriptRuntime;
	if (fx.Parameter2 === 0) {
		const tmp = `ForceSpellPointRES("${fx.Resource}",[${fx.Pos.x}.${fx.Pos.y}],${fx.Parameter1})`;
		const action = runtime?.generateAction(tmp);
		if (action) owner.addActionInFront(action);
		owner.immediateEvent();
	} else if (fx.Parameter2 === 1) {
		const old = owner.SpellResRef;
		owner.directlyCastSpellPoint(fx.Pos, fx.Resource, fx.CasterLevel, true, false);
		owner.setSpellResRef(old);
	} else {
		// gemrb extension to mirror fx_cast_spell
		const old = owner.SpellResRef;
		owner.directlyCastSpellPoint(fx.Pos, fx.Resource, fx.Parameter1, true, false);
		owner.setSpellResRef(old);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_save_bonus (op 0x145 "SaveBonus", FXOpcodes.cpp:8297) — all five saves.
function fxSaveBonus(_o, target, fx) {
	STAT_MOD(target, IE.IE_SAVEVSDEATH, fx);
	STAT_MOD(target, IE.IE_SAVEVSWANDS, fx);
	STAT_MOD(target, IE.IE_SAVEVSPOLY, fx);
	STAT_MOD(target, IE.IE_SAVEVSBREATH, fx);
	STAT_MOD(target, IE.IE_SAVEVSSPELL, fx);
	return FX_RESULT.APPLIED;
}

// fx_change_name (op 0x67, FXOpcodes.cpp:3601) — also changes the base stat.
function fxChangeName(_o, target, fx) {
	target.setName?.(fx.Parameter1, 0);
	return FX_RESULT.NOT_APPLIED;
}

// WB_TYPEMASK (Game.h:82) — WB_NORMAL 0 / WB_RAIN 1 / WB_SNOW 2 / WB_FOG 3, so the
// low two bits are the weather type (the rest of the word carries rain/wind/lightning
// intensity, Game.h:78–97). fx_change_weather masks with it, nothing else.
const WB_TYPEMASK = 3; // Game.h:82

// fx_change_weather (op 0x12f, FXOpcodes.cpp:8092) — rain/snow by type mask.
function fxChangeWeather(_o, target, fx, ctx) {
	const game = ctx.game ?? target?.services?.game;
	game?.startRainOrSnow?.(false, fx.Parameter1 & WB_TYPEMASK);
	return FX_RESULT.NOT_APPLIED;
}

// fx_disable_overlay_modifier (op 0x123, FXOpcodes.cpp:7746).
function fxDisableOverlay(_o, target, fx) {
	STAT_SET(target, IE.IE_DISABLEOVERLAY, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// PlayRemoveEffect (FXOpcodes.cpp:941–946): the expiry sound of a decrementing protection,
// fx.Resource or the opcode's default (EFF_E02 for the spell-level ones).
function playRemoveEffect(target, fx, ctx, defsound = "") {
	const sound = fx.Resource || defsound;
	if (sound) ctx.playSound?.(sound, target?.Pos, AudioPreset.SPATIAL, SFXChannel.ACTIONS);
}

// EAM_* allegiance modes (Interface.h:199–204).
const EAM_ENEMY = 2;
const EAM_ALLY = 3;
const EAM_DEFAULT = 5;

// fx_summon_creature (op 0x43, FXOpcodes.cpp:2888) — summon near the effect
// position; the summoning infrastructure rides a seam.
const SUMMON_EAMODS = [EAM_ALLY, EAM_ALLY, EAM_DEFAULT, EAM_ALLY, EAM_DEFAULT, EAM_ENEMY, EAM_ALLY];
/** fxSummonCreature (FXOpcodes.cpp:2888–2909). */
function fxSummonCreature(owner, target, fx, ctx) {
	let eamod = -1;
	if (fx.Parameter2 < 6) eamod = SUMMON_EAMODS[fx.Parameter2];
	const newfx = target.fxqueue?.createUnsummonEffect?.(fx) ?? null;
	ctx.summonCreature?.(fx.Resource, fx.Resource2, owner, target, fx.Pos, eamod, 0, newfx);
	return FX_RESULT.NOT_APPLIED;
}

// fx_unsummon_creature (op 0x44, FXOpcodes.cpp:2911) — doesn't work on PCs;
// otherwise plays the vanish VVC and destroys the creature.
function fxUnsummonCreature(_o, target, fx, ctx) {
	const area = target.getCurrentArea();
	if (!target.InParty && area) {
		// play the vanish animation (FXOpcodes.cpp:2919–2924)
		const sca = ctx.gameData?.getScriptedAnimation?.(fx.Resource, false);
		if (sca) {
			sca.setPos(target.Pos);
			area.addVVCell(sca);
		}
		target.destroySelf?.();
		return FX_RESULT.NOT_APPLIED;
	}
	// the original keeps the effect around on partymembers / area-less targets
	return FX_RESULT.APPLIED;
}

// fx_pause_target (op 0xa5, FXOpcodes.cpp:5183) — the actual pausing is elsewhere.
function fxPauseTarget(_o, target, fx) {
	if (!fx.Parameter1) fx.Parameter1 = 1;
	STAT_MOD(target, IE.IE_CASTERHOLD, fx);
	return FX_RESULT.PERMANENT;
}

// fx_set_state (op 0xe9 "State:Set", FXOpcodes.cpp:8359) — IWD2/EE spell state
// vs the HoW extstate bits; SS_KAI maximizes damage luck.
function fxSetState(_o, target, fx, ctx) {
	if (fx.IsVariable || ctx.hasFeature(GFFlags.RULES_3ED)) {
		target.setSpellState(fx.Parameter2);
	} else if (fx.Parameter2 < 11 && !fx.IsVariable) {
		target.extstateSet(0x40000 << fx.Parameter2);
	}
	if (fx.Parameter2 === OpcodeParams.SS_KAI) target.Modified[IE.IE_DAMAGELUCK] = 255;
	return FX_RESULT.APPLIED;
}

// fx_set_berserk_state (op 0x03, FXOpcodes.cpp:1085) — how/bg2 only on PCs;
// Parameter2 1 always-berserk, 2 blood rage.
function fxSetBerserk(_o, target, fx, ctx) {
	if (!ctx.hasFeature(GFFlags.RULES_3ED) && !target.InParty) return FX_RESULT.NOT_APPLIED;
	if (fx.FirstApply) target.inventory?.equipBestWeapon?.(1 /* EQUIP_MELEE */);
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.baseStateSet(IE.STATE_BERSERK);
	else target.stateSet(IE.STATE_BERSERK);
	switch (fx.Parameter2) {
		case 1: // always berserk
			target.setSpellState(OpcodeParams.SS_BERSERK);
			target.extstateSet(IE.EXTSTATE_BERSERK);
			STAT_SET(target, IE.IE_BERSERKSTAGE2, 1);
			target.addPortraitIcon(PI.BERSERK);
			break;
		case 2: // blood rage
			target.setSpellState(OpcodeParams.SS_BERSERK);
			target.setSpellState(OpcodeParams.SS_BLOODRAGE);
			target.setSpellState(OpcodeParams.SS_NOHPINFO);
			target.setColorMod?.(0xff, RGBModifier.ADD, 15, new Color(128, 0, 0, 0));
			target.addPortraitIcon(PI.BLOODRAGE);
			break;
		default:
			target.addPortraitIcon(PI.BERSERK);
			break;
	}
	return FX_RESULT.PERMANENT;
}

// fx_set_petrified_state (op 0x87, FXOpcodes.cpp:4343) — eye-of-the-stone abort;
// petrification leaves the party and can end the game.
function fxSetPetrified(_o, target, _fx, ctx) {
	if (target.extstateGet(IE.EXTSTATE_EYE_STONE)) {
		spendEye(target, OpcodeParams.EYE_STONE);
		return FX_RESULT.ABORT;
	}
	target.baseStateSet(IE.STATE_PETRIFIED);
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (target.InParty) game?.leaveParty(target);
	target.sendDiedTrigger();
	// end the game if everyone in the party gets petrified
	const oldPM = game?.protagonistMode; // was game.protagonist: undefined, restored below
	game?.setProtagonistMode?.(2 /* ProtagonistMode.Team */);
	if (game?.everyoneDead()) ctx.onEveryoneDead?.();
	game?.setProtagonistMode?.(oldPM);
	return FX_RESULT.NOT_APPLIED; // FXOpcodes.cpp:4369 — always expires
}

// fx_see_invisible_modifier (op 0xc1 "InvisibleDetection", FXOpcodes.cpp:5745).
function fxSeeInvisible(_o, target, fx) {
	STAT_SET(target, IE.IE_SEEINVISIBLE, fx.Parameter2);
	return FX_RESULT.APPLIED;
}

// fx_reveal_creatures (op 0x76, FXOpcodes.cpp:3892) — doesn't work in any
// original engine version.
function fxRevealCreatures() {
	return FX_RESULT.NOT_APPLIED;
}

// fx_portrait_change (op 0x6b, FXOpcodes.cpp:3664) — gemrb swaps 2 and 0.
function fxPortraitChange(_o, target, fx) {
	target.setPortrait?.(fx.Resource, 2 - fx.Parameter2);
	return FX_RESULT.NOT_APPLIED;
}

// fx_reveal_area (op 0x75, FXOpcodes.cpp:3868) — fill the explored map.
function fxRevealArea(_o, target, fx, ctx) {
	const map = target
		? target.getCurrentArea()
		: (ctx.game ?? target?.services?.game)?.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	if (fx.Parameter2)
		map.fillExplored(fx.Parameter1); // gemrb extension
	else map.fillExplored(true);
	return FX_RESULT.NOT_APPLIED;
}

// fx_reveal_magic (op 0xe1 Reveal:Magic, FXOpcodes.cpp:6398–6412) — glow if any dispellable
// effect, then never keep the effect: the glow is a one-shot repaint of the global colour mod.
function fxRevealMagic(_o, target, fx) {
	if (target.fxqueue.hasAnyDispellableEffect()) {
		if (!fx.Parameter1) fx.Parameter1 = 0xff00; // blue
		let speed = (fx.Parameter2 >> 16) & 0xff;
		if (!speed) speed = 30;
		// FXOpcodes.cpp:6404–6405 — Color::FromBGRA(Parameter1) and an explicit phase 0:
		// SetColorMod sets locked = !phase (Actor.cpp:8168), so phase 0 locks the slot.
		target.setColorMod?.(0xff, RGBModifier.ADD, speed, Color.fromBGRA(fx.Parameter1), 0);
	}
	// FXOpcodes.cpp:6411 — FX_NOT_APPLIED: with APPLIED the effect never expires and
	// re-glowes on every stat refresh (Actor.cpp:2770).
	return FX_RESULT.NOT_APPLIED;
}

// fx_reveal_tracks (op 0x133, FXOpcodes.cpp:7935) — write a tracks.2da entry.
function fxRevealTracks(_o, target, fx, ctx) {
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	if (!fx.Parameter2) {
		fx.Parameter2 = 1;
		if (map.displayTrackString?.(target)) return FX_RESULT.NOT_APPLIED;
	}
	// FXOpcodes.cpp:7948–7957 — iwd tracking is just the area description; otherwise
	// GameControl::SetTracker highlights living creatures in range.
	if (ctx.hasFeature?.(GFFlags.IWD2_SCRIPTNAME)) return FX_RESULT.NOT_APPLIED;
	ctx.getGameControl?.()?.setTracker?.(target, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_detect_alignment (op 0x74, FXOpcodes.cpp:3804) — the GNE/LNC alignment
// mask check; the display/glow ride seams.
const DETECT_GE = [
	IE.AL_EVIL,
	IE.AL_GE_NEUTRAL,
	IE.AL_GOOD,
	IE.AL_CHAOTIC,
	IE.AL_LC_NEUTRAL,
	IE.AL_LAWFUL,
];
function fxDetectAlignment(_o, target, fx, ctx) {
	const msk = DETECT_GE[fx.Parameter2];
	const stat =
		fx.Parameter2 < 3
			? target.getStat(IE.IE_ALIGNMENT) & IE.AL_GE_MASK
			: target.getStat(IE.IE_ALIGNMENT) & IE.AL_LC_MASK;
	if (stat !== msk) return FX_RESULT.NOT_APPLIED;
	// FXOpcodes.cpp:3821–3858 — message colour = Color(Parameter1) with
	// a=0xff, black → the alignment's own colour; plus a 30-tick glow.
	const msgColor = new Color(fx.Parameter1 >>> 0);
	msgColor.a = 0xff;
	const glow = {
		[IE.AL_EVIL]: ["Evil", ColorRed, [0xff, 0, 0]],
		[IE.AL_GOOD]: ["Good", ColorGreen, [0, 0xff, 0]],
		[IE.AL_GE_NEUTRAL]: ["GENeutral", ColorBlue, [0, 0, 0xff]],
		[IE.AL_CHAOTIC]: ["Chaotic", ColorMagenta, [0xff, 0, 0xff]],
		[IE.AL_LAWFUL]: ["Lawful", ColorWhite, [0xff, 0xff, 0xff]],
		[IE.AL_LC_NEUTRAL]: ["LCNeutral", ColorBlue, [0, 0, 0xff]],
	}[msk];
	if (glow) {
		const color = msgColor.equals(ColorBlack) ? glow[1] : msgColor;
		ctx.displayConstantStringName?.(HCStrings[glow[0]], color, target);
		target.setColorMod(0xff, RGBModifier.ADD, 30, new Color(...glow[2], 0), 0);
	}
	return FX_RESULT.NOT_APPLIED; // FXOpcodes.cpp:3860
}

// fx_summon_disable (op 0x10f, FXOpcodes.cpp:7428) — disable summoning + caster
// hold; Parameter2 1 also removes the avatar.
function fxSummonDisable(_o, target, fx) {
	STAT_SET(target, IE.IE_SUMMONDISABLE, 1);
	STAT_SET(target, IE.IE_CASTERHOLD, 1);
	if (fx.Parameter2 === 1) STAT_SET(target, IE.IE_AVATARREMOVAL, 1);
	return FX_RESULT.APPLIED;
}

// fx_magical_rest (op 0x13c, FXOpcodes.cpp:8074) — instant full rest + fatigue cure.
function fxMagicalRest(_o, target, _fx, ctx) {
	target.rest(8, ctx.game ?? target.services.game);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("FatigueModifier"));
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.FATIGUE);
	return FX_RESULT.NOT_APPLIED;
}

// fx_set_panic_state (op 0x18, FXOpcodes.cpp:1880) — bloodrage veto, eye-of-the-
// mind abort, the panic state; the flee action/verbal ride seams.
function fxSetPanic(owner, target, fx, ctx) {
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED;
	if (target.extstateGet(IE.EXTSTATE_EYE_MIND)) {
		spendEye(target, OpcodeParams.EYE_MIND);
		return FX_RESULT.ABORT;
	}
	if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.baseStateSet(IE.STATE_PANIC);
	else target.stateSet(IE.STATE_PANIC);
	// run away and reevaluate every round so expiry can take effect
	const roundSize = ctx.time?.round_size ?? 0;
	if (fx.FirstApply || (roundSize && target.Ticks % roundSize === 0)) {
		ctx.panicFlee?.(owner, target, fx);
	}
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) target.addPortraitIcon(PI.PANIC);
	target.setCircleSize?.();
	return FX_RESULT.PERMANENT;
}

// fx_uncanny_dodge (op 0x1cb, FXOpcodes.cpp:8124) — the low-byte value with the
// high "bitsy" part preserved; negative modifiers unsupported.
function fxUncannyDodge(_o, target, fx) {
	const mask = 0xff;
	const stat = target.getSafeStat(IE.IE_UNCANNY_DODGE);
	const high = stat >> 8; // the "bitsy" part
	const val = fx.Parameter1;
	if ((val | 0) < 0) {
		// upstream keeps the owner typo "FXOPCodes" (FXOpcodes.cpp:8133)
		log(LogLevel.ERROR, "FXOPCodes", "fx_uncanny_dodge does not support negative modifiers!");
	} else if (val === 0) {
		STAT_SET(target, IE.IE_UNCANNY_DODGE, 0);
	} else if (val <= mask) {
		STAT_SET(target, IE.IE_UNCANNY_DODGE, val | high);
	} else {
		STAT_SET(target, IE.IE_UNCANNY_DODGE, val | stat);
	}
	return FX_RESULT.APPLIED;
}

// fx_transparency_modifier (op 0x3f, FXOpcodes.cpp:2849) — fade in/out (1/2) or
// flat set; permanent uses the base stat.
function fxTransparency(_o, target, fx) {
	const permanent = fx.TimingMode === FX_DURATION.INSTANT_PERMANENT;
	let done = true;
	let transp;
	if (fx.Parameter2 === 1 || fx.Parameter2 === 2) {
		transp = permanent ? target.getBase(IE.IE_TRANSLUCENT) : target.getStat(IE.IE_TRANSLUCENT);
		if (fx.Parameter2 === 1) {
			// fade in: the stat setters don't handle minimums, do it ourselves
			transp -= Math.min(Math.max(fx.Parameter1, 1), transp);
			done = transp <= 0;
		} else {
			// fade out
			transp += Math.max(fx.Parameter1, 1);
			done = transp >= 255;
		}
	} else {
		transp = fx.Parameter1;
	}
	if (permanent) {
		target.setBase(IE.IE_TRANSLUCENT, transp);
		if (done) return FX_RESULT.PERMANENT;
	} else {
		target.setStat(IE.IE_TRANSLUCENT, transp, 1);
	}
	return FX_RESULT.APPLIED;
}

// fx_disable_button (op 0x90, FXOpcodes.cpp:4696) — the disabled-button bitfield;
// iwd2 only matches the bg2 constants 0-5.
function fxDisableButton(_o, target, fx, ctx) {
	const book = target.spellbook ?? target.services.spellbook;
	if (book?.isIWDSpellBook?.()) {
		if (fx.Parameter2 < 6) STAT_BIT_OR(target, IE.IE_DISABLEDBUTTON, 1 << fx.Parameter2);
	} else {
		STAT_BIT_OR(target, IE.IE_DISABLEDBUTTON, 1 << fx.Parameter2);
	}
	if (fx.FirstApply && target.getStat(IE.IE_EA) < IE.EA_CONTROLLABLE)
		ctx.setEventFlag?.(8 /* EF_ACTION */);
	return FX_RESULT.APPLIED;
}

// fx_renable_button (op 0x117, FXOpcodes.cpp:7613) — remove the disable-button effect.
function fxRenableButton(_o, target, fx, ctx) {
	target.fxqueue.removeAllEffectsWithParamAndResource(
		ctx.resolveEffect("DisableButton"),
		fx.Parameter2,
		fx.Resource,
	);
	return FX_RESULT.NOT_APPLIED;
}

// fx_bounce_projectile (op 0xc5, FXOpcodes.cpp:5827).
function fxBounceProjectile(_o, target) {
	STAT_BIT_OR_PCF(target, IE.IE_BOUNCE, BNC.PROJECTILE);
	return FX_RESULT.APPLIED;
}

// fx_local_variable (op 0x141 "Variable:StoreLocalVariable", FXOpcodes.cpp:5566)
// — the variable name spreads across the resources; resaved, not applied.
function fxLocalVariable(_o, target, fx) {
	target.locals.set(fx.VariableName, fx.Parameter1);
	return FX_RESULT.NOT_APPLIED;
}

// fx_add_innate (op 0xab "Spell:Add", FXOpcodes.cpp:5272) — learn as innate,
// memorized; iwd2 forces a shape/innate lookup.
function fxAddInnate(_o, target, fx) {
	const book = target.spellbook ?? target.services.spellbook;
	let bookType = 1 << IE_SPELL_TYPE_INNATE;
	if (book?.isIWDSpellBook?.()) {
		bookType = (1 << IE_IWD2_SPELL_INNATE) | (1 << IE_IWD2_SPELL_SHAPE);
	}
	target.learnSpell(fx.Resource, fx.Parameter2 | LS_MEMO, bookType);
	return FX_RESULT.NOT_APPLIED;
}

// fx_golem_stoneskin_modifier (op 0x13a "StoneSkin2Modifier", FXOpcodes.cpp:8048).
function fxGolemStoneskin(_o, target, fx, ctx) {
	if (!fx.Parameter1) {
		playRemoveEffect(target, fx, ctx, "EFF_E02");
		return FX_RESULT.NOT_APPLIED;
	}
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	STAT_SET(target, IE.IE_STONESKINSGOLEM, fx.Parameter1);
	setGradient(target, fxFullstone, false);
	return FX_RESULT.APPLIED;
}

// fx_dither (op 0x72, FXOpcodes.cpp:3795) — doesn't work in any original engine.
function fxDither() {
	return FX_RESULT.NOT_APPLIED;
}

// fx_play_movie (op 0x98, FXOpcodes.cpp:5010) — presentation seam.
function fxPlayMovie(_o, _target, fx, ctx) {
	ctx.playMovie?.(fx.Resource);
	return FX_RESULT.NOT_APPLIED;
}

// fx_set_map_note (op 0xfd, FXOpcodes.cpp:7152) — delay if no map.
function fxSetMapNote(owner, target, fx) {
	const marker = target ?? owner;
	const map = marker.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	map.addMapNote?.(fx.Pos, fx.Parameter2, fx.Parameter1);
	return FX_RESULT.NOT_APPLIED;
}

// fx_remove_map_note (op 0xfe, FXOpcodes.cpp:7163).
function fxRemoveMapNote(owner, target, fx) {
	const marker = target ?? owner;
	const map = marker.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	map.removeMapNote?.(fx.Pos);
	return FX_RESULT.NOT_APPLIED;
}

// fx_mirror_image (op 0x77, FXOpcodes.cpp:3900) — 2-8 images by caster level
// (reflection = 1); updates an existing MirrorImageModifier or translates to it.
function fxMirrorImageSpell(owner, target, fx, ctx) {
	let images;
	if (fx.Parameter2) {
		images = 1; // reflection
	} else {
		let level = target.getCasterLevel(IE_SPL.WIZARD);
		if (!level) level = target.getAnyActiveCasterLevel?.() ?? 0;
		images = Math.trunc(level / 3) + 2;
		if (images > 8) images = 8;
	}
	const fx2 = target.fxqueue.hasEffect("MirrorImageModifier");
	if (fx2) {
		if (fx2.Parameter1 < images) fx2.Parameter1 = images;
		if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT)
			fx2.TimingMode = FX_DURATION.INSTANT_PERMANENT;
		return FX_RESULT.NOT_APPLIED;
	}
	fx.Opcode = ctx.resolveEffect("MirrorImageModifier");
	fx.Parameter1 = images;
	return fxMirrorImage(owner, target, fx, ctx);
}

// fx_floattext (op 0x14a, FXOpcodes.cpp:8425) — the cynicism floating text;
// mode 1 once-per-weapon, 2 random list, 3 verbal constant, default strref.
function fxFloatText(_o, target, fx, ctx) {
	switch (fx.Parameter2) {
		// biome-ignore lint/suspicious/noFallthroughSwitchClause: FXOpcodes.cpp:8445 falls through to mode 2
		case 1:
			if (target.extstateGet(IE.EXTSTATE_FLOATTEXTS)) return FX_RESULT.APPLIED;
			target.extstateSet(IE.EXTSTATE_FLOATTEXTS);
			if (!fx.Resource) fx.Resource = "CYNICISM";
			if (fx.Parameter1) {
				fx.Parameter1--;
				return FX_RESULT.APPLIED;
			}
			fx.Parameter1 = ctx.roll(1, 500, 500);
		case 2:
			if (target.extstateGet(IE.EXTSTATE_FLOATTEXTS)) {
				const list = ctx.gameData?.getListFrom2DA?.(fx.Resource) ?? [];
				if (list.length) ctx.displayStringCore?.(target, list[RAND(0, list.length - 1)], DSF.HEAD); // :8450
			}
			return FX_RESULT.APPLIED;
		case 3: // gemrb extension: verbal constant
			ctx.displayStringCoreVC?.(target, fx.Parameter1, DSF.HEAD); // :8455
			break;
		default:
			ctx.displayStringCore?.(target, fx.Parameter1, DSF.HEAD); // :8458
			break;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_timestop (op 0xe7, FXOpcodes.cpp:6473) — halve the remaining duration.
function fxTimestop(_o, target, fx, ctx) {
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	const gameTime = game?.gameTime ?? 0;
	// FXOpcodes.cpp:6475 — `ieDword adjDuration = (fx->Duration - GameTime)/2 + GameTime`:
	// the subtraction wraps at 32 bits, the halving is an unsigned shift, the add wraps again.
	const delta = (fx.Duration - gameTime) >>> 0;
	const adjDuration = (gameTime + (delta >>> 1)) >>> 0;
	game?.timeStop(target, adjDuration);
	return FX_RESULT.NOT_APPLIED;
}

// fx_disintegrate (op 0x10c, FXOpcodes.cpp:6933) — chunking-disabled veto; IDS
// match converts to a Death opcode (Parameter2 0x200).
function fxDisintegrate(_o, target, fx, ctx) {
	if (target.getStat(IE.IE_DISABLECHUNKING)) return FX_RESULT.NOT_APPLIED;
	if (matchIds(target, fx.Parameter2, fx.Parameter1, ctx)) {
		fx.Opcode = ctx.resolveEffect("Death");
		fx.TimingMode = FX_DURATION.INSTANT_PERMANENT;
		fx.Parameter1 = 0;
		fx.Parameter2 = 0x200;
		return FX_RESULT.APPLIED;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_farsee (op 0xef, FXOpcodes.cpp:6953) — reveal a map chunk at visual range;
// party members open the map window instead (EF_SHOWMAP seam).
function fxFarsee(_o, target, fx, ctx) {
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	if (!(fx.Parameter2 & 2)) {
		fx.Parameter1 = target.getVisualRange?.() ?? 0;
		fx.Parameter2 |= 2;
	}
	if (target.InParty && !(fx.Parameter2 & 4)) {
		ctx.setEventFlag?.(2 /* EF_SHOWMAP */);
		return FX_RESULT.NOT_APPLIED;
	}
	// don't explore unexplored points
	if (!(fx.Parameter2 & 1) && !map.isExplored(fx.Pos)) return FX_RESULT.NOT_APPLIED;
	map.exploreMapChunk(fx.Pos, fx.Parameter1, fx.Parameter2 & 8);
	return FX_RESULT.NOT_APPLIED;
}

// fx_turn_undead (op 0x6e, FXOpcodes.cpp:3698) — no-turnable / self veto; the
// turn level is Parameter1 or the owner's turn-undead level.
function fxTurnUndead(owner, target, fx) {
	if (target.getStat(IE.IE_NOTURNABLE) || owner === target) return FX_RESULT.NOT_APPLIED;
	if (fx.Parameter1) {
		target.turn?.(owner, fx.Parameter1);
	} else {
		if (owner?.Type !== ScriptableType.ST_ACTOR) return FX_RESULT.NOT_APPLIED;
		target.turn?.(owner, owner.getStat(IE.IE_TURNUNDEADLEVEL));
	}
	return FX_RESULT.APPLIED;
}

// fx_resist_spell2 (op 0xce/206: "Protection:Spell2" on IWD, "Protection:Spell" on
// BG2:EE; FXOpcodes.cpp:5928) — IWD targeting; stops the spell when the ref matches.
function fxResistSpell2(owner, target, fx, ctx) {
	if (!target.fxqueue.checkIWDTargeting(owner, target, fx.Parameter1, fx.Parameter2, fx)) {
		return FX_RESULT.NOT_APPLIED;
	}
	if (!resRefEquals(fx.Resource, fx.SourceRef) || ctx.useAsLibrary) return FX_RESULT.APPLIED;
	return FX_RESULT.ABORT;
}

// fx_resist_spell_dec (op 0x?? "Protection:SpellDec", FXOpcodes.cpp:5943) — a
// fictional opcode (not in the original engine); decrementing resource immunity.
function fxResistSpellDec(_o, target, fx, ctx) {
	if (fx.Parameter1 < 1) {
		playRemoveEffect(target, fx, ctx, "EFF_E02");
		return FX_RESULT.NOT_APPLIED;
	}
	if (!resRefEquals(fx.Resource, fx.SourceRef)) {
		STAT_BIT_OR(target, IE.IE_IMMUNITY, IMM.RESOURCE_DEC);
		return FX_RESULT.APPLIED;
	}
	return FX_RESULT.ABORT;
}

// fx_remove_effects (op 0x141 "RemoveEffectsByResource", FXOpcodes.cpp:8232) —
// remove by source resource with the timing-mode parameter.
function fxRemoveEffects(_o, target, fx) {
	// FXOpcodes.cpp:8234 passes the sum to `RemoveAllEffects(const ResRef&, ieByte
	// timing)`, and `ieByte` is `unsigned char` (ie_types.h:26), so the sum is
	// TRUNCATED to 8 bits before the sane-timing test (EffectQueue.cpp:1480). Without
	// the mask a crafted/other-game Parameter2 >= 244 lands in the mode branch
	// instead of wrapping into a sane timing mode. Shipped BG2:EE data only uses 0
	// and 2 (2,020 records), so this changes no retail behaviour — it keeps the
	// intake law exact.
	const timing = (MAX_TIMING_MODE + fx.Parameter2) & 0xff;
	target.fxqueue.removeAllEffectsByResource(fx.Resource, timing);
	return FX_RESULT.NOT_APPLIED;
}

// fx_slow_poison (op 0xef "SlowPoison", FXOpcodes.cpp:8381) — stretch the poison
// (or bleeding-wound) effects: seconds→rounds, rounds→turns, points spread ×8.
function fxSlowPoison(_o, target, fx, ctx) {
	const poisonOpcode = ctx.resolveEffect(fx.Parameter2 ? "BleedingWounds" : "State:Poisoned");
	const gameTime = (ctx.game ?? target.services.game)?.gameTime ?? 0;
	for (const poison of target.fxqueue.effects) {
		if (poison.Opcode !== poisonOpcode) continue;
		switch (poison.Parameter2) {
			case OpcodeParams.RPD_SECONDS:
				poison.Parameter2 = OpcodeParams.RPD_ROUNDS;
				break;
			case OpcodeParams.RPD_POINTS:
				// upstream quirk: (duration-gametime)*8+gametime, not *7
				poison.Duration = poison.Duration * 8 - gameTime * 7;
				poison.Parameter1 *= 7;
				break;
			case OpcodeParams.RPD_ROUNDS:
				poison.Parameter2 = OpcodeParams.RPD_TURNS;
				break;
		}
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_swap_hp (op 0x157 "SwapHP", FXOpcodes.cpp:8652) — swap caster/target HP;
// mode 0 only when the caster has more HP.
function fxSwapHP(_o, target, fx, ctx) {
	const caster = ctx.getCasterObject ? ctx.getCasterObject(fx) : null;
	if (!caster || caster.Type !== ScriptableType.ST_ACTOR) return FX_RESULT.NOT_APPLIED;
	const hpA = caster.getStat(IE.IE_HITPOINTS);
	const hpB = target.getStat(IE.IE_HITPOINTS);
	if (fx.Parameter2 === 0 && hpA <= hpB) return FX_RESULT.NOT_APPLIED;
	caster.setBase(IE.IE_HITPOINTS, hpB);
	target.setBase(IE.IE_HITPOINTS, hpA);
	return FX_RESULT.NOT_APPLIED;
}

// fx_apply_effect_item (op 0xb6, FXOpcodes.cpp:5487) — apply a spell if the
// target has the item.
function fxApplyEffectItem(owner, target, fx, ctx) {
	if (target.inventory.hasItem(fx.Resource, 0)) {
		ctx.applySpell?.(fx.Resource2, target, owner, fx.Parameter1);
		return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.APPLIED;
}

// fx_apply_effect_item_type (op 0xb7, FXOpcodes.cpp:5499) — apply a spell if the
// target has an item of the type (immunities not checked).
function fxApplyEffectItemType(owner, target, fx, ctx) {
	if (target.inventory.hasItemType(fx.Parameter2)) {
		ctx.applySpell?.(fx.Resource, target, owner, fx.Parameter1);
		return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.APPLIED;
}

// fx_puppet_marker (op 0x108, FXOpcodes.cpp:6915) — link a puppet to its master;
// selfdestruct if the master is gone/dead.
function fxPuppetMarker(_o, target, fx, ctx) {
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	const master = game?.getActorByGlobalID(fx.Parameter1);
	if (!master || master.Modified[IE.IE_STATE_ID] & IE.STATE_DEAD) {
		target.destroySelf?.();
		return FX_RESULT.NOT_APPLIED;
	}
	STAT_SET(target, IE.IE_PUPPETMASTERTYPE, fx.Parameter2);
	STAT_SET(target, IE.IE_PUPPETMASTERID, fx.Parameter1);
	// seen in PrevStats after an update in Master
	master.setStat(IE.IE_PUPPETID, target.getGlobalID(), 0);
	master.setStat(IE.IE_PUPPETTYPE, fx.Parameter2, 0);
	return FX_RESULT.APPLIED;
}

// fx_store_spell_sequencer (op 0x100 "Sequencer:Store", FXOpcodes.cpp:7187) —
// the sequencer portrait icon + deplete the stored spells on first apply.
function fxStoreSpellSequencer(_o, target, fx, ctx) {
	target.addPortraitIcon(PI.SEQUENCER);
	if (fx.FirstApply && fx.Parameter3) {
		const book = target.spellbook ?? target.services.spellbook;
		const exists = ctx.gameData?.exists?.bind(ctx.gameData);
		for (const res of [fx.Resource, fx.Resource2, fx.Resource3, fx.Resource4]) {
			if (exists?.(res, 0x3ee /* IE_SPL_CLASS_ID */)) book.haveSpell(res, HS_DEPLETE);
		}
	}
	return FX_RESULT.APPLIED;
}

// The EE opcodes that copy Parameter3/4/IsVariable on subsequent runs
// (FXOpcodes.cpp:5431).
const APPLY_EFFECT_EE_OPS = new Set([
	3, 36, 127, 213, 323, 5, 37, 129, 218, 325, 15, 39, 135, 233, 330, 33, 44, 145, 236, 331, 34, 53,
	210, 241, 335, 35, 71, 211, 246, 342,
]);

// fx_apply_effect (op 0xb1, FXOpcodes.cpp:5399) — execute a file effect in place
// of this one; inherits target/timing, re-rolls percents, bypasses checks once.
function fxApplyEffect(owner, target, fx, ctx) {
	if (target && !matchIds(target, fx.Parameter2, fx.Parameter1, ctx)) return FX_RESULT.NOT_APPLIED;
	// bypass probability/immunities/saves; a marker so repeated runs check once
	let bypass = true; // bg1/iwd1 default
	if (ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) bypass = fx.Parameter5;
	else if (ctx.hasFeature(GFFlags.FIXED_MORALE_OPCODE)) bypass = fx.Parameter3;
	// Interface.cpp:3730 — core->GetEffect(fx->Resource, -1, fx->Pos): the sub-effect
	// inherits the parent's Pos (level -1 leaves Power untouched).
	const myfx = ctx.getEffect?.(fx.Resource, -1, fx.Pos) ?? ctx.gameData?.getEffect(fx.Resource);
	if (!myfx) return FX_RESULT.NOT_APPLIED;
	myfx.Pos = new Point(fx.Pos.x, fx.Pos.y);
	myfx.RandomValue = ctx.roll(1, 100, -1);
	myfx.Target = FX_TARGET.PRESET;
	myfx.TimingMode = fx.TimingMode;
	myfx.Duration = fx.Duration;
	myfx.CasterID = fx.CasterID;
	myfx.Source = fx.Source;
	myfx.Parameter6 = fx.Parameter6; // gametime
	if (
		!fx.FirstApply &&
		ctx.hasFeature(GFFlags.HAS_EE_EFFECTS) &&
		APPLY_EFFECT_EE_OPS.has(myfx.Opcode)
	) {
		myfx.Parameter3 = fx.Parameter3;
		myfx.Parameter4 = fx.Parameter4;
		myfx.IsVariable = fx.IsVariable;
	}
	let ret;
	if (target) {
		if (
			fx.FirstApply &&
			(fx.IsVariable || fx.TimingMode === FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES)
		) {
			// hack: replace this effect with the applied one (for generic effects
			// that must sit in the queue to be counted by BonusAgainstCreature)
			target.fxqueue.addEffect(myfx);
			return FX_RESULT.NOT_APPLIED;
		}
		const opcode = myfx.Opcode;
		ret = target.fxqueue.applyEffect(target, myfx, fx.FirstApply, bypass ? 0 : 1);
		if (keepItemRemoval(target, myfx, opcode, ctx)) return FX_RESULT.NOT_APPLIED;
	} else {
		const fxqueue = new EffectQueue({ ...ctx, owner });
		ret = fxqueue.applyEffect(null, myfx, fx.FirstApply, bypass ? 0 : 1);
	}
	if (!fx.FirstApply && ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) {
		fx.Parameter3 = myfx.Parameter3;
		fx.Parameter4 = myfx.Parameter4;
		fx.IsVariable = myfx.IsVariable;
	}
	// only check resistances once
	if (ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) fx.Parameter5 = 1;
	else if (ctx.hasFeature(GFFlags.FIXED_MORALE_OPCODE)) fx.Parameter3 = 1;
	return ret;
}

/**
 * Port deviation (rule 25; NESTED-ITEM-1): an applied Item:Create* turns itself into the
 * Item:Remove* that ends it (MaybeTransformTo, FXOpcodes.cpp:3715–3725). Upstream does that
 * on the throw-away copy fx_apply_effect made (:5455), so the parent creates the item again
 * on every refresh and nothing takes it away — and since equipping refreshes, a squirrel's
 * paws (PLYSQUWE, PLYRABWE) never returned. The queue keeps the transformed record instead,
 * exactly as for a direct Item:CreateMagic.
 */
function keepItemRemoval(target, applied, opcode, ctx) {
	if (applied.Opcode === opcode) return false;
	const ends = ["Item:Remove", "Item:RemoveInventory"].map((name) => ctx.resolveEffect(name));
	if (!ends.includes(applied.Opcode)) return false;
	target.fxqueue.addEffect(applied);
	return true;
}

// fx_apply_effect_curse (op 0x11b, FXOpcodes.cpp:7653) — like ApplyEffect but
// inherits RandomValue and never bypasses resistances.
function fxApplyEffectCurse(_o, target, fx, ctx) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	let ret = FX_RESULT.NOT_APPLIED;
	if (matchIds(target, fx.Parameter2, fx.Parameter1, ctx)) {
		const myfx =
			ctx.getEffect?.(fx.Resource, fx.Power, fx.Pos) ?? ctx.gameData?.getEffect(fx.Resource);
		if (myfx) {
			myfx.RandomValue = fx.RandomValue;
			myfx.TimingMode = fx.TimingMode;
			myfx.Duration = fx.Duration;
			myfx.Target = FX_TARGET.PRESET;
			myfx.CasterID = fx.CasterID;
			const opcode = myfx.Opcode;
			ret = target.fxqueue.applyEffect(target, myfx, fx.FirstApply, 0);
			if (keepItemRemoval(target, myfx, opcode, ctx)) return FX_RESULT.NOT_APPLIED;
		}
	}
	return ret;
}

// fx_apply_effect_repeat (op 0x110, FXOpcodes.cpp:7446) — re-apply a file effect
// on a frequency; a longer-duration duplicate suppresses it.
function fxApplyEffectRepeat(_o, target, fx, ctx) {
	const oldfx = target.fxqueue.hasEffect("ApplyEffectRepeat");
	if (oldfx && oldfx.Duration < fx.Duration) return FX_RESULT.NOT_APPLIED;
	const newfx =
		ctx.getEffect?.(fx.Resource, fx.Power, fx.Pos) ?? ctx.gameData?.getEffect(fx.Resource);
	if (!newfx) return FX_RESULT.NOT_APPLIED;
	const aRound = (fx.Parameter4 ? fx.Parameter4 : 1) * ticksPerSecond(ctx);
	const caster = ctx.getCasterObject ? ctx.getCasterObject(fx) : null;
	const gameTime = coreGameTime({ game: ctx.game ?? target.services.game });
	const adjusted = (t) => target.getAdjustedTime?.(t) ?? t;
	switch (fx.Parameter2) {
		case 0: // once per second
		case 1:
			if (gameTime % adjusted(aRound) === 0) ctx.applyEffect?.(newfx, target, caster);
			break;
		case 2: // param1 times every second
			if (gameTime % adjusted(aRound) === 0) {
				for (let i = 0; i < fx.Parameter1; i++) ctx.applyEffect?.(newfx.clone(), target, caster);
			}
			break;
		case 3: // once every Param1 second
			if (fx.Parameter1 && gameTime % adjusted(fx.Parameter1 * aRound) === 0) {
				ctx.applyEffect?.(newfx, target, caster);
			}
			break;
		case 4: // param3 times every Param1 second
			if (fx.Parameter1 && gameTime % adjusted(fx.Parameter1 * aRound) === 0) {
				for (let i = 0; i < fx.Parameter3; i++) ctx.applyEffect?.(newfx.clone(), target, caster);
			}
			break;
	}
	if (fx.IsVariable) target.addPortraitIcon(fx.IsVariable);
	return FX_RESULT.APPLIED;
}

// fx_add_effects_list (op 0x146 "ApplyEffectsList", FXOpcodes.cpp:8308) — IWD
// targeting then apply the spell (point-targeted for demon summoning).
function fxAddEffectsList(owner, target, fx, ctx) {
	if (!target.fxqueue.checkIWDTargeting(owner, target, fx.Parameter1, fx.Parameter2, fx)) {
		return FX_RESULT.NOT_APPLIED;
	}
	if (fx.Target !== FX_TARGET.SELF) {
		ctx.applySpell?.(fx.Resource, target, owner, fx.Power);
	} else {
		ctx.applySpellPoint?.(fx.Resource, target.getCurrentArea(), fx.Pos, owner, fx.Power);
	}
	return FX_RESULT.NOT_APPLIED;
}

// The stored spells of a sequencer, cast by its owner, which then is used up (FXOpcodes.cpp:7231–7257).
// Port deviation (rule 25; SEQUENCER-1): upstream takes the first sequencer of the queue. The effect names the one it
// belongs to (IESDP op 258: "with a matching resource"), so a Minor Sequencer no longer fires the Spell Sequencer.
function releaseSequencer(owner, fx, cast) {
	if (owner?.Type !== ScriptableType.ST_ACTOR) return FX_RESULT.NOT_APPLIED;
	const sequencer = fx.Resource
		? owner.fxqueue.hasEffectWithSource("Sequencer:Store", fx.Resource)
		: owner.fxqueue.hasEffect("Sequencer:Store");
	if (!sequencer) {
		log(LogLevel.WARNING, "FXOpcodes", "{}: no sequencer {} to release", fx.SourceRef, fx.Resource);
		return FX_RESULT.NOT_APPLIED;
	}
	for (const res of [
		sequencer.Resource,
		sequencer.Resource2,
		sequencer.Resource3,
		sequencer.Resource4,
	]) {
		if (res) cast(res);
	}
	sequencer.TimingMode = FX_DURATION.JUST_EXPIRED;
	return FX_RESULT.NOT_APPLIED;
}

// Port addition (rule 25; UNSELECT-1): op 0x16d of the Enhanced Editions, which upstream leaves open. It holds the timer
// of the action MakeUnselectable (Actions.cpp:3805–3821) up for as long as the effect lasts. Parameter2: the creature
// keeps its scripts. Special: its circle keeps its usual color. Parameter1 (dialogue) is not done: BG1:EE and BG2:EE
// read it in opposite ways (IESDP op 365).
function fxMakeUnselectable(_o, target, fx, ctx) {
	target.UnselectableTimer = Math.max(target.UnselectableTimer, 2);
	target.UnselectableType =
		(fx.Parameter2 ? UNSELECTABLE.WITH_SCRIPTS : 0) |
		(fx.IsVariable ? UNSELECTABLE.PLAIN_CIRCLE : 0);
	if (fx.FirstApply) {
		(ctx.game ?? target.services.game)?.selectActor?.(target, false, SELECT_QUIET);
		target.setCircleSize();
	}
	return FX_RESULT.APPLIED;
}

// fx_activate_spell_sequencer (op 0x102, FXOpcodes.cpp:7231): at a creature.
function fxActivateSpellSequencer(owner, target, fx) {
	return releaseSequencer(owner, fx, (res) =>
		owner.directlyCastSpell(target, res, fx.CasterLevel, false, false),
	);
}

// Port addition (rule 25; SEQUENCER-1): op 0x104 of the Enhanced Editions releases a sequencer at a place. Upstream
// keeps the crash of BG2 under this number.
function fxActivateSpellSequencerPoint(owner, _target, fx) {
	return releaseSequencer(owner, fx, (res) =>
		owner.directlyCastSpellPoint(fx.Pos, res, fx.CasterLevel, false, false),
	);
}

// fx_remove_projectile (op 0x111, FXOpcodes.cpp:7500) — clean up projectiles in
// radius; mode 2 a single type, 0/1 a 2da list (clearair default).
function fxRemoveProjectile(owner, target, fx, ctx) {
	const area = target ? target.getCurrentArea() : owner.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	// HandleProjectile (FXOpcodes.cpp:7506–7519): clean up the area's flying projectile of that
	// type when the effect point is inside its radius, and the target's matching effects.
	// `piter` is declared but never advanced in the oracle's `while (cnt--)`, so every pass
	// re-reads `projectiles.front()`: only the head can ever be cleaned, and a match behind it
	// keeps flying. Ported verbatim (rule 11, quirks included) and recorded as PROJ-2; the port
	// used to walk the whole list, which upstream never does.
	const handle = (projectile) => {
		const pro = area.projectiles?.[0];
		if (pro?.getType() === projectile && pro.pointInRadius(fx.Pos)) pro.cleanup();
		if (target) target.fxqueue.removeAllEffectsWithProjectile(projectile);
	};
	let listref;
	switch (fx.Parameter2) {
		case 0:
			listref = "clearair";
			break;
		case 1:
			listref = fx.Resource;
			break;
		case 2:
			handle(fx.Parameter1);
			return FX_RESULT.NOT_APPLIED;
		default:
			return FX_RESULT.NOT_APPLIED;
	}
	if (fx.Resource) listref = fx.Resource; // ee additional 2da
	// the list is cached by Interface (GetListFrom2DA)
	const list = ctx.gameData?.getListFrom2DA?.(listref) ?? [];
	for (const projectile of list) handle(projectile);
	return FX_RESULT.NOT_APPLIED;
}

// fx_monster_summoning (op 0x7f, FXOpcodes.cpp:4145) — the MONSUM/ANISUM 2da
// table by Parameter2; 5-9 hostile, else friendly.
const MONSTER_SUMMONING_2DA = [
	"MONSUM01",
	"MONSUM02",
	"MONSUM03",
	"ANISUM01",
	"ANISUM02",
	"MONSUM01",
	"MONSUM02",
	"MONSUM03",
	"ANISUM01",
	"ANISUM02",
];
/** fxMonsterSummoning (FXOpcodes.cpp:4145–4200). */
function fxMonsterSummoning(owner, target, fx, ctx) {
	if (!owner) return FX_RESULT.NOT_APPLIED;
	if (!owner.getCurrentArea()) return FX_RESULT.APPLIED;
	const level = fx.Parameter1;
	let table;
	if (fx.Resource) table = fx.Resource;
	else if (fx.Parameter2 >= MONSTER_SUMMONING_2DA.length) table = "ANISUM03";
	else table = MONSTER_SUMMONING_2DA[fx.Parameter2];
	const [monster, tableHit] = ctx.getResRefFrom2DA(table);
	let hit = tableHit;
	if (!hit) hit = fx.Resource2;
	const newfx = target?.fxqueue?.createUnsummonEffect?.(fx) ?? null;
	const eamod = fx.Parameter2 >= 5 && fx.Parameter2 <= 9 ? EAM_ENEMY : EAM_ALLY;
	const caster = ctx.getCasterObject ? ctx.getCasterObject(fx) : null;
	ctx.summonCreature?.(monster, hit, caster, target, fx.Pos, eamod, level, newfx);
	return FX_RESULT.NOT_APPLIED;
}

// fx_restore_spell_level (op 0x105 "RestoreSpells", FXOpcodes.cpp:7281).
function fxRestoreSpells(_o, target, fx) {
	target.restoreSpellLevel?.(fx.Parameter1, fx.Parameter2);
	return FX_RESULT.NOT_APPLIED;
}

// fx_iwdee_monster_summoning (op 0x14b, FXOpcodes.cpp:8466) — the smtables 2da
// lookup; always source-ally.
function fxIwdeeMonsterSummoning(owner, target, fx, ctx) {
	let table = fx.Resource;
	if (!table) {
		const smTables = ctx.gameData?.loadTable?.("smtables");
		if (!smTables || fx.Parameter2 >= smTables.getRowCount()) return FX_RESULT.NOT_APPLIED;
		table = smTables.queryField(fx.Parameter2, 0);
	}
	const [monster, , areaHit] = ctx.getResRefFrom2DA(table);
	const newfx = target?.fxqueue?.createUnsummonEffect?.(fx) ?? null;
	ctx.summonCreature?.(
		monster,
		areaHit,
		owner,
		target,
		fx.Pos,
		0 /* EAM_SOURCEALLY */,
		fx.Parameter1,
		newfx,
	);
	return FX_RESULT.NOT_APPLIED;
}

// fx_create_spell_sequencer (op 0x101, FXOpcodes.cpp:7210) — dupe guard then the
// sequencer-creation GUI event for party members.
function fxCreateSpellSequencer(_o, target, fx, ctx) {
	if (target.fxqueue.hasEffectWithSource("Sequencer:Store", fx.SourceRef)) {
		ctx.displayConstantStringName?.(HCStrings.SequencerDupe, GUIColors.WHITE, target);
		return FX_RESULT.NOT_APPLIED;
	}
	if (target.InParty) {
		ctx.setDictionary?.({ P0: target.InParty, P1: fx.Parameter1, P2: fx.Parameter2 | (2 << 16) });
		ctx.setEventFlag?.(32 /* EF_SEQUENCER */);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_resist_spell_and_message (op 0x144 "Protection:Spell3", FXOpcodes.cpp:8251)
// — IWD targeting, converts to Protection:Spell2, displays the resisted message.
function fxResistSpellAndMessage(owner, target, fx, ctx) {
	if (!target.fxqueue.checkIWDTargeting(owner, target, fx.Parameter1, fx.Parameter2, fx)) {
		return FX_RESULT.NOT_APPLIED;
	}
	fx.Opcode = ctx.resolveEffect("Protection:Spell2");
	if (!resRefEquals(fx.Resource, fx.SourceRef)) return FX_RESULT.APPLIED;
	// FXOpcodes.cpp:8268–8289 — resolve Resource to an item / spell / 7-char-truncated
	// spell, set the RESOURCE token to its name, and only then show ResResisted.
	let sourceNameRef = 0xffffffff; // ieStrRef::INVALID
	const res = fx.Resource;
	const gd = ctx.gameData ?? target.services?.gameData;
	if (res && gd?.exists?.(res, SClassID.IE_ITM_CLASS_ID, true)) {
		sourceNameRef = gd.getItem(res, true)?.ItemName ?? 0xffffffff;
	} else if (res && gd?.exists?.(res, SClassID.IE_SPL_CLASS_ID, true)) {
		sourceNameRef = gd.getSpell(res, true)?.SpellName ?? 0xffffffff;
	} else if (res) {
		const tmp = String(res).slice(0, 7); // "{:.7}" — ees one-char-shorter lookup
		if (gd?.exists?.(tmp, SClassID.IE_SPL_CLASS_ID, true))
			sourceNameRef = gd.getSpell(tmp, true)?.SpellName ?? 0xffffffff;
	}
	if (sourceNameRef !== 0xffffffff) {
		// FXOpcodes.cpp:8288 — `core->GetTokenDictionary()["RESOURCE"] = core->GetString(
		// sourceNameRef, STRING_FLAGS::NONE)`: the token dictionary, not the GetVar/SetVar
		// one this used to write (W19-S4-03).
		getTokenDictionary().set("RESOURCE", ctx.getString?.(sourceNameRef) ?? "");
		ctx.displayConstantStringName?.(HCStrings.ResResisted, GUIColors.WHITE, target);
	}
	// this has effect only on first apply; it stops applying the spell
	return FX_RESULT.ABORT;
}

// fx_replace_creature (op 0x97, FXOpcodes.cpp:4964) — remove the old creature
// (silently/chunky/normal death) then summon the replacement (no unsummon).
function fxReplaceCreature(owner, target, fx, ctx) {
	if (!ctx.gameData?.exists?.(fx.Resource, 0x3f1 /* IE_CRE_CLASS_ID */))
		return FX_RESULT.NOT_APPLIED;
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	switch (fx.Parameter2) {
		case 0: {
			// remove silently; set death vars if triggered on death
			const halfDead =
				target.getInternalFlag() & IF.REALLYDIED &&
				!(target.getBase(IE.IE_STATE_ID) & IE.STATE_DEAD);
			// make sure death vars get set if this was triggered on death (as CheckOnDeath)
			if (halfDead && target.getScriptName() && game) {
				game.locals.set(target.KillVar, 1); // vars[target->KillVar] = 1
				target.incrementDeathVariable(
					game.locals,
					target.getDeathVarFormat(),
					target.getScriptName(),
				);
			}
			target.destroySelf?.();
			break;
		}
		case 1: // chunky death
			target.lastDamageType |= DAMAGE.DAMAGE_CHUNKING;
			target.newBase(IE.IE_HITPOINTS, -100, MOD_TYPE.ABSOLUTE);
			target.die(owner);
			if (target.InParty) {
				const slot = game?.leaveParty(target);
				game?.delNPC?.(slot);
				target.setPersistent(-1);
			}
			target.setBase(IE.IE_MC_FLAGS, target.getBase(IE.IE_MC_FLAGS) & ~IE.MC_KEEP_CORPSE);
			break;
		case 2: // normal death
			target.die(owner);
			break;
	}
	// don't unsummon replacement creatures
	ctx.summonCreature?.(
		fx.Resource,
		fx.Resource2,
		owner,
		null,
		fx.Pos,
		EAM_DEFAULT,
		-1,
		null,
		false,
	);
	return FX_RESULT.NOT_APPLIED;
}

// fx_teleport_field (op 0xde "RandomTeleport", FXOpcodes.cpp:6353) — random point
// within Parameter1 of the effect position.
function fxRandomTeleport(_o, target, fx, ctx) {
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	const d = fx.Parameter1;
	const p = {
		x: ctx.roll(1, d * 2, -(d | 0)) + fx.Pos.x,
		y: ctx.roll(1, d * 2, -(d | 0)) + fx.Pos.y,
	};
	target.setPosition(p, true);
	return FX_RESULT.NOT_APPLIED;
}

// fx_dimension_door (op 0x7c, FXOpcodes.cpp:4041) — the four teleport modes.
function fxDimensionDoor(owner, target, fx) {
	// `Point p;` default-constructs to (0,0) (Region.h:28–60), so an unhandled
	// Parameter2 teleports to the origin rather than nowhere — FX-15 (r1805).
	let p = { x: 0, y: 0 };
	let mover = target;
	switch (fx.Parameter2) {
		case 0: // target to point
			p = fx.Pos;
			break;
		case 1: // owner to target
			if (owner?.Type !== ScriptableType.ST_ACTOR) return FX_RESULT.NOT_APPLIED;
			p = target.Pos;
			mover = owner;
			break;
		case 2: // target to saved location
			p = { x: target.getStat(IE.IE_SAVEDXPOS), y: target.getStat(IE.IE_SAVEDYPOS) };
			target.setOrientation(clampToOrientation(target.getStat(IE.IE_SAVEDFACE)), false);
			break;
		case 3: // owner swapped with target
			if (owner?.Type !== ScriptableType.ST_ACTOR) return FX_RESULT.NOT_APPLIED;
			p = target.Pos;
			target.setPosition(owner.Pos, true);
			mover = owner;
			break;
	}
	mover.setPosition(p, true);
	return FX_RESULT.NOT_APPLIED;
}

// fx_seven_eyes (op 0x14f, FXOpcodes.cpp:8554): one eye of the Enhanced Editions. Parameter1 is its spell
// state, Parameter2 its row of 7EYES.2DA, the resource the spell it grants.
// Port deviation (rule 25; SEVENEYES-1): upstream shifts the bit by `special`, which is the group of the picture
// and always 0, and writes it into the base, where it outlives the effect. See core/SevenEyes.js.
function fxSevenEyes(_o, target, fx) {
	if (target.setSpellState(fx.Parameter1)) return FX_RESULT.APPLIED;
	if (fx.Parameter2 <= OpcodeParams.EYE_STONE)
		target.extstateSet(IE.EXTSTATE_EYE_MIND << fx.Parameter2);
	if (fx.FirstApply && fx.Resource) {
		target.learnSpell(fx.Resource, LS_MEMO);
		fx.Parameter3 = 1; // EffectQueue.cleanup takes it back with the eye
	}
	return FX_RESULT.APPLIED;
}

// Port addition (rule 25; SEVENEYES-1): op 0x150, which upstream leaves open. The ring of eyes around the head is two
// pictures, behind and in front, with a letter for how many eyes are left: #7EYES1G and #7EYES2G show all seven.
// Parameter1 is the number to begin with, Parameter2 the group of eyes that it counts.
function fxDisplayEyesOverlay(_o, target, fx, ctx) {
	const left = Math.min(fx.Parameter1, eyesLeft(target, fx.Parameter2, ctx));
	if (left < 1) return FX_RESULT.NOT_APPLIED;
	const letter = String.fromCharCode(64 + left);
	for (const side of ["1", "2"]) {
		const name = `${fx.Resource}${side}${letter}`;
		const cells = target.getVVCCells?.(name) ?? [];
		for (const cell of cells) cell.active = true;
		if (cells.length) continue;
		const picture = ctx.gameData?.getScriptedAnimation(name, false);
		if (!picture) {
			log(LogLevel.WARNING, "FXOpcodes", "DisplayEyesOverlay: no picture {}", name);
			continue;
		}
		picture.setEffectOwned(true);
		target.addVVCell(picture);
	}
	return FX_RESULT.APPLIED;
}

// fx_teleport_to_target (op 0x112, FXOpcodes.cpp:7553) — jump to a random enemy
// farther than 20; the enemy targeting rides a seam.
function fxTeleportToTarget(_o, target, _fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	// GetAllObjects(map, target, [ENEMY], GA_NO_DEAD): no enemy to jump to → done
	const enemies = ctx.getEnemies?.(map, target) ?? [];
	if (!enemies.length) return FX_RESULT.NOT_APPLIED;
	const victim = enemies[RAND(1, enemies.length) - 1];
	if (victim && personalDistanceScriptables(victim, target) > 20) {
		target.setPosition(victim.Pos, true);
		target.setColorMod(0xff, RGBModifier.ADD, 0x50, new Color(0xff, 0xff, 0xff, 0), 0);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_drop_weapon (op 0x108, FXOpcodes.cpp:7309) — drop by resource, equipped
// slot, or the given slot.
function fxDropWeapon(_o, target, fx) {
	if (fx.Resource) {
		target.dropItem?.(fx.Resource, 0);
		return FX_RESULT.NOT_APPLIED;
	}
	switch (fx.Parameter2) {
		case 0:
			target.dropItem?.(-1, 0);
			break;
		case 1:
			target.dropItem?.(target.inventory.getEquippedSlot(), 0);
			break;
		default:
			target.dropItem?.(fx.Parameter1, 0);
			break;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_knock (op 0x7d "Unlock", FXOpcodes.cpp:4076) — unlock the door/container at
// the effect position if its lock difficulty is below 100.
function fxKnock(owner, _target, fx) {
	const map = owner.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	const door = map.tileMap?.getDoorByPosition(fx.Pos);
	if (door) {
		if (door.LockDifficulty < 100) door.setDoorLocked?.(false, true);
		return FX_RESULT.NOT_APPLIED;
	}
	const container = map.tileMap?.getContainerByPosition(fx.Pos);
	if (container) {
		if (container.LockDifficulty < 100) container.setContainerLocked?.(false);
		return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_casting_glow (op 0x8c, FXOpcodes.cpp:4582–4626) — the cgtable glow (or, for iwd2's
// SpellCastEffect, the hit) VVC on the caster, offset like a projectile start and raised by
// the creature height; out-of-table types become a sparkle. Resource is the end sound.
function fxCastingGlow(owner, target, fx, ctx) {
	ctx.gameData?.initCastingGraphics?.();
	const glows = ctx.gameData?.castingGlows ?? [];
	if (fx.Parameter2 < glows.length) {
		const animRef = fx.Parameter4 ? ctx.gameData.castingHits[fx.Parameter2] : glows[fx.Parameter2];
		const sca = animRef ? ctx.gameData.getScriptedAnimation?.(animRef, false) : null;
		// remove the effect if the animation doesn't exist
		if (!sca) return FX_RESULT.NOT_APPLIED;
		// only dragons get a different z offset (x and y are the projectile's)
		let heightmod = ctx.hasFeature(GFFlags.PST_STATE_FLAGS) ? ProHeights.None : ProHeights.Normal;
		if (target.validTarget(GA.BIGBAD)) heightmod = ProHeights.Dragon;
		// Projectile::GetStartOffset(target) (Projectile.cpp:2183–2242) reads only the
		// PST_STATE_FLAGS feature, so the module function takes the services directly
		// (r1688 W10-OPC-13: the port fabricated a `this` for the prototype method).
		const offset = getStartOffsetFor(ctx, target);
		sca.XOffset += offset.x;
		sca.YOffset += offset.y;
		sca.ZOffset = heightmod;
		sca.setBlend();
		const gameTime = coreGameTime(ctx);
		sca.setDefaultDuration(fx.Duration ? fx.Duration - gameTime : 10000);
		sca.SequenceFlags |= IE_VVC.STATIC;
		target.addVVCell(sca);
	} else {
		// simulate sparkle casting glows
		// fx_sparkle_ref (FXOpcodes.cpp:4618): the ref resolved through the same registry as
		// every other call site (r1688 W10-OPC-14 — an inline `opcode: -1` literal would be
		// dropped by createEffectCopy when the fallback svc reads `ref.opcode`).
		target.applyEffectCopy(fx, ctx.resolveEffect("Sparkle"), owner, fx.Parameter2, 3);
	}
	// Resource holds the termination sound when used from GameScript::SpellCastEffect
	if (fx.Duration - coreGameTime(ctx) === 1 && fx.Resource) {
		ctx.playSound?.(fx.Resource, target?.Pos, AudioPreset.SPATIAL, SFXChannel.HITS);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_iwd_visual_spell_hit (op 0xe9, FXOpcodes.cpp:8324) — the spell-hit
// projectile; the projectile server rides a seam.
function fxIwdVisualSpellHit(owner, target, fx, ctx) {
	if (!owner) return FX_RESULT.NOT_APPLIED;
	const map = owner.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	// FXOpcodes.cpp:8336–8354: SpellHitEffectPoint's sheffect.ids indices (> 200 with
	// Parameter4) are projectile indices as is; the others are 0x1001 + type
	const index = fx.Parameter4 && fx.Parameter2 > 200 ? fx.Parameter2 : 0x1001 + fx.Parameter2;
	const pro = ctx.getProjectileByIndex?.(index);
	if (!pro) return FX_RESULT.NOT_APPLIED;
	pro.setCaster(fx.CasterID, fx.CasterLevel);
	// the spell hit projectiles don't follow anyone (a fake target)
	if (target && !fx.Parameter4) map.addProjectile(pro, target.Pos, target.getGlobalID(), true);
	else map.addProjectile(pro, fx.Pos, fx.Pos);
	return FX_RESULT.NOT_APPLIED;
}

// fx_drain_items (op 0xf3, FXOpcodes.cpp:7012) — deplete magic items (bg2 only).
function fxDrainItems(_o, target, fx, ctx) {
	if (ctx.hasFeature(GFFlags.FIXED_MORALE_OPCODE)) return FX_RESULT.NOT_APPLIED;
	target.inventory.depleteItem(fx.Parameter1);
	return FX_RESULT.NOT_APPLIED;
}

// fx_drain_spells (op 0xf4, FXOpcodes.cpp:7023) — deplete Parameter1 spells of
// the priest/wizard type.
function fxDrainSpells(_o, target, fx) {
	const book = target.spellbook ?? target.services.spellbook;
	let i = fx.Parameter1;
	const type = fx.Parameter2 ? IE_SPELL_TYPE_PRIEST : IE_SPELL_TYPE_WIZARD;
	while (i--) {
		if (!book.depleteSpell(type)) break;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_remove_creature (op 0x96, FXOpcodes.cpp:5223) — destroy the target (or the
// actor named by Resource); leave-party is handled automagically.
function fxRemoveCreature(_o, target, fx, ctx) {
	const map = target
		? target.getCurrentArea()
		: (ctx.game ?? target?.services?.game)?.getCurrentArea();
	let actor = target;
	if (fx.Resource) actor = map ? map.getActorByResource(fx.Resource) : null;
	if (actor) actor.destroySelf?.();
	return FX_RESULT.NOT_APPLIED;
}

// fx_familiar_constitution_loss (op 0xc3 "FamiliarBond", FXOpcodes.cpp:5762) —
// when the familiar dies (STATE_NOSAVE), the protagonist loses 1 CON.
function fxFamiliarBond(_o, target, fx, ctx) {
	if (!target.stateGet(IE.STATE_NOSAVE)) return FX_RESULT.APPLIED;
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	const master = game?.findPC(1);
	if (!master) return FX_RESULT.NOT_APPLIED;
	const newfx = target.fxqueue.createEffect(
		ctx.resolveEffect("ConstitutionModifier"),
		-1,
		MOD_TYPE.ADDITIVE,
		FX_DURATION.INSTANT_PERMANENT,
	);
	ctx.applyEffect?.(newfx, master, master);
	// FXOpcodes.cpp:5777–5783 — also remove the maximum-HP bonus (multiplicative,
	// negated Parameter1) and deal crushing damage for the familiar's half HP.
	const hpRemoval = target.fxqueue.createEffect(
		ctx.resolveEffect("MaximumHPModifier"),
		-(fx.Parameter1 | 0) >>> 0, // (ieDword)(-(signed)fx->Parameter1)
		MOD_TYPE.MULTIPLICATIVE, // :5778 literal 3
		FX_DURATION.INSTANT_PERMANENT,
	);
	ctx.applyEffect?.(hpRemoval, master, master);
	const crush = target.fxqueue.createEffect(
		ctx.resolveEffect("Damage"),
		fx.Parameter1,
		DAMAGE.DAMAGE_CRUSHING << 16, // :5782
		FX_DURATION.INSTANT_PERMANENT,
	);
	ctx.applyEffect?.(crush, master, master);
	return FX_RESULT.NOT_APPLIED;
}

// fx_dispel_effects (op 0x3a, FXOpcodes.cpp:2657) — the magic-weapon dispel
// (TobEx/EE upper word) then the level-based effect dispel.
function fxDispelEffects(_o, target, fx, ctx) {
	const slot = Inventory.getMagicSlot();
	if (fx.Parameter2 > 2 && !target.inventory.isSlotEmpty(slot)) {
		switch (fx.Parameter2 >> 16) {
			default: // always dispel, ignore undispellable
			case 0:
				if (!(target.inventory.getItemFlag(slot) & IE_INV_ITEM.NO_DISPEL))
					target.inventory.removeItem(slot);
				break;
			case 1: // never dispel
				break;
			case 2: {
				// use caster level, ignore undispellable
				if (target.inventory.getItemFlag(slot) & IE_INV_ITEM.NO_DISPEL) break;
				const itemLevel = Math.max(1, target.getAnyActiveCasterLevel?.() ?? 0);
				if (target.fxqueue.rollDispelChance(fx.CasterLevel, itemLevel))
					target.inventory.removeItem(slot);
				break;
			}
		}
	}
	switch (fx.Parameter2 & 3) {
		default:
		case 0: // dispel everything
			target.fxqueue.removeLevelEffects(0xffffffff, RL.DISPELLABLE, 0, target);
			break;
		case 1: // same level: 50% success, +/- level diff modifies it
			target.fxqueue.dispelEffects(fx, fx.CasterLevel);
			break;
		case 2: // same level: 50% success, positive diff +5%, negative -10%
			target.fxqueue.dispelEffects(fx, fx.Parameter1);
			break;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_proficiency (op 0xe9, FXOpcodes.cpp:6741) — only raises the stat if the
// previous value was smaller.
function fxProficiency(_o, target, fx) {
	if (fx.Parameter2 >= MAX_STATS) return FX_RESULT.NOT_APPLIED;
	if (target.getStat(fx.Parameter2) < fx.Parameter1) STAT_SET(target, fx.Parameter2, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

// fx_change_backstab (op 0x154, FXOpcodes.cpp:8640).
function fxChangeBackstab(_o, target, fx) {
	target.BackstabResRef = fx.Resource;
	return FX_RESULT.APPLIED;
}

// fx_critical_hit_modifier (op 0x12d, FXOpcodes.cpp:7875) — the EE weapon/
// category/attack-type eligibility filters then the critical-hit bonus.
function fxCriticalHit(_o, target, fx) {
	const wi = target.weaponInfo?.[target.usedLeftHand ?? 0];
	if (!Actor.isCriticalEffectEligible(wi, fx)) return FX_RESULT.NOT_APPLIED;
	STAT_MOD(target, IE.IE_CRITICALHITBONUS, fx);
	return FX_RESULT.APPLIED;
}

// fx_change_bardsong (op 0xfb, FXOpcodes.cpp:7076) — remove the other song
// effects (permanent timing) then set the new song.
function fxChangeBardSong(_o, target, fx, ctx) {
	const songType = ctx.hasFeature(GFFlags.RULES_3ED) ? IE_IWD2_SPELL_SONG : IE_SPL.SONG;
	const book = target.spellbook ?? target.services.spellbook;
	const count = target.fxqueue.countEffects(ctx.resolveEffect("ChangeBardSong"), -1, -1);
	const songCount = book.getSpellInfoSize(1 << songType);
	if (count > 0 && songCount > 0) {
		for (let i = 0; i < songCount; i++) {
			if (i === fx.Parameter2) continue;
			target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("ChangeBardSong"), i);
		}
	}
	target.BardSong = fx.Resource;
	return FX_RESULT.APPLIED;
}

// fx_select_spell (op 0xd6 "CastFromList", FXOpcodes.cpp:6120) — the UAW
// all-mage vs 2da-spells action level; the GUI dictionary rides a seam.
function fxSelectSpell(_o, target, fx, ctx) {
	const book = target.spellbook ?? target.services.spellbook;
	if (fx.Parameter2) {
		ctx.setDictionary?.({ ActionLevel: 5 }); // UAW_ALLMAGE
	} else {
		// GameData::ReadResRefTable fills an out-array (it returns a bool, not the list)
		const data = [];
		ctx.gameData?.readResRefTable?.(fx.Resource, data);
		book.setCustomSpellInfo(data, fx.SourceRef, 0);
		ctx.setDictionary?.({ ActionLevel: 11 }); // UAW_2DASPELLS
	}
	// FXOpcodes.cpp:6138–6142 — force an action-bar redraw; the effect must not stick
	ctx.setDictionary?.({ Type: -1 });
	ctx.setEventFlag?.(8); // EF_ACTION
	return FX_RESULT.NOT_APPLIED;
}

// fx_cast_spell_on_condition (op 0xe8, FXOpcodes.cpp:6482–6738) — Fire Shield /
// contingency: deplete the stored spells, pick the cast target, check the condition
// and cast the stored spells directly.
function fxCastSpellOnCondition(owner, target, fx, ctx) {
	const book = target.spellbook ?? target.services.spellbook;
	const exists = ctx.gameData?.exists?.bind(ctx.gameData);
	if (fx.FirstApply && fx.Parameter3) {
		for (const res of [fx.Resource, fx.Resource2, fx.Resource3, fx.Resource4]) {
			if (exists?.(res, 0x3ee /* IE_SPL_CLASS_ID */)) book.haveSpell(res, HS_DEPLETE);
		}
	}
	if (fx.Parameter3) target.addPortraitIcon(PI.CONTINGENCY);
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	let actor = null;
	switch (fx.Parameter1) {
		case 0: // Myself
			actor = target;
			break;
		case 1: // LastHitter (but don't attack yourself)
			actor = map.getActorByGlobalID(target.objects?.LastHitter);
			if (actor && actor.getGlobalID() === owner.getGlobalID()) return FX_RESULT.APPLIED;
			break;
		case 2: // NearestEnemyOf
			actor = getNearestEnemyOf(map, target, 0, ctx.hasFeature);
			break;
		default: // Nearest
			actor = getNearestOf(map, target, 0, ctx.hasFeature);
			break;
	}
	if (!actor) return FX_RESULT.APPLIED;
	// FXOpcodes.cpp:6547–6738 — check the condition, then cast the stored spells
	const P = OpcodeParams;
	const T = TRIGGER;
	let condition = false;
	let perRound = true; // 4xxx trigger?
	let entry = null;
	let nearest = null;
	const hp = target.getBase(IE.IE_HITPOINTS);
	const maxhp = target.getStat(IE.IE_MAXHITPOINTS);
	switch (fx.Parameter2) {
		case P.COND_GOTHIT: // HitBy([ANYONE])
			entry = target.getMatchingTrigger(T.hitby, TEF_PROCESSED_EFFECTS);
			perRound = false;
			break;
		case P.COND_NEAR: // See(NearestEnemyOf())
			condition = getNearestEnemyOf(map, target, ORIGIN_SEES_ENEMY, ctx.hasFeature) !== null;
			break;
		case P.COND_HP_HALF: // HPPercentLT(Myself, 50)
			condition = hp < Math.trunc(maxhp / 2);
			break;
		case P.COND_HP_QUART:
			condition = hp < Math.trunc(maxhp / 4);
			break;
		case P.COND_HP_LOW:
			condition = hp < Math.trunc(maxhp / 10);
			break;
		case P.COND_HELPLESS: // StateCheck(Myself, STATE_HELPLESS)
			condition = Boolean(target.getStat(IE.IE_STATE_ID) & IE.STATE_CANTMOVE);
			break;
		case P.COND_POISONED:
			condition = Boolean(target.getStat(IE.IE_STATE_ID) & IE.STATE_POISONED);
			break;
		case P.COND_ATTACKED: // AttackedBy([ANYONE])
			entry = target.getMatchingTrigger(T.attackedby, TEF_PROCESSED_EFFECTS);
			perRound = false;
			break;
		case P.COND_NEAR4: // PersonalSpaceDistance([ANYONE], 4)
			nearest = getNearestOf(map, target, ORIGIN_SEES_ENEMY, ctx.hasFeature);
			condition = Boolean(nearest) && withinPersonalRange(target, actor, 4);
			break;
		case P.COND_NEAR10:
			nearest = getNearestOf(map, target, ORIGIN_SEES_ENEMY, ctx.hasFeature);
			condition = Boolean(nearest) && withinPersonalRange(target, actor, 10);
			break;
		case P.COND_EVERYROUND:
			condition = true;
			break;
		case P.COND_TOOKDAMAGE: // TookDamage()
			entry = target.getMatchingTrigger(T.tookdamage, TEF_PROCESSED_EFFECTS);
			perRound = false;
			break;
		case P.COND_KILLER: // killed someone (BGEE: Dorn's sword)
			entry = target.getMatchingTrigger(T.killed, TEF_PROCESSED_EFFECTS);
			perRound = false;
			break;
		case P.COND_TIMEOFDAY: // BGEE: Night Club
			if (actor !== target) break;
			// FXOpcodes.cpp:6619–6624 — `parameters->int0Parameter = fx->IsVariable;
			// GameScript::TimeOfDay(nullptr, parameters)`: the band law reads only that word
			// (Triggers.cpp:3975–3991). Calling it directly replaces a synthesised
			// "TimeOfDay(N)" string re-parsed through the install's trigger.ids (W17-S4-11).
			condition = ctx.timeOfDay ? Boolean(ctx.timeOfDay(fx.IsVariable)) : false;
			break;
		case P.COND_NEARX: // PersonalSpaceDistance([ANYONE], 'Extra')
			nearest = getNearestOf(map, target, ORIGIN_SEES_ENEMY, ctx.hasFeature);
			condition = Boolean(nearest) && withinPersonalRange(nearest, target, fx.IsVariable);
			break;
		case P.COND_STATECHECK: // StateCheck(Myself, 'Extra')
			condition = (target.getStat(IE.IE_STATE_ID) & fx.IsVariable) > 0;
			break;
		case P.COND_DIED_ME: // Die()
			condition = Boolean(target.getMatchingTrigger(T.die, TEF_PROCESSED_EFFECTS));
			perRound = false;
			break;
		case P.COND_DIED_ANY: // Died([ANYONE])
			condition = Boolean(ctx.evaluateString?.(target, "Died([ANYONE])"));
			perRound = false;
			break;
		case P.COND_TURNEDBY: // TurnedBy([ANYONE])
			condition = Boolean(target.getMatchingTrigger(T.turnedby, TEF_PROCESSED_EFFECTS));
			perRound = false;
			break;
		case P.COND_HP_LT: // HPLT(Myself, 'Extra')
			condition = hp < fx.IsVariable;
			break;
		case P.COND_HP_PERCENT_LT: // HPPercentLT(Myself, 'Extra')
			// FXOpcodes.cpp:6655 — `IsVariable * GetStat(MAXHITPOINTS) / 100` is an unsigned
			// product: it wraps at 2^32 before the division (SP33-3).
			condition = hp < Math.trunc((Math.imul(fx.IsVariable, maxhp) >>> 0) / 100);
			break;
		case P.COND_SPELLSTATE: // CheckSpellState(Myself, 'Extra')
			condition = target.hasSpellState(fx.IsVariable);
			break;
		default:
			condition = false;
	}
	const roundSize = ctx.time?.round_size ?? 0;
	const gameTime = coreGameTime(ctx);
	if (perRound) {
		// a 4xxx trigger, only checked every round (against AdjustedTicks, as the original)
		if (owner.Type !== ScriptableType.ST_ACTOR) {
			if (roundSize && owner.AdjustedTicks % roundSize) condition = false;
		} else if (roundSize && owner.Ticks % owner.getAdjustedTime(roundSize)) {
			condition = false;
		}
		fx.Parameter4 = 0;
		fx.Parameter5 = 0;
	} else {
		// a normal trigger gets a single opportunity every frame
		condition = entry !== null && entry !== undefined;
		// don't apply once per tick to the same target (two fire-shielded mages)
		const halfSecond = Math.trunc(ticksPerSecond(ctx) / 2);
		if (entry && actor.getGlobalID() === fx.Parameter4 && gameTime - fx.Parameter5 < halfSecond) {
			condition = false;
			fx.Parameter4 = 0;
			fx.Parameter5 = 0;
		}
	}
	if (condition) {
		// save the current spell ref, so the rest of its effects apply afterwards (surges)
		const oldSpellResRef = owner.SpellResRef;
		for (const ref of [fx.Resource, fx.Resource2, fx.Resource3, fx.Resource4]) {
			if (!ref) continue;
			// at least fire shields also have a range check
			if (fx.Parameter2 === P.COND_GOTHIT) {
				const dist = getSpellDistance(ref, target, actor.Pos, ctx.gameData);
				if (!dist || !withinPersonalRange(target, actor, dist)) {
					ctx.displayConstantStringName?.(HCStrings.ContingencyFail, GUIColors.RED, target);
					continue;
				}
			}
			// no casting animation, no deplete, instant, no interrupt
			owner.directlyCastSpell(actor, ref, fx.Power, true, false);
			// a marker, so two fire-shielded mages don't almost instantly kill each other
			fx.Parameter4 = actor.getGlobalID();
			fx.Parameter5 = gameTime;
		}
		owner.setSpellResRef(oldSpellResRef);
		// contingencies only run once: remove ourselves
		if (fx.Parameter3) return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.APPLIED;
}

// fx_generate_wish (op 0x137, FXOpcodes.cpp:8001–8033) — pick a wishcode.2da row whose
// [min, max] range holds the target's WIS (or Parameter2 stat), scanning down from a
// random row, and apply its spell. The unsigned index wrap is kept: once the scan passes
// row 0 it checks the last row and then ends one row further down.
function fxGenerateWish(owner, target, fx, ctx) {
	if (!fx.Parameter2) fx.Parameter2 = IE.IE_WIS;
	const stat = target.getSafeStat(fx.Parameter2);
	if (!fx.Resource) fx.Resource = "wishcode";
	const tm = ctx.gameData?.loadTable?.(fx.Resource);
	if (!tm) return FX_RESULT.NOT_APPLIED;
	const max = tm.getRowCount();
	const tmp = RAND(1, max);
	let i = tmp;
	let pass = true;
	// bound: i walks back over the rows at most once — the -1 wrap clears `pass`.
	for (;;) {
		i--; // -1 stands for TableMgr::npos
		if (i === tmp || !pass) break;
		if (i === -1) {
			pass = false;
			i = max - 1;
		}
		const statMin = Number.parseInt(tm.queryField(i, 1), 10);
		const statMax = Number.parseInt(tm.queryField(i, 2), 10);
		if (stat >= statMin && stat <= statMax) break;
	}
	ctx.applySpell?.(tm.queryField(i, 0), target, owner, fx.Power);
	return FX_RESULT.NOT_APPLIED;
}

// fx_immune_to_weapon (op 0x78 "Protection:Weapons", FXOpcodes.cpp:3937) — the
// enchantment/magical/silver/twohanded/cursed/cold-iron immunity mask/value.
function fxImmuneToWeapon(_o, _target, fx) {
	if (!fx.FirstApply) return FX_RESULT.APPLIED;
	let level = -1;
	let mask = 0;
	let value = 0;
	switch (fx.Parameter2) {
		case 0: // enchantment level
			level = fx.Parameter1;
			break;
		case 1: // all magical weapons
			value = IE_INV_ITEM.MAGICAL;
			mask = IE_INV_ITEM.MAGICAL;
			break;
		case 2: // all nonmagical weapons
			mask = IE_INV_ITEM.MAGICAL;
			break;
		case 3: // all silver weapons
			value = IE_INV_ITEM.SILVER;
			mask = IE_INV_ITEM.SILVER;
			break;
		case 4: // all non silver weapons
			mask = IE_INV_ITEM.SILVER;
			break;
		case 5:
			value = IE_INV_ITEM.SILVER;
			mask = IE_INV_ITEM.SILVER;
			level = 0;
			break;
		case 6: // all twohanded
			value = IE_INV_ITEM.TWOHANDED;
			mask = IE_INV_ITEM.TWOHANDED;
			break;
		case 7: // all not twohanded
			mask = IE_INV_ITEM.TWOHANDED;
			break;
		case 8: // all cursed
			value = IE_INV_ITEM.CURSED;
			mask = IE_INV_ITEM.CURSED;
			break;
		case 9: // all non-cursed
			mask = IE_INV_ITEM.CURSED;
			break;
		case 10: // all cold-iron
			value = IE_INV_ITEM.COLDIRON;
			mask = IE_INV_ITEM.COLDIRON;
			break;
		case 11: // all non cold-iron
			mask = IE_INV_ITEM.COLDIRON;
			break;
		case 12:
			mask = fx.Parameter1;
			value = fx.Parameter1;
			break;
		case 13:
			value = fx.Parameter1;
			break;
	}
	fx.Parameter1 = level; // putting the corrected value back
	fx.Parameter3 = mask;
	fx.Parameter4 = value;
	return FX_RESULT.APPLIED;
}

// fx_visual_animation_effect (op 0x79, FXOpcodes.cpp:3999) — doesn't work in any
// original engine version.
function fxVisualAnimationEffect() {
	return FX_RESULT.NOT_APPLIED;
}

// fx_disable_spellcasting (op 0x91, FXOpcodes.cpp:4727) — the iwd2/bg2 casting
// disable bitfields.
const DSC_BITS_IWD2 = [1, 14, 6, 2, 4, 8, 16];
const DSC_BITS_BG2 = [1, 4, 2, 8, 16, 14, 6];
/** fxDisableSpellcasting (FXOpcodes.cpp:4727–4765). */
function fxDisableSpellcasting(_o, target, fx, ctx) {
	const book = target.spellbook ?? target.services.spellbook;
	const mageBooks =
		(1 << IE_IWD2_SPELL_BARD) | (1 << IE_IWD2_SPELL_SORCERER) | (1 << IE_IWD2_SPELL_WIZARD);
	let displayWarning = false;
	const tmp = fx.Parameter2 + 1;
	if (book.isIWDSpellBook()) {
		const bookMask = target.getBookMask?.() ?? 0;
		if (fx.Parameter2 <= 2 && bookMask & mageBooks) displayWarning = true;
		if (tmp < 7) STAT_BIT_OR(target, IE.IE_CASTING, DSC_BITS_IWD2[tmp]);
	} else {
		// bg2
		if (fx.Parameter2 === 0 && book.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 0))
			displayWarning = true;
		if (tmp < 7) STAT_BIT_OR(target, IE.IE_CASTING, DSC_BITS_BG2[tmp]);
	}
	if (fx.FirstApply && target.getStat(IE.IE_EA) < IE.EA_CONTROLLABLE) {
		if (displayWarning)
			ctx.displayConstantStringName?.(HCStrings.DisabledMageSpells, GUIColors.RED, target);
		ctx.setEventFlag?.(8 /* EF_ACTION */);
	}
	return FX_RESULT.APPLIED;
}

// fx_create_contingency (op 0xea, FXOpcodes.cpp:6756) — cutscene veto, dupe
// guard, then the contingency-creation GUI event.
function fxCreateContingency(_o, target, fx, ctx) {
	if (ctx.inCutSceneMode()) return FX_RESULT.NOT_APPLIED;
	if (target.fxqueue.hasEffectWithSource("CastSpellOnCondition", fx.SourceRef)) {
		ctx.displayConstantStringName?.(HCStrings.ContingencyDupe, GUIColors.WHITE, target);
		return FX_RESULT.NOT_APPLIED;
	}
	if (target.InParty) {
		ctx.setDictionary?.({ P0: target.InParty, P1: fx.Parameter1, P2: fx.Parameter2 });
		ctx.setEventFlag?.(32 /* EF_SEQUENCER */);
		// the spell won't be normally cast, but applied
		target.objects.LastSpellOnMe = resolveSpellNumber(fx.SourceRef);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_spelltrap (op 0x103 "Spelltrap", FXOpcodes.cpp:7256) — the spell-trap
// overlay; absorbs spells down to zero.
function fxSpelltrap(_o, target, fx) {
	if (fx.Parameter3) {
		target.restoreSpellLevel?.(fx.Parameter3, 0);
		fx.Parameter3 = 0;
	}
	if (fx.Parameter1 <= 0 || target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	target.setOverlay(OV.OV_SPELLTRAP);
	target.addPortraitIcon(PI.SPELLTRAP);
	return FX_RESULT.APPLIED;
}

// fx_animation_id_modifier (op 0x35, FXOpcodes.cpp:2537) — non-permanent /
// remove / permanent animation-id change.
function fxAnimationId(_o, target, fx, ctx) {
	switch (fx.Parameter2) {
		default:
		case 0: // non permanent animation change
			STAT_SET_PCF(target, IE.IE_ANIMATION_ID, fx.Parameter1);
			return FX_RESULT.APPLIED;
		case 1: // remove any non permanent change
			target.fxqueue.removeAllEffects(ctx.resolveEffect("AnimationIDModifier"));
			return FX_RESULT.NOT_APPLIED;
		case 2: // permanent animation id change (also removes previous changes)
			if (fx.Parameter1) target.setBase(IE.IE_ANIMATION_ID, fx.Parameter1);
			else target.setBase(IE.IE_AVATARREMOVAL, 1); // avoid crashing
			target.fxqueue.removeAllEffects(ctx.resolveEffect("AnimationIDModifier"));
			return FX_RESULT.NOT_APPLIED;
	}
}

// fx_damage_animation (op 0x9a, FXOpcodes.cpp:5260) — Parameter1 is a gemrb
// extension; Parameter2's high byte affects critical damage animations (PST).
function fxDamageAnimation(_o, target, fx) {
	target.playDamageAnimation?.(fx.Parameter2, !fx.Parameter1);
	return FX_RESULT.NOT_APPLIED;
}

// GetFamiliar (FXOpcodes.cpp:5630–5686): create the familiar as EA_FAMILIAR next to the
// effect point, make it an NPC, give it FamiliarBond (half its HP), the FamiliarMarker
// (2 on ToB) and the summoner +half-HP max-HP bonus, and play Resource2 once.
function getFamiliar(owner, target, fx, resource, ctx) {
	const fam = ctx.gameData?.getCreature?.(resource);
	if (!fam) return null;
	fam.setBase(IE.IE_EA, IE.EA_FAMILIAR);
	// when upgrading, the script needn't trigger again
	if (owner) fam.objects.LastSummoner = owner.getGlobalID();
	const map = target.getCurrentArea();
	if (!map) return null;
	map.addActor(fam, true);
	fam.setPosition(fx.Pos, true);
	fam.refreshEffects();
	// make the familiar an NPC (MoveGlobal needs this)
	const game = ctx.game ?? target.getCurrentArea()?.game;
	game?.addNPC(fam);
	const half = Math.trunc(fam.getBase(IE.IE_HITPOINTS) / 2);
	const q = target.fxqueue;
	const apply = (ref, p1, p2, who) => {
		const newfx = q.createEffect({ name: ref, opcode: -1 }, p1, p2, FX_DURATION.INSTANT_PERMANENT);
		if (newfx) ctx.applyEffect?.(newfx, who, who);
	};
	apply("FamiliarBond", half, 0, fam);
	// the familiar marker needs to be set to 2 in case of ToB
	apply("FamiliarMarker", game?.expansion === 5 /* GAME_TOB */ ? 2 : 0, 0, fam);
	// max-HP bonus of half the familiar's hp (none again on an upgrade: an original bug)
	if (owner) apply("MaximumHPModifier", half, MOD_TYPE.ADDITIVE, owner);
	if (fx.Resource2) {
		const vvc = ctx.gameData?.getScriptedAnimation?.(fx.Resource2, false);
		if (vvc) {
			// the final position of the familiar, not the original target point
			vvc.setPos(fam.Pos);
			vvc.playOnce();
			map.addVVCell(vvc);
		}
	}
	return fam;
}

// fx_find_familiar (op 0xc0, FXOpcodes.cpp:5692) — the alignment-based familiar
// lookup; the GetFamiliar summon rides a seam.
function fxFindFamiliar(owner, target, fx, ctx) {
	if (!target || !owner) return FX_RESULT.NOT_APPLIED;
	if (!target.getCurrentArea()) return FX_RESULT.APPLIED; // delay until area
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (game?.familiarBlock) {
		ctx.displayConstantStringName?.(HCStrings.FamiliarBlock, GUIColors.RED, target);
		return FX_RESULT.NOT_APPLIED;
	}
	// the protagonist is ALWAYS in the first slot
	if (game?.protagonistMode !== 2 /* Team */ && game?.getPC(0, false) !== target) {
		ctx.displayConstantStringName?.(HCStrings.FamiliarProtagonistOnly, GUIColors.RED, target);
		return FX_RESULT.NOT_APPLIED;
	}
	if (fx.Parameter2 !== 2) {
		let alignment;
		if (fx.Parameter2 === 1) {
			alignment = fx.Parameter1;
		} else {
			alignment = target.getStat(IE.IE_ALIGNMENT);
			alignment = ((alignment & IE.AL_LC_MASK) >> 4) * 3 + (alignment & IE.AL_GE_MASK) - 4;
		}
		if (alignment > 8) return FX_RESULT.NOT_APPLIED;
		const base = game?.getFamiliar?.(alignment) ?? "";
		// ToB familiars: appending 25 breaks the quasit/fairy dragon/dust mephit
		fx.Resource = game?.expansion === 5 /* GAME_TOB */ ? `${base.slice(0, 6)}25` : base;
		fx.Parameter2 = 2;
	}
	getFamiliar(owner, target, fx, fx.Resource, ctx);
	return FX_RESULT.NOT_APPLIED;
}

// fx_familiar_marker (op 0xc4, FXOpcodes.cpp:5789) — the ToB familiar upgrade +
// the familiar block/owner bookkeeping.
function fxFamiliarMarker(_o, target, fx, ctx) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	// upgrade familiar to ToB version
	if (fx.Parameter1 !== 2 && game?.expansion === 5 /* GAME_TOB */) {
		const resource = `${target.getScriptName().slice(0, 6)}25`;
		fx.Parameter1 = 2; // trigger the upgrade only once
		const fam = getFamiliar(null, target, fx, resource, ctx);
		if (fam) {
			target.destroySelf?.();
			return FX_RESULT.NOT_APPLIED;
		}
	}
	if (!target.stateGet(IE.STATE_NOSAVE)) {
		if (game) game.familiarBlock = true;
		if (fx.FirstApply) {
			const master = ctx.getCasterObject ? ctx.getCasterObject(fx) : null;
			if (master?.InParty && game) game.FamiliarOwner = master.InParty - 1;
		}
		return FX_RESULT.APPLIED;
	}
	if (game) game.familiarBlock = false;
	return FX_RESULT.NOT_APPLIED;
}

// fx_set_area_effect (op 0xfc "SetTrap", FXOpcodes.cpp:7095–7148) — a thief's snare:
// the saved-trap limit and under-attack guards, the set-traps roll (failure may spring the
// "F" spell on the setter), then the trap is cast at the point.
function fxSetTrap(owner, target, fx, ctx) {
	const map = target.getCurrentArea();
	if (!map || !owner) return FX_RESULT.NOT_APPLIED;
	// check if the new trap count is cheesy (only saved traps count)
	if (map.getTrapCount() + 1 > (ctx.gameData?.getTrapLimit?.(owner) ?? 0)) {
		ctx.displayConstantStringName?.(HCStrings.NoMoreTraps, GUIColors.WHITE, target);
		return FX_RESULT.NOT_APPLIED;
	}
	// check if we are under attack
	if (getNearestEnemyOf(map, target, ORIGIN_SEES_ENEMY | ENEMY_SEES_ORIGIN, ctx.hasFeature)) {
		ctx.displayConstantStringName?.(HCStrings.MayNotSetTrap, GUIColors.WHITE, target);
		return FX_RESULT.NOT_APPLIED;
	}
	let skill = 0;
	let roll = 0;
	let level = 0;
	if (owner.Type === ScriptableType.ST_ACTOR) {
		skill = owner.getStat(IE.IE_SETTRAPS);
		roll = Math.min(100, Math.max(1, target.luckyRoll(1, 100, 0, LR.NEGATIVE)));
		// bg2 hla traps were hardcoded to never fail
		if (fx.Resource.toUpperCase().startsWith("SPCL9")) roll = 0;
		// assuming a functioning thief, but allowing modded exceptions
		level = owner.getThiefLevel() || owner.getXPLevel(false);
	}
	if (roll > skill) {
		ctx.displayConstantStringName?.(HCStrings.SnareFailed, GUIColors.WHITE, target);
		if (target.luckyRoll(1, 100, 0) < 25) {
			ctx.applySpell?.(`${fx.Resource.slice(0, 7)}F`, target, owner, fx.Power);
		}
		return FX_RESULT.NOT_APPLIED;
	}
	ctx.displayConstantStringName?.(HCStrings.SnareSucceed, GUIColors.WHITE, target);
	target.verbalConstant(72 /* Verbal::TrapSet */);
	// save the current spell ref, so the rest of its effects can be applied afterwards
	const oldSpellResRef = owner.SpellResRef;
	owner.directlyCastSpellPoint(fx.Pos, fx.Resource, level, true, false);
	owner.setSpellResRef(oldSpellResRef);
	return FX_RESULT.NOT_APPLIED;
}

// fx_alter_animation (op 0x153, FXOpcodes.cpp:8603–8635) — every area animation named
// with the Resource prefix (within IsVariable of the point on the EE opcode) gets a spell
// hit projectile and its sequence bits changed by the Parameter1 BitOp, then restarts.
function fxAlterAnimation(owner, _target, fx, ctx) {
	const map = owner.getCurrentArea();
	if (!map) return FX_RESULT.NOT_APPLIED;
	const prefix = fx.Resource.toUpperCase();
	for (const an of map.animations ?? []) {
		// only animations with 8 letters could be used: iwd uses 8 letters
		if (!an.Name.toUpperCase().startsWith(prefix)) continue;
		if (fx.Opcode === 0x153 && (!fx.IsVariable || distance(fx.Pos, an.Pos) > fx.IsVariable))
			continue;
		// play the spell hit animation
		const pro = ctx.getProjectileByIndex?.(fx.Parameter2);
		if (pro) {
			pro.setCaster(fx.CasterID, fx.CasterLevel);
			map.addProjectile(pro, an.Pos, an.Pos);
		}
		// 0->4, 1->5, 2->6, 3->7 and back, by the standard modifier codeset
		const value = fx.Parameter1 >>> 16;
		an.sequence = setBits(an.sequence, value, fx.Parameter1 & 0xffff) ?? an.sequence;
		an.frame = 0;
		an.animation = [];
		an.initAnimation();
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_cutscene2 (op 0x12a "CutScene2", FXOpcodes.cpp:350, :7802–7850) — store the party's locations (1: the
// saved locations, 2: none, else the plane locations), enter cutscene mode and run the
// cut250a (or Resource) script's blocks.
function fxCutScene2(_o, _target, fx, ctx) {
	if (ctx.inCutSceneMode()) return FX_RESULT.NOT_APPLIED;
	const game = ctx.game;
	if (!game) return FX_RESULT.NOT_APPLIED;
	const store = (clear, entry) => {
		clear();
		for (let i = 0; i < game.getPartySize(false); i++) {
			const act = game.getPC(i, false);
			const gle = entry(i);
			if (act && gle) {
				gle.x = act.Pos.x;
				gle.y = act.Pos.y;
				gle.area = act.AreaName;
			}
		}
	};
	switch (fx.Parameter1) {
		case 1: // simple party locations
			store(
				() => game.clearSavedLocations(),
				(i) => game.getSavedLocationEntry(i),
			);
			break;
		case 2: // no store
			break;
		default: // original plane locations
			store(
				() => game.clearPlaneLocations(),
				(i) => game.getPlaneLocationEntry(i),
			);
	}
	ctx.setCutSceneMode?.(true);
	// GemRB enhancement: allow a custom resource
	ctx.runScript?.(fx.Parameter2 ? fx.Resource : "cut250a");
	return FX_RESULT.NOT_APPLIED;
}

// fx_item_usability (op 0x13f, FXOpcodes.cpp:8194) — the TobEx/EE actor-name /
// scripting-name / IDS usability check; Power 0 blocks, Power 1 restricts.
function fxItemUsability(_o, target, fx, ctx) {
	const value = fx.Parameter1;
	const type = fx.Parameter2;
	let match = false;
	if (type === 10) {
		// actor name
		if (value === 0xffffffff) match = target.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE;
		else match = target.getLongName() === ctx.getString?.(value);
	} else if (type === 11) {
		// actor scripting name
		if (!fx.Resource) match = target.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE;
		else match = variableEquals(fx.Resource, target.getScriptName());
	} else {
		match = matchIds(target, type, value, ctx);
	}
	// Power 0: matching creatures cannot use; Power 1: restrict to matching
	if (match && fx.Power === 0) fx.Parameter3 = 1;
	else if (!match && fx.Power === 1) fx.Parameter3 = 1;
	return FX_RESULT.APPLIED;
}

// fx_modal_movement_check (op 0x16b "ModalStateCheck", FXOpcodes.cpp:8678) —
// queried elsewhere; any real modal state is eligible when IsVariable is None.
function fxModalStateCheck(_o, target, fx) {
	const state = fx.IsVariable;
	if (target.Modal.State === Modal.None) return FX_RESULT.NOT_APPLIED;
	if (state === Modal.None) return FX_RESULT.APPLIED;
	if (state !== target.Modal.State) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED;
}

// fx_find_traps (op 0x96, FXOpcodes.cpp:4867–4958) — reveal trapped doors/containers/
// triggers + secret doors + dispel illusions within half the visual range.
function fxFindTraps(_o, target, fx, ctx) {
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	const id = target.getGlobalID();
	const range = Math.trunc((target.getVisualRange?.() ?? 0) / 2);
	let skill;
	let diSkill = 9999;
	let detecttraps = true;
	switch (fx.Parameter2) {
		case 1: // find traps
			if (ctx.hasFeature(GFFlags.RULES_3ED)) {
				skill = target.getSkill?.(IE.IE_SEARCH) ?? target.getStat(IE.IE_SEARCH);
				diSkill = (skill * 7) >>> 0; // FXOpcodes.cpp:4874,4882
			} else {
				skill = target.getStat(IE.IE_TRAPS);
				diSkill = target.getStat(IE.IE_DETECTILLUSIONS) >>> 0;
			}
			break;
		case 3: // detect secret doors
			skill =
				target.luckyRoll(1, 100, 0, 0) + (ctx.gameData?.resolveStatBonus(target, "dstable") ?? 0);
			detecttraps = false;
			break;
		case 2: // automatic secret door detection
			detecttraps = false;
			skill = 256;
			break;
		default: // automatic find traps
			skill = 256;
			break;
	}
	// Door.cpp:283 and Highlightable.cpp:215 accept signed detection skill.
	const detectionSkill = skill | 0;
	// doors: secret detection + trap notice
	const tm = map.tileMap;
	for (const door of tm?.getDoors() ?? []) {
		if (!withinRange(target, door.Pos, range)) continue;
		door.tryDetectSecret(detectionSkill, id);
		// when was the door trap noticed
		if (detecttraps && door.visible()) door.detectTrap(detectionSkill, id);
	}
	// detect illusions?
	if (diSkill !== 9999) {
		const diRange = Math.min(15, range); // in case we were blinded; value a guess
		const flags = GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_ALLY | GA.NO_SELF;
		const neighbours = map.getAllActorsInRadius(target.Pos, flags, diRange, target);
		for (const neighbour of neighbours) {
			if (neighbour.getSafeStat(IE.IE_SEX) === IE.SEX_ILLUSION) {
				// project image etc. get destroyed
				neighbour.destroySelf?.();
				continue;
			}
			const check = neighbour.luckyRoll(1, 100, 0, LR.NEGATIVE) >>> 0; // FXOpcodes.cpp:4929
			if (diSkill < check) continue;
			// remove all illusion effects, not just invisibility
			neighbour.cureInvisibility();
			for (let level = 0; level < 9; level++) {
				// won't work in bg1, since the spells don't have their school set
				neighbour.fxqueue.removeLevelEffects(level, RL.MATCHSCHOOL, 5, neighbour);
			}
		}
	}
	if (!detecttraps) return FX_RESULT.NOT_APPLIED;
	// containers + trap regions
	for (const container of tm?.getContainers() ?? []) {
		if (withinRange(target, container.Pos, range)) container.detectTrap(detectionSkill, id);
	}
	for (const trap of tm?.getInfoPoints() ?? []) {
		if (withinRange(target, trap.Pos, range)) trap.detectTrap(detectionSkill, id);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_crash (op 0x104/0x138 + the unimplemented EE slots, FXOpcodes.cpp:7274) —
// the original crashes / these are unimplemented; a safe no-op.
function fxCrash() {
	return FX_RESULT.NOT_APPLIED;
}

/** fx_unknown (FXOpcodes.cpp:8702–8706) — verified, unit-tested (fxopcodes.test.js). */
function fxUnknown(_owner, _target, fx) {
	log(
		LogLevel.ERROR,
		"FXOpcodes",
		"fx_unknown({}): P1: {} P2: {} ResRef: {}",
		fx.Opcode,
		fx.Parameter1,
		fx.Parameter2,
		fx.Resource,
	);
	return FX_RESULT.NOT_APPLIED;
}

// MaybeTransformTo (FXOpcodes.cpp:3716) — an expiring create-item effect becomes
// a delayed remove-item effect inheriting the parameters.
function maybeTransformTo(fx, ref, ctx) {
	if ((fx.TimingMode & 0xff) === FX_DURATION.INSTANT_LIMITED) {
		fx.Opcode = ctx.resolveEffect(ref);
		fx.TimingMode = FX_DURATION.DELAY_PERMANENT;
		return FX_RESULT.APPLIED;
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_create_item_days (op 0xff, FXOpcodes.cpp:7174) — create with a day expiry.
function fxCreateItemDays(_o, target, fx, ctx) {
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	let receiver = target;
	if (target.getBase(IE.IE_EA) === IE.EA_FAMILIAR) receiver = game?.findPC(1);
	const expiry = fx.Duration - (game?.gameTime ?? 0);
	receiver.inventory.addSlotItemRes(
		fx.Resource,
		SLOT_ONLYINVENTORY,
		fx.Parameter1,
		fx.Parameter3,
		fx.Parameter4,
		expiry,
	);
	return FX_RESULT.NOT_APPLIED;
}

// fx_create_magic_item (op 0x6f, FXOpcodes.cpp:3728) — create in the magic slot;
// IWD blocks two-handed creation when the shield slot is filled.
function fxCreateMagicItem(_o, target, fx, ctx) {
	if (!fx.Parameter3) fx.Parameter3 = fx.Parameter1;
	if (!fx.Parameter4) fx.Parameter4 = fx.Parameter1;
	const slot = Inventory.getMagicSlot();
	target.inventory.setSlotItemRes(fx.Resource, slot, fx.Parameter1, fx.Parameter3, fx.Parameter4);
	if (!fx.Parameter2) {
		if (target.inventory.getItemFlag(slot) & IE_INV_ITEM.TWOHANDED) {
			if (!target.inventory.isSlotEmpty(target.inventory.getShieldSlot())) {
				target.inventory.removeItem(slot);
				ctx.displayConstantStringNameString?.(
					HCStrings.SpellFailed,
					GUIColors.WHITE,
					HCStrings.OffhandUsed,
					target,
				);
				return FX_RESULT.NOT_APPLIED;
			}
		}
	}
	// equip the weapon (don't add new effects if there are none — wild mage fix)
	const itm = ctx.gameData?.getItem?.(fx.Resource, true);
	if (!itm) return FX_RESULT.NOT_APPLIED;
	target.inventory.setEquippedSlot?.(
		slot - Inventory.getWeaponSlot(),
		0,
		itm.EquippingFeatureCount === 0,
	);
	ctx.gameData?.freeItem?.(itm, fx.Resource);
	return maybeTransformTo(fx, "Item:Remove", ctx);
}

// fx_create_item_in_slot (op 0x8f, FXOpcodes.cpp:4686).
// Port deviation (rule 25; CREATESLOT-1): upstream takes the slot from Parameter2 through QuerySlot, and the charges from
// Parameter1. All 47 uses in the three Enhanced Editions have the slot in Parameter1, as in SLOTS.IDS, and 0 in the other, and
// IESDP says so for every game. A troll that rises again lost its regeneration to the slot of the bare hand, and could be slain
// with any weapon. A thing to wear is put on as well: upstream only lays it into the slot, where it does nothing.
function fxCreateItemInSlot(_o, target, fx, ctx) {
	const slot = fx.Parameter1;
	target.inventory.killSlot?.(slot);
	target.inventory.setSlotItemRes(fx.Resource, slot, -1 /* the item's own charges */, 0, 0);
	const kept = maybeTransformTo(fx, "Item:Remove", ctx);
	// Putting it on applies the whole queue again, and this effect with it: it has to be over by then, or it never ends.
	if (kept === FX_RESULT.NOT_APPLIED) fx.TimingMode = FX_DURATION.JUST_EXPIRED;
	const worn = ctx.querySlotEffects?.(slot) ?? SLOT_EFFECT.NONE;
	if ([SLOT_EFFECT.ITEM, SLOT_EFFECT.LEFT, SLOT_EFFECT.HEAD].includes(worn))
		target.inventory.equipItem?.(slot);
	return kept;
}

// fx_create_inventory_item (op 0x7a, FXOpcodes.cpp:4007) — EE random choice of
// up to 3 resources; familiar items go to the protagonist.
function fxCreateInventoryItem(_o, target, fx, ctx) {
	const refs = [fx.Resource, fx.Resource2, fx.Resource3];
	let count = 1;
	if (fx.Resource2) count++;
	if (fx.Resource3) count++;
	const choice = Math.trunc(ctx.roll(1, count, 0)) - 1;
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	let receiver = target;
	if (target.getBase(IE.IE_EA) === IE.EA_FAMILIAR) receiver = game?.findPC(1);
	receiver.inventory.addSlotItemRes(
		refs[choice],
		SLOT_ONLYINVENTORY,
		fx.Parameter1,
		fx.Parameter3,
		fx.Parameter4,
	);
	const ret = maybeTransformTo(fx, "Item:RemoveInventory", ctx);
	if (ret === FX_RESULT.APPLIED) fx.Resource = refs[choice];
	return ret;
}

// fx_equip_item (op 0x71, FXOpcodes.cpp:3778) — equip by slot effect type.
function fxEquipItem(_o, target, fx, ctx) {
	const eff = ctx.querySlotEffects?.(fx.Parameter2) ?? 0;
	// SLOT_EFFECT_NONE (0) / SLOT_EFFECT_MELEE (4, Interface.h:226) → set the equipped
	// header; every other slot effect goes through EquipItem
	if (eff === SLOT_EFFECT.NONE || eff === SLOT_EFFECT.MELEE)
		target.inventory.setEquippedSlot?.(fx.Parameter2, fx.Parameter1);
	else target.inventory.equipItem?.(fx.Parameter2);
	target.reinitQuickSlots?.();
	return FX_RESULT.NOT_APPLIED;
}

// fx_remove_item (op 0x70, FXOpcodes.cpp:3758) — destroy the first item + sound.
function fxRemoveItem(_o, target, fx, ctx) {
	if (target.inventory.destroyItem(fx.Resource, 0, 1)) {
		target.reinitQuickSlots?.();
		// "EFF_M02" was hardcoded in the originals (DS_ITEM_GONE); the EEs added options
		// (FXOpcodes.cpp:3764–3771)
		const sound = [
			ctx.gameData?.defaultSounds?.[9 /* DS_ITEM_GONE, defsounds.h:26 */] || "EFF_M02",
			"AMB_D02B",
			fx.Resource2,
		][fx.Parameter1];
		// GemRB's three arms are `PlayDefaultSound(DS_ITEM_GONE, GUI)` and two
		// `Play(…, AudioPreset::ScreenAction, SFXChannel::GUI)` calls (:3765–3771), so the
		// seam gets the channel too — the GUI channel is what keeps the blip out of the
		// positional mix. An empty Resource2 (Parameter1 2 with no resref) plays nothing,
		// exactly like GemRB's Play("") resolves to silence.
		if (sound) ctx.playSound?.(sound, undefined, AudioPreset.SCREEN_ACTION, SFXChannel.GUI);
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_remove_inventory_item (op 0x7b, FXOpcodes.cpp:4030) — works on any item;
// selective destruction via Parameter2/Parameter1 bitfield (gemrb extension).
function fxRemoveInventoryItem(_o, target, fx) {
	target.inventory.destroyItem(fx.Resource, fx.Parameter2 ? fx.Parameter1 : 0, 0);
	return FX_RESULT.NOT_APPLIED;
}

// CopyPolymorphStats (FXOpcodes.cpp:4397–4416): the polystat stats of the new creature
// into the target's polymorph cache; the stance resets (some forms lack conjure anims).
function copyPolymorphStats(source, target, polystats) {
	for (let i = 0; i < polystats.length; i++) {
		target.polymorphCache.stats[i] = source.Modified[polystats[i]];
	}
	target.setStance(IE_ANI.AWAKE);
}

// fx_polymorph (op 0x87, FXOpcodes.cpp:4417–4480) — turn into the Resource creature: the
// polymorph cache (Actor.h:522) keeps only the polystat.2da stats of the last form.
function fxPolymorph(_o, target, fx, ctx) {
	if (!ctx.gameData?.exists?.(fx.Resource, 0x3f1 /* IE_CRE_CLASS_ID */)) {
		// kill all polymorph effects + destroy the magic item slot
		target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Polymorph"), fx.Parameter2);
		target.inventory.removeItem(Inventory.getMagicSlot());
		return FX_RESULT.NOT_APPLIED;
	}
	// kill all other polymorph effects
	if (fx.FirstApply) target.fxqueue.removeAllEffects(ctx.resolveEffect("Polymorph"));
	const polystats = ctx.gameData.getPolymorphStats?.() ?? [];
	let cached = true;
	if (!target.polymorphCache) {
		cached = false;
		// Actor.h:522 — `std::unique_ptr<PolymorphCache>`; the port owns the record
		// class (core/PolymorphCache.js), so the opcode allocates the class, not a
		// bare literal (w10 SCR-9: the class had no consumer).
		target.polymorphCache = new PolymorphCache();
	}
	if (!cached || fx.Resource.toUpperCase() !== target.polymorphCache.Resource.toUpperCase()) {
		const newCreature = ctx.gameData.getCreature?.(fx.Resource);
		// existence was already checked
		if (!newCreature) return FX_RESULT.NOT_APPLIED;
		target.polymorphCache.Resource = fx.Resource;
		copyPolymorphStats(newCreature, target, polystats);
	}
	const stats = target.polymorphCache.stats;
	// copy all polymorphed stats
	if (!fx.Parameter2) {
		STAT_SET(target, IE.IE_POLYMORPHED, 1);
		STAT_BIT_OR(target, IE.IE_CASTING, 6); // disable mage and cleric spells
		STAT_BIT_OR(target, IE.IE_DISABLEDBUTTON, (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5));
	}
	if (fx.Parameter2) {
		// copy only the animation ID (line 23 in polystat.2da)
		target.setStat(IE.IE_ANIMATION_ID, stats[23], 1);
	} else {
		for (let i = 0; i < polystats.length; i++) target.setStat(polystats[i], stats[i], 1);
	}
	return FX_RESULT.APPLIED;
}

// fx_puppet_master (op 0xec "ProjectImage", FXOpcodes.cpp:6861) — mislead /
// project image / simulacrum copies; CopySelf rides a seam.
function fxProjectImage(_o, target, fx, ctx) {
	const copy = ctx.copySelf?.(target, fx.Parameter2 === 1);
	if (!copy) return FX_RESULT.NOT_APPLIED;
	let newfx = target.fxqueue.createUnsummonEffect(fx);
	if (newfx) ctx.applyEffect?.(newfx, copy, copy);
	let puppetRef;
	switch (fx.Parameter2) {
		case 1: // mislead
			puppetRef = "mislead";
			copy.setBase(IE.IE_SEX, IE.SEX_ILLUSION);
			copy.setBase(IE.IE_MAXHITPOINTS, Math.trunc(copy.getBase(IE.IE_MAXHITPOINTS) / 2));
			// :6882–6886 — a mislead copy of a non-ally gets the "{:.7}m" class script
			if (copy.getBase(IE.IE_EA) !== IE.EA_ALLY) {
				const classScript = String(target.getScript(SCR.CLASS) ?? "").slice(0, 7) + "m";
				// :6884–6885 — `target->InParty != 0`: a party caster's copy loads the party AI
				// script (.BS, GameScript.cpp:1816–1818) that the AI toggle governs; anyone
				// else's loads the plain .BCS. (r2297: the port had the test inverted.)
				copy.setScript(classScript, SCR.CLASS, target.InParty !== 0);
			}
			break;
		case 2: // project image
			puppetRef = "projimg";
			copy.setBase(IE.IE_SEX, IE.SEX_ILLUSION);
			break;
		case 3: {
			// simulacrum: healable level drain at half the copy's level
			puppetRef = "simulacr";
			newfx = target.fxqueue.createEffect(
				ctx.resolveEffect("LevelDrainModifier"),
				Math.trunc(copy.getXPLevel(1) / 2),
				0,
				FX_DURATION.INSTANT_PERMANENT,
			);
			if (newfx) ctx.applyEffect?.(newfx, copy, copy);
			break;
		}
		default:
			puppetRef = fx.Resource;
			break;
	}
	if (puppetRef) ctx.applySpell?.(puppetRef, copy, copy, 0);
	copy.applyEffectCopy(fx, "PuppetMarker", copy, fx.CasterID, fx.Parameter2);
	return FX_RESULT.NOT_APPLIED;
}

// fx_static_charge (op 0x108/0x14d, FXOpcodes.cpp:8493) — a delayed charge that
// strikes a random seen enemy; the damage spell rides a seam.
function fxStaticCharge(owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN)) {
		ctx.displayConstantStringName?.(HCStrings.StaticDissipate, GUIColors.WHITE, target);
		return FX_RESULT.NOT_APPLIED;
	}
	let ret = FX_RESULT.APPLIED;
	if (fx.Parameter1 <= 1) {
		ret = FX_RESULT.NOT_APPLIED;
		if (fx.Parameter1 === 0) return ret; // prevent underflow
	}
	// ee level param and unhardcoded delay
	const level = Math.max(1, fx.Parameter2);
	const delay =
		fx.IsVariable * 10 || (ctx.time?.rounds_per_turn ?? 0) * (ctx.time?.round_size ?? 0);
	let spell = fx.Resource;
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	fx.TimingMode = FX_DURATION.DELAY_PERMANENT;
	fx.Duration = (game?.gameTime ?? 0) + delay;
	fx.Parameter1--;
	const map = target.getCurrentArea();
	if (!map) return FX_RESULT.APPLIED;
	// targeted on the caster: find a damage target manually
	const victim = map.getRandomEnemySeen(target);
	if (!victim) {
		ctx.displayConstantStringName?.(HCStrings.StaticDissipate, GUIColors.WHITE, target);
		return FX_RESULT.APPLIED;
	}
	victim.Modified[IE.IE_EXTSTATE_ID] |= IE.EXTSTATE_STATIC_CHARGE;
	// ee style
	if (fx.Opcode === 0x14d) {
		if (!spell) spell = `${fx.SourceRef.slice(0, 7)}B`;
		ctx.applySpell?.(spell, victim, owner, level);
		return ret;
	}
	// iwd2 style
	if (spell) {
		ctx.applySpell?.(spell, victim, owner, fx.Power);
		return ret;
	}
	// how style: DICE_ROLL(0) electricity damage
	victim.damage(
		ctx.roll(fx.DiceThrown, fx.DiceSides, 0),
		DAMAGE.DAMAGE_ELECTRICITY,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.SavingThrowType,
	);
	return ret;
}

// fx_wing_buffet (op 0xeb, FXOpcodes.cpp:6782) — push actors by the wing-buffet
// direction/strength; large creatures are immune.
const WING_BUFFET_COORDS = [
	[0, 12],
	[-4, 9],
	[-8, 6],
	[-12, 3],
	[-16, 0],
	[-12, -3],
	[-8, -6],
	[-4, -9],
	[0, -12],
	[4, -9],
	[8, -6],
	[12, -3],
	[16, 0],
	[12, 3],
	[8, 6],
	[4, 9],
];
/** fxWingBuffet (FXOpcodes.cpp:6782–6858). */
function fxWingBuffet(_o, target, fx, ctx) {
	// immunity by creature size, or the animation's AV_BUFFET_IMMUNITY flag
	const anims = target.getAnims();
	if (anims && (anims.getCircleSize() > 5 || anims.getFlags() & AV_BUFFET_IMMUNITY))
		return FX_RESULT.NOT_APPLIED;
	if (!target.getCurrentArea()) return FX_RESULT.APPLIED;
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (fx.FirstApply) {
		fx.Parameter4 = game?.gameTime ?? 0;
		return FX_RESULT.APPLIED;
	}
	const ticks = (game?.gameTime ?? 0) - fx.Parameter4;
	if (!ticks) return FX_RESULT.APPLIED;
	let dir;
	switch (fx.Parameter2) {
		default:
		case 2: // away
			dir = getOrient(fx.Source, target.Pos);
			break;
		case 4: // towards
			dir = getOrient(target.Pos, fx.Source);
			break;
		case 5: // fixed direction
			dir = clampToOrientation(fx.Parameter3);
			break;
		case 6: // own direction
			dir = target.getOrientation();
			break;
		case 7: // back away in own direction
			dir = reflectOrientation(target.getOrientation());
			break;
	}
	// FXOpcodes.cpp:6844–6845 — coords * (signed) Parameter1 * ticks are two nested `int`
	// products (each wraps), then `int / 16` / `/ 12` truncate toward zero (SP33-4).
	const newpos = {
		x:
			target.Pos.x +
			Math.trunc(Math.imul(Math.imul(WING_BUFFET_COORDS[dir][0], fx.Parameter1 | 0), ticks) / 16),
		y:
			target.Pos.y +
			Math.trunc(Math.imul(Math.imul(WING_BUFFET_COORDS[dir][1], fx.Parameter1 | 0), ticks) / 12),
	};
	if (newpos.x === target.Pos.x && newpos.y === target.Pos.y) return FX_RESULT.APPLIED;
	target.setPosition(newpos, true);
	fx.Parameter4 = game?.gameTime ?? 0;
	return FX_RESULT.APPLIED;
}

// fx_set_stun_state (op 0x2d) / fx_cure_stun_state (0x2e)
// power_word_stun_iwd2 (FXOpcodes.cpp:2389–2412) — HP-tiered stun duration, ported
// inline so the iwd2 Parameter2==2 branch is never a silent drop (FA-6).
function powerWordStunIwd2(target, fx, ctx) {
	const hp = target.getBase(IE.IE_HITPOINTS); // BASE_GET(IE_HITPOINTS)
	if (hp > 150) return FX_RESULT.NOT_APPLIED;
	let stuntime;
	if (hp > 100) stuntime = ctx.roll(1, 4, 0);
	else if (hp > 50) stuntime = ctx.roll(2, 4, 0);
	else stuntime = ctx.roll(4, 4, 0);
	fx.Parameter2 = 0;
	fx.TimingMode = FX_DURATION.ABSOLUTE;
	fx.Duration = stuntime * (ctx.time?.round_size ?? 0) + coreGameTime(ctx);
	target.stateSet(IE.STATE_STUNNED);
	target.setStat(IE.IE_HELD, 1, 0); // STAT_SET(IE_HELD, 1)
	target.addPortraitIcon(PI.STUN_IWD);
	return FX_RESULT.APPLIED;
}

function fxSetStun(_o, target, fx, ctx) {
	// the original engine skips this effect if the target is dead
	if (target.stateGet(IE.STATE_DEAD) || ctx.inCutSceneMode()) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED; // iwd ext
	if (eyeOfFortitude(target, ctx)) return FX_RESULT.ABORT;
	if (fx.Parameter2 === 2 && fx.FirstApply) {
		// power word stun (iwd2) — don't reroll the duration next time (FXOpcodes.cpp:2430–2435)
		return powerWordStunIwd2(target, fx, ctx);
	}
	target.stateSet(IE.STATE_STUNNED);
	target.addPortraitIcon(ctx.hasFeature(GFFlags.IWD2_SCRIPTNAME) ? PI.STUN_IWD : PI.STUN);
	if (fx.Parameter2 === 1) target.setSpellState(OpcodeParams.SS_AWAKE);
	return FX_RESULT.APPLIED;
}
/** fxCureStun (FXOpcodes.cpp:2449–2458). */
function fxCureStun(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_STUNNED);
	const q = target.fxqueue;
	q.removeAllEffects(ctx.resolveEffect("State:Stun"));
	q.removeAllEffects(ctx.resolveEffect("State:HoldNoIcon"));
	q.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.HELD);
	q.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.HOPELESS);
	return FX_RESULT.NOT_APPLIED;
}

// fx_set_feebleminded_state (op 0x4c) / fx_cure_feebleminded_state (0x4d)
/** fxSetFeeblemind (FXOpcodes.cpp:3138–3149). */
function fxSetFeeblemind(_o, target, _fx, ctx) {
	target.stateSet(IE.STATE_FEEBLE);
	target.setStat(IE.IE_INT, 3, 0); // STAT_SET(IE_INT, 3)
	if (ctx.hasFeature(GFFlags.ENHANCED_EFFECTS)) target.addPortraitIcon(PI.FEEBLEMIND);
	// always stored (FX_APPLIED): the portrait icon + int stat need curing
	return FX_RESULT.APPLIED;
}
/** fxCureFeeblemind (FXOpcodes.cpp:3153–3160). */
function fxCureFeeblemind(_o, target, _fx, ctx) {
	target.baseStateCure(IE.STATE_FEEBLE);
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Feeblemind"));
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.FEEBLEMIND);
	return FX_RESULT.NOT_APPLIED;
}

// fx_display_portrait_icon (op 0x8e) / fx_disable_portrait_icon (op 0xa9)
/** fxDisplayPortraitIcon (FXOpcodes.cpp:4670–4683). */
function fxDisplayPortraitIcon(_o, target, fx, ctx) {
	// Icon:Disable suppresses a matching icon
	if (!target.fxqueue.hasEffectWithParam(ctx.resolveEffect("Icon:Disable"), fx.Parameter2)) {
		target.addPortraitIcon(fx.Parameter2);
	}
	return FX_RESULT.APPLIED;
}
/** fxDisablePortraitIcon (FXOpcodes.cpp:5253–5257). */
function fxDisablePortraitIcon(_o, target, fx) {
	target.disablePortraitIcon(fx.Parameter2);
	return FX_RESULT.APPLIED;
}

/** GetSpecialHealAmount (FXOpcodes.cpp:1599–1614) — op 17's special heal types. */
function getSpecialHealAmount(type, caster) {
	if (!caster) return 0;
	switch (type) {
		case 3: // paladin's lay on hands, the amount is already calculated in a compatible way
			return caster.getSafeStat(IE.IE_LAYONHANDSAMOUNT);
		case 4: // monk wholeness of body (the spell isn't granted under level 7)
			return caster.getSafeStat(IE.IE_LEVELMONK) * 2;
		case 5: // lathander's renewal (the spell isn't granted to non-lathander clerics)
			return caster.getSafeStat(IE.IE_LEVELCLERIC) * 2;
		default:
			return 0;
	}
}

// fx_current_hp_modifier (op 0x11) — heal/damage. Resurrect (0x10000 bit),
// RemoveAllNonPermanentEffects (0x20000 bit), bloodrage block, then the
// additive/absolute/percent/special-heal NewBase on IE_HITPOINTS. FX_NOT_APPLIED.
function fxCurrentHpModifier(owner, target, fx, ctx) {
	if (fx.Parameter2 & 0x10000)
		resurrectCore(owner, target, fx, ctx); // Resurrect (FXOpcodes.cpp:949–961)
	// Port deviation (owner directive 2026-12-23, The Black Pits): a dead creature that cannot die for
	// good (opcode 295, SPBP001) comes back when a percentage heal fills it. Upstream heals the corpse.
	// Inferred from the shipped scene, not from a reference: OH8000.BCS counts dead members, and the
	// capture that follows needs Player1 alive to talk. The mass raise before it (SPPR729, cast by
	// OHBWING) reaches the caster's group only (IE_SPECIFIC 69, the party has 0), which leaves the
	// SPIN746 (percent, 100) that OHBCUT03 gives each member as the only thing that can revive them.
	else if (
		(fx.Parameter2 & 0xffff) === MOD_TYPE.PERCENT &&
		fx.Parameter1 >= 100 &&
		ctx.hasFeature(GFFlags.HAS_EE_EFFECTS) &&
		target.getStat(IE.IE_DISABLECHUNKING) &&
		target.stateGet(IE.STATE_DEAD)
	)
		resurrectCore(owner, target, fx, ctx);
	if (fx.Parameter2 & 0x20000) target.fxqueue.removeAllNonPermanentEffects();
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED;
	const type = fx.Parameter2 & 0xffff;
	switch (type) {
		case MOD_TYPE.ADDITIVE:
		case MOD_TYPE.ABSOLUTE:
			target.newBase(IE.IE_HITPOINTS, fx.Parameter1, type);
			break;
		case MOD_TYPE.PERCENT:
			target.newBase(
				IE.IE_HITPOINTS,
				Math.trunc((Math.imul(target.getSafeStat(IE.IE_MAXHITPOINTS), fx.Parameter1) >>> 0) / 100),
				MOD_TYPE.ABSOLUTE,
			);
			break;
		default: {
			// lay on hands / wholeness of body / lathander's renewal
			const amount = getSpecialHealAmount(type, ctx.getCasterObject(fx));
			target.newBase(IE.IE_HITPOINTS, amount, MOD_TYPE.ADDITIVE);
			break;
		}
	}
	return FX_RESULT.NOT_APPLIED;
}

// fx_maximum_hp_modifier (op 0x12, FXOpcodes.cpp:1652–1723). Types 0/3 add,
// 1/4 set, 2/5 multiply; 3/4/5 skip the current-HP bonus. The non-permanent
// add arms grant current HP once (IsVariable bit 0 latch).
function fxMaximumHpModifier(_o, target, fx) {
	if (
		target.stateGet(
			IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN | IE.STATE_ACID | IE.STATE_FLAME,
		)
	) {
		return FX_RESULT.NOT_APPLIED;
	}
	// FXOpcodes.cpp:1661 — BASE_GET is `target->BaseStats[IE_HITPOINTS]`, an
	// ieDword, so `<= 0` only matches exactly 0: a member lying below zero still
	// receives the maximum-HP change upstream (SIGN-5).
	if (target.getBase(IE.IE_HITPOINTS) >>> 0 <= 0) return FX_RESULT.NOT_APPLIED;
	const base = fx.TimingMode === FX_DURATION.INSTANT_PERMANENT;
	switch (fx.Parameter2) {
		case 0:
			if (base) {
				BASE_ADD(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
				BASE_ADD(target, IE.IE_HITPOINTS, fx.Parameter1);
			} else {
				STAT_ADD(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
				if (fx.FirstApply && !(fx.IsVariable & 1)) {
					BASE_ADD(target, IE.IE_HITPOINTS, fx.Parameter1);
					fx.IsVariable |= 1;
				}
			}
			break;
		case 3: // no current hp bonus
			if (base) BASE_ADD(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
			else STAT_ADD(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
			break;
		case 1: // with current hp bonus, but unimplemented in the original
		case 4:
			if (base) BASE_SET(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
			else STAT_SET(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
			// seems to be fine (testing with bg2 helm of balduran)
			if (fx.Parameter2 === 1 && fx.FirstApply && !(fx.IsVariable & 1)) {
				BASE_ADD(target, IE.IE_HITPOINTS, fx.Parameter1);
				fx.IsVariable |= 1;
			}
			break;
		case 2:
			if (base) {
				BASE_MUL(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
				BASE_MUL(target, IE.IE_HITPOINTS, fx.Parameter1);
			} else {
				target.newStat(
					IE.IE_MAXHITPOINTS,
					Math.trunc((Math.imul(target.getStat(IE.IE_MAXHITPOINTS), fx.Parameter1) >>> 0) / 100),
					MOD_TYPE.ABSOLUTE,
				);
				if (fx.FirstApply && !(fx.IsVariable & 1)) {
					// FXOpcodes.cpp:1709 — GetSafeStat is an ieDword and Parameter1 is an
					// ieDword, so the product wraps at 2^32 and /100 is unsigned (SP33-1).
					target.newBase(
						IE.IE_HITPOINTS,
						Math.trunc((Math.imul(target.getSafeStat(IE.IE_HITPOINTS), fx.Parameter1) >>> 0) / 100),
						MOD_TYPE.ABSOLUTE,
					);
					fx.IsVariable |= 1;
				}
			}
			break;
		case 5: // no current hp bonus
			if (base) BASE_MUL(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
			else STAT_MUL(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
			break;
		case MAX_HP_LARGEST: {
			// EE only (IESDP op 18; DRAIN-CAP-1): several may sit side by side and the largest
			// counts. A new one adds what it has beyond those already counted this refresh.
			const rivals = target.fxqueue.effects.filter(
				(other) => other !== fx && isLargestMode(other, fx.Opcode),
			);
			const most = Math.max(0, ...rivals.map((other) => other.Parameter1 | 0));
			const own = fx.Parameter1 | 0;
			if (fx.FirstApply) {
				if (own > most) STAT_ADD(target, IE.IE_MAXHITPOINTS, own - most);
			} else if (own > most || (own === most && firstOfEquals(target, fx))) {
				STAT_ADD(target, IE.IE_MAXHITPOINTS, own);
			}
			break;
		}
	}
	return FX_RESULT.PERMANENT;
}

// fx_hold_creature_no_icon (op 0x6d) — held without the portrait icon.
/** fxHoldCreatureNoIcon (FXOpcodes.cpp:5346–5368). */
function fxHoldCreatureNoIcon(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD) || ctx.inCutSceneMode()) return FX_RESULT.NOT_APPLIED;
	const matchIDS = matchIds(target, fx.Parameter2, fx.Parameter1, ctx);
	if (!matchIDS && !ctx.useAsLibrary) return FX_RESULT.NOT_APPLIED;
	if (!matchIDS && ctx.useAsLibrary) return FX_RESULT.APPLIED;
	target.setSpellState(OpcodeParams.SS_HELD);
	target.stateSet(IE.STATE_HELPLESS);
	target.setStat(IE.IE_HELD, 1, 0);
	return FX_RESULT.APPLIED;
}

// fx_hold_creature (op 0xaf / State:Hold, 0xb9 / State:Hold2) — with icon.
/** fxHoldCreature (FXOpcodes.cpp:5373–5395). */
function fxHoldCreature(_o, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	// iwd2 free action / blood rage / aegis disable this effect
	if (target.hasSpellState(OpcodeParams.SS_FREEACTION)) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_BLOODRAGE)) return FX_RESULT.NOT_APPLIED;
	if (target.hasSpellState(OpcodeParams.SS_AEGIS)) return FX_RESULT.NOT_APPLIED;
	if (!matchIds(target, fx.Parameter2, fx.Parameter1, ctx)) return FX_RESULT.NOT_APPLIED;
	target.setSpellState(OpcodeParams.SS_HELD);
	target.setStat(IE.IE_HELD, 1, 0);
	target.addPortraitIcon(PI.HELD);
	return FX_RESULT.APPLIED;
}

// fx_cure_hold_state (op 0xa2) — removes both hold effects + the HELD icon.
/** fxCureHold (FXOpcodes.cpp:5151–5159). */
function fxCureHold(_o, target, _fx, ctx) {
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:Hold"));
	target.fxqueue.removeAllEffects(ctx.resolveEffect("State:HoldNoIcon"));
	target.fxqueue.removeAllEffectsWithParam(ctx.resolveEffect("Icon:Display"), PI.HELD);
	return FX_RESULT.NOT_APPLIED;
}

/** FXOpcodes.cpp:1402–1412 — the gemrb Parameter3 hitter extension: HitBy trigger +
 * LastHitter; a non-actor caster logs ERROR and falls back to the target itself. */
export function applyHitterExtension(target, caster) {
	if (caster && caster.Type === ScriptableType.ST_ACTOR) {
		target.addTrigger?.(new TriggerEntry(TRIGGER.hitby, caster.getGlobalID()));
		target.objects.LastHitter = caster.getGlobalID();
	} else {
		log(
			LogLevel.ERROR,
			"Actor",
			"LastHitter (type {}) falling back to target: {}.",
			caster?.Type ?? -1,
			target.getName?.() ?? "",
		);
		target.objects.LastHitter = target.getGlobalID();
	}
}

// fx_damage (op 0x0c, FXOpcodes.cpp:1379–1420) — the damage entry. Parameter2
// packs the damage type in the high word and the mod type in the low 2 bits;
// modtype 3 means "save for half" which is too late to set here, so it is
// cleared (the save pass already halved Parameter1). The effect never sticks.
function fxDamage(_owner, target, fx, ctx) {
	const damagetype = (fx.Parameter2 >>> 16) & 0xffff;
	let modtype = fx.Parameter2 & 3;
	if (modtype === 3) modtype &= ~3;
	const caster = ctx.getCasterObject ? ctx.getCasterObject(fx) : null;
	const source = caster?.Type === ScriptableType.ST_ACTOR ? caster : null; // Scriptable::As<Actor>

	// FistOnly: waits for SLOT_FIST; while waiting, later opcodes don't evaluate
	if (
		fx.IsVariable & DamageFlags.FistOnly &&
		source?.inventory?.isSlotEmpty(Inventory.getFistSlot())
	) {
		return FX_RESULT.ABORT;
	}

	// gemrb extension: Parameter3 marks the hitter (LastHitter + HitBy trigger)
	if (fx.Parameter3 && ctx.addHitterTrigger) ctx.addHitterTrigger(target, caster);

	if (ctx.hasFeature(GFFlags.RULES_3ED) && target.getStat(IE.IE_MC_FLAGS) & IE.MC_INVULNERABLE) {
		log(LogLevel.DEBUG, "fx_damage", "Attacking invulnerable target, skipping!"); // FXOpcodes.cpp:1415
		return FX_RESULT.NOT_APPLIED;
	}

	const before = source ? source.getBase(IE.IE_HITPOINTS) | 0 : 0;
	const dealt = target.damage(
		fx.Parameter1,
		damagetype,
		caster,
		modtype,
		fx.IsVariable,
		fx.SavingThrowType,
		fx.IsVariable,
	);
	if (source && source !== target && dealt > 0) keepExtraHitPoints(source, fx, before, dealt, ctx);
	// this effect doesn't stick
	return FX_RESULT.NOT_APPLIED;
}

/** The maximum hit points mode of drained points: only the largest effect counts (IESDP op 18). */
const MAX_HP_LARGEST = 6;

/**
 * Port addition (rule 25; DRAIN-CAP-1): points drained beyond the drainer's normal maximum stay as
 * temporary extra hit points for the effect's duration. Upstream leaves them out ("TODO: drains
 * currently ignore desired non-cumulativeness", Actor.cpp:4554). IESDP, opcode 12 (BGEE): the maximum
 * only grows by what is left once the drainer is at full health; opcode 18 says how it is kept.
 * SPWI314 "temporary Hit Points last for 1 hour" carries 300, SPWI119 "after 1 turn" carries 60, and
 * the drains that "will not heal beyond the wielder's maximum" (SW2H16) carry no duration.
 */
function keepExtraHitPoints(drainer, fx, before, dealt, ctx) {
	const single = fx.IsVariable & DamageFlags.DrainFromTargetNC;
	if (!(single || fx.IsVariable & DamageFlags.DrainFromTarget)) return;
	if (!fx.Duration || !ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) return;
	const ref = { name: "MaximumHPModifier", opcode: -1 };
	const held = single ? largestExtra(drainer, ctx.resolveEffect(ref.name)) : 0;
	const normal = (drainer.getSafeStat(IE.IE_MAXHITPOINTS) | 0) - held;
	const extra = dealt - Math.max(0, normal - before);
	if (extra <= 0) return;
	const kind = single ? MAX_HP_LARGEST : MOD_TYPE.ADDITIVE;
	const bonus = drainer.fxqueue.createEffect(ref, extra, kind, FX_DURATION.INSTANT_LIMITED);
	if (!bonus) return;
	bonus.Duration = fx.Duration;
	bonus.IsVariable = 1; // the current points are written below
	for (const key of ["SourceRef", "SourceType", "SourceFlags", "PrimaryType", "SecondaryType"])
		bonus[key] = fx[key];
	bonus.Power = fx.Power;
	bonus.CasterLevel = fx.CasterLevel;
	bonus.CasterID = fx.CasterID;
	ctx.applyEffect(bonus, drainer, drainer);
	drainer.setBase(IE.IE_HITPOINTS, before + dealt); // clamps at the new maximum
}

const isLargestMode = (fx, opcode) =>
	fx.Opcode === opcode &&
	fx.Parameter2 === MAX_HP_LARGEST &&
	fx.TimingMode !== FX_DURATION.JUST_EXPIRED;

/** Of equally large effects the first in the queue stands for all of them. */
function firstOfEquals(target, fx) {
	return (
		target.fxqueue.effects.find(
			(other) => isLargestMode(other, fx.Opcode) && other.Parameter1 === fx.Parameter1,
		) === fx
	);
}

/** The extra maximum that drains already give this creature. */
function largestExtra(target, opcode) {
	let most = 0;
	for (const fx of target.fxqueue.effects)
		if (isLargestMode(fx, opcode)) most = Math.max(most, fx.Parameter1 | 0);
	return most;
}

/** MoveToArea (FXOpcodes.cpp:5520–5563). Parameter6 survives effect reload. */
function fxMoveToArea(_owner, target, fx, ctx) {
	const game = ctx.game ?? target.services.game ?? target.getCurrentArea()?.game;
	if (!game) return FX_RESULT.APPLIED;
	const destination = fx.Resource.toLowerCase();
	const arrived = game.currentArea.toLowerCase() === destination;
	if (fx.FirstApply && !fx.Parameter6) {
		fx.Parameter6 = 1;
		if (!arrived) {
			game.addNPC(target);
			target.getCurrentArea()?.removeActor(target);
			target.AreaName = fx.Resource;
			return FX_RESULT.APPLIED;
		}
	}
	if (!arrived) return FX_RESULT.APPLIED;
	const index = game.inStore(target);
	if (index >= 0) {
		game.delNPC(index);
		if (!target.InParty) target.setPersistent(-1);
	}
	if (fx.Pos.isZero() || fx.Pos.isInvalid()) fx.Pos = fx.Source;
	moveBetweenAreasCore(game, target, fx.Resource, fx.Pos, fx.Parameter2 | 0, true);
	return FX_RESULT.NOT_APPLIED;
}

/**
 * buildFxOpcodes(ctx) — the EffectDesc registration table for this batch.
 * ctx: the services of the handlers; `c` below lists them with what each is without a host.
 * Returns EffectDesc[] ready for OpcodeRegistry.registerOpcodes.
 */
export function buildFxOpcodes(ctx = {}) {
	const c = {
		hasFeature: () => false,
		roll: (d, _s, adj) => (adj | 0) + d,
		getSpellAbilityDie: () => 6,
		resolveEffect: () => -1,
		inCutSceneMode: () => false,
		useAsLibrary: false,
		getCasterObject: () => null,
		getResRefFrom2DA: (ref) => {
			log(
				LogLevel.ERROR,
				"FXOpcodes",
				"GetResRefFrom2DA '{}': no Interface delegate injected",
				ref,
			);
			return ["", "", ""];
		},
		addHitterTrigger: null,
		game: null,
		time: null,
		gameData: null,
		...ctx,
	};
	// wrap each handler to inject ctx as the 4th arg (dispatch calls 3)
	const wrap = (fn) => (owner, target, fx) => fn(owner, target, fx, c);
	const UNDO = EFFECT_FLAGS.SPECIAL_UNDO;

	return [
		// fx_protection_from_string (FXOpcodes.cpp:7366–7370).
		makeEffectDesc(
			"Protection:String",
			wrap((_o, _t, fx) => {
				// FXOpcodes.cpp:7366–7370 — the "protection from string" marker only
				fx.Parameter2 = 0;
				return FX_RESULT.APPLIED;
			}),
		),
		makeEffectDesc("MoveToArea", wrap(fxMoveToArea), EFFECT_FLAGS.REINIT_ON_LOAD),
		makeEffectDesc("ACVsDamageTypeModifier", wrap(fxAcVsDamageTypePerType), 0),
		makeEffectDesc("CharismaModifier", wrap(makeMainStatModifier(IE.IE_CHR, chrPre)), UNDO),
		makeEffectDesc("ConstitutionModifier", wrap(makeMainStatModifier(IE.IE_CON)), UNDO),
		makeEffectDesc("DexterityModifier", wrap(makeMainStatModifier(IE.IE_DEX, dexPre)), UNDO),
		makeEffectDesc("IntelligenceModifier", wrap(makeMainStatModifier(IE.IE_INT)), UNDO),
		makeEffectDesc("StrengthModifier", wrap(makeMainStatModifier(IE.IE_STR, strPre)), UNDO),
		makeEffectDesc("WisdomModifier", wrap(makeMainStatModifier(IE.IE_WIS)), UNDO),
		// fx_generic_effect (FXOpcodes.cpp) — handled elsewhere, just sticks
		makeEffectDesc(
			"ACVsCreatureType",
			wrap(() => {
				// FXOpcodes.cpp:3570–3574 — upstream's body is this one line: the effect just sticks
				return FX_RESULT.APPLIED;
			}),
			0,
		),
		// fx_protection_opcode (FXOpcodes.cpp) — IE_IMMUNITY |= IMM_OPCODE
		makeEffectDesc(
			"Protection:Opcode",
			wrap((_o, t) => {
				// FXOpcodes.cpp:3577–3581
				STAT_BIT_OR(t, IE.IE_IMMUNITY, IMM.OPCODE);
				return FX_RESULT.APPLIED;
			}),
			0,
		),
		// fx_protection_from_projectile (FXOpcodes.cpp:3329) — IE_IMMUNITY |= IMM_PROJECTILE
		makeEffectDesc(
			"Protection:Projectile",
			wrap((_o, t) => {
				// FXOpcodes.cpp:3329–3334
				STAT_BIT_OR(t, IE.IE_IMMUNITY, IMM.PROJECTILE);
				return FX_RESULT.APPLIED;
			}),
			0,
		),
		// fx_set_ai_script (FXOpcodes.cpp:3318) — SetScript(Resource, Parameter2).
		makeEffectDesc(
			"SetAIScript",
			wrap((_o, t, fx) => {
				// FXOpcodes.cpp:3318–3326
				// spin101 litany sics enemies at Morte but didn't set the field
				if (!fx.Resource && fx.SourceRef === "spin101") fx.Resource = fx.SourceRef;
				t.setScript(fx.Resource, fx.Parameter2);
				return FX_RESULT.NOT_APPLIED;
			}),
			0,
		),
		// fx_stealth_modifier (FXOpcodes.cpp:2698) — STAT_MOD(IE_STEALTH)
		makeEffectDesc(
			"StealthModifier",
			wrap((_o, t, fx) => {
				// FXOpcodes.cpp:2698–2704
				STAT_MOD(t, IE.IE_STEALTH, fx);
				return FX_RESULT.APPLIED;
			}),
			0,
		),
		// --- resistance family (elemental/physical: BASE_MOD/STAT_MOD + UNDO) ---
		makeEffectDesc("AcidResistanceModifier", wrap(makeBaseOrStatModifier(IE.IE_RESISTACID)), UNDO),
		makeEffectDesc("ColdResistanceModifier", wrap(makeBaseOrStatModifier(IE.IE_RESISTCOLD)), UNDO),
		makeEffectDesc(
			"ElectricityResistanceModifier",
			wrap(makeBaseOrStatModifier(IE.IE_RESISTELECTRICITY)),
			UNDO,
		),
		makeEffectDesc("FireResistanceModifier", wrap(makeBaseOrStatModifier(IE.IE_RESISTFIRE)), UNDO),
		makeEffectDesc(
			"MagicalFireResistanceModifier",
			wrap(makeBaseOrStatModifier(IE.IE_RESISTMAGICFIRE)),
			UNDO,
		),
		makeEffectDesc(
			"MagicalColdResistanceModifier",
			wrap(makeBaseOrStatModifier(IE.IE_RESISTMAGICCOLD)),
			UNDO,
		),
		makeEffectDesc(
			"SlashingResistanceModifier",
			wrap(makeBaseOrStatModifier(IE.IE_RESISTSLASHING)),
			UNDO,
		),
		makeEffectDesc(
			"CrushingResistanceModifier",
			wrap(makeBaseOrStatModifier(IE.IE_RESISTCRUSHING)),
			UNDO,
		),
		makeEffectDesc(
			"PiercingResistanceModifier",
			wrap(makeBaseOrStatModifier(IE.IE_RESISTPIERCING)),
			UNDO,
		),
		makeEffectDesc(
			"MissilesResistanceModifier",
			wrap(makeBaseOrStatModifier(IE.IE_RESISTMISSILE)),
			UNDO,
		),
		// --- the FX_APPLIED resistances (no saved base variant) ---
		makeEffectDesc("MagicDamageResistanceModifier", wrap(fxMagicDamageResistance), 0),
		makeEffectDesc("MagicResistanceModifier", wrap(fxMagicResistance), 0),
		makeEffectDesc("PoisonResistanceModifier", wrap(fxPoisonResistance), 0),
		// --- state setters / cures ---
		makeEffectDesc("State:Nondetection", wrap(fxSetNondetection), 0),
		makeEffectDesc("Cure:Nondetection", wrap(fxCureNondetection), 0),
		makeEffectDesc("State:Silenced", wrap(fxSetSilenced), 0),
		makeEffectDesc("Cure:Silence", wrap(fxCureSilenced), 0),
		makeEffectDesc("State:Deafness", wrap(fxSetDeaf), 0),
		makeEffectDesc("Cure:Deafness", wrap(fxCureDeaf), 0),
		makeEffectDesc("State:Infravision", wrap(fxSetInfravision), 0),
		makeEffectDesc("State:Confused", wrap(fxSetConfused), 0),
		makeEffectDesc("State:Slowed", wrap(fxSetSlowed), 0),
		makeEffectDesc("State:Diseased", wrap(fxSetDiseased), 0),
		makeEffectDesc("State:Poisoned", wrap(fxSetPoisoned), 0),
		makeEffectDesc("State:Hasted", wrap(fxSetHasted), 0),
		makeEffectDesc("State:Haste2", wrap(fxSetHasted), 0),
		makeEffectDesc("State:Regenerating", wrap(fxSetRegenerating), 0),
		makeEffectDesc("State:Blind", wrap(fxSetBlind), 0),
		makeEffectDesc("State:Invisible", wrap(fxSetInvisible), 0),
		makeEffectDesc("State:Sleep", wrap(fxSetUnconscious), 0),
		makeEffectDesc("AnimationStateChange", wrap(fxAnimationStance), 0),
		makeEffectDesc("Cure:Panic", wrap(fxCurePanic), 0),
		makeEffectDesc("Protection:School", wrap(fxProtectionSchool), 0),
		makeEffectDesc("Protection:SecondaryType", wrap(fxProtectionSecondaryType), 0),
		makeEffectDesc("Protection:Spell", wrap(fxResistSpell), 0),
		makeEffectDesc("Protection:SchoolDec", wrap(fxProtectionSchoolDec), 0),
		makeEffectDesc("Protection:SecondaryTypeDec", wrap(fxProtectionSecondaryTypeDec), 0),
		makeEffectDesc("Bounce:Opcode", wrap(fxBounceOpcode), 0),
		makeEffectDesc("Bounce:SpellLevel", wrap(fxBounceSpellLevel), 0),
		makeEffectDesc("Bounce:SpellLevelDec", wrap(fxBounceSpellLevelDec), 0),
		makeEffectDesc("Bounce:School", wrap(fxBounceSchool), 0),
		makeEffectDesc("Bounce:SecondaryType", wrap(fxBounceSecondaryType), 0),
		makeEffectDesc("Bounce:Spell", wrap(fxBounceSpell), 0),
		makeEffectDesc("Bounce:SpellDec", wrap(fxBounceSpellDec), 0),
		makeEffectDesc("Bounce:SchoolDec", wrap(fxBounceSchoolDec), 0),
		makeEffectDesc("Bounce:SecondaryTypeDec", wrap(fxBounceSecondaryTypeDec), 0),
		makeEffectDesc("Cure:LevelDrain", wrap(fxCureLevelDrain), 0),
		makeEffectDesc("LevelDrainModifier", wrap(fxLevelDrain), 0),
		makeEffectDesc("OffhandHitModifier", wrap(fxOffhandHit), 0),
		makeEffectDesc("RightHitModifier", wrap(fxRightHit), 0),
		makeEffectDesc("ToHitModifier", wrap(fxToHit), EFFECT_FLAGS.SPECIAL_UNDO),
		makeEffectDesc("MovementRateModifier", wrap(fxMovementRate), 0),
		makeEffectDesc("CastingSpeedModifier", wrap(fxCastingSpeed), 0),
		makeEffectDesc("MinimumHPModifier", wrap(fxMinimumHP), 0),
		makeEffectDesc("SetTrapsModifier", wrap(fxSetTraps), 0),
		makeEffectDesc("ToHitBonusModifier", wrap(fxToHitBonus), EFFECT_FLAGS.SPECIAL_UNDO),
		makeEffectDesc("RemoveCurse", wrap(fxRemoveCurse), 0),
		makeEffectDesc("MassRaiseDead", wrap(fxMassRaiseDead), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("Cure:Death", wrap(fxCureDead), EFFECT_FLAGS.TAMING),
		makeEffectDesc("Death", wrap(fxDeath), 0),
		makeEffectDesc("Death2", wrap(fxDeath), 0),
		makeEffectDesc("Death3", wrap(fxDeath), 0),
		makeEffectDesc("PowerWordKill", wrap(fxPowerWordKill), 0),
		makeEffectDesc("KillCreatureType", wrap(fxKillCreatureType), 0),
		makeEffectDesc("PowerWordSleep", wrap(fxPowerWordSleep), 0),
		makeEffectDesc("Alignment:Invert", wrap(fxAlignmentInvert), 0),
		makeEffectDesc("Alignment:Change", wrap(fxAlignmentChange), 0),
		makeEffectDesc("PowerWordStun", wrap(fxPowerWordStun), 0),
		makeEffectDesc("State:Charmed", wrap(fxSetCharmed), EFFECT_FLAGS.NO_LEVEL_CHECK),
		makeEffectDesc("ControlCreature", wrap(fxSetCharmed), 0),
		makeEffectDesc("State:Imprisonment", wrap(fxImprisonment), 0),
		makeEffectDesc("Cure:Imprisonment", wrap(fxFreedom), 0),
		makeEffectDesc("Maze", wrap(fxMaze), 0),
		makeEffectDesc("ACVsDamageTypeModifier2", wrap(fxAcVsDamageTypePerType), 0),
		makeEffectDesc("AvatarRemovalModifier", wrap(fxAvatarRemoval), 0),
		makeEffectDesc("Cure:Intoxication", wrap(fxCureIntoxication), 0),
		makeEffectDesc("Cure:Sanctuary", wrap(fxCureSanctuary), 0),
		makeEffectDesc("Cure:CasterHold", wrap(fxCureCasterHold), 0),
		makeEffectDesc("DamageLuckModifier", wrap(fxDamageLuck), 0),
		makeEffectDesc("Cure:Petrification", wrap(fxCurePetrification), 0),
		makeEffectDesc("AidNonCumulative", wrap(fxSetAid), 0),
		makeEffectDesc("BlessNonCumulative", wrap(fxSetBless), 0),
		makeEffectDesc("ChantNonCumulative", wrap(fxSetChant), 0),
		makeEffectDesc("HolyNonCumulative", wrap(fxSetHoly), 0),
		makeEffectDesc("LuckCumulative", wrap(fxLuckCumulative), 0),
		makeEffectDesc("ExperienceModifier", wrap(fxExperience), 0),
		makeEffectDesc("ExploreModifier", wrap(fxExplore), 0),
		makeEffectDesc("AuraCleansingModifier", wrap(fxAuraCleansing), 0),
		makeEffectDesc("MoraleBreakModifier", wrap(fxMoraleBreak), UNDO),
		makeEffectDesc("GoldModifier", wrap(fxGold), 0),
		makeEffectDesc("ReputationModifier", wrap(fxReputation), 0),
		makeEffectDesc("MeleeHitModifier", wrap(fxMeleeHit), 0),
		makeEffectDesc("MeleeDamageModifier", wrap(fxMeleeDamage), 0),
		makeEffectDesc("StrengthBonusModifier", wrap(fxStrengthBonus), 0),
		makeEffectDesc("CheckForBerserkModifier", wrap(fxCheckForBerserk), 0),
		makeEffectDesc("BerserkStage1Modifier", wrap(fxBerserkStage1), 0),
		makeEffectDesc("BerserkStage2Modifier", wrap(fxBerserkStage2), 0),
		makeEffectDesc("DontJumpModifier", wrap(fxDontJump), 0),
		makeEffectDesc("OffscreenAIModifier", wrap(fxOffscreenAI), 0),
		makeEffectDesc("ExistanceDelayModifier", wrap(fxExistenceDelay), 0),
		makeEffectDesc("NPCBump", wrap(fxNPCBump), 0),
		makeEffectDesc("EnchantmentBonus", wrap(fxGenericEffect), 0),
		makeEffectDesc("MinimumBaseStats", wrap(fxGenericEffect), 0),
		makeEffectDesc("SpellFocus", wrap(fxGenericEffect), 0),
		makeEffectDesc("SpellResistance", wrap(fxGenericEffect), 0),
		makeEffectDesc("LevelModifier", wrap(fxLevel), 0),
		makeEffectDesc("ForceSurgeModifier", wrap(fxForceSurge), 0),
		makeEffectDesc("WildSurgeModifier", wrap(fxWildSurge), 0),
		makeEffectDesc("TurnLevelModifier", wrap(fxTurnLevel), 0),
		makeEffectDesc("SetConcealment", wrap(fxSetConcealment), 0),
		makeEffectDesc("MiscastMagicModifier", wrap(fxMiscastMagic), 0),
		makeEffectDesc("WizardSpellSlotsModifier", wrap(fxBonusWizardSpells), 0),
		makeEffectDesc("PriestSpellSlotsModifier", wrap(fxBonusPriestSpells), 0),
		makeEffectDesc("ScriptingState", wrap(fxScriptingState), 0),
		makeEffectDesc("IgnoreDialogPause", wrap(fxIgnoreDialogPause), 0),
		makeEffectDesc("Identify", wrap(fxIdentify), 0),
		makeEffectDesc("TitleModifier", wrap(fxTitle), 0),
		makeEffectDesc("State:Blur", wrap(fxSetBlur), 0),
		makeEffectDesc("Stat:SetStat", wrap(fxSetStat), 0),
		makeEffectDesc("State:Helpless", wrap(fxSetUnconscious), 0),
		makeEffectDesc("Overlay:Sanctuary", wrap(fxSetSanctuary), 0),
		makeEffectDesc("Overlay:Entangle", wrap(fxSetEntangle), 0),
		makeEffectDesc("Overlay:MinorGlobe", wrap(fxSetMinorGlobe), 0),
		makeEffectDesc("Overlay:ShieldGlobe", wrap(fxSetShieldGlobe), 0),
		makeEffectDesc("Overlay:Web", wrap(fxSetWeb), 0),
		makeEffectDesc("Overlay:Grease", wrap(fxSetGrease), 0),
		makeEffectDesc("MirrorImageModifier", wrap(fxMirrorImage), 0),
		makeEffectDesc("StoneSkinModifier", wrap(fxStoneskin), 0),
		makeEffectDesc("Color:SetPalette", wrap(fxSetColorGradient), 0),
		makeEffectDesc("Color:SetRGB", wrap(fxSetColorRGB), 0),
		makeEffectDesc("Color:SetRGBGlobal", wrap(fxSetColorRGBGlobal), 0),
		makeEffectDesc("Color:PulseRGB", wrap(fxSetColorPulseRGB), 0),
		makeEffectDesc("Color:PulseRGBGlobal", wrap(fxSetColorPulseRGBGlobal), 0),
		makeEffectDesc("Color:BriefRGB", wrap(fxBriefRGB), 0),
		makeEffectDesc("Color:DarkenRGB", wrap(fxDarkenRGB), 0),
		makeEffectDesc("Color:GlowRGB", wrap(fxGlowRGB), 0),
		makeEffectDesc("RemoveEffect", wrap(fxRemoveEffect), 0),
		makeEffectDesc("RemoveImmunity", wrap(fxRemoveImmunity), 0),
		makeEffectDesc("DispelSchool", wrap(fxDispelSchool), 0),
		makeEffectDesc("DispelSecondaryType", wrap(fxDispelSecondaryType), 0),
		makeEffectDesc("DispelSchoolOne", wrap(fxDispelSchoolOne), 0),
		makeEffectDesc("DispelSecondaryTypeOne", wrap(fxDispelSecondaryTypeOne), 0),
		makeEffectDesc("Protection:SpellLevel", wrap(fxProtectionSpellLevel), 0),
		makeEffectDesc("Protection:SpellLevelDec", wrap(fxProtectionSpellLevelDec), 0),
		makeEffectDesc("Protection:Backstab", wrap(fxProtectionBackstab), 0),
		makeEffectDesc("Protection:Tracking", wrap(fxProtectionTracking), 0),
		makeEffectDesc("Protection:Animation", wrap(fxGenericEffect), 0),
		makeEffectDesc("Protection:Creature", wrap(fxGenericEffect), 0),
		makeEffectDesc(
			"Protection:Opcode2",
			wrap((_o, t) => {
				STAT_BIT_OR(t, IE.IE_IMMUNITY, IMM.OPCODE);
				return FX_RESULT.APPLIED;
			}),
			0,
		),
		makeEffectDesc("ChantBadNonCumulative", wrap(fxChantBad), 0),
		makeEffectDesc("ChaosShieldModifier", wrap(fxChaosShield), 0),
		makeEffectDesc("ForceVisible", wrap(fxForceVisible), 0),
		makeEffectDesc("LuckNonCumulative", wrap(fxLuckNonCumulative), 0),
		makeEffectDesc("FreeAction", wrap(fxFreeAction), 0),
		makeEffectDesc("Icon:Remove", wrap(fxRemovePortraitIcon), 0),
		makeEffectDesc("CriticalMissModifier", wrap(fxGenericEffect), 0),
		makeEffectDesc("IgnoreReputationBreakingPoint", wrap(fxGenericEffect), 0),
		makeEffectDesc("Cure:Invisible2", wrap(fxCureInvisible), 0),
		makeEffectDesc("ModifyGlobalVariable", wrap(fxModifyGlobalVariable), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("ModifyLocalVariable", wrap(fxModifyLocalVariable), 0),
		makeEffectDesc("Spell:Remove", wrap(fxRemoveSpell), 0),
		makeEffectDesc("Spell:Learn", wrap(fxLearnSpell), 0),
		makeEffectDesc("TimelessState", wrap(fxTimeless), 0),
		makeEffectDesc("PlaySound", wrap(fxPlaySound), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("DisplayString", wrap(fxDisplayString), 0),
		makeEffectDesc("ScreenShake", wrap(fxScreenShake), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("Sparkle", wrap(fxSparkle), 0),
		makeEffectDesc("PlayVisualEffect", wrap(fxPlayVisualEffect), EFFECT_FLAGS.REINIT_ON_LOAD),
		makeEffectDesc("VisualSpellHit", wrap(fxVisualSpellHit), 0),
		makeEffectDesc("Spell:Cast", wrap(fxCastSpell), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("Spell:CastPoint", wrap(fxCastSpellPoint), 0),
		makeEffectDesc("SaveBonus", wrap(fxSaveBonus), 0),
		makeEffectDesc("ChangeName", wrap(fxChangeName), 0),
		makeEffectDesc("ChangeWeather", wrap(fxChangeWeather), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("DisableOverlay", wrap(fxDisableOverlay), 0),
		makeEffectDesc("MovementRateModifier2", wrap(fxMovementRate), 0),
		makeEffectDesc("MovementRateModifier3", wrap(fxMovementRate), 0),
		makeEffectDesc("MovementRateModifier4", wrap(fxMovementRate), 0),
		makeEffectDesc("ChangeCritical", wrap(fxGenericEffect), 0),
		makeEffectDesc("DamageVsCreature", wrap(fxGenericEffect), 0),
		makeEffectDesc("EnchantmentVsCreatureType", wrap(fxGenericEffect), 0),
		makeEffectDesc("SummonCreature", wrap(fxSummonCreature), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("UnsummonCreature", wrap(fxUnsummonCreature), EFFECT_FLAGS.NO_LEVEL_CHECK),
		makeEffectDesc("PauseTarget", wrap(fxPauseTarget), 0),
		makeEffectDesc("State:Set", wrap(fxSetState), 0),
		makeEffectDesc("State:Berserk", wrap(fxSetBerserk), 0),
		makeEffectDesc("State:Petrification", wrap(fxSetPetrified), 0),
		makeEffectDesc("DamageBonusModifier2", wrap(fxDamageBonus2), 0),
		makeEffectDesc("InvisibleDetection", wrap(fxSeeInvisible), 0),
		makeEffectDesc("Reveal:Creatures", wrap(fxRevealCreatures), 0),
		makeEffectDesc("PortraitChange", wrap(fxPortraitChange), 0),
		makeEffectDesc("Reveal:Area", wrap(fxRevealArea), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("Reveal:Magic", wrap(fxRevealMagic), 0),
		makeEffectDesc("Reveal:Tracks", wrap(fxRevealTracks), 0),
		makeEffectDesc("DetectAlignment", wrap(fxDetectAlignment), 0),
		makeEffectDesc("DisableRest", wrap(fxGenericEffect), 0),
		makeEffectDesc("SummonDisable", wrap(fxSummonDisable), 0),
		makeEffectDesc("MagicalRest", wrap(fxMagicalRest), 0),
		makeEffectDesc("State:Panic", wrap(fxSetPanic), 0),
		makeEffectDesc("State:Hold3", wrap(fxHoldCreature), 0),
		makeEffectDesc("State:HoldNoIcon2", wrap(fxHoldCreatureNoIcon), 0),
		makeEffectDesc("State:HoldNoIcon3", wrap(fxHoldCreatureNoIcon), 0),
		makeEffectDesc("SaveVsSchoolModifier", wrap(fxGenericEffect), 0),
		makeEffectDesc("ToHitVsCreature", wrap(fxGenericEffect), 0),
		makeEffectDesc("UncannyDodge", wrap(fxUncannyDodge), 0),
		makeEffectDesc("TransparencyModifier", wrap(fxTransparency), 0),
		makeEffectDesc("DisableButton", wrap(fxDisableButton), 0),
		makeEffectDesc("RenableButton", wrap(fxRenableButton), 0),
		makeEffectDesc("Bounce:Projectile", wrap(fxBounceProjectile), 0),
		makeEffectDesc("Variable:StoreLocalVariable", wrap(fxLocalVariable), 0),
		makeEffectDesc("Spell:Add", wrap(fxAddInnate), 0),
		makeEffectDesc("StoneSkin2Modifier", wrap(fxGolemStoneskin), 0),
		makeEffectDesc("Dither", wrap(fxDither), 0),
		makeEffectDesc("PlayMovie", wrap(fxPlayMovie), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("SetMapNote", wrap(fxSetMapNote), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("RemoveMapNote", wrap(fxRemoveMapNote), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("MirrorImage", wrap(fxMirrorImageSpell), 0),
		makeEffectDesc("FloatText", wrap(fxFloatText), 0),
		makeEffectDesc("Timestop", wrap(fxTimestop), 0),
		makeEffectDesc("Disintegrate", wrap(fxDisintegrate), 0),
		makeEffectDesc("Farsee", wrap(fxFarsee), 0),
		makeEffectDesc("TurnUndead", wrap(fxTurnUndead), 0),
		makeEffectDesc("Protection:Spell2", wrap(fxResistSpell2), 0),
		makeEffectDesc("Protection:SpellDec", wrap(fxResistSpellDec), 0),
		makeEffectDesc("RemoveEffectsByResource", wrap(fxRemoveEffects), 0),
		makeEffectDesc("SlowPoison", wrap(fxSlowPoison), 0),
		makeEffectDesc("SwapHP", wrap(fxSwapHP), 0),
		makeEffectDesc("ApplyEffectItem", wrap(fxApplyEffectItem), 0),
		makeEffectDesc("ApplyEffectItemType", wrap(fxApplyEffectItemType), 0),
		makeEffectDesc("PuppetMarker", wrap(fxPuppetMarker), 0),
		makeEffectDesc("Sequencer:Store", wrap(fxStoreSpellSequencer), EFFECT_FLAGS.TAMING),
		makeEffectDesc("SetMeleeEffect", wrap(fxGenericEffect), 0),
		makeEffectDesc("SetRangedEffect", wrap(fxGenericEffect), 0),
		makeEffectDesc("ApplyEffect", wrap(fxApplyEffect), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("ApplyEffectCurse", wrap(fxApplyEffectCurse), 0),
		makeEffectDesc("ApplyEffectRepeat", wrap(fxApplyEffectRepeat), 0),
		makeEffectDesc("ApplyEffectsList", wrap(fxAddEffectsList), 0),
		makeEffectDesc("Sequencer:ActivatePoint", wrap(fxActivateSpellSequencerPoint), 0),
		makeEffectDesc(
			"Sequencer:Activate",
			wrap(fxActivateSpellSequencer),
			EFFECT_FLAGS.PRESET_TARGET,
		),
		makeEffectDesc("RemoveProjectile", wrap(fxRemoveProjectile), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("MonsterSummoning", wrap(fxMonsterSummoning), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("RestoreSpells", wrap(fxRestoreSpells), 0),
		makeEffectDesc("IWDEEMonsterSummoning", wrap(fxIwdeeMonsterSummoning), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("Sequencer:Create", wrap(fxCreateSpellSequencer), EFFECT_FLAGS.TAMING),
		makeEffectDesc("Protection:Spell3", wrap(fxResistSpellAndMessage), 0),
		makeEffectDesc("ReplaceCreature", wrap(fxReplaceCreature), 0),
		makeEffectDesc("RetreatFrom2", wrap(fxTurnUndead), 0),
		makeEffectDesc("CantUseItem", wrap(fxGenericEffect), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("CantUseItemType", wrap(fxGenericEffect), 0),
		makeEffectDesc("CastSpellOnCriticalHit", wrap(fxGenericEffect), 0),
		makeEffectDesc("CastSpellOnCriticalMiss", wrap(fxGenericEffect), 0),
		makeEffectDesc("RandomTeleport", wrap(fxRandomTeleport), 0),
		makeEffectDesc("DimensionDoor", wrap(fxDimensionDoor), 0),
		makeEffectDesc("SevenEyes", wrap(fxSevenEyes), 0),
		makeEffectDesc("TeleportToTarget", wrap(fxTeleportToTarget), 0),
		makeEffectDesc("DropWeapon", wrap(fxDropWeapon), 0),
		makeEffectDesc("Unlock", wrap(fxKnock), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("CastingGlow", wrap(fxCastingGlow), 0),
		makeEffectDesc("CastingGlow2", wrap(fxCastingGlow), 0),
		makeEffectDesc("IWDVisualSpellHit", wrap(fxIwdVisualSpellHit), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("DrainItems", wrap(fxDrainItems), 0),
		makeEffectDesc("DrainSpells", wrap(fxDrainSpells), 0),
		makeEffectDesc("RemoveCreature", wrap(fxRemoveCreature), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("FamiliarBond", wrap(fxFamiliarBond), 0),
		makeEffectDesc("DispelEffects", wrap(fxDispelEffects), 0),
		makeEffectDesc("Proficiency", wrap(fxProficiency), 0),
		makeEffectDesc("ChangeBackstab", wrap(fxChangeBackstab), 0),
		makeEffectDesc("CriticalHitModifier", wrap(fxCriticalHit), 0),
		makeEffectDesc("HLA", wrap(fxGenericEffect), 0),
		makeEffectDesc("ChangeBardSong", wrap(fxChangeBardSong), 0),
		makeEffectDesc("CastFromList", wrap(fxSelectSpell), EFFECT_FLAGS.TAMING),
		makeEffectDesc("CastSpellOnCondition", wrap(fxCastSpellOnCondition), EFFECT_FLAGS.TAMING),
		makeEffectDesc("GenerateWish", wrap(fxGenerateWish), 0),
		makeEffectDesc(
			"Protection:Weapons",
			wrap(fxImmuneToWeapon),
			EFFECT_FLAGS.NO_ACTOR | EFFECT_FLAGS.REINIT_ON_LOAD,
		),
		makeEffectDesc("VisualAnimationEffect", wrap(fxVisualAnimationEffect), 0),
		makeEffectDesc("DisableCasting", wrap(fxDisableSpellcasting), 0),
		makeEffectDesc("CreateContingency", wrap(fxCreateContingency), EFFECT_FLAGS.TAMING),
		makeEffectDesc("Spelltrap", wrap(fxSpelltrap), 0),
		makeEffectDesc("AnimationIDModifier", wrap(fxAnimationId), 0),
		makeEffectDesc("DamageAnimation", wrap(fxDamageAnimation), 0),
		makeEffectDesc("AnimationOverrideData", wrap(fxGenericEffect), 0),
		makeEffectDesc("FindFamiliar", wrap(fxFindFamiliar), EFFECT_FLAGS.TAMING),
		makeEffectDesc("FamiliarMarker", wrap(fxFamiliarMarker), 0),
		makeEffectDesc("SetTrap", wrap(fxSetTrap), 0),
		makeEffectDesc("AlterAnimation", wrap(fxAlterAnimation), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("CutScene2", wrap(fxCutScene2), EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("Usability:ItemUsability", wrap(fxItemUsability), EFFECT_FLAGS.NO_LEVEL_CHECK),
		makeEffectDesc("ModalStateCheck", wrap(fxModalStateCheck), 0),
		makeEffectDesc("FindTraps", wrap(fxFindTraps), 0),
		makeEffectDesc("*Crash*", fxCrash, EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("MakeUnselectable", wrap(fxMakeUnselectable), 0),
		makeEffectDesc("Spell:ApplySpellOnMove", fxCrash, 0),
		makeEffectDesc("DisplayEyesOverlay", wrap(fxDisplayEyesOverlay), 0),
		makeEffectDesc("Unknown", fxUnknown, EFFECT_FLAGS.NO_ACTOR),
		makeEffectDesc("Item:CreateDays", wrap(fxCreateItemDays), 0),
		makeEffectDesc("Item:CreateMagic", wrap(fxCreateMagicItem), 0),
		makeEffectDesc("Item:CreateInSlot", wrap(fxCreateItemInSlot), 0),
		makeEffectDesc("Item:CreateInventory", wrap(fxCreateInventoryItem), 0),
		makeEffectDesc("Item:Equip", wrap(fxEquipItem), 0),
		makeEffectDesc("Item:Remove", wrap(fxRemoveItem), 0),
		makeEffectDesc("Item:RemoveInventory", wrap(fxRemoveInventoryItem), 0),
		makeEffectDesc("Polymorph", wrap(fxPolymorph), 0),
		makeEffectDesc("ProjectImage", wrap(fxProjectImage), 0),
		makeEffectDesc("StaticCharge", wrap(fxStaticCharge), EFFECT_FLAGS.NO_LEVEL_CHECK),
		makeEffectDesc("WingBuffet", wrap(fxWingBuffet), 0),
		makeEffectDesc("BackstabModifier", wrap(fxBackstab), 0),
		makeEffectDesc("CastingLevelModifier", wrap(fxCastingLevel), 0),
		makeEffectDesc("SpellDurationModifier", wrap(fxSpellDuration), 0),
		makeEffectDesc("State:Stun", wrap(fxSetStun), 0),
		makeEffectDesc("Cure:Stun", wrap(fxCureStun), 0),
		makeEffectDesc("State:Feeblemind", wrap(fxSetFeeblemind), 0),
		makeEffectDesc("Cure:Feeblemind", wrap(fxCureFeeblemind), 0),
		makeEffectDesc("Cure:Berserk", wrap(fxCureBerserk), 0),
		makeEffectDesc("Cure:Blind", wrap(fxCureBlind), 0),
		makeEffectDesc("Cure:Infravision", wrap(fxCureInfravision), 0),
		makeEffectDesc("Cure:Poison", wrap(fxCurePoison), 0),
		makeEffectDesc("Cure:Disease", wrap(fxCureDisease), 0),
		makeEffectDesc("Cure:Confusion", wrap(fxCureConfused), 0),
		makeEffectDesc("Cure:Defrost", wrap(fxCureFrozen), 0),
		makeEffectDesc("Cure:Sleep", wrap(fxCureSleep), 0),
		makeEffectDesc("Cure:Invisible", wrap(fxCureInvisible), 0),
		// --- portrait icons ---
		makeEffectDesc("Icon:Display", wrap(fxDisplayPortraitIcon), 0),
		makeEffectDesc("Icon:Disable", wrap(fxDisablePortraitIcon), 0),
		// --- HP / hold ---
		makeEffectDesc("CurrentHPModifier", wrap(fxCurrentHpModifier), EFFECT_FLAGS.DICED),
		makeEffectDesc(
			"MaximumHPModifier",
			wrap(fxMaximumHpModifier),
			EFFECT_FLAGS.DICED | EFFECT_FLAGS.SPECIAL_UNDO,
		),
		makeEffectDesc("State:HoldNoIcon", wrap(fxHoldCreatureNoIcon), 0),
		makeEffectDesc("State:Hold", wrap(fxHoldCreature), 0),
		makeEffectDesc("State:Hold2", wrap(fxHoldCreature), 0),
		makeEffectDesc("Cure:Hold", wrap(fxCureHold), 0),
		// --- damage --- (EFFECT_DICED: CheckLevel pre-rolls Parameter1, FXOpcodes.cpp:507)
		makeEffectDesc("Damage", wrap(fxDamage), EFFECT_FLAGS.DICED),
		// --- save-throw modifiers (HandleBonus, ReverseToHit-negated on BG2) ---
		makeEffectDesc("SaveVsDeathModifier", wrap(makeSaveModifier(IE.IE_SAVEVSDEATH)), UNDO),
		makeEffectDesc("SaveVsWandsModifier", wrap(makeSaveModifier(IE.IE_SAVEVSWANDS)), UNDO),
		makeEffectDesc("SaveVsPolyModifier", wrap(makeSaveModifier(IE.IE_SAVEVSPOLY)), UNDO),
		makeEffectDesc("SaveVsBreathModifier", wrap(makeSaveModifier(IE.IE_SAVEVSBREATH)), UNDO),
		makeEffectDesc("SaveVsSpellsModifier", wrap(makeSaveModifier(IE.IE_SAVEVSSPELL)), UNDO),
		// --- skill modifiers (BASE_MOD/STAT_MOD + FX_PERMANENT) ---
		makeEffectDesc("LoreModifier", wrap(fxLoreModifier), UNDO),
		makeEffectDesc("LuckModifier", wrap(fxLuckModifier), EFFECT_FLAGS.NO_LEVEL_CHECK | UNDO),
		makeEffectDesc("VisualRangeModifier", wrap(fxVisualRange), 0),
		makeEffectDesc("SexModifier", wrap(fxSex), 0),
		makeEffectDesc("AIIdentifierModifier", wrap(fxIds), 0),
		makeEffectDesc("MoraleModifier", wrap(fxMorale), 0),
		makeEffectDesc("DamageBonusModifier", wrap(fxDamageBonus), 0),
		makeEffectDesc("AttackSpeedModifier", wrap(fxAttackSpeed), 0),
		makeEffectDesc("MissileHitModifier", wrap(fxMissileHit), 0),
		makeEffectDesc("MissileDamageModifier", wrap(fxMissileDamage), 0),
		makeEffectDesc("DisableChunk", wrap(fxDisableChunk), 0),
		makeEffectDesc("CanUseAnyItem", wrap(fxCanUseAnyItem), 0),
		makeEffectDesc("AlwaysBackstab", wrap(fxAlwaysBackstab), 0),
		makeEffectDesc("AttacksPerRoundModifier", wrap(fxAttacksPerRound), 0),
		makeEffectDesc("Protection:Turn", wrap(fxProtectionTurn), 0),
		makeEffectDesc("NoCircleState", wrap(fxNoCircle), 0),
		makeEffectDesc("FistHitModifier", wrap(fxFistHit), 0),
		makeEffectDesc("FistDamageModifier", wrap(fxFistDamage), 0),
		makeEffectDesc("OpenLocksModifier", wrap(makeBaseOrStatModifier(IE.IE_LOCKPICKING)), UNDO),
		makeEffectDesc("FindTrapsModifier", wrap(makeBaseOrStatModifier(IE.IE_TRAPS)), UNDO),
		makeEffectDesc("PickPocketsModifier", wrap(makeBaseOrStatModifier(IE.IE_PICKPOCKET)), UNDO),
		makeEffectDesc("FatigueModifier", wrap(makeBaseOrStatModifier(IE.IE_FATIGUE)), UNDO),
		makeEffectDesc("IntoxicationModifier", wrap(makeBaseOrStatModifier(IE.IE_INTOXICATION)), UNDO),
		makeEffectDesc("TrackingModifier", wrap(makeBaseOrStatModifier(IE.IE_TRACKING)), UNDO),
		// --- STAT_MOD-only skill modifiers (FX_APPLIED, no saved base) ---
		makeEffectDesc("AlchemyModifier", wrap(fxAlchemyModifier), 0),
		makeEffectDesc("HideInShadowsModifier", wrap(makeStatModApplied(IE.IE_HIDEINSHADOWS)), 0),
		makeEffectDesc("DetectIllusionsModifier", wrap(makeStatModApplied(IE.IE_DETECTILLUSIONS)), 0),
	];
}
