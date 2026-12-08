// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Actor stat tables (BaseStats/Modified + the per-tick recompute law).
 *
 * The behavioral law lives in docs/engine/specs/stat-mods.md — short version:
 * GemRB never undoes timed stat mods; every map tick it resets
 * `Modified = BaseStats` (`Actor::ResetStats`, Actor.cpp:2669–2699) and
 * re-applies all live effects (`fxqueue.ApplyAllEffects`, Actor.cpp:2767), so
 * `Modified` is always `Base + Σ(live effects)`. Callers must wrap the effect
 * refresh in `resetStats()` … `endPass()` (mirrors Actor::RefreshEffects,
 * Actor.cpp:2890–2894 + 2740–2775).
 *
 * Deviations (see spec §Deviations): unsigned 32 storage + `|0` for the
 * upstream signed comparisons; PCF dispatch is an optional hook only; the
 * BG2 MaximumAbility=25 ability override (Actor.cpp:1771–1774,
 * Interface.cpp:1581) is baked into MAXIMUM_VALUES.
 */

import { STATE_STILL } from "./constants.js";

/** Actor.h:41 */
export const MAX_STATS = 256;
/** Actor.h:42 */
export const MAX_LEVEL = 128;

/** MOD_* table, Actor.h:62–73 (numeric values are part of EFF Parameter2). */
export const MOD_TYPE = Object.freeze({
	ADDITIVE: 0,
	ABSOLUTE: 1,
	PERCENT: 2,
	MULTIPLICATIVE: 3,
	DIVISIVE: 4,
	MODULUS: 5,
	LOGAND: 6,
	LOGOR: 7,
	BITAND: 8,
	OR: 9, // MOD_BITOR
	INVERSE: 10,
});

