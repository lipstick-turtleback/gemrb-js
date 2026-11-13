// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Spell casting pipeline — the GemRB behavioral port that lets scripted
 * creatures (AR0601's mephits: ForceSpell(O:NearestEnemyOf, I:spellNum))
 * actually cast. Every semantic traces to a GemRB C++ line reference:
 *
 * - SpellCore action state machine:      GameScript/GSUtils.cpp:2236–2403
 * - spell number → ResRef:               GameScript/GSUtils.cpp:147–165
 * - Scriptable::CastSpell:               Scriptable/Scriptable.cpp:1301–1340
 * - Scriptable::SpellCast (casting time):Scriptable/Scriptable.cpp:1346–1390
 * - Scriptable::CanCast:                 Scriptable/Scriptable.cpp:1100–1169
 * - Scriptable::CastSpellEnd:            Scriptable/Scriptable.cpp:1021–1090
 * - Actor::HandleCastingStance:          Scriptable/Actor.cpp:4201–4211
 * - Spell::GetEffectBlock:               Spell.cpp:189–284
 * - Interface::ApplySpell precedent:     Interface.cpp:3648–3660
 * - EffectQueue::AddAllEffects:          EffectQueue.cpp:657–670
 * - EffectQueue::ApplyEffect:            EffectQueue.cpp:1127–1260
 * - CheckProbability / CheckLevel:       EffectQueue.cpp:737 / 690–720
 * - fx_damage:                           FXOpcodes.cpp:1372–1412
 * - Actor::Damage:                       Scriptable/Actor.cpp:4296–4580
 * - Actor::AttackedBy:                   Scriptable/Actor.cpp:4570–4578
 * - Spell::GetHeaderIndexFromLevel:      Spell.cpp:62–75
 * - SC_* action flags:                   GameScript/GameScript.h ("spell core flags")
 *
 * Projectiles: spells cast through the `.PRO` flight in
 * `projectiles.js` (docs/engine/specs/projectiles.md) when the world has a
 * projectile server and the actor stands on a map — GemRB always calls
 * Spell::GetProjectile at SpellCast (Spell.cpp:271–290). Without a server
 * (unit tests) the effect block is applied directly, the way
 * Interface::ApplySpell (Interface.cpp:3648) does for the console path.
 * Damage lives in spell op12 effects, never in .PRO files. The cast time
 * itself is honored; the cast-end-vs-projectile-impact ordering follows
 * GemRB once a server is present (and is the documented deviation without).
 *
 * Known unported subsystems (each documented at its use site): stat system
 * (concentration, MR, spell-failure, saving throws, caster level), spellbook
 * depletion, area scripts, stance/animation; the fx store itself is ported
 * (effects.js — timing modes, expiry, per-tick re-apply), only GemRB's
 * stat-gated effect checks around it are pending. None of
 * them gates the brawl spells: ForceSpell passes SC_NOINTERRUPT|SC_SETLEVEL
 * only (Actions.cpp:2721–2729), so HandleCastingStance always succeeds
 * (deplete=false → Actor.cpp:4201) and CanCast's stat gates fall through at
 * zero.
 */

import {
	LOG_LEVEL,
	mainLogger,
	parse2da,
	parseSpl,
	spellNumberToResRef,
	spellResRefToNumber,
	UNHARDCODED_BG2,
} from "@grb/core";
import { CON_HP_REGEN_COLUMN, ensureHpConMod } from "./ability-bonuses.js";
import {
	die,
	feetToPixels,
	IE_INV_ITEM,
	immobileTarget,
	isInvisibleTo,
	luckyRoll,
	resurrectActor,
} from "./combat.js";
import {
	DS_CONSOLE,
	EA,
	GEN_UNDEAD,
	IF_REALLYDIED,
	STATE_HELPLESS,
	STATE_SLEEP,
	TRIGGER_TARGETUNREACHABLE,
	TRIGGER_TURNEDBY,
	TYPE,
	WB_TYPEMASK,
} from "./constants.js";
import { describeActor } from "./debug-label.js";
import { displayStringCore } from "./display.js";
import { DAMAGE_TYPE, ensureDmgInfo } from "./dmginfo.js";
import { EffectQueue, FX_DURATION, FX_RESULT } from "./effects.js";
import { dbg, dbgEnabled } from "./log.js";
import { teleportActor } from "./movable.js";
import { getOrient } from "./orientation.js";
import { Projectile } from "./projectiles.js";
import { roll } from "./rng.js";
import { triggerIdByName } from "./script-actions.js";
import { MAXIMUM_VALUES, MOD_TYPE, STAT, STATE } from "./stats.js";
import { DEFAULT_TICKS_PER_SEC } from "./time.js";

/** SC_* flags from GameScript/GameScript.h ("//SpellCore() flags"). */
export const SC = {
	NO_DEAD: 1,
	RANGE_CHECK: 2,
	DEPLETE: 4,
	SETLEVEL: 8,
	INSTANT: 16,
	AURA_CHECK: 32,
	NOINTERRUPT: 64,
};

/** SPL spell flags consumed by SpellCore's invisibility limb
 * (GSUtils.cpp:2305): SF_NO_LOS (Core/Spell.h:28, gate of the unmodelled
 * LOS limb) and SF_TARGETS_INVISIBLE (Core/Spell.h:35 — never set on any
 * BG2 spell, but the check is ported). */
export const SF = {
	NO_LOS: 0x800,
	HLA: 0x4000, // Spell.h:31 — nonmagical ability; ignores dead-magic + wild surge
	TRIGGER: 0x8000, // Spell.h:32 — trigger spell; ignores wild surge
	TARGETS_INVISIBLE: 0x1000000,
};

/** Effect target types — Effect.h:21–31. */
export const FX_TARGET = {
	UNKNOWN: 0,
	SELF: 1,
	PRESET: 2,
	PARTY: 3,
	ALL: 4,
	ALL_BUT_PARTY: 5,
	OWN_SIDE: 6,
	OTHER_SIDE: 7,
	ALL_BUT_SELF: 8,
	ORIGINAL: 9,
};

/**
 * Effect timing modes — the full table (incl. JUST_EXPIRED and the
 * FX_DURATION_ABSOLUTE flag) now lives in effects.js (Effect.h:33–48);
 * re-exported here for the sim's public surface.
 */
export { FX_DURATION };

/** Resistance modes — GemRB Effect.h:49–54 / IESDP eff_v1 "Dispel/Resistance"
 * (0=none, 1=can resist+dispel, 2=no resist no dispel, 3=no resist can dispel,
 * 4=EE bypass bounce). Only CAN_RESIST_CAN_DISPEL (1) rolls MR. Corrected from
 * an earlier inverted table (decisions.md round 227). */
export const FX_RESISTANCE = {
	NOT_RESISTABLE: 0, // FX_NO_RESIST_NO_DISPEL
	CAN_RESIST_CAN_DISPEL: 1, // FX_CAN_RESIST_CAN_DISPEL — rolls MR
	CAN_RESIST: 2, // FX_CAN_RESIST_NO_DISPEL (GemRB: same as 0)
	NO_RESIST_CAN_DISPEL: 3, // FX_NO_RESIST_CAN_DISPEL
	NO_RESIST_BYPASS_BOUNCE: 4, // EE bit, bypasses deflection/reflection/trap
};

/** Opcode 12 = Damage (IESDP table; GemRB registers it as "Damage"). */
export const OPCODE_DAMAGE = 12;

/** Opcode 0 = "Stat: AC vs. Damage Type Modifier" — GemRB's
 * fx_ac_vs_damage_type_modifier (FXOpcodes.cpp:979–1035). The id is **0**,
 * not IESDP's EE-table "2": GemRB dispatches by the per-game
 * `effects.ids` symbol (`unhardcoded/bg2/effects.ids:2  0x0
 * ACVsDamageTypeModifier`; #2 there is `Cure: Sleep` — the same numbers the
 * IESDP mirror `docs/refs/iesdp/opcodes/bg2tob.txt` lists as `#0`/`#2`),
 * and the disc confirms it: LEAT01.ITM's equipping block carries op0
 * p1=8 p2=16 (natural AC cap 8) + op0 p1=-2 p2=2/4 (per-type). Parameter1
 * is the AC value; Parameter2 the damage-type mask (1 crushing, 2 missile,
 * 4 piercing, 8 slashing, 16 "natural AC"; 0 = generic). The classic source
 * is equipping blocks (armor, rings) and protection spells. */
export const OPCODE_AC = 0;

/** Regeneration 0x62 (`unhardcoded/bg2/effects.ids:100`, registered as
 * "State:Regenerating" = GemRB fx_set_regenerating_state, FXOpcodes.cpp:740/3477)
 * — equipping-block payload of the demo disc's vampreg (RPD_SECONDS). */
export const OPCODE_REGENERATION = 98;

/** ToHitModifier #54 (`//0x36`; `unhardcoded/bg2/effects.ids:56`,
 * registered as "ToHitModifier" FXOpcodes.cpp:760) — caster-side to-hit
 * bonus (Bless-style +1). Payload is Parameter1 in bonus form, Parameter2
 * the MOD_TYPE (additive / absolute / percent). */
export const OPCODE_TOHIT = 54;

/** Cure:Poison `0xb` = 11 (`unhardcoded/bg2/effects.ids`, registered as
 * "Cure:Poison" FXOpcodes.cpp:501) — GemRB fx_cure_poisoned_state
 * (FXOpcodes.cpp:1360). */
export const OPCODE_CURE_POISON = 11;

/** State:Poisoned `0x19` = 25 (`unhardcoded/bg2/effects.ids` — IESDP's EE
 * renumbering is not law here, see decisions.md round 53), registered as
 * "State:Poisoned" FXOpcodes.cpp:739 — GemRB fx_set_poisoned_state
 * (FXOpcodes.cpp:1921), the damage twin of op 98 regen. */
export const OPCODE_POISONED = 25;

/** PoisonResistanceModifier `0xad` = 173 (`unhardcoded/bg2/effects.ids`),
 * registered as "PoisonResistanceModifier" FXOpcodes.cpp:635 — GemRB
 * fx_poison_resistance_modifier (FXOpcodes.cpp:5286). Feeds RESISTPOISON
 * (stat 74), consumed by the dmginfo DAMAGE_POISON row's reduction
 * (shared.js:543). */
export const OPCODE_POISON_RESISTANCE = 173;

/**
 * 0x27 State:Helpless (Sleep) — `fx_set_unconscious_state`
 * (FXOpcodes.cpp:743 `EffectDesc("State:Helpless", fx_set_unconscious_state,
 * 0, -1)`; `unhardcoded/bg2/effects.ids:41`). bg2/effects.ids is the law
 * (IESDP's "Sleeping" name aside); the `EffectQueue` ref lives in
 * Actor.cpp:221, used by the fists-sleep limb of Actor::Damage.
 */
export const OPCODE_UNCONSCIOUS = 39;

/** DAMAGE_POISON — `damages.h:17` (0x20), the type every poison DoT deals
 * (:2024); its dmginfo.2da row names the RESISTPOISON stat as its
 * reduction source (shared.js:543, `damageActor` pipeline round 45). */
export const DAMAGE_TYPE_POISON = 0x20;

/**
 * MagicDamageResistanceModifier #31 (`//0x1f`, FXOpcodes.cpp:78 prototype;
 * registered in the FX table) — the odd one of the resistance family: no
 * INSTANT_PERMANENT branch, always the Modified-stat stack, and
 * FX_APPLIED instead of FX_PERMANENT ("This stat has no saved basestat
 * variant, so this effect is always stored", FXOpcodes.cpp:2123–2125).
 * Writes STAT.MAGICDAMAGERESISTANCE, the slot of dmginfo's DAMAGE_MAGIC
 * row — percentage reduction of magic damage, *not* Magic Resistance
 * (op 166, OPCODE_MAGIC_RESISTANCE below).
 */
export const OPCODE_MAGICDAMAGERESISTANCE = 31;

/**
 * MagicResistanceModifier #166 (`//0xa6`, FXOpcodes.cpp:5169
 * fx_magic_resistance_modifier): STAT_MOD(IE_RESISTMAGIC) (:5180), FX_APPLIED
 * (:5181). Writes STAT.RESISTMAGIC, the slot the CheckMagicResistance gate rolls
 * against. The IWD2 Diamond Soul monk branch (RULES_3ED, :5176-5178) is dead on
 * BG2. Like op 31, no INSTANT_PERMANENT branch — always the Modified stack.
 */
export const OPCODE_MAGIC_RESISTANCE = 166;

/**
 * Protection:Projectile #83 (`//0x53`, FXOpcodes.cpp:3317
 * fx_protection_from_projectile): upstream sets IE_IMMUNITY IMM_PROJECTILE and
 * returns FX_APPLIED; the actual block is the check_type gate
 * (EffectQueue.cpp:806 HasEffectWithParam(op83, fx.Projectile)). In the port's
 * effect-queue approach the record stays live (Parameter2 = the PRO index it
 * blocks) and applySpellEffects reads it via opts.projectile; the IMM_PROJECTILE
 * stat bit is presentation.
 */
export const OPCODE_PROTECTION_PROJECTILE = 83;

/**
 * Protection:Creature #100 (`//0x64`, FXOpcodes.cpp:3557 → fx_generic_effect
 * :3558, a no-op marker returning FX_APPLIED). The record stays live and the
 * block is the GameScript object-matching filter (Matching.cpp:125-137
 * DoObjectChecks): the source's seven IDS stats are matched against the record's
 * Parameter1 (value) + Parameter2 (IDS-type index i+2); a match makes the target
 * un-matchable. The port reads the live record via Game.isProtectedFromCreature.
 */
export const OPCODE_PROTECTION_CREATURE = 100;

/**
 * Protection:Weapons #120 (`//0x78`, FXOpcodes.cpp:3922 fx_immune_to_weapon,
 * EFFECT_NO_ACTOR | EFFECT_REINIT_ON_LOAD). On FirstApply it decodes Parameter2
 * into (level, mask, value) and stores them back as Parameter1/3/4; the block is
 * EffectQueue::WeaponImmunity (EffectQueue.cpp:1988), ported as combat.js
 * weaponImmunity and wired into the melee damage path. The IE_INV_ITEM_* mask /
 * value bits are the inventory-flag space (ITM flags <<8, Interface.cpp:3336).
 */
export const OPCODE_PROTECTION_WEAPONS = 120;

/**
 * Cure:Death #32 (`//0x20`, FXOpcodes.cpp:2128 fx_cure_dead_state,
 * EFFECT_TAMING) — the Raise Dead / Resurrect opcode. If the target is dead it
 * resurrects (Actor::Resurrect, Actor.cpp:5455, ported as combat.js
 * resurrectActor); FX_NOT_APPLIED (instant, does not stick). The gap-review's
 * old "57/58" numbers were wrong (0x39=Alignment:Change, 0x3a=DispelEffects).
 */
export const OPCODE_CURE_DEATH = 32;

/**
 * Spell:Cast #146 (`//0x92`, FXOpcodes.cpp:4741 fx_cast_spell, EFFECT_NO_ACTOR)
 * — cast another spell (sequencers / procs). Parameter2==0 queues a ForceSpellRES
 * action (no deplete, no interrupt, caster-or-provided level); ==1 DirectlyCastSpell
 * at fx.CasterLevel (instant); ==2 (EE) at Parameter1 (instant). Ported by queuing
 * the existing ForceSpell / ReallyForceSpell actions on the caster (the async cast
 * rides the SpellCore action system). The non-actor-target limb (container/door/
 * infopoint at fx.Pos) is unported.
 */
export const OPCODE_SPELL_CAST = 146;

/**
 * Spell:CastPoint #148 (`//0x94`, FXOpcodes.cpp:4799 fx_cast_spell_point) — the
 * point-target twin of Spell:Cast. Parameter2==0 queues ForceSpellPointRES at
 * fx.Pos; ==1 DirectlyCastSpellPoint at fx.CasterLevel (instant); ==2 at
 * Parameter1 (instant). Ported by queuing ForceSpellPoint / ReallyForceSpellPoint
 * on the caster (the point rides action.x/y). Unlike op 146 there is NO dead-caster
 * gate (upstream asymmetry). SpellPointCore's resref form reads the level from
 * int1 (not int0) — the genuine upstream asymmetry, kept verbatim.
 */
export const OPCODE_SPELL_CAST_POINT = 148;

/**
 * Spell:Learn #147 (`//0x93`, FXOpcodes.cpp:4787 fx_learn_spell): LearnSpell
 * (fx.Resource, fx.Parameter1 ^ LS_STATS) — add the spell to the known spellbook
 * (learnSpell, Actor.cpp:6405). FX_NOT_APPLIED (instant).
 */
export const OPCODE_SPELL_LEARN = 147;

/**
 * Identify #149 (`//0x95`, FXOpcodes.cpp:4822 fx_identify): for a party-member
 * target, BASE_SET(IE_IDENTIFYMODE, 1) and raise the EF_IDENTIFY event (the
 * host's identify screen). FX_NOT_APPLIED (instant). The item-identification UI
 * itself is host-side; the sim sets the mode stat and fires the onIdentify seam.
 */
export const OPCODE_IDENTIFY = 149;

/**
 * Damage-resistance opcodes → resist slots (BG2 `unhardcoded/bg2/effects.ids`
 * 27–30 + 84–89; upstream prototypes tagged `//1b`–`//1e`, `//54`–`//59`,
 * FXOpcodes.cpp:74–77, 132–137). All ten handlers share the identical
 * body `if (TimingMode == FX_DURATION_INSTANT_PERMANENT) BASE_MOD(stat);
 * else STAT_MOD(stat); return FX_PERMANENT` — FXOpcodes.cpp:2066–2075
 * (acid 27), 2079–2088 (cold 28), 2092–2101 (electricity 29), 2105–2114
 * (fire 30), 3325–3334 (magical fire 84), 3336–3345 (magical cold 85),
 * 3347–3356 (slashing 86), 3358–3367 (crushing 87), 3369–3378 (piercing
 * 88), 3380–3389 (missiles 89) — so they ride makeMainStatModifier
 * (EffectQueue.h:101/108 BASE_MOD/STAT_MOD). Deviation: each EffectDesc
 * carries EFFECT_SPECIAL_UNDO (e.g. "AcidResistanceModifier" :405)
 * marking the effect reversible via GemRB's reverse-effect table; that
 * table has no consumer here yet.
 */
export const RESISTANCE_OPCODES = Object.freeze({
	27: STAT.RESISTACID,
	28: STAT.RESISTCOLD,
	29: STAT.RESISTELECTRICITY,
	30: STAT.RESISTFIRE,
	84: STAT.RESISTMAGICFIRE,
	85: STAT.RESISTMAGICCOLD,
	86: STAT.RESISTSLASHING,
	87: STAT.RESISTCRUSHING,
	88: STAT.RESISTPIERCING,
	89: STAT.RESISTMISSILE,
});

/** RPD_* interval modes for opcode 98's Parameter2 — GemRB's own numbering
 * (includes/opcode_params.h:17–22; IESDP's bg2tob #98 "Type" list numbers
 * differently). All five modes live in fx_set_regenerating_state
 * (FXOpcodes.cpp:3501–3519) and the State:Poisoned damage-over-time twin
 * (FXOpcodes.cpp:1954–1990). NOTE the upstream oddity: GetAdjustedTime
 * scales the cadence by haste *Parameter1* (Actor.cpp:11703) while
 * fx_set_hasted_state reads the haste mode from Parameter2
 * (FXOpcodes.cpp:1567) — ported verbatim, quirks included. */
export const RPD_MODE = Object.freeze({
	PERCENT: 1,
	POINTS: 2,
	SECONDS: 3,
	ROUNDS: 4,
	TURNS: 5,
	// Poison-only tail of the same enum (opcode_params.h:24–26): regen's
	// switch never sees these values, poison's default would (→ 1 dmg/sec).
	SNAKE: 6, // IWD2 snakebite — paralysis, not damage (:1986)
	SEVEN: 7, // RPD_7 — unnamed upstream; interval is Parameter3 (:1995)
	ENVENOM: 8, // IWD2 — direct ConstitutionModifier copy (:1999)
});

/** Haste #16 / Slow #40 (IESDP opcodes/bg2tob.txt; the `//0x10`/`//0x28`
 * declaration comments on FXOpcodes.cpp:63/87 are hex). "State:Haste2" is
 * 0x13d = 317 in bg2/effects.ids:321 (NOT 17 — 0x11 is CurrentHPModifier,
 * effects.ids:19); it aliases the haste handler (FXOpcodes.cpp:726). */
export const OPCODE_HASTE = 16;
export const OPCODE_HASTE2 = 317;
export const OPCODE_SLOW = 40;
/** CastingSpeedModifier (unhardcoded/bg2/effects.ids:191 `0xbd`); writes
 * IE_MENTALSPEED (FXOpcodes.cpp:238 STAT_MOD), and Parameter2==2 additionally
 * caps casting time at Parameter1 — consumed in SpellCast (Scriptable.cpp:1365). */
export const OPCODE_CASTING_SPEED = 189;
/** State:Charmed (effects.ids:5 `0x5`) — charm/dire charm/domination/thrall; the
 * target's EA flips to the caster's side for the duration (FXOpcodes.cpp:1141). */
export const OPCODE_CHARM = 5;
/** State:Stun (effects.ids:47 `0x2d`) / Cure:Stun (:48 `0x2e`). */
export const OPCODE_STUN = 45;
export const OPCODE_CURE_STUN = 46;
/** State:HoldNoIcon (effects.ids:111 `0x6d`) — Cure:Stun also sweeps it. */
export const OPCODE_HOLD_NO_ICON = 109;
/** State:Hold (effects.ids:177 `0xaf`) / State:Hold2 (:187 `0xb9`) — both run
 * fx_hold_creature; Cure:Hold (effects.ids:164 `0xa2`) removes 175 but NOT 185. */
export const OPCODE_HOLD = 175;
export const OPCODE_HOLD2 = 185;
export const OPCODE_CURE_HOLD = 162;
/** State:Panic (effects.ids:26 `0x18`) — fear; Cure:Panic is op 161. */
export const OPCODE_PANIC = 24;
/** State:Feeblemind (effects.ids:78 `0x4c`) / Cure:Feeblemind (:79 `0x4d`). */
export const OPCODE_FEEBLEMIND = 76;
export const OPCODE_CURE_FEEBLEMIND = 77;
/** Overlay:Web (effects.ids:159 `0x9d`) — entangles the target (held + helpless). */
export const OPCODE_WEB = 157;
/** Overlay:MinorGlobe (effects.ids:157 `0x9b`) / Overlay:ShieldGlobe (:158 `0x9c`). */
export const OPCODE_MINOR_GLOBE = 155;
export const OPCODE_SHIELD_GLOBE = 156;
/** LoreModifier (effects.ids:23 `0x15`) — IE_LORE modifier; Parameter2==2 is
 * guaranteed identification (lore 100). */
export const OPCODE_LORE = 21;
/** FXOpcodes.cpp:7261–7272 BackstabModifier — writes IE_BACKSTAB_
 * DAMAGEMULTIPLIER (56); the invisible-attacker AC arm is its only reader. */
export const OPCODE_BACKSTAB_MODIFIER = 263; // 0x107
/** ForceSurgeModifier (effects.ids:280 `0x118`) / WildSurgeModifier (:281 `0x119`) —
 * set IE_FORCESURGE / IE_SURGEMOD for the wild-magic surge check. */
export const OPCODE_FORCE_SURGE = 280;
export const OPCODE_WILD_SURGE = 281;

/** Main-ability `*Modifier` opcodes → their stat slot (stat-mods spec §"Handler law"). */
export const MAIN_ABILITY_OPCODES = Object.freeze({
	6: STAT.CHR,
	10: STAT.CON,
	15: STAT.DEX,
	19: STAT.INT,
	44: STAT.STR,
	49: STAT.WIS,
});

/** Local hostility bit, the port's stand-in for GemRB's SF_HOSTILE. */
const SF_HOSTILE = 1;

/** DamageFlags bits (Actor.h:371–378) read from the Damage opcode's
 * "IsVariable" word (fx effect offset 44) to decide save-for-half /
 * fail-for-half halving in CheckSaves (EffectQueue.cpp:1040, 1068). */
const DAMAGE_FLAGS = Object.freeze({
	SAVE_FOR_HALF: 0x100, // :375
	FAIL_FOR_HALF: 0x200, // :376
});

/** core->Time.round_size — Interface.cpp:905 `round_sec * defaultTicksPerSec`
 * = 6 s × 10 Hz = 60 ticks (one BG2 round). */
export const ROUND_SIZE_TICKS = 60;

/** Deviation notices: one line per distinct key for the whole process —
 * verbose mode repeats real events, not the same "unported X" notice. */
function logOnce(key, owner, message) {
	mainLogger.once(`sim:${key}`, LOG_LEVEL.WARNING, owner, message);
}

/**
 * Lazily attach the opcode-handler fx queue GemRB's Actor ctor always owns
 * (deviation noted at the call site in applySpellEffects). Shared with the
 * equipment slot-effect path (equip-effects.js), which can run before any
 * spell has touched the actor.
 * @param {object} target actor
 * @returns {EffectQueue}
 */
export function ensureFxqueue(target) {
	if (!target.fxqueue) target.fxqueue = new EffectQueue(OPCODE_HANDLERS, target);
	return target.fxqueue;
}

/**
 * Spell::GetHeaderIndexFromLevel port (Spell.cpp:62–75): pick the extended
 * header whose RequiredLevel bracket contains the caster level. GemRB's
 * SF_SIMPLIFIED_DURATION shortcut (flags & 0x10000) is honored too; the
 * brawl spells are single-header so the loop is trivially index 0.
 * @returns {number} header index, or -1 when the spell has no headers
 */
export function getHeaderIndexFromLevel(extHeaders, level, spellFlags = 0) {
	if (level < 0 || !extHeaders?.length) return -1; // Spell.cpp:64
	if (spellFlags & 0x10000) return level < extHeaders.length ? level : extHeaders.length - 1; // :66-69
	for (let i = 0; i < extHeaders.length - 1; i++) {
		if (extHeaders[i + 1].requiredLevel > level) return i; // :71
	}
	return extHeaders.length - 1; // :74
}

/**
 * Scriptable::SpellCast casting-time port (Scriptable.cpp:1346–1390).
 * GemRB: casting_time = header->CastingTime; a CastingSpeedModifier with
 * Parameter2==2 caps it at Parameter1 (BGEE2, :1365–1370), else mental speed
 * is subtracted (:1371, signed — Slow's −2 lengthens the cast); then
 * Clamp(0, 10) (:1373); duration = casting_time * round_size / 10 (:1381);
 * instant casts skip the countdown (:1382). `caster` is optional: without it
 * the helper keeps the plain clamp (the unit-test / non-actor path).
 */
export function spellCastingTicks(header, instant, caster = null) {
	if (instant) return 0; // Scriptable.cpp:1382 (instant → 0 ticks)
	let castingTime = header.castingTime;
	if (caster) {
		const fx = caster.fxqueue?.hasOpcodeWithParam(OPCODE_CASTING_SPEED, 2);
		const max = fx ? fx.parameter1 : 1000; // :1366–1368 default max 1000
		if (max < 10 && castingTime > max)
			castingTime = max; // :1369–1370
		else castingTime -= caster.stats?.getSignedStat(STAT.MENTALSPEED) ?? 0; // :1371
	}
	castingTime = Math.min(Math.max(castingTime, 0), 10); // :1373 Clamp(0,10)
	return Math.floor((castingTime * ROUND_SIZE_TICKS) / 10); // :1381
}

/**
 * Scriptable::CanCast port (Scriptable.cpp:1100–1169). The gates GemRB
 * checks are listed honestly instead of silently assumed away; each one
 * evaluates to "allow" on this build for the reason stated:
 * - area AF_DEADMAGIC / SF_NOT_INDOORS (:1105–1116): AreaMap carries no
 *   script-visible flags field yet → allowed.
 * - STATE_SILENCED (:1118–1124): state system unported → not silenced.
 * - miscast magic (:1136–1152): only for innate spells with a nonzero
 *   Modified[IE_SPELLFAILUREINNATE]; the unported stat reads 0 and GemRB
 *   rolls only `if (chance > 0)` → no RNG draw, never fails.
 * - ConcentrationCheck (:1154–1168): no concentration stat → passes.
 * Kept as a function so the gate order is testable when stats land.
 * @returns {true}
 */
export function canCast(_owner, _spell, _world) {
	return true;
}

/**
 * Actor::HandleCastingStance port (Actor.cpp:4201–4211):
 * GemRB aborts the cast (returns true) only when deplete=true and the
 * spellbook lacks the spell. ForceSpell/ReallyForceSpell never pass
 * SC_DEPLETE (Actions.cpp:2721/2745), so every cast this port can start
 * passes; a deplete cast is refused at spellCoreAction. The stance write
 * itself (IE_ANI_CAST) is animation state the sim does not model.
 */
export function handleCastingStance(_owner, deplete) {
	return Boolean(deplete); // Actor.cpp:4203 abort arm; spellbook unported
}

/**
 * Scriptable::AttackedBy-side helper — Actor::AttackedBy port
 * (Actor.cpp:4570–4578): stores TriggerEntry(trigger_attackedby,
 * attacker->GetGlobalID()) and records the attacker so the AttackedBy
 * predicate can read it back (script-triggers.js:135). GemRB's PC-only
 * objects.LastAttacker filter and InParty Autopause need the EA stat / UI
 * and are skipped here (documented, not silently dropped).
 */
export function attackedBy(target, attacker, world) {
	const id = triggerIdByName(world?.scriptRegistry, "AttackedBy");
	if (id !== undefined) target.addTrigger?.(id, attacker.globalId);
	target.lastAttacker = attacker;
}

/**
 * fx_damage port (FXOpcodes.cpp:1372–1412):
 * `damageType = fx->Parameter2 >> 16`, `modType = fx->Parameter2 & 3` with
 * the `modType == 3 → &= ~3` (MOD_ADDITIVE) special case, then
 * `target->Damage(fx->Parameter1, damageType, hitter, modType, ...)`. The
 * header dice were already folded into parameter1 by the CheckLevel pass.
 * Returns FX_NOT_APPLIED semantics: damage leaves no lingering effect, which
 * is exactly what this apply-now model does.
 */
function applyDamageEffect(fx, caster, target, world) {
	const damageType = fx.parameter2 >> 16; // FXOpcodes.cpp:1375
	let modType = fx.parameter2 & 3; // :1376
	if (modType === 3) modType &= ~3; // :1377 (MOD_ADDITIVE special)
	damageActor(target, fx.parameter1, damageType, caster, modType, world);
	// FXOpcodes.cpp:1412 `return FX_NOT_APPLIED` — "this effect doesn't
	// stick": the queue turns the result into a JUST_EXPIRED tombstone
	// (EffectQueue.cpp:1250–1257) so damage never re-applies on refresh.
	return FX_RESULT.NOT_APPLIED;
}

/**
 * fx_set_hasted_state port (FXOpcodes.cpp:1547–1589; law detail in
 * docs/engine/specs/stat-mods.md). Deviations stated there: removal of the
 * rival Slow effects is by opcode, not by spell resRef; no portrait icons.
 * APR consumption lives where upstream does it — at the end of the
 * recompute pass, combat.js applyHasteApr (Actor.cpp:2837–2855) — never in
 * this handler ("APR itself is not touched here", spec §Haste step 7).
 * Targets without a StatTable get FX_NOT_APPLIED (upstream actors always
 * own BaseStats; test fixtures of bare actors don't).
 */
function fxSetHastedState(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	// :1551 RemoveAllEffects(slow resRef) + icon — opcode-based (deviation).
	target.fxqueue?.removeAllEffectsByOpcode(OPCODE_SLOW);
	const hasted = (stats.getStat(STAT.STATE_ID) & STATE.HASTED) !== 0;
	const oldType = hasted ? stats.getStat(STAT.IMPROVEDHASTE) | 0 : -2; // :1555 signed
	// :1556–1561: permanent mode goes through the base state bits.
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT) {
		stats.baseStateCure(STATE.SLOWED);
		stats.baseStateSet(STATE.HASTED);
	} else {
		stats.stateCure(STATE.SLOWED);
		stats.stateSet(STATE.HASTED);
	}
	// :1571 — only sticks because of the recompute law: Modified = Base*2
	// every tick, and vanishes with the effect.
	stats.newStat(STAT.MOVEMENTRATE, 200, MOD_TYPE.PERCENT);
	let newType;
	switch (fx.parameter2) {
		case 1: // improved haste
			stats.statAdd(STAT.PHYSICALSPEED, 2); // :1573 "-2 initiative bonus"
			newType = 1;
			break;
		case 2: // speed only
			newType = -1;
			break;
		default: // 0 = normal (and GemRB's default)
			stats.statAdd(STAT.PHYSICALSPEED, 2);
			newType = 0;
	}
	if (newType > oldType) stats.statSet(STAT.IMPROVEDHASTE, newType); // :1584
	return FX_RESULT.PERMANENT;
}

