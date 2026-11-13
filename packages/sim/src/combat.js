// Melee combat resolution. GemRB's Actor::CombatRound (Combat.cpp) rolls one
// THAC0 attack per attack-per-round per pass and applies the weapon ability's
// damage dice; this is the same math condensed into attackPass(), invoked from
// the AttackOneRound/AttackReevaluate actions (script-actions.js beginAttack).
//
//   hit:  d20 >= attacker.thac0 - defense            (natural 20 hits, 1 misses)
//   defense: target's AC total plus the per-damage-type AC modifier for the
//         weapon's damage type (Actor::GetDefense, Actor.cpp:7219–7300)
//   dmg:  luckyRoll(diceThrown, diceSides, damageBonus, LR_DAMAGELUCK) from
//         the held ITM's melee extended header, falling back to bare fists
//         (1d2) like GemRB's fist-item fallback (Actor.cpp:7125–7133).
//
// The dice come from the world RNG (createRng, rng.js) via luckyRoll — never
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
	DEX_AC_COLUMN,
	dexterityBonus,
	STR_DAMAGE,
	STR_TO_HIT,
	strengthBonus,
	WEAPON_USESTRENGTH_DMG_FLAGS,
	WEAPON_USESTRENGTH_HIT_FLAGS,
} from "./ability-bonuses.js";
import {
	IF_JUSTDIED,
	IF_REALLYDIED,
	MC_LARGE_CREATURE,
	STATE_INVIS2,
	STATE_INVISIBLE,
	STATE_SLEEP,
	TYPE,
} from "./constants.js";
import { describeActor } from "./debug-label.js";
import { convertDamageType, DAMAGE_TYPE } from "./dmginfo.js";
import { FX_DURATION } from "./effects.js";
import { FEAT, hasFeat } from "./feats.js";
import { teleportActor } from "./movable.js";
import { circleSize2Radius, damageActor, personalDistancePx } from "./spells.js";
import { isImmobile, STAT, STATE } from "./stats.js";

/** Bare-fists fallback when no weapon ITM is equipped (dice, sides, bonus). */
export const FIST = { diceThrown: 1, diceSides: 2, damageBonus: 0, damageType: 1 };

/** Inventory item-flag bits (Inventory.h:88-97) — the ITM general flags shifted
 * <<8 (Interface.cpp:3336). Used by Protection:Weapons (op 120) mask/value. */
export const IE_INV_ITEM = Object.freeze({
	TWOHANDED: 0x200, // :89
	CURSED: 0x1000, // :92
	MAGICAL: 0x4000, // :94
	SILVER: 0x10000, // :96
	COLDIRON: 0x20000, // :97
});

/**
 * EffectQueue::WeaponImmunity (EffectQueue.cpp:1988) — Protection:Weapons (op 120).
 * For each live op-120 record: magic=Parameter1 (enchantment threshold),
 * mask=Parameter3, value=Parameter4. The weapon is blocked when the enchantment
 * passes the threshold (magic==0 blocks only enchantment 0; magic>0 blocks
 * enchantment<=magic) AND (itemflags & mask)==value. The caller passes the
 * adjusted enchantment (Actor.cpp:9621); the sim uses the base weapon enchantment
 * (AdjustEnchantment's enchantment-vs-creature/bonus effects are unported).
 * @returns {boolean} true when the target is immune to this weapon
 */
export function weaponImmunity(target, enchantment, itemflags) {
	const queue = target?.fxqueue;
	if (!queue) return false;
	for (const fx of queue.effects) {
		if (fx.opcode !== 120) continue;
		if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue;
		const magic = fx.parameter1 | 0;
		const mask = fx.parameter3 ?? 0;
		const value = fx.parameter4 ?? 0;
		if (magic === 0 && enchantment) continue; // :1997 only non-magical
		if (magic > 0 && enchantment > magic) continue; // :1999 too enchanted
		if ((itemflags & mask) !== value) continue; // :2003 material mismatch
		return true;
	}
	return false;
}

/** Defaults when an actor predates combat stats (synthetic PCs in hosts). */
const DEFAULT_THAC0 = 20;
const DEFAULT_AC = 10;

/** LuckyRoll flag bits (Actor.h:44–47). */
export const LR_CRITICAL = 1; // Actor.h:44
export const LR_DAMAGELUCK = 2; // Actor.h:45
export const LR_NEGATIVE = 4; // Actor.h:46

