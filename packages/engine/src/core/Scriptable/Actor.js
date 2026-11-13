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
import { Movable } from "./Movable.js";
import { IF } from "./Scriptable.js";

export const MAX_STATS = 256; // Actor.h:41
export const MAX_LEVEL = 128; // Actor.h:42
export const MAX_FEATV = 4294967295; // Actor.cpp:54 (1<<32 - 1)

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