/** IE_* stat indices from includes/ie_stats.h (only the ones the sim uses). */
export const STAT = Object.freeze({
	AC: 0, // ie_stats.h:217
	MAXHP: 1, // :218
	// Per-damage-type AC modifier stats (ie_stats.h:220–223); the hit check
	// adds the one matching the weapon's damage type to the AC total —
	// Actor::GetDefense, Actor.cpp:7219–7242. Read signed (getSignedStat):
	// LEAT01 stores −2 against piercing/missile.
	ACCRUSHINGMOD: 3, // IE_ACCRUSHINGMOD :220
	ACMISSILEMOD: 4, // :221
	ACPIERCINGMOD: 5, // :222
	ACSLASHINGMOD: 6, // :223
	// ToHit fx/generic bonus (IE_TOHIT's stack, ToHitStats::SetFxBonus,
	// CombatInfo.cpp:288–295). The sim keeps the ToHit *base* on the plain
	// `target.thac0` field (≡ BaseStats[IE_TOHIT], CombatInfo.cpp:230–233;
	// StatTable migration of the base is backlog), so this slot holds only
	// bonus-stack effects — op 54 ToHitModifier writes it, the hit check in
	// combat.js subtracts it from the THAC0 threshold.
	TOHIT: 7, // :224
	APR: 8, // IE_NUMBEROFATTACKS :225
	// Saving-throw stats (IE_SAVEVSDEATH…IE_SAVEVSSPELL :226–230). The CRE
	// bytes are signed raw-import seeds (CREImporter.cpp:1306–1310); the
	// save check GetSavingThrow (Actor.cpp:3279–3312) compares
	// dice+bonus+luck >= GetStat(save). GemRB picks the stat for an effect's
	// SavingThrowType bit i from the fixed map `savingThrows = { SPELL,
	// BREATH, DEATH, WANDS, POLY }` (Actor.cpp:3276) — matching IESDP
	// (spl_v1.txt: bit 0 spells, 1 breath, 2 paralyze/poison/death, 3 wands,
	// 4 petrify/polymorph). NOTE the map is NOT ascending with the bit:
	// bit 0 reads SAVEVSSPELL (13), bit 2 reads SAVEVSDEATH (9).
	SAVEVSDEATH: 9, // :226
	SAVEVSWANDS: 10, // :227
	SAVEVSPOLY: 11, // :228
	SAVEVSBREATH: 12, // :229
	SAVEVSSPELL: 13, // :230
	// Damage-resistance percentage slots — the dmginfo.2da RESIST_STAT
	// column names them and HandleDamageTypeMods (Actor.cpp:7839) consumes
	// them via GetSafeStat; opcodes 27–30 + 84–89 write them through
	// NewBase/NewStat, op 31 writes MAGICDAMAGERESISTANCE. The same
	// RAW_MAXIMUM_VALUES table doubles as the "avoid buggy data" guard of
	// HandleDamageTypeMods:7857–7860 (resists capped 200/100 there).
	RESISTFIRE: 14, // ie_stats.h:234
	RESISTCOLD: 15, // :235
	RESISTELECTRICITY: 16, // :236
	RESISTACID: 17, // :237
	RESISTMAGIC: 18, // :238 — Magic Resistance (op 166 writes it; CheckMagicResistance rolls against it)
	RESISTMAGICFIRE: 19, // :239
	RESISTMAGICCOLD: 20, // :240
	RESISTSLASHING: 21, // :241
	RESISTCRUSHING: 22, // :242
	RESISTPIERCING: 23, // :243
	RESISTMISSILE: 24, // :244
	MAGICDAMAGERESISTANCE: 73, // :297 (op 31; the DAMAGE_MAGIC dmginfo row)
	RESISTPOISON: 74, // :298 (dmginfo DAMAGE_POISON row; poison op 56 unported)
	MINHITPOINTS: 83, // :307 (the fists-sleep guard, Actor.cpp:4440)
	// IE_LUCK :252. Added to every saving throw (GetSavingThrow
	// Actor.cpp:3288 `ret += modifier + GetStat(IE_LUCK)`) and to hit rolls; the CRE
	// luck byte @0x6d seeds it (signed, CREImporter.cpp:1331).
	LUCK: 32, // :252
	// IE_DAMAGELUCK :411. Only LuckyRoll's LR_DAMAGELUCK flag reads it
	// (Actor.cpp:10875–10877) — the damage dice shift; no CRE byte seeds
	// it, effects only (and the demo KEY indexes no effect files at all).
	DAMAGELUCK: 145, // ie_stats.h:411
	// IE_VISUALRANGE (ie_stats.h:413): GetVisualRange (Scriptable.cpp:1644–1652)
	// is a plain stat read consumed by CanSee (GSUtils.cpp:560–599),
	// Spell::GetCastingDistance (Spell.cpp:333/353 — min(header range, visual))
	// and WithinAudibleRange (Core.cpp:183–197, BG2 3/2 × = 42 ft). CRE import
	// seeds BaseStats[IE_VISUALRANGE] = VOODOO_VISUAL_RANGE = 28
	// (CREImporter.cpp:827 "not stored anywhere"; Scriptable.cpp:34 — the
	// PST-only 34 override, Interface.cpp:1593–1595, never applies to BG2);
	// only the SetVisualRange action ever writes it (Actions.cpp:3792, 0 =
	// reset to 28).
	VISUALRANGE: 147,
	EXPLORE: 148, // ie_stats.h:414, enabled on joining (Game.cpp:438)
	THULLCHARM: 149, // IE_THRULLCHARM, ie_stats.h:415 — thrall charm (op 5 case 5)
	FORCESURGE: 153, // IE_FORCESURGE, ie_stats.h:419 — ForceSurgeModifier (op 280)
	SURGEMOD: 154, // IE_SURGEMOD, ie_stats.h:420 — WildSurgeModifier (op 281)
	CHAOSSHIELD: 189, // IE_CHAOSSHIELD, ie_stats.h:478 — averts a wild surge (Scriptable.cpp:1461)
	// IE_BACKSTABDAMAGEMULTIPLIER :278. Only two readers: op 263
	// BackstabModifier writes it (FXOpcodes.cpp:7261–7272, STAT_MOD →
	// NewStat; its INSTANT_PERMANENT→INSTANT_PERMANENT_AFTER_BONUSES
	// rewrite is scheduling-only and unobservable under our recompute
	// law — deviation note), and the invisible-attacker arm of
	// Actor::GetDefense reads it unsigned `> 1` to decide whether the
	// victim loses its Dexterity AC (Actor.cpp:7290). No CRE byte seeds
	// it, so the disc keeps it at 0 like luck's damage cousin.
	BACKSTABDAMAGEMULTIPLIER: 56, // ie_stats.h:278
	// IE_SEEINVISIBLE :305. Nonzero on the observer cancels another
	// actor's invisibility in Actor::IsInvisibleTo (Actor.cpp:11500–11505,
	// flags = 3 from GetDefense :7284/:7296). Op-coded (op 203
	// SeeInvisibility, unported — the demo KEY indexes no effect files);
	// CREs carry no seed.
	SEEINVISIBLE: 81, // ie_stats.h:305
	STONESKINS: 88, // ie_stats.h:312 — physical-hit absorbers (op 218)
	MIRRORIMAGES: 254, // ie_stats.h:560 — hit-absorbing images (op 119/159)
	SANCTUARY: 63, // :285 (never clamped — bit field)
	MINORGLOBE: 64, // ie_stats.h:286 — minor-globe marker bit (op 155); level protection is the live op-102 record
	SHIELDGLOBE: 65, // ie_stats.h:287 — shield-globe marker (op 156), no C++ consumer (presentation)
	BOUNCE: 253, // ie_stats.h:559 — per-level spell reflection bitmask (op 199)
	PROFICIENCY2WEAPON: 114, // ie_stats.h:365 — two-weapon style stars (off-hand penalty)
	MENTALSPEED: 77, // :301
	PHYSICALSPEED: 78, // :302
	STR: 36, // IE_STR
	STREXTRA: 37, // IE_STREXTRA (18/xx strength)
	INT: 38,
	WIS: 39,
	LORE: 25, // ie_stats.h:245 — INT/WIS lore bonus (RefreshPCStats)
	MORALE: 252, // ie_stats.h:558 — morale recovery toward 10 (RefreshPCStats)
	MORALEBREAK: 46, // IE_MORALEBREAK, ie_stats.h:268 — the morale panic threshold
	MORALERECOVERYTIME: 47, // ie_stats.h:269 — ticks between morale recovery
	FATIGUE: 30, // ie_stats.h:250 — UpdateFatigue (RefreshPCStats)
	INTOXICATION: 31, // ie_stats.h:251 — intoxication recovery (RefreshPCStats)
	DEX: 40,
	CON: 41,
	CHR: 42,
	REPUTATION: 48, // IE_REPUTATION, ie_stats.h:270 — GetReaction non-PC rep source
	GOLD: 45, // IE_GOLD, ie_stats.h:267 — the actor's carried gold (pcf_gold auto-donate)
	FEATS1: 131, // IE_FEATS1, ie_stats.h:394 — feat bitfield word 0 (feats 0–31)
	FEATS2: 132, // IE_FEATS2, ie_stats.h:396 — feat bitfield word 1 (feats 32–63)
	FEATS3: 133, // IE_FEATS3, ie_stats.h:398 — feat bitfield word 2 (feats 64–95)
	IMPROVEDHASTE: 155, // :421 (haste flavor rank, signed: -2/-1/0/1)
	HELD: 58, // IE_HELD, ie_stats.h:280 — hold-effect stack, Actor::Immobile reads it
	CASTERHOLD: 70, // IE_CASTERHOLD, :294 — caster-hold stack, same reader
	WEB: 67, // IE_WEB, ie_stats.h:289 — web-overlay stack (op 157), read by the web PCF
	IDENTIFYMODE: 61, // IE_IDENTIFYMODE, ie_stats.h:283 — Identify (op 149) sets it for party members
	SUMMONDISABLE: 150, // IE_SUMMONDISABLE, ie_stats.h:416 — summons frozen, ExecuteScript gate (Scriptable.cpp:306–307)
	STATE_ID: 206, // IE_STATE_ID, ie_stats.h:503
	EXTSTATE_ID: 207, // :504
	MC_FLAGS: 215, // IE_MC_FLAGS, ie_stats.h:514 — CRE "special flags" dword
	DISABLECHUNKING: 186, // ie_stats.h:474
	TEAM: 220, // ie_stats.h:519
	FACTION: 221, // ie_stats.h:520
	SPECIFIC: 235, // ie_stats.h:536
	SAVEDXPOS: 236, // ie_stats.h:537
	SAVEDYPOS: 237, // ie_stats.h:538
	SAVEDFACE: 238, // ie_stats.h:539
	// Identity columns read by the round-59 stat/identity trigger batch —
	// all seeded raw at ARE boot (seedBase), mirroring the CREImporter::GetActorBG
	// header reads (CREImporter.cpp:1341–1343 level/level2/level3,
	// :1368–1375 EA/general/race/class/specific/sex/alignment; XP rides its
	// own read in GetActor, :837).
	LEVEL: 34, // IE_LEVEL, ie_stats.h:254 — first-class level (GetXPLevel, :5162)
	TRAPS: 28, // IE_TRAPS, ie_stats.h:248 — detect/disarm skill; DetectTraps modal gate
	STEALTH: 27, // IE_STEALTH, ie_stats.h:247 — hide-in-shadows skill (TryToHide)
	LOCKPICKING: 26, // IE_LOCKPICKING, ie_stats.h:246 — open locks skill
	PICKPOCKET: 29, // IE_PICKPOCKET, ie_stats.h:249 — pick pockets skill
	HIDEINSHADOWS: 135, // IE_HIDEINSHADOWS, ie_stats.h:401
	DETECTILLUSIONS: 136, // IE_DETECTILLUSIONS, ie_stats.h:402
	SETTRAPS: 137, // IE_SETTRAPS, ie_stats.h:403
	TURNUNDEADLEVEL: 55, // IE_TURNUNDEADLEVEL, ie_stats.h:277 — TurnUndead modal gate
	NOTURNABLE: 187, // IE_NOTURNABLE, ie_stats.h:475 — immune to turning (op 110 gate)
	DISABLEDBUTTON: 204, // IE_DISABLEDBUTTON, ie_stats.h:501 — action-button disable bits (op 144)
	KIT: 152, // IE_KIT, ie_stats.h:418 — kit flags (shadowdancer hide-in-plain-sight)
	SEX: 35, // :256 — SEX.IDS; Gender() reads THIS slot, not IE_GENDER (Objects.cpp:1370)
	XP: 44, // :266 — experience points (XPGT/XPLT read GetStat, Triggers.cpp:2115/2129)
	LEVEL2: 68, // :290 — second class (multiclass / dualclass)
	LEVEL3: 69, // :292 — third class (multiclass only)
	ENCUMBRANCE: 71, // :295 — CheckStat refuses it outright (Triggers.cpp:2172)
	ALIGNMENT: 217, // :516 — ALIGNMENT.IDS; Alignment() masks two 4-bit bands (Objects.cpp:1204–1220)
	RACE: 231, // :532 — RACE.IDS (Race() trigger)
	CLASS: 232, // :533 — CLASS.IDS (Protection:Creature IDS match, Matching.cpp:128)
	GENERAL: 233, // :534 — GENERAL.IDS (General() trigger)
	EA: 234, // :535 — EA.IDS; the sim stores allegiance on actor.allegiance, this is the stat slot
	MOVEMENTRATE: 251, // :557
});

