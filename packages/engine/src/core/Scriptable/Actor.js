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

	/** GetAbilityBonus (Actor.cpp:10382–10390) — the AD&D ability modifier. */
	getAbilityBonus(ability, value = -1) {
		if (value === -1) return Math.trunc(this.getStat(ability) / 2) - 5;
		return Math.trunc(value / 2) - 5;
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
