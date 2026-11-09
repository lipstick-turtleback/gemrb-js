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

import {
	STR_DAMAGE,
	STR_TO_HIT,
	strengthBonus,
	WEAPON_USESTRENGTH_DMG_FLAGS,
	WEAPON_USESTRENGTH_HIT_FLAGS,
} from "./ability-bonuses.js";
import { IF_REALLYDIED, MC_LARGE_CREATURE, STATE_SLEEP, STATE_STILL } from "./constants.js";
import { describeActor } from "./debug-label.js";
import { convertDamageType, DAMAGE_TYPE } from "./dmginfo.js";
import { roll } from "./rng.js";
import { damageActor } from "./spells.js";
import { STAT, STATE } from "./stats.js";

/** Bare-fists fallback when no weapon ITM is equipped (dice, sides, bonus). */
export const FIST = { diceThrown: 1, diceSides: 2, damageBonus: 0, damageType: 1 };

/** Defaults when an actor predates combat stats (synthetic PCs in hosts). */
const DEFAULT_THAC0 = 20;
const DEFAULT_AC = 10;

/**
 * Per-damage-type AC modifier lookup, the modifier-stat half of
 * Actor::GetDefense (Actor.cpp:7219–7242): the switch adds
 * Modified[IE_ACCRUSHINGMOD/ACPIERCINGMOD/ACSLASHINGMOD/ACMISSILEMOD]
 * (:220–223) keyed by ConvertDamageType(weapon header damageType) — the
 * callers pass the converted bits (:7223, :7257; dmginfo.js
 * convertDamageType, Actor.cpp:4729–4782). BG2 collapse of the two
 * switches: crushing/piercing/slashing/missile get their modifier, stun
 * and the rest hit no case. Headers 6/7/8 are the weapon hybrids whose
 * conversion redirects toward the damage bit the *victim* resists least
 * (:4757–4771) — with a resolved dmgInfo the victim's resist slots drive
 * the flip; without one every getResistance reads 0 and only header 7 can
 * fire (slashing 0 > piercing 0 is false, so it stays slashing, same as
 * the pre-resistance behavior). Deviations: weapon-style bonuses
 * (WSB::ACBase, :7243–7256), WEAPON_BYPASS (armor/shield exclusion,
 * :7260–7270) and the invisibility/DEX terms (:7272–7299) are unported.
 */