/** Actor.cpp:6662–6678. Time stop is pending. */
export function isImmobile(actor) {
	const stats = actor.stats;
	if (!stats) return false;
	return Boolean(
		stats.getStat(STAT.CASTERHOLD) ||
			stats.getStat(STAT.HELD) ||
			stats.getStat(STAT.STATE_ID) & STATE_STILL,
	);
}

/** STATE_* bits (ie_stats.h:99–105). */
export const STATE = Object.freeze({
	DEAD: 0x800,
	/** ie_stats.h:102 — set by op 25 State:Poisoned, cleared by op 11 Cure:Poison. */
	POISONED: 0x4000,
	HASTED: 0x8000,
	SLOWED: 0x10000,
	INVISIBLE: 0x10, // ie_stats.h:90 — op 20 State:Invisible
	INVIS2: 0x400000, // ie_stats.h:116 — improved/weak invisibility stack
	SLEEP: 0x1, // ie_stats.h:86 — Cure:Sleep (op 2)
	BERSERK: 0x2, // :87 — Cure:Berserk (op 4)
	PANIC: 0x4, // :88 — Cure:Panic (op 161)
	STUNNED: 0x8, // :89 — Cure:Stun (op 46)
	HELPLESS: 0x20, // :92 — hold; Cure:Hold (op 162)
	FEEBLE: 0x100000, // :114 — Cure:Feeblemind (op 77)
	CHARMED: 0x2000, // :101 — State:Charmed (op 5); charmed actors throttle scripts
	SILENCED: 0x1000, // :100 — blocks bard song (CheckSilenced, Actor.cpp:4215)
	CONFUSED: 0x80000000, // :130 — disables modal actions (UpdateModalState, Actor.cpp:8027)
	FROZEN: 0x40, // :93 — frozen death (op 18 gate)
	PETRIFIED: 0x80, // :94 — petrified death (op 18 gate)
	FLAME: 0x200, // :97 — charred to death (op 18 gate)
	ACID: 0x400, // :98 — dissolved to death (op 18 gate)
	BLIND: 0x40000, // :108 — blindness negates the dex AC bonus (BlindFight feat)
});

