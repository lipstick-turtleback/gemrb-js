// GemRB.GetCombatDetails (GUIScript.cpp:12109–12199): the weapon/AC/to-hit breakdown the record and
// inventory windows display. The engine already computes everything (Actor.getCombatDetails,
// ArmorClass, ToHitStats); this assembles the same report dict for the host UI.
// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: plugins/GUIScript/GUIScript.cpp:12109–12199 (GemRB.GetCombatDetails) — the
// record/inventory weapon, AC and to-hit report.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";

/**
 * @param {object} actor
 * @param {0|1} leftOrRight main hand / off hand
 * @returns {object} {} when dead or no usable hitting header; otherwise the report
 */
export function getCombatDetailsReport(actor, leftOrRight = 0) {
	const hand = leftOrRight & 1;
	const wi = actor.weaponInfo[hand && actor.isDualWielding() ? 1 : 0];
	if (actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return {}; // equipment was dropped
	// Port deviation (rule 25; MENUWEAPON-1): who is looked at before the game begins was in no area yet, and the first
	// one is where upstream looks at the weapon in the hand (Actor::SetMap, Actor.cpp:5138–5172).
	if (!wi.extHeader && !actor.getCurrentArea?.()) actor.inventory?.cacheAllWeaponInfo?.();
	const cd = actor.getCombatDetails(20, hand, 0, 0, 0, 0, null);
	if (!cd.ok) {
		// GUIScript.cpp:12132–12135 — the failing branch is logged at ERROR upstream;
		// the dead-actor return above it is deliberately silent (r1687 W10-ITEM-12).
		Log(
			LogLevel.ERROR,
			"GUIScript",
			"Serious problem in GetCombatDetails: could not find the hitting header!",
		);
		return {};
	}
	const header = wi.extHeader; // for ranged weapons this is the ammo header
	const report = {
		Slot: wi.slot,
		Flags: wi.wflags,
		Enchantment: wi.enchantment,
		Range: wi.range,
		Proficiency: wi.prof,
		DamageBonus: cd.damageBonus,
		Speed: cd.speed,
		CriticalBonus: cd.criticalBonus,
		Style: cd.style,
		APR: actor.getNumberOfAttacks(),
		CriticalMultiplier: wi.critmulti,
		CriticalRange: wi.critrange,
		ProfDmgBon: wi.profdmgbon,
		LauncherDmgBon: wi.launcherDmgBonus,
		WeaponStrBonus: actor.weaponDamageBonus(wi),
		HitHeaderNumDice: header.DiceThrown,
		HitHeaderDiceSides: header.DiceSides,
		HitHeaderDiceBonus: header.DamageBonus,
		AC: {
			Total: actor.AC.GetTotal(),
			Natural: actor.AC.GetNatural(),
			Armor: actor.AC.GetArmorBonus(),
			Shield: actor.AC.GetShieldBonus(),
			Deflection: actor.AC.GetDeflectionBonus(),
			Generic: actor.AC.GetGenericBonus(),
			Dexterity: actor.AC.GetDexterityBonus(),
			Wisdom: actor.AC.GetWisdomBonus(),
		},
		ToHitStats: {
			Total: actor.ToHit.GetTotal(),
			Base: actor.ToHit.GetBase(),
			Armor: actor.ToHit.GetArmorBonus(),
			Shield: actor.ToHit.GetShieldBonus(),
			Proficiency: actor.ToHit.GetProficiencyBonus(),
			Generic: actor.ToHit.GetGenericBonus() + actor.ToHit.GetFxBonus(),
			Ability: actor.ToHit.GetAbilityBonus(),
			Weapon: actor.ToHit.GetWeaponBonus(),
		},
	};
	// GUIScript.cpp:12193–12198 — a missing/invalid weapon item is reported and the
	// report simply has no `DamageOpcodes` key (the port used to answer `[]`, a
	// different shape for the consumer plus an invisible load failure).
	if (!wi.item) {
		Log(
			LogLevel.WARNING,
			"Actor",
			"{} has a missing or invalid weapon item equipped!",
			actor.getName?.() ?? actor.Name ?? "?",
		);
		return report;
	}
	// GUIScript.cpp:12190–12198 — the tuple of per-damage-opcode dicts. The C++ struct field is
	// `DiceThrown` (Item.cpp:284), but the dict key the scripts read is `NumDice` (`:12176`):
	// `iwd2/GUIREC.py:607–633` prints `dos["NumDice"]`, so a port that published `DiceThrown`
	// here would make every damage row read `undefined` and print `undefined+1d6` (FA-3).
	report.DamageOpcodes = wi.item.getDamageOpcodesDetails(header, actor.services).map((dos) => ({
		TypeName: dos.TypeName,
		NumDice: dos.DiceThrown,
		DiceSides: dos.DiceSides,
		DiceBonus: dos.DiceBonus,
		Chance: dos.Chance,
	}));
	return report; // r1687 W10-ITEM-13
}

/**
 * Per-hit damage range shown in the inventory strip: `min = numDice + bonus`,
 * `max = numDice * diceSides + bonus`, where the bonus folds the header bonus, the
 * launcher and effect bonuses (Actor::GetCombatDetails) plus the strength bonus.
 *
 * r1687 W10-ITEM-14: this helper has **no upstream counterpart** — GUIREC.py never
 * touches `DamageBonus`/`DiceSides`/`NumDice`, so the earlier "the same terms
 * GUIREC.py sums for its Damage line" cite was false. The law is the port's own and
 * is stated here instead of borrowed from a file that does not contain it.
 * @returns {{min: number, max: number}|null}
 */
export function damageRange(report) {
	if (!report?.HitHeaderNumDice && report?.HitHeaderNumDice !== 0) return null;
	// DamageBonus already folds in the header bonus, launcher, effects and proficiency
	// (Actor::GetCombatDetails); strength comes separately via WeaponDamageBonus
	const bonus = report.DamageBonus + report.WeaponStrBonus;
	const n = report.HitHeaderNumDice;
	return { min: n + bonus, max: n * report.HitHeaderDiceSides + bonus };
}