/**
 * Attack-roll die size: GemRB reads MISCRULE.2DA `ATTACK_ROLL_DICE_SIDES`
 * once (`static int attackRollDiceSides = gamedata->GetMiscRule(...)`
 * Actor.cpp:7355; GameData.cpp:995–1000). The table is a GemRB shared
 * unhardcoded file (gemrb/unhardcoded/shared/miscrule.2da:9, value 20)
 * already vendored into `UNHARDCODED_SHARED` (core
 * data/unhardcoded/shared.js), so the literal mirrors the table.
 */
export const ATTACK_ROLL_DICE_SIDES = 20; // miscrule.2da:9

/**
 * `Core::Feet2Pixels` (Core.cpp:175–181): the BG2 iso grid is 16 px/foot
 * horizontal, 12 vertical; the "radius" at an angle is the ellipse radius
 * `sqrt(1 / (cos²/16² + sin²/12²))` times the feet count. Angle is standard
 * math atan2(dy, dx) — dx horizontal, dy vertical, same axes the See
 * trigger's ellipse law uses (`dx/16² + dy/12² ≤ feet²`).
 */
export function feetToPixels(feet, angle) {
	const cos2 = (Math.cos(angle) / 16) ** 2;
	const sin2 = (Math.sin(angle) / 12) ** 2;
	return Math.sqrt(1 / (cos2 + sin2)) * feet;
}

/**
 * `Actor::GetWeaponRange` (Actor.cpp:7670–7672) — `std::min(
 * weaponInfo[hand].range, GetVisualRange())`. WeaponInfo.range is the
 * equipped weapon header's `Range` **plus 1** (melee: the selected hitting
 * header, Inventory.cpp:1515; ranged: the launcher's header 0, "the
 * projectile has no effect on it", Inventory.cpp:1483). Bare fists are a
 * real ITM (`gamedata->GetFist`, GemRB) whose BG2 Range is 0 → 1 foot.
 * GetVisualRange (Scriptable.cpp:1644–1652) reads IE_VISUALRANGE in feet —
 * CRE import seeds 28 (`VOODOO_VISUAL_RANGE`, CREImporter.cpp:827).
 * @param {object} actor
 * @returns {number} attack reach in feet
 */
export function getWeaponRange(actor) {
	const range = (actor.weapon?.range ?? 0) + 1; // fist fallback: 0 + 1
	const visual = actor.stats?.getStat?.(STAT.VISUALRANGE) ?? 28;
	return Math.min(range, visual);
}

/** Ranged ammunition consumption (Inventory.cpp ammo slot): decrement the
 * equipped arrow/bolt/bullet stack on a shot; an empty stack is removed.
 * Deviation: the sim picks the first ammo stack in the pack rather than a
 * dedicated selected-quiver slot. Returns false when out of ammo (→ melee). */
export function consumeAmmo(actor) {
	const items = actor.inv?.items;
	if (!items) return false;
	const i = items.findIndex(
		(it) => /^(AROW|BULL|BOLT)/i.test(it.resref ?? "") && (it.usages?.[0] ?? 0) > 0,
	);
	if (i < 0) return false;
	const stack = items[i];
	stack.usages[0] -= 1;
	if (stack.usages[0] <= 0) items.splice(i, 1);
	return true;
}

/**
 * Project an ITM melee extended header onto the sim's `actor.weapon` shape.
 * One source for both writers — the CRE boot path (`area-boot.js`
 * `loadWeapon`, slot 9) and the web equip path (`main.js`
 * `syncEquippedWeapon`). Duplicating this list is what audit P09 caught:
 * the player projection dropped `range` (attack reach), `rechargeFlags`
 * (STR ability rows) and the `altDice*` triplet (MC_LARGE_CREATURE damage),
 * so an equipped weapon swung like a fist at range and lost its STR bonus.
 * @param {object|null|undefined} header findWeaponExtHeader result
 * @param {string} resRef
 * @returns {object|null} null when the header has no dice (fists)
 */
