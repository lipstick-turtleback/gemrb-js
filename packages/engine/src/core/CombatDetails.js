// GemRB.GetCombatDetails (GUIScript.cpp:12089–12179): the weapon/AC/to-hit breakdown the record and
// inventory windows display. The engine already computes everything (Actor.getCombatDetails,
// ArmorClass, ToHitStats); this assembles the same report dict for the host UI.
// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: plugins/GUIScript/GUIScript.cpp:12089–12179 (GemRB.GetCombatDetails) — the
// record/inventory weapon, AC and to-hit report.

import { IE } from "../includes/ie_stats.js";

/**
 * @param {object} actor
 * @param {0|1} leftOrRight main hand / off hand
 * @returns {object} {} when dead or no usable hitting header; otherwise the report
 */
export function getCombatDetailsReport(actor, leftOrRight = 0) {
	const hand = leftOrRight & 1;
	const wi = actor.weaponInfo[hand && actor.isDualWielding() ? 1 : 0];
	if (actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return {}; // equipment was dropped
	const cd = actor.getCombatDetails(20, hand, 0, 0, 0, 0, null);
	if (!cd.ok) return {};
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
		DamageOpcodes: wi.item ? wi.item.getDamageOpcodesDetails(header, actor.services) : [],
	};
	return report;
}

/**
 * Per-hit damage range shown in the inventory strip: weapon dice + header bonus + the damage bonuses
 * (strength, proficiency, effects). The same terms GUIREC.py sums for its "Damage" line.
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