/**
 * fx_set_slowed_state port (FXOpcodes.cpp:2247–2270). IWD2 FreeAction/Aegis
 * spell-state immunities (:2250–2257) are not ported — treated as absent.
 * The Hasted branch cures Haste and falls through to `return FX_PERMANENT`
 * (:2270) — the two-pass cancellation survives because a PERMANENT result
 * only tombstones INSTANT_PERMANENT records (EffectQueue.cpp:1264–1274), so
 * a timed Slow stays queued and applies next tick onto the now-unhasted
 * target. (Round 234 correction: this branch used to return NOT_APPLIED
 * under a keep-alive deviation; upstream NOT_APPLIED always tombstones.)
 */
function fxSetSlowedState(_fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	if ((stats.getStat(STAT.STATE_ID) & STATE.HASTED) !== 0) {
		stats.baseStateCure(STATE.HASTED); // :2258
		target.fxqueue?.removeAllEffectsByOpcode(OPCODE_HASTE); // :2259–2260
		return FX_RESULT.PERMANENT; // :2270 fall-through — keeps timed Slow queued
	}
	if ((stats.getStat(STAT.STATE_ID) & STATE.SLOWED) !== 0) return FX_RESULT.NOT_APPLIED; // :2264
	stats.stateSet(STATE.SLOWED); // :2266
	stats.statMul(STAT.APR, 50); // :2267 STAT_MUL(IE_NUMBEROFATTACKS, 50)
	stats.statMul(STAT.MOVEMENTRATE, 50);
	stats.statSub(STAT.MENTALSPEED, 2);
	return FX_RESULT.PERMANENT;
}

/**
 * The shared `fx_*_modifier` shape (e.g. fx_strength_modifier,
 * FXOpcodes.cpp:2340–2368): permanent effects replace the *base*, timed ones
 * modify Modified — both via NewStat/NewBase, where Parameter2 is the
 * MOD_* type. Deviations per spec: Parameter2==3 spellpower die,
 * HandleMainStatBonus (RULES_3ED) and reverse-to-hit (IWD2) omitted.
 */
function makeMainStatModifier(stat) {
	return (fx, _caster, target) => {
		const stats = target.stats;
		if (!stats) return FX_RESULT.NOT_APPLIED;
		if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT) {
			stats.newBase(stat, fx.parameter1, fx.parameter2);
		} else {
			stats.newStat(stat, fx.parameter1, fx.parameter2);
		}
		return FX_RESULT.PERMANENT; // :2367
	};
}

/**
 * HandleBonus (FXOpcodes.cpp:876–890) — the save-throw modifiers (ops 33–37).
 * BG2 sets ReverseToHit=1 (unhardcoded/bg2/gemrb.ini:146 → Actor.cpp:1673), so
 * HandleBonus takes the SUBTRACTION arms: BASE_SUB for INSTANT_PERMANENT,
 * STAT_SUB otherwise (EffectQueue.h:89). Parameter1 is bonus-form (positive =
 * beneficial): CLCK01's +1 lowers the descending save stats by 1. The
 * IsReverseToHit-false ADD arms are the IWD2 path. FX_PERMANENT.
 */
function makeSaveModifier(stat) {
	return (fx, _caster, target) => {
		const stats = target.stats;
		if (!stats) return FX_RESULT.NOT_APPLIED;
		if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT) {
			stats.newBase(stat, -fx.parameter1, MOD_TYPE.ADDITIVE);
		} else {
			stats.newStat(stat, -fx.parameter1, MOD_TYPE.ADDITIVE);
		}
		return FX_RESULT.PERMANENT;
	};
}

/**
 * STAT_MOD (EffectQueue.h:101) — NewStat(stat, Parameter1, Parameter2), FX_APPLIED.
 * The stealth (59) / hide-in-shadows (275) skill modifiers. Unlike the main-ability
 * modifiers there is no INSTANT_PERMANENT base branch (STAT_MOD is always NewStat).
 */
function makeStatModApplied(stat) {
	return (fx, _caster, target) => {
		const stats = target.stats;
		if (!stats) return FX_RESULT.NOT_APPLIED;
		stats.newStat(stat, fx.parameter1, fx.parameter2);
		return FX_RESULT.APPLIED;
	};
}

/**
 * MovementRateModifier, op 126 (FXOpcodes.cpp:4088 fx_movement_modifier): STAT_MOD
 * on IE_MOVEMENTRATE, but a cutscene skips the modification (FX_APPLIED, :4097).
 * Deviations: the IWD2 SS_FREEACTION/SS_AEGIS spell-state guards (:4093/:4096), the
 * BG1 BREAKABLE_WEAPONS absolute-mode clamp (:4100) and the EE mode-5 multiplicative
 * branch (:4117) are dead on BG2; the hasted portrait icon (:4124) is presentation.
 */
function fxMovementModifier(fx, _caster, target, game) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	if (game?.cutSceneMode) return FX_RESULT.APPLIED; // :4097
	stats.newStat(STAT.MOVEMENTRATE, fx.parameter1, fx.parameter2); // :4121
	return FX_RESULT.APPLIED;
}

/**
 * fx_ac_vs_damage_type_modifier (FXOpcodes.cpp:979–1035), **opcode 0**
 * (`unhardcoded/bg2/effects.ids:2`, NOT IESDP's EE-table 2) — the
 * armor/equipment AC feeder, classic payload of equipping blocks.
 * `fx.parameter2` is the damage-type mask:
 * - mask 0 (generic): ArmorClass::HandleFxBonus (CombatInfo.cpp:154–170) —
 *   BG2 sets ReverseToHit=1 (unhardcoded/bg2/gemrb.ini:146 → Actor.cpp:1673),
 *   so the bonus is NEGATED: INSTANT_PERMANENT lowers natural AC
 *   (SetNatural(natural − mod), writes BaseStats[IE_ARMORCLASS],
 *   CombatInfo.cpp:106–114), anything else lands as a cumulative generic
 *   bonus SetGenericBonus(−mod), which is exactly our per-tick
 *   newStat(AC, −p1, ADDITIVE) recompute law (stat-mods spec). Bonus-form
 *   payload: CLCK01's +1 improves AC by 1. Both paths return FX_PERMANENT
 *   (:1000);
 * - mask 16 ("natural AC" cap — the LEAT01 armor path; returns FX_INSERT
 *   :1016):
 *   - permanent: `if (GetNatural() > p1) SetNatural(p1)` (:1003–1008) — a
 *     *cap*, never a raise; we carry natural AC in the AC stat's base;
 *   - timed/equipped: `if (GetTotal() > p1) SetDeflectionBonus(p1 −
 *     natural)` (:1009–1015). Deviation: upstream stores the result in the
 *     deflection sub-field, a term of RefreshTotal
 *     (CombatInfo.cpp:88–94); we have one AC accumulator with natural ==
 *     base, so the sub-field lands 1:1 as the additive mod `(p1 − base)`
 *     the recompute law re-applies while equipped — exact while the guard
 *     holds; the guard is re-checked each pass against the current total
 *     (upstream evaluates it once at apply time), diverging only if other
 *     bonuses pull Total back under p1;
 * - damage-type bits (1/2/4/8): `HandleBonus(target, stat, p1, TimingMode)`
 *   (:1023–1032, HandleBonus :876–890) onto the per-damage-type AC modifier
 *   stats IE_ACCRUSHINGMOD (bit 1), IE_ACMISSILEMOD (bit 2),
 *   IE_ACPIERCINGMOD (bit 4), IE_ACSLASHINGMOD (bit 8) (ie_stats.h:220–223),
 *   and the hit check adds the modifier matching the weapon's damage type
 *   (Actor::GetDefense, Actor.cpp:7219–7242; see combat.js). BG2's
 *   ReverseToHit=1 (gemrb.ini:146) selects the BASE_SUB/STAT_SUB arms —
 *   the write is NEGATED (bonus-form payload: CHAN01's +2 slashing improves
 *   AC vs slashing by 2, its −2 crushing worsens it by 2 — AD&D chain mail).
 *   INSTANT_PERMANENT modifies the base, anything else (equipped/timed) the
 *   modified value — the recompute law makes the STAT_SUB path idempotent.
 *   Returns FX_PERMANENT (:1035). Disc payload of this branch: LEAT01/02
 *   carry p1=−2 vs piercing (4) + missile (2) → +2 AC (worse) under the
 *   negation, LEAT04 +1/+2/+1 → −1/−2/−1 (better).
 * - `fx.IsVariable` deflect-arrows branch (blocked by any equipped shield
 *   or two-handed weapon, :983–991) — deviation: not ported; no disc
 *   equipping record uses it.
 */
/**
 * fx.parameter2 damage-type bitmask → per-damage-type AC modifier stat
 * (FXOpcodes.cpp:1022–1033; stat ids ie_stats.h:220–223).
 */
const AC_VS_DAMAGE_TYPE_BITS = [
	[1, STAT.ACCRUSHINGMOD], // :1022–1024
	[2, STAT.ACMISSILEMOD], // :1025–1027
	[4, STAT.ACPIERCINGMOD], // :1028–1030
	[8, STAT.ACSLASHINGMOD], // :1031–1033
];

function fxAcVsDamageType(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	const permanent = fx.timingMode === FX_DURATION.INSTANT_PERMANENT;
	if (fx.parameter2 === 0) {
		if (permanent) {
			// CombatInfo.cpp:156–161 (ReverseToHit arm): SetNatural(natural − mod).
			stats.setBase(STAT.AC, stats.getBase(STAT.AC) - fx.parameter1);
		} else {
			// CombatInfo.cpp:164–169 (ReverseToHit arm): SetGenericBonus(−mod, 0)
			// — cumulative; the recompute law re-applies live effects onto a
			// clean base each tick, so one additive newStat per pass equals the sum.
			stats.newStat(STAT.AC, -fx.parameter1, MOD_TYPE.ADDITIVE);
		}
		return FX_RESULT.PERMANENT; // FXOpcodes.cpp:1000
	}
	if (fx.parameter2 === 16) {
		if (permanent) {
			// FXOpcodes.cpp:1003–1008: cap natural (our AC base), never raise.
			if (stats.getBase(STAT.AC) > fx.parameter1) {
				stats.setBase(STAT.AC, fx.parameter1);
			}
		} else if (stats.getSignedStat(STAT.AC) > fx.parameter1) {
			// :1009–1015: deflection = p1 − natural. With natural == our AC
			// base, that sub-field == an additive mod on the total (deviation
			// documented above; LEAT01 p1=8 p2=16 timing 2 is this branch).
			// The deflection **bucket** itself is recorded on the target
			// (`target.deflectionBonus ≡ AC.SetDeflectionBonus(p1 − natural)`,
			// CombatInfo.cpp:62–66 replacement semantics — last writer wins,
			// same gate): the WEAPON_BYPASS arm of getDefense subtracts it
			// from the AC total (Actor.cpp:7268 — the only reader of
			// GetDeflectionBonus in the hit path).
			stats.newStat(STAT.AC, fx.parameter1 - stats.getBase(STAT.AC), MOD_TYPE.ADDITIVE);
			target.deflectionBonus = fx.parameter1 - stats.getBase(STAT.AC);
		}
		return FX_RESULT.INSERT; // :1016
	}
	// :1022–1033: bitmask, one HandleBonus per set bit. Deviation: unknown
	// high bits (deflection/armor/shield/DEX sub-fields, IWD2 natural etc.)
	// still decline silently here; no disc equipping record uses them.
	for (const [bit, stat] of AC_VS_DAMAGE_TYPE_BITS) {
		if (fx.parameter2 & bit) {
			if (permanent) {
				// HandleBonus :878–882 ReverseToHit arm: BASE_SUB → NewBase −p1.
				stats.newBase(stat, -fx.parameter1, MOD_TYPE.ADDITIVE);
			} else {
				// HandleBonus :883–888 ReverseToHit arm: STAT_SUB → per-tick −p1.
				stats.newStat(stat, -fx.parameter1, MOD_TYPE.ADDITIVE);
			}
		}
	}
	return FX_RESULT.PERMANENT; // :1035
}

/** BG2 gametime.2da: TURN_SECONDS/ROUND_SECONDS = 60/6 → 10 rounds per
 * turn (Interface.cpp:903–906, `Time.rounds_per_turn = turn_sec / round_sec`). */
export const ROUNDS_PER_TURN = 10;

/**
 * Actor::GetAdjustedTime port (Actor.cpp:11699–11709): metabolism cadence
 * is halved by haste (integer division :11704) and doubled by slow (:11706).
 * Upstream scans the effect queue for `State:Hasted` records whose
 * *Parameter1* is 0 or 1 (HasEffectWithParam compares P1 — :11703), while
 * fx_set_hasted_state picks the haste mode from Parameter2
 * (FXOpcodes.cpp:1567–1580): a mode-2 haste with P1∈{0,1} speeds the
 * metabolism upstream too — quirk kept. Our name-ref-queue lookup stands-in
 * is the same-queue opcode scan (OPCODE_HASTE/HASTE2 alias one handler,
 * FXOpcodes.cpp:725–726; OPCODE_SLOW is the "State:Slowed" handler
 * fx_set_slowed_state :2246).
 * Deviation: the sim's equip-effect path is separate from the fxqueue
 * records this scan sees — GemRB sees every live effect there.
 */
function adjustedTimeStep(target, time) {
	const effects = target.fxqueue?.effects ?? [];
	for (const fx of effects) {
		if (
			(fx.opcode === OPCODE_HASTE || fx.opcode === OPCODE_HASTE2) &&
			(fx.parameter1 === 0 || fx.parameter1 === 1)
		) {
			return Math.trunc(time / 2); // :11704
		}
	}
	for (const fx of effects) {
		if (fx.opcode === OPCODE_SLOW) return time * 2; // :11705
	}
	return time;
}

/**
 * Regeneration 0x62 = GemRB fx_set_regenerating_state
 * (FXOpcodes.cpp:3478–3535): heals on an interval while the effect lives —
 * the vampreg ring on the demo disc is its only disc-carried user (RPD_SECONDS,
 * p1=2 s). All five RPD modes ported (see RPD_MODE for the numbering law):
 * - SECONDS: p3 HP (or 1, :3508) every p1 seconds (:3505–3508);
 * - ROUNDS/TURNS: upstream's fallthrough (:3501–3504) multiplies p1 by
 *   rounds_per_turn then round_sec — ported closed-form; heals p3||1 every
 *   p1×60 s / p1×6 s;
 * - POINTS: p1 HP every second (:3511–3513);
 * - PERCENT: first apply converts it to POINTS — maxHP×p1/100 spread over
 *   the duration (:958–966), then that fixed amount every second;
 * - default (unknown p2): p3||1 every second (:3514–3516).
 * The cadence base is (p4||1) seconds scaled by haste/slow through
 * adjustedTimeStep (:3484–3486 + Actor.cpp:11699–11709).
 * Deviations:
 * - GemRB keeps the next-heal clock in fx->Parameter5, a record extension
 *   the classic 48-byte record lacks, so the clock lives in `_nextHeal` on
 *   the queue record; likewise the PERCENT conversion keeps its points in
 *   `_regenPoints` instead of writing back fx->Parameter1 (:964) so parsed
 *   item records are never mutated.
 * - The EE-only RPD_ROUNDS override (damage p3→p1, interval pinned to one
 *   round, :3520–3526) is dead data on BG2: the gate is
 *   HasFeature(ENHANCED_EFFECTS) and bg2ee ships `EnhancedEffects = 0`
 *   (unhardcoded/bg2ee/gemrb.ini; only iwd2 ships 1) — upstream's
 *   "different in iwd2 only?" comment checks out.
 * - The duration→seconds conversion clamps to ≥1 s (upstream integer-
 *   divides :962 — a sub-second duration would zero the divisor).
 * - `target->Timers.checkHP == 2` (no heal on the spawn tick, :3529) and
 *   the portrait-icon write (:3535) are unported: no spawn timers, no
 *   icons in the sim.
 * - GemRB heals through NewBase(IE_HITPOINTS, MOD_ADDITIVE) — our sim keeps
 *   endurance on the plain hp fields, so the heal writes those, clamped to
 *   hpMax like upstream's HP base clamps. Dead actors are not healed
 *   (upstream: RemoveEffectsOnDeath drops the effect at death instead).
 */
function fxRegeneration(fx, _caster, target, game) {
	const mode = fx.parameter2;
	const tps = game?.time?.ticksPerSec ?? DEFAULT_TICKS_PER_SEC;
	const roundSec = game?.time?.roundSec ?? 6; // Interface.cpp:903 (gametime.2da)
	const timeStep = adjustedTimeStep(target, (fx.parameter4 || 1) * tps); // :3484–3486
	const firstApply = fx._nextHeal === undefined;
	// :3487–3496 — "we can have multiple calls at the same gameTime": upstream
	// skips while `nextHeal >= gameTime`, so the first heal lands one tick
	// AFTER the set clock, not on it; the resync below keeps one call per
	// interval.
	if (!firstApply && fx._nextHeal >= game.gameTime) return FX_RESULT.APPLIED;
	if (mode === RPD_MODE.PERCENT && firstApply) {
		// HandlePercentageDamage (:958–966): PERCENT converts itself to points.
		const raw = Number.isFinite(fx.duration) ? fx.duration - game.gameTime : 0;
		const seconds = Math.max(1, Math.trunc(raw / tps)); // :962 (clamp: deviation)
		const points = Math.trunc(((target.hpMax ?? 0) * fx.parameter1) / 100); // :963
		fx._regenPoints = Math.trunc(points / seconds); // :964
	}
	let seconds = 1; // heal interval in unadjusted seconds, and the HP per tick
	let damage = 1;
	switch (mode) {
		case RPD_MODE.TURNS: // :3501–3504 fallthrough, closed form
		case RPD_MODE.ROUNDS: {
			const mult = mode === RPD_MODE.TURNS ? roundSec * ROUNDS_PER_TURN : roundSec;
			seconds = (fx.parameter1 || 0) * mult;
			damage = fx.parameter3 || 1; // :3508
			break;
		}
		case RPD_MODE.SECONDS:
			seconds = fx.parameter1 || 0; // :3507 (p1=0 → every tick, upstream too)
			damage = fx.parameter3 || 1; // :3508
			break;
		case RPD_MODE.PERCENT: // :964 + :3511–3513
		case RPD_MODE.POINTS: // :3511–3513 "that's crazy!"
			damage = mode === RPD_MODE.PERCENT ? (fx._regenPoints ?? 0) : fx.parameter1;
			break;
		default: // :3514–3516
			damage = fx.parameter3 || 1;
			break;
	}
	fx._nextHeal = game.gameTime + Math.trunc(seconds * timeStep); // :3507 resync from now
	if (firstApply) return FX_RESULT.APPLIED; // :3529–3532 "cannot be used for cheat heals"
	if ((target.hp ?? 0) <= 0) return FX_RESULT.APPLIED; // no resurrection (deviation)
	target.hp = Math.min(target.hpMax ?? target.hp + damage, target.hp + damage); // :3534
	return FX_RESULT.APPLIED;
}

/**
 * The constitution-regen limb of Actor::InitStatsOnLoad
 * (Actor.cpp:3117–3125; rate from GetConHealAmount :3158–3169):
 * `if (rate && !(game->GameTime % rate)) NewBase(IE_HITPOINTS, 1)`.
 * InitStats runs on every RefreshEffects re-derivation (the
 * refreshActorEffects bracket of map.js), so the modulo lands +1 HP every
 * `rate` ticks. hpconbon.2da column 3 ("regen hp", Interface.cpp:4006) is
 * seconds; GemRB multiplies by its 10 Hz defaultTicksPerSec (:3166), the
 * sim multiplies by its logical tps — the same real-time seconds. The BG2
 * demo extraction ships no hpconbon.2da, so this is disc-silent and proven
 * by synthetic-table tests (the banter precedent).
 * Deviations: the PST TNO branch (`AREA_OVERRIDE` + protagonist,
 * :3161–3162) and the IWD2 RULES_3ED no-regen rule (Interface.cpp:3998–4002)
 * are dead data on BG2; the EE overhead "Heal: 1" text (:3119–3123) is
 * presentation (rule 5); and the rest fast-forward consumer
 * (Game.cpp:1457–1471 — regen effects heal-to-full, CON regen heals
 * add/HOUR) is unported because the sim has no rest loop.
 * Dead actors are not healed and the HP stay clamped to hpMax (same
 * deviation as fxRegeneration's).
 */
/**
 * Actor::GetConHealAmount (Actor.cpp:3158-3169): the CON regeneration rate in
 * ticks-per-HP — hpconbon.2da column 3 ("regen hp", seconds) × tps. The PST TNO
 * branch (AREA_OVERRIDE + protagonist) is dead data on BG2. Returns 0 when there
 * is no table / no CON regen. Feeds the AdvanceTime rest fast-forward heal.
 */
export function getConHealAmount(target, game) {
	if (!game) return 0;
	ensureHpConMod(game);
	const conmod = game.hpConMod;
	if (!conmod) return 0;
	const max = game.maximumAbility ?? 25; // Interface.cpp:1581 (BG2)
	const con = Math.max(0, Math.min(target.stats?.getStat(STAT.CON) ?? 0, max));
	const seconds = conmod[CON_HP_REGEN_COLUMN * (max + 1) + con] ?? 0;
	const tps = game.time?.ticksPerSec ?? DEFAULT_TICKS_PER_SEC;
	return seconds * tps; // :3166 rate *= defaultTicksPerSec
}

export function applyConRegen(target, game) {
	if (!game) return;
	ensureHpConMod(game); // lazy hpconbon.2da (GemRB loads it at interface init, Interface.cpp:112)
	const conmod = game.hpConMod;
	if (!conmod) return;
	const max = game.maximumAbility ?? 25; // Interface.cpp:1581 (BG2)
	const con = Math.max(0, Math.min(target.stats?.getStat(STAT.CON) ?? 0, max)); // :4009
	const seconds = conmod[CON_HP_REGEN_COLUMN * (max + 1) + con] ?? 0; // :4010
	if (!seconds) return; // :3119 `rate &&`
	const tps = game.time?.ticksPerSec ?? DEFAULT_TICKS_PER_SEC;
	const rate = seconds * tps; // :3166 rate *= defaultTicksPerSec (our ticks)
	if (game.gameTime % rate !== 0) return; // :3118 the modulo limb
	const hp = target.hp ?? 0;
	if (hp <= 0 || hp >= (target.hpMax ?? hp)) return;
	target.hp = hp + 1; // :3120 NewBase(IE_HITPOINTS, 1, MOD_ADDITIVE)
}