export function weaponInfoFromHeader(header, resRef, itm) {
	if (!header?.diceSides) return null;
	return {
		resRef, // creature-info.js shows `weapon?.resRef || "fists"`
		diceThrown: header.diceThrown,
		diceSides: header.diceSides,
		damageBonus: header.damageBonus,
		damageType: header.damageType,
		thac0Bonus: header.thac0Bonus,
		// Extended-header Range (ITMImporter.cpp, offset 0x0e):
		// WeaponInfo.range = header->Range + 1 (Inventory.cpp:1515),
		// clamped by GetVisualRange in Actor::GetWeaponRange
		// (Actor.cpp:7670–7672) — the Attack walk-or-swing limb.
		range: header.range,
		// AltDice triplet (Item.h:121/132/134, read in the same extended
		// header pass — ITMImporter.cpp:271/285/287): consumed by attackRoll
		// when the target carries MC_LARGE_CREATURE (Actor.cpp:7551–7555).
		altDiceSides: header.altDiceSides,
		altDiceThrown: header.altDiceThrown,
		altDamageBonus: header.altDamageBonus,
		// RechargeFlags gates the STR ability bonus on the hit check:
		// bit 1 USESTRENGTH / bit 8 USESTRENGTH_HIT (Item.h:55/58;
		// Inventory.cpp:1527/1529; Actor.cpp:7166–7172). The loader's
		// dagger/shortsword finesse XOR (ITMImporter.cpp:301, bit 16)
		// is deliberately ignored — dead in BG2, ability-bonuses.js.
		rechargeFlags: header.rechargeFlags,
		// Weapon enchantment + inventory item flags (round 252, Protection:Weapons
		// op 120 prerequisite). wi.enchantment = item->Enchantment
		// (Inventory.cpp:1506); wi.itemflags = weapon->Flags (Inventory.cpp:1444),
		// the ITM general flags shifted <<8 into the IE_INV_ITEM_* space
		// (Interface.cpp:3336, BG2 no-MAGICBIT branch).
		enchantment: itm?.enchantment ?? 0,
		itemflags: (itm?.flags ?? 0) << 8,
	};
}

/** WithinRange (Core.cpp:201–204): apply Feet2Pixels on the BG2 axes. */
export function withinRangeFeet(a, b, feet) {
	const dx = (b.x ?? 0) - (a.x ?? 0);
	const dy = (b.y ?? 0) - (a.y ?? 0);
	return (dx * dx) / 256 + (dy * dy) / 144 <= feet * feet;
}

/**
 * `Core::WithinPersonalRange` (Core.cpp:213–217): PersonalDistance between
 * the actors ≤ Feet2Pixels(distance, angle).
 */
export function withinPersonalRangeFeet(a, b, feet) {
	const angle = Math.atan2((b.y ?? 0) - (a.y ?? 0), (b.x ?? 0) - (a.x ?? 0));
	return personalDistancePx(a, b) <= feetToPixels(feet, angle);
}

/**
 * The Scriptable overload `MoveNearerTo(Scriptable*, target, distance)`
 * (GSUtils.cpp:1606–1643) walks "within `distance` px of the target's
 * position" **plus** a PersonalDistance compensation: `distance +=
 * mover->CircleSize2Radius() * 3` and, for actors, `+=
 * target->CircleSize2Radius() * 3` — "lower DistanceFactor" (3, not the
 * PersonalDistance 4). The returned px count is our `walkTo` goalDistance.
 */
export function nearerGoalPx(distance, mover, target) {
	// GSUtils.cpp:1638–1641: the mover term applies unconditionally (every
	// caller's mover is an Actor); the target term only for ST_ACTOR —
	// doors/containers carry no circle (round 69).
	return (
		distance +
		3 * circleSize2Radius(mover) +
		(target.type === TYPE.ACTOR ? 3 * circleSize2Radius(target) : 0)
	);
}

