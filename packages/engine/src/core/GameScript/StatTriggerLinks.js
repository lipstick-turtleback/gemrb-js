// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Triggers.cpp core/GameScript/GSUtils.cpp
// Purpose: BCS stat, state, time, and world perception queries.
// Readiness: 77% (partial) / 53% (partial)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Ported stat/state/IDS/time/count trigger handlers from the ordered link table
// in GameScript.cpp (Triggers.cpp + the ID_* helpers in Objects.cpp). These are
// the bread-and-butter predicates authored BG2 scripts test every tick. Each
// handler is (sender, trigger, runtime) => 0|1, matching ScriptLinks.js.

import { AREA_TYPE } from "@grb/core";
import { GA, IE } from "../../includes/ie_stats.js";
import {
	ScriptableType,
	schedule,
	squaredDistance,
	withinPersonalRange,
	withinRange,
} from "../Core.js";
import { GFFlags } from "../globals.js";
import { IE_INV_ITEM, Inventory, SLOT } from "../Inventory.js";
import { DiffMode } from "../ie_types.js";
import { getOrient } from "../Orientation.js";
import { Point } from "../Region.js";
import { Modal } from "../Scriptable/Actor.js";
import { CONT_DISABLED } from "../Scriptable/Container.js";
import { MAX_INTERACT } from "../Scriptable/PCStatStruct.js";
import { IF, INFO_DOOR, TRAP, TRIGGER } from "../Scriptable/Scriptable.js";
import { resolveSpellNameFromNumber } from "../Spell.js";
import {
	diffCore,
	getHappiness,
	getHPPercent,
	getReaction,
	hasItemCore,
	seeCore,
	storeHasItemCore,
} from "./GSUtils.js";
import { getActorObject } from "./Matching.js";
import { TF_PRECOMPILED } from "./ScriptFlags.js";

const { ST_ACTOR, ST_AREA } = ScriptableType;
const asActor = (entity) => (entity?.Type === ST_ACTOR ? entity : null);

/** Resolve the trigger's object to an Actor (GetScriptableFromObject + As<Actor>). */
function resolveActor(sender, trigger, runtime) {
	return asActor(runtime.matching.getScriptableFromObject(sender, trigger));
}

/**
 * ID_Allegiance (Objects.cpp:1218–1243) — the EA cutoff matcher. The named
 * cutoffs select a band; anything else is an exact EA value (0/EA_ANYTHING
 * match all).
 */
export function idAllegiance(actor, parameter) {
	const value = actor.getStat(IE.IE_EA);
	switch (parameter) {
		case IE.EA_GOODCUTOFF:
			return value <= IE.EA_GOODCUTOFF;
		case IE.EA_NOTGOOD:
			return value >= IE.EA_NOTGOOD;
		case IE.EA_NOTNEUTRAL:
			return value >= IE.EA_EVILCUTOFF || value <= IE.EA_GOODCUTOFF;
		case IE.EA_NOTEVIL:
			return value <= IE.EA_NOTEVIL;
		case IE.EA_EVILCUTOFF:
			return value >= IE.EA_EVILCUTOFF;
		case 0:
		case IE.EA_ANYTHING:
			return true;
		default:
			return parameter === value;
	}
}

/** ID_Alignment (Objects.cpp:1204–1216) — both alignment nibbles must match. */
export function idAlignment(actor, parameter) {
	const value = actor.getStat(IE.IE_ALIGNMENT);
	let a = parameter & 15;
	if (a && a !== (value & 15)) return 0;
	a = parameter & 240;
	if (a && a !== (value & 240)) return 0;
	return 1;
}

// *_ALL class groups differ in iwd2 (Objects.cpp:1244–1246)
const allBgClasses = [206, 204, 208, 203, 202, 207, 209, 205];
const allIwd2Classes = [202, 203, 204, 205, 209, 206, 207, 208];

/**
 * idclass (Objects.cpp:1251–1310) — a specific class ID compares against the
 * active class; a *_ALL group (202–209) sums the member class levels. Class
 * levels arrive via the actor service seams until the class system lands.
 */
function idclass(actor, parameter, iwd2) {
	if (parameter < 202 || parameter > 209) {
		const value = actor.services.getActiveClass?.(actor) ?? 0;
		return parameter === value;
	}
	const classes = iwd2 ? allIwd2Classes : allBgClasses;
	const lvl = (name) => actor.services[name]?.(actor) ?? 0;
	let value = 0;
	if (parameter === classes[4]) {
		// MAGE_ALL (also sorcerers)
		value = lvl("getMageLevel") + lvl("getSorcererLevel");
	} else if (parameter === classes[3]) {
		// FIGHTER_ALL (iwd2: paladin/ranger; bg2: monk)
		value = iwd2
			? lvl("getFighterLevel") + lvl("getPaladinLevel") + lvl("getRangerLevel")
			: lvl("getFighterLevel") + lvl("getMonkLevel");
	} else if (parameter === classes[1]) {
		// CLERIC_ALL (iwd2 also druids)
		value = iwd2 ? lvl("getClericLevel") + lvl("getDruidLevel") : lvl("getClericLevel");
	} else if (parameter === classes[7]) {
		value = lvl("getThiefLevel"); // THIEF_ALL
	} else if (parameter === classes[0]) {
		value = lvl("getBardLevel"); // BARD_ALL
	} else if (parameter === classes[5]) {
		value = lvl("getPaladinLevel"); // PALADIN_ALL
	} else if (parameter === classes[2]) {
		// DRUID_ALL, shaman is a guess
		value = lvl("getDruidLevel") + lvl("getShamanLevel");
	} else if (parameter === classes[6]) {
		value = lvl("getRangerLevel"); // RANGER_ALL
	}
	return value > 0;
}

/** ID_Class (Objects.cpp:1312–1319). */
export function idClass(actor, parameter) {
	return idclass(actor, parameter, actor.third);
}

/**
 * OverrideStatsIDS (GSUtils.cpp:2711–2727) — 3ed remaps a handful of precompiled
 * stat slots to their iwd2 numbers. Inert on BG2 (RULES_3ED off).
 */
const BAD_STATS_3ED = new Map([
	[12, 25],
	[25, 115],
	[89, 152],
	[90, 135],
	[91, 177],
	[92, 180],
	[93, 222],
	[94, 123],
	[95, 216],
	[96, 240],
	[97, 241],
	[98, 242],
	[99, 243],
	[100, 34],
	[101, 244],
	[102, 245],
	[103, 246],
	[104, 69],
	[105, 247],
	[106, 68],
]);
export function overrideStatsIDS(stat, hasFeature) {
	if (!hasFeature(GFFlags.RULES_3ED)) return stat;
	return BAD_STATS_3ED.get(stat) ?? stat;
}

/** The shared CheckStat body (Triggers.cpp:2159–2285): stat compare + ENCUMBRANCE veto. */
function checkStat(compare) {
	return (sender, trigger, runtime) => {
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		let stat = trigger.int1Parameter;
		if (trigger.flags & TF_PRECOMPILED) stat = overrideStatsIDS(stat, runtime.hasFeature);
		// cripple for this stat, since it's only really used once and we use it differently
		if (stat === IE.IE_ENCUMBRANCE) return 0;
		if (compare(actor.getStat(stat) | 0, trigger.int0Parameter)) {
			sender.setLastTrigger(TRIGGER.checkstat, actor.getGlobalID());
			return 1;
		}
		return 0;
	};
}

/** The shared HP body (Triggers.cpp:1928–1973): signed base-HP compare, all set hpgt. */
function hpCompare(compare) {
	return (sender, trigger, runtime) => {
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		if (compare(actor.getBase(IE.IE_HITPOINTS) | 0, trigger.int0Parameter)) {
			sender.setLastTrigger(TRIGGER.hpgt, actor.getGlobalID());
			return 1;
		}
		return 0;
	};
}

/** A simple IDS stat equality trigger (Race/Gender/General/Specifics). */
function idsStat(stat, triggerID, fallbackToSender = false) {
	return (sender, trigger, runtime) => {
		let scr = runtime.matching.getScriptableFromObject(sender, trigger);
		if (!scr && fallbackToSender) scr = sender;
		const actor = asActor(scr);
		if (!actor) return 0;
		if (actor.getStat(stat) === trigger.int0Parameter) {
			sender.setLastTrigger(triggerID, actor.getGlobalID());
			return 1;
		}
		return 0;
	};
}

/** InParty / InPartyAllowDead (Triggers.cpp:300–333). */
function inParty(allowDead) {
	return (sender, trigger, runtime) => {
		const scr = trigger.objectParameter
			? runtime.matching.getScriptableFromObject(sender, trigger)
			: sender;
		const act = asActor(scr);
		if (!act) return 0;
		// don't allow dead, don't allow maze and similar effects
		if (!allowDead && (!act.validTarget(GA.NO_DEAD) || act.getStat(IE.IE_AVATARREMOVAL) !== 0)) {
			return 0;
		}
		const matched = runtime.matching.game.inParty(act) >= 0;
		if (matched) sender.setLastTrigger(TRIGGER.inparty, scr.getGlobalID());
		return matched ? 1 : 0;
	};
}

/** NumCreatures / LT / GT (Triggers.cpp:2406–2470) — object count compare. */
function numCreatures(compare) {
	return (sender, trigger, runtime) => {
		const value = runtime.matching.getObjectCount(sender, trigger);
		// NOTE: upstream ignores LastTrigger here (no single target to mark).
		return compare(value, trigger.int0Parameter) ? 1 : 0;
	};
}

/** Morale family (Triggers.cpp:2502–2545) — signed IE_MORALEBREAK on the target. */
function moraleCompare(compare) {
	return (sender, trigger, runtime) => {
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		if (compare(actor.getStat(IE.IE_MORALEBREAK) | 0, trigger.int0Parameter)) {
			sender.setLastTrigger(TRIGGER.morale, actor.getGlobalID());
			return 1;
		}
		return 0;
	};
}

