// GemRB port metadata (generated)
// Upstream: core/Scriptable/CombatInfo.cpp core/Scriptable/CombatInfo.h
// Purpose: CombatInfo implementation for world entities and their state.
// Readiness: 100% (verified)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Scriptable/CombatInfo.{h,cpp} (round 336,
// wave 2). The ArmorClass + ToHitStats combat-stat objects that Actor::AC and
// Actor::ToHit own — they decompose the armor-class and to-hit/thac0 numbers
// into named bonuses, re-derive the total, and mirror it into the actor's stat
// arrays.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream shares SetBonusInternal between the two classes (CombatInfo.cpp:20).
// The `third` latch is a file-static set from RULES_3ED in each ctor; here it is
// read from the injected services at construction so the engine stays
// platform-agnostic. The `mod` argument follows the STAT_* modifier codes:
// 0 = cumulative (with 3ed's highest-wins + cancel-out logic), 1 = flat,
// 2 = percent.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { signedStat } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";

/** ReverseToHit — Actor::IsReverseToHit() (set from gemrb.ini). BG2 = 1. */
function reverseToHit(actor) {
	const f = actor?.svc?.().hasFeature;
	// upstream Actor::IsReverseToHit() reads the REVERSE_TOHIT game feature
	return f ? !!f(GFFlags.REVERSE_TOHIT) : false;
}

/**
 * SetBonusInternal (CombatInfo.cpp:21–62) — the shared bonus-fold law.
 * mod 0: cumulative on 2ed (or when `cumulative`); on 3ed non-cumulative bonuses
 *   DON'T stack — with the extra sign logic so an opposite-signed bonus first
 *   cancels the current one out.
 * mod 1: flat (replaces). mod 2: percent of current. Anything else is an error.
 */
export function setBonusInternal(state, key, bonus, mod, third, cumulative = false) {
	let newBonus = state[key];
	switch (mod) {
		case 0: {
			// cumulative modifier
			if (!third || cumulative) {
				newBonus += bonus;
				break;
			}
			// 3ed boni don't stack — but let an opposite-sign bonus cancel first
			let tmp = bonus;
			if (state[key] < 0 !== bonus < 0) {
				tmp = state[key] + bonus;
			}
			if (tmp !== bonus) {
				// we summed the boni, so mind the resulting sign:
				// (-2+3) > (-2) but abs(-2+3) < abs(-2)
				if (tmp > state[key]) newBonus = tmp;
				// else leave it at the current value
			} else if (Math.abs(tmp) > Math.abs(state[key])) {
				newBonus = tmp;
			}
			break;
		}
		case 1: // flat modifier
			newBonus = bonus;
			break;
		case 2: // percent modifier
			// CombatInfo.cpp:50 — int*int wraps signed (Math.imul), then trunc div
			newBonus = Math.trunc(Math.imul(state[key] | 0, bonus | 0) / 100);
			break;
		default:
			// CombatInfo.cpp:56 — `error("CombatInfo", "Bad bonus mod type: {}", mod)`:
			// a FATAL log and [[noreturn]] exit(1) (Logging.h:39–43). `error()` is the
			// port of that exact pair (FATAL log + throw).
			error("CombatInfo", "Bad bonus mod type: {}", mod);
	}
	state[key] = newBonus;
}

/**
 * ArmorClass (CombatInfo.h:18–61 / .cpp:68–183) — the AC stat decomposed into
 * natural + deflection + armor + shield + dexterity + wisdom + generic. The
 * total mirrors into Owner.Modified[IE_ARMORCLASS]; natural into BaseStats.
 */
export class ArmorClass {
	constructor(services = {}) {
		this.Owner = null;
		this.third = services.hasFeature ? services.hasFeature(GFFlags.RULES_3ED) : false;
		// the named bonuses (CombatInfo.h:50–55)
		this.boni = {
			deflectionBonus: 0,
			armorBonus: 0,
			shieldBonus: 0,
			dexterityBonus: 0,
			wisdomBonus: 0,
			genericBonus: 0,
		};
		this.total = 0;
		this.natural = 0;
		this.ResetAll();
	}

	setOwner(owner) {
		this.Owner = owner;
		// rerun this, so both the stats get set correctly
		this.SetNatural(this.natural);
	}

	GetTotal() {
		return this.total;
	}

	/** RefreshTotal (CombatInfo.cpp:87–94) — sum the parts, mirror into Modified. */
	RefreshTotal() {
		const b = this.boni;
		this.total =
			this.natural +
			b.deflectionBonus +
			b.armorBonus +
			b.shieldBonus +
			b.dexterityBonus +
			b.wisdomBonus +
			b.genericBonus;
		if (this.Owner) {
			// not true for a short while during init, but we make amends immediately
			this.Owner.Modified[IE.IE_ARMORCLASS] = this.total;
		}
	}

	/** ResetAll (CombatInfo.cpp:97–106) — natural is skipped (it holds the base). */
	ResetAll() {
		for (const k of Object.keys(this.boni)) this.boni[k] = 0;
		this.RefreshTotal();
	}