/**
 * State:Poisoned 0x19 = GemRB `fx_set_poisoned_state`
 * (FXOpcodes.cpp:1921–2024) — the damage twin of op 98's regen. Same
 * `Parameter4 || 1` cadence through `adjustedTimeStep` (the same
 * GetAdjustedTime Parameter1 quirk, Actor.cpp:11703) and the same RPD_MODE
 * switch, but poison does **not** share regen's clock:
 * - the tick gate is pure modulo `gameTime % (tmp × timeStep) === 0`
 *   (:2018–2021) — no Parameter5 clock and no `+1` drift, and a boundary
 *   time (including apply at gameTime 0) ticks **immediately**;
 * - `tmp === 0` (SECONDS with Parameter1 0) ticks on **every** pass —
 *   upstream has no clamp, ported verbatim;
 * - damage flows through the full `damageActor` pipeline as DAMAGE_POISON
 *   (0x20, :2024), so RESISTPOISON (op 173 feeding stat 74, `dmginfo.2da`
 *   row shared.js:543) reduces it — regen heals without ever passing
 *   through Damage.
 * Mode asymmetries vs regen (all cited at the switch below): ROUNDS deals
 * Parameter1 HP every round (non-EE branch :1972 — the EE Parameter3
 * rewrite is dead data on BG2, EnhancedEffects=0); SECONDS means "one HP
 * every Parameter1 rounds" (:1979–1981, interval = p1 × roundSec);
 * PERCENT (:1953–1964 + HandlePercentageDamage :958–968) stores the total
 * poison in Parameter5 — our `_poisonPool`, a sim-record side field like
 * regen's `_regenPoints` (the parsed record must not be mutated) — shrinks
 * it by the per-second points (Parameter1 rewritten at :964, `p1++`
 * on 0 :1957) and FX_ABORTs the effect once spent (:1961) — ported as
 * FX_RESULT.REMOVE, the sim's slot for upstream's unconditional
 * tombstone (deviation: FX_RESULT.ABORT here would keep a limited-mode
 * record queued, see effects.js).
 * Dedupe law (:1935–1939): with several poisons matching (Parameter1,
 * Parameter2[, Resource]) only the **last one** ticks. CountEffects
 * (EffectQueue.cpp:2211–2226) has **no** live filter — JUST_EXPIRED
 * tombstones count until Cleanup sweeps them — and compares Resource only
 * when the caller's is non-empty (0xffffffff params are wildcards);
 * GetEffectOrder (:2229–2239) matches the **opcode only**, 1-based, and
 * skips dead records (MATCH_LIVE_FX, macro at EffectQueue.cpp:1306).
 * Mixed-parameter poisons can therefore silence each other — upstream
 * quirk, ported verbatim. Note the first application runs before the
 * record joins the queue (Interface.cpp:3701–3717, mirrored in
 * `applyEffectOnTarget`), so a duplicate's first tick lands even upstream;
 * the suppression kicks in from the next refresh.
 * Deviations: STATE_DEAD reads the sim's dead flag (scriptable.js:459
 * precedent); the EE EXTSTATE_EYE_VENOM abort branch (:1928–1933) is
 * unported (EE-only, BG2 has no seven-eyes); the PI_POISONED portrait
 * icon (:1941–1945) is presentation (rule 5); SNAKE (:1986–1994) sets
 * IE_HELD + STATE_HELPLESS but skips its icons/SS_HELD/messages; ENVENOM
 * (:1999–2007) copies itself into a ConstitutionModifier applied directly
 * — equivalent inline `newStat(CON, p1, 0)` (the op-44 handler is
 * `makeMainStatModifier(STAT.CON)`, MAIN_ABILITY_OPCODES).
 */
function fxSetPoisonedState(fx, caster, target, game) {
	if (target.dead) return FX_RESULT.NOT_APPLIED; // :1924–1926 STATE_DEAD (deviation: sim flag)
	if (!target.stats) return FX_RESULT.NOT_APPLIED; // deviation (upstream Actor always has stats)
	const gameTime = game?.gameTime ?? 0;
	// :1935–1939 dedupe — CountEffects count (tombstones included, quirk).
	const effects = target.fxqueue?.effects ?? [];
	let count = 0;
	for (const other of effects) {
		if (other.opcode !== OPCODE_POISONED) continue; // MATCH_OPCODE
		if (fx.parameter1 !== 0xffffffff && other.parameter1 !== fx.parameter1) continue; // MATCH_PARAM1 (:2217 wildcard guard)
		if (fx.parameter2 !== 0xffffffff && other.parameter2 !== fx.parameter2) continue; // MATCH_PARAM2
		if (fx.resource && (other.resource ?? "") !== fx.resource) continue; // MATCH_RESREF (:2221)
		count++;
	}
	if (count > 1) {
		let order = 0; // GetEffectOrder: opcode-only, 1-based, live-only (:2231–2238)
		for (const other of effects) {
			if (other.opcode !== OPCODE_POISONED) continue;
			if ((other.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue; // MATCH_LIVE_FX (:2233/:1306)
			order++;
			if (other === fx) break;
		}
		if (order < count) return FX_RESULT.APPLIED; // :1937 — not the last one: no re-apply
	}
	target.stats.stateSet(STATE.POISONED); // :1940 STATE_SET(STATE_POISONED) (icon: deviation)
	const tps = game?.time?.ticksPerSec ?? DEFAULT_TICKS_PER_SEC;
	const roundSec = game?.time?.roundSec ?? 6; // Interface.cpp:903 (gametime.2da)
	const timeStep = adjustedTimeStep(target, (fx.parameter4 || 1) * tps); // :1949–1951
	const mode = fx.parameter2;
	let damage = 0; // :1947 `int damage`
	let tmp = fx.parameter1; // :1948 `tick_t tmp` (interval seconds; SNAKE/SEVEN keep/replace it)
	if (mode === RPD_MODE.PERCENT) {
		// :1953–1964 — HandlePercentageDamage converts once (FirstApply),
		// then the Parameter5 pool is maintained at each cadence boundary.
		if (fx._poisonPool === undefined) {
			const raw = Number.isFinite(fx.duration) ? fx.duration - gameTime : 0;
			const seconds = Math.max(1, Math.trunc(raw / tps)); // :962 (clamp: deviation — upstream divides by 0)
			const total = Math.trunc(((target.hpMax ?? 0) * fx.parameter1) / 100); // :963 MAXHITPOINTS × p1%
			fx._poisonPool = total; // :1956 Parameter5 = totalDamage
			let pts = Math.trunc(total / seconds); // :964 Parameter1 = damage/second
			if (pts === 0) pts = 1; // :1957 `if (p1 == 0) p1++`
			fx._poisonPts = pts;
		} else if (gameTime % timeStep === 0) {
			if ((fx._poisonPool | 0) <= 0) return FX_RESULT.REMOVE; // :1961 FX_ABORT — pool spent
			fx._poisonPool -= fx._poisonPts ?? 0; // :1962 (may go over-negative on the last tick — quirk)
		}
	}
	switch (mode) {
		case RPD_MODE.ROUNDS: // :1970–1973 — every round; BG2 deals p1 (non-EE; EE p3 dead on BG2)
			tmp = roundSec;
			damage = fx.parameter1;
			break;
		case RPD_MODE.TURNS: // :1974–1977 — turn = roundSec × ROUNDS_PER_TURN
			tmp = roundSec * ROUNDS_PER_TURN;
			damage = fx.parameter1;
			break;
		case RPD_MODE.SECONDS: // :1978–1981 — one point every p1 rounds (p1=0 → tmp=0, ticks every pass)
			tmp = fx.parameter1 * roundSec;
			damage = 1;
			break;
		case RPD_MODE.PERCENT: // :1982–1985 (PERCENT/POINTS fallthrough)
		case RPD_MODE.POINTS: // PERCENT's p1 was rewritten to per-second points at :964
			tmp = 1;
			damage = mode === RPD_MODE.PERCENT ? (fx._poisonPts ?? 0) : fx.parameter1;
			break;
		case RPD_MODE.SNAKE: // :1986–1994 — IWD2 snakebite: held, not damaged (tmp stays p1, damage 0)
			target.stats.statSet(STAT.HELD, 1); // :1987 STAT_SET(IE_HELD, 1)
			target.stats.stateSet(STATE_HELPLESS); // :1990 STATE_SET(STATE_HELPLESS) (icons/SS_HELD/messages: deviation)
			break;
		case RPD_MODE.SEVEN: // :1995–1998 — p1 points every Parameter3 seconds
			tmp = fx.parameter3;
			damage = fx.parameter1;
			break;
		case RPD_MODE.ENVENOM: // :1999–2007 — direct CON hit, no queued copy (deviation: inline)
			target.stats.newStat(STAT.CON, fx.parameter1, 0); // CreateEffectCopy(→ op 44, p1, 0) + ApplyEffect
			damage = 0; // :2006
			tmp = 1; // :2007
			break;
		default: // :2011–2014 — one point per second
			tmp = 1;
			damage = 1;
			break;
	}
	tmp = Math.trunc(tmp * timeStep); // :2018 "all damage is at least one second apart"
	if (tmp && gameTime % tmp !== 0) return FX_RESULT.APPLIED; // :2019–2021 — off-boundary: tick skipped, no drift
	if (damage) damageActor(target, damage, DAMAGE_TYPE_POISON, caster ?? undefined, 0, game); // :2023–2024
	return FX_RESULT.APPLIED;
}

/**
 * Cure:Poison 0x0b = GemRB `fx_cure_poisoned_state` (FXOpcodes.cpp:1360–1368):
 * `BASE_STATE_CURE(STATE_POISONED)` clears the base-state bit (so an equip
 * that poisons on wear re-applies cleanly next refresh), then
 * `fxqueue.RemoveAllEffects(fx_poisoned_state_ref)` tombstones **every**
 * State:Poisoned effect regardless of parameters — the sim's
 * opcode-keyed `removeAllEffectsByOpcode` (the Haste/Slow removal seam).
 * Returns FX_NOT_APPLIED (:1367): the cure itself is never queued.
 * Deviation: the PI_POISONED portrait-icon sweep (:1366) is presentation.
 */
function fxCurePoisonedState(_fx, _caster, target) {
	target.stats?.baseStateCure(STATE.POISONED); // :1364
	target.fxqueue?.removeAllEffectsByOpcode(OPCODE_POISONED); // :1365
	return FX_RESULT.NOT_APPLIED; // :1367
}

/**
 * PoisonResistanceModifier 0xad = GemRB `fx_poison_resistance_modifier`
 * (FXOpcodes.cpp:5286–5295): STAT_MOD(IE_RESISTPOISON) ≡
 * `NewStat(stat, Parameter1, Parameter2)` (EffectQueue.h:101) — Parameter2
 * is the MOD_* type. The EE branch hard-coding MOD_ADDITIVE (:5288–5290)
 * is dead data on BG2. Feeds RESISTPOISON (stat 74); `damageActor`'s
 * dmginfo pipeline (round 45) reduces DAMAGE_POISON hits through it.
 * Returns FX_APPLIED (:5294 — not PERMANENT: a non-permanent record then
 * re-applies each refresh, idempotent under the stat-reset law).
 */
function fxPoisonResistanceModifier(fx, _caster, target) {
	target.stats?.newStat(STAT.RESISTPOISON, fx.parameter1, fx.parameter2); // :5293
	return FX_RESULT.APPLIED; // :5294
}

/**
 * State:Helpless (Sleep) #39 — `fx_set_unconscious_state`
 * (FXOpcodes.cpp:2203–2243). Sets STATE_HELPLESS|STATE_SLEEP (constants.js);
 * STATE_SLEEP feeds the auto-hit limb (Actor.cpp:7568 via
 * `combat.js immobileTarget`) and blocks scripted actions (STATE_HELPLESS).
 * Deviations: the EE SS_BLOODRAGE early-out (:2205–2207) and IWD2
 * RULES_3ED elven immunity (:2210–2213) are dead on BG2 (no spell-state
 * feature exists to test against either); the FirstApply branch (:2215–2222)
 * copies the stance, plays the sleep animation and queues a
 * `fx_animation_stance_ref` DELAY_LIMITED standUp at (Duration−GameTime)/tps
 * — the stance/animation system is unported, so the visual and the
 * on-time stand-up pass are absent (the duration itself expires the state);
 * :2228–2230 adds SS_NOAWAKE + EXTSTATE_DOESNT_AWAKEN_ON_DAMAGE **always** on
 * BG2 (`HAS_EE_EFFECTS` false — upstream's comment notes the handler sets
 * both bits while "awaken" clears only the sleep one), and the sim has no
 * wake-on-damage path to suppress, so there is nothing to model; SS_PRONE
 * for EE variable-duration records (:2231–2233) unported; the PI_SLEEP
 * portrait icon (:2238) is presentation (rule 5); InterruptCasting (:2240)
 * has no cast-in-progress to interrupt in the sim.
 */
function fxSetUnconsciousState(fx, _caster, target) {
	if (!target.stats) return FX_RESULT.NOT_APPLIED; // deviation (upstream Actor always has stats)
	if ((fx.timingMode & 0xff) === FX_DURATION.INSTANT_PERMANENT) {
		target.stats.baseStateSet(STATE_HELPLESS | STATE_SLEEP); // :2225 BASE_STATE_SET
	} else {
		target.stats.stateSet(STATE_HELPLESS | STATE_SLEEP); // :2227
	}
	return FX_RESULT.PERMANENT; // :2242 — re-asserted every refresh pass until the duration expires
}

/**
 * ToHitModifier #54 (FXOpcodes.cpp:2551–2579): the to-hit bonus feeding the
 * ToHitStats stack — Bless-style "+1 to hit". Upstream the stack is
 * ToHitStats (CombatInfo.cpp): ADDITIVE/unknown p2 → `HandleFxBonus(p1,
 * permanent)` (:278–295; permanent = `SetBase(base + mod)` which writes
 * BaseStats[IE_TOHIT] :230–233, transient = `SetFxBonus(mod, 0)` — the
 * cumulative fxBonus slot that lands in GetTotal); MOD_ABSOLUTE rewrites
 * the base (permanent, :2561–2568) or turns the absolute target into an fx
 * bonus relative to the current base (transient — upstream's own
 * "chicken-and-egg … order of application" FIXME, :2565); MOD_PERCENT does
 * the same with `GetBase()*p1/100` integer division (:2569–2576).
 * Form law (the one translation all sign flips follow): GemRB adds the
 * stack to the d20 roll (`roll + tohit > defense`, Actor.cpp:7574, bonus
 * form — bigger hits better), our hit check keeps the classic THAC0 form
 * (`d20 + defense ≥ thac0`, combat.js:136) — so every GemRB bonus delta
 * lands NEGATED on the threshold. That means: the transient writes go into
 * STAT.TOHIT as bonus-form values (combat.js subtracts them), while the
 * SetBase branches rewrite the threshold-form `target.thac0` field with the
 * delta flipped (and the absolute branches with the literal value, the
 * bonus↔threshold offset being unmodeled). Same flip law as the weapon's
 * THAC0Bonus (combat.js:97–104).
 * Deviations:
 * - The sim keeps the ToHit base on the plain `target.thac0` field
 *   (BaseStats[IE_TOHIT] stand-in; StatTable migration backlog), so
 *   STAT.TOHIT holds only the fx/generic bonus stack and the SetBase
 *   branches rewrite the field.
 * - MOD_PERCENT's GetBase arithmetic runs on that threshold-form field;
 *   upstream computes on the bonus-form base. No BG2 disc record uses
 *   op54 p2=1/2 (they are the exotic branches), so the synthetic tests
 *   pin our literal-form translation; the additive law — the one Bless
 *   and every real record use — is exact.
 * - `Actor::IsReverseToHit()` is TRUE on BG2 (gemrb.ini:146 → Actor.cpp:1673):
 *   ToHitStats::HandleFxBonus stores SetBase(base − mod) / SetFxBonus(−mod)
 *   (CombatInfo.cpp:278–294). This handler implements that BG2 arm translated
 *   into our threshold form (the IWD2 false-branch would add instead).
 * - Upstream's switch lets unknown p2 fall into the additive branch
 *   (`default:` before `case MOD_ADDITIVE`, :2557–2558) — copied verbatim.
 * - The EffectDesc carries EFFECT_SPECIAL_UNDO (FXOpcodes.cpp:760); no
 *   undo chain is modeled in our queue (same as every other opcode here).
 */
function fxToHitModifier(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	const permanent = fx.timingMode === FX_DURATION.INSTANT_PERMANENT;
	const base = target.thac0 ?? 0; // ≡ ToHit.GetBase() == BaseStats[IE_TOHIT]
	switch (fx.parameter2) {
		case MOD_TYPE.ABSOLUTE: // :2561–2568
			if (permanent) {
				target.thac0 = fx.parameter1; // ToHit.SetBase(p1) — literal
			} else {
				// SetFxBonus(p1 − GetBase(), 0) negated for our slot form:
				// the net threshold becomes p1 (combat.js subtracts the slot).
				stats.newStat(STAT.TOHIT, base - fx.parameter1, MOD_TYPE.ADDITIVE);
			}
			break;
		case MOD_TYPE.PERCENT: {
			// :2569–2576; C++ int division truncates toward zero and the
			// total can go negative, so Math.trunc not Math.floor.
			const percentage = Math.trunc((base * fx.parameter1) / 100);
			if (permanent) target.thac0 = percentage;
			else stats.newStat(STAT.TOHIT, base - percentage, MOD_TYPE.ADDITIVE);
			break;
		}
		default: // MOD_ADDITIVE and every unknown p2 — :2557–2560
			if (permanent) {
				// SetBase(base + mod) flipped for the threshold form:
				// +1 to hit is THAC0 −1.
				target.thac0 = base - fx.parameter1;
			} else {
				// SetFxBonus(mod, 0): cumulative, bonus form; our recompute
				// law re-applies live effects onto a clean base each pass
				// (stat-mods spec), combat.js flips the sign at the check.
				stats.newStat(STAT.TOHIT, fx.parameter1, MOD_TYPE.ADDITIVE);
			}
	}
	return FX_RESULT.PERMANENT; // :2578
}

/**
 * Opcode 263 BackstabModifier (FXOpcodes.cpp:7261–7272): `STAT_MOD
 * (IE_BACKSTABDAMAGEMULTIPLIER)` — plain `NewStat(56, p1, p2)` (EffectQueue.
 * h:101–102), FX_APPLIED (not PERMANENT: stat 56 keeps no saved base to
 * rewrite, same rule as op 31). Upstream's first act is a timing rewrite
 * `INSTANT_PERMANENT → INSTANT_PERMANENT_AFTER_BONUSES` (:7266–7267, "this
 * is how it is done in the original engine, i don't know why") — a
 * **deviation skip**: our recompute law re-applies every live effect onto
 * the clean base after ResetStats (stat-mods spec), which already lands
 * after the stat bonuses the rewrite defers past; no observable difference.
 * Its only reader is the invisible-attacker arm of Actor::GetDefense —
 * unsigned `GetStat(IE_BACKSTABDAMAGEMULTIPLIER) > 1` (Actor.cpp:7290) —
 * and nothing on the demo disc (KEY indexes zero ITM/SPL/EFF, and CREs
 * carry no seed byte) ever raises it above 0, so the arm is
 * synthetic-record proven like the sleep and poison laws.
 */
function fxBackstabModifier(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	stats.newStat(STAT.BACKSTABDAMAGEMULTIPLIER, fx.parameter1, fx.parameter2);
	return FX_RESULT.APPLIED; // FXOpcodes.cpp:7272
}

/**
 * CastingSpeedModifier, op 189 (FXOpcodes.cpp:238, effects.ids:191 `0xbd`):
 * STAT_MOD(IE_MENTALSPEED) = NewStat (EffectQueue.h:101), returns FX_APPLIED.
 * The Parameter2==2 casting-time cap is consumed separately in SpellCast
 * (spellCastingTicks), not here — upstream handles it "in the user".
 */
function fxCastingSpeedModifier(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	stats.newStat(STAT.MENTALSPEED, fx.parameter1, fx.parameter2);
	return FX_RESULT.APPLIED;
}

/**
 * State:Stun, op 45 (FXOpcodes.cpp:2397 fx_set_stun_state, effects.ids:47):
 * dead or cutscene → NOT_APPLIED (:2402); else STATE_SET(STATE_STUNNED) (:2424)
 * and FX_APPLIED. STATE_STUNNED is part of STATE_STILL, so isImmobile /
 * immobileTarget pick it up (no movement, auto-hit). The IWD2 bloodrage /
 * EE eye-fort / power-word-stun (Parameter2==2) limbs are dead on BG2; the
 * portrait icon (:2425) and SS_AWAKE (Parameter2==1) are presentation/IWD.
 */
function fxSetStunState(_fx, _caster, target, game) {
	if (target.dead || game?.cutSceneMode) return FX_RESULT.NOT_APPLIED; // :2402
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	stats.stateSet(STATE.STUNNED); // :2424
	return FX_RESULT.APPLIED;
}

/**
 * Cure:Stun, op 46 (FXOpcodes.cpp:2437 fx_cure_stun_state, effects.ids:48):
 * BASE_STATE_CURE(STATE_STUNNED) + RemoveAllEffects(State:Stun) +
 * RemoveAllEffects(State:HoldNoIcon); the portrait-icon sweeps are
 * presentation. Returns FX_NOT_APPLIED (instant cure, never sticks).
 */
function fxCureStunState(_fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.baseStateCure(STATE.STUNNED);
	stats.stateCure(STATE.STUNNED); // immediate modified cure (makeStateCure convention)
	target.fxqueue?.removeAllEffectsByOpcode(OPCODE_STUN);
	target.fxqueue?.removeAllEffectsByOpcode(OPCODE_HOLD_NO_ICON);
	return FX_RESULT.NOT_APPLIED;
}

/**
 * EffectQueue::match_ids (EffectQueue.cpp:180–241) — the IDS-targeting gate used
 * by Hold and the apply-effect family. value 0 = no restriction. table selects
 * the stat: 0 faction, 1 team, 2 EA, 3 general, 4 race, 5 class, 6 specific,
 * 7 gender, 8 alignment (two 4-bit bands), 9 classmask. Deviations: class (5)
 * and classmask (9) need GetActiveClass/GetClassMask (unported) → no match; the
 * GEN_DEAD PST hack in the general arm is dead on BG2; EA uses the port's
 * Allegiance equality convention (script-triggers.js).
 */
export function matchIds(target, table, value) {
	if (value === 0) return true; // :182 no restriction
	const stats = target.stats;
	let stat;
	switch (table) {
		case 0:
			stat = STAT.FACTION;
			break;
		case 1:
			stat = STAT.TEAM;
			break;
		case 2:
			return (target.allegiance ?? 0) === value; // ID_Allegiance
		case 3:
			stat = STAT.GENERAL;
			break;
		case 4:
			stat = STAT.RACE;
			break;
		case 5:
			return false; // IE_CLASS / GetActiveClass unported
		case 6:
			stat = STAT.SPECIFIC;
			break;
		case 7:
			stat = STAT.SEX;
			break;
		case 8: {
			const align = stats?.getStat(STAT.ALIGNMENT) ?? 0;
			const lo = value & 15;
			if (lo && lo !== (align & 15)) return false;
			const hi = value & 0xf0;
			if (hi && hi !== (align & 0xf0)) return false;
			return true;
		}
		case 9:
			return false; // GetClassMask unported
		default:
			return false;
	}
	return (stats?.getStat(stat) ?? 0) === value;
}

/**
 * State:Hold, op 175 / State:Hold2 op 185 (FXOpcodes.cpp:5346 fx_hold_creature,
 * effects.ids:177/187): dead → NOT_APPLIED; the IWD2 FreeAction/BloodRage/Aegis
 * spell-state gates are dead on BG2; match_ids gates the IDS targeting; then
 * STAT_SET(IE_HELD, 1) and FX_APPLIED. IE_HELD feeds isImmobile (no movement,
 * auto-hit); like Stun it does not set STATE_HELPLESS, so scripts still tick.
 * SS_HELD spell state + portrait icon are unported/presentation.
 */
function fxHoldCreature(fx, _caster, target) {
	if (target.dead) return FX_RESULT.NOT_APPLIED; // STATE_GET(STATE_DEAD)
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	if (!matchIds(target, fx.parameter2, fx.parameter1)) return FX_RESULT.NOT_APPLIED;
	stats.newStat(STAT.HELD, 1, MOD_TYPE.ABSOLUTE); // STAT_SET(IE_HELD, 1)
	return FX_RESULT.APPLIED;
}

/**
 * Cure:Hold, op 162 (FXOpcodes.cpp:5124 fx_cure_hold_state, effects.ids:164):
 * RemoveAllEffects(State:Hold op175) + RemoveAllEffects(State:HoldNoIcon op109);
 * the portrait-icon sweep is presentation. Upstream quirk kept: it does NOT
 * remove State:Hold2 (op185). Removing the source effects lets IE_HELD clear on
 * the next refresh (ResetStats copies Base → Modified). Returns FX_NOT_APPLIED.
 */
function fxCureHoldState(_fx, _caster, target) {
	target.fxqueue?.removeAllEffectsByOpcode(OPCODE_HOLD);
	target.fxqueue?.removeAllEffectsByOpcode(OPCODE_HOLD_NO_ICON);
	return FX_RESULT.NOT_APPLIED;
}

/**
 * State:Panic (fear), op 24 (FXOpcodes.cpp:1868 fx_set_panic_state,
 * effects.ids:26): sets STATE_PANIC (base for INSTANT_PERMANENT, modified
 * otherwise) and makes the target flee — RunAwayFromNoInterrupt from the caster
 * when there is one, else RandomWalk — re-queued every round so expiry can take
 * effect. The IWD2 bloodrage / EE eye-mind limbs are dead on BG2; the party
 * deselect + panic verbal constant are presentation. Deviations: the flee is
 * queued via queueActions (upstream AddActionInFront) after releasing the
 * current panic-marked action (int2==1); FirstApply is tracked with a record
 * marker (the port does not carry fx.FirstApply).
 */
function fxSetPanicState(fx, caster, target, game) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT) stats.baseStateSet(STATE.PANIC);
	else stats.stateSet(STATE.PANIC); // :1884–1888
	// "run away and reevaluate every round" (:1892): FirstApply || Ticks % round.
	const roundSize = game?.time?.roundSize ?? ROUND_SIZE_TICKS;
	if (!fx._panicArmed || (target.ticks ?? 0) % roundSize === 0) {
		fx._panicArmed = true;
		if (target.currentAction?.action?.int2 === 1) target.releaseCurrentAction?.(); // :1909–1911
		const action = caster
			? { name: "RunAwayFromNoInterrupt", int0: roundSize, objects: [caster], int2: 1 }
			: { name: "RandomWalk", int0: roundSize, int2: 1 };
		target.queueActions?.([action], game);
	}
	return FX_RESULT.PERMANENT; // :1917
}

// miscrule.2da TURN_DEATH_LVL_MOD / TURN_PANIC_LVL_MOD (unhardcoded/shared).
const TURN_DEATH_LVL_MOD = 7;
const TURN_PANIC_LVL_MOD = 3;

/**
 * Actor::Turn (Actor.cpp:5387–5453) — the turn-undead resolution. A turn level
 * (the cleric's IE_TURNUNDEADLEVEL or the effect's Parameter1) + RAND(0,3) is
 * compared against the target's level + the death/panic modifiers: an undead at
 * or above the death threshold is destroyed (an evil cleric would control it —
 * the control_creature effect is an unported follow-up, so it falls through to
 * Die like BG1), at or above the panic threshold it panics. A non-undead is only
 * affected by an evil cleric with a paladin level (GetPaladinLevel seam).
 * Deviations: CanSee is simplified to "cleric alive + not invisible to the
 * target" (the LOS/range legs are unported); the evil-cleric control effect and
 * the paladin class level are follow-ups.
 */
export function turnUndead(target, cleric, baseTurn, game) {
	if (!baseTurn || !cleric || cleric.dead) return; // :5393
	if (isInvisibleTo(cleric, target)) return; // :5398 CanSee (simplified)
	const evilcleric = (cleric.allegiance ?? cleric.stats?.getStat(STAT.EA) ?? 0) >= EA.EVILCUTOFF; // :5403
	const level = target.level ?? 1; // :5408 GetXPLevel
	const turnlevel = baseTurn + roll(game?.rng ?? Math.random, 1, 4, -1); // :5409 RAND(0,3)
	const general = target.stats?.getStat(STAT.GENERAL) ?? 0;
	if (general !== GEN_UNDEAD) {
		// :5412–5424 non-undead: only an evil cleric with a paladin level turns.
		const paladinLevel = target.paladinLevel ?? 0; // GetPaladinLevel seam
		if (!(evilcleric && paladinLevel)) return;
		target.addTrigger?.(TRIGGER_TURNEDBY, cleric.globalId);
		if (turnlevel >= paladinLevel + TURN_DEATH_LVL_MOD) {
			fxSetPanicState({ timingMode: FX_DURATION.INSTANT_LIMITED }, cleric, target, game);
		}
		return;
	}
	// :5428 undead.
	target.addTrigger?.(TRIGGER_TURNEDBY, cleric.globalId);
	if (turnlevel >= level + TURN_DEATH_LVL_MOD) {
		if (evilcleric) {
			// :5434–5446 an evil cleric controls the undead instead of destroying
			// it: control_creature (op 241, the charm handler) with the GEN_UNDEAD
			// race gate, dire-charm Parameter2=3, 10 rounds. control_undead is the
			// fallback when control_creature is absent (both map to charm here).
			const controlFx = {
				opcode: 241,
				target: 2,
				parameter1: GEN_UNDEAD,
				parameter2: 3,
				timingMode: FX_DURATION.INSTANT_LIMITED,
				duration: (game?.time?.roundSec ?? 6) * 10, // :5441 round_sec * 10
				resistance: 0,
				probabilityRangeMin: 0,
				probabilityRangeMax: 100,
				diceThrown: 0,
				diceSides: 0,
				savingThrowType: 0,
				savingThrowBonus: 0,
				isVariable: 0,
				caster: cleric,
			};
			ensureFxqueue(target).applyEffectOnTarget(controlFx, target, game);
			return;
		}
		die(target); // :5448 good cleric destroys
	} else if (turnlevel >= level + TURN_PANIC_LVL_MOD) {
		// :5449 panic.
		fxSetPanicState({ timingMode: FX_DURATION.INSTANT_LIMITED }, cleric, target, game);
	}
}

