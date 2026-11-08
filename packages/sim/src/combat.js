// Melee combat resolution. GemRB's Actor::CombatRound (Combat.cpp) rolls one
// THAC0 attack per attack-per-round per pass and applies the weapon ability's
// damage dice; this is the same math condensed into attackPass(), invoked from
// the AttackOneRound/AttackReevaluate actions (script-actions.js beginAttack).
//
//   hit:  d20 >= attacker.thac0 - defense            (natural 20 hits, 1 misses)
//   defense: target's AC total plus the per-damage-type AC modifier for the
//         weapon's damage type (Actor::GetDefense, Actor.cpp:7219–7300)
//   dmg:  roll(diceThrown, diceSides, damageBonus) from the held ITM's melee
//         extended header, falling back to bare fists (1d2) like GemRB's
//         fist-item fallback (Actor.cpp:7125–7133).
//
// The dice come from the world RNG (createRng/roll, rng.js) — never
// Math.random, so replays stay deterministic.
//
// `game.onCombatEvent?.({kind, attacker, target, ...})` is an optional
// host-projection seam (same pattern as onDisplayString): the sim only emits
// model facts — "miss" | "hit" | "kill" with damage — the host decides how
// and whether to show them (the web host narrates them into the game log).
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { mainLogger } from "@grb/core";

import { IF_REALLYDIED } from "./constants.js";
import { describeActor } from "./debug-label.js";
import { roll } from "./rng.js";
import { STAT } from "./stats.js";

/** Bare-fists fallback when no weapon ITM is equipped (dice, sides, bonus). */
export const FIST = { diceThrown: 1, diceSides: 2, damageBonus: 0, damageType: 1 };

/** Defaults when an actor predates combat stats (synthetic PCs in hosts). */
const DEFAULT_THAC0 = 20;
const DEFAULT_AC = 10;

/**
 * Per-damage-type AC modifier lookup, the modifier-stat half of
 * Actor::GetDefense (Actor.cpp:7219–7242): the switch adds
 * Modified[IE_ACCRUSHINGMOD/ACPIERCINGMOD/ACSLASHINGMOD/ACMISSILEMOD]
 * (:220–223) keyed by ConvertDamageType(weapon header damageType)
 * (Actor.cpp:4729–4779). BG2 (non-`third`) collapse of the two switches:
 * 1→piercing, 3→slashing, 4→missile, 0/2/default→crushing; stun (5) and
 * crushing-missile (9) contribute nothing (no GetDefense case / IWD2-only).
 * Deviations: the resistance-driven headers 6/7/8 take their *initial*
 * conversion (crushing/slashing/crushing — getResistance yields 0 for
 * everyone because resistances are unported, which is exactly the
 * `getResistance(A) > getResistance(B)` false branch); weapon-style bonuses
 * (WSB::ACBase, :7243–7256), WEAPON_BYPASS (armor/shield exclusion,
 * :7260–7270) and the invisibility/DEX terms (:7272–7299) are unported.
 */
function defenseModVsDamageType(target, headerDamageType) {
	const stats = target.stats;
	if (!stats) return 0;
	switch (headerDamageType) {
		case 1:
			return stats.getSignedStat(STAT.ACPIERCINGMOD); // :7227–7228 DAMAGE_PIERCING
		case 3:
		case 7:
			// :7229–7230 DAMAGE_SLASHING; header 7's resistance flip is
			// unported, so it keeps its initial slashing conversion.
			return stats.getSignedStat(STAT.ACSLASHINGMOD);
		case 4:
			return stats.getSignedStat(STAT.ACMISSILEMOD); // :7231–7232 DAMAGE_MISSILE
		case 5:
		case 9:
			return 0; // stun: no case in the switch; crush-missile: IWD2-only
		default:
			return stats.getSignedStat(STAT.ACCRUSHINGMOD); // :7225–7226 DAMAGE_CRUSHING
	}
}

/**
 * Die() — GemRB's death effect: HP 0 plus REALLYDIED, which stops scripts
 * (Scriptable.cpp:199, via the Scriptable dead getter) and clears the
 * movement engine's target. The corpse stays in the map like GemRB's until
 * area unload.
 *
 * @param {any} target
 */
export function die(target) {
	target.hp = 0;
	target.internalFlags = (target.internalFlags ?? 0) | IF_REALLYDIED;
	target.movable?.stop();
	target.currentTarget = null;
	target.inCombat = false;
	mainLogger.combat("Actor", "{} died", describeActor(target));
}

/**
 * One THAC0 swing plus damage roll. Returns null on a miss.
 * The weapon part is the ITM's melee extended header (first header with
 * Location=ITEM_LOC_WEAPON && AttackType=ITEM_AT_MELEE,
 * Item::GetWeaponHeaderNumber, Item.cpp:119–138), mounted by the host/sim
 * boot as actor.weapon; null falls back to FIST, mirroring GemRB's
 * fist-item fallback when the header lookup fails (Actor.cpp:7125–7133).
 * Bonus sign: GemRB keeps to-hit as a summed bonus — the file's
 * `THAC0Bonus` (positive on the disc for a "+N" weapon) goes into
 * ToHit.SetWeaponBonus (:6994–6996, launcher bonus deferred) and the check
 * is `roll + tohit > defense` in PerformAttack (:7574). We keep the classic
 * THAC0 form (lower threshold = easier hit), so the same file bonus is
 * SUBTRACTED from the threshold here. DamageBonus is additive in both
 * models (LuckyRoll(header->DiceThrown, header->DiceSides, DamageBonus,
 * …), :7557).
 */