/**
 * maximum_values, Actor.cpp:1504–1525 verbatim (MAX_LEVEL=128,
 * MAX_FEATV=0xffffffff, Actor.cpp:54); 0 means "never clamp". The BG2
 * ability override (Actor.cpp:1771–1774: STR/INT/DEX/CON/CHR/WIS =
 * GetMaximumAbility(), BG2 default 25, Interface.cpp:1581) is applied on top.
 */
const RAW_MAXIMUM_VALUES = [
	32767,
	32767,
	20,
	100,
	100,
	100,
	100,
	25,
	10,
	25,
	25,
	25,
	25,
	25,
	200,
	200, // 0f
	200,
	200,
	200,
	200,
	200,
	100,
	100,
	100,
	100,
	100,
	255,
	255,
	255,
	255,
	100,
	100, // 1f
	200,
	200,
	MAX_LEVEL,
	255,
	25,
	100,
	25,
	25,
	25,
	25,
	25,
	999999999,
	999999999,
	999999999,
	25,
	25, // 2f
	200,
	255,
	200,
	100,
	100,
	200,
	200,
	25,
	10,
	100,
	1,
	1,
	255,
	1,
	1,
	0, // 3f
	1023,
	1,
	1,
	1,
	MAX_LEVEL,
	MAX_LEVEL,
	1,
	9999,
	25,
	200,
	200,
	255,
	1,
	20,
	20,
	25, // 4f
	25,
	1,
	1,
	255,
	25,
	25,
	255,
	255,
	25,
	255,
	255,
	255,
	255,
	255,
	255,
	255, // 5f
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255, // 6f
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255, // 7f
	255,
	255,
	255,
	4294967295,
	4294967295,
	4294967295,
	255,
	100,
	100,
	100,
	999999,
	5,
	5,
	999999,
	1,
	1, // 8f
	1,
	25,
	25,
	255,
	1,
	1,
	1,
	25,
	0,
	100,
	100,
	1,
	255,
	255,
	255,
	255, // 9f
	255,
	255,
	255,
	255,
	255,
	255,
	20,
	255,
	255,
	1,
	20,
	255,
	999999999,
	999999999,
	1,
	1, // af
	999999999,
	999999999,
	0,
	0,
	20,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0, // bf
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	25,
	25,
	255,
	255,
	255,
	65535,
	65535,
	0,
	0, // cf - 207
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	MAX_LEVEL,
	255,
	65535,
	3,
	255,
	255,
	255,
	255, // df - 223
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	255,
	65535,
	65535,
	15,
	0, // ef - 239
	MAX_LEVEL,
	MAX_LEVEL,
	MAX_LEVEL,
	MAX_LEVEL,
	MAX_LEVEL,
	MAX_LEVEL,
	MAX_LEVEL,
	MAX_LEVEL, // 0xf7 - 247
	MAX_LEVEL,
	MAX_LEVEL,
	0,
	0,
	0,
	0,
	0,
	0, // ff
];

