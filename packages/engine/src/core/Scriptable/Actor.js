// Faithful 1:1 port of GemRB core/Scriptable/Actor.h + the stat-system slice
// of Actor.cpp (round 323, wave 2).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Actor extends Movable. This slice ports the stat storage (BaseStats/Modified/
// PrevStats, MAX_STATS 256) + the accessors (GetStat/GetSafeStat/ClampStat/
// SetStat/GetBase/SetBase/SetBaseNoPCF/SetBaseBit) and the maximum_values clamp
// table + the post-change-function (PCF) registry. The PCF bodies, RefreshEffects,
// combat, and the rest of Actor land in subsequent slices; PCFs are registered
// via registerPCF (the PCF slice wires the 51 named functions).

import { IE } from "../../includes/ie_stats.js";
import { ScriptableType } from "../Core.js";
import { GFFlags } from "../globals.js";
import { Movable } from "./Movable.js";
import { IF } from "./Scriptable.js";

export const MAX_STATS = 256; // Actor.h:41
export const MAX_LEVEL = 128; // Actor.h:42
export const MAX_FEATV = 4294967295; // Actor.cpp:54 (1<<32 - 1)

/** MOD_TYPE — stat modifier types (Actor.h:61–71). */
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
	BITOR: 9,
	INVERSE: 10,
});

/** DamageFlags (Actor.h:366–379). */
export const DamageFlags = Object.freeze({
	DrainFromTarget: 1,
	DrainFromSource: 2,
	FistOnly: 4,
	DrainFromTargetNC: 8,
	DrainFromSourceNC: 0x10,
	NoFeedback: 0x20,
	CapToTarget: 0x40,
	CapToSource: 0x80,
	SaveForHalf: 0x100,
	FailForHalf: 0x200,
	NoAwake: 0x400,
});

/**
 * savingThrows stat order (Actor.cpp:3260) — indexed by save type bit:
 * 0 spells, 1 breath, 2 death, 3 wands, 4 polymorph.
 */
export const SAVING_THROWS = [
	IE.IE_SAVEVSSPELL,
	IE.IE_SAVEVSBREATH,
	IE.IE_SAVEVSDEATH,
	IE.IE_SAVEVSWANDS,
	IE.IE_SAVEVSPOLY,
];

/** maximum_values clamp table (Actor.cpp:1504–1521) — 0 means no clamp. */
export const MAXIMUM_VALUES = [
	32767, 32767, 20, 100, 100, 100, 100, 25, 10, 25, 25, 25, 25, 25, 200, 200, 200, 200, 200, 200,
	200, 100, 100, 100, 100, 100, 255, 255, 255, 255, 100, 100, 200, 200, 128, 255, 25, 100, 25, 25,
	25, 25, 25, 999999999, 999999999, 999999999, 25, 25, 200, 255, 200, 100, 100, 200, 200, 25, 10,
	100, 1, 1, 255, 1, 1, 0, 1023, 1, 1, 1, 128, 128, 1, 9999, 25, 200, 200, 255, 1, 20, 20, 25, 25,
	1, 1, 255, 25, 25, 255, 255, 25, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
	255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
	255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 4294967295, 4294967295, 4294967295, 255, 100,
	100, 100, 999999, 5, 5, 999999, 1, 1, 1, 25, 25, 255, 1, 1, 1, 25, 0, 100, 100, 1, 255, 255, 255,
	255, 255, 255, 255, 255, 255, 255, 20, 255, 255, 1, 20, 255, 999999999, 999999999, 1, 1,
	999999999, 999999999, 0, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 25, 25, 255,
	255, 255, 65535, 65535, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 128, 255, 65535, 3, 255, 255, 255, 255, 255,
	255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 65535, 65535, 15, 0, 128, 128, 128, 128,
	128, 128, 128, 128, 128, 128, 0, 0, 0, 0, 0, 0,
];