/**
 * TurnUndead / RetreatFrom2, op 110 (FXOpcodes.cpp:3683 fx_turn_undead, BG2
 * effects.ids 0x6e RetreatFrom2 — the PST opcode reused for turning). The
 * IE_NOTURNABLE gate and self-target refuse (:3685); Parameter1 overrides the
 * turn level, else the caster's IE_TURNUNDEADLEVEL (:3688–3695). FX_APPLIED.
 */
function fxTurnUndead(fx, caster, target, game) {
	if ((target.stats?.getStat(STAT.NOTURNABLE) ?? 0) || caster === target) {
		return FX_RESULT.NOT_APPLIED; // :3685
	}
	const turnlevel = fx.parameter1 || (caster?.stats?.getStat(STAT.TURNUNDEADLEVEL) ?? 0);
	turnUndead(target, caster, turnlevel, game);
	return FX_RESULT.APPLIED; // :3697
}

/**
 * State:Charmed, op 5 (FXOpcodes.cpp:1141 fx_set_charmed_state, effects.ids:5):
 * the target's EA flips to the caster's side for the duration. Parameter1 is a
 * GENERAL race gate; Parameter2 selects the charm flavor (0/1 charmed neutral/
 * hostile, 2/3 dire, 4 domination, 5 thrall; 1000+ are the no-message twins).
 * FirstApply clears the target's actions and records the caster-enemy / player-
 * charmed flags in DiceThrown/DiceSides (read back on refresh). Only the newest
 * charm effect applies (CountEffects/GetEffectOrder). The IE_EA stat is set via
 * setStat (resetStats restores it on expiry); actor.allegiance — the sim's EA
 * store — is flipped too and restored on the expiry pass from fx._charmEA.
 * Deviations: the IWD2 SS_BLOODRAGE/SS_PROTFROMEVIL/SevenEyes gates and the
 * SS_DOMINATION spell-state are unported (no spell-state system); the charm
 * message is host-side; allegiance restoration on cure-removal (tombstone without
 * an expiry handler pass) is a follow-up.
 */
function fxSetCharmedState(fx, caster, target, game) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	// Expiry pass: the handler still runs on the pass that tombstones the effect;
	// restore the pre-charm allegiance (the IE_EA stat is restored by resetStats).
	if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) {
		if (fx._charmEA !== undefined) target.allegiance = fx._charmEA;
		return FX_RESULT.NOT_APPLIED;
	}
	if (fx.parameter1 && stats.getStat(STAT.GENERAL) !== fx.parameter1) {
		return FX_RESULT.NOT_APPLIED; // :1155 GENERAL gate
	}
	// Suppress all but the newest charm effect (:1166-1169).
	const count = target.fxqueue.countEffects(OPCODE_CHARM);
	if (count > 1 && target.fxqueue.getEffectOrder(OPCODE_CHARM, fx) < count) {
		return FX_RESULT.PERMANENT;
	}
	let casterenemy;
	let playercharmed;
	if (fx.firstApply) {
		target.stop?.(); // :1175 ClearActions — the charmed target forgets its action
		const casterEA = caster?.allegiance ?? caster?.stats?.getStat?.(STAT.EA) ?? EA.NEUTRAL;
		casterenemy = casterEA > EA.GOODCUTOFF; // :1182
		playercharmed = !!target.isPC || (game?.party?.includes(target) ?? false);
		fx.diceThrown = casterenemy ? 1 : 0; // :1186
		fx.diceSides = playercharmed ? 1 : 0; // :1189
		fx._charmEA = target.allegiance; // original allegiance, restored on expiry
	} else {
		casterenemy = !!fx.diceThrown;
		playercharmed = !!fx.diceSides;
	}
	const mode = (fx.parameter2 ?? 0) % 1000; // 1000+ = no-message twins
	if ((mode === 1 || mode === 3 || mode === 4) && !playercharmed) {
		target.allegiance = EA.ENEMY; // :1209/1223/1237 SetBaseNoPCF(IE_EA, EA_ENEMY)
	}
	if (mode === 5) {
		// thrall (:1242-1249): EA_ENEMY + IE_THRULLCHARM, no STATE_CHARMED
		stats.setStat(STAT.EA, EA.ENEMY);
		stats.setStat(STAT.THULLCHARM, 1);
		target.allegiance = EA.ENEMY;
		return FX_RESULT.PERMANENT;
	}
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT) stats.baseStateSet(STATE.CHARMED);
	else stats.stateSet(STATE.CHARMED); // :1253 STATE_SET(STATE_CHARMED)
	const ea = playercharmed
		? casterenemy
			? EA.CHARMEDPC
			: EA.CHARMED
		: casterenemy
			? EA.ENEMY
			: EA.CHARMED; // :1254-1258
	stats.setStat(STAT.EA, ea);
	target.allegiance = ea;
	return FX_RESULT.PERMANENT; // :1260
}

/**
 * State:Feeblemind, op 76 (FXOpcodes.cpp:3126 fx_set_feebleminded_state,
 * effects.ids:78): STATE_SET(STATE_FEEBLE) + STAT_SET(IE_INT, 3) — the target's
 * intellect is irrevocably dropped to 3 while the effect lives. Always
 * FX_APPLIED (stays queued, re-asserted each refresh) because the INT write
 * "wouldn't be easily cured if it would go away after irrevocably altering
 * another stat" (:3133). The EE portrait icon is presentation.
 */
function fxSetFeeblemindedState(_fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	stats.stateSet(STATE.FEEBLE); // :3129
	stats.newStat(STAT.INT, 3, MOD_TYPE.ABSOLUTE); // STAT_SET(IE_INT, 3) :3130
	return FX_RESULT.APPLIED; // :3136
}

/**
 * Cure:Feeblemind, op 77 (FXOpcodes.cpp:3141 fx_cure_feebleminded_state,
 * effects.ids:79): BASE_STATE_CURE(STATE_FEEBLE) + RemoveAllEffects(State:
 * Feeblemind op76); the portrait-icon sweep is presentation. Removing the source
 * effect lets both STATE_FEEBLE and the INT=3 write revert on the next refresh
 * (ResetStats copies Base → Modified). The base+modified cure follows the port's
 * makeStateCure immediate-cure convention. Returns FX_NOT_APPLIED.
 */
function fxCureFeeblemindedState(_fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.baseStateCure(STATE.FEEBLE);
	stats.stateCure(STATE.FEEBLE);
	target.fxqueue?.removeAllEffectsByOpcode(OPCODE_FEEBLEMIND);
	return FX_RESULT.NOT_APPLIED;
}

/**
 * Overlay:Web, op 157 (FXOpcodes.cpp:5051 fx_set_web_state, effects.ids:159):
 * STAT_SET_PCF(IE_WEB, 1) + STAT_SET(IE_HELD, 1) + STATE_SET(STATE_HELPLESS),
 * FX_APPLIED. Unlike Hold/Stun, web ALSO sets STATE_HELPLESS, so the entangled
 * target skips scripts (Map.cpp:509) as well as being immobile (IE_HELD). The
 * IWD2 FreeAction/Aegis spell-state gates and SS_WEB are dead/unported on BG2;
 * the IE_WEB PCF (web overlay animation) is presentation. No dedicated cure
 * opcode — the effect expires by duration (FreeAction op 163 only clears
 * movement modifiers, fx_cure_slow_state :5140).
 */
function fxSetWebState(_fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	stats.newStat(STAT.WEB, 1, MOD_TYPE.ABSOLUTE); // STAT_SET_PCF(IE_WEB, 1) :5058
	stats.newStat(STAT.HELD, 1, MOD_TYPE.ABSOLUTE); // STAT_SET(IE_HELD, 1) :5059
	stats.stateSet(STATE.HELPLESS); // STATE_SET(STATE_HELPLESS) :5060
	return FX_RESULT.APPLIED; // :5061
}

/**
 * Overlay:MinorGlobe, op 155 (FXOpcodes.cpp:5027 fx_set_minorglobe_state): the
 * globe vanishes on death; STAT_BIT_OR_PCF(IE_MINORGLOBE, 1) sets the bit-0 globe
 * marker, FX_APPLIED. The resisted levels are the live op-102 records (the
 * absorption gate reads them, not this bitmask — round 245), so the marker is
 * presentation-only here. The PCF (globe overlay animation) is presentation.
 */
function fxSetMinorglobeState(_fx, _caster, target) {
	if (target.dead) return FX_RESULT.NOT_APPLIED; // :5030 globe vanishes on death
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.newStat(STAT.MINORGLOBE, 1, MOD_TYPE.OR); // STAT_BIT_OR_PCF(IE_MINORGLOBE, 1) :5035
	return FX_RESULT.APPLIED; // :5036
}

/**
 * Overlay:ShieldGlobe, op 156 (FXOpcodes.cpp:5040 fx_set_shieldglobe_state): the
 * shield vanishes on death; STAT_SET_PCF(IE_SHIELDGLOBE, 1), FX_APPLIED.
 * IE_SHIELDGLOBE has no C++ consumer — a pure marker / presentation (the actual
 * spell-shield absorption is the decrementing op-201 record).
 */
function fxSetShieldglobeState(_fx, _caster, target) {
	if (target.dead) return FX_RESULT.NOT_APPLIED; // :5043 shield vanishes on death
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.newStat(STAT.SHIELDGLOBE, 1, MOD_TYPE.ABSOLUTE); // STAT_SET_PCF(IE_SHIELDGLOBE, 1) :5046
	return FX_RESULT.APPLIED; // :5047
}

/**
 * LoreModifier, op 21 (FXOpcodes.cpp:1804 fx_lore_modifier, effects.ids:23):
 * NewBase/NewStat(IE_LORE, Parameter1, Parameter2) by timing mode, FX_PERMANENT.
 * Parameter2==2 is "guaranteed identification" — rewritten to absolute 100
 * (:1810-1813). Same shape as the main-ability *Modifier family.
 */
function fxLoreModifier(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	let mode = fx.parameter2;
	let value = fx.parameter1;
	if (mode === 2) {
		mode = MOD_TYPE.ABSOLUTE; // :1811 guaranteed identification
		value = 100; // :1812
	}
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT) stats.newBase(STAT.LORE, value, mode);
	else stats.newStat(STAT.LORE, value, mode);
	return FX_RESULT.PERMANENT; // :1819
}

/**
 * ForceSurgeModifier, op 280 (FXOpcodes.cpp:7587 fx_force_surge_modifier):
 * STAT_MOD_VAR(IE_FORCESURGE, MOD_ABSOLUTE) — the _VAR macro swaps value/mode
 * (EffectQueue.h:102): NewStat(IE_FORCESURGE, MOD_ABSOLUTE, Parameter2), so the
 * value is the MOD_ABSOLUTE constant and Parameter2 is the mod type. FX_APPLIED.
 * The stat feeds the wild-magic force-surge check (surge mechanic unported).
 */
function fxForceSurgeModifier(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED; // plain mobs carry no StatTable
	stats.newStat(STAT.FORCESURGE, MOD_TYPE.ABSOLUTE, fx.parameter2 ?? MOD_TYPE.ADDITIVE);
	return FX_RESULT.APPLIED; // :7591
}

/**
 * WildSurgeModifier, op 281 (FXOpcodes.cpp:7595 fx_wild_surge_modifier):
 * STAT_MOD(IE_SURGEMOD) — NewStat(IE_SURGEMOD, Parameter1, Parameter2).
 * FX_APPLIED. The stat feeds the wild-magic surge check (surge mechanic unported).
 */
function fxWildSurgeModifier(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.newStat(STAT.SURGEMOD, fx.parameter1, fx.parameter2 ?? MOD_TYPE.ADDITIVE);
	return FX_RESULT.APPLIED; // :7600
}

/**
 * EFFECT_TAMING opcodes (EffectQueue.h:153; the FXOpcodes.cpp effectnames[]
 * flag column), mapped to BG2 numbers via unhardcoded/bg2/effects.ids (the
 * round-267 opcode-numbering dig): CastFromList 0xd6, CastSpellOnCondition
 * 0xe8, CreateContingency 0xea, Cure:Death 0x20, FindFamiliar 0xc0,
 * Sequencer:Create 0x101, Sequencer:Store 0x100.
 */
export const TAMING_OPCODES = new Set([0xd6, 0xe8, 0xea, 0x20, 0xc0, 0x101, 0x100]);

/** Spell::ContainsTamingOpcode (Spell.cpp:373–384): any feature whose opcode
 * carries EFFECT_TAMING (EffectQueue::IsTamingOpcode, EffectQueue.cpp:2354)
 * disables wild surges for the whole spell. */
export function containsTamingOpcode(spell) {
	for (const header of spell?.extHeaders ?? []) {
		for (const fx of header.effects ?? []) {
			if (TAMING_OPCODES.has(fx.opcode)) return true;
		}
	}
	return false;
}

/**
 * GameData::GetSurgeSpell (GameData.cpp:772–789): wildmag.2da rows →
 * {spell (col 0 SPELL), message (col 1 STRREF)}. wildmag.2da is a GemRB engine
 * file (unhardcoded/bg2/wildmag.2da, vendored under core data/), so it parses
 * synchronously from the vendored bytes; a host/test may inject game.surgeTable
 * to override. The COMMENT column is ignored (:782).
 */
export function ensureSurgeTable(game) {
	if (!game || game.surgeTable) return;
	const text = UNHARDCODED_BG2["wildmag.2da"];
	if (!text) return;
	const table = parse2da(text, "wildmag");
	const rows = [];
	for (let i = 0; i < table.rowCount; i++) {
		const row = table.getRowByIndex(i) ?? [];
		rows.push({ spell: (row[0] ?? "").toUpperCase(), message: row[1] ?? "*" });
	}
	game.surgeTable = rows;
}

/** Actor::GetCasterLevel (Actor.cpp:5296) = GetBaseCasterLevel + CastingLevelBonus.
 * Deviation: the sim has no class-stat system, so BG2 casters read actor.level
 * (the same convention as spellCastingTicks / continueCast, spells.js:3227). */
function surgeCasterLevel(caster) {
	return caster?.level ?? 1;
}

/**
 * Scriptable::CheckWildSurge (Scriptable.cpp:1425–1493) — the wild-magic surge
 * roll. Returns the surge decision for the spell being cast:
 *   { surged, check, resRef, message }
 * - surged: a wild surge triggered (0 < check < 100, :1469).
 * - resRef: the wildmag.2da surge spell that replaces SpellResRef (:1487), or
 *   null when the row is missing / a hardcoded case.
 * The caller resolves the surge spell's existence: a real spell replaces the
 * cast; a missing one aborts (the upstream "HandleHardcodedSurge failed →
 * return 1" path, :1479–1483). The roll / gate / arithmetic are ported
 * verbatim. HandleHardcodedSurge (:1495) + wildSurgeMods shaping landed r277
 * (case '7' r304); the chaos-shield counter decrement (:1464, op 299) landed
 * r305. The "Wild Surge" display (:1473–1475) rides the onWildSurge host seam.
 */
export function checkWildSurge(caster, spell, game) {
	const none = { surged: false, check: 0, resRef: null, message: null };
	// :1431 InCutSceneMode suppresses surges (:1428 Type != ST_ACTOR is
	// implicit — the sim caster is an actor).
	if (game?.cutSceneMode) return none;
	const surgemod = caster?.stats?.getStat(STAT.SURGEMOD) ?? 0;
	const forcesurge = caster?.stats?.getStat(STAT.FORCESURGE) ?? 0;
	// :1437 roll = core->Roll(1, 100, 0) → 1..100.
	const rollValue = roll(game?.rng ?? Math.random, 1, 100, 0);
	// :1438 surge only when (roll ≤ 5 AND surgemod nonzero) OR forcesurge nonzero.
	if (!((rollValue <= 5 && surgemod) || forcesurge)) return none;
	// :1446 ignore non-magic "spells" (SF_HLA | SF_TRIGGER).
	if ((spell?.flags ?? 0) & (SF.HLA | SF.TRIGGER)) return none;
	// :1452 a taming opcode anywhere in the spell disables surges.
	if (containsTamingOpcode(spell)) return none;
	// :1456 check = roll + surgemod.
	let check = rollValue + surgemod;
	// :1457 skip the caster-level bonus inside a complicated surge (forcesurge==7).
	if (forcesurge !== 7) check += surgeCasterLevel(caster);
	// :1461–1465 chaos shield averts the surge and decrements the counter.
	if (caster?.stats?.getStat(STAT.CHAOSSHIELD)) {
		check = 0;
		caster.fxqueue?.decreaseParam1OfEffect(299, 1); // ChaosShieldModifier (0x12b), :1464
		game?.onDisplayString?.({ kind: "chaosShield", actor: caster }); // :1465
	}
	// :1469 hundred or more means a normal cast; same for ≤ 0 (absurd antisurge).
	if (check > 0 && check < 100) {
		ensureSurgeTable(game);
		const surge = game?.surgeTable?.[check - 1];
		return { surged: true, check, resRef: surge?.spell || null, message: surge?.message ?? null };
	}
	return { surged: false, check, resRef: null, message: null };
}

/** Wild-surge target-change types (Actor.h:225–227). */
export const WSTC = { SETTYPE: 1, ADDTYPE: 2, RANDOMIZE: 3 };

/** WildSurgeSpellMods (Actor.h:228–236), zero-initialized (Actor.h:524 `{}`). */
export function makeWildSurgeMods() {
	return {
		num_castings: 0,
		num_wildrolls: 0,
		projectile_id: 0,
		target_change_type: 0,
		target_type: 0,
		projectile_speed_mod: 0,
		saving_throw_mod: 0,
		replacement_spell: null, // case '7' — random known spell of the same level
	};
}

/**
 * Scriptable::HandleHardcodedSurge (Scriptable.cpp:1495–1598) — the wildmag.2da
 * rows that are not real spells. Format: `ID` / `ID.param1` / `+SPELLREF`
 * (split on '.', :1504). Populates caster.wildSurgeMods (consumed by
 * applyWildSurgeMods at delivery) and returns true (the cast continues), or
 * false on the default case (:1590–1595, abort). Case '7' (random known spell of
 * the same level, :1573–1585) filters the flat actor.spells by level via the hot
 * cache and rides mods.replacement_spell (the caller re-surges it). Deviation:
 * case '3' (recursive surge rerolls, :1524–1560) needs the recursive-cast
 * infrastructure — an unported follow-up (no-op, the cast continues normally).
 * The '+' extra cast (:1509 ApplySpell) applies the hot-cached spell; a cold
 * cache skips it (the sim's async-load deviation, same as the surge replace).
 */
export function handleHardcodedSurge(caster, surgeSpell, _spell, game) {
	if (!caster.wildSurgeMods) caster.wildSurgeMods = makeWildSurgeMods();
	const mods = caster.wildSurgeMods;
	const parts = surgeSpell.split(".");
	const param1 = Number.parseInt(parts[1] ?? "0", 10) || 0;
	switch (surgeSpell[0]) {
		case "+": {
			// :1509 cast normally, but also cast SPELLREF first on the caster.
			const extra = surgeSpell.slice(1);
			const spl = game?.spellLoader?.peek?.(extra);
			if (spl) {
				const level = surgeCasterLevel(caster);
				const hi = getHeaderIndexFromLevel(spl.extHeaders, level, spl.flags);
				applySpellEffects(caster, spl, hi, level, caster, game);
			}
			break;
		}
		case "0": // :1513 cast spell param1 times
			mods.num_castings = param1;
			break;
		case "1": // :1517 change projectile id to param1
			mods.projectile_id = param1;
			break;
		case "2": // :1521 also target target-type param1
			mods.target_type = param1;
			mods.target_change_type = WSTC.ADDTYPE;
			break;
		case "3": // :1524 roll param1 more times — unported follow-up
			break;
		case "4": // :1563 change the target type to param1
			mods.target_type = param1;
			mods.target_change_type = WSTC.SETTYPE;
			break;
		case "5": // :1567 change the target to a random actor
			mods.target_change_type = WSTC.RANDOMIZE;
			break;
		case "6": // :1571 change saving throw (+param1)
			mods.saving_throw_mod = param1;
			break;
		case "7": {
			// :1573–1585 random known spell of the same level. The sim's known spells
			// are a flat actor.spells array (no type/level slot model); filter by the
			// spell's level via the hot cache and pick one at random. The replacement
			// resRef rides mods.replacement_spell (the caller re-surges it next pass).
			const lvl = _spell?.spellLevel ?? 0;
			const candidates = [];
			for (const key of caster.spells ?? []) {
				const spl = game?.spellLoader?.peek?.(key);
				if (spl && spl.spellLevel === lvl) candidates.push(key);
			}
			if (candidates.length) {
				const id = roll(game?.rng ?? Math.random, 1, candidates.length, -1); // :1578
				mods.replacement_spell = candidates[id]; // :1581
			}
			break;
		}
		case "8": // :1588 set projectile speed to param1 %
			mods.projectile_speed_mod = param1;
			break;
		default:
			return false; // :1590–1595 new spell not found, abort mid-surge
	}
	return true;
}

/**
 * Scriptable::ModifyProjectile (Scriptable.cpp:696–795) + the num_castings limb
 * of CreateProjectile (:812). Shapes the spell being cast by caster.wildSurgeMods
 * at delivery: target_change_type reshapes feature.Target (:705–762),
 * saving_throw_mod adds to feature.SavingThrowBonus (:765–770), projectile_id
 * overrides the header's ProjectileAnimation (:773–786). GemRB copies the spell
 * (`Spell spl(*splBase)`, :800) so the cached resource is untouched — we clone
 * the header + effects. Returns the projectile shaping {speedMod, count} for the
 * caller's Projectile creation (:789–794 speed, :812 count) and clears the mods
 * (Scriptable.cpp:937 memset). RANDOMIZE picks a random area actor != caster
 * (:731–758); ADDTYPE also applies the non-self features to the caster (:724).
 */
export function applyWildSurgeMods(caster, cast, world) {
	const result = { speedMod: 0, count: 1 };
	const mods = caster.wildSurgeMods;
	if (!mods) return result;
	caster.wildSurgeMods = null; // :937 consumed once
	const header = cast.spell.extHeaders?.[cast.headerIndex];
	if (!header) return result;
	// Clone the spell header + effects so the cached SPL is not mutated.
	const clonedEffects = (header.effects ?? []).map((fx) => ({ ...fx }));
	const clonedHeader = { ...header, effects: clonedEffects };
	const clonedSpell = {
		...cast.spell,
		extHeaders: cast.spell.extHeaders.map((h, i) => (i === cast.headerIndex ? clonedHeader : h)),
	};
	const map = caster.map ?? world?.maps?.find((m) => m.actors?.includes(caster));
	switch (mods.target_change_type) {
		case WSTC.SETTYPE: // :706–715
			for (const fx of clonedEffects) fx.target = mods.target_type;
			break;
		case WSTC.ADDTYPE: {
			// :724 also apply the non-self features to the caster (one pass,
			// original targets — the sim's shared-roll applySpellEffects stands
			// in for GemRB's per-feature core->ApplyEffect).
			if (clonedEffects.some((fx) => fx.target !== FX_TARGET.SELF)) {
				applySpellEffects(caster, clonedSpell, cast.headerIndex, cast.level, caster, world, {
					skipSelf: true,
				});
			}
			// :720–721 then retarget the self features to target_type.
			for (const fx of clonedEffects) {
				if (fx.target === FX_TARGET.SELF) fx.target = mods.target_type;
			}
			break;
		}
		case WSTC.RANDOMIZE: {
			// :731–758 pick a random area actor (not the caster, when >1).
			const actors = (map?.actors ?? []).filter((a) => !a.dead);
			if (actors.length) {
				let pick = actors[roll(world?.rng ?? Math.random, 1, actors.length, -1)];
				if (actors.length > 1) {
					while (pick === caster)
						pick = actors[roll(world?.rng ?? Math.random, 1, actors.length, -1)];
				}
				cast.target = pick;
				for (const fx of clonedEffects) {
					if (fx.target === FX_TARGET.SELF) fx.target = FX_TARGET.PRESET;
				}
			}
			break;
		}
		default: // 0 — do nothing (:760)
			break;
	}
	if (mods.saving_throw_mod) {
		// :765–770
		for (const fx of clonedEffects)
			fx.savingThrowBonus = (fx.savingThrowBonus ?? 0) + mods.saving_throw_mod;
	}
	if (mods.projectile_id) {
		// :773–786
		clonedHeader.projectileAnimation = mods.projectile_id;
		for (const fx of clonedEffects) {
			if (fx.target === FX_TARGET.SELF) fx.target = FX_TARGET.PRESET;
		}
	}
	cast.spell = clonedSpell;
	result.speedMod = mods.projectile_speed_mod; // :789–794 applied to pro.Speed
	result.count = Math.max(1, mods.num_castings); // :812
	return result;
}

/**
 * Opcode 31 (FXOpcodes.cpp:2118–2125): always STAT_MOD (newStat —
 * EffectQueue.h:101), never the base rewrite, and FX_APPLIED — the effect
 * stays in the queue because IE_MAGICDAMAGERESISTANCE (73) has no saved
 * base-stat variant to rewrite (:2123 comment). Idempotent through the
 * same reset law as every other newStat bonus.
 */
function fxMagicDamageResistance(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.newStat(STAT.MAGICDAMAGERESISTANCE, fx.parameter1, fx.parameter2);
	return FX_RESULT.APPLIED; // :2125
}

/**
 * MagicResistanceModifier, op 166 (FXOpcodes.cpp:5169): STAT_MOD(IE_RESISTMAGIC)
 * (:5180), FX_APPLIED (:5181). The IWD2 Diamond Soul monk branch (RULES_3ED) is
 * dead on BG2. No INSTANT_PERMANENT branch — always the Modified stack (the stat
 * has no saved base variant, like op 31).
 */
function fxMagicResistanceModifier(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.newStat(STAT.RESISTMAGIC, fx.parameter1, fx.parameter2); // :5180
	return FX_RESULT.APPLIED; // :5181
}

/**
 * Protection:Projectile, op 83 (FXOpcodes.cpp:3317): the record stays live
 * (FX_APPLIED); Parameter2 is the PRO index it blocks. The applySpellEffects
 * projectile gate reads it via opts.projectile (EffectQueue.cpp:806). The
 * IMM_PROJECTILE stat bit is presentation in the port's effect-queue approach.
 */
function fxProtectionFromProjectile(_fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED; // :3321
}

/**
 * Protection:Creature, op 100 (FXOpcodes.cpp:3557 → fx_generic_effect :3558):
 * a no-op marker — the record stays live (FX_APPLIED) and the block is the
 * object-matching filter (Matching.cpp:125-137), ported as
 * Game.isProtectedFromCreature. Parameter1 = the IDS stat value, Parameter2 =
 * the IDS-type index (2=EA … 8=ALIGNMENT).
 */
function fxProtectionCreature(_fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED; // :3560
}

/**
 * Protection:Weapons, op 120 (FXOpcodes.cpp:3922 fx_immune_to_weapon). On
 * FirstApply decode Parameter2 into (level, mask, value) and store them back as
 * Parameter1/3/4; the record stays live (FX_APPLIED) and combat.js weaponImmunity
 * reads it on the melee damage path. The port tracks FirstApply with a record
 * marker (it does not carry fx.FirstApply). Fallthrough pairs collapsed to their
 * combined effect (case 1→2, 3→4, 6→7, 8→9, 10→11, 12→13).
 */