const ABILITY_STATS = [STAT.STR, STAT.INT, STAT.DEX, STAT.CON, STAT.CHR, STAT.WIS];

/**
 * @returns {Uint32Array} copy of maximum_values with the BG2 ability override
 * @param {number} maximumAbility BG2 default 25 (Interface.cpp:1581)
 */
export function buildMaximumValues(maximumAbility = 25) {
	const values = Uint32Array.from(RAW_MAXIMUM_VALUES);
	for (const stat of ABILITY_STATS) values[stat] = maximumAbility;
	return values;
}

export const MAXIMUM_VALUES = buildMaximumValues();

/**
 * ClampStat, Actor.cpp:2505–2522: out-of-range passes through, IE_SANCTUARY
 * is never clamped ("it's a bit field"), and only the upper bound exists —
 * `maximum_values[i] > 0 && (signed)value > 0 && value > max`.
 * @param {number} stat
 * @param {number} value
 */
export function clampStat(stat, value, maximumValues = MAXIMUM_VALUES) {
	if (stat >= MAX_STATS || stat === STAT.SANCTUARY) return value;
	const max = maximumValues[stat];
	if (max > 0 && (value | 0) > 0 && value > max) return max;
	return value;
}

/**
 * One actor's stat tables: BaseStats + Modified + the PrevStats snapshot that
 * makes GetSafeStat return "final, not partially calculated" values while the
 * per-tick effect pass runs (Actor.cpp:441–460).
 */