/**
 * `Actor::LuckyRoll` — full port (Actor.cpp:10866–10919). Every luck-aware
 * roll in actor-land goes through here: the hit d20 with LR_CRITICAL
 * (:7530), weapon damage dice with LR_DAMAGELUCK (:7555/:7557), sneak-attack
 * dice with an opponent (unported), and bare calls that get the
 * declaration default LR_CRITICAL (`Actor.h:1035`) — mirror-image (:4349)
 * and concealment (:7514). LR_NEGATIVE runs the spell-resistance roll
 * (:7462) and the FXOpcodes dispel (:4902), Maze (:6075) and trap-lay
 * counter-luck (:7086) checks — all unported consumers; explicit
 * flags-0 callers: bash lock (Highlightable.cpp:149) and the dstable
 * skill roll (FXOpcodes.cpp:4864). Saving throws do NOT use it — they
 * roll raw `RAND` and add IE_LUCK separately (Actor.cpp:3238, :3288;
 * specs/saving-throws.md).
 *
 * The law, verbatim:
 * - `luck = (signed) GetSafeStat(IE_LUCK)`; `+= GetSafeStat(IE_DAMAGELUCK)`
 *   only under LR_DAMAGELUCK; `-=` the opponent's IE_LUCK when an opponent
 *   was passed (weapon damage calls pass none — :7555/:7557 — only the
 *   sneak-attack callers do); negate under LR_NEGATIVE.
 * - `dice < 1 || size < 1` short-circuits WITHOUT consuming any RNG:
 *   `return add + luck > 1 ? add + luck : 1` — this is why the nine 0d6
 *   drow MC-alt headers need no floor hack (round 50).
 * - Per die: `roll = RAND(1, size)` (RNG.h:63–88, inclusive uniform),
 *   `misses++` when the RAW die showed 1, `hits++` when it showed the raw
 *   size — counted BEFORE luck — then `roll += luck` clamped per die to
 *   [1, size], and the clamped value feeds the total. A d20 rolled 15 with
 *   luck +10 therefore contributes 20, and a die rolled 3 with luck −10
 *   contributes exactly 1.
 * - LR_CRITICAL early-outs: `dice == misses` → 1 (a natural 1 stays a
 *   natural 1 however much luck you have), `dice == hits` → size × dice
 *   (a natural 20 stays 20, even through −100 luck). Both predate the
 *   clamp and win over everything below.
 * - The "overbearing luck" hack (`:10912–10917`): under LR_CRITICAL,
 *   `result + add >= size * dice` → return `size * dice - 1` — luck can
 *   never manufacture a natural 20 (raw 15 + luck 10 clamps to 20, then
 *   falls back to 19: still a plain hit, not a critical).
 *
 * Deviations:
 * - GetSafeStat returns PrevStats when set (Actor.cpp:451–458), i.e. the
 *   luck of the PREVIOUS effects refresh; the sim reads Modified directly
 *   (PrevStats is a snapshot that converges every tick).
 * - Upstream asserts `this != opponent` (:10868); omitted — passing
 *   yourself just nets the luck out, which the formula computes anyway.
 * - Luck sources: a StatTable actor's IE_LUCK slot (CRE byte, round 46);
 *   a plain-object actor model without stats carries its luck in the
 *   thieving block (`.thieving.luck`) exactly where thieving.js's
 *   `thievingOf` reads it.
 *
 * @param {object} opts
 * @param {() => number} opts.rng world RNG stream (one draw per die)
 * @param {object|null} opts.roller the `this` actor (reads its luck; null = 0)
 * @param {number} opts.dice number of dice (short-circuits below 1)
 * @param {number} opts.sides die face count (short-circuits below 1)
 * @param {number} [opts.add] constant added once to the total
 * @param {number} [opts.flags] LR_CRITICAL | LR_DAMAGELUCK | LR_NEGATIVE
 * @param {object|null} [opts.opponent] actor whose luck is SUBTRACTED
 */