function fxImmuneToWeapon(fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if (!fx.firstApply) return FX_RESULT.APPLIED; // :3924 FirstApply gate
	const param1 = fx.parameter1 ?? 0;
	let level = -1;
	let mask = 0;
	let value = 0;
	switch (fx.parameter2) {
		case 0: // enchantment level
			level = param1;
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
		case 4: // all non-silver weapons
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
		case 12: // custom mask + value
			mask = param1;
			value = param1;
			break;
		case 13: // custom value
			value = param1;
			break;
		default:
			break;
	}
	fx.parameter1 = level; // :3977 putting the corrected value back
	fx.parameter3 = mask; // :3978
	fx.parameter4 = value; // :3979
	return FX_RESULT.APPLIED; // :3980
}

/**
 * Cure:Death, op 32 (FXOpcodes.cpp:2128 fx_cure_dead_state): only if the target
 * is dead, resurrect it (Resurrect → Actor::Resurrect, ported as resurrectActor);
 * FX_NOT_APPLIED (instant). The inter-area MoveBetweenAreasCore limb of the
 * upstream Resurrect helper (:950) is unported — same-area resurrection only.
 */
function fxCureDeadState(fx, _caster, target) {
	if ((target.internalFlags ?? 0) & IF_REALLYDIED) {
		resurrectActor(target, fx.position); // :2133 Resurrect(Owner, target, fx, fx->Pos)
	}
	return FX_RESULT.NOT_APPLIED; // :2135
}

/**
 * Identify, op 149 (FXOpcodes.cpp:4822 fx_identify): a party-member target enters
 * identify mode — BASE_SET(IE_IDENTIFYMODE, 1) and the EF_IDENTIFY event (the
 * host's identify screen, fired here as the onIdentify seam). FX_NOT_APPLIED.
 */
function fxIdentify(_fx, _caster, target, game) {
	if (game?.party?.includes(target)) {
		target.stats?.newBase(STAT.IDENTIFYMODE, 1, MOD_TYPE.ABSOLUTE); // :4826 BASE_SET
		game?.onIdentify?.({ target }); // :4827 SetEventFlag(EF_IDENTIFY)
	}
	return FX_RESULT.NOT_APPLIED; // :4829
}

/**
 * Spell:Learn, op 147 (FXOpcodes.cpp:4787 fx_learn_spell): LearnSpell(Resource,
 * Parameter1 ^ LS_STATS) — LS_STATS is on by default (the int learn-chance check).
 * FX_NOT_APPLIED (instant). The learning itself is learnSpell (Actor.cpp:6405).
 */
function fxLearnSpell(fx, _caster, target, game) {
	learnSpell(game, target, fx.resource, (fx.parameter1 ?? 0) ^ LS_STATS); // :4793
	return FX_RESULT.NOT_APPLIED; // :4794
}

/**
 * Spell:Cast, op 146 (FXOpcodes.cpp:4741 fx_cast_spell): cast another spell by
 * queuing the existing ForceSpell / ReallyForceSpell actions on the caster — the
 * async cast rides the SpellCore action system (the effect handler is sync, the
 * spellLoader async, so the action queue is the bridge). Parameter2==0 →
 * ForceSpellRES (no deplete/interrupt, caster-or-provided level); ==1 →
 * DirectlyCastSpell at fx.CasterLevel (instant); ==2 (EE) at Parameter1 (instant).
 * The target rides objects as its globalId (resolveObject has no raw-actor
 * passthrough). The non-actor-target limb (container/door/infopoint at fx.Pos) is
 * unported. FX_NOT_APPLIED (instant, does not stick).
 */
function fxCastSpell(fx, caster, target, game) {
	// :4744–4749 owner-actor !ValidTarget(GA_NO_DEAD) → NOT_APPLIED (stops e.g.
	// True Sight continuing after death).
	if (!caster || (caster.internalFlags ?? 0) & IF_REALLYDIED) return FX_RESULT.NOT_APPLIED;
	if (!fx.resource || !caster.queueActions) return FX_RESULT.NOT_APPLIED;
	const tgt = target ?? caster;
	const instant = fx.parameter2 === 1 || fx.parameter2 === 2;
	let level = fx.parameter2 === 1 ? (fx.casterLevel ?? 0) : (fx.parameter1 ?? 0);
	if (!level) level = caster.level ?? 1; // ForceSpellRES level 0 → caster level
	caster.queueActions(
		[
			{
				name: instant ? "ReallyForceSpell" : "ForceSpell",
				str0: fx.resource,
				int0: level,
				int1: 0,
				int2: 0,
				objects: [tgt.globalId],
			},
		],
		game,
	);
	return FX_RESULT.NOT_APPLIED; // :4784
}

/**
 * Spell:CastPoint, op 148 (FXOpcodes.cpp:4799 fx_cast_spell_point): the point-target
 * twin of Spell:Cast — queue ForceSpellPoint (Parameter2==0) / ReallyForceSpellPoint
 * (==1 at fx.casterLevel, ==2 at Parameter1, both instant) on the caster, the point
 * riding action.x/y. Unlike op 146 there is NO dead-caster gate (upstream asymmetry).
 * The level rides int1 (SpellPointCore's resref form reads int1, not int0 — the
 * genuine upstream asymmetry, spells.js spellPointCoreAction). FX_NOT_APPLIED.
 */
function fxCastSpellPoint(fx, caster, _target, game) {
	if (!caster || !fx.resource || !caster.queueActions) return FX_RESULT.NOT_APPLIED;
	const instant = fx.parameter2 === 1 || fx.parameter2 === 2;
	let level = fx.parameter2 === 1 ? (fx.casterLevel ?? 0) : (fx.parameter1 ?? 0);
	if (!level) level = caster.level ?? 1; // ForceSpellPointRES level 0 → caster level
	const point = fx.position ?? { x: 0, y: 0 };
	caster.queueActions(
		[
			{
				name: instant ? "ReallyForceSpellPoint" : "ForceSpellPoint",
				str0: fx.resource,
				int0: 0,
				int1: level,
				int2: 0,
				x: point.x,
				y: point.y,
			},
		],
		game,
	);
	return FX_RESULT.NOT_APPLIED; // :4819
}

const OPCODE_DIMENSION_DOOR = 124;
const OPCODE_DISINTEGRATE = 238;

/** FXOpcodes.cpp:4026–4059. Use the shared teleport path for movement and stamps. */
function fxDimensionDoor(fx, caster, target) {
	switch (fx.parameter2) {
		case 0:
			if (fx.position) teleportActor(target, fx.position.x, fx.position.y);
			break;
		case 1:
		case 3: {
			if (caster?.type !== TYPE.ACTOR || !caster.pos || !target.pos) break;
			const { x, y } = target.pos;
			if (fx.parameter2 === 3) teleportActor(target, caster.pos.x, caster.pos.y);
			teleportActor(caster, x, y);
			break;
		}
		case 2: {
			const stats = target.stats;
			target.facing = (stats?.getStat(STAT.SAVEDFACE) ?? 0) & 15;
			teleportActor(
				target,
				stats?.getStat(STAT.SAVEDXPOS) ?? 0,
				stats?.getStat(STAT.SAVEDYPOS) ?? 0,
			);
			break;
		}
	}
	return FX_RESULT.REMOVE;
}

/** EffectQueue.cpp:180–238, BG2 IDS filters. The class-mask table is IWD2-only. */
function matchesEffectIds(target, table, value) {
	if (value === 0) return true;
	const stats = target.stats;
	const stat = {
		0: STAT.FACTION,
		1: STAT.TEAM,
		3: STAT.GENERAL,
		4: STAT.RACE,
		6: STAT.SPECIFIC,
		7: STAT.SEX,
	}[table];
	if (table === 2) {
		// Objects.cpp:1218–1242 special EA.IDS filters (ie_stats.h:30–37).
		const ea = target.allegiance ?? 0;
		switch (value) {
			case EA.GOODCUTOFF:
				return ea <= EA.GOODCUTOFF;
			case 31:
				return ea >= 31;
			case 126:
				return true;
			case 198:
				return ea <= EA.GOODCUTOFF || ea >= EA.EVILCUTOFF;
			case 199:
				return ea <= 199;
			case EA.EVILCUTOFF:
				return ea >= EA.EVILCUTOFF;
			default:
				return ea === value;
		}
	}
	if (table === 3 && value === 3 && stats?.getStat(STAT.STATE_ID) & STATE.DEAD) return true;
	if (table === 5) return target.classId === value;
	if (table === 8) {
		const alignment = stats?.getStat(STAT.ALIGNMENT) ?? 0;
		return [0x0f, 0xf0].every((mask) => !(value & mask) || (value & mask) === (alignment & mask));
	}
	return stat !== undefined && stats?.getStat(stat) === value;
}

/** FXOpcodes.cpp:6899–6913 rewrites to Death with type 0x200. The sim
 * applies that death directly while the full op-13 pipeline is pending. */
function fxDisintegrate(fx, _caster, target) {
	if (
		!target.stats?.getStat(STAT.DISABLECHUNKING) &&
		matchesEffectIds(target, fx.parameter2, fx.parameter1)
	) {
		target.lastHitByType = 0x10000; // DAMAGE_DISINTEGRATE, damages.h:31
		die(target);
		target.movable?.unstamp();
	}
	return FX_RESULT.REMOVE;
}

function fxVisualSpellHit(fx, _caster, target, world) {
	// FXOpcodes.cpp:4609–4641, GameData.cpp:620–639. SH table indices
	// are row positions. The effect plays once at the point or actor.
	const pos = fx.parameter1 ? target?.pos : fx.position;
	const resref = world.tableLoader?.peek("shtable")?.getRowByIndex(fx.parameter2)?.[0];
	if (target?.map && pos && resref && resref !== "*") {
		world.onSpellHit?.({
			map: target.map,
			pos: { ...pos },
			resref,
			zOffset: 45,
			palette: fx.parameter2 < 32 ? fx.parameter2 >>> 2 : 0,
		});
	}
	return FX_RESULT.REMOVE;
}

function fxPlaySound(fx, _caster, target, world) {
	// FXOpcodes.cpp:5298–5315. A dead target suppresses the cue.
	if (!target?.dead && !(target?.stats?.getStat(STAT.STATE_ID) & STATE.DEAD) && fx.resource) {
		world.onPlaySound?.({
			resref: fx.resource,
			speech: false,
			pos: target?.pos && { ...target.pos },
		});
	}
	return FX_RESULT.REMOVE;
}

/** PauseTarget, FXOpcodes.cpp:5155–5166. Zero amount means a one-point hold. */
function fxPauseTarget(fx, _caster, target) {
	if (!fx.parameter1) fx.parameter1 = 1;
	target.stats?.newStat(STAT.CASTERHOLD, fx.parameter1, fx.parameter2);
	return FX_RESULT.PERMANENT;
}

/** AttacksPerRoundModifier, op 1 (FXOpcodes.cpp:1039–1060). Non-percent mods
 * clamp to ±10 then fold into the doubled APR encoding (>10 → −11). */
function fxAprModifier(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	let tmp = fx.parameter1 | 0;
	if (fx.parameter2 !== MOD_TYPE.PERCENT) {
		tmp = Math.max(-10, Math.min(10, tmp)) << 1;
		if (tmp > 10) tmp -= 11;
		else if (tmp < -10) tmp += 11;
	}
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT)
		stats.newBase(STAT.APR, tmp, MOD_TYPE.ADDITIVE);
	else stats.newStat(STAT.APR, tmp, MOD_TYPE.ADDITIVE);
	return FX_RESULT.PERMANENT;
}

/** CurrentHPModifier, op 17 (FXOpcodes.cpp:1609–1640): instant heal/harm.
 * Additive/absolute/percent-of-max write current HP; never stored. */
function fxCurrentHp(fx, _caster, target) {
	if (!target || target.hp === undefined) return FX_RESULT.NOT_APPLIED;
	const max = target.hpMax ?? target.hp;
	const type = fx.parameter2 & 0xffff;
	let hp = target.hp;
	if (type === MOD_TYPE.PERCENT) hp = Math.trunc((max * fx.parameter1) / 100);
	else if (type === MOD_TYPE.ABSOLUTE) hp = fx.parameter1;
	else hp = target.hp + fx.parameter1; // additive (and lay-on-hands default)
	target.hp = Math.max(0, Math.min(max, hp));
	return FX_RESULT.NOT_APPLIED; // :1639 "never stay permanent"
}

/**
 * MaximumHPModifier, op 18 (FXOpcodes.cpp:1645 fx_maximum_hp_modifier). Raises /
 * sets / scales the max HP, with a current-HP bonus on the base (INSTANT_PERMANENT)
 * modes 0/1/2. Parameter2: 0 additive+HP, 3 additive, 1 set+HP, 4 set, 2 percent+HP,
 * 5 percent. The dead/petrified/frozen/acid/flame gate (:1650) and the base-HP>0
 * gate (:1654) refuse. The max-HP change arms the checkHP delayed-HP re-assert
 * (pcf_maxhitpoint :1177). Deviation: the modification lands once (firstApply) —
 * the sim models max HP as actor.hpMax (not a recompute stat), so the timed-mode
 * per-tick re-apply / expiry is a follow-up; the base (permanent) mode is exact.
 * FX_PERMANENT (:1715).
 */
function fxMaximumHpModifier(fx, _caster, target, game) {
	const state = target.stats?.getStat(STAT.STATE_ID) ?? 0;
	if (state & (STATE.DEAD | STATE.PETRIFIED | STATE.FROZEN | STATE.ACID | STATE.FLAME)) {
		return FX_RESULT.NOT_APPLIED; // :1650
	}
	if ((target.hp ?? 0) <= 0) return FX_RESULT.NOT_APPLIED; // :1654
	if (!fx.firstApply) return FX_RESULT.PERMANENT; // land once (see deviation)
	const p1 = fx.parameter1 ?? 0;
	const p2 = fx.parameter2 ?? 0;
	const hpMax = target.hpMax ?? 0;
	const hp = target.hp ?? 0;
	switch (p2) {
		case 0: // :1661 additive + current HP
			target.hpMax = hpMax + p1;
			target.hp = hp + p1;
			break;
		case 3: // :1674 additive, no current HP
			target.hpMax = hpMax + p1;
			break;
		case 1: // :1682 set + current HP
			target.hpMax = p1;
			target.hp = hp + p1;
			break;
		case 4: // :1683 set, no current HP
			target.hpMax = p1;
			break;
		case 2: // :1695 percent + current HP
			target.hpMax = Math.trunc((hpMax * p1) / 100);
			target.hp = Math.trunc((hp * p1) / 100);
			break;
		case 5: // :1707 percent, no current HP
			target.hpMax = Math.trunc((hpMax * p1) / 100);
			break;
	}
	// pcf_maxhitpoint (:1177–1183): arm the delayed current-HP re-assert.
	target.timers = target.timers ?? {};
	if (!target.timers.checkHP) {
		target.timers.checkHP = 1;
		target.timers.checkHPTime = game?.gameTime ?? 0;
	}
	return FX_RESULT.PERMANENT; // :1715
}

/**
 * ChangeWeather, op 320 (FXOpcodes.cpp:8057 fx_change_weather, effects.ids 0x140):
 * sets the weather to Parameter1 & WB_TYPEMASK (0 normal / 1 rain / 2 snow / 3 fog)
 * via Game::StartRainOrSnow. EFFECT_NO_ACTOR (no target needed). The lightning/audio
 * is presentation (the onWeatherChange host seam). FX_NOT_APPLIED (:8063).
 */
function fxChangeWeather(fx, _caster, _target, game) {
	game?.startRainOrSnow(false, (fx.parameter1 ?? 0) & WB_TYPEMASK); // :8061
	return FX_RESULT.NOT_APPLIED; // :8063
}

/**
 * CastingGlow, op 140 (FXOpcodes.cpp:4561 fx_casting_glow, effects.ids 0x8c): the
 * casting-glow VVC. Presentation (rule 5) — the host renders the scripted animation
 * (castingGlows[Parameter2], or castingHits[Parameter2] in the Parameter4
 * SpellCastEffect mode; the out-of-range sparkle fallback is host-side too) and the
 * termination sound (Duration−GameTime==1 && Resource). The sim notifies via the
 * onCastingGlow seam. FX_NOT_APPLIED (:4606) — the VVC is not a queue effect.
 */
function fxCastingGlow(fx, _caster, target, game) {
	game?.onCastingGlow?.({
		actor: target,
		glowIndex: fx.parameter2 ?? 0, // :4563/:4565
		spellCastEffect: !!fx.parameter4, // :4566
		resource: fx.resource ?? "", // :4601 termination sound
		duration: fx.duration ?? 0,
	});
	return FX_RESULT.NOT_APPLIED; // :4606
}

/** InvisibleDetection, op 193 (FXOpcodes.cpp:5718–5723): STAT_SET see-invisible. */
function fxSeeInvisible(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.newStat(STAT.SEEINVISIBLE, fx.parameter2, MOD_TYPE.ABSOLUTE);
	return FX_RESULT.PERMANENT;
}

/** MirrorImage op 119 / MirrorImageModifier op 159 (FXOpcodes.cpp:3885/5079):
 * STAT_SET IE_MIRRORIMAGES; the Damage limb absorbs hits while images remain. */
function fxMirrorImage(fx, _caster, target) {
	const stats = target.stats;
	if (!stats || !fx.parameter1 || target.dead) return FX_RESULT.NOT_APPLIED;
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT)
		stats.newBase(STAT.MIRRORIMAGES, fx.parameter1, MOD_TYPE.ABSOLUTE);
	else stats.newStat(STAT.MIRRORIMAGES, fx.parameter1, MOD_TYPE.ABSOLUTE);
	return FX_RESULT.PERMANENT;
}

/** StoneskinModifier op 218 (FXOpcodes.cpp:6267–6300): STAT_SET IE_STONESKINS;
 * ModifyDamage absorbs physical (piercing/slashing/missile) hits. */
function fxStoneskin(fx, _caster, target) {
	const stats = target.stats;
	if (!stats || !fx.parameter1 || target.dead) return FX_RESULT.NOT_APPLIED;
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT)
		stats.newBase(STAT.STONESKINS, fx.parameter1, MOD_TYPE.ABSOLUTE);
	else stats.newStat(STAT.STONESKINS, fx.parameter1, MOD_TYPE.ABSOLUTE);
	return FX_RESULT.PERMANENT;
}

/** Condition cures (Cure:Sleep/Berserk/Stun/Feeblemind/Panic/Hold): clear the
 * matching STATE bit on both base and modified layers (FXOpcodes cure family). */
function makeStateCure(bit) {
	return (_fx, _caster, target) => {
		const stats = target.stats;
		if (!stats) return FX_RESULT.NOT_APPLIED;
		stats.baseStateCure(bit);
		stats.stateCure(bit);
		return FX_RESULT.PERMANENT;
	};
}

/** State:Invisible op 20 (FXOpcodes.cpp:1736–1775): p2 0 = normal invisibility,
 * 1/2 = improved/weak (INVIS2). Feeds IsInvisibleTo / GetDefense invis arms. */
function fxSetInvisible(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	const bit = fx.parameter2 === 0 ? STATE.INVISIBLE : STATE.INVIS2;
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT) stats.baseStateSet(bit);
	else stats.stateSet(bit);
	return FX_RESULT.PERMANENT;
}

/** Protection:SpellLevel op 102 (FXOpcodes.cpp:3571–3583): STAT_BIT_OR
 * IE_MINORGLOBE with (1 << level) for level ≤ 9 — spells of that level are
 * absorbed (minor globe / spell immunity). */
/** Protection:Opcode op 101 (FXOpcodes.cpp:3565): the target becomes immune to
 * the opcode in Parameter2. Upstream sets the IE_IMMUNITY IMM_OPCODE bit and
 * returns FX_APPLIED; the actual block is the CheckOpcodeImmunity gate reading
 * the live queue (HasEffectWithParam). The sim keeps the record live (APPLIED)
 * and checks it in applyEffect; the IE_IMMUNITY bit is presentation-only. */
function fxProtectionOpcode(_fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED;
}

/** Protection:Spell op 206 (FXOpcodes.cpp:5889 fx_resist_spell): the target
 * becomes immune to the spell named in Resource. Upstream sets IE_IMMUNITY
 * IMM_RESOURCE and returns FX_APPLIED (the record persists); the block is the
 * check_type source-immunity gate reading the live queue by Resource. The sim
 * keeps the record live and checks it in applyEffect; IE_IMMUNITY is presentation. */
function fxProtectionSpell(_fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED;
}

/** Protection:School op 204 (FXOpcodes.cpp:5872): immunity to the spell school in
 * Parameter2. Upstream sets IE_IMMUNITY IMM_SCHOOL + the spell-trap overlay and
 * returns FX_APPLIED; the block is the check_type school-immunity gate reading the
 * live queue by the incoming spell's PrimaryType. Overlay/IE_IMMUNITY are
 * presentation-only here. */
function fxProtectionSchool(_fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED;
}

/** Protection:SecondaryType op 205 (FXOpcodes.cpp:5881): immunity to the spell
 * usage/secondary type in Parameter2. Same shape as Protection:School — the
 * record stays live and the check_type secondary-type gate reads it by the
 * incoming spell's SecondaryType. Overlay/IE_IMMUNITY are presentation-only. */
function fxProtectionSecondaryType(_fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED;
}

/** Protection:SpellLevelDec op 201 (FXOpcodes.cpp:5839, Spell Shield): a
 * decrementing immunity to the spell level in Parameter2, with Parameter1 as the
 * charge pool. Upstream removes the effect once Parameter1 < 1; the check_type
 * gate consumes charges via DecreaseParam1OfEffect. Portrait icon/overlay are
 * presentation-only here. */
function fxProtectionSpellLevelDec(fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if ((fx.parameter1 ?? 0) < 1) return FX_RESULT.NOT_APPLIED; // :5843 PlayRemoveEffect
	return FX_RESULT.APPLIED;
}

/** SpellTrap op 259 (FXOpcodes.cpp:7222): absorbs spells of the level in
 * Parameter2, consuming the Parameter1 charge pool and storing the absorbed level
 * in Parameter3 (upstream RestoreSpellLevel recharges a spell slot on expiry —
 * unported here). Drops once Parameter1 <= 0. Overlay/icon are presentation-only. */
function fxSpelltrap(fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if ((fx.parameter1 ?? 0) <= 0) return FX_RESULT.NOT_APPLIED; // :7229
	return FX_RESULT.APPLIED;
}

/** Protection:SchoolDec op 223 (FXOpcodes.cpp:6337): decrementing school immunity
 * (Parameter1 = charge count, Parameter2 = school). Drops once Parameter1 < 1. */
function fxProtectionSchoolDec(fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if ((fx.parameter1 ?? 0) < 1) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED;
}

/** Protection:SecondaryTypeDec op 226: decrementing secondary-type immunity,
 * same shape as Protection:SchoolDec. */
function fxProtectionSecondaryTypeDec(fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if ((fx.parameter1 ?? 0) < 1) return FX_RESULT.NOT_APPLIED;
	return FX_RESULT.APPLIED;
}

function fxProtectionSpellLevel(fx, _caster, target) {
	if (!target) return FX_RESULT.NOT_APPLIED;
	if ((fx.parameter1 ?? 0) > 9) return FX_RESULT.NOT_APPLIED; // :3577 value <= 9
	// Round 245: aligned with the immunity family's effect-queue approach — the
	// record stays live (FX_APPLIED) and the applySpellEffects absorption gate
	// reads it by Parameter1 (the protected level). Upstream sets IE_MINORGLOBE
	// (1<<level) + IE_IMMUNITY IMM_LEVEL (:3578-3579); the port treats the stat
	// bits as presentation (like the rest of the Protection family) and checks
	// the live record instead, so the op-155 globe marker (bit 0) cannot
	// mis-protect level-0 spells.
	return FX_RESULT.APPLIED;
}

/** Bounce:SpellLevel op 199 (FXOpcodes.cpp:5816): spell turning — spells of the
 * protected level reflect back at the caster. Deviation: modeled as a per-level
 * bitmask (parameter1 = level) rather than upstream's BNC_LEVEL flag + count. */
function fxBounceSpellLevel(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	const value = fx.parameter1;
	if (value > 9) return FX_RESULT.NOT_APPLIED;
	const bit = 1 << value;
	const cur = stats.getStat(STAT.BOUNCE) ?? 0;
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT)
		stats.newBase(STAT.BOUNCE, cur | bit, MOD_TYPE.ABSOLUTE);
	else stats.newStat(STAT.BOUNCE, cur | bit, MOD_TYPE.ABSOLUTE);
	return FX_RESULT.PERMANENT;
}

/** Overlay:Sanctuary op 153 (FXOpcodes.cpp:5003): STAT_SET IE_SANCTUARY. A
 * sanctified actor cannot be targeted by attacks; attacking breaks it. */
function fxSanctuary(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	const val = fx.parameter2 || 1;
	if (fx.timingMode === FX_DURATION.INSTANT_PERMANENT)
		stats.newBase(STAT.SANCTUARY, val, MOD_TYPE.ABSOLUTE);
	else stats.newStat(STAT.SANCTUARY, val, MOD_TYPE.ABSOLUTE);
	return FX_RESULT.PERMANENT;
}

/** Cure:Sanctuary op 160 (FXOpcodes.cpp:5105–5109): clears IE_SANCTUARY. */
function fxCureSanctuary(_fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.newBase(STAT.SANCTUARY, 0, MOD_TYPE.ABSOLUTE);
	stats.newStat(STAT.SANCTUARY, 0, MOD_TYPE.ABSOLUTE);
	return FX_RESULT.PERMANENT;
}

/** Cure:Invisible op 47 (FXOpcodes.cpp:2458): clears both invisibility stacks. */
function fxCureInvisible(_fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	// drop the live invisibility sources so refresh doesn't re-apply them
	target.fxqueue?.removeAllEffectsByOpcode?.(20);
	const bits = STATE.INVISIBLE | STATE.INVIS2;
	stats.baseStateCure(bits);
	stats.stateCure(bits);
	return FX_RESULT.PERMANENT;
}

/** Color:BriefRGB op 50 / Color:DarkenRGB op 51 (FXOpcodes.cpp:2490–2512).
 * location 0xff = global screen tint (Actor.h:871); actor-slot tints are a
 * sprite-color subsystem deferred here. Brief = additive flash, Darken = tint. */
function fxBriefRgb(fx, _caster, _target, world) {
	const speed = (fx.parameter2 >> 16) & 0xff;
	world.onScreenColor?.({ mode: "add", color: fx.parameter1 >>> 0, speed });
	return FX_RESULT.NOT_APPLIED;
}
function fxDarkenRgb(fx, _caster, _target, world) {
	const location = fx.parameter2 & 0xff;
	if (location === 0xff) {
		world.onScreenColor?.({ mode: "tint", color: fx.parameter1 >>> 0, speed: -1 });
	}
	return FX_RESULT.APPLIED;
}

/** DisableButton, op 144 (FXOpcodes.cpp:4669 fx_disable_button): STAT_BIT_OR
 * IE_DISABLEDBUTTON with 1 << Parameter2 (the ACT_* button id). BG2 always takes
 * the non-IWD-spellbook branch (:4679). The FirstApply + EA < EA_CONTROLLABLE
 * EF_ACTION refresh (:4681) is a host event, unported. FX_APPLIED. */
function fxDisableButton(fx, _caster, target) {
	const stats = target.stats;
	if (!stats) return FX_RESULT.NOT_APPLIED;
	stats.setStat(
		STAT.DISABLEDBUTTON,
		stats.getStat(STAT.DISABLEDBUTTON) | (1 << (fx.parameter2 ?? 0)),
	);
	return FX_RESULT.APPLIED; // :4684
}