	/** SetNatural (CombatInfo.cpp:108–115) — writes BaseStats[IE_ARMORCLASS]. */
	SetNatural(AC) {
		this.natural = signedStat(AC); // `int AC` (CombatInfo.h:34)
		if (this.Owner) this.Owner.BaseStats[IE.IE_ARMORCLASS] = AC;
		this.RefreshTotal();
	}

	/** Every setter takes `int bonus` (CombatInfo.h:35–40), so an effect's -4 arrives as -4. */
	#set(key, bonus, mod, cumulative = false) {
		setBonusInternal(this.boni, key, signedStat(bonus), mod, this.third, cumulative);
		this.RefreshTotal();
	}

	SetDeflectionBonus(bonus, mod = 1) {
		this.#set("deflectionBonus", bonus, mod);
	}
	SetArmorBonus(bonus, mod = 1) {
		this.#set("armorBonus", bonus, mod);
	}
	SetShieldBonus(bonus, mod = 1) {
		this.#set("shieldBonus", bonus, mod);
	}
	SetDexterityBonus(bonus, mod = 1) {
		this.#set("dexterityBonus", bonus, mod);
	}
	SetWisdomBonus(bonus, mod = 1) {
		this.#set("wisdomBonus", bonus, mod);
	}

	/** SetGenericBonus (CombatInfo.cpp:142–146) — the ONLY stacking one (iwd2 dodge). */
	SetGenericBonus(bonus, mod = 1) {
		this.#set("genericBonus", bonus, mod, true);
	}

	GetNatural() {
		return this.natural;
	}
	GetDeflectionBonus() {
		return this.boni.deflectionBonus;
	}
	GetArmorBonus() {
		return this.boni.armorBonus;
	}
	GetShieldBonus() {
		return this.boni.shieldBonus;
	}
	GetDexterityBonus() {
		return this.boni.dexterityBonus;
	}
	GetWisdomBonus() {
		return this.boni.wisdomBonus;
	}
	GetGenericBonus() {
		return this.boni.genericBonus;
	}

	/**
	 * HandleFxBonus (CombatInfo.cpp:154–170) — the opcode-0/151 AC effect arm.
	 * Permanent writes natural (ReverseToHit negates), otherwise it lands on the
	 * generic bonus additively (mod 0). Upstream note: "this was actually
	 * additively modifying Modified directly before".
	 */
	HandleFxBonus(mod, permanent) {
		// CombatInfo.h:42 — `void HandleFxBonus(int mod, bool permanent)`: the
		// parameter is SIGNED, so an effect author's -4 (0xFFFFFFFC in the file)
		// must arrive as -4. Without the cast a "THAC0/AC -4" item produced
		// ±4.29e9 and made the carrier unhittable (integer-law audit ATTR-1).
		const bonus = signedStat(mod);
		if (permanent) {
			if (reverseToHit(this.Owner)) this.SetNatural(this.natural - bonus);
			else this.SetNatural(this.natural + bonus);
			return;
		}
		if (reverseToHit(this.Owner)) this.SetGenericBonus(-bonus, 0);
		else this.SetGenericBonus(bonus, 0);
	}

	/** dump (CombatInfo.cpp:172–182) — the debugger's AC breakdown, logged at DEBUG. */
	dump() {
		const b = this.boni;
		const buffer =
			`Debugdump of ArmorClass of ${dumpName(this.Owner)}:\n` +
			`TOTAL: ${this.total}\n` +
			`Natural: ${this.natural}\tGeneric: ${b.genericBonus}\tDeflection: ${b.deflectionBonus}\n` +
			`Armor: ${b.armorBonus}\tShield: ${b.shieldBonus}\n` +
			`Dexterity: ${b.dexterityBonus}\tWisdom: ${b.wisdomBonus}\n\n`;
		Log(LogLevel.DEBUG, "ArmorClass", "{}", buffer);
		return buffer;
	}
}

/** GetName for the dump headers (Actor::GetName) — a bare owner has none. */
function dumpName(owner) {
	return String(owner?.getName?.() ?? owner?.Name ?? "<unknown>");
}

/**
 * ToHitStats (CombatInfo.h:64–115 / .cpp:188–323) — the to-hit / THAC0 stat
 * decomposed into base + proficiency + armor + shield + ability + weapon +
 * generic + fx. Total mirrors into Owner.Modified[IE_TOHIT]; base into BaseStats.
 */
export class ToHitStats {
	constructor(services = {}) {
		this.Owner = null;
		this.third = services.hasFeature ? services.hasFeature(GFFlags.RULES_3ED) : false;
		this.boni = {
			weaponBonus: 0,
			armorBonus: 0,
			shieldBonus: 0,
			abilityBonus: 0,
			proficiencyBonus: 0,
			genericBonus: 0,
			fxBonus: 0,
		};
		this.total = 0;
		this.base = 0;
		this.babDecrement = 0; // 3ed: cascading to-hit for succeeding attacks
		this.ResetAll();
	}

	setOwner(owner) {
		this.Owner = owner;
		this.SetBase(this.base);
	}