function defenseModVsDamageType(target, headerDamageType, dmgInfo) {
	const stats = target.stats;
	if (!stats) return 0;
	switch (convertDamageType(headerDamageType, target, dmgInfo)) {
		case DAMAGE_TYPE.CRUSHING:
			return stats.getSignedStat(STAT.ACCRUSHINGMOD); // :7225–7226
		case DAMAGE_TYPE.PIERCING:
			return stats.getSignedStat(STAT.ACPIERCINGMOD); // :7227–7228 DAMAGE_PIERCING
		case DAMAGE_TYPE.SLASHING:
			return stats.getSignedStat(STAT.ACSLASHINGMOD); // :7229–7230
		case DAMAGE_TYPE.MISSILE:
			return stats.getSignedStat(STAT.ACMISSILEMOD); // :7231–7232 DAMAGE_MISSILE
		default:
			return 0; // stun and the rest: no case in the upstream switch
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
 * THAC0 form for the threshold (lower = easier hit), so the same file bonus
 * is SUBTRACTED from the threshold here — while the comparison itself is
 * GemRB's strict `>` (see the hit test below). DamageBonus is additive in
 * both models (LuckyRoll(header->DiceThrown, header->DiceSides, DamageBonus,
 * …), :7557).
 */
/**
 * Shared gate+read for the two Strength rows upstream consults per swing:
 * the THAC0 row of Actor::GetTHAbilityBonus (Actor.cpp:7162–7214, BG2 melee
 * branch; see the call site for the flag law and the dead-in-BG2 DEX/finesse
 * note) and the damage row of Actor::WeaponDamageBonus (Actor.cpp:
 * 7675–7689). The flag sets differ between the two (Item.h:55–58). Reads the
 * wielder's Strength from the StatTable when present, else the plain belt
 * fields — the same belt pattern as `ac`/`numAttacks` above. No tables yet →
 * no bonus.
 * @returns {number} positive table bonus (hit caller subtracts it; damage caller adds)
 */
function abilityRowBonus(attacker, weapon, strMods, flags, column) {
	if (!strMods || (weapon.rechargeFlags & flags) === 0) return 0;
	const str = attacker.stats ? attacker.stats.getBase(STAT.STR) : (attacker.str ?? 0);
	const strx = attacker.stats ? attacker.stats.getBase(STAT.STREXTRA) : (attacker.strExtra ?? 0);
	return strengthBonus(strMods, column, str, strx);
}

/**
 * `target->Immobile() || (IE_STATE_ID & STATE_SLEEP)` — the first branch of
 * PerformAttack's hit evaluation (Actor.cpp:7568). Actor::Immobile
 * (:6662–6678): IE_HELD (ie_stats.h:280) or IE_CASTERHOLD (:294) nonzero,
 * or STATE_ID & STATE_STILL (stunned|frozen|petrified, ie_stats.h:132), or
 * the game's clock is stopped for the target (Game::TimeStoppedFor — the
 * sim models no time-stop, so that limb is permanently false; deviation).
 * Harness actors without a StatTable read as mobile and awake.
 */
export function immobileTarget(target) {
	const stats = target.stats;
	if (!stats) return false;
	if (stats.getStat(STAT.HELD) || stats.getStat(STAT.CASTERHOLD)) return true;
	return !!stats.stateGet(STATE_STILL | STATE_SLEEP);
}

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
	// Actor::GetTHAbilityBonus melee branch (Actor.cpp:7162–7214): only a
	// weapon whose extended-header RechargeFlags carry USESTRENGTH
	// (Item.h:55, copied to WEAPON_USESTRENGTH at Inventory.cpp:1527) or
	// USESTRENGTH_HIT (Item.h:58 → Inventory.cpp:1529) adds the wielder's
	// Strength bonus — `core->GetStrengthBonus(0, IE_STR, IE_STREXTRA)`
	// (:7167–7173, ability-bonuses.js strengthBonus). Daggers/shortswords carry
	// WEAPON_FINESSE via the loader XOR (ITMImporter.cpp:301, item types
	// 0x10/0x13), but its DEX row needs HasFeat(WeaponFinesse) (:7176),
	// which reads IE_FEATS1..3 (:10442–10450) — an IWD2-only CRE field
	// (CREImporter.cpp:1521–1524 is in the IWD2 v3 block) — so the DEX
	// ability row never fires on BG2 data. Fists hit the default branch and
	// get nothing (:7203–7205). Upstream stores it NEGATED for BG2
	// (`ToHit.SetAbilityBonus(-(dexbonus + strbonus))`, :7213), so in the
	// threshold form the positive table value is SUBTRACTED below.
	const ability = abilityRowBonus(
		attacker,
		weapon,
		game?.strMods,
		WEAPON_USESTRENGTH_HIT_FLAGS,
		STR_TO_HIT,
	);
	const thac0 = (attacker.thac0 ?? DEFAULT_THAC0) - (weapon.thac0Bonus ?? 0) - fxToHit - ability;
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
	const defense = ac + defenseModVsDamageType(target, weapon.damageType, game?.dmgInfo);
	// The hit test itself is strict `>` under GemRB's ReverseToHit regime:
	// BG2 sets ReverseToHit true (flag default Actor.cpp:122; GFFlags::
	// REVERSE_TOHIT at :1673), and PerformAttack then evaluates
	// `success = (roll + rollMod) > (ReverseToHit ? tohit : defense)` with
	// rollMod = our `defense` and tohit = the ToHitStats total whose BG2
	// branch negates every bonus into the raw THAC0 base (`ToHit.SetGeneric
	// Bonus(-generic); return ToHit.GetTotal()`, :7089–7091) — so a hit is
	// `d20 + defense > thac0` and a roll landing exactly on the threshold
	// MISSES. The classic `d20 ≥ thac0 − AC` form lets one boundary swing
	// through per check; we follow the upstream strict inequality.
	// The full evaluation is a precedence chain (Actor.cpp:7566–7574):
	// `if (!critical) { if (Immobile() || STATE_SLEEP) success = true;
	// else if (roll == 1) success = false; else threshold }` — the
	// auto-hit limb runs BEFORE the natural-1 limb, so even a nat 1 lands
	// on an immobile or sleeping target. Our `natural` flag stands in for
	// both extreme limbs (nat 20 hits by skipping the threshold limb —
	// criticals are auto-success upstream too), so autoHit must veto both
	// miss branches below, and only then does the threshold limb decide.
	const autoHit = immobileTarget(target);
	if (autoHit && d20 !== 20) {
		mainLogger.combat(
			"Combat",
			"{} auto-hits the defenceless {}",
			describeActor(attacker),
			describeActor(target),
		);
	}
	if (!autoHit && !natural && d20 + defense <= thac0) {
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
	if (!autoHit && natural && d20 === 1) {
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
	// Actor::WeaponDamageBonus (Actor.cpp:7675–7689): a weapon flagged
	// USESTRENGTH or EE's USESTRENGTH_DMG (Item.h:55/57 →
	// WEAPON_USESTRENGTH/WEAPON_USESTRENGTH_DMG at Inventory.cpp:1527/1528 —
	// a DIFFERENT flag pair than the hit gate above) adds the wielder's
	// strmod DAMAGE column (GetStrengthBonus column 1, :7686). The IWD2
	// `third` branch (150 % two-handed / 50 % off-hand, :7679–7684) is
	// unreachable on BG2 (no third edition); deviation. Damage bonuses ADD
	// (unlike the negated THAC0 row above).
	const abilityDamage = abilityRowBonus(
		attacker,
		weapon,
		game?.strMods,
		WEAPON_USESTRENGTH_DMG_FLAGS,
		STR_DAMAGE,
	);
	// MC_LARGE_CREATURE alternative damage dice (Actor.cpp:7551–7555): a
	// header with AltDiceSides swaps its damage dice to AltDiceThrown ×
	// AltDiceSides against targets whose IE_MC_FLAGS (slot 215, seeded at
	// boot, CreImporter.cpp:829) carry MC_LARGE_CREATURE (ie_stats.h:191).
	// Only the weapon's own bonus is exchanged — "make sure not to discard
	// other damage bonuses from above" (:7553 `dmgBon = DamageBonus −
	// hittingheader->DamageBonus + hittingheader->AltDamageBonus`; our
	// accumulated total is damageBonus + abilityDamage, so the swap is
	// abilityDamage + altDamageBonus). NOT unused on BG2 despite the
	// upstream comment: the disc ships 10 such headers (SW1H33/SW1H33C/
	// SW1H51/SW2H10 drow blades, MISC5T/97/9O/9Q, TBAG01, MORSWORD — all
	// 6-sided, MORSWORD 5d6; probe), wielded e.g. by AR0404's SWSHAMAN and
	// AR1203's FIRKRA02. LuckyRoll (Actor.cpp:10866–10912) adds per-die
	// IE_LUCK clamping we do not model (luck rides saves only — deviation);
	// its zero-dice path `dice < 1 → max(add, 1)` (LuckyRoll :10873–10875,
	// the 0d6 drow weapons) matches our roll() bonus passthrough + the same
	// :7558 floor. GemRB rolls the damage dice BEFORE the hit chain
	// (:7548–7558 precedes :7561, consuming RNG even on a miss); we roll
	// only after the swing lands — RNG-stream divergence, no observable
	// difference without upstream's shared stream.
	const mcLarge = (target.stats?.getStat(STAT.MC_FLAGS) ?? 0) & MC_LARGE_CREATURE;
	const alt = weapon.altDiceSides && mcLarge;
	const dmgDice = alt
		? {
				thrown: weapon.altDiceThrown ?? 0,
				sides: weapon.altDiceSides,
				bonus: abilityDamage + (weapon.altDamageBonus ?? 0),
			}
		: {
				thrown: weapon.diceThrown,
				sides: weapon.diceSides,
				bonus: (weapon.damageBonus ?? 0) + abilityDamage,
			};
	const damage = Math.max(1, roll(rng, dmgDice.thrown, dmgDice.sides, dmgDice.bonus));
	mainLogger.combat(
		"Combat",
		"{} hits {}: d20={} vs THAC0 {} (AC {}), dmg roll {}d{}+{}",
		describeActor(attacker),
		describeActor(target),
		d20,
		thac0,
		defense,
		dmgDice.thrown,
		dmgDice.sides,
		dmgDice.bonus,
	);
	// The landed swing rides the same op-3 damage effect the spells use —
	// PerformAttack builds `CreateEffect(fx_damage, damage,
	// ConvertDamageType(weaponType) << 16)` (Actor.cpp:9888;
	// Item::GetDamageOpcodesDetails, Item.cpp:257–261, splits the bits back
	// out), so the hit check and the damage write agree on the damage bits,
	// and the dmginfo resistance reduction happens inside Actor::Damage.
	// This replaces round 40's direct-HP deviation: damageActor is again
	// the sim's only HP write on the damage path (die() rides with it).
	const damageType = convertDamageType(weapon.damageType ?? 1, target, game?.dmgInfo);
	const dealt = damageActor(target, damage, damageType, attacker, 0, game);
	// `dealt` can be ≤ 0: ≥ 100 % resistance to the weapon's damage bit
	// absorbs the blow outright (and > 100 % reverses it into a heal,
	// HealOn100Plus) — the swing connected, yet nothing was lost.
	const hpAfter = target.hp ?? 0;
	if (hpAfter <= 0) {
		game?.onCombatEvent?.({ kind: "kill", attacker, target, damage: dealt });
	} else {
		game?.onCombatEvent?.({ kind: "hit", attacker, target, damage: dealt });
	}
	return { damage: dealt, weapon };
}

/**
 * GemRB Actor::InitRound's swing count for this round (Actor.cpp:6814–6849).
 * IE_NUMBEROFATTACKS holds APR in the doubled encoding the CRE importer
 * folds the raw byte into (`byte * 2; > 10 → −11` —
 * CREImporter.cpp:1302–1305; seeded at area boot), and InitRound toggles a
 * per-actor `secondround` flag every combat round (Actor::secondround,
 * flipped at :6817) before computing
 * `attackcount = (apr + (secondround ? 1 : 0)) >> 1` (:6826–6833). Odd
 * values therefore alternate 1/2 (byte 7 → 3 → rounds of 1, 2, 1, 2 …),
 * which is how half- and x.5-APR creatures attack; even values swing
 * steadily. The minimum of 1 applies only to creatures whose base APR is
 * non-zero — "some creatures, like the rats in Candlekeep, have 0 APR and
 * still must attack" is the upstream exemption comment inverted,
 * :6835–6838: a true 0-APR creature gets zero swings.
 *
 * The toggle is a mutation of `attacker.secondRound` exactly like GemRB's
 * member flip: the first pass counts as the "second round" (a fresh Actor's
 * flag starts false and the first InitRound flips it to true, so its first
 * round gets the +1). GetNumberOfAttacks also adds monk-fist and dual-wield
 * bonuses (:6689–6712) — unported. Haste is NOT added here: it lands in the
 * APR slot itself during the recompute pass (applyHasteApr, round 51), so
 * we still just read the stat.
 *
 * @param {object} attacker actor with `stats` (StatTable) or a plain
 *   `numAttacks` field already holding the doubled encoding
 * @returns {number} swings for this round (may be 0)
 */
export function attacksPerRound(attacker) {
	const secondRound = !(attacker.secondRound ?? false);
	attacker.secondRound = secondRound;
	// Stat slot first (STAT.APR ≡ IE_NUMBEROFATTACKS), field as fallback;
	// boot writes both to the same folded value. An actor with a StatTable
	// but no seeded APR must not degrade to a 0-APR rat, hence `if (seeded)`
	// — a deliberate safety net over the raw GetStat read, since our chargen
	// PCs and test mobs carry no BaseStats import.
	let apr = attacker.numAttacks ?? 1;
	if (attacker.stats) {
		const seeded = attacker.stats.getSignedStat(STAT.APR);
		if (seeded) apr = seeded;
	}
	let attackcount = apr + (secondRound ? 1 : 0);
	attackcount >>= 1;
	if (attackcount < 1 && apr !== 0) attackcount = 1;
	return attackcount;
}

/**
 * The haste block of Actor::RefreshEffects (Actor.cpp:2837–2855) — run by
 * the per-tick recompute pass (map.js `refreshActorEffects`) after ALL
 * other modifiers have re-applied onto the clean base ("this must be done
 * after ALL other modifiers, including skill effects in RefreshPCStats()
 * above", :2838; our sim has no RefreshPCStats, and the fx queue is the
 * only other APR modifier). Upstream reads the doubled APR encoding back
 * from Modified (:2840), swaps it per the haste flavor rank in
 * IE_IMPROVEDHASTE (signed, :2841–2853), and writes the result DIRECTLY to
 * Modified (:2854), bypassing the max-table clamp — "possibly exceeding the
 * limit of 5" (:2837), which the slot-8 max of 10 would clip, hence
 * `setModifiedRaw`. All three ranks work on the DOUBLED encoding:
 * improved doubles it; normal haste adds +1 to an odd (x.5) APR and +2 to
 * an even (whole) one, i.e. always lands on an even number at least 2
 * higher — `apr += 2 - apr % 2`, upstream's "// +1, round down" comment is
 * sloppy; the weak speed-only flavor (Parameter2=2, rank −1) only rounds an
 * odd APR up, costing a whole-number-APR creature nothing. The rank −2
 * default ("not hasted via the opcode") leaves APR untouched even when the
 * HASTED bit is set by something else.
 *
 * @param {import("./stats.js").StatTable} stats
 */
export function applyHasteApr(stats) {
	if (!(stats.getStat(STAT.STATE_ID) & STATE.HASTED)) return; // :2839
	const apr = stats.getStat(STAT.APR); // :2840
	switch (
		stats.getSignedStat(STAT.IMPROVEDHASTE) // :2841 (signed)
	) {
		case 1: // improved: x2 (:2842–2844)
			stats.setModifiedRaw(STAT.APR, apr + apr);
			break;
		case 0: // normal: to the next even above (:2845–2847)
			stats.setModifiedRaw(STAT.APR, apr + 2 - (apr % 2));
			break;
		case -1: // speed-only weak flavor: odd rounds up (:2848–2850)
			if (apr % 2) stats.setModifiedRaw(STAT.APR, apr + 1);
			break;
		default: // -2 and anything else: untouched (:2851–2852)
			break;
	}
}

/**
 * One combat round's worth of swings per GemRB's InitRound math (see
 * attacksPerRound): CRE APR @0x53 folded to the doubled encoding decides
 * how many times the weapon hits this round. Pacing is the caller's job —
 * beginAttack gates passes on a nextAttackTick deadline so one pass lands
 * per 6 s round (GemRB's combat round, 60 sim ticks at 10 Hz), exactly like
 * CombatRound firing all of a round's attacks at once.
 */
export function attackPass({ game, attacker, target }) {
	const total = { hits: 0, damage: 0, swings: 0 };
	const swings = attacksPerRound(attacker);
	total.swings = swings;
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