const OPCODE_HANDLERS = {
	1: fxAprModifier,
	2: makeStateCure(STATE.SLEEP),
	144: fxDisableButton, // :4669, FX_APPLIED
	4: makeStateCure(STATE.BERSERK),
	17: fxCurrentHp,
	18: fxMaximumHpModifier, // :1645, FX_PERMANENT
	77: fxCureFeeblemindedState, // :3141, removes the feeblemind effect (not just a state bit)
	161: makeStateCure(STATE.PANIC),
	[OPCODE_CURE_HOLD]: fxCureHoldState, // :5124, removes hold effects (not a state bit)
	50: fxBriefRgb,
	51: fxDarkenRgb,
	20: fxSetInvisible,
	47: fxCureInvisible,
	101: fxProtectionOpcode,
	201: fxProtectionSpellLevelDec,
	223: fxProtectionSchoolDec,
	226: fxProtectionSecondaryTypeDec,
	259: fxSpelltrap,
	204: fxProtectionSchool,
	205: fxProtectionSecondaryType,
	206: fxProtectionSpell,
	102: fxProtectionSpellLevel,
	199: fxBounceSpellLevel,
	153: fxSanctuary,
	160: fxCureSanctuary,
	119: fxMirrorImage,
	159: fxMirrorImage,
	218: fxStoneskin,
	193: fxSeeInvisible,
	141: fxVisualSpellHit,
	165: fxPauseTarget,
	174: fxPlaySound,
	[OPCODE_DIMENSION_DOOR]: fxDimensionDoor,
	[OPCODE_DISINTEGRATE]: fxDisintegrate,
	[OPCODE_DAMAGE]: applyDamageEffect,
	[OPCODE_AC]: fxAcVsDamageType,
	[OPCODE_TOHIT]: fxToHitModifier,
	[OPCODE_MAGICDAMAGERESISTANCE]: fxMagicDamageResistance,
	[OPCODE_MAGIC_RESISTANCE]: fxMagicResistanceModifier, // :5169, FX_APPLIED
	[OPCODE_PROTECTION_PROJECTILE]: fxProtectionFromProjectile, // :3317, FX_APPLIED
	[OPCODE_PROTECTION_CREATURE]: fxProtectionCreature, // :3557, FX_APPLIED
	[OPCODE_PROTECTION_WEAPONS]: fxImmuneToWeapon, // :3922, FX_APPLIED
	[OPCODE_CURE_DEATH]: fxCureDeadState, // :2128, FX_NOT_APPLIED
	[OPCODE_SPELL_CAST]: fxCastSpell, // :4741, FX_NOT_APPLIED
	[OPCODE_SPELL_CAST_POINT]: fxCastSpellPoint, // :4799, FX_NOT_APPLIED
	[OPCODE_SPELL_LEARN]: fxLearnSpell, // :4787, FX_NOT_APPLIED
	[OPCODE_IDENTIFY]: fxIdentify, // :4822, FX_NOT_APPLIED
	[OPCODE_REGENERATION]: fxRegeneration,
	[OPCODE_CURE_POISON]: fxCurePoisonedState,
	[OPCODE_POISONED]: fxSetPoisonedState,
	[OPCODE_POISON_RESISTANCE]: fxPoisonResistanceModifier,
	[OPCODE_UNCONSCIOUS]: fxSetUnconsciousState,
	[OPCODE_HASTE]: fxSetHastedState,
	[OPCODE_HASTE2]: fxSetHastedState, // FXOpcodes.cpp:725–726
	[OPCODE_SLOW]: fxSetSlowedState,
	[OPCODE_BACKSTAB_MODIFIER]: fxBackstabModifier, // :7261, FX_APPLIED
	[OPCODE_FORCE_SURGE]: fxForceSurgeModifier, // :7587, FX_APPLIED
	[OPCODE_WILD_SURGE]: fxWildSurgeModifier, // :7595, FX_APPLIED
	[OPCODE_CASTING_SPEED]: fxCastingSpeedModifier, // :238, FX_APPLIED
	[OPCODE_STUN]: fxSetStunState, // :2397, FX_APPLIED
	[OPCODE_CURE_STUN]: fxCureStunState, // :2437, FX_NOT_APPLIED
	[OPCODE_HOLD]: fxHoldCreature, // :5346, FX_APPLIED
	[OPCODE_HOLD2]: fxHoldCreature, // :5346 (State:Hold2), FX_APPLIED
	[OPCODE_PANIC]: fxSetPanicState, // :1868, FX_PERMANENT
	110: fxTurnUndead, // :3683 fx_turn_undead (BG2 0x6e RetreatFrom2), FX_APPLIED
	33: makeSaveModifier(STAT.SAVEVSDEATH), // :2139 SaveVsDeathModifier (HandleBonus)
	34: makeSaveModifier(STAT.SAVEVSWANDS), // :2148 SaveVsWandsModifier
	35: makeSaveModifier(STAT.SAVEVSPOLY), // :2156 SaveVsPolyModifier
	36: makeSaveModifier(STAT.SAVEVSBREATH), // SaveVsBreathModifier
	37: makeSaveModifier(STAT.SAVEVSSPELL), // SaveVsSpellsModifier
	59: makeStatModApplied(STAT.STEALTH), // :2686 StealthModifier (STAT_MOD)
	126: fxMovementModifier, // :4088 MovementRateModifier (0x7e)
	140: fxCastingGlow, // :4561 fx_casting_glow (0x8c), FX_NOT_APPLIED (presentation seam)
	275: makeStatModApplied(STAT.HIDEINSHADOWS), // :7547 HideInShadowsModifier (STAT_MOD)
	320: fxChangeWeather, // :8057 fx_change_weather (0x140), FX_NOT_APPLIED
	[OPCODE_CHARM]: fxSetCharmedState, // :1141, FX_PERMANENT
	241: fxSetCharmedState, // :1140 ControlCreature (0xf1) — same charm handler
	[OPCODE_FEEBLEMIND]: fxSetFeeblemindedState, // :3126, FX_APPLIED
	[OPCODE_WEB]: fxSetWebState, // :5051, FX_APPLIED
	[OPCODE_MINOR_GLOBE]: fxSetMinorglobeState, // :5027, FX_APPLIED
	[OPCODE_SHIELD_GLOBE]: fxSetShieldglobeState, // :5040, FX_APPLIED
	[OPCODE_LORE]: fxLoreModifier, // :1804, FX_PERMANENT
};
for (const [opcode, stat] of Object.entries(MAIN_ABILITY_OPCODES)) {
	OPCODE_HANDLERS[opcode] = makeMainStatModifier(stat);
}
for (const [opcode, stat] of Object.entries(RESISTANCE_OPCODES)) {
	OPCODE_HANDLERS[opcode] = makeMainStatModifier(stat); // FXOpcodes.cpp:2066+ family
}

/** DR_IMMUNE — Actor.h:220. HandleDamageTypeMods substitutes it into the
 * `resisted` output when the reduction fully absorbs the hit (:7867–7869);
 * GemRB feeds it to DisplayCombatFeedback only, we fold it into the one
 * COMBAT log line standing in for that feedback. */
const DR_IMMUNE = 999999;

/**
 * Actor::HandleDamageTypeMods, BG2 branch (Actor.cpp:7816–7875) — the
 * percentage reduction keyed on the damage bit's dmginfo row
 * (Map<number, {resistStat}>, see dmginfo.js). GemRB's ModifyDamage entry
 * (:7723–7811) also holds the stone-skin absorption step (:7779–7807):
 * opcode 115 Stoneskin has no handler, so IE_STONESKIN never exists and
 * the absorption is a dead step we skip (documented deviation).
 * Resistances are percentage *bonuses* consumed directly — no THAC0-style
 * sign flip; a negative resistance (weakness) correctly adds damage.
 * @returns {number} post-reduction damage; ≤ 0 means HealOn100Plus (BG2
 *   ships it ON: unhardcoded/bg2/gemrb.ini:120 HEAL_ON_100PLUS=1) turned
 *   the hit into a heal, applied by the HP write below
 */
function handleDamageTypeMods(target, dmgInfo, damageType, damage) {
	const row = dmgInfo?.get(damageType);
	if (!row) {
		// :7820–7823 Log(ERROR, "Unhandled damagetype") + return 0 (no
		// change). GemRB logs every hit; logOnce keeps the sim log sane.
		logOnce(
			`dmgtype-${damageType}`,
			"ModifyDamage",
			`unhandled damagetype ${damageType} (no dmginfo row) — Actor.cpp:7821`,
		);
		return damage;
	}
	if (!row.resistStat) return damage; // :7825–7826 (stun/souleater/disease/chunking rows carry 0)
	// SPECIFIC_DMG_BONUS (IWD2 only, :7830–7846) is dead on BG2.
	let resistance = target.stats ? target.stats.getSafeStat(row.resistStat) | 0 : 0; // :7839 GetSafeStat
	// :7856–7861 "avoid buggy data": |resistance| above the slot's
	// maximum_values entry (the same table as the ClampStat law,
	// Actor.cpp:1504 — resists cap 200/100) is treated as 0.
	if (Math.abs(resistance) > MAXIMUM_VALUES[row.resistStat]) resistance = 0;
	// :7862 `static_cast<int>(damage * resistance / 100.0)` — float divide,
	// C++ truncation toward zero (Math.trunc), so −12.5 → −12.
	const resisted0 = Math.trunc((damage * resistance) / 100);
	const dmg = damage - resisted0; // :7863
	// :7864 Log(COMBAT, "Resisted {} of {} at {}% …") — GemRB prints the
	// true resisted value here and only later swaps DR_IMMUNE into the
	// feedback tail (:7867–7871); we collapse the feedback into this line,
	// so DR_IMMUNE surfaces here when the hit is fully absorbed.
	// DamageTypeToReadable is display-side and unported — bit value.
	const resisted = dmg <= 0 ? DR_IMMUNE : resisted0;
	mainLogger.combat(
		"ModifyDamage",
		"Resisted {} of {} at {}% resistance to {}",
		resisted,
		damage,
		resistance,
		damageType,
	);
	// :7869–7871 `if (!core->HasFeature(GFFlags::HEAL_ON_100PLUS)) damage
	// = 0;` — BG2 has the feature, so a negative result survives as a heal.
	return dmg;
}

/**
 * Actor::Damage port (Actor.cpp:4296–4620) — the behavioral subset this sim
 * can run without the animation/casting subsystems, in GemRB's order:
 * - :4299 IF_REALLYDIED → return 0 (dead targets take nothing);
 * - :4320–4335 modtype switch (MOD_ADDITIVE / MOD_ABSOLUTE / MOD_PERCENT,
 *   anything else: Log(ERROR) + return 0);
 * - :4345 mirror images — IE_MIRROR_IMAGE reads 0 on the unported stat
 *   system, GemRB skips the redirect roll (no RNG drawn);
 * - :4403–4406 `if (damage) ModifyDamage(hitter, damage, resisted,
 *   damagetype)` — the BG2 branch is handleDamageTypeMods (Actor.cpp:
 *   7816–7875) reading world.dmgInfo, GemRB's DamageInfoMap built from
 *   its own dmginfo.2da (Interface.cpp:937–952, dmginfo.js — an engine
 *   table, so it answers on every install including the BG2 demo);
 * - :4412–4436 `if (damage > 0)` wraps the chunky-death thresholds
 *   (unported — no LastDamageType) and :4432–4435 LastHitter marking
 *   (repeating-damage / XP attribution, HitBy param) — so a fully
 *   resisted hit marks nothing;
 * - :4440–4495 difficulty damage modifier (CFGCache.difficultyDamageMod):
 *   zero-scaled at Normal difficulty (the sim's operating point);
 * - :4496 Actor::GetHit (damage stance/sound/sleep-break/
 *   spell-disruption — animation + casting subsystems unported), then
 *   :4499–4501 LastDamage + trigger_tookdamage(damage) +
 *   trigger_hitby(LastHitter, type) (GemRB's own FIXME about LastHitter
 *   on spell damage stands verbatim); GemRB queues them after the HP
 *   write at :4528 and we fire them before — AddTrigger only appends to
 *   the queue, so the order is unobservable;
 * - :4528 `SetBase(IE_HITPOINTS, GetBase(IE_HITPOINTS) − damage)`. HP can
 *   go negative (chunking thresholds and death-on-negative are not
 *   modeled; the sim's existing combat.die() runs when HP reaches ≤ 0,
 *   standing in for GemRB's killed-blow path). A negative damage (resist
 *   > 100 %) heals; upstream SetBase→ClampStat caps nothing for IE_HITPOINTS
 *   (the max-HP cap lives in Actor::Heal :8166, a different path), and HP
 *   is not on the StatTable here yet (backlog), so the uncapped behavior
 *   stands;
 * - :4586 `if (damage == 0 && resisted == 0) return` guards the death/
 *   morale tail — a fully resisted hit changes no engine state either
 *   way, so our early return (which also skips the no-op HP write and
 *   log line) is equivalent; a *heal* (dmg < 0) passes the guard in both
 *   engines and fires its triggers.
 * @returns {number} damage applied (negative = healed)
 */
/**
 * Charm snap-out (Actor.cpp:2781-2799, the attackedby-trigger limb): a charmed
 * actor hurt by its charmer snaps out. EA_CHARMED hit by a good attacker
 * (EA <= GOODCUTOFF) reverts to ENEMY; EA_CHARMEDPC hit by an evil attacker
 * (EA >= EVILCUTOFF) reverts to PC. Only the plain charm effect (Parameter2 1 or
 * 1001) is removed. The upstream reads objects.LastAttacker in the trigger loop;
 * the sim runs it from damageActor with the hitter (the attack source). Removing
 * the charm fx tombstones it, so the expiry-pass allegiance restore does not fire
 * and the reverted EA sticks.
 */
function charmSnapOut(target, hitter) {
	if (!hitter || !target.fxqueue) return;
	const ea = target.allegiance ?? target.stats?.getStat(STAT.EA) ?? 0;
	const hitterEA = hitter.allegiance ?? hitter.stats?.getStat(STAT.EA) ?? EA.NEUTRAL;
	let revertToEA = 0;
	if (ea === EA.CHARMED && hitterEA <= EA.GOODCUTOFF) revertToEA = EA.ENEMY;
	else if (ea === EA.CHARMEDPC && hitterEA >= EA.EVILCUTOFF) revertToEA = EA.PC;
	if (!revertToEA) return;
	let charmfx = target.fxqueue.hasOpcodeWithParam(OPCODE_CHARM, 1);
	if (!charmfx) charmfx = target.fxqueue.hasOpcodeWithParam(OPCODE_CHARM, 1001);
	if (charmfx) {
		target.stats?.setStat(STAT.EA, revertToEA);
		target.allegiance = revertToEA;
		target.fxqueue.removeEffect(charmfx);
	}
}