export class StatTable {
	/**
	 * @param {{logger?: {warn?: (msg: string) => void}, maximumAbility?: number}} [options]
	 */
	constructor(options = {}) {
		/**
		 * Storage mirrors upstream's unsigned ieDwords (Actor.h:448–452:
		 * `stat_t = ieDword; stats_t = std::array<stat_t, MAX_STATS>`),
		 * including the documented underflow wrap law (stat-mods spec).
		 * Upstream casts to int32 at its signed consumers (e.g. the hit
		 * check's `int AC` in CombatRound.cpp; the EE ArmorClass struct in
		 * CombatInfo.cpp is signed fields); getSignedStat() is the JS twin
		 * of those casts, so negative AC reads as the AD&D number.
		 * @type {Uint32Array} */
		this.base = new Uint32Array(MAX_STATS);
		/** @type {Uint32Array} */
		this.modified = new Uint32Array(MAX_STATS);
		/** Snapshot taken by resetStats(); non-null only during an effect pass (Actor.h:453). */
		this.prevStats = null;
		this.maximumValues = buildMaximumValues(options.maximumAbility ?? 25);
		this.logger = options.logger ?? null;
		/** Optional post-change-function hook (Actor.cpp:1527+ table); see spec deviation 2. */
		this.postChange = null;
	}

	/** GetStat, Actor.cpp:441–448 (out of range: upstream logs an error and yields 0). */
	getStat(stat) {
		if (stat >= MAX_STATS) {
			this.logger?.warn(`GetStat out of range: ${stat}`);
			return 0;
		}
		return this.modified[stat];
	}

	/**
	 * The two's-complement reinterpretation upstream gets for free: its AC
	 * line is signed (ArmorClass `int total`/`int natural`, CombatInfo.h:44–45,
	 * HandleFxBonus takes `int`), while the single stat slot we store that
	 * total in is an ieDword. Negative AC — an ordinary AD&D quantity — reads
	 * as the signed number through here. Deviation: one named accessor
	 * instead of separate signed storage.
	 */
	getSignedStat(stat) {
		return this.getStat(stat) | 0;
	}

	/** GetSafeStat, Actor.cpp:451–460. */
	getSafeStat(stat) {
		if (stat >= MAX_STATS) return this.getStat(stat);
		return this.prevStats ? this.prevStats[stat] : this.modified[stat];
	}

	/**
	 * SetStat, Actor.cpp:2524–2543: clamp, write Modified, fire the PCF hook
	 * when the "safe" (final) value changed and pcf is requested.
	 * The value is first wrapped to ieDword — upstream arithmetic stays in
	 * uint32 (stat_t) through the assignment, so a wrapped negative AC
	 * (0xFFFFFFFD for −3) reaches ClampStat's `(signed)Value > 0` guard as
	 * negative and skips the max-table clamp (Actor.cpp:2505–2522). In JS the
	 * number would keep growing (4294967296+) and trip the clamp instead.
	 * @param {boolean} pcf post-change functions
	 */
	setStat(stat, value, pcf = 0) {
		if (stat >= MAX_STATS) return false;
		const v = clampStat(stat, value >>> 0, this.maximumValues);
		const previous = this.getSafeStat(stat);
		this.modified[stat] = v;
		if (previous !== v && pcf) {
			this.postChange?.(stat, previous, v);
		}
		return true;
	}

	/** GetBase, Actor.cpp:2545–2551 (out of range → 0xffff). */
	getBase(stat) {
		return stat >= MAX_STATS ? 0xffff : this.base[stat];
	}