/** PCF name registry (Actor.cpp:1525–1556) — stat index → function name. */
export const PCF_NAMES = Object.freeze({
	0: "pcf_hitpoint",
	1: "pcf_maxhitpoint",
	31: "pcf_intoxication",
	34: "pcf_level_fighter",
	36: "pcf_stat_str",
	38: "pcf_stat_int",
	39: "pcf_stat_wis",
	40: "pcf_stat_dex",
	41: "pcf_stat_con",
	42: "pcf_stat_cha",
	44: "pcf_xp",
	45: "pcf_gold",
	46: "pcf_morale_break",
	48: "pcf_reputation",
	62: "pcf_entangle",
	63: "pcf_sanctuary",
	64: "pcf_minorglobe",
	65: "pcf_shieldglobe",
	66: "pcf_grease",
	67: "pcf_web",
	68: "pcf_level_mage",
	69: "pcf_level_thief",
	83: "pcf_minhitpoint",
	142: "pcf_berserk",
	201: "pcf_avatarremoval",
	204: "pcf_dbutton",
	205: "pcf_animid",
	206: "pcf_state",
	207: "pcf_extstate",
	208: "pcf_color",
	209: "pcf_color",
	210: "pcf_color",
	211: "pcf_color",
	212: "pcf_color",
	213: "pcf_color",
	214: "pcf_color",
	217: "pcf_alignment",
	218: "pcf_dbutton",
	219: "pcf_armorlevel",
	232: "pcf_class",
	234: "pcf_ea",
	240: "pcf_level_barbarian",
	241: "pcf_level_bard",
	242: "pcf_level_cleric",
	243: "pcf_level_druid",
	244: "pcf_level_monk",
	245: "pcf_level_paladin",
	246: "pcf_level_ranger",
	247: "pcf_level_sorcerer",
	252: "pcf_morale",
	253: "pcf_bounce",
});

/** Actor (Actor.h) — stat-system slice. */
export class Actor extends Movable {
	constructor(services = {}) {
		super(ScriptableType.ST_ACTOR, services);
		this.BaseStats = new Array(MAX_STATS).fill(0);
		this.Modified = new Array(MAX_STATS).fill(0);
		this.PrevStats = null;
		this.pcfRegistry = new Map(); // stat index → fn(actor, old, new)
		this.maximumValues = MAXIMUM_VALUES;
		// Timers (Actor.h) — the delayed-HP hack state
		this.Timers = { checkHP: 0, checkHPTime: 0, lastConBonus: 0 };
		this.InParty = false;
		// lastSave (Actor.h) — the pre-rolled save dice + feedback rate-limit
		this.lastSave = { savingThrow: [0, 0, 0, 0, 0], prevType: -1, prevRoll: 0 };
		// the actor's own effect queue (EffectQueue slice wires the real type)
		this.fxqueue = services.fxqueue ?? null;
		// spell states (SS_*) — a bit array of spellStatesSize dwords (Actor.h)
		this.spellStatesSize = services.spellStatesSize ?? 8; // 256 bits
		this.spellStates = new Array(this.spellStatesSize).fill(0);
		// portrait-icon presentation state (PCStats-gated; full PCStats is later)
		this.hasPCStats = services.hasPCStats ?? false;
		this.portraitStates = new Set();
	}

	/** registerPCF — wire a post-change function (PCF slice). */
	registerPCF(statIndex, fn) {
		this.pcfRegistry.set(statIndex, fn);
	}

	/** GetStat (Actor.cpp:441–448). */
	getStat(StatIndex) {
		if (StatIndex >= MAX_STATS) return 0;
		return this.Modified[StatIndex];
	}

	/** GetSafeStat (Actor.cpp:451–460) — final value, not partial. */
	getSafeStat(StatIndex) {
		if (StatIndex >= MAX_STATS) return 0;
		if (this.PrevStats) return this.PrevStats[StatIndex];
		return this.Modified[StatIndex];
	}

	/** ClampStat (Actor.cpp:2505–2522) — IE_SANCTUARY is a bitfield, no clamp. */
	clampStat(StatIndex, Value) {
		const v = Value >>> 0; // stat_t is ieDword (unsigned)
		if (StatIndex >= MAX_STATS) return v;
		if (StatIndex === IE.IE_SANCTUARY) return v;
		const max = this.maximumValues[StatIndex];
		if (max > 0 && (v | 0) > 0 && v > max) return max;
		return v;
	}