export function luckyRoll({ rng, roller, dice, sides, add = 0, flags = 0, opponent = null }) {
	// GetSafeStat(IE_LUCK): the StatTable slot on engine actors, the sim's
	// plain-object actor model's `.thieving.luck` on synthetic ones (the
	// same field thievingOf exposes — thieving.js used to hand it to the
	// stub as an explicit argument; upstream never takes one, :10872).
	const luckOf = (actor) =>
		actor?.stats ? actor.stats.getSignedStat(STAT.LUCK) : (actor?.thieving?.luck ?? 0);
	let luck = luckOf(roller);
	if (flags & LR_DAMAGELUCK)
		luck += roller?.stats ? roller.stats.getSignedStat(STAT.DAMAGELUCK) : 0;
	if (opponent) luck -= luckOf(opponent);
	if (flags & LR_NEGATIVE) luck = -luck;

	// `dice < 1 || size < 1`: no RNG consumed — the 0d6 drow weapons land
	// here and still deliver their +bonus (or 1) (Actor.cpp:10886–10888).
	// biome-ignore lint/complexity/useMathMinMax: upstream Actor.cpp:10887 ternary kept verbatim
	if (dice < 1 || sides < 1) return add + luck > 1 ? add + luck : 1;

	let result = 0;
	let misses = 0;
	let hits = 0;
	for (let i = 0; i < dice; i++) {
		const raw = 1 + Math.floor(rng() * sides);
		if (raw === 1) misses++;
		if (raw === sides) hits++;
		result += Math.min(sides, Math.max(1, raw + luck));
	}

	const critical = !!(flags & LR_CRITICAL);
	if (critical && dice === misses) return 1;
	if (critical && dice === hits) return sides * dice;
	// "hack for critical mode, so overbearing luck does not cause a
	// critical hit" (:10912–10915).
	if (critical && result + add >= sides * dice) return sides * dice - 1;
	return result + add;
}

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
 * the pre-resistance behavior). The rest of GetDefense (the dead
 * weapon-style AC block :7247–7263, WEAPON_BYPASS, and the
 * invisibility/DEX terms) lives in getDefense below — this helper returns
 * the switch's `defense` start.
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
	// Actor.cpp:5660 sets BOTH flags: IF_JUSTDIED grants one last script
	// evaluation pass (the `dead` getter stays false until TickScripting
	// clears it, Scriptable.cpp:199/268); corpse consumers (GA_NO_DEAD)
	// already treat JUSTDIED actors as dead (Actor.cpp:5654).
	target.internalFlags = (target.internalFlags ?? 0) | IF_REALLYDIED | IF_JUSTDIED;
	target.movable?.stop();
	target.currentTarget = null;
	target.inCombat = false;
	mainLogger.combat("Actor", "{} died", describeActor(target));
}

/**
 * Actor::Resurrect (Actor.cpp:5455) — the inverse of die(). Gate on really-dead
 * (the port's STATE_DEAD substitute is IF_REALLYDIED). Clears the death flags and
 * the STATE_DEAD bit, leaves HP at 1 (:5471 — a Resurrect spell sets max HP in a
 * separate effect; Raise Dead leaves 1), stops, and repositions to destPoint when
 * non-zero (:5466 SetPosition). Deviations: the IF_FROMGAME/ACTIVE/VISIBLE flag
 * shuffle, GEN_HUMANOID reset, morale=10 (ShouldModifyMorale), the IE_ANI_EMERGE
 * stance (presentation) and the HAS_KAPUTZ death-variable readjust (IWD2) are
 * unported.
 */
export function resurrectActor(target, destPoint) {
	if (!((target.internalFlags ?? 0) & IF_REALLYDIED)) return; // :5456 STATE_DEAD gate
	target.internalFlags = (target.internalFlags ?? 0) & ~(IF_REALLYDIED | IF_JUSTDIED);
	target.stats?.stateCure?.(STATE.DEAD); // SetBase(IE_STATE_ID, 0) death bit :5462
	if (typeof target.state === "number") target.state &= ~STATE.DEAD;
	target.hp = 1; // :5471
	target.movable?.stop(); // Stop() :5472
	target.currentTarget = null;
	target.inCombat = false;
	if (destPoint && (destPoint.x || destPoint.y)) {
		teleportActor(target, destPoint.x, destPoint.y);
	}
	mainLogger.combat("Actor", "{} resurrected", describeActor(target));
}

/** Target re-evaluation on kill (GameControl/Actor AttackReevaluate): an actor
 * whose current target died releases it (and its attack order) so party AI /
 * monster AI can acquire the next foe on the following pass. */
