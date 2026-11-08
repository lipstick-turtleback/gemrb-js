// Melee combat resolution. GemRB's Actor::CombatRound (Combat.cpp) rolls one
// THAC0 attack per attack-per-round per pass and applies the weapon ability's
// damage dice; this is the same math condensed into attackPass(), invoked from
// the AttackOneRound/AttackReevaluate actions (script-actions.js beginAttack).
//
//   hit:  d20 >= attacker.thac0 - target.ac        (natural 20 hits, 1 misses)
//   dmg:  roll(diceThrown, diceSides, damageBonus) from the held ITM's first
//         ability, falling back to bare fists (1d2) like GemRB's unarmed
//         monster ability (MONSTABIL/1HAND).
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
 * is `roll + tohit > defense` in PerformAttack (:7553). We keep the classic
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
	const thac0 = (attacker.thac0 ?? DEFAULT_THAC0) - (weapon.thac0Bonus ?? 0);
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
	if (!natural && d20 < thac0 - ac) {
		mainLogger.combat(
			"Combat",
			"{} swings at {}: d20={} vs THAC0 {} (AC {}), miss",
			describeActor(attacker),
			describeActor(target),
			d20,
			thac0,
			ac,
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
		ac,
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