	/** SetStat (Actor.cpp:2524–2543) — clamp + PCF dispatch. */
	setStat(StatIndex, Value, pcf = 0) {
		if (StatIndex >= MAX_STATS) return false;
		const v = this.clampStat(StatIndex, Value);
		const previous = this.getSafeStat(StatIndex);
		if (this.Modified[StatIndex] !== v) this.Modified[StatIndex] = v;
		if (previous !== v && pcf) {
			const f = this.pcfRegistry.get(StatIndex);
			if (f) f(this, previous, v);
		}
		return true;
	}

	/** GetBase (Actor.cpp:2545–2552). */
	getBase(StatIndex) {
		if (StatIndex >= MAX_STATS) return 0xffff;
		return this.BaseStats[StatIndex];
	}

	/** SetBase (Actor.cpp:2555–2571) — preserve the modified diff, PCF if init. */
	setBase(StatIndex, Value) {
		if (StatIndex >= MAX_STATS) return false;
		const diff = (this.Modified[StatIndex] - this.BaseStats[StatIndex]) >>> 0;
		const v = this.clampStat(StatIndex, Value);
		this.BaseStats[StatIndex] = v;
		this.setStat(StatIndex, (v + diff) >>> 0, this.InternalFlags & IF.INITIALIZED ? 1 : 0);
		return true;
	}

	/** SetBaseNoPCF (Actor.cpp:2573–2585). */
	setBaseNoPCF(StatIndex, Value) {
		if (StatIndex >= MAX_STATS) return false;
		const diff = (this.Modified[StatIndex] - this.BaseStats[StatIndex]) >>> 0;
		const v = this.clampStat(StatIndex, Value);
		this.BaseStats[StatIndex] = v;
		this.setStat(StatIndex, (v + diff) >>> 0, 0);
		return true;
	}

	/** SetBaseBit (Actor.cpp:2587–2607). */
	setBaseBit(StatIndex, Value, setreset) {
		if (StatIndex >= MAX_STATS) return false;
		if (setreset) this.BaseStats[StatIndex] |= Value;
		else this.BaseStats[StatIndex] &= ~Value;
		if (setreset)
			this.setStat(
				StatIndex,
				this.Modified[StatIndex] | Value,
				this.InternalFlags & IF.INITIALIZED ? 1 : 0,
			);
		else
			this.setStat(
				StatIndex,
				this.Modified[StatIndex] & ~Value,
				this.InternalFlags & IF.INITIALIZED ? 1 : 0,
			);
		return true;
	}

	// --- STATE_* macros (EffectQueue.h:96–114) — bit ops on IE_STATE_ID /
	// IE_EXTSTATE_ID. These are the primitives every state setter/cure uses. ---

	/** STATE_GET(mod) — Modified[IE_STATE_ID] & mod. */
	stateGet(mod) {
		return this.Modified[IE.IE_STATE_ID] & mod;
	}
	/** STATE_SET(mod) — Modified[IE_STATE_ID] |= mod. */
	stateSet(mod) {
		this.Modified[IE.IE_STATE_ID] = (this.Modified[IE.IE_STATE_ID] | mod) >>> 0;
	}
	/** STATE_CURE(mod) — Modified[IE_STATE_ID] &= ~mod. */
	stateCure(mod) {
		this.Modified[IE.IE_STATE_ID] = (this.Modified[IE.IE_STATE_ID] & ~mod) >>> 0;
	}
	/** EXTSTATE_GET(mod) (EffectQueue.h:100). */
	extstateGet(mod) {
		return this.Modified[IE.IE_EXTSTATE_ID] & mod;
	}
	/** EXTSTATE_SET(mod) (EffectQueue.h:98). */
	extstateSet(mod) {
		this.Modified[IE.IE_EXTSTATE_ID] = (this.Modified[IE.IE_EXTSTATE_ID] | mod) >>> 0;
	}
	/** BASE_STATE_SET(mod) (EffectQueue.h:113). */
	baseStateSet(mod) {
		this.setBaseBit(IE.IE_STATE_ID, mod, true);
	}
	/** BASE_STATE_CURE(mod) (EffectQueue.h:114). */
	baseStateCure(mod) {
		this.setBaseBit(IE.IE_STATE_ID, mod, false);
	}