export function damageActor(target, damage, damageType, hitter, modType = 0, world = undefined) {
	// Actor.cpp:4318–4331 scales the local `damage` in place per modType;
	// we mirror that with a local (biome noParameterAssign).
	let dmg = damage;
	// Actor.cpp:4299: `if (internalFlags & IF_REALLYDIED) return 0;`
	if (target.dead) return 0;

	switch (modType) {
		case 0: // MOD_ADDITIVE (:4322)
			break;
		case 1: // MOD_ABSOLUTE (:4326): damage = GetBase(IE_HITPOINTS) - damage
			dmg = (target.hp ?? 0) - dmg;
			break;
		case 2: // MOD_PERCENT (:4329): damage = GetStat(IE_MAXHITPOINTS)*damage/100
			dmg = Math.floor(((target.hpMax ?? target.hp ?? 0) * dmg) / 100);
			break;
		default:
			// Actor.cpp:4332: Log(ERROR, "Invalid modtype") + return 0.
			logOnce(`modtype-${modType}`, "Actor", `invalid modType ${modType} — Actor.cpp:4332`);
			return 0;
	}

	// Actor.cpp:4403–4406 `if (damage) ModifyDamage(hitter, damage,
	// resisted, damagetype)`. GemRB holds DamageInfoMap from interface init
	// (Interface.cpp:937–952); we kick the lazy table load and reduce once
	// it resolves. Deviation: a hit landing before the load answers takes
	// no reduction (dmginfo.2da is an engine table — every install has it;
	// only the scheduler can miss).
	// Stoneskin (Actor.cpp:7760–7778, ModifyDamage): a purely physical
	// (piercing/slashing/missile) hit is absorbed while skins remain.
	const STONESKIN_TYPES = DAMAGE_TYPE.PIERCING | DAMAGE_TYPE.SLASHING | DAMAGE_TYPE.MISSILE;
	if (dmg > 0 && !(damageType & ~STONESKIN_TYPES)) {
		const skins = target.stats?.getStat(STAT.STONESKINS) ?? 0;
		if (skins > 0) {
			target.stats.newStat(STAT.STONESKINS, -1, MOD_TYPE.ADDITIVE);
			return 0;
		}
	}
	if (world && !world.dmgInfo) ensureDmgInfo(world);
	dmg = handleDamageTypeMods(target, world?.dmgInfo, damageType, dmg);
	// Mirror image (Actor.cpp:4346–4354, Damage): a non-bypassed hit has a
	// 1-in-(images+1) chance to strike the real body; otherwise an image pops.
	if (dmg > 0) {
		const images = target.stats?.getStat(STAT.MIRRORIMAGES) ?? 0;
		if (images > 0) {
			const roll = luckyRoll({
				rng: world?.rng ?? Math.random,
				roller: target,
				dice: 1,
				sides: images + 1,
			});
			if (roll !== 1) {
				target.stats.newStat(STAT.MIRRORIMAGES, -1, MOD_TYPE.ADDITIVE);
				dmg = 0;
			}
		}
	}

	// :4412 `if (damage > 0)` gates the chunky-death block, and its
	// :4432–4435 tail marks LastHitter (only when empty, GemRB's
	// "repeating damage effects" guard) — post-resistance damage only.
	const hitterId = hitter?.globalId ?? 0;
	if (dmg > 0 && hitterId && !target.lastHitter) target.lastHitter = hitterId;
	// Actor::AttackedBy (:6633) — record the attackedby trigger / LastAttacker so
	// RefreshEffects can snap a charmed target out of charm when its charmer hurts it.
	if (dmg > 0 && hitter) attackedBy(target, hitter, world);

	// Actor.cpp:4438–4454 — the "sleep on fists" limb: a lethal *stunning*
	// blow does not kill, it puts the target to sleep for 2 rounds + 15 s per
	// point of overshoot and reduces the damage to leave exactly 1 HP.
	// `BaseStats[IE_HITPOINTS] <= (ieDword) damage` is **unsigned**, so any
	// negative damage (a heal) passes the guard too (quirk ported verbatim);
	// deviation: HP is off the StatTable here (no Base/Modified split — see
	// the header note), so `target.hp` serves both reads.
	if (
		target.stats &&
		(target.hp ?? 0) <= dmg >>> 0 && // :4438
		(target.stats.getStat(STAT.MINHITPOINTS) ?? 0) <= 0 && // :4440 Modified[IE_MINHITPOINTS]
		damageType & DAMAGE_TYPE.STUNNING // :4440 (0x800, damages.h:26 — a stun header already lands via convertDamageType case 5)
	) {
		const below1hp = (dmg >>> 0) - (target.hp ?? 0) + 1; // :4442
		// :4443–4446 stacking: HasEffectWithParamPair(fx_sleep_ref, 0, 0) is
		// MATCH_LIVE_FX + exact p2 + p1-argument-0-as-wildcard
		// (EffectQueue.cpp:1796–1810 — p1=0 accepts any stored p1).
		let sleepFx = null;
		for (const other of target.fxqueue?.effects ?? []) {
			if (other.opcode !== OPCODE_UNCONSCIOUS) continue; // MATCH_OPCODE
			if ((other.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue; // MATCH_LIVE_FX (:1306)
			if ((other.parameter2 ?? 0) !== 0) continue; // MATCH_PARAM2
			sleepFx = other;
			break;
		}
		const tps = world?.time?.ticksPerSec ?? DEFAULT_TICKS_PER_SEC;
		if (sleepFx) {
			// :4445 `sleep->Duration += below1hp * 15` — upstream Duration is
			// seconds; the sim stores ticks, so × tps (documented deviation).
			sleepFx.duration += below1hp * 15 * tps;
		} else {
			// :4447–4450 CreateEffect(…, FX_DURATION_INSTANT_LIMITED) +
			// core->ApplyEffect — upstream queues it for the *next* refresh;
			// deviation: we push the record now and the next
			// `refreshActorEffects` runs the op-39 handler (same moment).
			const roundSec = world?.time?.roundSec ?? 6; // Interface.cpp:903
			ensureFxqueue(target).effects.push({
				opcode: OPCODE_UNCONSCIOUS,
				target: 0,
				power: 0,
				parameter1: 0,
				parameter2: 0,
				parameter3: 0,
				parameter4: 0,
				timingMode: FX_DURATION.INSTANT_LIMITED,
				resistance: 0,
				duration: (2 * roundSec + below1hp * 15) * tps, // 2 rounds + 15 s per point below 1
				resource: "",
				source: "Damage",
			});
		}
		dmg = (target.hp ?? 0) - 1; // :4452 `damage = Modified[IE_HITPOINTS] - 1` → lands at exactly 1 HP
	}

	// Actor.cpp:4489–4496: GetHit(damage, killed) runs inside `if (damage > 0)`,
	// before the tookdamage trigger. GetHit → CheckSpellDisruption (:4143), and
	// on BG2 (!third, :4181) a casting actor is ALWAYS disrupted by a damaging
	// hit — the IWD2/EE concentration rolls are dead on BG2. The flag is
	// consumed by the cast's next SpellCore pass (GSUtils.cpp:2197
	// InterruptSpellcasting) and reset each Scriptable::Update tail
	// (Scriptable.cpp:184). currentSpell ≠ null is the sim's "casting" state
	// (objects.LastSpellTarget set).
	if (dmg > 0 && target.currentSpell) target.interruptCasting = true;
	if (dmg > 0) charmSnapOut(target, hitter); // Actor.cpp:2781-2799 attackedby limb

	// :4500–4501 triggers.
	const registry = world?.scriptRegistry;
	const tookId = triggerIdByName(registry, "TookDamage");
	if (tookId !== undefined) target.addTrigger?.(tookId, dmg);
	const hitById = triggerIdByName(registry, "HitBy");
	if (hitById !== undefined) target.addTrigger?.(hitById, target.lastHitter ?? 0, damageType);
	target.lastHitByType = damageType; // HitBy predicate input (script-triggers.js:144)

	// Actor.cpp:4586 `if (damage == 0 && resisted == 0) return` guards the
	// death/morale tail — after the (no-op at 0) HP write at :4528, which
	// our early return skips along with the log line.
	if (dmg === 0) return 0;

	// Actor.cpp:4528 `SetBase(IE_HITPOINTS, GetBase(IE_HITPOINTS) − damage)`.
	// Our COMBAT line stands in for DisplayCombatFeedback's damage print
	// (the :4586–4620 display path is unported; the resist line came from
	// handleDamageTypeMods).
	const hpBefore = target.hp ?? 0;
	target.hp = hpBefore - dmg;
	// Host seam: damage floaters (world text popups are DOM, pixels-vs-DOM law).
	world?.onDamage?.({ target, damage: dmg, damageType, hitter });
	mainLogger.combat(
		"Actor",
		"{} takes {} damage (type {}){} — HP {} → {}",
		describeActor(target),
		dmg,
		damageType,
		hitter ? ` from ${describeActor(hitter)}` : "",
		hpBefore,
		target.hp,
	);
	if (target.hp <= 0) die(target);
	return dmg;
}

/**
 * Scriptable::CastSpellEnd port (Scriptable.cpp:1021–1090):
 * - stance + completion sound (animation/audio subsystems, not modeled);
 * - SendTriggerToAll SpellCast/SpellCastPriest/SpellCastInnate keyed on
 *   SpellType (:1029–1042); the area script is skipped (area script
 *   scheduler unported — documented);
 * - objects.LastTargetPos re-lookup replaced by the stored cast target:
 *   GemRB looks up whoever occupies LastTargetPos at fire time (:1070–1083),
 *   which is the preset target we resolved when the cast started;
 * - target->AddTrigger(trigger_spellcastonme, caster, spellID) and
 *   objects.LastSpellOnMe = spellID (:1087–1090);
 * - the effect block either rides a projectile to impact (projectiles.js,
 *   docs/engine/specs/projectiles.md — GemRB CreateProjectile→Payload law)
 *   or, without a projectile server / map, lands directly via
 *   applySpellEffects — the Interface::ApplySpell route (Interface.cpp:3648),
 *   the documented no-server deviation.
 */
export function castSpellEnd(caster, cast, world) {
	// Scriptable.cpp:696–795 ModifyProjectile + :812 num_castings: a wild surge
	// shapes the spell (target / saves / projectile) before delivery. No-op for
	// a normal cast (wildSurgeMods absent). Clones cast.spell, so read it after.
	const surgeShape = applyWildSurgeMods(caster, cast, world);
	const spell = cast.spell;
	const spellID = spellResRefToNumber(cast.resRef) ?? 0;
	const registry = world.scriptRegistry;
	mainLogger.combat(
		"Spell",
		"{} finishes casting {} (#{}) on {}",
		describeActor(caster),
		cast.resRef,
		spellID,
		cast.target ? describeActor(cast.target) : "no target",
	);
	// Host seam: the message window shows casts (GemRB prints "X casts Y").
	world.onCastSpell?.({ caster, resRef: cast.resRef, target: cast.target });
	// Scriptable.cpp:1029–1042: SpellType 1 → trigger_spellcast, 2 →
	// trigger_spellcastpriest, default (innate, SPIN spells included) →
	// trigger_spellcastinnate.
	const triggerName =
		spell.spellType === 1
			? "SpellCast"
			: spell.spellType === 2
				? "SpellCastPriest"
				: "SpellCastInnate";
	const castId = triggerIdByName(registry, triggerName);
	const map = caster.map ?? world.maps?.find((m) => m.actors?.includes(caster));
	if (castId !== undefined && map) {
		for (const listener of map.actors) {
			// GemRB's SendTriggerToAll reaches area scripts too (unported);
			// the caster's own spell triggers fire through its own script
			// state the same way combat records work.
			listener.addTrigger?.(castId, caster.globalId, spellID);
		}
	}
	if (cast.target) {
		const onMeId = triggerIdByName(registry, "SpellCastOnMe");
		if (onMeId !== undefined) cast.target.addTrigger?.(onMeId, caster.globalId, spellID);
		cast.target.lastSpellOnMe = spellID; // Scriptable.cpp:1090 objects.LastSpellOnMe
		const header = spell.extHeaders?.[cast.headerIndex];
		const proDef = header ? world.projectiles?.get(header.projectileAnimation) : undefined;
		if (proDef && map && !proDef.extension) {
			// Spell.cpp:271–277: FX_TARGET_SELF effects skip the projectile
			// and reach the caster at cast end; the payload carries the rest.
			applySpellEffects(caster, spell, cast.headerIndex, cast.level, cast.target, world, {
				selfOnly: true,
			});
			// Spell::GetProjectile + Map::AddProjectile (Spell.cpp:279–290,
			// Map.cpp:2485–2501): the block lands when the flight arrives.
			// CreateProjectile :812 replicates the projectile num_castings times;
			// ModifyProjectile :789–794 scales pro.Speed (0 → 1).
			for (let i = 0; i < surgeShape.count; i++) {
				const pro = new Projectile({
					def: proDef,
					caster,
					map,
					target: cast.target,
					onImpact: (t) =>
						applySpellEffects(caster, spell, cast.headerIndex, cast.level, t, world, {
							skipSelf: true,
							projectile: header.projectileAnimation,
						}),
				});
				if (surgeShape.speedMod) {
					pro.speed = Math.floor((pro.speed * surgeShape.speedMod) / 100);
					if (!pro.speed) pro.speed = 1;
				}
				map.addProjectile(pro);
			}
		} else {
			// No server (tests), no map, area-extension .PRO (unported —
			// spec §7), or a cold .pro cache: direct-apply route. Kick the
			// cache load so later casts ride the projectile. num_castings
			// ("cast spell param1 times", :1511) repeats the direct delivery.
			for (let i = 0; i < surgeShape.count; i++) {
				applySpellEffects(caster, spell, cast.headerIndex, cast.level, cast.target, world);
			}
			if (header && proDef === undefined && world.projectiles) {
				world.projectiles.ensure(header.projectileAnimation);
			}
		}
	}
	// ResetCastingState (Scriptable.cpp:1190): clears SpellResRef +
	// casting glow; the JS analog owner.currentSpell is cleared by the
	// caller. The glow FX is animation state (not modeled).
}

/**
 * Spell::GetEffectBlock + EffectQueue::AddAllEffects/ApplyEffect port.
 * GemRB stamps each effect with CasterID/CasterLevel/SpellLevel/SourceFlags
 * (Spell.cpp:240–242), forces SF_HOSTILE on Damage effects on non-PST
 * builds (Spell.cpp:234–236), sends FX_TARGET_SELF effects to the caster's
 * selfqueue and everything else with the projectile to the hit target
 * (Spell.cpp:265–278). With no projectile subsystem the preset target
 * receives its effects here, once.
 * @param {object} caster Scriptable caster
 * @param {object} spell parsed SPL
 * @param {number} headerIndex header chosen by getHeaderIndexFromLevel
 * @param {number} level caster level (fx.CasterLevel)
 * @param {object} target FX_TARGET_PRESET target
 * @param {object} world sim world (rng + scriptRegistry)
 */
/**
 * UI-driven instant cast (spellbook "cast" button). Loads the SPL through the
 * world spellLoader, picks the header for the caster's level and applies its
 * effects to the target (self when absent). Deviation, stated per the parity
 * law: the full SpellCore state machine (casting time, stance, projectile
 * travel — GSUtils.cpp:2236–2403) runs for script casts; this host convenience
 * delivers the payload immediately so the spellbook is usable before the
 * targeting UI is ported. Returns {ok, name?, reason?}.
 * @param {import("./game.js").Game} game
 */
/**
 * Apply a consumable's usage effects (ITM first extended header) to the user.
 * GemRB routes item use through the same EffectQueue as spells (Item::Use →
 * AddEffects); we reuse applySpellEffects with the ITM headers as the payload.
 * The host owns charge consumption / removal. Returns {ok, reason?}.
 * @param {import("./game.js").Game} game
 */
export function applyItemUsage(game, actor, itm) {
	const header = itm?.extHeaders?.[0];
	if (!header?.effects?.length) return { ok: false, reason: "no usage effects" };
	applySpellEffects(actor, { extHeaders: itm.extHeaders }, 0, actor?.level ?? 1, actor, game);
	return { ok: true };
}

export async function castSpellNow(game, caster, resRef, target) {
	const loader = game?.spellLoader;
	if (!loader) return { ok: false, reason: "no spell backend" };
	const spell = await loader.load(resRef);
	if (!spell) return { ok: false, reason: "unknown spell" };
	const tgt = target ?? caster;
	// No action system (headless callers): instant delivery, the pre-window law.
	if (!caster?.queueActions) {
		const level = caster?.level ?? 1;
		const headerIndex = getHeaderIndexFromLevel(spell.extHeaders, level, spell.flags);
		applySpellEffects(caster, spell, headerIndex, level, tgt, game);
		// Same host seam as script casts so burst / audio / overhead cues fire.
		game?.onCastSpell?.({ caster, resRef, target: tgt });
		depleteMemorizedSpell(caster, resRef);
		return { ok: true, name: spell.name ?? resRef };
	}
	// Casting window (round 261, option B): deplete at cast start (a disrupted
	// cast stays lost, HandleCastingStance Scriptable.cpp:1311), queue the
	// interruptible SpellbookCast action, and resolve on delivery — the host's
	// .then() fires when the cast completes, preserving the {ok,name} contract.
	// onCastSpell fires at delivery in castSpellEnd, not here.
	depleteMemorizedSpell(caster, resRef);
	// CommandActor (Actor.cpp:3808–3814): a GUI spell command clears the previous
	// order before AddAction. ClearActions() defaults to skipFlags=0
	// (Scriptable.h:362) — unlike Stop(3) it releases even a non-interruptible
	// current action and wipes the queue (Scriptable.cpp:439–486), then resets
	// WaitCounter and Interrupt()s the actor. Without this the SpellbookCast
	// queues behind a held Attack action and the delivery promise never resolves
	// (round 275). ResetAttackProjectile is unmodelled (same deviation as stop()).
	caster.releaseCurrentAction?.();
	if (caster.actionQueue) caster.actionQueue.length = 0;
	caster.waitCounter = 0;
	caster.interrupt?.();
	return new Promise((resolve) => {
		caster.queueActions(
			[
				{
					name: "SpellbookCast",
					str0: resRef,
					int0: caster.level ?? 1,
					objects: [tgt.globalId],
					_completion: { resolve },
				},
			],
			game,
		);
	});
}

/** Spellbook.cpp:950 DepleteSpell: casting spends one usable memorized copy
 * (CREMemorizedSpell.Flags bit0). Innates/known-only spells have no memorized
 * copy and so never deplete. Rest recharges via restParty. */
export function depleteMemorizedSpell(caster, resRef) {
	const list = caster?.cre?.memorizedSpells ?? caster?.memorizedSpells;
	if (!list) return false;
	const key = resRef.toUpperCase();
	const copy = list.find((m) => (m.resRef ?? m).toUpperCase() === key && (m.flags ?? 1) & 1);
	if (!copy) return false;
	copy.flags = (copy.flags ?? 1) & ~1;
	return true;
}

/** LearnSpell flags (Spellbook.h:33-37). */
export const LS_ADDXP = 1; // give XP for learning it
export const LS_LEARN = 2; // give a message when learned
export const LS_STATS = 4; // the learn-chance roll
export const LS_MEMO = 8; // memorize it instantly (add innate)
export const LS_NOXP = 16; // disable the XP (overrides LS_ADDXP)

/**
 * Actor::LearnSpell (Actor.cpp:6405) — add a spell to the known spellbook (and
 * memorize it when LS_MEMO). Already-known + !LS_MEMO → no-op (LSR_KNOWN). The
 * spell is read from the hot cache when present, else loaded async and learned on
 * resolution. Innates are always memorized (Actor.cpp:6417). The LS_STATS
 * learn-chance roll (Actor.cpp:6425) only fires at difficulty > Normal — the sim
 * operates at Normal and intmod is not on the demo, so it is skipped (documented
 * deviation). LS_LEARN message + LS_ADDXP XP ride the onLearnSpell host seam.
 */
export function learnSpell(game, actor, resRef, flags = 0) {
	if (!actor || !resRef) return;
	const key = resRef.toUpperCase();
	if (!(flags & LS_MEMO) && (actor.spells ?? []).includes(key)) return; // LSR_KNOWN
	const loader = game?.spellLoader;
	const cached = loader?.peek?.(key);
	if (cached !== undefined) {
		if (cached) learnSpellApply(game, actor, key, cached, flags);
		return; // null → LSR_INVALID (not a real spell)
	}
	loader?.load?.(key).then((spl) => {
		if (spl) learnSpellApply(game, actor, key, spl, flags);
	});
}

function learnSpellApply(game, actor, key, spell, flags) {
	let memo = flags;
	if (spell.spellType === 4) memo |= LS_MEMO; // IE_SPL_INNATE, Actor.cpp:6417
	actor.spells = actor.spells ?? [];
	if (!actor.spells.includes(key)) actor.spells.push(key);
	if (memo & LS_MEMO) {
		const copy = { resRef: key, flags: 1 };
		if (actor.cre?.memorizedSpells) {
			actor.cre.memorizedSpells.push(copy);
		} else {
			actor.memorizedSpells = actor.memorizedSpells ?? [];
			actor.memorizedSpells.push(copy);
		}
	}
	// LS_LEARN message (Actor.cpp:6450) + LS_ADDXP XP (Actor.cpp:6470) — host seam.
	game?.onLearnSpell?.({ actor, resRef: key, spell, flags: memo });
}

export function applySpellEffects(caster, spell, headerIndex, level, target, world, opts = {}) {
	const header = spell.extHeaders?.[headerIndex];
	if (!header) return;
	const spellLevel = spell.spellLevel ?? 0;
	// Spell turning (IE_BOUNCE, op 199): a spell of a bounced level reflects
	// back at the caster. The bounced flag stops a reflect loop between two
	// turning-protected actors.
	const bounce = target?.stats?.getStat(STAT.BOUNCE) ?? 0;
	if (bounce && bounce & (1 << spellLevel) && !opts.bounced && caster && caster !== target) {
		world?.onSpellBounced?.({ target, caster, spellLevel });
		applySpellEffects(caster, spell, headerIndex, level, caster, world, { ...opts, bounced: true });
		return;
	}
	// Spell-level protection (minor globe / spell immunity): a spell whose innate
	// level matches a live op-102 Protection:SpellLevel record is absorbed before
	// any effect lands (FXOpcodes.cpp:3571; EffectQueue immunity gate). Round 245:
	// reads the live record by Parameter1 (the immunity-family effect-queue
	// approach) rather than the IE_MINORGLOBE bitmask, so the op-155 globe marker
	// (bit 0) cannot mis-protect level-0 spells.
	if (target?.fxqueue?.hasOpcodeWithParam1?.(102, spellLevel)) {
		world?.onSpellAbsorbed?.({ target, spellLevel });
		return;
	}
	// check_type projectile immunity (EffectQueue.cpp:806): a live op-83
	// Protection:Projectile record whose Parameter2 matches the incoming
	// projectile blocks the payload. opts.projectile is the PRO index
	// (fx.Projectile, Spell.cpp:281); self-target effects carry projectile 0 and
	// are delivered at cast end, so they never ride this gate. The IMM_PROJECTILE
	// stat bit is presentation in the port's effect-queue approach.
	if (opts.projectile && target?.fxqueue?.hasOpcodeWithParam?.(83, opts.projectile)) {
		return;
	}
	// Spell.cpp:271–277 split: a projectile payload pass excludes the
	// self-target effects that were already delivered at cast end (and vice
	// versa). A pass with nothing to deliver consumes no RNG (GemRB's
	// AddEffect/queue-add arms don't roll).
	let effects = header.effects;
	const { selfOnly = false, skipSelf = false } = opts;
	if (selfOnly || skipSelf) {
		effects = effects.filter((fx) => (fx.target === FX_TARGET.SELF) === selfOnly);
		if (effects.length === 0) return;
	}
	// EffectQueue.cpp:657: `ieDword randomValue = core->Roll(1, 100, -1)` —
	// ONE shared 0..99 roll for the whole queue, consumed even when every
	// effect covers the full probability window (RNG-stream parity).
	const randomValue = roll(world.rng, 1, 100, -1);
	// EffectQueue.cpp:662–664 AddAllEffects: `target->RollSaves()` runs once
	// per application right after the shared probability roll and before the
	// effect loop — the five lastSave dice (one per save type) the fx's
	// CheckSaves below will consume. Only re-rolls when the previous
	// application used a save (Scriptable.rollSaves).
	target?.rollSaves?.(world);
	for (const raw of effects) {
		applyEffect(caster, spell, raw, level, target, randomValue, world, opts.position);
	}
}

/**
 * One EffectQueue::ApplyEffect pass (first_apply, :1127–1260). GemRB's gate
 * order: SF_HOSTILE/AttackedBy (:1163–1166) → NeedPrepare timing switch
 * (:1195) → opcode dispatch — but CheckResistances (probability, dice, MR,
 * saves) is a static run called ahead of the timing check for the first
 * application (AddAllEffects → ApplyEffect → `if (res != FX_NOT_APPLIED)
 * ...` path through :1141–1160). We follow the same order so the dice/RNG
 * consumption lines up with GemRB.
 */
function applyEffect(caster, spell, raw, level, target, randomValue, world, position) {
	const fx = { ...raw };
	if (
		fx.opcode === OPCODE_DIMENSION_DOOR ||
		fx.opcode === 141 ||
		fx.opcode === OPCODE_SPELL_CAST_POINT
	) {
		// Spell.cpp:265–277 carries the cast destination into the effect.
		const point = position ?? target?.pos;
		if (point) fx.position = { ...point };
	}

	// Spell.cpp:240–242 (CasterID/CasterLevel/SpellLevel; SourceFlags/SourceRef).
	fx.casterLevel = level;
	fx.spellLevel = spell.spellLevel;
	fx.sourceFlags = spell.flags;
	fx.sourceRef = spell.resRef ?? spell.name ?? "";
	fx.primaryType = spell.primaryType ?? 0; // school (SPL header @37)
	fx.secondaryType = spell.secondaryType ?? 0;
	// Spell.cpp:234–236: the Damage opcode always carries SF_HOSTILE on BG2
	// (pstFriendly is false on this build).
	if (fx.opcode === OPCODE_DAMAGE) fx.sourceFlags |= SF_HOSTILE;

	// Spell.cpp:262–264: FX_TARGET_UNKNOWN → PRESET.
	if (fx.target === FX_TARGET.UNKNOWN) fx.target = FX_TARGET.PRESET;
	// Spell.cpp:265–271: self-target effects skip the projectile and hit the
	// caster immediately; all other resolvable types route to the preset
	// target (the queue-based target fan-out needs the fxqueue, unported).
	const fxTarget = fx.target === FX_TARGET.SELF ? caster : target;

	// EffectQueue.cpp:1149–1153: GemRB stat-based chance — ProbabilityRangeMin
	// == 100 marks ProbabilityRangeMax as a stat index on the owner; the real
	// upper bound is the owner's stat value (and the min resets to 0).
	if (fx.probabilityRangeMin === 100 && caster?.stats) {
		fx.probabilityRangeMin = 0;
		fx.probabilityRangeMax = caster.stats.getSafeStat(fx.probabilityRangeMax) ?? 0;
	}

	// EffectQueue.cpp:737 CheckProbability: the shared queue roll must land
	// inside [ProbabilityRangeMin, ProbabilityRangeMax], or GemRB skips.
	if (randomValue < fx.probabilityRangeMin || randomValue > fx.probabilityRangeMax) return;

	// EffectQueue.cpp:690–720 CheckLevel (EFFECT_DICED; Damage is one):
	// `if (fx->IsVariable) DiceThrown += CasterLevel;` then Parameter1 =
	// DICE_ROLL(Parameter1), DICE_ROLL(a) = core->Roll(DiceThrown,
	// DiceSides, a) (EffectQueue.h:80). DiceThrown 0 consumes no RNG
	// (core->Roll(0,...) draws nothing), so fixed damage stays fixed.
	if (fx.opcode === OPCODE_DAMAGE) {
		const diceThrown = fx.diceThrown + (fx.isVariable ? level : 0);
		fx.parameter1 = roll(world.rng, diceThrown, fx.diceSides, fx.parameter1);
	}

	// EffectQueue.cpp:746–762 CheckOpcodeImmunity: a live op-101 Protection:Opcode
	// record whose Parameter2 matches this opcode blocks it (FX_NOT_APPLIED).
	// Protection:Opcode2 (op 166, FX_ABORT) is IWD-only, unported on BG2.
	if (target.fxqueue?.hasOpcodeWithParam?.(101, fx.opcode)) return;
	// check_type source immunity (EffectQueue.cpp:792–797): a live op-206
	// Protection:Spell record whose Resource matches this spell's SourceRef
	// blocks the whole spell. An empty SourceRef is never resisted.
	if (fx.sourceRef && target.fxqueue?.hasOpcodeWithResource?.(206, fx.sourceRef)) return;
	// check_type school immunity (EffectQueue.cpp:811–817): a live op-204
	// Protection:School record whose Parameter2 matches the spell's PrimaryType
	// blocks it — but not self-cast spells, and MagicAttack (SecondaryType 4)
	// pierces generic magical defences.
	if (
		fx.primaryType &&
		caster !== target &&
		fx.secondaryType !== 4 &&
		target.fxqueue?.hasOpcodeWithParam?.(204, fx.primaryType)
	)
		return;
	// check_type secondary-type immunity (EffectQueue.cpp:820–826): a live op-205
	// Protection:SecondaryType record matching the spell's SecondaryType blocks
	// it (not self-cast). No pierce exception here (unlike school immunity).
	if (
		fx.secondaryType &&
		caster !== target &&
		target.fxqueue?.hasOpcodeWithParam?.(205, fx.secondaryType)
	)
		return;
	// check_type decrementing level immunity (EffectQueue.cpp:829–835, Spell
	// Shield): a live op-201 record protecting this spell level consumes charges
	// (Parameter1) by the spell's power; not self-cast, not MagicAttack, and the
	// EE bypass-bounce resistance skips it. fx.spellLevel stands in for fx.Power.
	if (
		fx.spellLevel &&
		fx.resistance !== FX_RESISTANCE.NO_RESIST_BYPASS_BOUNCE &&
		caster !== target &&
		fx.secondaryType !== 4 &&
		target.fxqueue?.hasOpcodeWithParam?.(201, fx.spellLevel)
	) {
		if (target.fxqueue.decreaseParam1OfEffect(201, fx.spellLevel)) return;
	}
	// check_type spelltrap absorb (EffectQueue.cpp:862–875): a live op-259 record
	// protecting this spell level stores the absorbed level in Parameter3 and
	// consumes charges; same self/pierce/bypass-bounce exclusions as Spell Shield.
	if (
		fx.spellLevel &&
		fx.resistance !== FX_RESISTANCE.NO_RESIST_BYPASS_BOUNCE &&
		caster !== target &&
		fx.secondaryType !== 4
	) {
		const trap = target.fxqueue?.hasOpcodeWithParamPair?.(259, 0, fx.spellLevel);
		if (trap) {
			trap.parameter3 = (trap.parameter3 ?? 0) + fx.spellLevel;
			if (target.fxqueue.decreaseParam1OfEffect(259, fx.spellLevel)) return;
		}
	}
	// check_type decrementing school immunity (EffectQueue.cpp:845–851): a live
	// op-223 record protecting this school consumes one charge (DecreaseEffect).
	if (fx.primaryType && caster !== target && fx.secondaryType !== 4) {
		const prot = target.fxqueue?.hasOpcodeWithParam?.(223, fx.primaryType);
		if (prot && (prot.parameter1 ?? 0) > 0) {
			prot.parameter1--;
			return;
		}
	}
	// check_type decrementing secondary-type immunity (EffectQueue.cpp:853–859).
	if (fx.secondaryType && caster !== target) {
		const prot = target.fxqueue?.hasOpcodeWithParam?.(226, fx.secondaryType);
		if (prot && (prot.parameter1 ?? 0) > 0) {
			prot.parameter1--;
			return;
		}
	}
	// CheckMagicResistance (EffectQueue.cpp:951, BG2 2.5-style :984): the shared
	// queue roll vs the target's IE_RESISTMAGIC, signed compare; equipped timing
	// modes (2/5/8, fx_equipped :251) bypass MR. SELECTIVE_MAGIC_RES / iwd2fx are
	// not BG2 features. A resisted effect is FX_NOT_APPLIED (no save roll after).
	if (fx.resistance === FX_RESISTANCE.CAN_RESIST_CAN_DISPEL) {
		const mode = fx.timingMode & 0xff;
		const equipped = mode === 2 || mode === 5 || mode === 8;
		if (!equipped) {
			const mr = (target.stats?.getStat?.(STAT.RESISTMAGIC) ?? target.magicResistance ?? 0) | 0;
			if ((randomValue | 0) < mr) return; // resisted
		}
	}

	// EffectQueue.cpp:994–1076 CheckSaves (BG2 path — no iwd2fx/pstflags/
	// IWD_REST_SPAWNS): bonus starts at the effect's SavingThrowBonus; the
	// school/generic bonus refs (fx_spell_resistance :1001,
	// fx_ac_vs_creature_type :1004, fx_spell_focus :1006) and the
	// specialist-mage pair (:1012–1018) all live on opcode/class systems not
	// ported, so they contribute 0. Bit i of SavingThrowType asks
	// GetSavingThrow(save i); the first success breaks the loop (:1026–1038).
	// saved + save-for-half halves Parameter1 with C unsigned division
	// (:1059/1069, DamageFlags::SaveForHalf 0x100 / FailForHalf 0x200,
	// Actor.h:375–376); plain saved skips the whole effect (FX_NOT_APPLIED,
	// :1064–1066 — the "{} saved against effect" log line has no display
	// sink here); a failed save of a FailForHalf damage effect also halves.
	let saved = false;
	if (fx.savingThrowType !== 0 && fxTarget?.getSavingThrow) {
		const bonus = fx.savingThrowBonus; // :1001 (bonus refs contribute 0)
		for (let i = 0; i < 5; i++) {
			if (fx.savingThrowType & (1 << i)) {
				saved = fxTarget.getSavingThrow(i, bonus); // :1035
				if (saved) break; // :1036–1038
			}
		}
	}
	if (saved) {
		const isDamageFx = fx.opcode === OPCODE_DAMAGE; // :1020–1025
		const saveForHalf =
			fx.isSaveForHalfDamage !== 0 ||
			(isDamageFx && (fx.isVariable & DAMAGE_FLAGS.SAVE_FOR_HALF) !== 0); // :1040
		if (saveForHalf) {
			fx.parameter1 = (fx.parameter1 >>> 0) >>> 1; // /= 2 unsigned
		} else {
			return; // FX_NOT_APPLIED :1065
		}
	} else if (fx.opcode === OPCODE_DAMAGE && (fx.isVariable & DAMAGE_FLAGS.FAIL_FOR_HALF) !== 0) {
		fx.parameter1 = (fx.parameter1 >>> 0) >>> 1; // :1068–1070
	}

	// EffectQueue.cpp:1163–1166: SF_HOSTILE effects make the victim hostile
	// toward the caster (Actor::AttackedBy) before the opcode runs.
	if (fx.sourceFlags & SF_HOSTILE && fxTarget !== caster) {
		attackedBy(fxTarget, caster, world);
	}

	// EffectQueue.cpp:1228–1233: `globals.Opcodes[fx->Opcode]` dispatch, and
	// `if (!ed) return res(FX_ABORT)` for unknown opcodes — GemRB aborts the
	// rest of the queue. Unported opcodes here are skipped individually
	// (GemRB would have applied them) and logged once per opcode so nothing
	// vanishes silently.
	if (!OPCODE_HANDLERS[fx.opcode]) {
		// FXOpcodes.cpp:6123–6200: op 215 PlayVisualEffect paints a VEF/VVC
		// cell — pure presentation with no model state (rule 5), so the
		// skip is routine and logs at DEBUG. Every other unported opcode
		// keeps the WARNING (real behavior is missing there).
		if (fx.opcode === 215) {
			dbg(
				"EffectQueue",
				"opcode 215 PlayVisualEffect skipped (presentation-only) — FXOpcodes.cpp:6123",
			);
			return;
		}
		logOnce(
			`opcode-${fx.opcode}`,
			"EffectQueue",
			`opcode ${fx.opcode} unported; effect skipped (GemRB applies it via its opcode table) — EffectQueue.cpp:1228`,
		);
		return;
	}

	// EffectQueue.cpp:1195–1265: the timing-mode state machine (first_apply
	// duration preparation, delayed onset → triggered mode, duration expiry →
	// JUST_EXPIRED tombstone) lives in the target's EffectQueue (effects.js).
	// GemRB persists live effects by copying them to the target's queue
	// (Interface.cpp:3701–3717); we attach the queue lazily on the target's
	// first effect (deviation: GemRB's Actor ctor always owns one).
	ensureFxqueue(fxTarget);
	fx.caster = caster; // carried on the record so the queue's per-tick
	// re-apply can pass the original caster (GemRB resolves sourceID/sourceRef)
	fxTarget.fxqueue.applyEffectOnTarget(fx, fxTarget, world);
	// Hot path (every effect, every tick re-apply) — labels only on DEBUG.
	if (dbgEnabled()) {
		mainLogger.debug(
			"EffectQueue",
			"op {} (p1={} p2={}) applied to {} by {}",
			fx.opcode,
			fx.parameter1,
			fx.parameter2,
			describeActor(fxTarget),
			describeActor(caster),
		);
	}
}

/**
 * The SpellCore action body (GSUtils.cpp:2236–2403), parameterized by the
 * SC_* flags its wrappers pass (Actions.cpp:2689/2721/2745):
 *
 * - Spell:            SC_NO_DEAD|SC_RANGE_CHECK|SC_DEPLETE|SC_AURA_CHECK
 * - ForceSpell:       SC_NOINTERRUPT|SC_SETLEVEL  (no range check!)
 * - ReallyForceSpell: SC_NOINTERRUPT|SC_SETLEVEL|SC_INSTANT
 *
 * The two Force variants are registered by script-actions.js; casts with
 * unported flags (range/deplete/aura) are refused here instead of faked.
 *
 * State lives on owner.currentSpell — the JS analog of the Caster's
 * SpellResRef + CurrentActionState. GemRB runs one pass per scheduler tick
 * (Scriptable::processActions): first pass resolves the spell and starts the
 * cast, later passes decrement the countdown and fire when it reads zero.
 */
export function spellCoreAction(flags) {
	return ({ action, owner, world }) => {
		// GSUtils.cpp:2263 GetStoredActorFromObject runs on **every** pass
		// (GemRB re-invokes SpellCore wholesale each scheduler tick), so the
		// target re-resolves per pass and can die or leave between passes.
		// NO_DEAD (Spell/SpellNoDec wrappers, Actions.cpp:2689/2702) is the
		// GA_NO_DEAD search flag: a dead target resolves to null → the action
		// releases (GSUtils.cpp:2294, plus SetStance(IE_ANI_READY), unported).
		let target = world.resolveObject?.(actionObjectOf(action), owner);
		if (target && flags & SC.NO_DEAD && (target.internalFlags ?? 0) & IF_REALLYDIED) {
			target = null;
		}
		if (!target) {
			releaseCast(owner, { ok: false, reason: "no target" });
			return "done";
		}
		const cast = owner.currentSpell;
		if (!cast) {
			// GSUtils.cpp:2246–2262 ResolveSpellName: ResRef form
			// (ForceSpellRES; int0 = level) or number form (int0 = spell
			// number; int1 = level under SC_SETLEVEL — SpellCore.cpp:2271–
			// 2281). Spell number → 3-digit suffixed ResRef
			// (GSUtils.cpp:151–165); an invalid number releases the action.
			const level = flags & SC.SETLEVEL ? (action.str0 ? action.int0 : action.int1) : 0;
			const resRef = action.str0 ? action.str0.toUpperCase() : spellNumberToResRef(action.int0);
			if (!resRef) return "done";
			// GemRB's gamedata->GetSpell blocks synchronously; the scheduler
			// is async (area-boot.js precedent), so the cast holds in a
			// "loading" phase while the SPL resource resolves. A hot-cache
			// peek starts the cast on the same pass.
			const loader = world.spellLoader;
			const cached = loader?.peek?.(resRef);
			if (cached !== undefined && cached !== null) {
				owner.currentSpell = makeCast(resRef, level, target, cached);
				owner.currentSpell._completion = action._completion;
				return spellCorePass(owner, action, world, flags);
			}
			if (!loader) return "done"; // no resource backend → Exists false
			const placeholder = { pending: true, resRef, level, _completion: action._completion };
			owner.currentSpell = placeholder;
			loader
				.load(resRef)
				.then((spell) => {
					placeholder.loaded = spell ?? null;
					placeholder.settled = true;
				})
				.catch(() => {
					placeholder.loaded = null;
					placeholder.settled = true;
				});
			return undefined; // first pass only starts the load
		}

		if (cast.pending) {
			if (!cast.settled) return undefined; // resource still resolving
			if (!cast.loaded?.extHeaders?.length) {
				// Exists false / unparseable → ReleaseCurrentAction.
				releaseCast(owner, { ok: false, reason: "unknown spell" });
				return "done";
			}
			owner.currentSpell = makeCast(cast.resRef, cast.level, target, cast.loaded);
			owner.currentSpell._completion = cast._completion;
			return spellCorePass(owner, action, world, flags);
		}
		cast.target = target; // re-resolved this pass (see above)
		return spellCorePass(owner, action, world, flags);
	};
}

/**
 * The per-pass body once the spell resource and a live target are in hand:
 * GemRB's SpellCore middle section (GSUtils.cpp:2283–2355) followed by the
 * int2-gated cast-or-countdown tail (GSUtils.cpp:2357–2399).
 */
function spellCorePass(owner, action, world, flags) {
	const cast = owner.currentSpell;
	// GSUtils.cpp:2191–2205 InterruptSpellcasting: a caster flagged by GetHit
	// (damaged mid-cast) aborts the cast before anything else this pass —
	// "ouch, we got hit". Party reads SpellDisrupted, others SpellFailed
	// (HCStrings, strrefs.h:28/178); the verbal constant is presentation.
	if (owner.interruptCasting) {
		const strings = world?.thieving?.strings ?? ((hc) => hc);
		const hc = owner.isPC ? 6 : 156; // HC.SpellDisrupted / HC.SpellFailed
		displayStringCore(world, owner, { strref: strings(hc), flags: DS_CONSOLE });
		releaseCast(owner, { ok: false, reason: "interrupted" });
		return "done";
	}
	// GSUtils.cpp:2283: an Immobile sender releases the action.
	if (immobileTarget(owner)) {
		releaseCast(owner, { ok: false, reason: "immobile" });
		return "done";
	}
	// GSUtils.cpp:2299–2317: non-forced casts to a target that is invisible
	// to the caster (and neither the caster itself) release with
	// trigger_targetunreachable — the caster "notices" the target is gone.
	// Upstream's IF_ACTIVE|IF_VISIBLE and IE_AVATARREMOVAL tests are always
	// true/absent in the sim; SF_TARGETS_INVISIBLE never occurs on BG2
	// spells, but the check is ported (Core/Spell.h:35). No Autopause/red
	// string (presentation).
	if (
		!(flags & SC.NOINTERRUPT) &&
		owner !== cast.target &&
		!(cast.spell.flags & SF.TARGETS_INVISIBLE) &&
		isInvisibleTo(cast.target, owner)
	) {
		owner.addTrigger?.(TRIGGER_TARGETUNREACHABLE, cast.target.globalId);
		releaseCast(owner, { ok: false, reason: "target unreachable" });
		return "done";
	}
	// GSUtils.cpp:2319–2337 SC_RANGE_CHECK: walk to the casting distance,
	// and hold the action while doing so.
	if (flags & SC.RANGE_CHECK) {
		const distPx = spellCastingDistancePx(cast.spell, owner, cast.target);
		if (distPx !== Infinity) {
			if (personalDistancePx(owner, cast.target) > distPx) {
				// MoveNearerTo(tar, dist, MNT::FinalDistance)
				// (GSUtils.cpp:2326): walk toward the target until within
				// dist px. Unreachable ⇒ upstream returns too (action holds).
				owner.movable?.walkTo({ x: cast.target.x, y: cast.target.y }, distPx);
				return undefined;
			}
			if (owner.movable?.inMove) return undefined; // GSUtils.cpp:2337
		}
		// The LOS limb (GSUtils.cpp:2328, gated on !SF_NO_LOS) is unmodelled:
		// the sim has no line-of-sight raycast, and with visualRange 0 on
		// BG2 the walk-to-contact gate dominates anyway.
	}
	// GSUtils.cpp:2340: face the target on every pass once in range.
	faceToward(owner, cast.target);
	// GSUtils.cpp:2348: AuraPolluted() (Scriptable.cpp:1626–1643 — true iff
	// AuraCooldown ≠ 0) blocks when SC_AURA_CHECK **and** int2Parameter ≠ 0.
	// The sim has no aura system; owner.auraCooldown is the seam (always 0
	// today, so the limb never fires on BG2).
	if (flags & SC.AURA_CHECK && action.int2 && (owner.auraCooldown ?? 0) > 0) {
		return undefined;
	}
	if (cast.state >= 0) {
		// GSUtils.cpp:2386–2394: `duration = CurrentActionState--`; hold the
		// action while the countdown reads > 0, fire when it reads 0.
		const duration = cast.state;
		cast.state = duration - 1;
		if (duration > 0) return undefined;
		mainLogger.debug(
			"Spell",
			"{} cast timer elapsed ({} → fire)",
			describeActor(owner),
			cast.resRef,
		);
		castSpellEnd(owner, cast, world);
		releaseCast(owner, { ok: true, name: cast.spell.name ?? cast.resRef });
		return "done";
	}
	return continueCast(owner, world, flags);
}

/**
 * Spell::GetCastingDistance (Spell.cpp:330–353) seen through GetSpellDistance
 * (GSUtils.cpp:2019–2044). Header picked by GetHeaderIndexFromLevel with
 * `max(1, GetCasterLevel)` — no class stat system, so BG2 casters read level
 * 1. TARGET_DEAD (3, spl Target field — Item.h:83) means unlimited
 * (0x7fffffff ⇒ Infinity). Otherwise min(header.range, IE_VISUALRANGE):
 * nothing on BG2 seeds the visual-range stat, so the minimum is 0 and the
 * Feet2Pixels distance collapses to 0 — **BG2 spellcasters walk to contact**
 * (the upstream quirk, kept verbatim).
 */
export function spellCastingDistancePx(spell, owner, target) {
	const headerIndex = getHeaderIndexFromLevel(spell.extHeaders, 1, spell.flags);
	const seh = spell.extHeaders?.[headerIndex];
	if (!seh) return 0; // Spell.cpp:340 error path → distance 0
	if (seh.target === 3 /* TARGET_DEAD */) return Infinity;
	const visualRange = owner.stats?.getStat?.(STAT.VISUALRANGE) ?? 0;
	const dist = Math.min(seh.range, visualRange);
	if (dist > 0xff000000) return Infinity; // GSUtils.cpp:2040 0x7fffffff passthrough
	return feetToPixels(dist, Math.atan2(target.y - owner.y, target.x - owner.x));
}

/**
 * Selectable::CircleSize2Radius (Selectable.cpp:18–26): cs 1 → 3, cs 2 → 4,
 * cs n → (n−1)×4 — raw, WITHOUT DistanceFactor. PersonalDistance multiplies
 * it by 4 (Core.cpp:43); MoveNearerTo compensates with 3 (GSUtils.cpp:1636–
 * 1642, "lower DistanceFactor").
 */
export function circleSize2Radius(m) {
	const adjusted = ((m.circleSize ?? 1) - 1) * 4;
	return adjusted < 4 ? 3 : adjusted;
}

/**
 * PersonalDistance (Core.cpp:84–98): pixel hypot minus **each** side's
 * CircleSize2Radius×DistanceFactor (4, Core.cpp:43), clamped to 0 — so two
 * circle-size-1 actors touching count as 24 px apart. The radius term is
 * subtracted **only for ST_ACTOR** (Core.cpp:89–94): doors and containers
 * have no feet circle (round 69, AttackCore's door limb depends on this).
 */
export function personalDistancePx(a, b) {
	let ret = Math.hypot(a.x - b.x, a.y - b.y);
	if (a.type === TYPE.ACTOR) ret -= 4 * circleSize2Radius(a);
	if (b.type === TYPE.ACTOR) ret -= 4 * circleSize2Radius(b);
	return Math.max(0, ret);
}

/**
 * Distance (Core.cpp:36–42): the plain pixel hypot **with no radius term at
 * all** — the Point×Scriptable overload `Distance(const Point&, const
 * Scriptable*)`. PickLock's ST_CONTAINER limb uses this one (Actions.cpp:2545)
 * while BashDoor's container limb takes the personal one (Core.cpp:44,
 * :6625): the two actions gate the same approach on different distances.
 */
export function distancePx(p, b) {
	return Math.hypot(p.x - b.x, p.y - b.y);
}

/**
 * PersonalDistance (Point, Scriptable) — Core.cpp:45–56: pixel hypot minus
 * **only the actor side's** CircleSize2Radius×4 (a bare point has no feet
 * circle), clamped to 0. SpellPointCore's walk gate rides this one
 * (GSUtils.cpp:2449).
 */
export function personalDistancePointPx(p, b) {
	let ret = Math.hypot(p.x - b.x, p.y - b.y);
	if (b.type === TYPE.ACTOR) ret -= 4 * circleSize2Radius(b);
	return Math.max(0, ret);
}

/** Scriptable::SetOrientation to face a point (GSUtils.cpp:2340). Same
 * 16-direction quantization as GetOrient (Orientation.h:99–109, see
 * orientation.js — GemRB enum: 0 = south, clockwise). */
export function faceToward(owner, point) {
	const dx = point.x - owner.x;
	const dy = point.y - owner.y;
	if (dx || dy) {
		owner.facing = getOrient(owner.x, owner.y, point.x, point.y);
	}
}

function makeCast(resRef, level, target, spell) {
	return { resRef, level, target, spell, headerIndex: -1, state: -1, pending: false };
}

/**
 * Release the current cast, resolving its completion promise when present
 * (round 261, casting-window option B). castSpellNow attaches
 * action._completion={resolve}; it is copied onto the cast (and the pending
 * placeholder) so the host's .then() fires on delivery ({ok:true,name}) or on
 * any abort ({ok:false,reason}). Script casts carry no _completion, so this is
 * a plain `currentSpell = null` for them.
 */
function releaseCast(owner, result) {
	const cast = owner.currentSpell;
	if (cast?._completion) cast._completion.resolve(result);
	owner.currentSpell = null;
}

/**
 * The "spell is available, start the cast" arm (Scriptable::CastSpell,
 * Scriptable.cpp:1301–1340). Returns the action's verdict for this pass.
 */
function continueCast(owner, world, flags) {
	const cast = owner.currentSpell;
	// Scriptable.cpp:1311 HandleCastingStance — deplete only (never set by
	// the registered wrappers): aborts without a spellbook (Actor.cpp:4203).
	if (handleCastingStance(owner, Boolean(flags & SC.DEPLETE))) {
		releaseCast(owner, { ok: false, reason: "not memorized" });
		return "done";
	}
	// Scriptable.cpp:1315 AuraCooldown is skipped by GemRB itself: every
	// registered wrapper passes SC_NOINTERRUPT (`!instant && !noInterrupt`
	// never holds).
	if (!canCast(owner, cast.spell, world)) {
		releaseCast(owner, { ok: false, reason: "cannot cast" });
		return "done";
	}
	// Scriptable.cpp:1332 LastSpellTarget = target->GetGlobalID().
	owner.lastSpellTarget = cast.target.globalId;
	// Scriptable.cpp:1329 CheckWildSurge — once per cast (continueCast runs only
	// at cast start; the countdown branch never re-enters, so the roll is not
	// repeated). A surge replaces the spell being cast (SpellResRef =
	// surgeSpell.spell, :1487); a missing surge spell aborts (the upstream
	// HandleHardcodedSurge-failed → return 1 path, :1479–1483; hardcoded surges
	// are unported). The result is cached on the cast so an async-load hold does
	// not re-roll.
	if (cast._surge === undefined) {
		cast._surge = checkWildSurge(owner, cast.spell, world);
		if (cast._surge.surged) {
			world.onWildSurge?.({
				caster: owner,
				resRef: cast._surge.resRef,
				message: cast._surge.message,
				check: cast._surge.check,
			});
		}
	}
	const surge = cast._surge;
	if (surge.surged && surge.resRef) {
		const loader = world.spellLoader;
		const cached = loader?.peek?.(surge.resRef);
		if (cached) {
			cast.resRef = surge.resRef;
			cast.spell = cached;
			surge.resRef = null; // consumed — do not replace again
		} else if (cached === undefined && loader?.load) {
			// Surge spell not cached yet — load async and hold the cast; the
			// next pass re-enters continueCast (cast.state still < 0).
			if (!surge._loading) {
				surge._loading = true;
				loader
					.load(surge.resRef)
					.then((spl) => {
						surge._loaded = spl ?? null;
					})
					.catch(() => {
						surge._loaded = null;
					});
			}
			if (surge._loaded === undefined) return undefined; // still loading
			if (surge._loaded) {
				cast.resRef = surge.resRef;
				cast.spell = surge._loaded;
				surge.resRef = null;
			} else if (!handleHardcodedSurge(owner, surge.resRef, cast.spell, world)) {
				// :1479–1483 missing surge spell + HandleHardcodedSurge failed → abort.
				releaseCast(owner, { ok: false, reason: "wild surge" });
				return "done";
			} else {
				const repl = owner.wildSurgeMods?.replacement_spell ?? null;
				if (repl) {
					// case '7': re-surge the random known spell next pass.
					owner.wildSurgeMods.replacement_spell = null;
					surge.resRef = repl;
					surge._loaded = undefined; // reload the replacement
				} else {
					surge.resRef = null; // hardcoded case handled (mods populated)
				}
			}
		} else if (!handleHardcodedSurge(owner, surge.resRef, cast.spell, world)) {
			// No loader / known-missing → HandleHardcodedSurge (:1479); abort on fail.
			releaseCast(owner, { ok: false, reason: "wild surge" });
			return "done";
		} else {
			const repl = owner.wildSurgeMods?.replacement_spell ?? null;
			if (repl) {
				// case '7': re-surge the random known spell next pass.
				owner.wildSurgeMods.replacement_spell = null;
				surge.resRef = repl;
				surge._loaded = undefined; // reload the replacement
			} else {
				surge.resRef = null; // hardcoded case handled (mods populated)
			}
		}
	}
	// Scriptable.cpp:1346–1390 SpellCast. The `if (!level) level =
	// actor->GetCasterLevel(...)` fallback needs the class stat system
	// (unported → stays 0); the brawl spells are single-header so header 0
	// is correct for level 0 and for the SC_SETLEVEL values on disc.
	cast.headerIndex = getHeaderIndexFromLevel(cast.spell.extHeaders, cast.level, cast.spell.flags);
	const header = cast.spell.extHeaders[cast.headerIndex];
	// Spell::GetProjectile (Spell.cpp:271–290, reached from SpellCast) loads
	// the .PRO synchronously; the scheduler is async (spellLoader precedent),
	// so the cast holds in a "loading" pass until the definition is cached.
	// GemRB's casting timer is never stretched by the load.
	const projServer = world.projectiles;
	if (projServer && projServer.get(header.projectileAnimation) === undefined) {
		projServer.ensure(header.projectileAnimation);
		return undefined;
	}
	const duration = spellCastingTicks(header, Boolean(flags & SC.INSTANT), owner);
	// Gameplay event: visible at MESSAGE level. GemRB shows this via the
	// casting animation/sound (unmodeled), the console line is the port's
	// debug-logger affordance.
	mainLogger.message(
		"Spell",
		"{} begins casting {} → {} ({} ticks, header {})",
		describeActor(owner),
		cast.resRef,
		describeActor(cast.target),
		duration,
		cast.headerIndex,
	);
	if (duration > 0) {
		// GSUtils.cpp:2367–2371: CurrentActionState = duration; action holds.
		cast.state = duration;
		return undefined;
	}
	// duration 0 → CastSpellEnd on this same pass (GSUtils.cpp:2373–2377,
	// the instant/CastingTime-0 arm).
	castSpellEnd(owner, cast, world);
	releaseCast(owner, { ok: true, name: cast.spell.name ?? cast.resRef });
	return "done";
}

/**
 * The SpellPointCore action body (GSUtils.cpp:2407–2520), the point-casting
 * twin of {@link spellCoreAction}, parameterized by the SC_* flags its
 * wrappers pass (Actions.cpp:2731–2734 ForceSpellPoint = NOINTERRUPT |
 * SETLEVEL; :2736–2739 ForceSpellPointRange = NOINTERRUPT | RANGE_CHECK).
 *
 * EE v3 compiled layout (ParseBCS.cpp:241, "int0 x y int1 int2 str0 str1"):
 * the P:* operand lands in the action's x/y slots, the spell number in int0,
 * the resref form in str0. There is no target object — the whole payload
 * chain runs off LastTargetPos (Scriptable.cpp:1284) instead of
 * LastSpellTarget, which is exactly why CastSpellPointEnd never fires
 * SpellCastOnMe.
 */
export function spellPointCoreAction(flags) {
	return ({ action, owner, world }) => {
		const point = { x: action.x, y: action.y };
		const cast = owner.currentSpell;
		if (!cast) {
			// GSUtils.cpp:2413–2423 ResolveSpellName (GSUtils.cpp:151–165):
			// str0 form or number form (int0 = type×1000 + id). The
			// SC_SETLEVEL limb of SpellPointCore (:2429–2435) reads the
			// operands **inverted** against SpellCore's (:2271–2275):
			// number form takes the level from int0 (the spell number!) and
			// resref form from int1. A genuine upstream asymmetry, kept
			// verbatim.
			const level = flags & SC.SETLEVEL ? (action.str0 ? action.int1 : action.int0) : 0;
			const resRef = action.str0 ? action.str0.toUpperCase() : spellNumberToResRef(action.int0);
			if (!resRef) return "done";
			// Async spell load — the exact spellCoreAction precedent.
			const loader = world.spellLoader;
			const cached = loader?.peek?.(resRef);
			if (cached !== undefined && cached !== null) {
				owner.currentSpell = makeCast(resRef, level, null, cached);
				owner.currentSpell.point = point;
				return spellPointPass(owner, action, world, flags);
			}
			if (!loader) return "done"; // no resource backend → Exists false
			const placeholder = { pending: true, resRef, level, point };
			owner.currentSpell = placeholder;
			loader
				.load(resRef)
				.then((spell) => {
					placeholder.loaded = spell ?? null;
					placeholder.settled = true;
				})
				.catch(() => {
					placeholder.loaded = null;
					placeholder.settled = true;
				});
			return undefined; // first pass only starts the load
		}

		if (cast.pending) {
			if (!cast.settled) return undefined; // resource still resolving
			if (!cast.loaded?.extHeaders?.length) {
				// Exists false / unparseable → ReleaseCurrentAction.
				releaseCast(owner, { ok: false, reason: "unknown spell" });
				return "done";
			}
			owner.currentSpell = makeCast(cast.resRef, cast.level, null, cast.loaded);
			owner.currentSpell.point = point;
			return spellPointPass(owner, action, world, flags);
		}
		cast.point = point; // the action record is stable, but re-read per pass
		return spellPointPass(owner, action, world, flags);
	};
}

/**
 * Per-pass body once the spell resource is in hand (GSUtils.cpp:2442–2520).
 * Against spellCorePass the invisibility and NO_DEAD limbs simply do not
 * exist upstream — CastSpellPoint (Scriptable.cpp:1264) takes no target at
 * all; the range limb walks toward the **point**.
 */
function spellPointPass(owner, action, world, flags) {
	const cast = owner.currentSpell;
	// GSUtils.cpp:2442–2446: an Immobile sender releases the action.
	if (immobileTarget(owner)) {
		releaseCast(owner, { ok: false, reason: "immobile" });
		return "done";
	}
	if (flags & SC.RANGE_CHECK) {
		// GSUtils.cpp:2447–2464: GetSpellDistance then MoveNearerTo the
		// point, holding the action until arrival. PersonalDistance
		// (Point×Scriptable, Core.cpp:84–98) subtracts only the actor's
		// own feet circle (the point has none). The LOS limb (:2453–2458,
		// gated on SF_NO_LOS) is unmodelled — sim has no line-of-sight
		// raycast, and with visual-range 0 on BG2 the walk gate dominates.
		const distPx = spellCastingDistancePx(cast.spell, owner, cast.point);
		if (distPx !== Infinity) {
			if (personalDistancePointPx(cast.point, owner) > distPx) {
				owner.movable?.walkTo({ x: cast.point.x, y: cast.point.y }, distPx);
				return undefined;
			}
			if (owner.movable?.inMove) return undefined; // GSUtils.cpp:2464
		}
	}
	// GSUtils.cpp:2466–2472: face the point and Modal::None. Orientation is
	// state (ported); modal state is animation scheduling (unported).
	faceToward(owner, cast.point);
	// GSUtils.cpp:2474–2477: AuraPolluted blocks when SC_AURA_CHECK **and**
	// int2Parameter ≠ 0 — same shared law as spellCorePass (no aura system;
	// owner.auraCooldown is the always-0 seam on BG2).
	if (flags & SC.AURA_CHECK && action.int2 && (owner.auraCooldown ?? 0) > 0) {
		return undefined;
	}
	if (cast.state >= 0) {
		// GSUtils.cpp:2479–2484: `duration = CurrentActionState--`; hold
		// while it reads > 0, fire when it reads 0. (The int2Parameter
		// first-pass marker GemRB toggles on the action record is the JS
		// cast.state slot, as in spellCorePass.)
		const duration = cast.state;
		cast.state = duration - 1;
		if (duration > 0) return undefined;
		castSpellPointEnd(owner, cast, world);
		owner.currentSpell = null;
		return "done";
	}
	return continueCastPoint(owner, world, flags);
}

/**
 * The "start the cast" arm — Scriptable::CastSpellPoint
 * (Scriptable.cpp:1264–1300). Against continueCast (CastSpell,
 * :1301–1340): the AuraCooldown gate is `!instant && !noInterrupt`
 * (:1273–1275) and CanCast is gated on `!noInterrupt` (:1276–1282) —
 * every registered point wrapper passes SC_NOINTERRUPT, so both limbs
 * never fire; and LastSpellTarget resets to 0 while LastTargetPos takes
 * the point (:1266–1268, :1284).
 */
function continueCastPoint(owner, world, flags) {
	const cast = owner.currentSpell;
	// Scriptable.cpp:1269–1272 HandleCastingStance — deplete only (never set
	// by the registered wrappers): aborts without a spellbook.
	if (handleCastingStance(owner, Boolean(flags & SC.DEPLETE))) {
		releaseCast(owner, { ok: false, reason: "not memorized" });
		return "done";
	}
	// Scriptable.cpp:1266/1284: LastSpellTarget = 0, LastTargetPos = point
	// (the sim slot is the JS analog of objects.LastTargetPos).
	owner.lastSpellTarget = 0;
	owner.lastTargetPos = { x: cast.point.x, y: cast.point.y };
	// Scriptable.cpp:1287 CheckWildSurge / spell-sharding: unported (no
	// wild-magic system on BG2 — spellshards.2da users zero, and the
	// Force wrappers bypass the wild surge anyway upstream).
	cast.headerIndex = getHeaderIndexFromLevel(cast.spell.extHeaders, cast.level, cast.spell.flags);
	const header = cast.spell.extHeaders[cast.headerIndex];
	// Spell::GetProjectile loads the .PRO synchronously in GemRB; async
	// scheduler precedent holds the cast until the cache is warm (same law
	// as continueCast).
	const projServer = world.projectiles;
	if (projServer && projServer.get(header.projectileAnimation) === undefined) {
		projServer.ensure(header.projectileAnimation);
		return undefined;
	}
	const duration = spellCastingTicks(header, Boolean(flags & SC.INSTANT), owner);
	mainLogger.message(
		"Spell",
		"{} begins casting {} → point ({},{}) ({} ticks, header {})",
		describeActor(owner),
		cast.resRef,
		cast.point.x,
		cast.point.y,
		duration,
		cast.headerIndex,
	);
	if (duration > 0) {
		// GSUtils.cpp:2492–2495: CurrentActionState = duration; action holds.
		cast.state = duration;
		return undefined;
	}
	// duration 0 → CastSpellPointEnd on this same pass (GSUtils.cpp:2497–
	// :2505, the instant/CastingTime-0 arm; the !NOINTERRUPT
	// InterruptSpellcasting limb never fires for our wrappers).
	castSpellPointEnd(owner, cast, world);
	owner.currentSpell = null;
	return "done";
}

/**
 * Scriptable::CastSpellPointEnd port (Scriptable.cpp:941–1000):
 * - stance IE_ANI_CONJURE (:956–961) and CompletionSound (:981–984) are
 *   animation/audio subsystems, not modeled;
 * - the same SpellCast/SpellCastPriest/SpellCastInnate SendTriggerToAll as
 *   the target path (:991–1000), but **no** SpellCastOnMe / LastSpellOnMe —
 *   those belong to the target-casting SpellCastEnd only (:1087–1090);
 * - `CreateProjectile(SpellResRef, 0, level, false)` (:988): the projectile
 *   flies to LastTargetPos with no actor target, and Payload() of a
 *   targetless projectile delivers to the **caster** (Projectile.cpp:436–
 *   441, "the target will be the original caster"). No AoE target picking
 *   at the impact point is modeled (projectiles spec §7) — area payloads
 *   land per the caster-fallback law, a documented deviation; on the demo
 *   disc the scripted point-casts are cutscene SPIN flares whose effect
 *   blocks never hurt anyone.
 */
export function castSpellPointEnd(caster, cast, world) {
	const spell = cast.spell;
	const spellID = spellResRefToNumber(cast.resRef) ?? 0;
	const registry = world.scriptRegistry;
	mainLogger.combat(
		"Spell",
		"{} finishes casting {} (#{}) at point ({},{})",
		describeActor(caster),
		cast.resRef,
		spellID,
		cast.point?.x,
		cast.point?.y,
	);
	// Scriptable.cpp:991–1000: SpellType 1 → trigger_spellcast, 2 →
	// trigger_spellcastpriest, default (innate, SPIN spells included) →
	// trigger_spellcastinnate. Same area-script deviation as castSpellEnd.
	const triggerName =
		spell.spellType === 1
			? "SpellCast"
			: spell.spellType === 2
				? "SpellCastPriest"
				: "SpellCastInnate";
	const castId = triggerIdByName(registry, triggerName);
	const map = caster.map ?? world.maps?.find((m) => m.actors?.includes(caster));
	if (castId !== undefined && map) {
		for (const listener of map.actors) {
			listener.addTrigger?.(castId, caster.globalId, spellID);
		}
	}
	const header = spell.extHeaders?.[cast.headerIndex];
	const proDef = header ? world.projectiles?.get(header.projectileAnimation) : undefined;
	if (proDef && map && !proDef.extension) {
		// Spell.cpp:271–277: FX_TARGET_SELF effects reach the caster at cast
		// end; the rest rides the point projectile (shared law with
		// castSpellEnd). A targetless {pos} projectile flies straight to the
		// point and its payload() falls back to the caster (projectiles.js).
		applySpellEffects(caster, spell, cast.headerIndex, cast.level, caster, world, {
			selfOnly: true,
			position: cast.point,
		});
		map.addProjectile(
			new Projectile({
				def: proDef,
				caster,
				map,
				target: { pos: { x: cast.point?.x ?? 0, y: cast.point?.y ?? 0 } },
				onImpact: (t) =>
					applySpellEffects(caster, spell, cast.headerIndex, cast.level, t, world, {
						skipSelf: true,
						position: cast.point,
						projectile: header.projectileAnimation,
					}),
			}),
		);
	} else {
		// No server (tests), no map, or cold .pro cache: the direct-apply
		// route follows the same Payload() caster-fallback law as the
		// projectile arm above. Kick the cache load for later casts.
		applySpellEffects(caster, spell, cast.headerIndex, cast.level, caster, world, {
			position: cast.point,
		});
		if (header && proDef === undefined && world.projectiles) {
			world.projectiles.ensure(header.projectileAnimation);
		}
	}
	// ResetCastingState (Scriptable.cpp:1190 reached from the caller, as in
	// the target path): the JS analog owner.currentSpell is cleared by the
	// caller.
}

function actionObjectOf(action) {
	if (!action?.objects) return null;
	for (const object of action.objects) if (object != null) return object;
	return null;
}

/**
 * Build a scheduler-backed spell loader for ForceSpell. GemRB resolves
 * spells through a synchronous Gamedata cache; the ResourceScheduler is
 * async, so `load` resolves once per ResRef (cache hit after that) and
 * `peek` exposes the cache for same-pass starts. A load failure returns
 * null, mirroring GemRB's gamedata->Exists → ReleaseCurrentAction path
 * (GSUtils.cpp:2254–2260).
 * @param {{ getBytes: (ref: string, type: number) => Promise<Uint8Array|null> }} scheduler
 * @param {Record<string, number>} typeByExt TYPE_BY_EXT from @grb/core
 * @returns {{ load: (ref: string) => Promise<object|null>, peek: (ref: string) => object|null|undefined }}
 */
export function createSpellLoader(scheduler, typeByExt) {
	const cache = new Map();
	const load = async (resRef) => {
		const key = resRef.toUpperCase();
		if (cache.has(key)) return cache.get(key);
		let entry = null;
		try {
			const bytes = await scheduler.getBytes(key, typeByExt.spl);
			if (bytes) entry = parseSpl({ name: key, bytes });
		} catch (err) {
			// Missing/unparseable spell: GemRB's GetSpell logs and returns null.
			mainLogger.warning("Resources", "spell {} could not be loaded: {}", key, err.message);
			entry = null;
		}
		mainLogger.debug(
			"Resources",
			"spell {} loaded ({} ext headers)",
			key,
			entry?.extHeaders?.length ?? 0,
		);
		cache.set(key, entry);
		return entry;
	};
	return {
		load,
		peek: (resRef) => cache.get(resRef.toUpperCase()),
		exists: async (resRef) => (await load(resRef)) !== null,
	};
}