/** Reputation family (Triggers.cpp:111–140) — game reputation / 10; mark if resolved. */
function reputationCompare(compare) {
	return (sender, trigger, runtime) => {
		const scr = runtime.matching.getScriptableFromObject(sender, trigger);
		const rep = Math.trunc((runtime.matching.game?.reputation ?? 0) / 10);
		const matched = compare(rep, trigger.int0Parameter >>> 0);
		if (matched && scr) sender.setLastTrigger(TRIGGER.reputation, scr.getGlobalID());
		return matched ? 1 : 0;
	};
}

/** Reaction family (Triggers.cpp:40–89) — GetReaction on the object; mark reaction. */
function reactionCompare(compare) {
	return (sender, trigger, runtime) => {
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		const game = runtime.matching.game;
		const value = getReaction(actor, sender, game?.services?.gameData, game, runtime.hasFeature);
		if (compare(value, trigger.int0Parameter)) {
			sender.setLastTrigger(TRIGGER.reaction, actor.getGlobalID());
			return 1;
		}
		return 0;
	};
}

/** Happiness family (Triggers.cpp:91–109) — GetHappiness at party reputation; no mark. */
function happinessCompare(compare) {
	return (sender, trigger, runtime) => {
		const game = runtime.matching.game;
		const value = getHappiness(sender, game?.reputation ?? 0, game?.services?.gameData);
		return compare(value, trigger.int0Parameter) ? 1 : 0;
	};
}

// --- item-trigger helpers (Triggers.cpp:890–1262, GSUtils NumItemsCore) ---

const invOf = (actor) => actor.inventory ?? actor.services.inventory;

/** The inventory of an actor or container operand (NumItemsCore/HasItem). */
function inventoryOf(scr) {
	if (scr?.Type === ScriptableType.ST_ACTOR) return invOf(scr);
	if (scr?.Type === ScriptableType.ST_CONTAINER) return scr.inventory;
	return null;
}

/** gameData for the item cores; a null-loader adapter degrades to the primary check. */
function itemGameData(actor, runtime) {
	return (
		runtime.matching.game?.services?.gameData ??
		actor?.services?.gameData ?? { getItem: () => null, freeItem: () => {} }
	);
}

/** HasItemCore's bag recursion uses the inventory's slotmatrix seam. */
function bagChecker(inv) {
	const qst = inv.svc().querySlotType;
	return (item, slotType) => qst(item.ItemType) & slotType;
}

/** NumItemsCore (GSUtils.cpp:2551–2569). */
function numItemsCore(sender, trigger, runtime) {
	const inv = inventoryOf(runtime.matching.getScriptableFromObject(sender, trigger));
	return inv ? inv.countItems(trigger.resref0Parameter, true) : 0;
}

/** Sum of a resref's stack counts across the living party (NumItemsParty). */
function partyItemCount(trigger, runtime, checkBags) {
	const game = runtime.matching.game;
	let cnt = 0;
	let i = game?.getPartySize(true) ?? 0;
	while (i--) {
		const actor = game.getPC(i, true);
		if (!actor) continue;
		cnt += invOf(actor).countItems(trigger.resref0Parameter, true, checkBags);
	}
	return cnt;
}

const bookOf = (actor) => actor.spellbook ?? actor.services.spellbook;

/** The numeric HaveSpell path resolves the spell number to its canonical resref. */
const haveSpellNum = (book, num) => book.haveSpell(resolveSpellNameFromNumber(num), 0);

/** NumDead's variable: KAPUTZ direct, else the death-var format (Interface.cpp:168–169,584). */
function deathVar(sender, trigger, runtime) {
	if (runtime.hasFeature(GFFlags.HAS_KAPUTZ)) {
		return runtime.variables.checkVariable(sender, trigger.string0Parameter, "KAPUTZ") >>> 0;
	}
	const fmt = runtime.hasFeature(GFFlags.IWD2_DEATHVARFORMAT) ? "_DEAD{}" : "SPRITE_IS_DEAD{}";
	const name = fmt.replace("{}", trigger.string0Parameter);
	return runtime.variables.checkVariable(sender, name, "GLOBAL") >>> 0;
}

/** RandomNum core (Triggers.cpp:2611–2633) — (int1-1) vs RandomNumValue % int0. */
function randNumCmp(trigger, runtime, cmp) {
	if (trigger.int0Parameter <= 0 || trigger.int1Parameter <= 0) return 0;
	return cmp(trigger.int1Parameter - 1, runtime.randomNumValue % trigger.int0Parameter) ? 1 : 0;
}

/** OutOfAmmo core (Triggers.cpp:3654–3672) — fist slot equipped == out of ammo. */
function outOfAmmoCore(sender, trigger, runtime) {
	const scr = trigger.objectParameter
		? runtime.matching.getScriptableFromObject(sender, trigger)
		: sender;
	const actor = asActor(scr);
	return actor && invOf(actor).getEquippedSlot() === Inventory.getFistSlot() ? 1 : 0;
}

/** HasWeaponEquipped core (Triggers.cpp:3692–3706) — not the fist slot. */
function hasWeaponEquippedCore(sender, trigger, runtime) {
	const actor = resolveActor(sender, trigger, runtime);
	return actor && invOf(actor).getEquippedSlot() !== Inventory.getFistSlot() ? 1 : 0;
}

/**
 * NumBouncingSpellLevelCore / NumImmuneToSpellLevelCore (GSUtils.cpp:2573–2620).
 * The non-decrementing opcode means "infinite" (0xFFFFFFFF); the decrementing
 * one carries the remaining count in Parameter1.
 */
function spellLevelCountCore(actor, power, plainRef, decRef) {
	if (!actor?.fxqueue) return 0;
	if (actor.fxqueue.hasEffectWithPower(plainRef, power)) return 0xffffffff;
	const fx = actor.fxqueue.hasEffectWithPower(decRef, power);
	return fx ? fx.Parameter1 : 0;
}

/** The game clock the Time triggers read (core->GetGame()->GameTime). */
function gameTime(sender, runtime) {
	return (runtime.matching.game?.gameTime ?? sender.svc().getGameTime()) >>> 0;
}

/** A plain event trigger: MatchTrigger(id) (Triggers.cpp, e.g. Die/WasInDialog). */
function eventTrigger(id) {
	return (sender) => (sender.matchTrigger(id) ? 1 : 0);
}

/** An object event trigger: MatchTriggerWithObject(id, obj[, int0]). */
function objectEventTrigger(id, useParam = false) {
	return (sender, trigger) =>
		sender.matchTriggerWithObject(id, trigger.objectParameter, useParam ? trigger.int0Parameter : 0)
			? 1
			: 0;
}

/** Range (Triggers.cpp:1535–1580) — squared distance vs (int0+1)^2, DiffMode int1. */
function rangeTrigger(sender, trigger, runtime) {
	const scr = runtime.matching.getScriptableFromObject(sender, trigger);
	if (!scr) return 0;
	if (sender.getCurrentArea() !== scr.getCurrentArea()) return 0;
	// Actors mark the target and use the searchmap position; other types use
	// Pos (InfoPoint UsePoint / Door GetClosestApproach are pending seams).
	let senderPos = sender.Pos;
	if (sender.Type === ST_ACTOR) {
		sender.objects.LastMarked = scr.getGlobalID();
		senderPos = sender.SMPos ?? sender.Pos;
	}
	const distance = squaredDistance(senderPos, scr.Pos);
	const bound = (trigger.int0Parameter + 1) * (trigger.int0Parameter + 1);
	if (diffCore(distance, bound, trigger.int1Parameter)) {
		sender.setLastTrigger(TRIGGER.range, scr.getGlobalID());
		return 1;
	}
	return 0;
}

/** XP family (Triggers.cpp:2101–2140) — unsigned IE_XP on the resolved target. */
function xpCompare(compare) {
	return (sender, trigger, runtime) => {
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		return compare(actor.getStat(IE.IE_XP) >>> 0, trigger.int0Parameter >>> 0) ? 1 : 0;
	};
}