export function reevaluateTargets(map) {
	for (const a of map?.actors ?? []) {
		// GA_NO_DEAD tests IF_REALLYDIED outright (Actor.cpp:6292–6295) —
		// JUSTDIED actors count as dead for targeting even while their one
		// last script pass is still pending (the `dead` getter is the
		// scripting gate, not the targeting gate).
		const reallyDead = (x) => ((x?.internalFlags ?? 0) & IF_REALLYDIED) !== 0;
		if (reallyDead(a) || !reallyDead(a.currentTarget)) continue;
		a.currentTarget = null;
		a.inCombat = false;
		if (a.currentAction?.name === "attack") {
			a.currentAction = null;
			a.actionQueue?.splice(0, a.actionQueue.length);
			a.nextAttackTick = undefined;
		}
	}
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

/** Actor.cpp:7568 checks sleep in addition to Actor::Immobile(). */
export function immobileTarget(target) {
	return isImmobile(target) || !!target.stats?.stateGet(STATE_SLEEP);
}

/** WeaponInfo::wflags bits used by the hit check (Actor.h:245–255; written
 * by Inventory.cpp:1473–1534 — WEAPON_RANGED for missiles, WEAPON_MELEE for
 * melee). The sim models melee swings only, so attackRoll passes MELEE. */
export const WEAPON_MELEE = 1; // Actor.h:246
/** `IE_ITEM_BYPASS` (Item.h:62) copied straight from the ITM extended
 * header's RechargeFlags onto wflags (Inventory.cpp:1534); the only code
 * that ever sets the wflags half. The demo KEY indexes zero ITM files —
 * probe: no ITM/SPL/EFF in the disc (equipment-effects.md §11 census) —
 * so the bypass arm is synthetic-proven like the other state-driven laws. */
export const WEAPON_BYPASS = 0x10000; // Actor.h:254

/**
 * `Actor::IsInvisibleTo(checker, flags)` (Actor.cpp:11482–11512) — here
 * `actor` is the candidate seen-as-invisible and `checker` the observer.
 * BG2-valid limbs only:
 * - the third-ed uncanny-dodge arms (:11484–11493) are dead (`third =
 *   HasFeature(RULES_3ED)` false, CombatInfo.cpp:72/192);
 * - the underground-ankheg stance limb (:11496–11498, WALK stance with a
 *   two-piece body) is a **deviation skip** — the sim models no animation
 *   system, so no stance/anim state exists to test;
 * - `IE_SEEINVISIBLE` (81, ie_stats.h:305) on the checker sees through it
 *   (:11500–11505);
 * - `flags & 1` reads `IE_STATE_ID & CFGCache.stateInvisible`, and BG2's
 *   CFGCache is plain `STATE_INVISIBLE` (Actor.cpp:1670 — the PST-only
 *   CFGCache branch is dead here), while `flags & 2` adds `STATE_INVIS2`
 *   (0x400000, ie_stats.h:116). Both callers pass flags = 3 (:7284/:7296),
 *   so we test the combined mask.
 */
export function isInvisibleTo(actor, checker) {
	const stats = actor.stats;
	if (!stats) return false;
	if (checker?.stats?.getStat(STAT.SEEINVISIBLE)) return false;
	return !!stats.stateGet(STATE_INVISIBLE | STATE_INVIS2);
}

/**
 * `Actor::GetDexterityAC()` (Actor.cpp:2365–2369): BG2 takes the one-liner
 * `core->GetDexterityBonus(STAT_DEX_AC, GetStat(IE_DEX))` (:2368 — the
 * third-ed dexmod branch at :2365–2366 is dead). Column 2 of dexmod
 * ("reaction, missile, ac", Interface.cpp:3989; STAT_DEX_AC = 2,
 * Interface.h:213) via Interface::GetDexterityBonus :3982–3994. GemRB
 * stores the result in `ArmorClass::dexterityBonus` (Actor.cpp:2806,
 * CombatInfo.h:40), a term of the AC total (CombatInfo.cpp:91); the sim
 * keeps the flat AC slot (round-42 deviation, spells.js) and folds this
 * helper into the modified value once per refresh pass
 * (refreshDexterityAc) — the hit check recomputes it rather than reading a
 * stored bucket, same table and same DEX input.
 * @returns {number} the dexmod AC row (0 when the tables are not loaded —
 * upstream never runs with dexmod missing, Interface.cpp:96)
 */
export function dexterityACBonus(actor, game) {
	if (!actor.stats) return 0;
	let bonus = dexterityBonus(game?.dexMods, DEX_AC_COLUMN, actor.stats.getStat(STAT.DEX));
	// GetDexterityAC :2386 — blindness negates the dex bonus unless BlindFight.
	if (actor.stats.getStat(STAT.STATE_ID) & STATE.BLIND && !hasFeat(actor, FEAT.BlindFight)) {
		bonus = 0;
	}
	return bonus;
}

/**
 * `Actor::GetDefense(damageType, wflags, attacker)` (Actor.cpp:7219–7300) —
 * the full defense the hit check compares against (round 43 ported the
 * damage-type mod; this round completes the body). BG2-valid order:
 * 1. damage-type AC mod, `defenseModVsDamageType` (:7223–7243);
 * 2. the weapon-proficiency AC block (:7247–7263) — **dead on BG2**: no
 *    code ever writes the proficiency-star stats (dug dead, decisions);
 * 3. the ArmorClass total (:7265–7278): under `WEAPON_BYPASS` the total
 *    contributes `AC.GetTotal() − AC.GetDeflectionBonus()` (the deflection
 *    bucket is the one thing armor-bypassing strikes ignore — the quirk
 *    that a +X deflection still shields a +X "bypass" hit); plain strikes
 *    add `AC.GetTotal()` whole. Upstream's branch is gated on the
 *    `ReverseToHit` game flag which is **true on BG2** (Actor.cpp:1673), so
 *    this is the BG2 form verbatim. The sim's flat AC slot ≡ GetTotal()
 *    (round-42 deviation), `deflectionBonus` is recorded by the op-0 p2=16
 *    timed branch (spells.js), and the armor/shield buckets are always 0
 *    (their setters have no callers outside CombatInfo.cpp — dead).
 * 4. no attacker → return now (:7280 — the spell path's `GetDefense(0,
 *    WEAPON_BYPASS, caster)` (:11888) still passes one; the null branch
 *    serves other callers);
 * 5. invisible attacker (:7282–7294): with `IsInvisibleTo(attacker, 3)` the
 *    BG2 limb (again `!third`) costs the victim its Dexterity AC **only for
 *    melee** (`wflags & WEAPON_MELEE`) **and only from a backstab-capable
 *    attacker** (`attacker->GetStat(IE_BACKSTABDAMAGEMULTIPLIER 56) > 1` —
 *    a raw GetStat, unsigned; op 263 BackstabModifier is its only writer,
 *    FXOpcodes.cpp:7261–7272, and the demo seeds none → synthetic law);
 * 6. invisible target (:7296–7299): `!third` → plain `defense += 4` (the
 *    third-ed version scales by level and is dead on BG2).
 * The pstflags limb (:7301+) is PST-only. `wflags` carries WEAPON_MELEE for
 * every sim swing (Inventory.cpp:1502) plus the header's bypass bit.
 *
 * @param {any} target
 * @param {{damageType: number, wflags: number, attacker: any, game: any}} opts
 */
export function getDefense(target, { damageType, wflags, attacker, game }) {
	// The flat AC slot (≡ ArmorClass::GetTotal, CombatInfo.cpp:88–94) — the
	// signed read mirrors the `int total` line (CombatInfo.h:44–45).
	const acTotal = target.stats ? target.stats.getSignedStat(STAT.AC) : (target.ac ?? DEFAULT_AC);
	let defense = defenseModVsDamageType(target, damageType, game?.dmgInfo);
	if (wflags & WEAPON_BYPASS) {
		defense += acTotal - (target.deflectionBonus ?? 0);
	} else {
		defense += acTotal;
	}
	if (!attacker) return defense; // Actor.cpp:7280
	if (isInvisibleTo(attacker, target)) {
		// Raw GetStat read, unsigned (Actor.cpp:7290 `> 1` on an ieDword): a
		// negative stack wraps and satisfies the gate — quirk kept verbatim.
		const backstab = attacker.stats
			? attacker.stats.getStat(STAT.BACKSTABDAMAGEMULTIPLIER) >>> 0
			: 0;
		if (wflags & WEAPON_MELEE && backstab > 1) {
			defense -= dexterityACBonus(target, game); // :7292 AC.GetDexterityBonus
		}
	}
	if (isInvisibleTo(target, attacker)) {
		defense += 4; // :7298
	}
	return defense;
}

/**
 * Fold the Dexterity bucket into the flat AC slot once per refresh pass —
 * the sim stand-in for `AC.SetDexterityBonus(GetDexterityAC())` at the tail
 * of `Actor::RefreshEffects` (Actor.cpp:2806, before the haste APR block
 * :2837; the wisdom bucket at :2803 is dead-0 on BG2 — `GetWisdomAC`
 * :2394–2398 returns 0 unless third-ed with monk levels). Runs after the
 * effect-stack pass (our resetStats→re-apply→endPass order ≡ upstream's
 * `AC.ResetAll()` at :2683 feeding the bucket total). Called **once per
 * refresh pass**, exactly like the upstream bucket write: resetStats clears
 * the previous fold, so per-pass invocation is the idempotence law (two
 * bare calls in one pass stack — no caller does; map.js:39 is the one).
 */
export function refreshDexterityAc(actor, game) {
	const stats = actor.stats;
	if (!stats) return;
	const bonus = dexterityACBonus(actor, game);
	if (bonus) {
		stats.setModifiedRaw(STAT.AC, stats.getSignedStat(STAT.AC) + bonus);
	}
}

export function attackRoll({ game, attacker, target }) {
	if (target.dead || (target.hp ?? 0) <= 0) return null;
	const weapon = attacker.weapon ?? FIST;
	const rng = game.rng;
	// The hit d20 is `LuckyRoll(1, attackRollDiceSides, 0, LR_CRITICAL)`
	// (Actor.cpp:7530): attacker IE_LUCK shifts each die (clamped to [1,20]
	// per die), but LR_CRITICAL keeps the natural extremes authoritative —
	// raw 1 → 1 and raw 20 → 20 whatever the luck — and the overbearing-luck
	// hack prevents a luck-boosted 19+ from becoming a natural 20 (Actor.cpp
	// :10914–10915; see luckyRoll). No opponent is passed: hit rolls ignore
	// the target's luck.
	const d20 = luckyRoll({
		rng,
		roller: attacker,
		dice: 1,
		sides: ATTACK_ROLL_DICE_SIDES,
		flags: LR_CRITICAL,
	});
	const natural = d20 === ATTACK_ROLL_DICE_SIDES || d20 === 1; // GemRB CombatRound.cpp overrides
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
	// Actor::GetDefense (Actor.cpp:7219–7300), the whole body — see
	// getDefense for the arms. The hit check passes
	// `GetDefense(damagetype, wi.wflags, this)` (:7564); wi.wflags carries
	// WEAPON_MELEE for every swing (Inventory.cpp:1502 — the sim models
	// melee only) plus the ITM extended header's bypass bit copied verbatim
	// (:1534, `hittingHeader->RechargeFlags & (IE_ITEM_KEEN | IE_ITEM_BYPASS)`
	// — Item.h:62; zero users on the demo disc, so the arm is
	// synthetic-proven).
	const wflags = WEAPON_MELEE | (weapon.rechargeFlags & WEAPON_BYPASS);
	const defense = getDefense(target, {
		damageType: weapon.damageType,
		wflags,
		attacker,
		game,
	});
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
	// AR1203's FIRKRA02. Both dice branches are rolled by LuckyRoll with
	// LR_DAMAGELUCK (:7555/:7557 — normal dice included, no opponent):
	// per-die clamping of IE_LUCK + IE_DAMAGELUCK to [1, sides] and the
	// `dice < 1` short-circuit (the 0d6 drow weapons return add+luck or 1
	// without touching the RNG — no floor hack needed) arrive via luckyRoll.
	// GemRB rolls the damage dice BEFORE the hit chain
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
	const damage = luckyRoll({
		rng,
		roller: attacker,
		dice: dmgDice.thrown,
		sides: dmgDice.sides,
		add: dmgDice.bonus,
		flags: LR_DAMAGELUCK,
	});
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
	// Protection:Weapons (op 120, Actor.cpp:9671-9680): an immune target takes no
	// weapon damage — the swing connects but the weapon is ineffective (damage=0,
	// ModifyWeaponDamage returns early). Base enchantment used (AdjustEnchantment
	// unported, see weaponImmunity).
	const effectiveDamage = weaponImmunity(target, weapon.enchantment ?? 0, weapon.itemflags ?? 0)
		? 0
		: damage;
	const damageType = convertDamageType(weapon.damageType ?? 1, target, game?.dmgInfo);
	const dealt = damageActor(target, effectiveDamage, damageType, attacker, 0, game);
	// `dealt` can be ≤ 0: ≥ 100 % resistance to the weapon's damage bit
	// absorbs the blow outright (and > 100 % reverses it into a heal,
	// HealOn100Plus) — the swing connected, yet nothing was lost.
	const hpAfter = target.hp ?? 0;
	// Natural 20 = critical hit; GemRB shakes the screen on crits when the
	// "Critical Hit Screen Shake" pref is on (Actor.cpp:1572, :9914–9915).
	const critical = d20 === ATTACK_ROLL_DICE_SIDES;
	if (hpAfter <= 0) {
		game?.onCombatEvent?.({ kind: "kill", attacker, target, damage: dealt, critical });
	} else {
		game?.onCombatEvent?.({ kind: "hit", attacker, target, damage: dealt, critical });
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