	/**
	 * SetBase, Actor.cpp:2555–2570: carry the current (Modified − Base) bonus
	 * over so live effects survive a base change.
	 */
	setBase(stat, value) {
		if (stat >= MAX_STATS) return false;
		const diff = this.modified[stat] - this.base[stat];
		const v = clampStat(stat, value >>> 0, this.maximumValues);
		this.base[stat] = v;
		return this.setStat(stat, v + diff, 1);
	}

	/**
	 * Import-time raw seeding — NOT the runtime SetBaseStat. The CRE
	 * importer writes straight into BaseStats via
	 * `ReadScalar<stat_t, ieByteSigned>` (CREImporter.cpp:1306–1321) —
	 * ClampStat is never consulted on the data path, so signed bytes
	 * land uint32-wrapped (−50 → 0xFFFFFFCE, read back signed by every
	 * `| 0` consumer) even beyond the slot's maximum. Modified is
	 * seeded too so values are visible before the first tick's
	 * resetStats() (upstream syncs Modified at InitStatsOnLoad /
	 * ResetStats time — Actor.cpp:2890+).
	 */
	seedBase(stat, value) {
		if (stat >= MAX_STATS) return false;
		this.base[stat] = value | 0;
		this.modified[stat] = value | 0;
		return true;
	}

	/** SetBaseBit, Actor.cpp:2587+: OR/clear one bit of BaseStats, refresh Modified. */
	setBaseBit(stat, bit, setreset) {
		const old = this.getBase(stat);
		const value = setreset ? old | bit : old & ~bit;
		return this.setBase(stat, value);
	}

	/**
	 * NewStat, Actor.cpp:3404–3457. Returns the change in Modified (the
	 * "delta" GemRB uses for e.g. HP heal tracking). Note PERCENT,
	 * MULTIPLICATIVE, DIVISIVE, MODULUS and the bitwise ops all derive from
	 * BaseStats — the replacement-not-delta semantics that makes the
	 * per-tick recompute idempotent.
	 */
	newStat(stat, modifierValue, modifierType) {
		const oldmod = this.getStat(stat);
		switch (modifierType) {
			case MOD_TYPE.ADDITIVE:
				this.setStat(stat, this.getStat(stat) + modifierValue, 1);
				break;
			case MOD_TYPE.ABSOLUTE:
				this.setStat(stat, modifierValue, 1);
				break;
			case MOD_TYPE.PERCENT:
				this.setStat(stat, (this.getBase(stat) * modifierValue) / 100, 1);
				break;
			case MOD_TYPE.MULTIPLICATIVE:
				this.setStat(stat, this.getBase(stat) * modifierValue, 1);
				break;
			case MOD_TYPE.DIVISIVE:
				if (modifierValue === 0) break; // upstream logs an error; Modified untouched
				this.setStat(stat, this.getBase(stat) / modifierValue, 1);
				break;
			case MOD_TYPE.MODULUS:
				if (modifierValue === 0) break;
				this.setStat(stat, this.getBase(stat) % modifierValue, 1);
				break;
			case MOD_TYPE.LOGAND:
				this.setStat(stat, this.getBase(stat) && modifierValue ? 1 : 0, 1);
				break;
			case MOD_TYPE.LOGOR:
				this.setStat(stat, this.getBase(stat) || modifierValue ? 1 : 0, 1);
				break;
			case MOD_TYPE.BITAND:
				this.setStat(stat, this.getBase(stat) & modifierValue, 1);
				break;
			case MOD_TYPE.OR:
				this.setStat(stat, this.getBase(stat) | modifierValue, 1);
				break;
			case MOD_TYPE.INVERSE:
				this.setStat(stat, this.getBase(stat) ? 0 : 1, 1);
				break;
			default:
				this.logger?.warn(`Invalid modifier type passed to newStat: ${modifierType}`);
		}
		return (this.getStat(stat) - oldmod) | 0;
	}

