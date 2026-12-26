// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Triggers.cpp core/GameScript/GSUtils.cpp
// Purpose: BCS stat, state, time, and world perception queries.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Ported stat/state/IDS/time/count trigger handlers from the ordered link table
// in GameScript.cpp (Triggers.cpp + the ID_* helpers in Objects.cpp). These are
// the bread-and-butter predicates authored BG2 scripts test every tick. Each
// handler is (sender, trigger, runtime) => 0|1, matching ScriptLinks.js.

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { GFFlags, timeOfDay } from "@gemrb-js/formats/core/globals.js";
import {
	DiffMode,
	IE_VARIABLE_SIZE,
	RESREF_SIZE,
	resRefEquals,
	variableEquals,
} from "@gemrb-js/formats/core/ie_types.js";
import { defaultRuntimeLog } from "@gemrb-js/formats/core/Logging/Logging.js";
import { getOrient } from "@gemrb-js/formats/core/Orientation.js";
import { GemPolygon } from "@gemrb-js/formats/core/Polygon.js";
import { Point, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { HCStrings } from "../../includes/strrefs.js";
import { AREA_TYPE } from "./../../plugins/AREImporter/AREFormat.js";
import {
	distance,
	ScriptableType,
	schedule,
	squaredDistance,
	withinPersonalRange,
	withinRange,
} from "../Core.js";
import { IMM } from "../EffectQueue.js";
import { EventMgr } from "../GUI/EventMgr.js"; // Triggers.cpp:4314 — TouchInputEnabled static
import {
	getAmbientManager,
	getDeathVarFormat as interfaceGetDeathVarFormat,
} from "../Interface.js";
import { IE_INV_ITEM, Inventory, SLOT, SLOT_EFFECT } from "../Inventory.js";
import { Modal } from "../Scriptable/Actor.js";
import { CONT_DISABLED } from "../Scriptable/Container.js";
import { Highlightable } from "../Scriptable/Highlightable.js"; // Triggers.cpp:4901 As<Highlightable>
import { ACT, MAX_INTERACT } from "../Scriptable/PCStatStruct.js";
import { IF, INFO_DOOR, TRAP, TRIGGER } from "../Scriptable/Scriptable.js";
import { GAMVersion } from "../versions.js";
import {
	diffCore,
	getHappiness,
	getHPPercent,
	getPolygon2DA,
	getReaction,
	hasItemCore,
	numBouncingSpellLevelCore,
	numImmuneToSpellLevelCore,
	numItemsCore,
	overrideStatsIDS,
	seeCore,
	setMarkedSpell,
	storeHasItemCore,
} from "./GSUtils.js";
import { getActorObject } from "./Matching.js";
import { TF_PRECOMPILED } from "./ScriptFlags.js";

const { ST_ACTOR, ST_AREA, ST_DOOR, ST_PROXIMITY, ST_TRAVEL, ST_TRIGGER, ST_CONTAINER } =
	ScriptableType;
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
 * active class (`actor->GetActiveClass()`); a *_ALL group (202–209) sums the
 * member class levels (`actor->Get<X>Level()`, which already fold disabled
 * dual-classes through GetClassLevel). r1485: these read `actor.services.<name>`
 * — names the actor carries itself and no service object ever provided, so
 * every Class()/CLASS.* match was false.
 */
function idclass(actor, parameter, iwd2) {
	if (parameter < 202 || parameter > 209) {
		return parameter === actor.getActiveClass();
	}
	const classes = iwd2 ? allIwd2Classes : allBgClasses;
	const lvl = (name) => actor[name]?.() ?? 0;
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

/** ID_Class (Objects.cpp:1315–1322). */
export function idClass(actor, parameter) {
	return idclass(actor, parameter, actor.third);
}

/**
 * ID_ClassMask (Objects.cpp:1326–1337): IE_CLASS holds one class, so build a mask — the
 * active class's bit first, then every class the actor has.
 */
export function idClassMask(actor, parameter) {
	// maybe we're lucky...
	const value = actor.getActiveClass();
	if (parameter & (1 << (value - 1))) return 1;
	// otherwise iterate over all the classes
	if (parameter & actor.getClassMask()) return 1;
	return 0;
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

const numCreaturesEqual = numCreatures((count, value) => count === value);
const numCreaturesLT = numCreatures((count, value) => count < value);
const numCreaturesGT = numCreatures((count, value) => count > value);

/** NumCreaturesAt/GT/LTMyLevel (Triggers.cpp:2416–2479). */
function numCreaturesAtLevel(compare) {
	return (sender, trigger, runtime) => {
		const actor = asActor(sender);
		if (!actor) return 0;
		const count = trigger.int0Parameter
			? runtime.matching.getObjectLevelCount(sender, trigger)
			: runtime.matching.getObjectCount(sender, trigger);
		return Number(compare(count, actor.getXPLevel(true) | 0));
	};
}

/** NumCreatureVsParty/GT/LT (Triggers.cpp:2481–2500). */
function numCreaturesVsParty(compare) {
	return (sender, trigger, runtime) => {
		const { matching } = runtime;
		const count = matching.getObjectCount(sender, trigger);
		const partySize = matching.game?.getPartySize(true) ?? 0;
		return Number(compare(count - partySize, trigger.int0Parameter));
	};
}

const numCreaturesVsPartyEqual = numCreaturesVsParty((count, value) => count === value);
const numCreaturesVsPartyGT = numCreaturesVsParty((count, value) => count > value);
const numCreaturesVsPartyLT = numCreaturesVsParty((count, value) => count < value);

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

const invOf = (actor) => actor.inventory;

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
/** core->CheckItemType (Interface.cpp:3019–3022): the item TYPE's slot mask. (This used
 * querySlotType(item.ItemType) — a slot-table read at an index equal to the item type — so
 * every carried item counted as a bag and its "store" was opened.) */
function bagChecker(inv) {
	const { checkItemType } = inv.svc();
	return (item, slotType) => checkItemType(item, slotType);
}

/** PartyHasItem (Triggers.cpp:1218–1232) — the alive party's inventories, recursing into
 * bags through `HasItemCore`. `Actor.cpp:7311` asks the same question for the PST
 * Shadow-Mark AC bonus (with flags 0), so the law lives here once and both callers share
 * it (r1702 S2). `gameDataFor` keeps the trigger's per-actor item cache resolution. */
export function partyHasItemCore(game, resref, flags, gameDataFor) {
	let i = game?.getPartySize(true) ?? 0;
	while (i--) {
		const actor = game.getPC(i, true);
		if (!actor) continue;
		const inv = invOf(actor);
		if (hasItemCore(inv, resref, flags >>> 0, gameDataFor(actor), bagChecker(inv))) return 1;
	}
	return 0;
}

// Script records carry raw string0; C++ exposes the same field as a ResRef.
const triggerResRef = (trigger) =>
	(trigger.resref0Parameter ?? trigger.string0Parameter ?? "").slice(0, RESREF_SIZE);

function hasItemTrigger(sender, trigger, runtime) {
	const ref = triggerResRef(trigger);
	const scr = runtime.matching.getScriptableFromObject(sender, trigger);
	if (!scr) return 0;
	const gd = itemGameData(scr, runtime);
	if (ref === "") {
		// HasItemType: itemflag.ids bits (IE_ITEM_*), negate=1
		const actor = asActor(scr);
		if (!actor) return 0;
		const inv = invOf(actor);
		if (!inv) return 0;
		const creFlags = trigger.int1Parameter ? IE_INV_ITEM.DESTRUCTIBLE : 0;
		return hasItemCore(inv, "", creFlags, gd, bagChecker(inv), trigger.int0Parameter, 1) ? 1 : 0;
	}
	const inv = inventoryOf(scr);
	return inv && hasItemCore(inv, ref, trigger.int0Parameter, gd, bagChecker(inv)) ? 1 : 0;
}

function hasItemSlotTrigger(sender, trigger, runtime) {
	const actor = resolveActor(sender, trigger, runtime);
	return actor && invOf(actor)?.hasItemInSlot(triggerResRef(trigger), trigger.int0Parameter >>> 0)
		? 1
		: 0;
}

function hasItemEquippedTrigger(sender, trigger, runtime) {
	const ref = triggerResRef(trigger);
	const actor = resolveActor(sender, trigger, runtime);
	if (!actor) return 0;
	const inv = invOf(actor);
	if (!inv) return 0;
	let skip = 0;
	let slot = inv.findItem(ref, IE_INV_ITEM.UNDROPPABLE);
	while (slot !== -1) {
		if (!inv.inBackpack(slot) && slot !== Inventory.getMagicSlot()) return 1;
		slot = inv.findItem(ref, IE_INV_ITEM.UNDROPPABLE, ++skip);
	}
	return 0;
}

function hasItemEquippedRealTrigger(sender, trigger, runtime) {
	const ref = triggerResRef(trigger);
	const actor = resolveActor(sender, trigger, runtime);
	if (!actor) return 0;
	const inv = invOf(actor);
	if (!inv) return 0;
	const firstWeaponSlot = Inventory.getWeaponSlot();
	let skip = 0;
	let slot = inv.findItem(ref, IE_INV_ITEM.UNDROPPABLE);
	while (slot !== -1) {
		if (slot >= firstWeaponSlot && slot <= firstWeaponSlot + 3) {
			if (inv.getSlotItem(slot).Flags & IE_INV_ITEM.EQUIPPED) return 1;
		} else if (!inv.inBackpack(slot) && slot !== Inventory.getMagicSlot()) {
			return 1;
		}
		slot = inv.findItem(ref, IE_INV_ITEM.UNDROPPABLE, ++skip);
	}
	return 0;
}

/** Sum of a resref's stack counts across the living party (NumItemsParty). */
function partyItemCount(trigger, runtime, checkBags) {
	const game = runtime.matching.game;
	const ref = triggerResRef(trigger);
	let cnt = 0;
	let i = game?.getPartySize(true) ?? 0;
	while (i--) {
		const actor = game.getPC(i, true);
		if (!actor) continue;
		cnt += invOf(actor)?.countItems(ref, true, checkBags) ?? 0;
	}
	return cnt;
}

const numItemsEqual = (s, t, r) => Number(numItemsCore(s, t, r.matching) === t.int0Parameter);
const numItemsGT = (s, t, r) => Number(numItemsCore(s, t, r.matching) > t.int0Parameter);
const numItemsLT = (s, t, r) => Number(numItemsCore(s, t, r.matching) < t.int0Parameter);
const partyItemsEqual = (_s, t, r) => Number(partyItemCount(t, r, true) === t.int0Parameter);
const partyItemsGT = (_s, t, r) => Number(partyItemCount(t, r, true) > t.int0Parameter);
const partyItemsLT = (_s, t, r) => Number(partyItemCount(t, r, true) < t.int0Parameter);

/** NumKilledByParty/GT/LT (Triggers.cpp:4781–4803). */
function numKilledByParty(compare) {
	return (_sender, trigger, runtime) => {
		const stats = runtime.matching.game?.getPC(0, false)?.PCStats;
		return stats ? Number(compare(stats.KillsTotalCount | 0, trigger.int0Parameter)) : 0;
	};
}

/** NumTimesInteractedObject/GT/LT (Triggers.cpp:1443–1491). */
function timesInteractedWithObject(compare) {
	return (sender, trigger, runtime) => {
		if (!asActor(sender)) return 0;
		const target = resolveActor(sender, trigger, runtime);
		if (!target) return 0;
		const count = runtime.variables.checkVariable(sender, target.getScriptName(), "LOCALS");
		return Number(compare(count >>> 0, trigger.int0Parameter >>> 0));
	};
}

const bookOf = (actor) => actor.spellbook ?? actor.services.spellbook;

/** HaveSpell (Triggers.cpp:1274–1291) and HaveSpellRES. A name comes first: until 798691ec0 (2026-12)
 * upstream asked for a marked spell before it, and HaveSpellRES was always false (HAVESPELL-1). */
function haveSpell(sender, trigger) {
	const actor = asActor(sender);
	if (!actor) return 0;
	const book = bookOf(actor);
	const ref = triggerResRef(trigger);
	if (ref) return book?.haveSpell(ref, 0) ? 1 : 0;
	const spellNum = trigger.int0Parameter || actor.objects.LastMarkedSpell;
	return spellNum && book?.haveSpellById(spellNum, 0) ? 1 : 0;
}

/** KnowSpell (Triggers.cpp:1328–1340) checks known spells, including spent ones. */
function knowSpell(sender, trigger) {
	const actor = asActor(sender);
	if (!actor) return 0;
	const book = bookOf(actor);
	const ref = triggerResRef(trigger);
	return (ref ? book?.knowSpell(ref) : book?.knowSpellById(trigger.int0Parameter)) ? 1 : 0;
}

/** NumDead/NumDeadGT/NumDeadLT's variable (Triggers.cpp:624–665): KAPUTZ reads the
 * string0 name directly; otherwise the death-var format is applied. Upstream ignores
 * Format's return here (no length check — only Dead() logs it, see deadVarFormat). */
function deathVar(sender, trigger, runtime) {
	if (runtime.hasFeature(GFFlags.HAS_KAPUTZ)) {
		return runtime.variables.checkVariable(sender, trigger.string0Parameter, "KAPUTZ") >>> 0;
	}
	const fmt = interfaceGetDeathVarFormat(); // Triggers.cpp:632–660 Interface::GetDeathVarFormat
	const name = fmt.replace("{}", trigger.string0Parameter);
	return runtime.variables.checkVariable(sender, name, "GLOBAL") >>> 0;
}

/** Dead's variable format (Triggers.cpp:1813–1830): KAPUTZ appends "_DEAD", otherwise
 * the death-var format; ieVariable::Format fails past 32 chars (CString.h:155–165,
 * FixedSizeString<32>) — upstream logs the ERROR and queries the truncated name. */
function deadVarFormat(sender, trigger, runtime) {
	const kaputz = runtime.hasFeature(GFFlags.HAS_KAPUTZ);
	let name = kaputz
		? `${trigger.string0Parameter}_DEAD` // Triggers.cpp:1820
		: interfaceGetDeathVarFormat().replace("{}", trigger.string0Parameter); // :1822
	if (name.length > IE_VARIABLE_SIZE) {
		(runtime.log ?? defaultRuntimeLog)(
			"error",
			`Scriptname ${trigger.string0Parameter} (sender: ${sender?.getScriptName?.() ?? ""}) is too long for generating death globals!`,
		); // Triggers.cpp:1828
		name = name.slice(0, IE_VARIABLE_SIZE); // Format truncates at the NUL — CString.h:160
	}
	return runtime.variables.checkVariable(sender, name, kaputz ? "KAPUTZ" : "GLOBAL");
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

const clickedTrigger = objectEventTrigger(TRIGGER.clicked); // Triggers.cpp:1704–1707
const openFailedTrigger = objectEventTrigger(TRIGGER.failedtoopen); // Triggers.cpp:1730–1733

/** AttackedBy (Triggers.cpp:3395–3403) also dispatches under PST AssaltedBy. */
function attackedBy(sender, trigger, runtime) {
	const match = sender.matchTriggerWithObject(
		TRIGGER.attackedby,
		trigger.objectParameter,
		trigger.int0Parameter,
	);
	const target = runtime.matching.getScriptableFromObject(sender, trigger);
	if (match && target && target !== sender && sender.Type === ST_ACTOR) {
		sender.objects.LastMarked = target.getGlobalID();
	}
	return Number(match);
}

// helptype.ids indexes (Triggers.cpp:3458–3484).
const helpStats = [
	null,
	IE.IE_EA,
	IE.IE_GENERAL,
	IE.IE_RACE,
	IE.IE_CLASS,
	IE.IE_SPECIFIC,
	IE.IE_SEX,
	IE.IE_ALIGNMENT,
];

/** AreaCheck (Triggers.cpp:2816–2825) compares the sender's map to a ResRef. */
function areaCheck(sender, trigger) {
	const areaRef = (trigger.resref0Parameter ?? trigger.string0Parameter ?? "").slice(
		0,
		RESREF_SIZE,
	);
	return Number(sender.getCurrentArea()?.getScriptRef().toLowerCase() === areaRef.toLowerCase());
}

/** AreaStartsWith (Triggers.cpp:2862–2879) uses full ResRef equality (CString.h:184–190). */
function areaStartsWith(sender, trigger, runtime) {
	const target = runtime.matching.getScriptableFromObject(sender, trigger);
	const areaRef = (trigger.resref0Parameter ?? trigger.string0Parameter ?? "").slice(
		0,
		RESREF_SIZE,
	);
	// Detached targets have no current area to compare.
	return Number(
		target?.getCurrentArea()?.getScriptRef().toLowerCase() === (areaRef || "ar30").toLowerCase(),
	);
}

/** CalledByName (Triggers.cpp:3210–3222) matches the actor's scripting name. */
function calledByName(sender, trigger, runtime) {
	const actor = resolveActor(sender, trigger, runtime);
	const name = (trigger.variable0Parameter ?? trigger.string0Parameter ?? "").slice(
		0,
		IE_VARIABLE_SIZE,
	);
	return Number(actor?.getScriptName().toLowerCase() === name.toLowerCase());
}

/** ModalState (Triggers.cpp:3910–3928) defaults to sender without an object. */
function modalState(sender, trigger, runtime) {
	const actor = trigger.objectParameter ? resolveActor(sender, trigger, runtime) : asActor(sender);
	return Number(actor?.Modal.State === (trigger.int0Parameter & 0xffff)); // Modal : ieWord (Actor.h:50)
}

/** MovementRate/GT/LT (Triggers.cpp:4341–4384) compare signed base rate, or zero if immobile. */
function movementRateCompare(compare) {
	return (sender, trigger, runtime) => {
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		const baseRate = actor.getBase(IE.IE_MOVEMENTRATE) | 0;
		return Number(compare(actor.immobile() ? 0 : baseRate, trigger.int0Parameter));
	};
}

/** Internal/GT/LT (Triggers.cpp:3145–3188) compare a signed internal stat. */
function internalStatCompare(compare) {
	return (sender, trigger, runtime) => {
		const index = trigger.int0Parameter >>> 0;
		if (index > 15) return 0;
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		return Number(compare(actor.getStat(IE.IE_INTERNAL_0 + index) | 0, trigger.int1Parameter));
	};
}

/** ClassLevel/LevelInClass (Triggers.cpp:2698–2787) use opposite operand orders. */
function classLevelCompare(compare, levelFirst = false) {
	return (sender, trigger, runtime) => {
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		const { int0Parameter, int1Parameter } = trigger;
		const classID = levelFirst ? int1Parameter : int0Parameter;
		const wanted = levelFirst ? int0Parameter : int1Parameter;
		return Number(compare(actor.getLevelInClass(classID) >>> 0, wanted >>> 0));
	};
}

/** UnselectableVariable family (Triggers.cpp:2789–2814) also accepts non-actors. */
function unselectableCompare(compare) {
	return (sender, trigger, runtime) => {
		const target = runtime.matching.getScriptableFromObject(sender, trigger);
		if (!target) return 0;
		return Number(compare(target.UnselectableTimer >>> 0, trigger.int0Parameter >>> 0));
	};
}

/** CombatCounter family (Triggers.cpp:3292–3305) compares unsigned ticks. */
function combatCounterCompare(compare) {
	return (_sender, trigger, runtime) =>
		Number(compare(runtime.matching.game?.combatCounter >>> 0, trigger.int0Parameter >>> 0));
}

/** Range (Triggers.cpp:1535–1580) — squared distance vs (int0+1)^2, DiffMode int1.
 * Both ends are SearchmapPoints (tile units): actors use SMPos and mark LastMarked;
 * InfoPoints with UsePoint on use it; doors use GetClosestApproach (:1546–1572). */
function rangeTrigger(sender, trigger, runtime) {
	const scr = runtime.matching.getScriptableFromObject(sender, trigger);
	if (!scr) return 0;
	if (sender.getCurrentArea() !== scr.getCurrentArea()) return 0;
	let senderPos;
	switch (sender.Type) {
		case ST_ACTOR:
			sender.objects.LastMarked = scr.getGlobalID();
			senderPos = sender.SMPos ?? new SearchmapPoint(sender.Pos);
			break;
		case ST_PROXIMITY:
		case ST_TRAVEL:
		case ST_TRIGGER:
			senderPos = new SearchmapPoint(sender.getUsePoint?.() ? sender.UsePoint : sender.Pos);
			break;
		case ST_DOOR:
			senderPos = new SearchmapPoint(sender.getClosestApproach?.(sender)?.point ?? sender.Pos);
			break;
		default:
			senderPos = new SearchmapPoint(sender.Pos);
	}
	const distance = squaredDistance(senderPos, new SearchmapPoint(scr.Pos));
	// Triggers.cpp:1576 — `(int0Parameter + 1) * (int0Parameter + 1)` is an `int` product, so it
	// wraps; JS doubles do not (int0 65535 → bound 0 upstream, 4 294 836 224 here). Unreachable
	// in stock content (4,751 Range instances, int0 1…75) and still the oracle's arithmetic
	// (R26-T1, r2116).
	const reach = trigger.int0Parameter + 1;
	const bound = Math.imul(reach, reach) | 0;
	if (diffCore(distance, bound, trigger.int1Parameter)) {
		sender.setLastTrigger(TRIGGER.range, scr.getGlobalID());
		return 1;
	}
	return 0;
}

/** LOS (Triggers.cpp:2393–2404) checks perception, then Range. */
function lineOfSightTrigger(sender, trigger, runtime) {
	const see = seeCore(sender, trigger, runtime.hasFeature(GFFlags.RULES_3ED) ? 3 : 5, runtime);
	return see ? rangeTrigger(sender, trigger, runtime) : 0;
}

/** XP family (Triggers.cpp:2101–2140) — unsigned IE_XP on the resolved target. */
function xpCompare(compare) {
	return (sender, trigger, runtime) => {
		const actor = resolveActor(sender, trigger, runtime);
		if (!actor) return 0;
		return compare(actor.getStat(IE.IE_XP) >>> 0, trigger.int0Parameter >>> 0) ? 1 : 0;
	};
}

/** NearSavedLocation (Triggers.cpp:1661–1687), shared by its PST:EE name (PSTEE-5). */
const nearSavedLocation = (sender, trigger, runtime) => {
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
};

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
	// InParty / InPartyAllowDead (Triggers.cpp:326–338) — `inparty` passes the game's own
	// IN_PARTY_ALLOWS_DEAD feature (`Triggers.cpp:328`), which is 1 for every game except BG2
	// (`globals.js:96`, "all except bg2"); a dead PC therefore keeps `InParty(Myself)` true and
	// their AI/dialog blocks keep running there. Found-issues TRG-1, r2091.
	[
		"inparty",
		(sender, trigger, runtime) =>
			inParty(runtime.hasFeature(GFFlags.IN_PARTY_ALLOWS_DEAD))(sender, trigger, runtime),
		0,
	],
	// PartyScriptsActive() (PST:EE 0x40FC). Port deviation (PSTEE-16, owner directive 2026-12-14,
	// AGENTS.md rule 25): IESDP lists it undescribed; every use guards a party member's AI script
	// (PCMORTE, PCANNAH, …: InParty(Myself) PartyScriptsActive() ActionListEmpty()), so it reads the
	// party-AI toggle GemRB keeps in Game::ControlStatus (CS_PARTY_AI, Game.h:68; Scriptable.cpp:337).
	[
		"partyscriptsactive",
		(_sender, _trigger, runtime) => ((runtime.matching.game?.controlStatus ?? 0) & 1 ? 1 : 0),
		0,
	],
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
			// Triggers.cpp:1814–1830: the variable0 path applies the KAPUTZ "_DEAD" /
			// death-var format with the ieVariable length ERROR (deadVarFormat)
			if (trigger.string0Parameter) {
				const value = deadVarFormat(sender, trigger, runtime);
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
	// ExtendedStateCheck (Triggers.cpp:2581–2595) is registered further below —
	// unlike StateCheck it must NOT SetLastTrigger; the duplicate entry that did
	// was removed (it shadowed the correct one via findLink's first match).
	// Race / Gender (Triggers.cpp:1898–1927), General / Specifics (Triggers.cpp:471–505)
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
			// Triggers.cpp:3965–3979 — the shared band law (globals.js timeOfDay).
			return timeOfDay(hour, trigger.int0Parameter);
		},
		0,
	],
	// NumCreatures / NumCreaturesLT / NumCreaturesGT (Triggers.cpp:2406–2470) are registered
	// under the singular names only (GameScript.cpp:314–316). r1708: the plural spellings were
	// port inventions that upstream's FindLink would report as unknown.
	["numcreature", numCreaturesEqual, 0],
	// NumCreatureLT — verified, unit-tested (r1830-count-triggers.test.js).
	["numcreaturelt", numCreaturesLT, 0],
	// NumCreatureGT — verified, unit-tested (r1830-count-triggers.test.js).
	["numcreaturegt", numCreaturesGT, 0],
	// NumCreaturesAtMyLevel (Triggers.cpp:2416–2431) — verified, unit-tested (r1830-count-triggers.test.js).
	["numcreaturesatmylevel", numCreaturesAtLevel((count, level) => count === level), 0],
	// NumCreaturesLTMyLevel (Triggers.cpp:2440–2455) — verified, unit-tested (r1830-count-triggers.test.js).
	["numcreaturesltmylevel", numCreaturesAtLevel((count, level) => count < level), 0],
	// NumCreaturesGTMyLevel (Triggers.cpp:2464–2479) — verified, unit-tested (r1830-count-triggers.test.js).
	["numcreaturesgtmylevel", numCreaturesAtLevel((count, level) => count > level), 0],
	// NumCreatureVsParty (Triggers.cpp:2481–2486) — verified, unit-tested (r1830-count-triggers.test.js).
	["numcreaturevsparty", numCreaturesVsPartyEqual, 0],
	// NumCreatureVsPartyGT (Triggers.cpp:2488–2493) — verified, unit-tested (r1830-count-triggers.test.js).
	["numcreaturevspartygt", numCreaturesVsPartyGT, 0],
	// NumCreatureVsPartyLT (Triggers.cpp:2495–2500) — verified, unit-tested (r1830-count-triggers.test.js).
	["numcreaturevspartylt", numCreaturesVsPartyLT, 0],
	// PartyLevelVs aliases NumCreatureVsParty (GameScript.cpp:384–386) — verified, unit-tested (r1830-count-triggers.test.js).
	["partylevelvs", numCreaturesVsPartyEqual, 0],
	// PartyLevelVsGT — verified, unit-tested (r1830-count-triggers.test.js).
	["partylevelvsgt", numCreaturesVsPartyGT, 0],
	// PartyLevelVsLT — verified, unit-tested (r1830-count-triggers.test.js).
	["partylevelvslt", numCreaturesVsPartyLT, 0],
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
			// Triggers.cpp:3581–3587 — `ieDword diff` then `diff + 1`, an unsigned add
			// (R26-T2, r2116). The dictionary value is 0..5, so this only wraps on a mod.
			const diff = ((runtime.matching.game?.difficulty ?? 0) + 1) >>> 0;
			// hack for compatibility: mode 0 means EQUALS
			const mode = trigger.int1Parameter || DiffMode.EQUALS;
			return diffCore(diff, trigger.int0Parameter >>> 0, mode) ? 1 : 0;
		},
		0,
	],
	[
		"difficultygt",
		(_sender, trigger, runtime) =>
			((runtime.matching.game?.difficulty ?? 0) + 1) >>> 0 > trigger.int0Parameter >>> 0 ? 1 : 0,
		0,
	],
	[
		"difficultylt",
		(_sender, trigger, runtime) =>
			((runtime.matching.game?.difficulty ?? 0) + 1) >>> 0 < trigger.int0Parameter >>> 0 ? 1 : 0,
		0,
	],
	// HotKey (Triggers.cpp:3287–3290)
	[
		"hotkey",
		(sender, trigger) => (sender.matchTrigger(TRIGGER.hotkey, trigger.int0Parameter) ? 1 : 0),
		0,
	],
	["combatcounter", combatCounterCompare((counter, value) => counter === value), 0], // Triggers.cpp:3292–3295
	// CombatCounterGT (Triggers.cpp:3297–3300) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["combatcountergt", combatCounterCompare((counter, value) => counter > value), 0],
	// CombatCounterLT (Triggers.cpp:3302–3305) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["combatcounterlt", combatCounterCompare((counter, value) => counter < value), 0],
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
	["los", lineOfSightTrigger, 0],
	// InView = the registration row at GameScript.cpp:240, aliasing LOS — verified, unit-tested (r1831-alias-triggers.test.js, perception.test.js).
	["inview", lineOfSightTrigger, 0],
	// --- plain event triggers (MatchTrigger) ---
	["wasindialog", eventTrigger(TRIGGER.wasindialog), 0], // Triggers.cpp:849
	["die", eventTrigger(TRIGGER.die), 0], // Triggers.cpp:1873
	["tookdamage", eventTrigger(TRIGGER.tookdamage), 0], // Triggers.cpp:3405
	["namelessbitthedust", eventTrigger(TRIGGER.namelessbitthedust), 0], // Triggers.cpp:1888
	// TargetUnreachable (Triggers.cpp:2977–2980) — verified, unit-tested (r1834-event-triggers.test.js).
	["targetunreachable", eventTrigger(TRIGGER.targetunreachable), 0],
	// --- object event triggers (MatchTriggerWithObject) ---
	["walkedtotrigger", objectEventTrigger(TRIGGER.walkedtotrigger), 0], // Triggers.cpp:1699
	["clicked", clickedTrigger, 0], // Triggers.cpp:1704
	// TriggerClick = the registration row at GameScript.cpp:464, dispatching Clicked — verified, unit-tested (r1834-event-triggers.test.js).
	["triggerclick", clickedTrigger, 0],
	["disarmed", objectEventTrigger(TRIGGER.disarmed), 0], // Triggers.cpp:1709
	["stealfailed", objectEventTrigger(TRIGGER.stealfailed), 0], // Triggers.cpp:1715
	["pickpocketfailed", objectEventTrigger(TRIGGER.pickpocketfailed), 0], // Triggers.cpp:1720
	["picklockfailed", objectEventTrigger(TRIGGER.picklockfailed), 0], // Triggers.cpp:1725
	["openfailed", openFailedTrigger, 0], // Triggers.cpp:1730
	// FailedToOpen = the registration row at GameScript.cpp:147, dispatching OpenFailed — verified, unit-tested (r1834-event-triggers.test.js).
	["failedtoopen", openFailedTrigger, 0],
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
	["attackedby", attackedBy, 0], // Triggers.cpp:3395–3403
	// PST AssaltedBy alias (GameScript.cpp:72) — verified, unit-tested (r1836-help-misc-triggers.test.js).
	["assaltedby", attackedBy, 0],
	// Help (Triggers.cpp:3499–3508) — verified, unit-tested (r1836-help-misc-triggers.test.js).
	[
		"help",
		(sender, trigger, runtime) => {
			const match = sender.matchTriggerWithObject(TRIGGER.help, trigger.objectParameter);
			const target = runtime.matching.getScriptableFromObject(sender, trigger);
			if (match && target && sender.Type === ST_ACTOR) {
				sender.objects.LastMarked = target.getGlobalID();
			}
			return Number(match);
		},
		0,
	],
	// HelpEX (Triggers.cpp:3440–3497) — verified, unit-tested (r1836-help-misc-triggers.test.js).
	[
		"helpex",
		(sender, trigger, runtime) => {
			if (sender.Type !== ST_ACTOR) return 0;
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const help = sender.getCurrentArea()?.getActorByGlobalID(actor.objects.LastHelp);
			const stat = helpStats[trigger.int0Parameter];
			if (!help || stat == null) return 0;
			const match =
				stat === IE.IE_CLASS
					? actor.getActiveClass() === help.getActiveClass()
					: actor.getStat(stat) === help.getStat(stat);
			if (match) sender.objects.LastMarked = actor.getGlobalID();
			return Number(match);
		},
		0,
	],
	["hitby", objectEventTrigger(TRIGGER.hitby, true), 0], // Triggers.cpp:3410
	["heard", objectEventTrigger(TRIGGER.heard, true), 0], // Triggers.cpp:3415
	["detected", objectEventTrigger(TRIGGER.detected, true), 0], // Triggers.cpp:3420
	["receivedorder", objectEventTrigger(TRIGGER.receivedorder, true), 0], // Triggers.cpp:3510
	["joins", objectEventTrigger(TRIGGER.joins), 0], // Triggers.cpp:3515
	["leaves", objectEventTrigger(TRIGGER.leaves), 0], // Triggers.cpp:3520
	// TrapTriggered (Triggers.cpp:3307–3310) — verified, unit-tested (r1834-event-triggers.test.js).
	["traptriggered", objectEventTrigger(TRIGGER.traptriggered), 0],
	// TurnedBy (Triggers.cpp:4267–4270) — verified, unit-tested (r1834-event-triggers.test.js).
	["turnedby", objectEventTrigger(TRIGGER.turnedby), 0],
	// SpellCast (Triggers.cpp:4216–4219) — verified, unit-tested (r1834-event-triggers.test.js).
	["spellcast", objectEventTrigger(TRIGGER.spellcast, true), 0],
	// SpellCastPriest (Triggers.cpp:4221–4224) — verified, unit-tested (r1834-event-triggers.test.js).
	["spellcastpriest", objectEventTrigger(TRIGGER.spellcastpriest, true), 0],
	// SpellCastInnate (Triggers.cpp:4226–4229) — verified, unit-tested (r1834-event-triggers.test.js).
	["spellcastinnate", objectEventTrigger(TRIGGER.spellcastinnate, true), 0],
	// SpellCastOnMe (Triggers.cpp:4231–4234) — verified, unit-tested (r1834-event-triggers.test.js).
	["spellcastonme", objectEventTrigger(TRIGGER.spellcastonme, true), 0],
	// SecretDoorDetected (Triggers.cpp:4840–4850) — verified, unit-tested (r1834-event-triggers.test.js).
	[
		"secretdoordetected",
		(sender, trigger, runtime) => {
			const door = runtime.matching.getScriptableFromObject(sender, trigger);
			if (door?.Type !== ST_DOOR) return 0;
			if (!sender.matchTrigger(TRIGGER.secreddoordetected, door.getGlobalID())) return 0;
			// Triggers.cpp:4847 — `door->IsOpen() == parameters->int0Parameter` promotes the
			// bool to int in C++; under `===` the boolean never equals the number, so this
			// trigger could not fire at all (r1834 ST-1).
			return Number(door.isOpen()) === trigger.int0Parameter >>> 0 ? 1 : 0;
		},
		0,
	],
	["areacheck", areaCheck, 0], // Triggers.cpp:2816–2825
	// CreatureInArea = the registration row at GameScript.cpp:122, aliasing AreaCheck — verified, unit-tested (r1831-alias-triggers.test.js, area-xp-triggers.test.js).
	["creatureinarea", areaCheck, 0],
	// AreaCheckObject (Triggers.cpp:2827–2842) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	[
		"areacheckobject",
		(sender, trigger, runtime) => {
			const target = runtime.matching.getScriptableFromObject(sender, trigger);
			return Number(
				target?.getCurrentArea()?.getScriptRef().toLowerCase() ===
					(trigger.string0Parameter ?? "").toLowerCase(),
			);
		},
		0,
	],
	// CurrentAreaIs (Triggers.cpp:2845–2858) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	[
		"currentareais",
		(sender, trigger, runtime) => {
			const target = runtime.matching.getScriptableFromObject(sender, trigger);
			// Triggers.cpp:2849 — `ResRef::Format("AR{:04d}", parameters->int0Parameter)`, and the
			// field is a signed `int` (GameScript.h:148), so a negative int0 formats sign-aware
			// ("ar-001"). r1835 briefly changed this to an unsigned format; ST-2 is disproven.
			const number = trigger.int0Parameter;
			const digits = String(Math.abs(number));
			const formatted = number < 0 ? `-${digits.padStart(3, "0")}` : digits.padStart(4, "0");
			const areaRef = `ar${formatted}`.slice(0, RESREF_SIZE);
			// Detached targets have no current area to compare.
			return Number(target?.getCurrentArea()?.getScriptRef().toLowerCase() === areaRef);
		},
		0,
	],
	// InWatchersKeep (Triggers.cpp:2862–2879, GameScript.cpp:241) — verified, unit-tested (r1831-alias-triggers.test.js).
	["inwatcherskeep", areaStartsWith, 0],
	// Long Watcher's Keep alias (GameScript.cpp:62) — verified, unit-tested (r1831-alias-triggers.test.js).
	["amiinwatcherskeeppleaseignorethelackofapostophe", areaStartsWith, 0],
	// AreaCheckAllegiance (Triggers.cpp:4868–4879) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	[
		"areacheckallegiance",
		(sender, trigger) =>
			sender.getCurrentArea()?.actors.some(
				(actor) =>
					// Port deviation (owner directive 2026-12-23): upstream counts corpses too. Every
					// shipped use asks who is left standing (OHBVIC01.BCS waits for no ENEMY, 255,
					// before it ends an arena fight; DORN.BCS likewise), so the dead do not count.
					!(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) &&
					(actor.getStat(IE.IE_EA) | 0) === trigger.int0Parameter,
			)
				? 1
				: 0,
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
	["numitems", numItemsEqual, 0],
	["numitemsgt", numItemsGT, 0],
	["numitemslt", numItemsLT, 0],
	// ObjItemCountEQ = the registration row at GameScript.cpp:360 — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["objitemcounteq", numItemsEqual, 0],
	// ObjItemCountGT = the registration row at GameScript.cpp:361 — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["objitemcountgt", numItemsGT, 0],
	// ObjItemCountLT = the registration row at GameScript.cpp:362 — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["objitemcountlt", numItemsLT, 0],
	// NumItemsParty / GT / LT (Triggers.cpp:890–927) — party stack sum, bags counted.
	["numitemsparty", partyItemsEqual, 0],
	["numitemspartygt", partyItemsGT, 0],
	["numitemspartylt", partyItemsLT, 0],
	// PartyItemCountEQ = the registration row at GameScript.cpp:381 — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["partyitemcounteq", partyItemsEqual, 0],
	// PartyItemCountGT = the registration row at GameScript.cpp:382 — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["partyitemcountgt", partyItemsGT, 0],
	// PartyItemCountLT = the registration row at GameScript.cpp:383 — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["partyitemcountlt", partyItemsLT, 0],
	// TotalItemCnt / Exclude / GT / LT (Triggers.cpp:929–1018) — all items minus a resref.
	// The oracle casts the target with As<Actor> and returns 0 for non-actors (containers
	// included), unlike NumItemsCore which legitimately accepts containers.
	...["", "exclude"].flatMap((variant) => {
		const count = (s, t, r) => {
			const scr = r.matching.getScriptableFromObject(s, t);
			if (scr?.Type !== ScriptableType.ST_ACTOR) return null; // Triggers.cpp:932–935
			const inv = invOf(scr);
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
		0,
	],
	// HasItem / HasItemType (Triggers.cpp:1045–1082).
	["hasitem", hasItemTrigger, 0],
	// HasItemType = the registration row at GameScript.cpp:196, aliasing HasItem — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["hasitemtype", hasItemTrigger, 0],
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
	["hasitemslot", hasItemSlotTrigger, 0],
	// CheckItemSlot and HasItemInSlot (GameScript.cpp:97/194) — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["checkitemslot", hasItemSlotTrigger, 0],
	// HasItemInSlot aliases HasItemSlot — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["hasiteminslot", hasItemSlotTrigger, 0],
	// HasItemCategory (Triggers.cpp:4699–4727) — verified, unit-tested (r1837-item-turn-triggers.test.js).
	[
		"hasitemcategory",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const inventory = invOf(actor);
			const category = trigger.int0Parameter >>> 0;
			if (!inventory?.hasItemType(category)) return 0;
			const gameData = itemGameData(actor, runtime);
			let slot = inventory.getSlotCount();
			while (slot--) {
				const entry = inventory.getSlotItem(slot);
				if (!entry || (entry.Flags & IE_INV_ITEM.EQUIPPED) !== trigger.int1Parameter) continue;
				const item = gameData.getItem(entry.ItemResRef);
				if (!item) continue;
				const match = item.ItemType === category;
				gameData.freeItem(item, entry.ItemResRef);
				if (match) return 1;
			}
			return 0;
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
	["hasitemequipped", hasItemEquippedTrigger, 0],
	// BG2 HasItemEquiped spelling (GameScript.cpp:190) — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["hasitemequiped", hasItemEquippedTrigger, 0],
	// HasItemEquippedReal (Triggers.cpp:1176–1215) — weapon slots need EQUIPPED.
	["hasitemequippedreal", hasItemEquippedRealTrigger, 0],
	// BG2 HasItemEquipedReal spelling (GameScript.cpp:191) — verified, unit-tested (r1831-alias-triggers.test.js, stat-trigger-links.test.js).
	["hasitemequipedreal", hasItemEquippedRealTrigger, 0],
	// Acquired (Triggers.cpp:1201–1212) — sender's recently-acquired item.
	[
		"acquired",
		(sender, trigger) => {
			const actor = asActor(sender);
			return actor && invOf(actor).hasItem(trigger.resref0Parameter, IE_INV_ITEM.ACQUIRED) ? 1 : 0;
		},
		0,
	],
	// PartyHasItem (Triggers.cpp:1218–1232) — gemrb extension, inventory flags.
	[
		"partyhasitem",
		(sender, trigger, runtime) =>
			partyHasItemCore(
				runtime.matching.game,
				trigger.resref0Parameter,
				trigger.int0Parameter,
				(actor) => itemGameData(actor, runtime),
			),
		0,
	],
	// PartyHasItemIdentified (Triggers.cpp:1232–1244).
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
	// InventoryFull (Triggers.cpp:1246–1258) — no candidate inventory slot.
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
	// GameScript.cpp:187 binds `hasinnateability` to GameScript::HaveSpell with the comment
	// "these must be the same" — the name means HaveSpell, not Triggers.cpp:1260's
	// HasInnateAbility (which reads the trigger's object parameter and is never registered, so
	// upstream can only reach it through this table). Ported as the same handler, as upstream.
	["hasinnateability", haveSpell, 0],
	["havespell", haveSpell, 0], // Triggers.cpp:1274–1291
	// HaveSpellRES = the registration row at GameScript.cpp:205 — verified, unit-tested (stat-trigger-links.test.js).
	["havespellres", haveSpell, 0],
	// HaveAnySpells (Triggers.cpp:1293–1301), as of upstream df8fd3bdd (HAVESPELL-1).
	[
		"haveanyspells",
		(sender) => {
			const actor = asActor(sender);
			const book = actor && bookOf(actor);
			if (!book) return 0;
			for (let type = 0; type < book.getTypes(); type++) {
				if (book.getMemorizedSpellsCount(type, true)) return 1;
			}
			return 0;
		},
		0,
	],
	// HaveSpellParty (Triggers.cpp:1303–1326).
	[
		"havespellparty",
		(_sender, trigger, runtime) => {
			const game = runtime.matching.game;
			const ref = triggerResRef(trigger);
			let i = game?.getPartySize(true) ?? 0;
			while (i--) {
				const actor = game.getPC(i, true);
				if (!actor) continue;
				const book = bookOf(actor);
				if (ref ? book?.haveSpell(ref, 0) : book?.haveSpellById(trigger.int0Parameter, 0)) return 1;
			}
			return 0;
		},
		0,
	],
	["knowspell", knowSpell, 0], // Triggers.cpp:1328–1340
	// HaveKnownSpell = the registration row at GameScript.cpp:201 — verified, unit-tested (stat-trigger-links.test.js).
	["haveknownspell", knowSpell, 0],
	// HaveKnownSpellRES = the registration row at GameScript.cpp:202 — verified, unit-tested (stat-trigger-links.test.js).
	["haveknownspellres", knowSpell, 0],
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
	// CheckSkill / GT / LT (Triggers.cpp:2143–2268) — GetSkill(ids=true). The skillstats
	// system is ported: `skillsta.2da` fills `skillStatsTable`/`stat2SkillMap` at boot
	// (boot.js, Actor.cpp:2168–2190) and `Actor.getSkill` reads them, so the comment that
	// claimed it "rides the actor seam until ported" was stale (R17-TH-05, r2107).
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
			if (!tar) {
				// Triggers.cpp:2639–2644: the ERROR is gated on trigger-debug mode upstream
				if (inDebugMode(DebugMode.TRIGGERS))
					(runtime.log ?? defaultRuntimeLog)(
						"error",
						`Couldn't find door/container: ${trigger.objectParameter?.objectName ?? "<NULL>"}`,
					);
				return 0;
			}
			if (tar.Type === ScriptableType.ST_DOOR)
				return !tar.isOpen() === !trigger.int0Parameter ? 1 : 0;
			if (tar.Type === ScriptableType.ST_CONTAINER)
				return !tar.isLocked() === !trigger.int0Parameter ? 1 : 0;
			(runtime.log ?? defaultRuntimeLog)(
				"error",
				`OpenState: Not a door/container: ${tar.getScriptName?.() ?? ""}`,
			); // Triggers.cpp:2659
			return 0;
		},
		0,
	],
	// IsLocked (Triggers.cpp:2663–2678) — Highlightable lock state.
	[
		"islocked",
		(sender, trigger, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!tar) {
				(runtime.log ?? defaultRuntimeLog)(
					"error",
					`Couldn't find door/container 2: ${trigger.objectParameter?.objectName ?? "<NULL>"}`,
				); // Triggers.cpp:2667
				return 0;
			}
			if (typeof tar.isLocked === "function") return tar.isLocked() ? 1 : 0;
			(runtime.log ?? defaultRuntimeLog)(
				"error",
				`IsLocked: Not a door/container: ${tar.getScriptName?.() ?? ""}`,
			); // Triggers.cpp:2676
			return 0;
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
	// infopoint active; a name resolving to no scriptable falls back to the
	// ambient manager (:380–384 — ambient sound sources are "active" too).
	[
		"isactive",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!scr) {
				const name = trigger.objectParameter?.objectNameVar ?? trigger.objectParameter?.objectName;
				// Triggers.cpp:381 core->GetAmbientManager(); the runtime member was never set (CHU-96)
				return name && getAmbientManager()?.isActive?.(name) ? 1 : 0;
			}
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
	// NotStateCheck (Triggers.cpp:2596–2610) — IE_STATE_ID, marks statecheck like
	// StateCheck does (the statecheck row itself is registered above; w10 GS-11 removed
	// this shadowed copy).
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
	// ExtendedStateCheck (Triggers.cpp:2581–2595) — IE_EXTSTATE_ID, no mark.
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
	// NearSavedLocation (Triggers.cpp:1661–1687) — saved pos / HomeLocation / point var.
	["nearsavedlocation", nearSavedLocation, 0],
	// Port extension (PSTEE-5, audit-pstee-actions-triggers-2026-12-14.md): PST:EE renames classic
	// PST's NearSavedLocation(I:Range*) to NearSavedLocationPST (0x4111) beside the EE form
	// (0x40E4). GemRB's one handler already serves that signature ("EEs extend this",
	// Triggers.cpp:1660), so the PST name shares it.
	["nearsavedlocationpst", nearSavedLocation, 0],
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
	// PartyGold EQ/LT/GT (Triggers.cpp:3047–3060).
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
	// CheckPartyAverageLevel (Triggers.cpp:3844–3873): the average level of the
	// non-PC party (GetTotalPartyLevel(false) / GetPartySize(false)) compared with
	// int0Parameter under DiffMode int1Parameter. Upstream's switch falls through to a
	// final `return 1`, so the comparison is inert — kept verbatim, but the port now
	// computes the average instead of answering "always true" (w10 GS-3: if the oracle
	// ever fixes the fall-through, the port already answers correctly).
	[
		"checkpartyaveragelevel",
		(s, t, r) => {
			const game = r.matching.game;
			const count = game?.getPartySize?.(false) ?? 0;
			let level = game?.getTotalPartyLevel?.(false) ?? 0;
			if (count) level = Math.trunc(level / count); // C++ int division truncates
			switch (t.int1Parameter) {
				case DiffMode.EQUALS:
					if (level === t.int0Parameter) return 1;
					break;
				case DiffMode.LESS_THAN:
					if (level < t.int0Parameter) return 1;
					break;
				case DiffMode.GREATER_THAN:
					if (level > t.int0Parameter) return 1;
					break;
				default:
					return 0;
			}
			return 1; // Triggers.cpp:3872 — upstream's fall-through (the bug, kept)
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
		const core = kind === "bouncing" ? numBouncingSpellLevelCore : numImmuneToSpellLevelCore;
		const prefix = kind === "bouncing" ? "numbouncingspelllevel" : "numimmunetospelllevel";
		return ["", "gt", "lt"].map((suffix) => {
			const cmp =
				suffix === "" ? (a, b) => a === b : suffix === "gt" ? (a, b) => a > b : (a, b) => a < b;
			return [
				`${prefix}${suffix}`,
				(s, t, r) => Number(cmp(core(s, t, r.matching), t.int1Parameter >>> 0)),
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
			// actor->GetWeapon(false) / GetWeaponRange(false) — the actor's own
			// methods. r1485: these were read through `actor.services`, which never
			// carried them, so the range stayed 0 and only touching targets matched.
			if (actor.getWeapon(false)) range = actor.getWeaponRange(false);
			if (actor.getWeapon(true)) {
				range = Math.max(actor.getWeaponRange(true), range);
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
	// AnimState (Triggers.cpp:3250–3259) — verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"animstate",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getStance() === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// AreaFlag (Triggers.cpp:2956–2963) — verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"areaflag",
		(sender, trigger) => {
			const map = sender.getCurrentArea();
			if (!map) return 1;
			return (map.AreaFlags & trigger.int0Parameter) > 0 ? 1 : 0;
		},
		0,
	],
	// Frame (Triggers.cpp:3891–3907) — area animation frame in [int0,int1]; verified, unit-tested (stat-trigger-links-verify.test.js):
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
	// OnScreen (Triggers.cpp:3717–3725) — verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"onscreen",
		(sender, trigger, runtime) => {
			const vp = runtime.gameControl?.getViewport?.();
			if (vp && vp.pointInside(sender.Pos)) return 1;
			return 0;
		},
		0,
	],
	// CalendarDay/GT/LT (Triggers.cpp:4237–4265) — verified, unit-tested (stat-trigger-links-verify.test.js):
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
	// Summoned (Triggers.cpp:4888–4894) — verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"summoned",
		(sender, trigger, runtime) => {
			const summon = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!summon) return 0;
			return sender.matchTrigger(TRIGGER.summoned, summon.getGlobalID()) ? 1 : 0;
		},
		0,
	],
	// Reset (Triggers.cpp:4898–4905) — the trap must be a Highlightable
	// (Scriptable::As<Highlightable>), then MatchTrigger(trigger_reset, gid).
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"reset",
		(sender, trigger, runtime) => {
			const trap = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!(trap instanceof Highlightable)) return 0;
			return sender.matchTrigger(TRIGGER.reset, trap.getGlobalID()) ? 1 : 0;
		},
		0,
	],
	// InMyGroup (Triggers.cpp:4088–4104) — same IE_SPECIFIC; verified, unit-tested (stat-trigger-links-verify.test.js):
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
	// Vacant (Triggers.cpp:3606–3622) — no extended-party member left on the area; verified, unit-tested (stat-trigger-links-verify.test.js):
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
	// IsRotation (Triggers.cpp:3348–3359) — verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"isrotation",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getOrientation() === trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// ModalState (Triggers.cpp:3910–3928) — verified, unit-tested (r1831-alias-triggers.test.js).
	["modalstate", modalState, 0],
	// ModalStateObject = the registration row at GameScript.cpp:292, aliasing ModalState — verified, unit-tested (r1831-alias-triggers.test.js).
	["modalstateobject", modalState, 0],
	// MovementRate (Triggers.cpp:4341–4354) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["movementrate", movementRateCompare((rate, value) => rate === value), 0],
	// MovementRateGT (Triggers.cpp:4356–4369) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["movementrategt", movementRateCompare((rate, value) => rate > value), 0],
	// MovementRateLT (Triggers.cpp:4371–4384) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["movementratelt", movementRateCompare((rate, value) => rate < value), 0],
	// IsFacingObject (Triggers.cpp:3378–3393) — verified, unit-tested (stat-trigger-links-verify.test.js):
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
	// IsExtendedNight (Triggers.cpp:2943–2953) — verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"isextendednight",
		(sender) => {
			const map = sender.getCurrentArea();
			if (!map) return 1;
			return map.AreaType & AREA_TYPE.EXTENDED_NIGHT ? 1 : 0;
		},
		0,
	],
	// IsWeather (Triggers.cpp:3945–3953) — GemRB extension; verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"isweather",
		(sender, trigger, runtime) => {
			const weather = runtime.matching.game.weatherBits & trigger.int0Parameter;
			return weather === trigger.int1Parameter ? 1 : 0;
		},
		0,
	],
	// IsCreatureHiddenInShadows (Triggers.cpp:3931–3942) — verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"iscreaturehiddeninshadows",
		(sender) => {
			const actor = sender.Type === ST_ACTOR ? sender : null;
			if (!actor) return 0;
			return actor.Modal.State === Modal.Stealth ? 1 : 0;
		},
		0,
	],
	// IsPathCriticalObject (Triggers.cpp:3780–3791) — MC_PLOT_CRITICAL=0x2000; verified, unit-tested (stat-trigger-links-verify.test.js):
	[
		"ispathcriticalobject",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getStat(IE.IE_MC_FLAGS) & 0x2000 ? 1 : 0;
		},
		0,
	],
	// IsFacingSavedRotation (Triggers.cpp:3364–3375) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"isfacingsavedrotation",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getOrientation() === actor.getStat(IE.IE_SAVEDFACE) ? 1 : 0;
		},
		0,
	],
	// OriginalClass (Triggers.cpp:4585–4595) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"originalclass",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.wasClass(trigger.int0Parameter) ? 1 : 0;
		},
		0,
	],
	// HasDLC (Triggers.cpp:4319–4322) — always true; verified, unit-tested (stat-trigger-links-verify.test.js).
	["hasdlc", () => 1, 0],
	// StoryModeOn (Triggers.cpp:3562–3570) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	// A runtime without a game dictionary uses GemRB's default value of zero.
	[
		"storymodeon",
		(sender, trigger, runtime) => {
			return (runtime.dictionary?.get("Story Mode") ?? 0) ? 1 : 0;
		},
		0,
	],
	// IsInGuardianMantle (Triggers.cpp:4143–4154) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"isinguardianmantle",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			return actor.getStat(IE.IE_IMMUNITY) & IMM.GUARDIAN ? 1 : 0;
		},
		0,
	],
	// AreaRestDisabled (Triggers.cpp:2965–2975) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"arearestdisabled",
		(sender) => {
			const map = sender.getCurrentArea();
			if (!map) return 1;
			return map.AreaFlags & 2 /* AF_TUTORIAL (Map.h:57) */ ? 1 : 0;
		},
		0,
	],
	// FallenPaladin (Triggers.cpp:3525–3533) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"fallenpaladin",
		(sender) => (asActor(sender)?.getStat(IE.IE_MC_FLAGS) & IE.MC_FALLEN_PALADIN ? 1 : 0),
		0,
	],
	// FallenRanger (Triggers.cpp:3535–3543) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"fallenranger",
		(sender) => (asActor(sender)?.getStat(IE.IE_MC_FLAGS) & IE.MC_FALLEN_RANGER ? 1 : 0),
		0,
	],
	// IsPlayerNumber (Triggers.cpp:3726–3740) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"isplayernumber",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			const player = runtime.matching.game?.getPC(trigger.int0Parameter - 1, false);
			if (!actor || !player) return 0;
			return actor.InParty === player.InParty ? 1 : 0;
		},
		0,
	],
	// CalledByName (Triggers.cpp:3210–3222) — verified, unit-tested (r1831-alias-triggers.test.js).
	["calledbyname", calledByName, 0],
	// IsScriptName = the registration row at GameScript.cpp:261, aliasing CalledByName — verified, unit-tested (r1831-alias-triggers.test.js).
	["isscriptname", calledByName, 0],
	// Name (GameScript.cpp:299) aliases CalledByName — verified, unit-tested (r1831-alias-triggers.test.js).
	["name", calledByName, 0],
	// PCCanSeePoint (Triggers.cpp:3742–3749) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"pccanseepoint",
		(_sender, trigger, runtime) =>
			runtime.matching.game?.getCurrentArea()?.isVisible(trigger.pointParameter) ? 1 : 0,
		0,
	],
	// IsCreatureAreaFlag (Triggers.cpp:3766–3778) — verified, unit-tested (r1833-actorstate-triggers.test.js).
	[
		"iscreatureareaflag",
		(sender, trigger, runtime) =>
			resolveActor(sender, trigger, runtime)?.getStat(IE.IE_MC_FLAGS) & trigger.int0Parameter
				? 1
				: 0,
		0,
	],
	// CheckDoorFlags (Triggers.cpp:3875–3887) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	[
		"checkdoorflags",
		(sender, trigger, runtime) => {
			const door = runtime.matching.getScriptableFromObject(sender, trigger);
			return door?.Type === ST_DOOR && door.Flags & trigger.int0Parameter ? 1 : 0;
		},
		0,
	],
	// NumKilledByParty (Triggers.cpp:4781–4787) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	["numkilledbyparty", numKilledByParty((kills, value) => kills === value), 0],
	// NumKilledByPartyGT (Triggers.cpp:4789–4795) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	["numkilledbypartygt", numKilledByParty((kills, value) => kills > value), 0],
	// NumKilledByPartyLT (Triggers.cpp:4797–4803) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	["numkilledbypartylt", numKilledByParty((kills, value) => kills < value), 0],
	// NumTimesInteractedObject (Triggers.cpp:1446–1459) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	["numtimesinteractedobject", timesInteractedWithObject((count, value) => count === value), 0],
	// NumTimesInteractedObjectGT (Triggers.cpp:1462–1475) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	["numtimesinteractedobjectgt", timesInteractedWithObject((count, value) => count > value), 0],
	// NumTimesInteractedObjectLT (Triggers.cpp:1478–1491) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	["numtimesinteractedobjectlt", timesInteractedWithObject((count, value) => count < value), 0],
	// OwnsFloaterMessage (Triggers.cpp:3057–3064) — verified, unit-tested (r1835-area-counter-triggers.test.js).
	[
		"ownsfloatermessage",
		(sender, trigger, runtime) =>
			runtime.matching.getScriptableFromObject(sender, trigger)?.overHead.isDisplaying() ? 1 : 0,
		0,
	],
	// Internal (Triggers.cpp:3145–3158) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["internal", internalStatCompare((stat, value) => stat === value), 0],
	// InternalGT (Triggers.cpp:3160–3173) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["internalgt", internalStatCompare((stat, value) => stat > value), 0],
	// InternalLT (Triggers.cpp:3175–3188) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["internallt", internalStatCompare((stat, value) => stat < value), 0],
	// ClassLevel (Triggers.cpp:2698–2707) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["classlevel", classLevelCompare((level, value) => level === value), 0],
	// ClassLevelGT (Triggers.cpp:2734–2743) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["classlevelgt", classLevelCompare((level, value) => level > value), 0],
	// ClassLevelLT (Triggers.cpp:2767–2776) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["classlevellt", classLevelCompare((level, value) => level < value), 0],
	// LevelInClass (Triggers.cpp:2712–2721) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["levelinclass", classLevelCompare((level, value) => level === value, true), 0],
	// LevelInClassGT (Triggers.cpp:2745–2754) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["levelinclassgt", classLevelCompare((level, value) => level > value, true), 0],
	// LevelInClassLT (Triggers.cpp:2778–2787) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["levelinclasslt", classLevelCompare((level, value) => level < value, true), 0],
	// UnselectableVariable (Triggers.cpp:2789–2796) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["unselectablevariable", unselectableCompare((timer, value) => timer === value), 0],
	// UnselectableVariableGT (Triggers.cpp:2798–2805) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["unselectablevariablegt", unselectableCompare((timer, value) => timer > value), 0],
	// UnselectableVariableLT (Triggers.cpp:2807–2814) — verified, unit-tested (r1832-statcompare-triggers.test.js).
	["unselectablevariablelt", unselectableCompare((timer, value) => timer < value), 0],
	// AnyPCSeesEnemy (Triggers.cpp:4107–4118) — verified, unit-tested (r1836-help-misc-triggers.test.js).
	[
		"anypcseesenemy",
		(_sender, _trigger, runtime) => {
			const game = runtime.matching.game;
			let index = game?.getLoadedMapCount() ?? 0;
			while (index--) {
				if (game.getMap(index).anyPCSeesEnemy()) return 1;
			}
			return 0;
		},
		0,
	],
	// CanTurn (Triggers.cpp:4805–4817) — verified, unit-tested (r1837-item-turn-triggers.test.js).
	[
		"canturn",
		(sender, trigger, runtime) => {
			const target = resolveActor(sender, trigger, runtime);
			const actor = asActor(sender);
			if (!target || !actor) return 0;
			if (target.getStat(IE.IE_GENERAL) !== IE.GEN_UNDEAD) {
				const paladinLevel =
					target.getPaladinLevel?.() ?? target.getClassLevel(8 /* ISPALADIN (Actor.h:189) */);
				if (!paladinLevel || !idAlignment(actor, IE.AL_EVIL)) return 0;
			}
			const difference = (actor.getStat(IE.IE_TURNUNDEADLEVEL) - target.getXPLevel(true)) | 0;
			return Number(difference >= trigger.int0Parameter);
		},
		0,
	],
	// IsAnimationID = GameScript.cpp:245 ("isanimationid"), dispatched by AnimationID (Triggers.cpp:3236–3248) — verified, unit-tested (r1836-help-misc-triggers.test.js).
	[
		"isanimationid",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			return actor &&
				(actor.getStat(IE.IE_ANIMATION_ID) & 0xffff) === (trigger.int0Parameter & 0xffff)
				? 1
				: 0;
		},
		0,
	],
	// ButtonDisabled (Triggers.cpp:4855–4866) — verified, unit-tested (r1836-help-misc-triggers.test.js).
	[
		"buttondisabled",
		(sender, trigger) => {
			const actor = asActor(sender);
			const button = trigger.int0Parameter;
			// The source shift requires a bit index within the dword.
			if (!actor || button < 0 || button >= 32 || button === 14) return 0;
			return actor.getStat(IE.IE_DISABLEDBUTTON) & (1 << (button === 10 ? ACT.BARDSONG : button));
		},
		0,
	],
	// CanEquipRanged (Triggers.cpp:4819–4829) — verified, unit-tested (r1837-item-turn-triggers.test.js).
	[
		"canequipranged",
		(sender) => {
			const actor = asActor(sender);
			return actor && invOf(actor)?.canEquipRanged(-1, Inventory.getFistSlot()).ok ? 1 : 0;
		},
		0,
	],
	// CurrentAmmo (Triggers.cpp:4676–4696) — verified, unit-tested (r1837-item-turn-triggers.test.js).
	[
		"currentammo",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const inventory = invOf(actor);
			const slots = runtime.matching.game?.slotTable;
			if (!inventory || !slots) return 0;
			const equipped = inventory.getEquippedSlot();
			if (slots.querySlotEffects(equipped) !== SLOT_EFFECT.MISSILE) return 0;
			const ammoSlot = slots.findSlot(equipped);
			if (ammoSlot === -1) return 0;
			return Number(inventory.hasItemInSlot(triggerResRef(trigger), ammoSlot));
		},
		0,
	],
	// InCutSceneMode (Triggers.cpp:3066–3069) — verified, unit-tested (stat-trigger-links-verify.test.js).
	["incutscenemode", (sender, trigger, runtime) => (runtime.inCutSceneMode?.() ? 1 : 0), 0],
	// CheckAreaDiffLevel (Triggers.cpp:3572–3577) — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"checkareadifflevel",
		(sender, trigger, runtime) => {
			const map = runtime.matching.game?.getCurrentArea?.();
			if (!map) return 0;
			return map.AreaDifficulty === 1 << (trigger.int0Parameter - 1) ? 1 : 0;
		},
		0,
	],
	// NightmareModeOn (Triggers.cpp:3545–3562); also registered as
	// isheartoffurymodeon (GameScript.cpp:252). IWD reads the engine dictionary,
	// IWD2 the party HOFMode; a host without game.version keeps diff 0, matching
	// upstream on non-IWD games. — verified, unit-tested (stat-trigger-links-verify.test.js).
	...["nightmaremodeon", "isheartoffurymodeon"].map((name) => [
		name,
		(sender, trigger, runtime) => {
			const game = runtime.matching.game;
			let diff = 0;
			if (game?.version === GAMVersion.IWD) {
				diff = runtime.dictionary?.get("Nightmare Mode") ?? 0;
			} else if (game?.version === GAMVersion.IWD2) {
				diff = game?.hofMode;
			}
			return diff ? 1 : 0;
		},
		0,
	]),
	// Delay (Triggers.cpp:3955–3963) — ScriptTicks modulo; verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"delay",
		(sender, trigger) => {
			const delay = trigger.int0Parameter >>> 0;
			if (delay <= 1) return 1;
			return sender.ScriptTicks % delay <= sender.IdleTicks ? 1 : 0;
		},
		0,
	],
	// Bones (Triggers.cpp:3981–3984): Roll of (dice,size)+bonus packed in a dword;
	// dice law in Interface::Roll (Interface.cpp:2250–2265).
	// RandomStatCheck (Triggers.cpp:3987–4015) — PST delta.ids mode, not diffmode.ids;
	// unknown int1 logs and fails like upstream. — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"randomstatcheck",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			const stat = actor.getStat(trigger.int0Parameter) >>> 0;
			const packed = trigger.int2Parameter;
			const value = rollBones(runtime, (packed & 0xf000) >> 12, (packed & 0xff0) >> 8, packed & 15);
			switch (trigger.int1Parameter) {
				case 3: // DM_SET (GameScript.h:52–54)
					if (stat === value) return 1;
					break;
				case 1: // DM_LOWER
					if (stat < value) return 1;
					break;
				case 2: // DM_RAISE
					if (stat > value) return 1;
					break;
				default:
					(runtime.log ?? defaultRuntimeLog)(
						"error",
						`RandomStatCheck: unknown int parameter 1 passed: ${trigger.int1Parameter}, ignoring!`,
					);
					break;
			}
			return 0;
		},
		0,
	],
	// Unusable (Triggers.cpp:4120–4139) — sender Actor + item core; the HCStrings
	// "usable" sentinel (count) means false; the item core is freed either way.
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"unusable",
		(sender, trigger, runtime) => {
			const actor = asActor(sender);
			if (!actor) return 0;
			const gameData = itemGameData(actor, runtime);
			const ref = triggerResRef(trigger);
			const item = gameData.getItem?.(ref);
			if (!item) return 0;
			const ret = actor.unusable(item) === HCStrings.count ? 0 : 1;
			gameData.freeItem?.(item, ref, true);
			return ret;
		},
		0,
	],
	// SystemVariable_Trigger (Triggers.cpp:4191–4216; SYSV_* :4183–4186) — gemrb
	// extension: snapshots a screen/game value into a script variable.
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"systemvariable",
		(sender, trigger, runtime) => {
			const game = runtime.matching.game;
			let value;
			switch (trigger.int0Parameter) {
				case 0: {
					// SYSV_SCREENFLAGS
					const control =
						game?.getCurrentArea?.()?.services?.gameControl ?? game?.services?.gameControl;
					value = control?.getScreenFlags?.() ?? 0;
					break;
				}
				case 1: // SYSV_CONTROLSTATUS
					value = game?.controlStatus ?? 0;
					break;
				case 2: // SYSV_REPUTATION
					value = game?.reputation ?? 0;
					break;
				case 3: // SYSV_PARTYGOLD
					value = game?.partyGold ?? 0;
					break;
				default:
					return 0;
			}
			runtime.variables.setVariable(sender, trigger.string0Parameter, value);
			return 1;
		},
		0,
	],
	// UsedExit (Triggers.cpp:4276–4310) — area ResRef and exit ieVariable are both
	// case-insensitive fixed-width names (ie_types.h:103–104).
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"usedexit",
		(sender, trigger, runtime) => {
			const actor = resolveActor(sender, trigger, runtime);
			if (!actor) return 0;
			if (actor.InternalFlags & IF.USEEXIT) return 0;
			if (!actor.LastArea) return 0;
			const tm = itemGameData(actor, runtime).loadTable?.(triggerResRef(trigger));
			if (!tm) return 0;
			const count = tm.getRowCount();
			for (let i = 0; i < count; i++) {
				if (!resRefEquals(actor.LastArea, tm.queryField(i, 0))) continue;
				if (!variableEquals(actor.UsedExit, tm.queryField(i, 1))) continue;
				return 1;
			}
			return 0;
		},
		0,
	],
	// IsTouchGUI (Triggers.cpp:4312–4315) — reads EventMgr::TouchInputEnabled
	// (EventMgr.cpp:49), latched by the Interface ctor (Interface.cpp:322).
	// Headless without a video driver the static stays false, matching upstream.
	// — verified, unit-tested (touch-static-parity.test.js).
	["istouchgui", () => (EventMgr.TouchInputEnabled ? 1 : 0), 0],
	// Assign (Triggers.cpp:4620–4624) and Eval (Triggers.cpp:4648–4652): upstream
	// TODO stubs that always return 0; kept as stubs verbatim.
	["assign", () => 0, 0],
	["eval", () => 0, 0],
	// E/GT/LT (Triggers.cpp:4657–4670) — EE numeric compares fed by Eval.
	["e", (sender, trigger) => Number(trigger.int0Parameter === trigger.int1Parameter), 0],
	["gt", (sender, trigger) => Number(trigger.int0Parameter > trigger.int1Parameter), 0],
	["lt", (sender, trigger) => Number(trigger.int0Parameter < trigger.int1Parameter), 0],
	// CutSceneBroken (Triggers.cpp:4730–4734): an upstream EE TODO that always fails.
	// Port addition (CUTSKIP-1): true once the player has skipped a breakable cutscene.
	[
		"cutscenebroken",
		(sender, trigger, runtime) => Number(runtime.gameControl?.cutSceneBroken?.() ?? false),
		0,
	],
	// WeaponEffectiveVs (Triggers.cpp:4740–4749) and WeaponCanDamage (Triggers.cpp:4754–4763).
	// Port deviation (rule 25; WEAPAI-1): upstream logs a TODO and fails, and the only attack of the
	// EE party script (BDDEFAI) and of every summoned creature (BDSUM00) asks for both, so neither
	// ever fought by itself. Meaning from IESDP (bgeetriggers.htm#0x40EC, #0x40F2); the hand is
	// HAND.IDS: 1 main, 2 off, 3 both. Either hand will do for "both".
	// — verified, unit-tested (r2336-weapon-triggers.test.js).
	...["weaponeffectivevs", "weaponcandamage"].map((name) => [
		name,
		(sender, trigger, runtime) => {
			const target = resolveActor(sender, trigger, runtime);
			const actor = asActor(sender);
			if (!target || !actor) return 0;
			const damage = name === "weaponcandamage";
			const hand = trigger.int0Parameter;
			return Number(
				((hand & 1) !== 0 && actor.weaponWorksOn(target, false, damage)) ||
					((hand & 2) !== 0 && actor.weaponWorksOn(target, true, damage)),
			);
		},
		0,
	]),
	// INI (Triggers.cpp:4765–4778) — BG:EE lua-config probe. Upstream caches the
	// stream in a function-local static, so it is resolved once per process;
	// hosts without "baldur"/"engine" .lua streams get 0.
	// — verified, unit-tested (r1837-item-turn-triggers.test.js).
	[
		"ini",
		(sender, trigger, runtime) => {
			const search = `SetPrivateProfileString('Script','${trigger.string0Parameter}','${trigger.int0Parameter}')`;
			if (iniStream === undefined) {
				const gameData = runtime.matching.game?.services?.gameData;
				iniStream =
					gameData?.getResourceStream?.("baldur", SClassID.IE_LUA_CLASS_ID) ??
					gameData?.getResourceStream?.("engine", SClassID.IE_LUA_CLASS_ID) ??
					null;
			}
			if (!iniStream) return 0;
			iniStream.rewind();
			// bound: the ini stream returns null at EOF — the trigger reads the whole file once.
			for (;;) {
				const line = iniStream.readLine();
				if (line === null) break; // DataStream::Error
				if (line.length < 40) continue;
				if (line.includes(search)) return 1;
			}
			return 0;
		},
		0,
	],
	// IsForcedRandomEncounterActive (Triggers.cpp:4834–4838) — upstream cheat:
	// true iff the forced random area is present on the world map.
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"isforcedrandomencounteractive",
		(sender, trigger, runtime) => {
			const worldMap = runtime.matching.game?.services?.getWorldMap?.();
			return worldMap?.getArea(triggerResRef(trigger)) ? 1 : 0;
		},
		0,
	],
	// StuffGlobalRandom (Triggers.cpp:3753–3765) — PST: stamps the precomputed
	// RandomNumValue into a script variable (modulo int0+1); always true.
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"stuffglobalrandom",
		(sender, trigger, runtime) => {
			const max = (trigger.int0Parameter + 1) >>> 0;
			const value = max ? runtime.randomNumValue % max : runtime.randomNumValue;
			runtime.variables.setVariable(
				sender,
				trigger.string0Parameter,
				value,
				trigger.resref1Parameter,
			);
			return 1;
		},
		0,
	],
	// CalendarDay (Triggers.cpp:4237–4244) — the typo'd spellings the shipped
	// scripts actually use: `{ "calanderday", ... } //illiterate developers O_o`
	// (GameScript.cpp:84–88); same handlers as the calendarday/gt/lt trio.
	...["", "gt", "lt"].map((suffix) => {
		const cmp =
			suffix === "gt" ? (a, b) => a > b : suffix === "lt" ? (a, b) => a < b : (a, b) => a === b;
		return [
			`calanderday${suffix}`,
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
	// reserved/reserved1–3 (GameScript.cpp:413–416) — upstream link entries with nullptr
	// handlers: the first evaluation logs "Unhandled trigger code" and swaps in False
	// (:2078–2083). ScriptRuntime.evaluateTrigger does the same for a null handler; the old
	// always-false stand-ins hid that line (wave-16 W16-S6-05).
	...["reserved", "reserved1", "reserved2", "reserved3"].map((name) => [name, null, 0]),
	// OnIsland (Triggers.cpp:423–434) — PST island-polygon containment; the
	// ISLANDxx.2da vertex cache is GetPolygon2DA (GSUtils.cpp:2157–2188).
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"onisland",
		(sender, trigger, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!scr) return 0;
			const p = getPolygon2DA(trigger.int0Parameter, itemGameData(scr, runtime));
			if (!p) return 0;
			return p.pointIn(scr.Pos) ? 1 : 0;
		},
		0,
	],
	// IsSpellTargetValid (Triggers.cpp:2305–2338) — MSO flags (GameScript.h:44–49);
	// the same limbs as the MarkSpellAndObject action (ActionLinks.js), minus the
	// MSO_IGNORE_SEE / random-spell selection which this trigger does not use.
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	[
		"isspelltargetvalid",
		(sender, trigger, runtime) => {
			const scr = asActor(sender);
			if (!scr) return 0;
			const tar = runtime.matching.getScriptableFromObject(sender, trigger);
			if (!tar) return 0;
			const actor = asActor(tar);
			const flags = trigger.int1Parameter;
			const MSO_IGNORE_INVALID = 2,
				MSO_IGNORE_HAVE = 8,
				MSO_IGNORE_RANGE = 16,
				MSO_IGNORE_NULL = 32;
			if (!(flags & MSO_IGNORE_NULL) && !actor) return 0;
			if (!(flags & MSO_IGNORE_INVALID) && actor && actor.invalidSpellTarget()) return 0;
			const splnum = trigger.int0Parameter;
			if (!(flags & MSO_IGNORE_HAVE) && !scr.spellbook.haveSpellById(splnum, 0)) return 0;
			const range = flags & MSO_IGNORE_RANGE || !actor ? 0 : distance(scr, actor);
			if (!(flags & MSO_IGNORE_INVALID) && actor && actor.invalidSpellTarget(splnum, scr, range))
				return 0;
			return 1;
		},
		0,
	],
	// PCInStore (Triggers.cpp:3706–3712) — true while a store screen is open.
	// — verified, unit-tested (stat-trigger-links-verify.test.js).
	["pcinstore", (sender, trigger, runtime) => (runtime.getCurrentStore?.() ? 1 : 0), 0],
];

/** Interface::Roll (Interface.cpp:2250–2265) — dice/size guards then RAND(1,size). */
function rollBones(runtime, dice, size, add) {
	if (dice < 1 || size < 1) return add;
	if (dice > 100) return add + Math.trunc(Math.imul(dice, size) / 2); // Interface.cpp:2259 — int32 wrap
	let total = add;
	for (let i = 0; i < dice; i++) total += runtime.rand(1, size);
	return total;
}

// Upstream function-local static (Triggers.cpp:4769): resolved once per process.
let iniStream;