	GetTotal() {
		return this.total;
	}

	/** RefreshTotal (CombatInfo.cpp:207–214). */
	RefreshTotal() {
		const b = this.boni;
		this.total =
			this.base +
			b.proficiencyBonus +
			b.armorBonus +
			b.shieldBonus +
			b.abilityBonus +
			b.weaponBonus +
			b.genericBonus +
			b.fxBonus;
		if (this.Owner) this.Owner.Modified[IE.IE_TOHIT] = this.total;
	}

	/** ResetAll (CombatInfo.cpp:217–226) — zeroes the boni (base is kept). */
	ResetAll() {
		for (const k of Object.keys(this.boni)) this.boni[k] = 0;
		this.RefreshTotal();
	}

	/** SetBase (CombatInfo.cpp:228–235) — writes BaseStats[IE_TOHIT]. */
	SetBase(tohit) {
		this.base = signedStat(tohit); // `int tohit` (CombatInfo.h:85)
		if (this.Owner) this.Owner.BaseStats[IE.IE_TOHIT] = tohit;
		this.RefreshTotal();
	}

	/**
	 * Every setter takes `int bonus` (CombatInfo.h:86–92). An effect that sets THAC0 to -20 holds
	 * 0xFFFFFFEC: without the cast the record sheet read 25769803591 (integer law, THAC0-ABS-1).
	 */
	#set(key, bonus, mod) {
		setBonusInternal(this.boni, key, signedStat(bonus), mod, this.third, false);
		this.RefreshTotal();
	}

	SetProficiencyBonus(bonus, mod = 1) {
		this.#set("proficiencyBonus", bonus, mod);
	}
	SetArmorBonus(bonus, mod = 1) {
		this.#set("armorBonus", bonus, mod);
	}
	SetShieldBonus(bonus, mod = 1) {
		this.#set("shieldBonus", bonus, mod);
	}
	SetAbilityBonus(bonus, mod = 1) {
		this.#set("abilityBonus", bonus, mod);
	}
	SetWeaponBonus(bonus, mod = 1) {
		this.#set("weaponBonus", bonus, mod);
	}
	SetGenericBonus(bonus, mod = 1) {
		this.#set("genericBonus", bonus, mod);
	}
	SetFxBonus(bonus, mod = 1) {
		this.#set("fxBonus", bonus, mod);
	}

	GetBase() {
		return this.base;
	}
	GetWeaponBonus() {
		return this.boni.weaponBonus;
	}
	GetArmorBonus() {
		return this.boni.armorBonus;
	}
	GetShieldBonus() {
		return this.boni.shieldBonus;
	}
	GetAbilityBonus() {
		return this.boni.abilityBonus;
	}
	GetProficiencyBonus() {
		return this.boni.proficiencyBonus;
	}
	GetGenericBonus() {
		return this.boni.genericBonus;
	}
	GetFxBonus() {
		return this.boni.fxBonus;
	}

	SetBABDecrement(decrement) {
		this.babDecrement = decrement;
	}

	/** dump (CombatInfo.cpp:312–322) — the debugger's to-hit breakdown, logged at DEBUG. */
	dump() {
		const b = this.boni;
		const base = String(this.base).padStart(2, " ");
		const buffer =
			`Debugdump of ToHit of ${dumpName(this.Owner)}:\n` +
			`TOTAL: ${this.total}\n` +
			`Base: ${base}\tGeneric: ${b.genericBonus}\tEffect: ${b.fxBonus}\n` +
			`Armor: ${b.armorBonus}\tShield: ${b.shieldBonus}\n` +
			`Weapon: ${b.weaponBonus}\tProficiency: ${b.proficiencyBonus}\tAbility: ${b.abilityBonus}\n\n`;
		Log(LogLevel.DEBUG, "ToHitStats", "{}", buffer);
		return buffer;
	}

	/**
	 * GetTotalForAttackNum (CombatInfo.cpp:301–310) — the 3ed cascading attack
	 * bonus. Attack 1 uses the full total; each later attack loses babDecrement.
	 * Out of combat number is 0 and returning the total there is fine upstream.
	 */
	GetTotalForAttackNum(num) {
		if (num <= 1) return this.total; // out of combat, we would get 0 and that is fine
		return this.total - (num - 1) * this.babDecrement;
	}

	/** HandleFxBonus (CombatInfo.cpp:278–294) — the opcode-40 arm. */
	HandleFxBonus(mod, permanent) {
		// CombatInfo.h:95 — `void HandleFxBonus(int mod, bool permanent)`. See the
		// ArmorClass twin above: opcode 54's penalties are authored as 0xFFFFFFFC
		// in shipped data (BLUN20, SW2H08, MEPICE …), so the cast is load-bearing.
		const bonus = signedStat(mod);
		if (permanent) {
			if (reverseToHit(this.Owner)) this.SetBase(this.base - bonus);
			else this.SetBase(this.base + bonus);
			return;
		}
		if (reverseToHit(this.Owner)) this.SetFxBonus(-bonus, 0);
		else this.SetFxBonus(bonus, 0);
	}
}