	/** SetSpellState (Actor.cpp) — bit array; returns true if already set. */
	setSpellState(spellstate) {
		if (spellstate >= this.spellStatesSize << 5) return true;
		const pos = spellstate >> 5;
		const bit = 1 << (spellstate & 31);
		if (this.spellStates[pos] & bit) return true;
		this.spellStates[pos] |= bit;
		return false;
	}
	/** HasSpellState (Actor.cpp) — true if already set. */
	hasSpellState(spellstate) {
		if (spellstate >= this.spellStatesSize << 5) return false;
		const pos = spellstate >> 5;
		const bit = 1 << (spellstate & 31);
		return (this.spellStates[pos] & bit) !== 0;
	}

	/** AddPortraitIcon (Actor.cpp) — PCStats-gated presentation bitset. */
	addPortraitIcon(icon) {
		if (!this.hasPCStats) return;
		this.portraitStates.add(icon);
	}
	/** DisablePortraitIcon (Actor.cpp). */
	disablePortraitIcon(icon) {
		if (!this.hasPCStats) return;
		this.portraitStates.delete(icon);
	}

	/** GetAbilityBonus (Actor.cpp:10382–10390) — the AD&D ability modifier. */
	getAbilityBonus(ability, value = -1) {
		if (value === -1) return Math.trunc(this.getStat(ability) / 2) - 5;
		return Math.trunc(value / 2) - 5;
	}

	/** NewStat (Actor.cpp:3403–3456) — modify Modified by type; returns the change. */
	newStat(StatIndex, ModifierValue, ModifierType) {
		const oldmod = this.Modified[StatIndex];
		const base = this.BaseStats[StatIndex];
		switch (ModifierType) {
			case MOD_TYPE.ADDITIVE:
				this.setStat(StatIndex, this.Modified[StatIndex] + ModifierValue, 1);
				break;
			case MOD_TYPE.ABSOLUTE:
				this.setStat(StatIndex, ModifierValue, 1);
				break;
			case MOD_TYPE.PERCENT:
				this.setStat(StatIndex, Math.trunc((base * ModifierValue) / 100), 1);
				break;
			case MOD_TYPE.MULTIPLICATIVE:
				this.setStat(StatIndex, base * ModifierValue, 1);
				break;
			case MOD_TYPE.DIVISIVE:
				if (ModifierValue === 0) break;
				this.setStat(StatIndex, Math.trunc(base / ModifierValue), 1);
				break;
			case MOD_TYPE.MODULUS:
				if (ModifierValue === 0) break;
				this.setStat(StatIndex, base % ModifierValue, 1);
				break;
			case MOD_TYPE.LOGAND:
				this.setStat(StatIndex, base && ModifierValue ? 1 : 0, 1);
				break;
			case MOD_TYPE.LOGOR:
				this.setStat(StatIndex, base || ModifierValue ? 1 : 0, 1);
				break;
			case MOD_TYPE.BITAND:
				this.setStat(StatIndex, base & ModifierValue, 1);
				break;
			case MOD_TYPE.BITOR:
				this.setStat(StatIndex, base | ModifierValue, 1);
				break;
			case MOD_TYPE.INVERSE:
				this.setStat(StatIndex, base ? 0 : 1, 1);
				break;
			default:
				break;
		}
		return this.Modified[StatIndex] - oldmod;
	}

	/** NewBase (Actor.cpp:3458–3511) — modify BaseStats by type; returns the change. */
	newBase(StatIndex, ModifierValue, ModifierType) {
		const oldmod = this.BaseStats[StatIndex];
		const base = this.BaseStats[StatIndex];
		switch (ModifierType) {
			case MOD_TYPE.ADDITIVE:
				this.setBase(StatIndex, this.BaseStats[StatIndex] + ModifierValue);
				break;
			case MOD_TYPE.ABSOLUTE:
				this.setBase(StatIndex, ModifierValue);
				break;
			case MOD_TYPE.PERCENT:
				this.setBase(StatIndex, Math.trunc((base * ModifierValue) / 100));
				break;
			case MOD_TYPE.MULTIPLICATIVE:
				this.setBase(StatIndex, base * ModifierValue);
				break;
			case MOD_TYPE.DIVISIVE:
				if (ModifierValue === 0) break;
				this.setBase(StatIndex, Math.trunc(base / ModifierValue));
				break;
			case MOD_TYPE.MODULUS:
				if (ModifierValue === 0) break;
				this.setBase(StatIndex, base % ModifierValue);
				break;
			case MOD_TYPE.LOGAND:
				this.setBase(StatIndex, base && ModifierValue ? 1 : 0);
				break;
			case MOD_TYPE.LOGOR:
				this.setBase(StatIndex, base || ModifierValue ? 1 : 0);
				break;
			case MOD_TYPE.BITAND:
				this.setBase(StatIndex, base & ModifierValue);
				break;
			case MOD_TYPE.BITOR:
				this.setBase(StatIndex, base | ModifierValue);
				break;
			case MOD_TYPE.INVERSE:
				this.setBase(StatIndex, base ? 0 : 1);
				break;
			default:
				break;
		}
		return this.BaseStats[StatIndex] - oldmod;
	}