export const statTriggerLinks = [
	// Allegiance (Triggers.cpp:156–169)
	[
		"allegiance",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const matched = idAllegiance(actor, trigger.int0Parameter);
			if (matched) sender.setLastTrigger(TRIGGER.allegiance, actor.getGlobalID());
			return matched ? 1 : 0;
		},
		0,
	],
	// InParty / InPartyAllowDead (Triggers.cpp:326–333)
	["inparty", inParty(false), 0],
	["inpartyallowdead", inParty(true), 0],
	// Exists (Triggers.cpp:343–351)
	[
		"exists",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!scr) return 0;
			sender.setLastTrigger(TRIGGER.exists, scr.getGlobalID());
			return 1;
		},
		0,
	],
	// Dead (Triggers.cpp:1813–1845) — death-global path, then the object path.
	[
		"dead",
		(sender, trigger, runtime) => {
			if (trigger.string0Parameter) {
				const name = trigger.string0Parameter;
				const kaputz = runtime.hasFeature(GFFlags.HAS_KAPUTZ);
				// Interface.cpp:168–169 death-var formats (fmt "{}" substitution).
				const varName = kaputz ? `${name}_DEAD` : `SPRITE_IS_DEAD${name}`;
				const value = runtime.variables.checkVariable(
					sender,
					varName,
					kaputz ? "KAPUTZ" : "GLOBAL",
				);
				return value !== null && value > 0 ? 1 : 0;
			}
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 1; // a missing actor counts as dead
			return actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD ? 1 : 0;
		},
		0,
	],
	// HP / HPGT / HPLT (Triggers.cpp:1928–1973)
	["hp", hpCompare((a, b) => a === b), 0],
	["hpgt", hpCompare((a, b) => a > b), 0],
	["hplt", hpCompare((a, b) => a < b), 0],
	// StateCheck / ExtendedStateCheck (Triggers.cpp:2566–2590)
	[
		"statecheck",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			if (actor.getStat(IE.IE_STATE_ID) & trigger.int0Parameter) {
				sender.setLastTrigger(TRIGGER.statecheck, actor.getGlobalID());
				return 1;
			}
			return 0;
		},
		0,
	],
	[
		"extendedstatecheck",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			if (actor.getStat(IE.IE_EXTSTATE_ID) & trigger.int0Parameter) {
				sender.setLastTrigger(TRIGGER.statecheck, actor.getGlobalID());
				return 1;
			}
			return 0;
		},
		0,
	],
	// Race / Gender / General / Specifics (Triggers.cpp:1898–1927,471–505)
	["race", idsStat(IE.IE_RACE, TRIGGER.race), 0],
	["gender", idsStat(IE.IE_SEX, TRIGGER.gender), 0],
	["general", idsStat(IE.IE_GENERAL, TRIGGER.general, true), 0],
	["specifics", idsStat(IE.IE_SPECIFIC, TRIGGER.specifics, true), 0],
	// Kit (Triggers.cpp:453–468) — exact IE_KIT match, no LastTrigger.
	[
		"kit",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getStat(IE.IE_KIT) === trigger.int0Parameter >>> 0 ? 1 : 0;
		},
		0,
	],
	// CheckStat / CheckStatGT / CheckStatLT (Triggers.cpp:2159–2285)
	["checkstat", checkStat((a, b) => a === b), 0],
	["checkstatgt", checkStat((a, b) => a > b), 0],
	["checkstatlt", checkStat((a, b) => a < b), 0],
	// Time / TimeGT / TimeLT (Triggers.cpp:3262–3285) — hour schedule masks.
	[
		"time",
		(sender, trigger, runtime) => {
			let hour = trigger.int0Parameter;
			if (hour < 0 || hour > 23) return 0;
			if (!hour) hour = 24;
			return schedule(1 << (hour - 1), gameTime(sender, runtime), runtime.timeStruct) ? 1 : 0;
		},
		0,
	],
	[
		"timegt",
		(sender, trigger, runtime) => {
			const hour = trigger.int0Parameter;
			if (hour < 0 || hour > 22) return 0;
			return schedule((0xffffff << hour) & 0x7fffff, gameTime(sender, runtime), runtime.timeStruct)
				? 1
				: 0;
		},
		0,
	],
	[
		"timelt",
		(sender, trigger, runtime) => {
			const hour = trigger.int0Parameter;
			if (hour < 1 || hour > 23) return 0;
			return schedule(
				(0xffffff >>> (25 - hour)) | (1 << 23),
				gameTime(sender, runtime),
				runtime.timeStruct,
			)
				? 1
				: 0;
		},
		0,
	],
	// TimeOfDay (Triggers.cpp:3965–3981) — day/dusk/night/morning bands.
	[
		"timeofday",
		(sender, trigger, runtime) => {
			const hour = runtime.timeStruct.getHour(gameTime(sender, runtime));
			const p = trigger.int0Parameter;
			// TIMEOFDAY_DAY 0 (7–21), DUSK 1 (21), NIGHT 2 (22–6), MORNING 3 (6)
			if (
				(p === 0 && hour >= 7 && hour < 21) ||
				(p === 1 && hour === 21) ||
				(p === 2 && (hour >= 22 || hour < 6)) ||
				(p === 3 && hour === 6)
			) {
				return 1;
			}
			return 0;
		},
		0,
	],
	// NumCreatures / NumCreaturesLT / NumCreaturesGT (Triggers.cpp:2406–2470)
	["numcreatures", numCreatures((a, b) => a === b), 0],
	["numcreatureslt", numCreatures((a, b) => a < b), 0],
	["numcreaturesgt", numCreatures((a, b) => a > b), 0],
	// Morale / MoraleGT / MoraleLT (Triggers.cpp:2502–2545) — IE_MORALEBREAK, signed.
	["morale", moraleCompare((a, b) => a === b), 0],
	["moralegt", moraleCompare((a, b) => a > b), 0],
	["moralelt", moraleCompare((a, b) => a < b), 0],
	// Reputation / ReputationGT / ReputationLT (Triggers.cpp:111–140) — game rep / 10.
	["reputation", reputationCompare((a, b) => a === b), 0],
	["reputationgt", reputationCompare((a, b) => a > b), 0],
	["reputationlt", reputationCompare((a, b) => a < b), 0],
	// Difficulty / DifficultyGT / DifficultyLT (Triggers.cpp:3579–3603).
	[
		"difficulty",
		(_sender, trigger, runtime) => {
			const diff = (runtime.matching.game?.difficulty ?? 0) + 1;
			// hack for compatibility: mode 0 means EQUALS
			const mode = trigger.int1Parameter || DiffMode.EQUALS;
			return diffCore(diff, trigger.int0Parameter >>> 0, mode) ? 1 : 0;
		},
		0,
	],
	[
		"difficultygt",
		(_sender, trigger, runtime) =>
			(runtime.matching.game?.difficulty ?? 0) + 1 > trigger.int0Parameter >>> 0 ? 1 : 0,
		0,
	],
	[
		"difficultylt",
		(_sender, trigger, runtime) =>
			(runtime.matching.game?.difficulty ?? 0) + 1 < trigger.int0Parameter >>> 0 ? 1 : 0,
		0,
	],
	// HotKey (Triggers.cpp:3287–3290)
	[
		"hotkey",
		(sender, trigger) => (sender.matchTrigger(TRIGGER.hotkey, trigger.int0Parameter) ? 1 : 0),
		0,
	],
	// CombatCounter (Triggers.cpp:3292–3295)
	[
		"combatcounter",
		(_sender, trigger, runtime) =>
			(runtime.matching.game?.combatCounter ?? 0) === trigger.int0Parameter >>> 0 ? 1 : 0,
		0,
	],
	// InMyArea (Triggers.cpp:2921–2932)
	[
		"inmyarea",
		(sender, trigger, runtime) => {
			if (!sender.getCurrentArea()) return 0;
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!tar) return 0;
			return sender.getCurrentArea() === tar.getCurrentArea() ? 1 : 0;
		},
		0,
	],
	// Range (Triggers.cpp:1535–1580) — squared distance vs (int0+1)^2, DiffMode int1.
	["range", rangeTrigger, 0],
	// See / Detect / LOS (Triggers.cpp:2377–2404) — perception via SeeCore.
	[
		"see",
		(sender, trigger, runtime) =>
			seeCore(sender, trigger, runtime.hasFeature(GFFlags.RULES_3ED) ? 0 : 4, runtime),
		0,
	],
	["detect", (sender, trigger, runtime) => seeCore(sender, trigger, 2, runtime), 0],
	[
		"los",
		(sender, trigger, runtime) => {
			const see = seeCore(sender, trigger, runtime.hasFeature(GFFlags.RULES_3ED) ? 3 : 5, runtime);
			if (!see) return 0;
			return rangeTrigger(sender, trigger, runtime); // same as range
		},
		0,
	],
	// --- plain event triggers (MatchTrigger) ---
	["wasindialog", eventTrigger(TRIGGER.wasindialog), 0], // Triggers.cpp:849
	["die", eventTrigger(TRIGGER.die), 0], // Triggers.cpp:1873
	["tookdamage", eventTrigger(TRIGGER.tookdamage), 0], // Triggers.cpp:3405
	["namelessbitthedust", eventTrigger(TRIGGER.namelessbitthedust), 0], // Triggers.cpp:1888
	// --- object event triggers (MatchTriggerWithObject) ---
	["walkedtotrigger", objectEventTrigger(TRIGGER.walkedtotrigger), 0], // Triggers.cpp:1699
	["clicked", objectEventTrigger(TRIGGER.clicked), 0], // Triggers.cpp:1704
	["disarmed", objectEventTrigger(TRIGGER.disarmed), 0], // Triggers.cpp:1709
	["stealfailed", objectEventTrigger(TRIGGER.stealfailed), 0], // Triggers.cpp:1715
	["pickpocketfailed", objectEventTrigger(TRIGGER.pickpocketfailed), 0], // Triggers.cpp:1720
	["picklockfailed", objectEventTrigger(TRIGGER.picklockfailed), 0], // Triggers.cpp:1725
	["openfailed", objectEventTrigger(TRIGGER.failedtoopen), 0], // Triggers.cpp:1730
	["disarmfailed", objectEventTrigger(TRIGGER.disarmfailed), 0], // Triggers.cpp:1735
	// Opened also fires on a failed disarm (Triggers.cpp:1741–1745).
	[
		"opened",
		(sender, trigger) =>
			sender.matchTriggerWithObject(TRIGGER.opened, trigger.objectParameter) ||
			sender.matchTriggerWithObject(TRIGGER.disarmfailed, trigger.objectParameter)
				? 1
				: 0,
		0,
	],
	["harmlessopened", objectEventTrigger(TRIGGER.harmlessopened), 0], // Triggers.cpp:1747
	["closed", objectEventTrigger(TRIGGER.closed), 0], // Triggers.cpp:1753
	["harmlessclosed", objectEventTrigger(TRIGGER.harmlessclosed), 0], // Triggers.cpp:1758
	["unlocked", objectEventTrigger(TRIGGER.unlocked), 0], // Triggers.cpp:1764
	["entered", objectEventTrigger(TRIGGER.entered), 0], // Triggers.cpp:1769
	["harmlessentered", objectEventTrigger(TRIGGER.harmlessentered), 0], // Triggers.cpp:1774
	["died", objectEventTrigger(TRIGGER.died), 0], // Triggers.cpp:1878
	["partymemberdied", objectEventTrigger(TRIGGER.partymemberdied), 0], // Triggers.cpp:1883
	["killed", objectEventTrigger(TRIGGER.killed), 0], // Triggers.cpp:1893
	// AttackedBy marks the attacker as LastMarked (Triggers.cpp:3395–3403).
	[
		"attackedby",
		(sender, trigger, runtime) => {
			const match = sender.matchTriggerWithObject(
				TRIGGER.attackedby,
				trigger.objectParameter,
				trigger.int0Parameter,
			);
			const target = runtime.matching.getScriptableFromObject(sender, trigger);
			if (match && target && target !== sender && sender.Type === ST_ACTOR) {
				sender.objects.LastMarked = target.getGlobalID();
			}
			return match ? 1 : 0;
		},
		0,
	],
	["hitby", objectEventTrigger(TRIGGER.hitby, true), 0], // Triggers.cpp:3410
	["heard", objectEventTrigger(TRIGGER.heard, true), 0], // Triggers.cpp:3415
	["detected", objectEventTrigger(TRIGGER.detected, true), 0], // Triggers.cpp:3420
	["receivedorder", objectEventTrigger(TRIGGER.receivedorder, true), 0], // Triggers.cpp:3510
	["joins", objectEventTrigger(TRIGGER.joins), 0], // Triggers.cpp:3515
	["leaves", objectEventTrigger(TRIGGER.leaves), 0], // Triggers.cpp:3520
	// AreaCheck (Triggers.cpp:2816–2825) — current area's script ref (case-insensitive).
	[
		"areacheck",
		(sender, trigger) => {
			const area = sender.getCurrentArea();
			if (!area) return 0;
			return area.getScriptRef().toLowerCase() === String(trigger.string0Parameter).toLowerCase()
				? 1
				: 0;
		},
		0,
	],
	// AreaType (Triggers.cpp:2934–2941) — area flags; no map returns 1 (upstream).
	[
		"areatype",
		(sender, trigger) => {
			const map = sender.getCurrentArea();
			if (!map) return 1;
			return (map.AreaType & trigger.int0Parameter) > 0 ? 1 : 0;
		},
		0,
	],
	// XP / XPGT / XPLT (Triggers.cpp:2101–2140) — unsigned IE_XP compare.
	["xp", xpCompare((a, b) => a === b), 0],
	["xpgt", xpCompare((a, b) => a > b), 0],
	["xplt", xpCompare((a, b) => a < b), 0],
	// Reaction / ReactionGT / ReactionLT (Triggers.cpp:40–89).
	["reaction", reactionCompare((a, b) => a === b), 0],
	["reactiongt", reactionCompare((a, b) => a > b), 0],
	["reactionlt", reactionCompare((a, b) => a < b), 0],
	// Happiness / HappinessGT / HappinessLT (Triggers.cpp:91–109).
	["happiness", happinessCompare((a, b) => a === b), 0],
	["happinessgt", happinessCompare((a, b) => a > b), 0],
	["happinesslt", happinessCompare((a, b) => a < b), 0],
	// Alignment (Triggers.cpp:141–154) — ID_Alignment, marks alignment.
	[
		"alignment",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			if (idAlignment(actor, trigger.int0Parameter)) {
				sender.setLastTrigger(TRIGGER.alignment, actor.getGlobalID());
				return 1;
			}
			return 0;
		},
		0,
	],
	// Class (Triggers.cpp:172–185) — ID_Class (*_ALL groups), marks class.
	[
		"class",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			if (idClass(actor, trigger.int0Parameter)) {
				sender.setLastTrigger(TRIGGER.class, actor.getGlobalID());
				return 1;
			}
			return 0;
		},
		0,
	],
	// ClassEx (Triggers.cpp:187–196) — ID_Class without the LastTrigger mark.
	[
		"classex",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor && idClass(actor, trigger.int0Parameter) ? 1 : 0;
		},
		0,
	],
	// Faction / Team (Triggers.cpp:198–218) — plain stat equality, no mark.
	[
		"faction",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor && actor.getStat(IE.IE_FACTION) === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	[
		"team",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor && actor.getStat(IE.IE_TEAM) === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// SubRace (Triggers.cpp:220–238) — subrace | (race << 16) when subrace set.
	[
		"subrace",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			let value = actor.getStat(IE.IE_SUBRACE);
			if (value) value |= actor.getStat(IE.IE_RACE) << 16;
			return value === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// NumItems / GT / LT (Triggers.cpp:953–971) — NumItemsCore compare.
	["numitems", (s, t, r) => (numItemsCore(s, t, r) === t.int0Parameter ? 1 : 0), 0],
	["numitemsgt", (s, t, r) => (numItemsCore(s, t, r) > t.int0Parameter ? 1 : 0), 0],
	["numitemslt", (s, t, r) => (numItemsCore(s, t, r) < t.int0Parameter ? 1 : 0), 0],
	// NumItemsParty / GT / LT (Triggers.cpp:890–927) — party stack sum, bags counted.
	["numitemsparty", (s, t, r) => (partyItemCount(t, r, true) === t.int0Parameter ? 1 : 0), 0],
	["numitemspartygt", (s, t, r) => (partyItemCount(t, r, true) > t.int0Parameter ? 1 : 0), 0],
	["numitemspartylt", (s, t, r) => (partyItemCount(t, r, true) < t.int0Parameter ? 1 : 0), 0],
	// TotalItemCnt / Exclude / GT / LT (Triggers.cpp:929–1018) — all items minus a resref.
	...["", "exclude"].flatMap((variant) => {
		const count = (s, t, r) => {
			const inv = inventoryOf(r.matching.getScriptableFromObject(s, t));
			if (!inv) return null;
			const total = inv.countItems("", true);
			return variant === "" ? total : total - inv.countItems(t.resref0Parameter, true);
		};
		const suffix = variant === "" ? "" : "exclude";
		return [
			[
				`totalitemcnt${suffix}`,
				(s, t, r) => {
					const c = count(s, t, r);
					return c !== null && c === t.int0Parameter ? 1 : 0;
				},
				0,
			],
			[
				`totalitemcnt${suffix}gt`,
				(s, t, r) => {
					const c = count(s, t, r);
					return c !== null && c > t.int0Parameter ? 1 : 0;
				},
				0,
			],
			[
				`totalitemcnt${suffix}lt`,
				(s, t, r) => {
					const c = count(s, t, r);
					return c !== null && c < t.int0Parameter ? 1 : 0;
				},
				0,
			],
		];
	}),
	// Contains (Triggers.cpp:1020–1034) — a container's inventory has the item.
	[
		"contains",
		(sender, trigger, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			if (tar?.Type !== ScriptableType.ST_CONTAINER) return 0;
			const inv = tar.inventory;
			return hasItemCore(
				inv,
				trigger.resref0Parameter,
				trigger.int0Parameter,
				itemGameData(tar, runtime),
				bagChecker(inv),
			)
				? 1
				: 0;
		},
		0,
	],
	// StoreHasItem (Triggers.cpp:1036–1043) — gemrb extension, store lookup.
	[
		"storehasitem",
		(sender, trigger, runtime) =>
			storeHasItemCore(
				trigger.resref0Parameter,
				trigger.resref1Parameter,
				itemGameData(sender, runtime),
			)
				? 1
				: 0,
	],
	// HasItem / HasItemType (Triggers.cpp:1045–1082).
	[
		"hasitem",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!scr) return 0;
			const gd = itemGameData(scr, runtime);
			if (trigger.resref0Parameter === "") {
				// HasItemType: itemflag.ids bits (IE_ITEM_*), negate=1
				const actor = asActor(scr);
				if (!actor) return 0;
				const inv = invOf(actor);
				const creFlags = trigger.int1Parameter ? IE_INV_ITEM.DESTRUCTIBLE : 0;
				return hasItemCore(inv, "", creFlags, gd, bagChecker(inv), trigger.int0Parameter, 1)
					? 1
					: 0;
			}
			const inv = inventoryOf(scr);
			return inv &&
				hasItemCore(inv, trigger.resref0Parameter, trigger.int0Parameter, gd, bagChecker(inv))
				? 1
				: 0;
		},
		0,
	],
	// ItemIsIdentified (Triggers.cpp:1084–1104) — Nothing filter → LastTalkedToBy.
	[
		"itemisidentified",
		(sender, trigger, runtime) => {
			// hardcode the Nothing filtering exception (most iwd2 dialog uses)
			if (trigger.objectParameter?.objectFilters?.[0] === 255) {
				trigger.objectParameter.objectFilters[0] = 19; // LastTalkedToBy
			}
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const inv = invOf(actor);
			return hasItemCore(
				inv,
				trigger.resref0Parameter,
				IE_INV_ITEM.IDENTIFIED,
				itemGameData(actor, runtime),
				bagChecker(inv),
			)
				? 1
				: 0;
		},
		0,
	],
	// HasItemSlot (Triggers.cpp:1106–1122).
	[
		"hasitemslot",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor && invOf(actor).hasItemInSlot(trigger.resref0Parameter, trigger.int0Parameter)
				? 1
				: 0;
		},
		0,
	],
	// HasItemTypeSlot (Triggers.cpp:1124–1149) — gemrb extension.
	[
		"hasitemtypeslot",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const inv = invOf(actor);
			if (trigger.int0Parameter >= inv.getSlotCount()) return 0;
			const slot = inv.getSlotItem(trigger.int0Parameter);
			if (!slot) return 0;
			const itm = itemGameData(actor, runtime).getItem(slot.ItemResRef);
			return itm && itm.ItemType === trigger.int1Parameter ? 1 : 0;
		},
		0,
	],
	// HasItemEquipped (Triggers.cpp:1151–1174) — not in backpack/magic slot.
	[
		"hasitemequipped",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const inv = invOf(actor);
			let skip = 0;
			let slot = inv.findItem(trigger.resref0Parameter, IE_INV_ITEM.UNDROPPABLE);
			while (slot !== -1) {
				if (!inv.inBackpack(slot) && slot !== Inventory.getMagicSlot()) return 1;
				slot = inv.findItem(trigger.resref0Parameter, IE_INV_ITEM.UNDROPPABLE, ++skip);
			}
			return 0;
		},
		0,
	],
	// HasItemEquippedReal (Triggers.cpp:1176–1215) — weapon slots need EQUIPPED.
	[
		"hasitemequippedreal",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const inv = invOf(actor);
			const firstWeaponSlot = Inventory.getWeaponSlot();
			let skip = 0;
			let slot = inv.findItem(trigger.resref0Parameter, IE_INV_ITEM.UNDROPPABLE);
			while (slot !== -1) {
				if (slot >= firstWeaponSlot && slot <= firstWeaponSlot + 3) {
					if (inv.getSlotItem(slot).Flags & IE_INV_ITEM.EQUIPPED) return 1;
				} else if (!inv.inBackpack(slot) && slot !== Inventory.getMagicSlot()) {
					return 1;
				}
				slot = inv.findItem(trigger.resref0Parameter, IE_INV_ITEM.UNDROPPABLE, ++skip);
			}
			return 0;
		},
		0,
	],
	// Acquired (Triggers.cpp:1217–1230) — sender's recently-acquired item.
	[
		"acquired",
		(sender, trigger) => {
			const actor = asActor(sender);
			return actor && invOf(actor).hasItem(trigger.resref0Parameter, IE_INV_ITEM.ACQUIRED) ? 1 : 0;
		},
		0,
	],
	// PartyHasItem (Triggers.cpp:1232–1244) — gemrb extension, inventory flags.
	[
		"partyhasitem",
		(sender, trigger, runtime) => {
			const game = runtime.matching.game;
			let i = game?.getPartySize(true) ?? 0;
			while (i--) {
				const actor = game.getPC(i, true);
				if (!actor) continue;
				const inv = invOf(actor);
				if (
					hasItemCore(
						inv,
						trigger.resref0Parameter,
						trigger.int0Parameter,
						itemGameData(actor, runtime),
						bagChecker(inv),
					)
				)
					return 1;
			}
			return 0;
		},
		0,
	],
	// PartyHasItemIdentified (Triggers.cpp:1246–1260).
	[
		"partyhasitemidentified",
		(sender, trigger, runtime) => {
			const game = runtime.matching.game;
			let i = game?.getPartySize(true) ?? 0;
			while (i--) {
				const actor = game.getPC(i, true);
				if (!actor) continue;
				const inv = invOf(actor);
				if (
					hasItemCore(
						inv,
						trigger.resref0Parameter,
						IE_INV_ITEM.IDENTIFIED,
						itemGameData(actor, runtime),
						bagChecker(inv),
					)
				)
					return 1;
			}
			return 0;
		},
		0,
	],
	// InventoryFull (Triggers.cpp:1262–1276) — no candidate inventory slot.
	[
		"inventoryfull",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor && invOf(actor).findCandidateSlot(SLOT.INVENTORY, 0) === -1 ? 1 : 0;
		},
		0,
	],
	// BreakingPoint (Triggers.cpp:34–38) — happiness below -300.
	[
		"breakingpoint",
		(sender, trigger, runtime) => {
			const game = runtime.matching.game;
			return getHappiness(sender, game?.reputation ?? 0, game?.services?.gameData) < -300 ? 1 : 0;
		},
		0,
	],
	// NumDead / GT / LT (Triggers.cpp:624–665) — death variable compare.
	["numdead", (s, t, r) => (deathVar(s, t, r) === t.int0Parameter >>> 0 ? 1 : 0), 0],
	["numdeadgt", (s, t, r) => (deathVar(s, t, r) > t.int0Parameter >>> 0 ? 1 : 0), 0],
	["numdeadlt", (s, t, r) => (deathVar(s, t, r) < t.int0Parameter >>> 0 ? 1 : 0), 0],
	// SummoningLimit / GT / LT (Triggers.cpp:859–889) — map summon count.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`summoninglimit${suffix}`,
			(sender, trigger) => {
				const map = sender.getCurrentArea();
				if (!map) return 0;
				return cmp(map.countSummons(GA.NO_DEAD, IE.SEX_SUMMON), trigger.int0Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// HasInnateAbility (Triggers.cpp:1260–1272) — object's spellbook, resref or number.
	[
		"hasinnateability",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const book = bookOf(actor);
			return trigger.resref0Parameter !== ""
				? book.haveSpell(trigger.resref0Parameter, 0)
					? 1
					: 0
				: haveSpellNum(book, trigger.int0Parameter)
					? 1
					: 0;
		},
		0,
	],
	// HaveSpell (Triggers.cpp:1274–1291) — sender's spellbook, LastMarkedSpell fallback.
	[
		"havespell",
		(sender, trigger) => {
			const actor = asActor(sender);
			if (!actor) return 0;
			if (trigger.int0Parameter === 0 && sender.objects.LastMarkedSpell === 0) return 0;
			const book = bookOf(actor);
			if (trigger.resref0Parameter !== "")
				return book.haveSpell(trigger.resref0Parameter, 0) ? 1 : 0;
			const spellNum = trigger.int0Parameter || sender.objects.LastMarkedSpell;
			return haveSpellNum(book, spellNum) ? 1 : 0;
		},
		0,
	],
	// HaveAnySpells (Triggers.cpp:1293–1301).
	[
		"haveanyspells",
		(sender) => {
			const actor = asActor(sender);
			return actor && bookOf(actor).haveSpell("", 0) ? 1 : 0;
		},
		0,
	],
	// HaveSpellParty (Triggers.cpp:1303–1326).
	[
		"havespellparty",
		(sender, trigger, runtime) => {
			const game = runtime.matching.game;
			let i = game?.getPartySize(true) ?? 0;
			while (i--) {
				const actor = game.getPC(i, true);
				if (!actor) continue;
				const book = bookOf(actor);
				const has =
					trigger.resref0Parameter !== ""
						? book.haveSpell(trigger.resref0Parameter, 0)
						: haveSpellNum(book, trigger.int0Parameter);
				if (has) return 1;
			}
			return 0;
		},
		0,
	],
	// KnowSpell (Triggers.cpp:1328–1340) — gemrb extension.
	[
		"knowspell",
		(sender, trigger) => {
			const actor = asActor(sender);
			if (!actor) return 0;
			const book = bookOf(actor);
			return trigger.resref0Parameter !== ""
				? book.knowSpell(trigger.resref0Parameter)
					? 1
					: 0
				: book.knowSpell(resolveSpellNameFromNumber(trigger.int0Parameter))
					? 1
					: 0;
		},
		0,
	],
	// DamageTaken / GT / LT (Triggers.cpp:1975–2015) — sender's LastDamage.
	["damagetaken", (s, t) => (asActor(s) && asActor(s).LastDamage === t.int0Parameter ? 1 : 0), 0],
	["damagetakengt", (s, t) => (asActor(s) && asActor(s).LastDamage > t.int0Parameter ? 1 : 0), 0],
	["damagetakenlt", (s, t) => (asActor(s) && asActor(s).LastDamage < t.int0Parameter ? 1 : 0), 0],
	// HPLost / GT / LT (Triggers.cpp:2017–2061) — maxHP minus base HP, signed.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`hplost${suffix}`,
			(sender, trigger, runtime) => {
				const actor = resolveActor(sender, trigger, runtime);
				if (!actor) return 0;
				const lost = (actor.getStat(IE.IE_MAXHITPOINTS) | 0) - (actor.getBase(IE.IE_HITPOINTS) | 0);
				return cmp(lost, trigger.int0Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// HPPercent / GT / LT (Triggers.cpp:2062–2101) — GetHPPercent, marks hpgt.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`hppercent${suffix}`,
			(sender, trigger, runtime) => {
				const scr = runtime.matching.getScriptableFromObject(sender, trigger);
				if (!scr) return 0;
				if (cmp(getHPPercent(scr), trigger.int0Parameter)) {
					sender.setLastTrigger(TRIGGER.hpgt, scr.getGlobalID());
					return 1;
				}
				return 0;
			},
			0,
		];
	}),
	// CheckSkill / GT / LT (Triggers.cpp:2143–2268) — GetSkill(ids=true); the
	// skillstats system rides the actor seam until ported (absent → -1 → 0).
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`checkskill${suffix}`,
			(sender, trigger, runtime) => {
				const actor = resolveActor(sender, trigger, runtime);
				if (!actor) return 0;
				const sk = actor.getSkill?.(trigger.int1Parameter, true) ?? -1;
				if (sk < 0) return 0;
				return cmp(sk, trigger.int0Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// RandomNum / GT / LT (Triggers.cpp:2611–2633) — the per-tick random value.
	// upstream compares (int1-1) against RandomNumValue % int0.
	["randomnum", (s, t, r) => randNumCmp(t, r, (a, b) => a === b), 0],
	["randomnumgt", (s, t, r) => randNumCmp(t, r, (a, b) => a < b), 0],
	["randomnumlt", (s, t, r) => randNumCmp(t, r, (a, b) => a > b), 0],
	// OpenState (Triggers.cpp:2635–2661) — door open / container unlocked.
	[
		"openstate",
		(sender, trigger, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!tar) return 0;
			if (tar.Type === ScriptableType.ST_DOOR)
				return !tar.isOpen() === !trigger.int0Parameter ? 1 : 0;
			if (tar.Type === ScriptableType.ST_CONTAINER)
				return !tar.isLocked() === !trigger.int0Parameter ? 1 : 0;
			return 0;
		},
		0,
	],
	// IsLocked (Triggers.cpp:2663–2678) — Highlightable lock state.
	[
		"islocked",
		(sender, trigger, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			return tar?.isLocked?.() ? 1 : 0;
		},
		0,
	],
	// Level / GT / LT (Triggers.cpp:2680–2778) — GetXPLevel(true), unsigned.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`level${suffix}`,
			(sender, trigger, runtime) => {
				const actor = resolveActor(sender, trigger, runtime);
				if (!actor) return 0;
				return cmp(actor.getXPLevel(true), trigger.int0Parameter >>> 0) ? 1 : 0;
			},
			0,
		];
	}),
	// NumTimesInteracted / GT / LT (Triggers.cpp:1391–1442) — PCStats.Interact.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`numtimesinteracted${suffix}`,
			(sender, trigger, runtime) => {
				let scr = runtime.matching.getScriptableFromObject(sender, trigger);
				if (!scr) scr = sender;
				const actor = asActor(scr);
				if (!actor) return 0;
				const npcid = trigger.int0Parameter;
				if (npcid >= MAX_INTERACT) return 0;
				if (!actor.PCStats) return 0;
				return cmp(actor.PCStats.Interact[npcid], trigger.int1Parameter >>> 0) ? 1 : 0;
			},
			0,
		];
	}),
	// IsTeamBitOn (Triggers.cpp:242–256) — sender or object's IE_TEAM bit.
	[
		"isteambiton",
		(sender, trigger, runtime) => {
			const scr = trigger.objectParameter
				? runtime.matching.getScriptableFromObject(sender, trigger)
				: sender;
			const actor = asActor(scr);
			return actor && actor.getStat(IE.IE_TEAM) & trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// InPartySlot (Triggers.cpp:336–340) — the PC in slot int0 matches the object.
	[
		"inpartyslot",
		(sender, trigger, runtime) => {
			const actor = runtime.matching.game?.getPC(trigger.int0Parameter, false);
			if (!actor) return 0;
			return runtime.matching.matchActor(sender, actor.getGlobalID(), trigger.objectParameter)
				? 1
				: 0;
		},
		0,
	],
	// IsAClown (Triggers.cpp:353–360) — object is an actor.
	[
		"isaclown",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			return scr?.Type === ScriptableType.ST_ACTOR ? 1 : 0;
		},
		0,
	],
	// IsGabber (Triggers.cpp:362–375) — object is the current dialog speaker.
	[
		"isgabber",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			if (scr?.Type !== ScriptableType.ST_ACTOR) return 0;
			const dh = sender.services.gameControl?.dialogHandler;
			return dh?.isSpeaker(scr) ? 1 : 0;
		},
		0,
	],
	// IsActive (Triggers.cpp:377–406) — actor schedule / container enabled /
	// infopoint active. The ambient-source fallback is a host seam (absent → 0).
	[
		"isactive",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!scr) return 0;
			switch (scr.Type) {
				case ScriptableType.ST_ACTOR:
					return scr.schedule(runtime.matching.game?.gameTime ?? 0, true) ? 1 : 0;
				case ScriptableType.ST_CONTAINER:
					return scr.Flags & CONT_DISABLED ? 0 : 1;
				case ScriptableType.ST_PROXIMITY:
				case ScriptableType.ST_TRIGGER:
				case ScriptableType.ST_TRAVEL:
					return scr.Flags & (TRAP.DEACTIVATED | INFO_DOOR) ? 0 : 1;
				default:
					return 0;
			}
		},
		0,
	],
	// InTrap (Triggers.cpp:408–421) — IF_INTRAP internal flag.
	[
		"intrap",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			return scr && scr.getInternalFlag() & IF.INTRAP ? 1 : 0;
		},
		0,
	],
	// School (Triggers.cpp:436–450) — IE_KIT == 0x20 << int0.
	[
		"school",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor && actor.getStat(IE.IE_KIT) === 0x20 << trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// ObjectActionListEmpty / ActionListEmpty (Triggers.cpp:1493–1518).
	[
		"objectactionlistempty",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			return scr && !scr.getCurrentAction() && !scr.getNextAction() ? 1 : 0;
		},
		0,
	],
	[
		"actionlistempty",
		(sender) => (!sender.getCurrentAction() && !sender.getNextAction() ? 1 : 0),
		0,
	],
	// CheckSpellState (Triggers.cpp:2547–2564) — spellStates bit, index <= 255.
	[
		"checkspellstate",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			if (trigger.int0Parameter > 255) return 0;
			const position = trigger.int0Parameter >> 5;
			const bit = 1 << (trigger.int0Parameter & 31);
			return actor.spellStates[position] & bit ? 1 : 0;
		},
		0,
	],
	// StateCheck / NotStateCheck (Triggers.cpp:2566–2610) — IE_STATE_ID, marks statecheck.
	[
		"statecheck",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			if (actor.getStat(IE.IE_STATE_ID) & trigger.int0Parameter) {
				sender.setLastTrigger(TRIGGER.statecheck, actor.getGlobalID());
				return 1;
			}
			return 0;
		},
		0,
	],
	[
		"notstatecheck",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			if (actor.getStat(IE.IE_STATE_ID) & ~trigger.int0Parameter) {
				sender.setLastTrigger(TRIGGER.statecheck, actor.getGlobalID());
				return 1;
			}
			return 0;
		},
		0,
	],
	// ExtendedStateCheck (Triggers.cpp:2580–2594) — IE_EXTSTATE_ID, no mark.
	[
		"extendedstatecheck",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor && actor.getStat(IE.IE_EXTSTATE_ID) & trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// PersonalSpaceDistance (Triggers.cpp:1522–1533).
	[
		"personalspacedistance",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			return scr && withinPersonalRange(scr, sender, trigger.int0Parameter) ? 1 : 0;
		},
		0,
	],
	// AtLocation (Triggers.cpp:1619–1633) — strict position equality.
	[
		"atlocation",
		(sender, trigger, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			return tar && tar.Pos.equals(trigger.pointParameter) ? 1 : 0;
		},
		0,
	],
	// NearLocation (Triggers.cpp:1635–1659) — point or coordinate form.
	[
		"nearlocation",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!scr) return 0;
			if (trigger.pointParameter.isZero()) {
				const p =
					trigger.int0Parameter < 0
						? sender.Pos
						: new Point(trigger.int0Parameter, trigger.int1Parameter);
				return withinPersonalRange(scr, p, trigger.int2Parameter) ? 1 : 0;
			}
			// PST modron constructs need personal distance
			return withinPersonalRange(scr, trigger.pointParameter, trigger.int0Parameter) ? 1 : 0;
		},
		0,
	],
	// TriggerTrigger (Triggers.cpp:1694–1697) — link name "trigger".
	[
		"trigger",
		(sender, trigger) => (sender.matchTrigger(TRIGGER.trigger, trigger.int0Parameter) ? 1 : 0),
		0,
	],
	// CreatureHidden (Triggers.cpp:1848–1866) — avatarremoval or not IF_VISIBLE.
	[
		"creaturehidden",
		(sender, trigger, runtime) => {
			const act = resolveActor(sender, trigger, runtime);
			if (!act) return 0;
			if (act.getStat(IE.IE_AVATARREMOVAL)) return 1;
			return act.getInternalFlag() & IF.VISIBLE ? 0 : 1;
		},
		0,
	],
	// BecameVisible (Triggers.cpp:1868–1871).
	["becamevisible", (sender) => (sender.matchTrigger(TRIGGER.becamevisible) ? 1 : 0), 0],
	// IsOverMe (Triggers.cpp:1779–1808) — a proximity trap with an actor over it.
	[
		"isoverme",
		(sender, trigger, runtime) => {
			if (sender.Type !== ScriptableType.ST_PROXIMITY) return 0;
			const tgts = runtime.matching.getAllObjects(
				sender.getCurrentArea(),
				sender,
				trigger,
				GA.NO_DEAD | GA.NO_UNSCHEDULED,
			);
			let ret = 0;
			if (tgts) {
				const cursor = { index: -1 };
				let tt = tgts.GetFirstTarget(cursor, ScriptableType.ST_ACTOR);
				while (tt) {
					if (sender.isOver(tt.actor.Pos)) {
						ret = tt.actor.getGlobalID();
						break;
					}
					tt = tgts.GetNextTarget(cursor, ScriptableType.ST_ACTOR);
				}
			}
			// manually set LastTrigger — IsOverMe is not in svtriobj
			if (ret !== 0) {
				sender.objects.LastTrigger = ret;
				return 1;
			}
			return 0;
		},
		0,
	],
	// InLine (Triggers.cpp:1583–1617) — sender/scr1/scr2 angle < 30 degrees.
	[
		"inline",
		(sender, trigger, runtime) => {
			const map = sender.getCurrentArea();
			if (!map) return 0;
			const scr1 = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!scr1) return 0;
			const scr2 =
				map.getActor(trigger.variable0Parameter, 0) ??
				getActorObject(map.getTileMap(), trigger.string0Parameter);
			if (!scr2) return 0;
			const fdm1 = squaredDistance(sender, scr1);
			const fdm2 = squaredDistance(sender, scr2);
			const fd12 = squaredDistance(scr1, scr2);
			if (fdm1 > fdm2 || fd12 > fdm2) return 0;
			const dm1 = Math.sqrt(fdm1);
			const dm2 = Math.sqrt(fdm2);
			const angle = Math.acos((fdm2 + fdm1 - fd12) / (2 * dm1 * dm2));
			return angle * (180.0 / Math.PI) < 30.0 ? 1 : 0;
		},
		0,
	],
	// NearSavedLocation (Triggers.cpp:1661–1692) — saved pos / HomeLocation / point var.
	[
		"nearsavedlocation",
		(sender, trigger, runtime) => {
			let actor = asActor(sender);
			if (trigger.objectParameter) {
				actor = asActor(runtime.matching.getScriptableFromObject(sender, trigger));
			}
			if (!actor) return 0;
			let p;
			if ((actor.getStat(IE.IE_SAVEDXPOS) | 0) <= 0 && (actor.getStat(IE.IE_SAVEDYPOS) | 0) <= 0) {
				p = actor.HomeLocation;
			} else if (trigger.string0Parameter !== "") {
				p = runtime.variables.checkPointVariable(actor, trigger.string0Parameter);
			} else {
				p = new Point(actor.getStat(IE.IE_SAVEDXPOS), actor.getStat(IE.IE_SAVEDYPOS));
			}
			// PST had a bug and checked non-isometric range
			return withinRange(sender, p, trigger.int0Parameter) ? 1 : 0;
		},
		0,
	],
	// PartyCount EQ/LT/GT (Triggers.cpp:2982–2995) — GetPartySize(false).
	// "numinparty*" are the original link names; "partycount*" are aliases.
	[
		"partycounteq",
		(s, t, r) => (r.matching.game?.getPartySize(false) === t.int0Parameter ? 1 : 0),
		0,
	],
	[
		"partycountlt",
		(s, t, r) => (r.matching.game?.getPartySize(false) < t.int0Parameter ? 1 : 0),
		0,
	],
	[
		"partycountgt",
		(s, t, r) => (r.matching.game?.getPartySize(false) > t.int0Parameter ? 1 : 0),
		0,
	],
	[
		"numinparty",
		(s, t, r) => (r.matching.game?.getPartySize(false) === t.int0Parameter ? 1 : 0),
		0,
	],
	[
		"numinpartylt",
		(s, t, r) => (r.matching.game?.getPartySize(false) < t.int0Parameter ? 1 : 0),
		0,
	],
	[
		"numinpartygt",
		(s, t, r) => (r.matching.game?.getPartySize(false) > t.int0Parameter ? 1 : 0),
		0,
	],
	// PartyCountAlive EQ/LT/GT (Triggers.cpp:2997–3010) — GetPartySize(true).
	[
		"numinpartyalive",
		(s, t, r) => (r.matching.game?.getPartySize(true) === t.int0Parameter ? 1 : 0),
		0,
	],
	[
		"numinpartyalivelt",
		(s, t, r) => (r.matching.game?.getPartySize(true) < t.int0Parameter ? 1 : 0),
		0,
	],
	[
		"numinpartyalivegt",
		(s, t, r) => (r.matching.game?.getPartySize(true) > t.int0Parameter ? 1 : 0),
		0,
	],
	// LevelParty EQ/LT/GT (Triggers.cpp:3012–3040) — average alive level.
	...["", "lt", "gt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "lt" ? (a, b) => a < b : (a, b) => a > b;
		return [
			`levelparty${suffix}`,
			(s, t, r) => {
				const game = r.matching.game;
				const count = game?.getPartySize(true) ?? 0;
				if (!count) return 0;
				return cmp(Math.trunc(game.getTotalPartyLevel(true) / count), t.int0Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// PartyGold EQ/LT/GT (Triggers.cpp:3042–3055).
	[
		"partygold",
		(s, t, r) => ((r.matching.game?.partyGold ?? 0) === t.int0Parameter >>> 0 ? 1 : 0),
		0,
	],
	[
		"partygoldgt",
		(s, t, r) => ((r.matching.game?.partyGold ?? 0) > t.int0Parameter >>> 0 ? 1 : 0),
		0,
	],
	[
		"partygoldlt",
		(s, t, r) => ((r.matching.game?.partyGold ?? 0) < t.int0Parameter >>> 0 ? 1 : 0),
		0,
	],
	// CheckPartyLevel (Triggers.cpp:3835–3842) — total level >= int0.
	[
		"checkpartylevel",
		(s, t, r) => ((r.matching.game?.getTotalPartyLevel(false) ?? 0) >= t.int0Parameter ? 1 : 0),
		0,
	],
	// CheckPartyAverageLevel (Triggers.cpp:3844–3873) — upstream bug kept: the
	// switch returns 1 for EQUALS/LESS_THAN/GREATER_THAN whether or not the
	// comparison matches (both paths return 1); only other modes return 0.
	[
		"checkpartyaveragelevel",
		(s, t, r) => {
			const mode = t.int1Parameter;
			return mode === DiffMode.EQUALS ||
				mode === DiffMode.LESS_THAN ||
				mode === DiffMode.GREATER_THAN
				? 1
				: 0;
		},
		0,
	],
	// EntirePartyOnMap / AnyPCOnMap (Triggers.cpp:2881–2907).
	[
		"entirepartyonmap",
		(sender, trigger, runtime) => {
			const map = sender.getCurrentArea();
			const game = runtime.matching.game;
			let i = game?.getPartySize(true) ?? 0;
			while (i--) {
				if (game.getPC(i, true)?.getCurrentArea() !== map) return 0;
			}
			return 1;
		},
		0,
	],
	[
		"anypconmap",
		(sender, trigger, runtime) => {
			const map = sender.getCurrentArea();
			const game = runtime.matching.game;
			let i = game?.getPartySize(true) ?? 0;
			while (i--) {
				if (game.getPC(i, true)?.getCurrentArea() === map) return 1;
			}
			return 0;
		},
		0,
	],
	// InActiveArea (Triggers.cpp:2909–2920) — object in the game's current area.
	[
		"inactivearea",
		(sender, trigger, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			return tar && runtime.matching.game?.getCurrentArea() === tar.getCurrentArea() ? 1 : 0;
		},
		0,
	],
	// PartyRested (Triggers.cpp:4017–4020).
	["partyrested", (sender) => (sender.matchTrigger(TRIGGER.partyrested) ? 1 : 0), 0],
	// BeenInParty (Triggers.cpp:4324–4332) — MC_BEENINPARTY.
	[
		"beeninparty",
		(sender) => {
			const actor = asActor(sender);
			return actor && actor.getStat(IE.IE_MC_FLAGS) & IE.MC_BEENINPARTY ? 1 : 0;
		},
		0,
	],
	// HasBounceEffects / HasImmunityEffects (Triggers.cpp:4157–4180).
	["hasbounceeffects", (s, t, r) => (resolveActor(s, t, r)?.getStat(IE.IE_BOUNCE) ? 1 : 0), 0],
	["hasimmunityeffects", (s, t, r) => (resolveActor(s, t, r)?.getStat(IE.IE_IMMUNITY) ? 1 : 0), 0],
	// NumMirrorImages EQ/GT/LT (Triggers.cpp:4387–4420) — signed IE_MIRRORIMAGES.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`nummirrorimages${suffix}`,
			(s, t, r) => {
				const actor = resolveActor(s, t, r);
				return actor && cmp(actor.getStat(IE.IE_MIRRORIMAGES) | 0, t.int0Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// BouncingSpellLevel / ImmuneToSpellLevel (Triggers.cpp:4426–4481).
	[
		"bouncingspelllevel",
		(s, t, r) => {
			const actor = resolveActor(s, t, r);
			if (!actor?.fxqueue) return 0;
			return actor.fxqueue.hasEffectWithPower("Bounce:SpellLevel", t.int0Parameter) ||
				actor.fxqueue.hasEffectWithPower("Bounce:SpellLevelDec", t.int0Parameter)
				? 1
				: 0;
		},
		0,
	],
	[
		"immunetospelllevel",
		(s, t, r) => {
			const actor = resolveActor(s, t, r);
			if (!actor?.fxqueue) return 0;
			return actor.fxqueue.hasEffectWithPower("Protection:Spelllevel", t.int0Parameter) ||
				actor.fxqueue.hasEffectWithPower("Protection:SpellLevelDec", t.int0Parameter)
				? 1
				: 0;
		},
		0,
	],
	// NumBouncingSpellLevel / NumImmuneToSpellLevel EQ/GT/LT (Triggers.cpp:4443–4500).
	...["bouncing", "immune"].flatMap((kind) => {
		const plainRef = kind === "bouncing" ? "Bounce:SpellLevel" : "Protection:Spelllevel";
		const decRef = kind === "bouncing" ? "Bounce:SpellLevelDec" : "Protection:SpellLevelDec";
		const prefix = kind === "bouncing" ? "numbouncingspelllevel" : "numimmunetospelllevel";
		return ["", "gt", "lt"].map((suffix) => {
			const cmp =
				suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
			return [
				`${prefix}${suffix}`,
				(s, t, r) => {
					const actor = resolveActor(s, t, r);
					const count = spellLevelCountCore(actor, t.int0Parameter, plainRef, decRef);
					return cmp(count, t.int1Parameter >>> 0) ? 1 : 0;
				},
				0,
			];
		});
	}),
	// TimeStopCounter EQ/GT/LT (Triggers.cpp:4502–4515) — remaining timestop ticks.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`timestopcounter${suffix}`,
			(s, t, r) => (cmp(r.matching.game?.remainingTimestop() ?? 0, t.int0Parameter) ? 1 : 0),
			0,
		];
	}),
	// TimeStopObject (Triggers.cpp:4518–4528) — the timestop caster.
	[
		"timestopobject",
		(sender, trigger, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			return tar?.Type === ScriptableType.ST_ACTOR && tar === runtime.matching.game?.timestopper
				? 1
				: 0;
		},
		0,
	],
	// NumTrappingSpellLevel EQ/GT/LT (Triggers.cpp:4531–4580) — SpellTrap Parameter1.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`numtrappingspelllevel${suffix}`,
			(s, t, r) => {
				const actor = resolveActor(s, t, r);
				if (!actor?.fxqueue) return 0;
				const fx = actor.fxqueue.hasEffectWithPower("SpellTrap", t.int0Parameter);
				return cmp(fx ? fx.Parameter1 : 0, t.int1Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// SetLastMarkedObject (Triggers.cpp:2269–2284).
	[
		"setlastmarkedobject",
		(sender, trigger, runtime) => {
			const scr = asActor(sender);
			if (!scr) return 0;
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			if (tar?.Type !== ScriptableType.ST_ACTOR) return 0;
			scr.objects.LastMarked = tar.getGlobalID();
			return 1;
		},
		0,
	],
	// SetSpellTarget (Triggers.cpp:2286–2303) — iwd2; Nothing invalidates.
	[
		"setspelltarget",
		(sender, trigger, runtime) => {
			const scr = asActor(sender);
			if (!scr) return 0;
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!tar) {
				scr.objects.LastSpellTarget = 0;
				scr.objects.LastTargetPos.invalidate();
				return 1;
			}
			scr.objects.LastTargetPos.invalidate();
			scr.objects.LastSpellTarget = tar.getGlobalID();
			return 1;
		},
		0,
	],
	// ForceMarkedSpell / IsMarkedSpell (Triggers.cpp:2351–2370).
	[
		"forcemarkedspell",
		(sender, trigger) => {
			const scr = asActor(sender);
			if (!scr) return 0;
			scr.objects.LastMarkedSpell = trigger.int0Parameter;
			return 1;
		},
		0,
	],
	[
		"ismarkedspell",
		(sender, trigger) => {
			const scr = asActor(sender);
			return scr && scr.objects.LastMarkedSpell === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// LastMarkedObject (Triggers.cpp:3425–3440) — MatchActor on objects.LastMarked.
	[
		"lastmarkedobject",
		(sender, trigger, runtime) => {
			const actor = asActor(sender);
			if (!actor) return 0;
			return runtime.matching.matchActor(sender, actor.objects.LastMarked, trigger.objectParameter)
				? 1
				: 0;
		},
		0,
	],
	// Proficiency EQ/GT/LT (Triggers.cpp:3074–3110) — GetProficiency & 7.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`proficiency${suffix}`,
			(s, t, r) => {
				const actor = resolveActor(s, t, r);
				if (!actor) return 0;
				return cmp(actor.getProficiency(t.int0Parameter & 0xff) & 7, t.int1Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// ExtraProficiency EQ/GT/LT (Triggers.cpp:3112–3145) — signed IE_FREESLOTS (PST).
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
		return [
			`extraproficiency${suffix}`,
			(s, t, r) => {
				const actor = resolveActor(s, t, r);
				return actor && cmp(actor.getStat(IE.IE_FREESLOTS) | 0, t.int0Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// ActuallyInCombat (Triggers.cpp:4081–4086) — any PC in combat.
	["actuallyincombat", (s, t, r) => (r.matching.game?.anyPCInCombat() ? 1 : 0), 0],
	// OutOfAmmo / HaveUsableWeaponEquipped / HasWeaponEquipped (Triggers.cpp:3654–3712).
	// A bow out of ammo swaps to fist, so "fist equipped" == out of ammo.
	["outofammo", outOfAmmoCore, 0],
	["haveusableweapon", outOfAmmoCore, 0], // BG2EE synonym
	[
		"haveusableweaponequipped",
		(sender) => {
			const actor = asActor(sender);
			return actor && invOf(actor).getEquippedSlot() !== Inventory.getFistSlot() ? 1 : 0;
		},
		0,
	],
	["hasweaponequipped", hasWeaponEquippedCore, 0],
	["hasweaponequiped", hasWeaponEquippedCore, 0], // upstream typo alias
	// IsWeaponRanged (Triggers.cpp:4022–4034) — GetEquipped() < 0.
	[
		"isweaponranged",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor && invOf(actor).getEquipped() < 0 ? 1 : 0;
		},
		0,
	],
	// InWeaponRange (Triggers.cpp:3625–3652) — max of both hands' weapon range.
	[
		"inweaponrange",
		(sender, trigger, runtime) => {
			const actor = asActor(sender);
			if (!actor) return 0;
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!tar) return 0;
			let range = 0;
			if (actor.services.getWeapon?.(actor, false))
				range = actor.services.getWeaponRange?.(actor, false) ?? 0;
			if (actor.services.getWeapon?.(actor, true)) {
				range = Math.max(actor.services.getWeaponRange?.(actor, true) ?? 0, range);
			}
			return withinPersonalRange(actor, tar, range) ? 1 : 0;
		},
		0,
	],
	// ChargeCount (Triggers.cpp:3795–3833) — item Usages[int0] vs int1 by int2 mode.
	[
		"chargecount",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const inv = invOf(actor);
			const slot = inv.findItem(trigger.resref0Parameter, 0);
			if (slot < 0) return 0;
			const item = inv.getSlotItem(slot);
			if (!item) return 0;
			if (trigger.int0Parameter > 2) return 0;
			const charge = item.Usages[trigger.int0Parameter];
			switch (trigger.int2Parameter) {
				case DiffMode.EQUALS:
					return charge === trigger.int1Parameter ? 1 : 0;
				case DiffMode.LESS_THAN:
					return charge < trigger.int1Parameter ? 1 : 0;
				case DiffMode.GREATER_THAN:
					return charge > trigger.int1Parameter ? 1 : 0;
				default:
					return 0;
			}
		},
		0,
	],
	// Sequence (Triggers.cpp:4037–4062) — area animation cycle, else actor stance.
	[
		"sequence",
		(sender, trigger, runtime) => {
			if (trigger.objectParameter) {
				const anim = sender.getCurrentArea()?.getAnimation?.(trigger.objectParameter.objectNameVar);
				if (anim) return anim.sequence === trigger.int0Parameter ? 1 : 0;
			}
			const actor = resolveActor(sender, trigger, runtime);
			return actor && actor.getStance() === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// AnimState (Triggers.cpp:3250–3259) — unverified, mechanically translated:
	[
		"animstate",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getStance() === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// AreaFlag (Triggers.cpp:2956–2963) — unverified, mechanically translated:
	[
		"areaflag",
		(sender, trigger) => {
			const map = sender.getCurrentArea();
			if (!map) return 1;
			return (map.AreaFlags & trigger.int0Parameter) > 0 ? 1 : 0;
		},
		0,
	],
	// Frame (Triggers.cpp:3891–3907) — area animation frame in [int0,int1]; unverified, mechanically translated:
	[
		"frame",
		(sender, trigger) => {
			// to avoid a crash
			if (!trigger.objectParameter) return 0;
			const anim = sender.getCurrentArea()?.getAnimation?.(trigger.objectParameter.objectNameVar);
			if (!anim) return 0;
			const frame = anim.frame;
			return frame >= trigger.int0Parameter && frame <= trigger.int1Parameter ? 1 : 0;
		},
		0,
	],
	// OnScreen (Triggers.cpp:3717–3725) — unverified, mechanically translated:
	[
		"onscreen",
		(sender, trigger, runtime) => {
			const vp = runtime.gameControl?.getViewport?.();
			if (vp && vp.pointInside(sender.Pos)) return 1;
			return 0;
		},
		0,
	],
	// CalendarDay/GT/LT (Triggers.cpp:4237–4265) — unverified, mechanically translated:
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "gt" ? (a, b) => a > b : suffix === "lt" ? (a, b) => a < b : (a, b) => a === b;
		return [
			`calendarday${suffix}`,
			(sender, trigger, runtime) => {
				const game = runtime.matching.game;
				const daySize = game?.time?.day_size ?? 24 * 3600;
				const day =
					runtime.calendar?.getCalendarDay(Math.trunc(gameTime(sender, runtime) / daySize)) ?? 0;
				return cmp(day, trigger.int0Parameter) ? 1 : 0;
			},
			0,
		];
	}),
	// Summoned (Triggers.cpp:4888–4894) — unverified, mechanically translated:
	[
		"summoned",
		(sender, trigger, runtime) => {
			const summon = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!summon) return 0;
			return sender.matchTrigger(TRIGGER.summoned, summon.getGlobalID()) ? 1 : 0;
		},
		0,
	],
	// Reset (Triggers.cpp:4898–4905) — unverified, mechanically translated:
	[
		"reset",
		(sender, trigger, runtime) => {
			const trap = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!trap) return 0;
			return sender.matchTrigger(TRIGGER.reset, trap.getGlobalID()) ? 1 : 0;
		},
		0,
	],
	// InMyGroup (Triggers.cpp:4088–4104) — same IE_SPECIFIC; unverified, mechanically translated:
	[
		"inmygroup",
		(sender, trigger, runtime) => {
			const scr = sender.Type === ST_ACTOR ? sender : null;
			if (!scr) return 0;
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getStat(IE.IE_SPECIFIC) === scr.getStat(IE.IE_SPECIFIC) ? 1 : 0;
		},
		0,
	],
	// Vacant (Triggers.cpp:3606–3622) — no extended-party member left on the area; unverified, mechanically translated:
	[
		"vacant",
		(sender) => {
			if (sender.Type !== ST_AREA) return 0;
			let i = sender.getActorCount(true);
			while (i--) {
				const actor = sender.getActor(i, true);
				const usedExit = actor.getInternalFlag() & IF.USEEXIT;
				if (!usedExit && actor.isInExtendedParty()) return 0;
			}
			return 1;
		},
		0,
	],
	// IsRotation (Triggers.cpp:3348–3359) — unverified, mechanically translated:
	[
		"isrotation",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getOrientation() === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// ModalState (Triggers.cpp:3910–3928) — unverified, mechanically translated:
	[
		"modalstate",
		(sender, trigger, runtime) => {
			const scr = trigger.objectParameter
				? runtime.matching.getScriptableFromObject(sender, trigger)
				: sender;
			const actor = scr?.Type === ST_ACTOR ? scr : null;
			if (!actor) return 0;
			return actor.Modal.State === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// MovementRate (Triggers.cpp:4341–4354) — unverified, mechanically translated:
	[
		"movementrate",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			let rate = actor.getBase(IE.IE_MOVEMENTRATE);
			if (actor.immobile()) rate = 0;
			return rate === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// IsFacingObject (Triggers.cpp:3378–3393) — unverified, mechanically translated:
	[
		"isfacingobject",
		(sender, trigger, runtime) => {
			const actor = sender.Type === ST_ACTOR ? sender : null;
			if (!actor) return 0;
			const target = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!target) return 0;
			return actor.getOrientation() === getOrient(actor.Pos, target.Pos) ? 1 : 0;
		},
		0,
	],
	// IsExtendedNight (Triggers.cpp:2943–2953) — unverified, mechanically translated:
	[
		"isextendednight",
		(sender) => {
			const map = sender.getCurrentArea();
			if (!map) return 1;
			return map.AreaType & AREA_TYPE.EXTENDED_NIGHT ? 1 : 0;
		},
		0,
	],
	// IsWeather (Triggers.cpp:3945–3953) — GemRB extension; unverified, mechanically translated:
	[
		"isweather",
		(sender, trigger, runtime) => {
			const weather = runtime.matching.game.weatherBits & trigger.int0Parameter;
			return weather === trigger.int1Parameter ? 1 : 0;
		},
		0,
	],
	// IsCreatureHiddenInShadows (Triggers.cpp:3931–3942) — unverified, mechanically translated:
	[
		"iscreaturehiddeninshadows",
		(sender) => {
			const actor = sender.Type === ST_ACTOR ? sender : null;
			if (!actor) return 0;
			return actor.Modal.State === Modal.Stealth ? 1 : 0;
		},
		0,
	],
	// IsPathCriticalObject (Triggers.cpp:3780–3791) — MC_PLOT_CRITICAL=0x2000; unverified, mechanically translated:
	[
		"ispathcriticalobject",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getStat(IE.IE_MC_FLAGS) & 0x2000 ? 1 : 0;
		},
		0,
	],
];