export function attackRoll({ game, attacker, target }) {
	if (target.dead || (target.hp ?? 0) <= 0) return null;
	const weapon = attacker.weapon ?? FIST;
	const rng = game.rng;
	const d20 = 1 + Math.floor(rng() * 20);
	const natural = d20 === 20 || d20 === 1; // GemRB CombatRound.cpp overrides
	// ToHitStats::GetTotal is base + weapon + fx + … (CombatInfo.cpp — the
	// dump lists "Base: Generic: Effect: Weapon: …", :317–319), and the hit
	// check sums them (`roll + tohit > defense`, PerformAttack :7574). We
	// keep the classic THAC0 form (threshold = harder), so each bonus is
	// SUBTRACTED here — same sign law as the weapon bonus above. STAT.TOHIT
	// carries the fx/generic bonus stack (op 54 ToHitModifier;
	// FXOpcodes.cpp:2551–2579).
	const fxToHit = attacker.stats ? attacker.stats.getSignedStat(STAT.TOHIT) : 0;
	const thac0 = (attacker.thac0 ?? DEFAULT_THAC0) - (weapon.thac0Bonus ?? 0) - fxToHit;
	// Effective AC: GemRB's hit check reads the ArmorClass line, which is
	// signed int totals — `int total`/`int natural` (CombatInfo.h:44–45,
	// HandleFxBonus takes `int`, :42) recomputed by ArmorClass::RefreshTotal
	// every pass (CombatInfo.cpp:88–94; the header note: AC-mod stats were
	// "Modified[IE_ARMORCLASS] only" before). Our single StatTable stores
	// those signed values in an ieDword-wrapped slot, so the read reinterprets
	// to two's complement — negative AC (ordinary AD&D) arrives as the signed
	// number getSignedStat guarantees. Actors without stats (plain sim mobs)
	// fall back to the raw field; DEFAULT_AC is the unarmored stand-in.
	const ac = target.stats ? target.stats.getSignedStat(STAT.AC) : (target.ac ?? DEFAULT_AC);
	// Actor::GetDefense (Actor.cpp:7219–7300): the hit check does not ask the
	// armor for one number — it adds the weapon's per-damage-type AC modifier
	// (spells.js opcode 0 damage-type bits, :1022–1033) to the AC total, then
	// compares `roll + rollMod > defense` (:7574). We keep the THAC0 form, so
	// the whole defense lands on the right-hand side of the threshold.
	const defense = ac + defenseModVsDamageType(target, weapon.damageType);
	if (!natural && d20 < thac0 - defense) {
		mainLogger.combat(
			"Combat",
			"{} swings at {}: d20={} vs THAC0 {} (AC {}), miss",
			describeActor(attacker),
			describeActor(target),
			d20,
			thac0,
			defense,
		);
		game?.onCombatEvent?.({ kind: "miss", attacker, target });
		return null;
	}
	if (natural && d20 === 1) {
		mainLogger.combat(
			"Combat",
			"{} critical miss (nat 1) on {}",
			describeActor(attacker),
			describeActor(target),
		);
		game?.onCombatEvent?.({ kind: "miss", attacker, target, critical: true });
		return null;
	}
	// GemRB floors a landed hit at 1 damage ("bad luck, effects and/or profs
	// on lowlevel chars", Actor.cpp:7559) — a cursed weapon's negative bonus
	// never turns a successful swing into a scratch.
	const damage = Math.max(
		1,
		roll(rng, weapon.diceThrown, weapon.diceSides, weapon.damageBonus ?? 0),
	);
	const hpBefore = target.hp ?? 0;
	target.hp = Math.max(0, hpBefore - damage);
	mainLogger.combat(
		"Combat",
		"{} hits {}: d20={} vs THAC0 {} (AC {}), {} damage ({}d{}+{}) — HP {} → {}",
		describeActor(attacker),
		describeActor(target),
		d20,
		thac0,
		defense,
		damage,
		weapon.diceThrown,
		weapon.diceSides,
		weapon.damageBonus ?? 0,
		hpBefore,
		target.hp,
	);
	if (target.hp <= 0) {
		die(target);
		game?.onCombatEvent?.({ kind: "kill", attacker, target, damage });
	} else {
		game?.onCombatEvent?.({ kind: "hit", attacker, target, damage });
	}
	return { damage, weapon };
}

/**
 * One combat round's worth of swings: numAttacks (CRE @0x53, GemRB
 * GetNumberAttacksPerRound) hits at the weapon. Pacing is the caller's job —
 * beginAttack gates passes on a nextAttackTick deadline so one pass lands
 * per 6 s round (GemRB's combat round, 60 sim ticks at 10 Hz), exactly like
 * CombatRound firing all of a round's attacks at once.
 */
export function attackPass({ game, attacker, target }) {
	const total = { hits: 0, damage: 0 };
	const swings = Math.max(1, attacker.numAttacks ?? 1);
	for (let i = 0; i < swings; i++) {
		if (target.dead || (target.hp ?? 0) <= 0) break;
		const res = attackRoll({ game, attacker, target });
		if (res) {
			total.hits++;
			total.damage += res.damage;
		}
	}
	return total;
}