	/** RollSaves (Actor.cpp:3233–3242) — pre-roll d(saveDiceSides) per save type. */
	rollSaves() {
		const { rand, saveDiceSides } = this.svc();
		const sides = saveDiceSides ?? 20;
		if (this.InternalFlags & IF.USEDSAVE) {
			for (let i = 0; i < this.lastSave.savingThrow.length; i++) {
				this.lastSave.savingThrow[i] = rand(1, sides);
			}
			this.InternalFlags &= ~IF.USEDSAVE;
		}
	}

	/** GetMageLevel — class-level accessor (full class system is a later slice). */
	getMageLevel() {
		return this.services.getMageLevel ? this.services.getMageLevel(this) : 0;
	}

	/** GetSpecialistSaveBonus (Actor.cpp:612–622) — specialist mage school bonus. */
	getSpecialistSaveBonus(school) {
		let bonus = 0;
		const specialist = this.Modified[IE.IE_KIT];
		if (this.getMageLevel() && specialist !== 0x4000 /* KIT_BASECLASS */) {
			if (specialist & (1 << (school + 5))) bonus = 2;
		}
		return bonus;
	}

	/**
	 * GetSavingThrow (Actor.cpp:3279–3400) — true if the save was made.
	 * 2ed (BG2): the stat is the DC the roll+boni must reach; 3ed: roll+save+mod
	 * vs 10+spellLevel+saveBonus. The deep iwd2/3ed limbs (trap saves, aura of
	 * courage, feats, race bonuses) use injected services.
	 */
	getSavingThrow(type, modifier, fx) {
		this.InternalFlags |= IF.USEDSAVE;
		let ret = this.lastSave.savingThrow[type];
		if (this.Modified[IE.IE_STATE_ID] & 0x800 /* STATE_DEAD */) return false;
		const s = this.svc();
		const sfx = this.fxqueue
			? this.fxqueue.hasEffect(
					s.saveVsSchoolBonusRef ?? { name: "SaveVsSchoolModifier", opcode: -1 },
				)
			: null;

		if (!this.third) {
			// 2ed path (BG2)
			ret += modifier + this.getStat(IE.IE_LUCK);
			if (fx && sfx) ret = adjustSaveVsSchool(ret, fx.PrimaryType, sfx);
			if (this.pst_flags && fx && fx.SourceRef === "spin101" && fx.Opcode !== 45) {
				ret -= s.checkVariable ? s.checkVariable("Morte_Taunt", "GLOBAL") : 0;
			}
			const success = ret >= (this.getStat(SAVING_THROWS[type]) | 0);
			this.lastSave.prevType = type;
			this.lastSave.prevRoll = ret;
			return success;
		}

		// 3ed path (iwd2)
		const roll = ret;
		const save = this.getStat(SAVING_THROWS[type]);
		ret = roll + save + modifier;
		const spellLevel = fx ? fx.SpellLevel : 0;
		const saveBonus = fx ? fx.SavingThrowBonus : 0;
		let saveDC = 10 + spellLevel + saveBonus;
		const stat = SAVING_THROWS[type];
		// vs poison (fortitude) hardcoded bonuses
		if (stat === IE.IE_SAVEFORTITUDE && fx && fx.Opcode === 25) {
			if (this.BaseStats[IE.IE_RACE] === 4) ret += 2; // DWARF
			if (s.hasFeat?.(this, "SnakeBlood")) ret += 2;
			if (s.hasFeat?.(this, "ResistPoison")) ret += 4;
		}
		// trap reflex saves
		const caster = fx && s.getScriptableByGlobalID ? s.getScriptableByGlobalID(fx.CasterID) : null;
		if (stat === IE.IE_SAVEREFLEX && caster && caster.Type !== ScriptableType.ST_ACTOR) {
			ret += s.getTrapReflexBonus ? s.getTrapReflexBonus(this) : 0;
		}
		// will save: aura of courage, race, subrace
		if (stat === IE.IE_SAVEWILL) {
			if (
				this.Modified[IE.IE_EA] < IE.EA_GOODCUTOFF &&
				fx?.SourceRef !== "SPWI420" &&
				s.getAuraOfCourageBonus
			) {
				ret += s.getAuraOfCourageBonus(this);
			}
			if (fx && fx.Opcode === 24 && this.BaseStats[IE.IE_RACE] === 5) ret += 2; // HALFLING vs fear
			if (s.getSubRace && s.getSubRace(this) === 0x20001) ret += 2; // DROW
			const cleric = caster && caster.Type === ScriptableType.ST_ACTOR ? caster : null;
			if (cleric && s.getClericLevel?.(cleric) && cleric.BaseStats[IE.IE_KIT] & 0x200000)
				saveDC += 1;
		}
		// general bonuses
		if (this.Modified[IE.IE_EA] !== IE.EA_PC) ret += s.difficultySaveMod ?? 0;
		const race = this.BaseStats[IE.IE_RACE];
		if ((race === 2 || race === 3) && fx && fx.PrimaryType === 4) ret += 2; // (half)elf vs enchantment
		if (race === 6 && fx && fx.PrimaryType === 5) ret += 2; // gnome vs illusion
		if (race === 4 && fx && fx.Resistance <= 1) ret += 2; // dwarf vs spells
		if (s.getMonkLevel && s.getMonkLevel(this) >= 3 && fx && fx.PrimaryType === 4) ret += 2;
		if (s.getMageLevel?.(this) && fx && (1 << (fx.PrimaryType + 5)) & this.BaseStats[IE.IE_KIT])
			ret += 2;
		// animal taming
		if (fx && fx.SourceRef !== "SPIN108" && fx.Opcode === 5) {
			saveDC = 5 + (s.getAnimalTamingDC ? s.getAnimalTamingDC(this, fx) : 0);
		}
		ret = adjustSaveVsSchool(ret, fx ? fx.PrimaryType : 0, sfx);
		return ret >= saveDC;
	}