	/** NewBase, Actor.cpp:3459–3512. Returns the change in BaseStats. */
	newBase(stat, modifierValue, modifierType) {
		const oldmod = this.getBase(stat);
		switch (modifierType) {
			case MOD_TYPE.ADDITIVE:
				this.setBase(stat, this.getBase(stat) + modifierValue);
				break;
			case MOD_TYPE.ABSOLUTE:
				this.setBase(stat, modifierValue);
				break;
			case MOD_TYPE.PERCENT:
				this.setBase(stat, (this.getBase(stat) * modifierValue) / 100);
				break;
			case MOD_TYPE.MULTIPLICATIVE:
				this.setBase(stat, this.getBase(stat) * modifierValue);
				break;
			case MOD_TYPE.DIVISIVE:
				if (modifierValue === 0) break;
				this.setBase(stat, this.getBase(stat) / modifierValue);
				break;
			case MOD_TYPE.MODULUS:
				if (modifierValue === 0) break;
				this.setBase(stat, this.getBase(stat) % modifierValue);
				break;
			case MOD_TYPE.LOGAND:
				this.setBase(stat, this.getBase(stat) && modifierValue ? 1 : 0);
				break;
			case MOD_TYPE.LOGOR:
				this.setBase(stat, this.getBase(stat) || modifierValue ? 1 : 0);
				break;
			case MOD_TYPE.BITAND:
				this.setBase(stat, this.getBase(stat) & modifierValue);
				break;
			case MOD_TYPE.OR:
				this.setBase(stat, this.getBase(stat) | modifierValue);
				break;
			case MOD_TYPE.INVERSE:
				this.setBase(stat, this.getBase(stat) ? 0 : 1);
				break;
			default:
				this.logger?.warn(`Invalid modifier type passed to newBase: ${modifierType}`);
		}
		return (this.getBase(stat) - oldmod) | 0;
	}

	// --- STAT_*/STATE_* macro mirrors (EffectQueue.h:87–119) ---

	/** STAT_ADD: SetStat(Modified + mod, pcf=0) — EffectQueue.h:88. */
	statAdd(stat, mod) {
		this.setStat(stat, this.getStat(stat) + mod, 0);
	}

	/** STAT_SUB — EffectQueue.h:89. */
	statSub(stat, mod) {
		this.setStat(stat, this.getStat(stat) - mod, 0);
	}

	/** STAT_SET — EffectQueue.h:90. */
	statSet(stat, mod) {
		this.setStat(stat, mod, 0);
	}

	/** STAT_MUL (percent of current Modified) — EffectQueue.h:94. */
	statMul(stat, percent) {
		this.setStat(stat, (this.getStat(stat) * percent) / 100, 0);
	}

	/** STATE_GET / STATE_SET / STATE_CURE: direct bit ops on Modified[IE_STATE_ID]. */
	stateGet(bit) {
		return this.getStat(STAT.STATE_ID) & bit;
	}

	stateSet(bit) {
		this.modified[STAT.STATE_ID] |= bit;
	}

	stateCure(bit) {
		this.modified[STAT.STATE_ID] &= ~bit;
	}

	/**
	 * BASE_STATE_SET / BASE_STATE_CURE (EffectQueue.h:118–119) — e.g. op 39's
	 * INSTANT_PERMANENT branch (`fx_set_unconscious_state`, FXOpcodes.cpp:2225).
	 */
	baseStateSet(bit) {
		this.setBaseBit(STAT.STATE_ID, bit, true);
	}

	baseStateCure(bit) {
		this.setBaseBit(STAT.STATE_ID, bit, false);
	}

	/**
	 * Direct write to Modified bypassing ClampStat — the Modified-side twin
	 * of seedBase. Models upstream array assignments like
	 * `Modified[IE_NUMBEROFATTACKS] = apr` inside Actor::RefreshEffects
	 * (:2854), which must land unclamped — the block's own comment says the
	 * hasted APR is "possibly exceeding the limit of 5" (:2837), while the
	 * slot's max-table clamp would clip it (slot 8 max 10 in the doubled
	 * encoding). Safe because the per-tick recompute law rewrites Modified
	 * from Base + effects every pass.
	 */
	setModifiedRaw(stat, value) {
		this.modified[stat] = value;
	}

	/**
	 * The ResetStats half of the per-tick pass (Actor.cpp:2669–2699): snapshot
	 * the current Modified into PrevStats, then `Modified = BaseStats` so live
	 * effects re-apply onto the clean base. Call resetStats() → fxqueue
	 * refresh → endPass() (mirrors Actor::RefreshEffects, Actor.cpp:2890/2740).
	 */
	resetStats() {
		this.prevStats = Uint32Array.from(this.modified);
		this.modified.set(this.base);
	}

	/** The tail of the pass: PrevStats = nullptr (Actor.cpp:2775). */
	endPass() {
		this.prevStats = null;
	}
}