	/**
	 * ResetStats (Actor.cpp:2669–2700) — capture prev, Modified = BaseStats.
	 * The spellbook/AC/ToHit/projectile cleanup are injected hooks (later slices).
	 */
	resetStats(init = false) {
		const cleanup = this.services.resetCleanup;
		if (cleanup) cleanup(this);
		let prev;
		if (init) {
			this.InternalFlags |= IF.INITIALIZED;
			prev = [...this.BaseStats];
		} else {
			prev = [...this.Modified];
		}
		this.PrevStats = prev;
		this.Modified = [...this.BaseStats];
		return prev;
	}

	/** applyHasteApr — the RefreshEffects haste tail (Actor.cpp:2837–2855). */
	applyHasteApr() {
		if (!(this.getStat(IE.IE_STATE_ID) & 0x8000)) return; // STATE_HASTED
		let apr = this.getStat(IE.IE_NUMBEROFATTACKS);
		switch (this.getStat(IE.IE_IMPROVEDHASTE) | 0) {
			case 1:
				apr += apr;
				break; // improved ×2
			case 0:
				apr += 2 - (apr % 2);
				break; // normal +1 round down
			case -1:
				if (apr % 2) apr++;
				break; // weak round up
			default:
				break;
		}
		this.Modified[IE.IE_NUMBEROFATTACKS] = apr;
	}

	/** dispatchPCFs — the RefreshEffects post-change loop (Actor.cpp:2857–2864). */
	dispatchPCFs(first, previous) {
		for (let i = 0; i < MAX_STATS; i++) {
			if (first || this.Modified[i] !== previous[i]) {
				const f = this.pcfRegistry.get(i);
				if (f) f(this, previous[i], this.Modified[i]);
			}
		}
	}

	/** SetBaseHP (Actor.cpp:1140–1143). */
	setBaseHP(hp) {
		this.BaseStats[IE.IE_HITPOINTS] = hp;
	}

	/** Die — injected hook (the full Die method is a later slice). */
	die(killer) {
		if (this.services.die) this.services.die(this, killer);
	}

	/** registerDefaultPCFs — wire the core PCFs (this slice). */
	registerDefaultPCFs() {
		this.registerPCF(IE.IE_HITPOINTS, pcf_hitpoint);
		this.registerPCF(IE.IE_MAXHITPOINTS, pcf_maxhitpoint);
		this.registerPCF(IE.IE_MINHITPOINTS, pcf_minhitpoint);
		this.registerPCF(IE.IE_STR, pcf_stat_str);
		this.registerPCF(IE.IE_DEX, pcf_stat_dex);
		this.registerPCF(IE.IE_CON, pcf_stat_con);
		this.registerPCF(IE.IE_INT, pcf_stat_int);
		this.registerPCF(IE.IE_WIS, pcf_stat_wis);
		this.registerPCF(IE.IE_CHR, pcf_stat_cha);
	}

	getLongName() {
		return this.LongName ?? this.getScriptName();
	}
	hasMovementInProgress() {
		return super.hasMovementInProgress();
	}
	dump() {
		return `Actor ${this.getScriptName()}`;
	}
}

/** AdjustSaveVsSchool (Actor.cpp:3245–3257) — SaveVsSchoolModifier effect. */
function adjustSaveVsSchool(base, school, fx) {
	if (fx && fx.IsVariable === school) {
		if (fx.Parameter2 === 1) return fx.Parameter1;
		if (fx.Parameter2 === 2) return Math.trunc((base * fx.Parameter1) / 100);
		return base + fx.Parameter1;
	}
	return base;
}

// --- Post-change functions (Actor.cpp:1145–1210) — module-level, faithful to
// the upstream static functions. Registered via Actor.registerDefaultPCFs. ---

/** pcf_hitpoint (Actor.cpp:1145–1175) — clamp HP to max/min, Die at <= 0. */
export function pcf_hitpoint(actor, _oldValue, hp) {
	if (actor.Timers.checkHP === 2) return;
	if (actor.getInternalFlag() & IF.REALLYDIED) return;
	let h = hp | 0;
	const maxhp = actor.getSafeStat(IE.IE_MAXHITPOINTS) | 0;
	// ERWAN.CRE has max 0 and still survives — maxhp 0 means no clamp
	if (maxhp && h > maxhp) h = maxhp;
	const minhp = actor.getSafeStat(IE.IE_MINHITPOINTS) | 0;
	if (minhp && h < minhp) h = minhp;
	if (h <= 0) {
		actor.die(null);
	}
	actor.setBaseHP(h);
	actor.Modified[IE.IE_HITPOINTS] = h;
}

/** pcf_maxhitpoint (Actor.cpp:1177–1184) — arm the delayed-HP timer. */
export function pcf_maxhitpoint(actor, _oldValue, _newValue) {
	if (!actor.Timers.checkHP) {
		actor.Timers.checkHP = 1;
		actor.Timers.checkHPTime = actor.svc().getGameTime();
	}
}

/** pcf_minhitpoint (Actor.cpp:1186–1194). */
export function pcf_minhitpoint(actor, _oldValue, hp) {
	if ((hp | 0) > (actor.BaseStats[IE.IE_HITPOINTS] | 0)) {
		actor.setBaseHP(hp);
		pcf_hitpoint(actor, 0, hp);
	}
}

/** pcf_stat (Actor.cpp:1196–1207) — death-on-zero-stat or floor 1. */
export function pcf_stat(actor, newValue, stat) {
	if ((newValue | 0) <= 0) {
		const { hasFeature, hasEffectWithParam } = actor.svc();
		if (
			hasFeature(GFFlags.DEATH_ON_ZERO_STAT) &&
			!hasEffectWithParam?.(actor, "MinimumBaseStats", 1)
		) {
			actor.die(null);
		} else {
			actor.Modified[stat] = 1;
		}
	}
}

export function pcf_stat_str(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_STR);
}
export function pcf_stat_dex(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_DEX);
}
export function pcf_stat_con(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_CON);
}
export function pcf_stat_int(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_INT);
}
export function pcf_stat_wis(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_WIS);
}
export function pcf_stat_cha(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_CHR);
}
