// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/GSUtils.cpp core/GameScript/GSUtils.h
// Purpose: GSUtils implementation for game script evaluation and dispatch.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Object matching helpers from GemRB core/GameScript/GSUtils.cpp.

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { angleFromPoints } from "@gemrb-js/formats/core/Geometry.js";
import { BitOp, GFFlags, setBits } from "@gemrb-js/formats/core/globals.js";
import {
	DiffMode,
	IE_VARIABLE_SIZE,
	ieStrRef,
	RESREF_SIZE,
	resRefEquals,
} from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { defaultRuntimeLog, log as Log, logData } from "@gemrb-js/formats/core/Logging/Logging.js";
import { clampToOrientation } from "@gemrb-js/formats/core/Orientation.js";
import { GemPolygon } from "@gemrb-js/formats/core/Polygon.js";
import { Point, Region, SearchmapPoint, Size } from "@gemrb-js/formats/core/Region.js";
import {
	getSpellDistance as canonicalGetSpellDistance,
	resolveSpellName,
	resolveSpellNameFromNumber,
	SPL_FLAGS,
} from "@gemrb-js/formats/core/Spell.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { WMP_ENTRY } from "@gemrb-js/formats/core/WorldMap.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { HCStrings } from "../../includes/strrefs.js";
import { AreaAnimationFlags } from "../AreaAnimation.js";
import {
	distance,
	feet2Pixels,
	personalDistance,
	personalDistanceScriptables,
	ScriptableType,
	squaredDistance,
	withinPersonalRange,
	withinRange,
} from "../Core.js";
import { FT, GUIColors } from "../DisplayMessage.js";
import { EffectQueue, MAX_EFFECTS } from "../EffectQueue.js";
import { GAME_TOB } from "../Game.js";
import { DF_IN_DIALOG, DF_INTERACT, DF_TALKCOUNT } from "../GUI/GameControlDefs.js";
import { AUTOPAUSE, checkItemType, getAmbientManager, getConfig } from "../Interface.js";
import { ASI, CREItem, SLOT, SLOT_ONLYINVENTORY } from "../Inventory.js";
import { logDebugPathfinder } from "../PathFinder.js";
import { GD_FEEDBACK, MOD_TYPE, Modal, Verbal } from "../Scriptable/Actor.js";
import { IE_ANI } from "../Scriptable/Movable.js";
import { IF, Scriptable, TRIGGER, TriggerEntry } from "../Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "./../Searchmap.js";
import { defineStringUnion } from "./ActionParams.js";
import { dumpObject } from "./GameScript.js";
import { AC, ACTION_DEFERRED, BD, CC, DSF, RunAway, SC } from "./ScriptFlags.js";
import { Targets } from "./Targets.js";

const { ST_ACTOR, ST_AREA, ST_GLOBAL, ST_TRIGGER, ST_PROXIMITY, ST_TRAVEL, ST_DOOR, ST_CONTAINER } =
	ScriptableType;
const asActor = (entity) => (entity?.Type === ST_ACTOR ? entity : null);

// DisplayStringCore/DisplayStringCoreVC (GSUtils.cpp:436–561) are ported below; boot.js only
// injects their services (TLK, fog, audio, overhead text) and calls these exports.

/** SetMarkedSpell (Actions.cpp:5715–5731), also used by Triggers.cpp:2353–2359. */
export function setMarkedSpell(sender, spellID) {
	const actor = asActor(sender);
	if (!actor) return;
	if (spellID && (actor.objects.LastMarkedSpell || !actor.spellbook?.haveSpellById(spellID, 0))) {
		return;
	}
	actor.objects.LastMarkedSpell = spellID;
}

/** CreateMovementEffect (GSUtils.cpp:1391–1407, Interface.cpp:3677–3719). */
export function createMovementEffect(game, actor, area, position, face) {
	const apply = prepareMovementEffect(game, actor, area, face);
	if (!apply) return false;
	apply(position);
	return true;
}

// The host must know whether the opcode exists before preparing a map.
// Keep the effect application after authored loading art and departure visuals.
function prepareMovementEffect(game, actor, area, face) {
	if (resRefEquals(actor.AreaName, area)) return null;
	// GSUtils.cpp:1395 — core->config.SaveAsOriginal; `game.services.saveAsOriginal` was never
	// set, so IWD2 moved non-party NPCs it should leave in place (CHU-97).
	if (game.svc().hasFeature(GFFlags.RULES_3ED) && getConfig()?.SaveAsOriginal && !actor.InParty) {
		// IWD2 original saves fake success for nonparty NPCs.
		return () => {};
	}

	const effects = actor.fxqueue;
	if (!effects) return null;
	const opcode = effects.svc().resolveEffect({ name: "MoveToArea", opcode: -1 });
	if (!Number.isInteger(opcode) || opcode < 0 || opcode >= MAX_EFFECTS) return null;
	const effect = effects.createEffect(opcode, 0, face >>> 0, FX_DURATION.INSTANT_PERMANENT);
	if (!effect) return null;
	return (position) => {
		effect.setPosition(position);
		effect.Source.invalidate();
		effect.Resource = area;
		const queue = new EffectQueue(effects.services);
		queue.setOwner(actor);
		queue.addEffect(effect);
		// Interface's generic CheckImmunity is still pending. The generated effect
		// has no source ref, power, school or secondary type, but can hit projectile immunity.
		const protection = effects.svc().resolveEffect({ name: "Protection:Projectile", opcode: -1 });
		if (
			!actor.immuneToProjectile(effect.Projectile) &&
			!(protection >= 0 && effects.hasEffectWithParam(protection, effect.Projectile))
		)
			queue.addAllEffects(actor, new Point(-1, -1));
	};
}

/** Async resource seam for synchronous GetMap in GSUtils.cpp:1408–1425 — verified,
 * unit-tested (r1854-gsutils-travel-dialog.test.js). */
export function scriptTravelPending(game, actor, area) {
	return Boolean(
		area &&
			game.services.prepareScriptTravel &&
			!resRefEquals(area, actor.getCurrentArea()?.getScriptRef() ?? "") &&
			!game.getMap(area, false) &&
			game.services.prepareScriptTravel(area, actor) === "pending",
	);
}

/**
 * Port seam for Actions.cpp:732–743,2674–2687,3197–3238. GemRB can load the
 * direct destination synchronously (GSUtils.cpp:1408–1425). A host resource cache
 * miss holds the action and its followers until the destination is prepared.
 * Returns true only for a successful direct move. — verified, unit-tested (r1854-gsutils-travel-dialog.test.js).
 */
export function moveActorWithTravelEffect(
	game,
	actor,
	area,
	position,
	face,
	{ effectFace = face, beforeMove } = {},
) {
	const apply = actor.persistent() ? null : prepareMovementEffect(game, actor, area, effectFace);
	if (!apply && scriptTravelPending(game, actor, area)) return ACTION_DEFERRED;

	beforeMove?.();
	if (apply) {
		apply(position);
		return false;
	}
	return moveBetweenAreasCore(game, actor, area, position, face, true);
}

/** MoveBetweenAreasCore (GSUtils.cpp:1408–1447). A failed load keeps the source intact. */
export function moveBetweenAreasCore(game, actor, area, position, face, adjust) {
	// GSUtils.cpp:1410–1412 — the unconditional entry log, before the map switch (and before
	// any of the failure paths below, which upstream also traverses after logging).
	Log(
		LogLevel.MESSAGE,
		"GameScript",
		"MoveBetweenAreas: {} to {} [{}.{}] face: {}",
		actor.getShortName?.() ?? actor.getScriptName?.(),
		area,
		position.x,
		position.y,
		face,
	);
	const source = actor.getCurrentArea();
	const destination = area.slice(0, RESREF_SIZE).toLowerCase();
	if (destination && destination !== source?.getScriptRef().toLowerCase()) {
		const map = game.getMap(area, false);
		if (!map) {
			const report = source?.services.onDebugEvent ?? game.services.onDebugEvent;
			if (report) report({ type: "script-travel-failed", actor, area });
			else
				Log(
					LogLevel.WARNING,
					"GSUtils",
					"{} ({}) could not travel to {}",
					actor.getScriptName(),
					actor.getGlobalID(),
					area,
				);
			return false;
		}
		source?.removeActor(actor);
		map.addActor(actor, true);
		source?.services.onDebugEvent?.({
			type: "actor-area-changed",
			actor,
			source,
			destination: map,
		});
		if (actor.InParty) {
			const worldMap = game.services.getWorldMap?.(area);
			const entry = worldMap?.getArea(destination);
			if (entry && !(entry.getAreaStatus(false, worldMap.svc()) & WMP_ENTRY.VISITED))
				entry.setAreaStatus(WMP_ENTRY.VISIBLE | WMP_ENTRY.VISITED, BitOp.OR);
		}
	}
	actor.setPosition(position, adjust);
	actor.setStance(IE_ANI.READY);
	if (face !== -1) actor.setOrientation(clampToOrientation(face), false);
	if (actor.InParty) game.services.centerOnActor?.(actor);
	return true;
}

/** MIC (GSUtils.h:53–59) — verified, unit-tested (batch82-cast-end.test.js). */
export const MIC = Object.freeze({ Invalid: -2, Full: -1, NoItem: 0, GotItem: 1 });

/** MNT (GSUtils.h:61–66) — verified, unit-tested (move-nearer.test.js). */
export const MNT = Object.freeze({ None: 0, NoRelease: 1, FinalDistance: 2 });

export const GroupType = Object.freeze({ Enemy: 0, PC: 1, Neutral: 2 }); // Matching.h:24–28

/** Upstream logs `Log(ERROR, "GameScript", "Store cannot be opened!")` at every
 * store-open failure (GSUtils.cpp:207,219,236,403); default the injected logger to
 * the engine Log so unwired call sites still emit it (rule 12). */
const storeOpenLog = (level, message) =>
	Log(level === "error" ? LogLevel.ERROR : LogLevel.WARNING, "GameScript", message);

/** StoreHasItemCore (GSUtils.cpp:215–230). Triggers are deliberately not used
 * (pst style) — they could create infinite loops. The store stays cached: no
 * SaveStore since nothing changed. */
export function storeHasItemCore(storename, itemname, gameData, log = storeOpenLog) {
	const store = gameData.getStore(storename);
	if (!store) {
		log("error", "Store cannot be opened!");
		return false;
	}
	return store.findItem(itemname, false) !== -1;
}

/** HasItemCore (GSUtils.cpp:372–401) — inventory search, recursing into bags
 * (a bag's store has the same name as the item). checkItemType is injected
 * (Interface::CheckItemType, slotmatrix lookup). */
export function hasItemCore(
	inventory,
	itemname,
	flags,
	gameData,
	checkItemType,
	itemFlags = 0,
	negate = 0,
) {
	if (inventory.hasItem(itemname, flags, itemFlags, negate)) return true;
	let i = inventory.getSlotCount();
	while (i--) {
		const itemslot = inventory.getSlotItem(i);
		if (!itemslot) continue;
		const item = gameData.getItem(itemslot.ItemResRef);
		if (!item) continue;
		let ret = false;
		if (checkItemType(item, SLOT.BAG)) {
			ret = storeHasItemCore(itemslot.ItemResRef, itemname, gameData);
		}
		gameData.freeItem(item, itemslot.ItemResRef);
		if (ret) return true;
	}
	return false;
}

/** RemoveStoreItem (GSUtils.cpp:403–410) — the store changed, so save it. */
export function removeStoreItem(storeName, itemName, gameData, count = 0, log = storeOpenLog) {
	const store = gameData.getStore(storeName);
	if (!store) {
		log("error", "Store cannot be opened!");
		return false;
	}
	store.removeItemByName(itemName, count);
	gameData.saveStore(store);
	return true;
}

/** IsInObjectRect (GSUtils.cpp:1724–1748). */
export function isInObjectRect(pos, rect, hasAdditionalRect, third) {
	if (!hasAdditionalRect || !rect || rect.x < 0 || rect.y < 0 || rect.w <= 0) return true;
	if (third && !rect.origin.isZero()) return false;
	if (rect.h <= 0) return squaredDistance(pos, rect.origin) <= Math.imul(rect.w, rect.w) >>> 0;
	return rect.pointInside(pos);
}

/** GetGroup (GSUtils.cpp:1954–1963). */
export function getGroup(actor) {
	const allegiance = actor.getStat(IE.IE_EA);
	if (allegiance <= IE.EA_GOODCUTOFF) return GroupType.PC;
	if (allegiance >= IE.EA_EVILCUTOFF) return GroupType.Enemy;
	return GroupType.Neutral;
}

/**
 * GetReaction (GSUtils.cpp:67–96) — base 10 + reputation mod (rmodrep) +
 * charisma mod (rmodchr), minus the 3ed ranger racial-enemy penalty.
 * PC targets use the party reputation; everyone else their own IE_REPUTATION.
 */
export function getReaction(target, sender, gameData, game, hasFeature = () => false) {
	let reaction = 10;
	const repModTable = gameData.loadTable("rmodrep", true);
	if (repModTable) {
		let rep;
		if (target.getStat(IE.IE_EA) === IE.EA_PC) {
			rep = Math.trunc(game.reputation / 10) - 1;
		} else {
			rep = Math.trunc(target.getStat(IE.IE_REPUTATION) / 10) - 1;
		}
		rep = Math.max(0, Math.min(rep, repModTable.getColumnCount() - 1));
		reaction += repModTable.queryFieldSigned(0, rep);
	}
	const chrModTable = gameData.loadTable("rmodchr", true);
	if (chrModTable) {
		// upstream quirk kept: Clamp<int>(0, CHR-1, 24) has the value/lower
		// args swapped (globals.h:263 is max(lower, min(n, upper))), so this
		// is max(CHR-1, 0) — there is NO upper clamp at 24.
		const chr = Math.max(target.getStat(IE.IE_CHR) - 1, 0);
		reaction += chrModTable.queryFieldSigned(0, chr);
	}
	// add -4 penalty when dealing with racial enemies (3ed rangers only)
	const scr = asActor(sender);
	if (scr && hasFeature(GFFlags.RULES_3ED) && (target.getRangerLevel?.() ?? 0)) {
		reaction -= target.getRacialEnemyBonus(scr);
	}
	return reaction;
}

/**
 * GetHappiness (GSUtils.cpp:98–118) — the happy.2da mood of a party member
 * at the given reputation (×10). Non-actors are always 0; unset alignment
 * falls back to neutral; reputation clamps to 10..200.
 */
export function getHappiness(sender, reputation, gameData) {
	const ab = asActor(sender);
	if (!ab) return 0;
	let alignment = ab.getStat(IE.IE_ALIGNMENT) & IE.AL_GE_MASK; // good/evil
	if (!alignment) alignment = IE.AL_GE_NEUTRAL; // handle unset alignment
	const rep = Math.max(10, Math.min(reputation, 200));
	const happyTable = gameData.loadTable("happy", true);
	if (happyTable) {
		// ieWordSigned read (TableMgr.h:66–70)
		return happyTable.queryFieldSigned(Math.trunc(rep / 10) - 1, alignment - 1, 16);
	}
	return 0;
}

/**
 * GetHPPercent (GSUtils.cpp:119–134) — current HP as an integer percent of
 * max. Non-actors, maxHP < 1 and current HP < 1 all yield 0. Reads the BASE
 * hitpoints (not Modified) and truncates like C++ int division.
 */
export function getHPPercent(sender) {
	const ab = asActor(sender);
	if (!ab) return 0;
	// upstream reads both into int — signed wrap on the unsigned stat store
	const hp1 = ab.getStat(IE.IE_MAXHITPOINTS) | 0;
	if (hp1 < 1) return 0;
	const hp2 = ab.getBase(IE.IE_HITPOINTS) | 0;
	if (hp2 < 1) return 0;
	// GSUtils.cpp:134 — int*int product wraps as signed int32 before the /hp1
	return Math.trunc(Math.imul(hp2, 100) / hp1);
}

// Spell-number resolution lives in Spell.js (the cast pipeline needs it
// without importing GSUtils, which would close an import cycle via Movable).
export {
	resolveSpellName,
	resolveSpellNameFromNumber,
	resolveSpellNumber,
} from "@gemrb-js/formats/core/Spell.js";

/** GetSpellDistance (GSUtils.cpp:2051–2078) — verified, unit-tested (spell-distance.test.js). */
export function getSpellDistance(
	spellRes,
	sender,
	target = new Point(),
	gameData = sender?.services?.gameData,
) {
	return canonicalGetSpellDistance(spellRes, sender, target, gameData);
}

/**
 * ResolveItemName (GSUtils.cpp:193–202) — the item in the actor's slot, if
 * the resource exists. The check uses the resource sources without opening the item.
 */
export function resolveItemName(act, slot, gameData) {
	const slotItem = act.inventory.getSlotItem(slot);
	if (!slotItem) return { ok: false, itemres: "" };
	const itemres = slotItem.ItemResRef;
	if (typeof gameData?.exists === "function") {
		return { ok: gameData.exists(itemres, SClassID.IE_ITM_CLASS_ID, true), itemres };
	}
	// Isolated action callers can supply an item lookup without resource sources.
	const item = gameData?.getItem?.(itemres, true);
	if (!item) return { ok: false, itemres };
	gameData.freeItem?.(item, itemres, false);
	return { ok: true, itemres };
}

// whoseeswho for GetNearestEnemy (GSUtils.h:23–25)
export const ENEMY_SEES_ORIGIN = 1;
export const ORIGIN_SEES_ENEMY = 2;

/**
 * GetNearestEnemyOf (GSUtils.cpp:1965–2008) — nearest actor of the opposing
 * allegiance group; neutral origins have no enemies. Quirk kept: BOTH
 * whoseeswho arms call CanSee in the same direction (candidate sees origin) —
 * upstream never swaps sender/target for ORIGIN_SEES_ENEMY.
 */
export function getNearestEnemyOf(map, origin, whoseeswho, hasFeature = () => false) {
	const type = getGroup(origin);
	if (type === GroupType.Neutral) return null;
	const tgts = new Targets();
	let i = map.getActorCount(true);
	while (i--) {
		const ac = map.getActor(i, true);
		if (ac === origin) continue;
		if (whoseeswho & ENEMY_SEES_ORIGIN) {
			if (!canSee(ac, origin, true, GA.NO_DEAD | GA.NO_UNSCHEDULED, hasFeature)) continue;
		}
		if (whoseeswho & ORIGIN_SEES_ENEMY) {
			if (!canSee(ac, origin, true, GA.NO_DEAD | GA.NO_UNSCHEDULED, hasFeature)) continue;
		}
		const dist = distance(ac, origin);
		if (type === GroupType.PC) {
			if (ac.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF) {
				tgts.AddTarget(ac, dist, GA.NO_DEAD | GA.NO_UNSCHEDULED);
			}
		} else {
			// GroupType.Enemy
			if (ac.getStat(IE.IE_EA) <= IE.EA_GOODCUTOFF) {
				tgts.AddTarget(ac, dist, GA.NO_DEAD | GA.NO_UNSCHEDULED);
			}
		}
	}
	return tgts.GetTarget(0, ST_ACTOR);
}

/** GetNearestOf (GSUtils.cpp:2009–2035) — nearest actor, any allegiance. */
export function getNearestOf(map, origin, whoseeswho, hasFeature = () => false) {
	const tgts = new Targets();
	let i = map.getActorCount(true);
	while (i--) {
		const ac = map.getActor(i, true);
		if (ac === origin) continue;
		if (whoseeswho & ENEMY_SEES_ORIGIN) {
			if (!canSee(ac, origin, true, GA.NO_DEAD | GA.NO_UNSCHEDULED, hasFeature)) continue;
		}
		if (whoseeswho & ORIGIN_SEES_ENEMY) {
			if (!canSee(ac, origin, true, GA.NO_DEAD | GA.NO_UNSCHEDULED, hasFeature)) continue;
		}
		tgts.AddTarget(ac, distance(ac, origin), GA.NO_DEAD | GA.NO_UNSCHEDULED);
	}
	return tgts.GetTarget(0, ST_ACTOR);
}

/**
 * DiffCore (GSUtils.cpp:1924–1951) — the comparison/binary-mode switch the
 * Difficulty/Range/CheckStat-style triggers use. The default arm is LESS_OR_EQUALS
 * (DiffMode 0), matching upstream's `default: //less or equals`.
 */
export function diffCore(a, b, mode) {
	switch (mode) {
		case DiffMode.LESS_THAN:
			return a < b;
		case DiffMode.EQUALS:
			return a === b;
		case DiffMode.GREATER_THAN:
			return a > b;
		case DiffMode.GREATER_OR_EQUALS:
			return a >= b;
		case DiffMode.NOT_EQUALS:
			return a !== b;
		case DiffMode.BINARY_LESS_OR_EQUALS:
			return (a & b) === a;
		case DiffMode.BINARY_MORE:
			return (a & b) !== a;
		case DiffMode.BINARY_MORE_OR_EQUALS:
			return (a & b) === b;
		case DiffMode.BINARY_LESS:
			return (a & b) !== b;
		case DiffMode.BINARY_INTERSECT:
			return Boolean(a & b);
		case DiffMode.BINARY_NOT_INTERSECT:
			return !(a & b);
		default: // LESS_OR_EQUALS
			return a <= b;
	}
}

/**
 * CanSee (GSUtils.cpp:563–601) — validity + same-area + visual-range + LOS.
 * Non-actor senders use the voodoo range and only get LOS under 3ed.
 */
export function canSee(sender, target, range, seeflag, hasFeature, halveRange = false) {
	if (target.Type === ST_ACTOR && !target.validTarget(seeflag, sender)) return 0;
	const map = target.getCurrentArea();
	if (!map || map !== sender.getCurrentArea()) return 0;
	const snd = asActor(sender);
	if (range) {
		let dist;
		let los = true;
		if (snd) {
			dist = snd.getVisualRange();
			if (halveRange) dist = Math.trunc(dist / 2);
		} else {
			dist = Scriptable.VOODOO_VISUAL_RANGE;
			// iwd2 ar6102 SeeDeadMandal would detect you over a thick side wall otherwise
			los = hasFeature(GFFlags.RULES_3ED);
		}
		if (!withinRange(target, sender.Pos, dist)) return 0;
		if (!los) return 1;
	}
	return map.isVisibleLOS(target.SMPos, sender.SMPos) ? 1 : 0;
}

/**
 * SeeCore (GSUtils.cpp:606–649) — the See/Detect/LOS perception core. extraFlags:
 * 1 = just LOS, 2 = Detect (sees all), 4 = no-hidden. Marks LastSeen/LastMarked/
 * LastTrigger on a successful see.
 */
export function seeCore(sender, trigger, extraFlags, runtime) {
	// see dead; unscheduled actors are never visible, though
	let flags = GA.NO_UNSCHEDULED;
	if (extraFlags & 2) flags |= GA.DETECT; // Detect sees all
	if (extraFlags & 4) flags |= GA.NO_HIDDEN;
	if (!trigger.int0Parameter) flags |= GA.NO_DEAD; // can See see deaders?
	const tar = runtime.matching.getScriptableFromObject(sender, trigger, flags);
	if (!tar) return 0;

	if (canSee(sender, tar, true, flags, runtime.hasFeature)) {
		if (extraFlags & 1) {
			// just LOS
			sender.objects.LastTrigger = tar.getGlobalID();
			return 1;
		}
		// don't set LastSeen if this isn't an actor ... except in iwd2 (ar6104 61pvpost.bcs)
		const setSeen = runtime.hasFeature(GFFlags.RULES_3ED) || sender.Type === ST_ACTOR;
		if (setSeen && tar.Type === ST_ACTOR && sender !== tar) {
			sender.objects.LastSeen = tar.getGlobalID();
			sender.objects.LastMarked = tar.getGlobalID();
		}
		sender.objects.LastTrigger = tar.getGlobalID();
		return 1;
	}
	return 0;
}

/**
 * ParamCopyNoOverride (GSUtils.cpp:1771–1785) — verified, unit-tested (gsutils-cores.test.js). A new
 * action starts with zero flags; objects[0] (the override target) is dropped.
 * The string parameters are C++ unions with the resref/variable views, so the
 * copy must carry the defineStringUnion aliases too — a plain literal would
 * silently lose resref0Parameter for ActionOverride'd CreateItem/Spell/etc.
 */
export function paramCopyNoOverride(action) {
	const {
		actionID,
		int0Parameter,
		int1Parameter,
		int2Parameter,
		pointParameter,
		string0Parameter,
		string1Parameter,
	} = action;
	const objects = [null, objectCopy(action.objects[1]), objectCopy(action.objects[2])];
	return defineStringUnion({
		actionID,
		int0Parameter,
		int1Parameter,
		int2Parameter,
		pointParameter: new Point(pointParameter.x, pointParameter.y),
		string0Parameter,
		string1Parameter,
		objects,
		flags: 0,
	});
}

/**
 * CreateItemCore (GSUtils.cpp:1515–1539) — verified, unit-tested (r1538-action-addstoreitem.test.js): fill a CREItem from a resref with
 * charge counts (a=-1 uses the item defaults); explicit charges and expiry are
 * unsigned 16-bit casts, while random-item resolution and sanitization ride seams.
 */
export function createItemCore(item, resref, a, b, c, expiry = 0, svc = {}) {
	item.ItemResRef = resref;
	if (svc.resolveRandomItem && !svc.resolveRandomItem(item)) return false;
	if (a === -1) {
		// use the default charge counts of the item
		const origitem = svc.getItem?.(item.ItemResRef);
		if (origitem) {
			for (let i = 0; i < 3; i++) {
				const e = origitem.getExtHeader?.(i);
				item.Usages[i] = e ? e.Charges : 0;
			}
			svc.freeItem?.(origitem, item.ItemResRef, false);
		}
	} else {
		item.Usages[0] = a & 0xffff;
		item.Usages[1] = b & 0xffff;
		item.Usages[2] = c & 0xffff;
	}
	item.Flags = 0;
	item.Expired = expiry & 0xffff; // CreateItemCore takes an ieWord (GSUtils.cpp:1515).
	svc.sanitizeItem?.(item);
	return true;
}

/** HandleBitMod (GSUtils.cpp:137–140) — verified, unit-tested (gsutils-cores.test.js): pure SetBits pass-through. */
export function handleBitMod(value1, value2, opcode) {
	return setBits(value1, value2, opcode);
}

/** StoreCountItems (GSUtils.cpp:203–213) — verified, unit-tested (gsutils-cores.test.js). */
export function storeCountItems(storeName, itemName, gameData, log = storeOpenLog) {
	const store = gameData.getStore(storeName);
	if (!store) {
		log("error", "Store cannot be opened!");
		return 0;
	}
	return store.countItems(itemName);
}

/**
 * GetEntryPoint (GSUtils.cpp:2037–2047) — entries.2da "x.y" lookup; verified,
 * unit-tested (gsutils-cores.test.js). sscanf("%d.%d") partial conversion: leading whitespace/sign ok,
 * a missing or non-numeric component stays at the Point default 0
 * (Region.h:60–61); a missing table yields the default Point, not an error.
 */
export function getEntryPoint(areaname, entryname, gameData) {
	const tab = gameData?.loadTable?.("entries");
	if (!tab) return new Point(0, 0);
	const value = tab.queryField(areaname, entryname) ?? "";
	const match = /^\s*([+-]?\d+)(?:\.\s*([+-]?\d+))?/.exec(String(value));
	return new Point(Number(match?.[1] ?? 0) | 0, Number(match?.[2] ?? 0) | 0);
}

/**
 * NumItemsCore (GSUtils.cpp:2586–2604) — verified, unit-tested (gsutils-cores.test.js). Counts stacks
 * (CountItems' second arg). resref0Parameter is the 8-char ResRef view of the
 * string0 union (GameScript.h:152–158); the actor inventory fallback to
 * services.inventory is the JS harness seam (upstream: value member).
 */
export function numItemsCore(sender, parameters, matching) {
	const target = matching.getScriptableFromObject(sender, parameters);
	if (!target) return 0;
	let inventory = null;
	if (target.Type === ST_ACTOR) inventory = target.inventory;
	else if (target.Type === ST_CONTAINER) inventory = target.inventory;
	if (!inventory) return 0;
	const ref = (parameters.resref0Parameter ?? parameters.string0Parameter ?? "").slice(
		0,
		RESREF_SIZE,
	);
	return inventory.countItems(ref, true);
}

/**
 * GetTalkPositionFromScriptable (GSUtils.cpp:1070–1099) — verified, unit-tested (gsutils-cores.test.js).
 * InfoPoints without a use point talk from TalkPos (NOT TrapLaunch — that is the
 * GetPositionFromScriptable fallthrough below). The upstream default limb leaves
 * the caller's Point untouched; its only caller (BeginDialog, :1184) passes a
 * fresh Point, so the return-style port yields (0,0) there.
 */
export function getTalkPositionFromScriptable(scr) {
	switch (scr.Type) {
		case ST_AREA:
		case ST_GLOBAL:
			return scr.Pos; // fake
		case ST_ACTOR:
			return scr.getMostLikelyPosition();
		case ST_TRIGGER:
		case ST_PROXIMITY:
		case ST_TRAVEL:
			if (scr.getUsePoint()) return scr.UsePoint;
			return scr.TalkPos;
		case ST_DOOR:
		case ST_CONTAINER:
			return scr.TrapLaunch;
		default: // ST_ANY — caller's default Point (see above)
			return new Point(0, 0);
	}
}

/**
 * GetPositionFromScriptable (GSUtils.cpp:1101–1134) — verified, unit-tested (gsutils-cores.test.js).
 * dest=true differs from the talk variant: an InfoPoint without a use point
 * falls through to the door/container TrapLaunch limb (upstream intentional
 * fallthrough). No upstream caller passes dest=true today (:1632 comment).
 */
export function getPositionFromScriptable(scr, dest = false) {
	if (!dest) return scr.Pos;
	switch (scr.Type) {
		case ST_AREA:
		case ST_GLOBAL:
			return scr.Pos; // fake
		case ST_ACTOR:
			return scr.getMostLikelyPosition();
		case ST_TRIGGER:
		case ST_PROXIMITY:
		case ST_TRAVEL:
			if (scr.getUsePoint()) return scr.UsePoint;
			return scr.TrapLaunch; // upstream falls through to the door/container limb
		case ST_DOOR:
		case ST_CONTAINER:
			return scr.TrapLaunch;
		default: // ST_ANY — caller's default Point
			return new Point(0, 0);
	}
}

/**
 * NumBouncingSpellLevelCore (GSUtils.cpp:2608–2627) — verified, unit-tested (gsutils-cores.test.js).
 * The fxqueue null guard is the JS harness seam (upstream: value member).
 */
export function numBouncingSpellLevelCore(sender, parameters, matching) {
	const actor = asActor(matching.getScriptableFromObject(sender, parameters));
	if (!actor?.fxqueue) return 0;
	if (actor.fxqueue.hasEffectWithPower("Bounce:SpellLevel", parameters.int0Parameter)) {
		return 0xffffffff;
	}
	const fx = actor.fxqueue.hasEffectWithPower("Bounce:SpellLevelDec", parameters.int0Parameter);
	return fx ? fx.Parameter1 : 0;
}

/** NumImmuneToSpellLevelCore (GSUtils.cpp:2631–2650) — verified, unit-tested (gsutils-cores.test.js). */
export function numImmuneToSpellLevelCore(sender, parameters, matching) {
	const actor = asActor(matching.getScriptableFromObject(sender, parameters));
	if (!actor?.fxqueue) return 0;
	if (actor.fxqueue.hasEffectWithPower("Protection:Spelllevel", parameters.int0Parameter)) {
		return 0xffffffff;
	}
	const fx = actor.fxqueue.hasEffectWithPower("Protection:SpellLevelDec", parameters.int0Parameter);
	return fx ? fx.Parameter1 : 0;
}

/**
 * ObjectCopy (GSUtils.cpp:1744–1753) — verified, unit-tested (gsutils-cores.test.js). Copies the four
 * Object members; the spread also carries objectNameVar, the JS view of the
 * objectName union storage (GameScript.h:121–131).
 */
export function objectCopy(object) {
	if (!object) return null;
	// The spread carries objectName/objectNameVar (the union storage views) when
	// present; re-setting objectName explicitly would add an undefined key to
	// selectors that have none, so only the array/region members need deep copies.
	const copy = {
		...object,
		objectFields: [...object.objectFields],
		objectFilters: [...object.objectFilters],
		objectRect: new Region(object.objectRect),
	};
	for (const alias of ["objectNameVar", "objectNameRef"]) {
		if (Object.hasOwn(object, alias))
			Object.defineProperty(copy, alias, Object.getOwnPropertyDescriptor(object, alias));
	}
	return copy;
}

/**
 * ParamCopy (GSUtils.cpp:1755–1769) — verified, unit-tested (gsutils-cores.test.js). Copies all three
 * objects incl. the override; flags reset to the MakeAction default (0). The
 * string parameters are unions with the resref/variable views — the copy keeps
 * the defineStringUnion aliases (see paramCopyNoOverride).
 */
export function paramCopy(action) {
	const {
		actionID,
		int0Parameter,
		int1Parameter,
		int2Parameter,
		pointParameter,
		string0Parameter,
		string1Parameter,
	} = action;
	return defineStringUnion({
		actionID,
		int0Parameter,
		int1Parameter,
		int2Parameter,
		pointParameter: new Point(pointParameter.x, pointParameter.y),
		string0Parameter,
		string1Parameter,
		objects: action.objects.map((object) => objectCopy(object)),
		flags: 0,
	});
}

/**
 * Port deviation (rule 25; SHAREDACTION-1): upstream queues the action of the cached script itself
 * (GameScript.cpp:2189–2198), so all creatures with one script share it. Actions keep their progress in
 * their parameters (a cast its start in int2, GSUtils.cpp:2295; RandomTurn its count in int0,
 * Actions.cpp:6125), so one creature's progress became another's, and stayed for the next run.
 * Each queued action is a copy of its own, with the flags of the parsed script.
 */
export function ownAction(action) {
	const copy = paramCopy(action);
	copy.flags = action.flags ?? 0;
	return copy;
}

/** GetVVCEffect (GSUtils.cpp:942–959) — verified, unit-tested (gsutils-cores.test.js). */
export function getVVCEffect(effect, iterations, gameData, ticksPerSec, log = () => {}) {
	if (!effect) return null;
	const vvc = gameData.getScriptedAnimation(effect, false);
	if (!vvc) {
		log("error", "Failed to create effect."); // GSUtils.cpp:950 — verbatim, no arg upstream
		return null;
	}
	if (iterations > 1) {
		vvc.setDefaultDuration(vvc.getSequenceDuration(ticksPerSec * iterations));
	} else {
		vvc.playOnce();
	}
	return vvc;
}

/** GetVVCEffect through the runtime's GameData and clock (GSUtils.cpp:942–959). */
function vvcEffect(effect, iterations, runtime) {
	const gameData = runtime.gameData ?? runtime.matching?.game?.services?.gameData;
	if (!gameData) {
		(runtime.log ?? defaultRuntimeLog)(
			"warning",
			`Cannot create visual effect ${effect} without game data`,
		);
		return null;
	}
	const ticks = runtime.matching?.game?.time?.defaultTicksPerSec ?? 15;
	return getVVCEffect(effect, iterations, gameData, ticks, runtime.log);
}

/**
 * CreateVisualEffectCore actor overload (GSUtils.cpp:961–967): the effect sticks to the actor.
 * Upstream has no position here; every (Scriptable, Point, …) call is the point overload
 * below, which places it on the area.
 */
export function createVisualEffectCore(target, effect, iterations, runtime) {
	const vvc = vvcEffect(effect, iterations, runtime);
	if (vvc) target.addVVCell?.(vvc);
}

/** CreateVisualEffectCore point overload (GSUtils.cpp:969–988): a VEF composition, else a
 * VVC, placed on the area at `position`. The VEF branch was deferred until GetVEFObject existed. */
export function createVisualEffectCorePoint(sender, position, effect, iterations, runtime) {
	const area = sender.getCurrentArea();
	if (!area) {
		(runtime.log ?? defaultRuntimeLog)(
			"warning",
			"Skipping visual effect positioning due to missing area!",
		);
		return;
	}
	const gameData = runtime.gameData ?? runtime.matching?.game?.services?.gameData;
	if (gameData?.exists?.(effect, SClassID.IE_VEF_CLASS_ID, true)) {
		const vef = gameData.getVEFObject(effect, false);
		if (!vef) {
			(runtime.log ?? defaultRuntimeLog)(
				"warning",
				`Cannot create visual effect ${effect}: VEF load failed`,
			);
			return;
		}
		vef.Pos = new Point(position.x, position.y);
		area.addVVCell(vef);
		return;
	}
	const vvc = vvcEffect(effect, iterations, runtime);
	if (vvc) {
		vvc.setPos?.(position);
		area.addVVCell(vvc);
	}
}

/** StoreGetItemCore (GSUtils.cpp:232–259) — pull an item out of a (bag) store; verified, unit-tested (gsutils-cores.test.js). */
export function storeGetItemCore(item, storename, itemname, count, gameData, log = storeOpenLog) {
	const store = gameData.getStore(storename);
	if (!store) {
		log("error", "Store cannot be opened!");
		return false;
	}
	// RemoveItem doesn't use trigger, and hopefully this always runs on bags (no triggers)
	const idx = store.findItem(itemname, false);
	if (idx === -1) return false;
	const si = store.getItem(idx, false);
	item.copySTOItem(si);
	// GSUtils.cpp:249 — `item.Usages[0] = count;` into a `std::array<ieWord, …>`
	// (Inventory.h:153), i.e. the count keeps its low 16 bits (UI-INT-6).
	if (item.MaxStackAmount) item.Usages[0] = count & 0xffff;
	if (si.InfiniteSupply !== -1) {
		if (si.AmountInStock > count) si.AmountInStock -= count;
		else store.removeItem(si);
		// store changed, save it
		gameData.saveStore(store);
	}
	return true;
}

/** GetItemContainer (GSUtils.cpp:413–435) — search bags for an item; verified, unit-tested (gsutils-cores.test.js). */
export function getItemContainer(itemslot2, inventory, itemname, count, gameData, checkItemType) {
	let i = inventory.getSlotCount();
	while (i--) {
		const itemslot = inventory.getSlotItem(i);
		if (!itemslot) continue;
		const item = gameData.getItem(itemslot.ItemResRef);
		if (!item) continue;
		const ret = checkItemType(item, SLOT.BAG);
		gameData.freeItem(item, itemslot.ItemResRef);
		if (!ret) continue;
		// the store is the same as the item's name
		if (storeGetItemCore(itemslot2, itemslot.ItemResRef, itemname, count, gameData)) return true;
	}
	return false;
}

// DisplayStringCore (GSUtils.cpp:470–559) / DisplayStringCoreVC (:436–468).
// svc seams (the platform boundary stays outside): dictionary ("Subtitles"),
// hasFeature, getStringBlock(strref) → StringBlock,
// displaymsg, audio {settings, playback}, time {defaultTicksPerSec},
// inCutScene(), inDialog().

/** SFXChannel voice choice (:525–533): party slot, monster, or dialog. */
function voiceChannel(sender, flags) {
	if (!(flags & DSF.CONST)) return SFXChannel.DIALOG;
	const actor = sender.Type === ScriptableType.ST_ACTOR ? sender : null;
	if (!actor) return SFXChannel.DIALOG;
	if (actor.InParty > 0) return SFXChannel.CHAR0 + actor.InParty - 1; // CharN derived (:529)
	if (actor.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF) return SFXChannel.MONSTER; // :531
	return SFXChannel.DIALOG;
}

/** DisplayStringCore (GSUtils.cpp:470–559). */
export function displayStringCore(sender, strref, flags = 0, soundpath = null, svc = {}) {
	// :471 — nothing to show and nothing to hear
	if (strref === ieStrRef.INVALID && !soundpath) return;
	if (!sender) {
		Log(LogLevel.ERROR, "GameScript", `displayStringCore: no sender for ${strref}`);
		return;
	}

	// :474–481 — subtitles on: echo to the console unless the head text is
	// outside the sender area's visible fog (GSUtils.cpp:476–480).
	const charactersubtitles = svc.dictionary?.get?.("Subtitles", 0) ?? 0;
	let f = flags;
	if (
		charactersubtitles &&
		(!(f & DSF.HEAD) || sender.getCurrentArea?.()?.isVisible?.(sender.Pos))
	) {
		f |= DSF.CONSOLE; // :480
	}
	// :483–489 — onscreen-text games (PST) never console-echo; an actor's
	// string without subtitles is speech only, but area strings stay
	if (
		svc.hasFeature?.(GFFlags.ONSCREEN_TEXT) ||
		(sender.Type === ScriptableType.ST_ACTOR && !charactersubtitles)
	) {
		f &= ~DSF.CONSOLE;
	}

	// :491–501 — the string block's own sound wins when none was given
	let path = soundpath;
	if (!path || path[0] === "\0") {
		const sb = svc.getStringBlock?.(strref) ?? {
			text: svc.getString?.(strref) ?? "",
			Sound: "",
		};
		if (sb.Sound) path = sb.Sound; // :494–497
		if (sb.text) {
			// :499–512 console limb (sound delayed: the length is needed first)
			if (f & DSF.CONSOLE && svc.displaymsg) {
				if (f & DSF.NONAME) {
					svc.displaymsg.displayStringSimple?.(sb.text); // :505 DisplayString(text)
				} else {
					// :508–511 white, party colour for party speakers
					const actor = sender.Type === ScriptableType.ST_ACTOR ? sender : null;
					const color = actor?.InParty ? GUIColors.MSGPARTY : GUIColors.MSG;
					svc.displaymsg.displayStringNameRef?.(strref, color, sender, 0);
				}
			}
			// :514–519 head / area limbs
			if (f & (DSF.HEAD | DSF.AREA)) {
				sender.overHead?.setText?.(sb.text, true, Boolean(f & DSF.APPEND));
				if (f & DSF.AREA) sender.overHead?.fixPos?.(new Point(sender.Pos.x, sender.Pos.y));
			}
		}
	}

	// :523–558 audio limb
	if (path && path[0] && !(f & DSF.SILENT)) {
		const audio = svc.audio;
		if (!audio?.playback) {
			// marked port addition (rule 12): upstream plays through the audio plugin
			Log(LogLevel.DEBUG, "GameScript", `displayStringCore: no audio playback for '${path}'`);
			return;
		}
		const channel = voiceChannel(sender, f); // :524–533
		const actor = sender.Type === ScriptableType.ST_ACTOR ? sender : null;
		let config = audio.settings?.configPresetEnvVoice?.(channel); // :535
		// :537–540 spatial unless PC, cutscene or dialog
		if (actor && !actor.InParty && !svc.inCutScene?.() && !svc.inDialog?.()) {
			config = audio.settings?.configPresetSpatialVoice?.(channel, sender.Pos);
		}
		let length = 0; // :542–548
		if (f & DSF.SPEECH) {
			length = audio.playback.playSpeech?.(path, config, !(f & DSF.QUEUE)) ?? 0;
		} else {
			const handle = audio.playback.play?.(path, config);
			length = handle?.getLengthMs?.() ?? 0;
		}
		const counter = Math.trunc(((svc.time?.defaultTicksPerSec ?? 15) * length) / 1000); // :549
		if (actor && length > 0 && f & DSF.CIRCLE) actor.setAnimatedTalking?.(length); // :551–553
		if (counter !== 0 && f & DSF.WAIT) sender.setWait?.(counter); // :555–557
	}
}

/** DisplayStringCoreVC (GSUtils.cpp:436–468). */
export function displayStringCoreVC(sender, vc, flags = 0, svc = {}) {
	// :438–441 nobody hears you in Limbo
	if (!sender || !sender.getCurrentArea?.()) return;
	Log(LogLevel.MESSAGE, "GameScript", `Displaying string on: ${sender.getScriptName?.() ?? ""}`); // :443

	const f = flags | DSF.CONST; // :446
	const actor = sender.Type === ScriptableType.ST_ACTOR ? sender : null;
	if (!actor) {
		// :448–451 verbal constants only exist on actors
		Log(LogLevel.ERROR, "GameScript", "Verbal constant not supported for non actors!");
		return;
	}

	const strref = actor.getVerbalConstant?.(vc) ?? ieStrRef.INVALID;
	// :455–467 no text (or an exported iwd soundset): play the soundset WAV instead
	if (strref === ieStrRef.INVALID || actor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE) {
		const soundRef = { ref: "" };
		actor.getVerbalConstantSound?.(soundRef, vc, f & DSF.RESOLVED); // :460
		let sound = soundRef.ref;
		// :462–466 a PC's soundset lives in its own folder
		const folder = actor.PCStats?.SoundFolder ?? "";
		if (folder && folder[0]) sound = `${folder}${DELIMITER}${sound}`;
		return displayStringCore(sender, strref, f, sound || null, svc);
	}
	displayStringCore(sender, strref, f, null, svc); // :467
}

const DELIMITER = "/"; // PathDelimiter (System/Paths.h), kept platform-neutral here

/** ClickCore (GSUtils.cpp:261–290) — verified, unit-tested (r1592-map-projectiles-clickcore.test.js). */
export function clickCore(sender, me, speed, runtime) {
	const mp = me.Pos;
	const map = sender.getCurrentArea();
	if (!map) {
		sender.releaseCurrentAction();
		return;
	}
	const size = map.getTileMap()?.getMapSize();
	const r = new Region(0, 0, size?.w ?? 0, size?.h ?? 0);
	if (!r.pointInside(mp)) {
		sender.releaseCurrentAction();
		return;
	}
	const timer = runtime.timer;
	timer?.setMoveViewPort(mp, speed, true);
	timer?.doStep(0);
	if (timer?.viewportIsMoving()) {
		sender.addActionInFront(sender.getCurrentAction());
		sender.setWait(1);
		sender.releaseCurrentAction();
		return;
	}
	runtime.gameControl?.clickMap(me); // SCRIPTCLICK-1
	sender.releaseCurrentAction();
}

/** PlaySequenceCore (GSUtils.cpp:292–351) — verified, unit-tested (r1853-gsutils-tail.test.js):
 * target/animation arm, AWAKE↔EMERGE
 * swap, stance set, then the blocking-duration tail (:338–349). */
export function playSequenceCore(sender, action, value, runtime) {
	let tar;
	if (action.objects[1]) {
		tar = runtime.matching.getScriptableFromObject(sender, action);
		if (!tar) {
			// could be an animation
			const anim = sender.getCurrentArea()?.getAnimation(action.objects[1].objectNameVar);
			if (anim) {
				anim.sequence = value;
				anim.frame = 0;
				anim.animation.length = 0;
				anim.initAnimation();
			}
			return;
		}
	} else {
		tar = sender;
	}
	const actor = asActor(tar);
	if (!actor) return;
	// WTF: AWAKE and EMERGE are reversed in iwd2
	let v = value;
	if (v === IE_ANI.AWAKE) v = IE_ANI.EMERGE;
	else if (v === IE_ANI.EMERGE) v = IE_ANI.AWAKE;
	// plays out the sequence once and stops; does not reset the stance back
	actor.setStance(v);
	// pst keeps the action non-blocking (ONE_BYTE_ANIMID, GSUtils.cpp:336)
	if (runtime.hasFeature(GFFlags.ONE_BYTE_ANIMID)) return;
	// give some time for 1 cycle of the new stance animation to play out (:340–351)
	const ca = actor.getAnims?.();
	const face = actor.getOrientation();
	const stanceAnim = ca?.getAnimation(v, face)?.[0] ?? null;
	if (!stanceAnim) {
		// port addition (rule 12): upstream would deref at(0) unconditionally
		(runtime.log ?? defaultRuntimeLog)(
			"warning",
			`PlaySequence: stance animation ${v} missing for ${actor.Name}`,
		);
		return;
	}
	const duration = Math.trunc(
		(stanceAnim.getFrameCount() * runtime.timeStruct.defaultTicksPerSec) / stanceAnim.fps,
	);
	actor.setWait(duration);
}

/** TransformItemCore (GSUtils.cpp:353–369) — verified: scan slots, match resref0,
 * setSlotItemRes(resref1, charges), onlyone break. Pinned by transform-item.test.js. */
export function transformItemCore(actor, action, onlyone) {
	let i = actor.inventory.getSlotCount();
	while (i--) {
		const item = actor.inventory.getSlotItem(i);
		if (!item) continue;
		if (!resRefEquals(item.ItemResRef, action.resref0Parameter)) continue;
		actor.inventory.setSlotItemRes(
			action.resref1Parameter,
			i,
			action.int0Parameter,
			action.int1Parameter,
			action.int2Parameter,
		);
		if (onlyone) break;
	}
}

/** MoveItemCore (GSUtils.cpp:655–739) — verified, unit-tested (move-item.test.js): MIC Invalid=-2/Full=-1/NoItem=0/
 * GotItem=1; reverse-slot actor/container removal, carried-bag fallback, familiar
 * retarget, setflag, drop-at-feet on full, lost/got feedback. Pinned by move-item.test.js. */
export function moveItemCore(
	sender,
	target,
	resref,
	flags,
	setflag,
	count,
	runtime,
	fromSlot = -1, // port addition (TAKEITEMS-1): this very item, not the last one of its name
) {
	if (!target) return -2; // MIC.Invalid
	const map = sender.getCurrentArea();
	let myinv;
	let lostitem = false;
	let gotitem = false;
	if (sender.Type === ST_ACTOR) {
		const tmp = asActor(sender);
		myinv = tmp?.inventory;
		if (tmp?.InParty) lostitem = true;
	} else if (sender.Type === ST_CONTAINER) {
		myinv = sender.inventory;
	} else {
		return -2; // MIC.Invalid
	}
	if (!myinv) return -2;
	let item =
		fromSlot >= 0
			? myinv.removeItem(fromSlot, count)
			: myinv.removeItemByRef(resref, flags, count).item;
	if (!item) {
		const gameData = runtime.gameData ?? runtime.matching?.game?.services?.gameData;
		if (!gameData) {
			(runtime.log ?? defaultRuntimeLog)(
				"warning",
				`MoveItemCore: game data unavailable while searching ${resref}`,
			);
			return 0; // MIC.NoItem
		}
		const itemTypeChecker = myinv.svc?.().checkItemType ?? runtime.checkItemType ?? checkItemType;
		item = new CREItem();
		if (!getItemContainer(item, myinv, resref, count <= 0 ? 1 : count, gameData, itemTypeChecker)) {
			(runtime.log ?? defaultRuntimeLog)(
				"debug",
				`MoveItemCore: no ${resref} found in inventory or carried bags`,
			); // port addition: upstream returns MIC.NoItem silently; scripts take what the party may have (IWD:EE 76 items)
			return 0; // MIC.NoItem
		}
	}
	item.Flags |= setflag;
	let targetActor = asActor(target);
	if (target.Type === ST_ACTOR) {
		if (targetActor?.getBase(IE.IE_EA) === IE.EA_FAMILIAR) {
			targetActor = runtime.matching.game?.findPC(1);
		}
		myinv = targetActor?.inventory;
		if (targetActor?.InParty) gotitem = true;
	} else if (target.Type === ST_CONTAINER) {
		myinv = target.inventory;
	} else {
		myinv = null;
	}
	if (lostitem && !gotitem)
		runtime.displaymsg?.displayMsgCentered(HCStrings.LostItem, FT.ANY, GUIColors.XPCHANGE, item); // GSUtils.cpp:717
	if (!myinv) return 1; // MIC.GotItem (actually lost, not gained)
	if (myinv.addSlotItem(item, SLOT_ONLYINVENTORY) !== ASI.SUCCESS) {
		map?.addItemToLocation(target.Pos, item); // drop at feet
		if (gotitem && targetActor?.InParty) {
			targetActor.verbalConstant?.(Verbal.InventoryFull, 1, 0);
			runtime.displaymsg?.displayMsgCentered(
				HCStrings.InventoryFullItemDrop,
				FT.ANY,
				GUIColors.XPCHANGE,
			); // GSUtils.cpp:731
		}
		return -1; // MIC.Full
	}
	if (gotitem && !lostitem)
		runtime.displaymsg?.displayMsgCentered(HCStrings.GotItem, FT.ANY, GUIColors.XPCHANGE, item); // GSUtils.cpp:736
	return 1; // MIC.GotItem
}

/** PolymorphCopyCore (GSUtils.cpp:741–753) — verified: copies animation id, armor
 * type, 7 colors, short/long name. Pinned by polymorph-copy.test.js. */
export function polymorphCopyCore(src, tar) {
	tar.setBase(IE.IE_ANIMATION_ID, src.getStat(IE.IE_ANIMATION_ID));
	tar.setBase(IE.IE_ARMOR_TYPE, src.getStat(IE.IE_ARMOR_TYPE));
	for (let i = 0; i < 7; i++) tar.setBase(IE.IE_COLORS + i, src.getStat(IE.IE_COLORS + i));
	tar.setName(src.getShortName(), 0);
	tar.setName(src.getName(), 1);
}

/** InspectEdges (GSUtils.cpp:755–797) — verified: the four viewport edges with
 * offset bounds. Pinned by offscreen-point.test.js. */
export function inspectEdges(vp, currentStep, offset, runtime) {
	switch (currentStep) {
		case 0:
			return offset < vp.w ? { x: vp.x + offset, y: vp.y } : null;
		case 1:
			return offset < vp.w ? { x: vp.x + offset, y: vp.y + vp.h } : null;
		case 2:
			return offset < vp.h ? { x: vp.x, y: vp.y + offset } : null;
		case 3:
			return offset < vp.h ? { x: vp.x + vp.w, y: vp.y + offset } : null;
		default:
			// GSUtils.cpp:790 — unreachable unless the caller broke the step cycle
			// rule 12: never lose this diagnostic — the shared fallback logger fires when
			// the caller-supplied runtime object has no `log` (w10 GS-13: was `runtime?.log?.`).
			(runtime?.log ?? defaultRuntimeLog)(
				"error",
				"Someone broke FindOffScreenPoint, file a bug!",
				"GSUtils",
			);
			return null;
	}
}

/** FindOffScreenPoint (GSUtils.cpp:799–856) — verified, unit-tested (r1854-gsutils-travel-dialog.test.js):
 * 640x480 centered viewport, random edge walk,
 * passable + walkable-to-goal, phase fallback to center. */
export function findOffScreenPoint(sender, flags, phase, runtime) {
	const vp0 = runtime.gameControl?.getViewport?.() ?? { x: 0, y: 0, w: 640, h: 480 };
	// aim for 640x480 so large viewports interfere less with scripting
	const vp = {
		x: vp0.x + Math.trunc((vp0.w - 640) / 2), // C++ int division truncates toward zero
		y: vp0.y + Math.trunc((vp0.h - 480) / 2),
		w: 640,
		h: 480,
	};
	const vpCenter = { x: vp.x + Math.floor(vp.w / 2), y: vp.y + Math.floor(vp.h / 2) };
	const maxRand = Math.max(vp.w, vp.h);
	// RAND is inclusive (uniform_int_distribution), so "maxRandExclusive" itself can come up
	const firstRandStep = runtime.rand(0, maxRand);
	let currentStep = runtime.rand(0, 3);
	let slowlyIncrements = 0;
	const map = sender.getCurrentArea();
	const walkableGoal = flags & CC.OBJECT ? sender.Pos : vpCenter;
	do {
		const finalRandStep = (firstRandStep + slowlyIncrements) % maxRand;
		for (let attempt = 0; attempt < 4; attempt++) {
			const p = inspectEdges(vp, currentStep, phase ? slowlyIncrements : finalRandStep, runtime);
			currentStep = (currentStep + 1) % 4;
			if (!p) continue;
			if (!(map.getBlocked(p) & PATH_MAP_FLAGS.PASSABLE)) continue;
			if (flags & CC.OBJECT) {
				if (map.isWalkableTo(p, walkableGoal, true, null)) return p;
			} else {
				return p;
			}
		}
		slowlyIncrements += 10;
	} while (slowlyIncrements < maxRand);
	return phase ? vpCenter : { x: 0, y: 0 };
}

/** CreateCreatureCore (GSUtils.cpp:858–940) — verified: copy guard, STRING1 resref,
 * offscreen/object/offset/at-feet placement, addActor+position+orientation, LastMarked,
 * play-anim/death-variable, polymorph copy. Pinned by creature-core.test.js. */
export function createCreatureCore(sender, action, flags, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const tmp = runtime.matching.getScriptableFromObject(sender, action);
	// if there is nothing to copy, don't spawn anything
	if (flags & CC.COPY && (!tmp || tmp.Type !== ST_ACTOR)) return;
	const creRef = flags & CC.STRING1 ? action.resref1Parameter : action.resref0Parameter;
	const ab = gameData?.getCreature(creRef);
	if (!ab) {
		// upstream logs ERROR naming the script's string0 parameter (GSUtils.cpp:872–874)
		(runtime.log ?? defaultRuntimeLog)(
			"error",
			`Failed to create creature! (missing creature file ${action.string0Parameter}?)`,
		);
		return;
	}
	// iwd2 allows an optional scriptname; bg2 doesn't, but this works for both
	if (flags & CC.SCRIPTNAME && action.variable1Parameter)
		ab.setScriptName(action.variable1Parameter);
	let pnt;
	let referer = sender;
	let origin = sender; // CC_OBJECT retargets the spawn origin (upstream reassigns Sender)
	switch (flags & CC.MASK) {
		case CC.OFFSCREEN:
			if (flags & CC.OBJECT && tmp) referer = tmp;
			pnt = findOffScreenPoint(referer, flags, 0, runtime);
			if (pnt.x === 0 && pnt.y === 0) pnt = findOffScreenPoint(referer, flags, 1, runtime);
			break;
		case CC.OBJECT:
			if (tmp) origin = tmp;
			pnt = {
				x: action.pointParameter.x + origin.Pos.x,
				y: action.pointParameter.y + origin.Pos.y,
			};
			break;
		case CC.OFFSET:
			pnt = {
				x: action.pointParameter.x + origin.Pos.x,
				y: action.pointParameter.y + origin.Pos.y,
			};
			break;
		default:
			// absolute point, but -1,-1 means AtFeet
			pnt = action.pointParameter;
			if (pnt && !(pnt.isInvalid?.() ?? (pnt.x === -1 && pnt.y === -1))) break;
			// only trap regions launch from the InfoPoint's TrapLaunch (GSUtils.cpp:910–911); doors use Pos
			pnt =
				origin.Type === ScriptableType.ST_PROXIMITY || origin.Type === ScriptableType.ST_TRIGGER
					? origin.TrapLaunch
					: origin.Pos;
			break;
	}
	const map = origin.getCurrentArea();
	if (!map) {
		// port addition (rule 12): upstream derefs the map unconditionally
		(runtime.log ?? defaultRuntimeLog)(
			"error",
			`CreateCreature: sender has no area; ${creRef} not spawned`,
		);
		return;
	}
	map.addActor(ab, true);
	ab.setPosition(pnt, !!(flags & CC.CHECK_IMPASSABLE));
	ab.setOrientation(clampToOrientation(action.int0Parameter), false);
	// also set as Sender's LastMarkedObject (fixes worg rider dismount killing players)
	if (origin.Type === ST_ACTOR) origin.objects.LastMarked = ab.getGlobalID();
	if (flags & CC.PLAY_ANIM) {
		createVisualEffectCorePoint(ab, ab.Pos, action.resref1Parameter, 1, runtime); // (Scriptable, Point) overload
	} else if (action.variable1Parameter) {
		ab.setScriptName(action.variable1Parameter); // death variable if it exists (iwd2)
	}
	if (flags & CC.COPY) polymorphCopyCore(tmp, ab);
}

/** ChangeAnimationCore (GSUtils.cpp:991–1026) — verified: HP copy, orientation,
 * destroySelf + addActor replacement, position with effect size, spsmpuff VVC.
 * Pinned by change-animation.test.js. */
export function changeAnimationCore(src, replacement, effect, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const tar = gameData?.getCreature(replacement);
	if (!tar) {
		(runtime.log ?? defaultRuntimeLog)(
			"warning",
			`ChangeAnimation: creature ${replacement} not found`,
		);
		return;
	}
	const map = src.getCurrentArea();
	const pos = src.Pos;
	// copy the HP, to avoid things like magically-healing trolls
	tar.BaseStats[IE.IE_HITPOINTS] = src.BaseStats[IE.IE_HITPOINTS];
	tar.setOrientation(src.getOrientation(), false);
	src.destroySelf();
	// can't SetPosition while the old actor is taking the spot
	map?.addActor(tar, true);
	tar.setPosition(pos, true, new Size(8 * effect, 8 * effect));
	if (effect) createVisualEffectCorePoint(tar, tar.Pos, "spsmpuff", 1, runtime); // point overload
}

/** NearEdge (GSUtils.cpp:1028–1031) — verified: SMPos tile has TRAVEL flag. */
export function nearEdge(escapee) {
	return !!(escapee.getCurrentArea()?.getBlockedTile(escapee.SMPos) & PATH_MAP_FLAGS.TRAVEL);
}

/** EscapeAreaCore (GSUtils.cpp:1033–1068) — verified: approach-then-escape gate,
 * Destroy/DestroyNoSee -> DestroySelf else MoveBetweenAreas, wait, action-in-front.
 * Pinned by escape-area.test.js. */
export function escapeAreaCore(sender, p, area, enter, flags, wait, runtime) {
	if (sender.CurrentActionTicks < 100) {
		const invalid = p.isInvalid ? p.isInvalid() : p.x === -1 && p.y === -1;
		if (!invalid && personalDistance(p, sender) > (runtime.maxOperatingDistance ?? 40)) {
			// MoveNearerTo returns 0 while the actor is in move, the flags value
			// (unreachable); blocking only when it is still moving and not near an edge
			// (GSUtils.cpp:1038–1046).
			const ret = moveNearerToPoint(
				sender,
				p,
				runtime.maxOperatingDistance ?? 40,
				1 /* MNT.NoRelease */,
				runtime,
			);
			if (!ret && !nearEdge(sender)) {
				if (!sender.inMove?.()) {
					(runtime.log ?? defaultRuntimeLog)("warning", "At least it said so...", "GSUtils");
				}
				// ensure the action doesn't get interrupted (Nalia Coronet #253)
				sender.CurrentActionInterruptible = false;
				return;
			}
		}
	}
	let tmp;
	if (flags === 1 /* EscapeArea.Destroy */ || flags === 2 /* EscapeArea.DestroyNoSee */) {
		tmp = "DestroySelf()";
	} else {
		tmp = `MoveBetweenAreas("${area}",[${enter.x}.${enter.y}],0)`;
	}
	(runtime.log ?? defaultRuntimeLog)("message", `Executing ${tmp} in EscapeAreaCore`, "GSUtils");
	if (wait) {
		(runtime.log ?? defaultRuntimeLog)("warning", `But wait a bit... (${wait})`, "GSUtils");
		sender.setWait(wait);
	}
	sender.releaseCurrentAction();
	sender.addActionInFront(runtime.generateAction(tmp));
}

/** MoveToObjectCore (GSUtils.cpp:1455–1513) — verified: area guard, offset/use-point
 * dest, untilsee LastSeen, personal-distance release, walkTo, retry decrement.
 * Pinned by move-to-object.test.js. */
export function moveToObjectCore(sender, action, flags, untilsee, runtime) {
	const actor = asActor(sender);
	if (!actor) {
		sender.releaseCurrentAction();
		return;
	}
	const target = runtime.matching.getStoredActorFromObject(sender, action);
	if (!target) {
		sender.releaseCurrentAction();
		return;
	}
	// avoid repeated expensive pathfinding (fighter2 bg1 keeps actor near protagonist)
	if (target.getCurrentArea() !== sender.getCurrentArea()) {
		sender.releaseCurrentAction();
		return;
	}
	let dest = {
		x: target.Pos.x + action.pointParameter.x,
		y: target.Pos.y + action.pointParameter.y,
	}; // MoveToObjectOffset adds an offset
	if (target.Type === ST_TRIGGER && target.getUsePoint()) dest = target.UsePoint;
	// GSUtils.cpp:1478 — untilsee passes halveRange=true (5th arg upstream); the
	// port's canSee takes hasFeature in that slot, so halveRange is the 6th arg here
	if (untilsee && canSee(actor, target, true, 0, runtime.hasFeature, true)) {
		sender.objects.LastSeen = target.getGlobalID();
		sender.releaseCurrentAction();
		actor.clearPath(true);
		return;
	} else if (personalDistanceScriptables(actor, target) < (runtime.maxOperatingDistance ?? 40)) {
		if (flags & IF.NOINT) actor.interrupt();
		sender.releaseCurrentAction();
		return;
	}
	if (!actor.inMove() || actor.Destination.x !== dest.x || actor.Destination.y !== dest.y) {
		actor.walkTo(dest, flags);
	}
	// hopefully this hack will prevent lockups
	if (!actor.inMove()) {
		if (flags & IF.NOINT) actor.interrupt();
		sender.releaseCurrentAction();
		return;
	}
	// try just a few times (unused in original data)
	if (action.int0Parameter) {
		action.int0Parameter--;
		if (!action.int0Parameter) {
			actor.interrupt();
			sender.releaseCurrentAction();
		}
	}
}

/** AttackCore (GSUtils.cpp:1542–1633) — verified: immobile/puppet/self/invisible-dead
 * guards, weapon equip fallback, range+LOS approach, door bash, faceTarget+performAttack.
 * Pinned by attack-core.test.js. */
export function attackCore(sender, target, flags, runtime) {
	const attacker = asActor(sender);
	if (!attacker || !target) {
		// upstream assert(attacker)/assert(target) (GSUtils.cpp:1549–1550) — debug-only;
		// port logs the refusal instead (rule 12)
		Log(
			LogLevel.WARNING,
			"AttackCore",
			"AttackCore without attacker or target: {}",
			!attacker ? "no attacker" : "no target",
		);
		return;
	}
	// if held or disabled, etc, cannot start or continue attacking
	if (attacker.immobile()) {
		attacker.Timers.roundStart = 0;
		sender.releaseCurrentAction();
		return;
	}
	// mislead and projected images can't attack
	const puppet = attacker.getStat(IE.IE_PUPPETMASTERTYPE);
	if (puppet && puppet < 3) {
		Log(
			LogLevel.DEBUG,
			"AttackCore",
			"Tried attacking with an illusionary copy: {}!",
			attacker.getName(),
		); // GSUtils.cpp:1558
		return;
	}
	const tar = asActor(target);
	if (attacker === tar) {
		sender.releaseCurrentAction();
		Log(LogLevel.WARNING, "AttackCore", "Tried attacking itself: {}!", tar.getName()); // GSUtils.cpp:1565
		return;
	}
	if (tar) {
		// release if target is invisible/dead/removed to sender
		if (
			tar.isInvisibleTo(sender) ||
			tar.getSafeStat(IE.IE_STATE_ID) & IE.STATE_DEAD ||
			(tar.getInternalFlag() & (IF.ACTIVE | IF.VISIBLE)) !== (IF.ACTIVE | IF.VISIBLE) ||
			// Port deviation (rule 25; HIDDENTARGET-1): AttackReevaluate may shoot at a creature whose
			// picture is removed. In Saradush the guards on the wall are ordered to shoot at such
			// stand-ins for the besiegers (SARGRD13.BCS), and upstream itself doubts the check for this
			// action (GSUtils.cpp:1572). IESDP, opcode 271: such a creature "may still be targeted".
			(!(flags & AC.HIDDEN_TARGET) && tar.getStat(IE.IE_AVATARREMOVAL))
		) {
			attacker.stopAttack();
			sender.releaseCurrentAction();
			attacker.addTrigger(new TriggerEntry(TRIGGER.targetunreachable, tar.getGlobalID()));
			Log(
				LogLevel.WARNING,
				"AttackCore",
				"Tried attacking invisible/dead actor: {}!",
				tar.getName(),
			); // GSUtils.cpp:1580
			return;
		}
	}
	const leftOrRight = false;
	const header = attacker.getWeapon(leftOrRight);
	if (!header) {
		attacker.stopAttack();
		attacker.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
		sender.releaseCurrentAction();
		if (tar) attacker.addTrigger(new TriggerEntry(TRIGGER.unusable, tar.getGlobalID()));
		Log(LogLevel.WARNING, "AttackCore", "Weapon unusable: {}!", attacker.getName()); // GSUtils.cpp:1594
		return;
	}
	let weaponRange = attacker.getWeaponRange(leftOrRight);
	if (target.Type === ST_DOOR || target.Type === ST_CONTAINER) weaponRange += 10;
	if (!(flags & AC.NO_SOUND) && !sender.CurrentActionTicks && !runtime.gameControl?.inDialog?.()) {
		// if the target changed, scream and display the attack message
		if (target.getGlobalID() !== sender.objects.LastTargetPersistent) {
			// Port deviation (rule 25; ATTACKLOG-1): LastTargetPersistent is set only by who reaches the target, so a
			// creature behind a fence filled the log with the same line. The original engine keeps whom it named last.
			if (target.getGlobalID() !== sender.objects.LastTargetNamed) {
				sender.objects.LastTargetNamed = target.getGlobalID();
				runtime.displaymsg?.displayConstantStringAction(
					HCStrings.ActionAttack,
					GUIColors.WHITE,
					sender,
					target,
				); // GSUtils.cpp:1606
			}
			attacker.playWarCry(5);
		}
	}
	const angle = angleFromPoints(attacker.Pos, target.Pos);
	if (
		attacker.getCurrentArea() !== target.getCurrentArea() ||
		!withinPersonalRange(attacker, target, weaponRange) ||
		!attacker.getCurrentArea()?.isVisibleLOS(attacker.Pos, target.Pos) ||
		!canSee(attacker, target, true, 0, runtime.hasFeature)
	) {
		moveNearerTo(sender, target, feet2Pixels(weaponRange, angle), 0, runtime);
		return;
	} else if (target.Type === ST_DOOR || target.Type === ST_CONTAINER) {
		// forcing a lock does not launch the trap
		if (target.isLocked?.()) target.tryBashLock?.(attacker);
		sender.releaseCurrentAction();
		return;
	}
	// action performed
	attacker.faceTarget(target);
	sender.objects.LastTarget = target.getGlobalID();
	sender.objects.LastTargetPersistent = sender.objects.LastTarget;
	attacker.performAttack(runtime.matching.game?.gameTime ?? 0);
}

/** MoveNearerTo scriptable overload (GSUtils.cpp:1636–1679) — verified: cross-area
 * travel exit + personal-distance (circleSize2Radius*3 both) unless FinalDistance. */
export function moveNearerTo(sender, target, distance, flags, runtime) {
	const mover = asActor(sender);
	if (!mover) {
		(runtime.log ?? defaultRuntimeLog)("error", "MoveNearerTo only works with actors"); // :1642
		sender.releaseCurrentAction();
		return;
	}
	const myarea = sender.getCurrentArea();
	const hisarea = target.getCurrentArea();
	let dest = target;
	let dist = distance;
	if (hisarea && hisarea !== myarea) {
		dest = myarea?.getTileMap()?.getTravelTo?.(hisarea.getScriptRef());
		if (!dest) {
			// :1653, a warning there. A creature that follows the party over the world map has no door to take (QUIETLOG-1).
			(runtime.log ?? defaultRuntimeLog)(
				"message",
				`MoveNearerTo failed to find an exit from ${myarea?.getScriptRef?.()} to ${hisarea.getScriptRef()} for ${mover.getScriptName?.()}`,
			);
			sender.releaseCurrentAction();
			return;
		}
		mover.useExit(dest.getGlobalID());
		dist = 0; // GSUtils.cpp:1657–1661 — reach the exit even with a ranged weapon.
	} else {
		mover.useExit(0);
	}
	// deliberately not GetLikelyPosition (:1665–1668)
	const p = getPositionFromScriptable(dest, false);
	// account for PersonalDistance (caller uses it, pathfinder doesn't)
	if (!(flags & MNT.FinalDistance) && dist) {
		dist += mover.circleSize2Radius() * 3;
		if (dest.Type === ST_ACTOR) dist += dest.circleSize2Radius() * 3;
	}
	moveNearerToPoint(sender, p, dist, flags, runtime);
}

/** MoveNearerTo point overload (GSUtils.cpp:1682–1716) — verified: walkTo with
 * NORETICLE|RUNNING, NoRelease guard, release when unable to move. — verified,
 * unit-tested (r1853-gsutils-tail.test.js). Returns the MNT result (GSUtils.cpp:1700–1715):
 * the passed flags when the actor cannot move and NoRelease was asked,
 * MNT.None (0) otherwise; EscapeAreaCore keys off this value (:1040). */
export function moveNearerToPoint(sender, p, wantedDistance, flags, runtime) {
	const actor = asActor(sender);
	if (!actor) {
		(runtime.log ?? defaultRuntimeLog)("error", "MoveNearerTo only works with actors"); // :1688
		sender.releaseCurrentAction();
		return 0; // MNT::None
	}
	if (!actor.inMove() || !actor.Destination.equals(p)) {
		const f = IF.NORETICLE | (runtime.gameControl?.shouldRun?.(actor) ? IF.RUNNING : 0);
		actor.walkTo(p, f, wantedDistance);
	}
	if (!actor.inMove()) {
		// didn't release: give the caller the flag value (target unreachable)
		if (flags & MNT.NoRelease) return flags;
		// GSUtils.cpp:1709–1713 — report the action before its release clears it.
		if (inDebugMode(DebugMode.PATHFINDER)) {
			logDebugPathfinder(
				"MoveNearerTo",
				"{}: ACTION ABANDON, not moving after WalkTo, releasing actionID={} (at {}, dest={}, dist={}, wanted={}, state={})",
				sender.getScriptName(),
				sender.getCurrentAction()?.actionID ?? -1,
				`(${actor.Pos.x},${actor.Pos.y})`,
				`(${p.x},${p.y})`,
				distance(p, actor),
				wantedDistance,
				actor.getMovementState(),
			);
		}
		sender.releaseCurrentAction(); // can't walk any nearer, give up
	}
	return 0; // MNT::None
}

/** SetupWishCore (GSUtils.cpp:2102–2159) — verified (2026-11-20 sweep). */
export function setupWishCore(sender, column, picks, runtime) {
	// in the original, picks was at first the number of wish choices, then hard coded to 5
	let n = picks;
	if (n === 1) n = 5;
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const tm = gameData?.loadTable("wish");
	if (!tm) {
		Log(LogLevel.ERROR, "GameScript", "Cannot find wish.2da."); // GSUtils.cpp:2110
		return;
	}
	const selects = new Array(n).fill(-1);
	const count = tm.getRowCount();
	// SetupWishObject passes WIS instead of a column; cut the 1-25 range into four pieces
	const cols = tm.getColumnCount();
	let col = column;
	if (col > cols) {
		col = Math.trunc((col - 1) / 6);
		if (col === 4) col = runtime.rand(0, 3);
	}
	for (let i = 0; i < 99; i++) {
		const varname = `wishpower${String(i).padStart(2, "0")}`;
		if (runtime.variables.checkVariable(sender, varname, "GLOBAL")) {
			runtime.variables.setVariable(sender, varname, 0, "GLOBAL");
		}
	}
	if (count < n) {
		for (let i = 0; i < count; i++) selects[i] = i;
	} else {
		for (let i = 0; i < n; i++) {
			selects[i] = runtime.rand(0, count - 1);
			let j = 0;
			while (j < i) {
				if (selects[i] === selects[j]) {
					selects[i]++;
					j = 0; // retry from the start
					continue;
				}
				j++;
			}
		}
	}
	for (let i = 0; i < n; i++) {
		if (selects[i] < 0) continue;
		const cell = tm.queryField(selects[i], col - 1);
		if (cell === "*") continue;
		const spnum = parseInt(cell, 10) || 0; // atoi: non-numeric is 0, not NaN
		const varname = `wishpower${String(spnum).padStart(2, "0")}`;
		runtime.variables.setVariable(sender, varname, 1, "GLOBAL");
	}
}

/** AmbientActivateCore (GSUtils.cpp:2162–2184) — verified, unit-tested (r1853-gsutils-tail.test.js). */
export function ambientActivateCore(sender, action, flag, runtime) {
	const map = sender.getCurrentArea();
	let anim = map?.getAnimation(action.variable0Parameter);
	if (!anim) anim = map?.getAnimation(action.objects[1]?.objectNameVar);
	if (!anim) {
		// iwd2 expects this behaviour in ar6001 by (de)activating sound_portal
		const ambientmgr = getAmbientManager(); // GSUtils.cpp:2170 (CHU-96)
		if (!ambientmgr) {
			Log(LogLevel.ERROR, "GameScript", "AmbientActivate: no ambient manager");
			return;
		}
		if (flag) ambientmgr.activateName(action.objects[1]?.objectName);
		else ambientmgr.deactivateName(action.objects[1]?.objectName);
		return;
	}
	const op = flag ? BitOp.OR : BitOp.NAND;
	anim.flags = setBits(anim.flags, AreaAnimationFlags.Active, op);
	for (let i = 0; i < anim.animation.length; ++i) {
		anim.animation[i].flags = setBits(anim.animation[i].flags, AnimationFlags.Active, op);
	}
}

/** GetItemDistance (GSUtils.cpp:2082–2099) — verified, unit-tested (move-item.test.js): cache item released before return. */
export function getItemDistance(itemres, header, angle, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const itm = gameData?.getItem(itemres);
	if (!itm) {
		Log(LogLevel.ERROR, "GameScript", "Item couldn't be found: {}.", itemres); // GSUtils.cpp:2086
		return 0;
	}
	const dist = itm.getCastingDistance(header);
	gameData.freeItem(itm, itemres, false);
	// special return values (0x7fffffff = item needs no distance, targeting mode 3)
	if (dist > 0xff000000) return 0x7fffffff;
	return feet2Pixels(dist, angle);
}

/** InterruptSpellcasting (GSUtils.cpp:2220–2262) — verified, unit-tested (r1853-gsutils-tail.test.js):
 * hit disruption +
 * dead/petrified/frozen target abort unless the spell targets the dead. */
export function interruptSpellcasting(sender, runtime) {
	const caster = asActor(sender);
	if (!caster) return false;
	// ouch, we got hit
	if (sender.InterruptCasting) {
		if (caster.InParty)
			runtime.displaymsg?.displayConstantString(HCStrings.SpellDisrupted, GUIColors.WHITE, sender); // GSUtils.cpp:2228
		else
			runtime.displaymsg?.displayConstantStringName(HCStrings.SpellFailed, GUIColors.WHITE, sender); // GSUtils.cpp:2230
		runtime.displayStringCoreVC?.(sender, Verbal.SpellDisrupted, DSF.CONSOLE); // GSUtils.cpp:2232
		return true;
	}
	// abort casting on invisible or dead targets (some spells target the dead)
	if (sender.objects.LastSpellTarget) {
		const target = runtime.matching.game?.getActorByGlobalID(sender.objects.LastSpellTarget);
		if (!target) return false;
		const state = target.getStat(IE.IE_STATE_ID);
		// GSUtils.cpp:2242–2244 compares ieDword (unsigned): with bit 31 set (STATE_CONFUSED)
		// the JS signed & would otherwise misfire — compare both sides >>> 0
		if (
			!(state & IE.STATE_DEAD) ||
			(state & ~(IE.STATE_PETRIFIED | IE.STATE_FROZEN)) >>> 0 !== state >>> 0
		) {
			return false;
		}
		const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
		const spl = gameData?.getSpell(sender.SpellResRef, true);
		if (!spl) {
			// GSUtils.cpp:2247 `if (!spl) return false;` is silent; the log is a port addition (rule 12).
			(runtime.log ?? defaultRuntimeLog)(`warning`, `Cast spell ${sender.SpellResRef} not found`);
			return false;
		}
		const seh = spl.getExtHeader(0);
		const invalidTarget = seh && seh.Target !== 3 /* TARGET_DEAD */;
		gameData?.freeSpell(spl, sender.SpellResRef, false); // GSUtils.cpp:2255
		if (!invalidTarget) return false;
		if (caster.InParty) runtime.autopause?.(AUTOPAUSE.NOTARGET, caster);
		caster.setStance(IE_ANI.READY);
		return true;
	}
	return false;
}

/** SpellCore (GSUtils.cpp:2265–2436) — verified, unit-tested (r1570-gsutils-spellcore.test.js; line-by-line match).
 * Deviations: the red colour argument of the NoSeeNoCast message is a host concern; a missing spell
 * resource is tolerated (C++ would dereference null). FreeSpell calls and the lost-spell/lost-target
 * logs mirror upstream (:2292, :2313–2345, :2398). */
export function spellCore(sender, action, flags, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	let spellRes = "";
	let level = 0;
	// iwd2 marked spell casting (MARKED_SPELL is 0)
	if (
		runtime.hasFeature(GFFlags.RULES_3ED) &&
		action.int0Parameter === 0 &&
		!action.resref0Parameter
	) {
		if (!sender.objects.LastMarkedSpell) {
			sender.releaseCurrentAction();
			return;
		}
		spellRes = resolveSpellNameFromNumber(sender.objects.LastMarkedSpell);
	}
	if (!spellRes) {
		const r = resolveSpellName(action, gameData);
		if (!r.ok) {
			sender.releaseCurrentAction();
			return;
		}
		spellRes = r.spellRes;
	}
	if (!sender.SpellResRef || sender.SpellResRef !== spellRes) {
		if (sender.CurrentActionTicks) {
			// GSUtils.cpp:2292 — the action lost its spell mid-cast
			(runtime.log ?? defaultRuntimeLog)(
				"warning",
				`SpellCore: Action (${action.actionID}) lost spell somewhere!`,
			);
		}
		sender.setSpellResRef(spellRes);
	}
	if (!sender.CurrentActionTicks) action.int2Parameter = 1;
	if (flags & SC.SETLEVEL)
		level = action.resref0Parameter ? action.int0Parameter : action.int1Parameter;
	const act = asActor(sender);
	if (act && act.immobile()) {
		sender.releaseCurrentAction();
		return;
	}
	let seeflag = 0;
	let dist = getSpellDistance(
		spellRes,
		sender,
		undefined,
		runtime.gameData ?? runtime.matching.game?.services?.gameData,
	);
	if (flags & SC.NO_DEAD && dist !== 0x7fffffff) seeflag = GA.NO_DEAD;
	const tar = runtime.matching.getStoredActorFromObject(sender, action, seeflag);
	if (!tar) {
		action.int2Parameter = 0;
		sender.releaseCurrentAction();
		if (act) act.setStance(IE_ANI.READY);
		return;
	}
	dist = getSpellDistance(
		spellRes,
		sender,
		tar.Pos,
		runtime.gameData ?? runtime.matching.game?.services?.gameData,
	);
	if (act) {
		const target = asActor(tar);
		const spl = gameData?.getSpell(sender.SpellResRef, true);
		// make sure we can still see the target
		if (
			sender !== tar &&
			target &&
			!(flags & SC.NOINTERRUPT) &&
			((!(spl?.Flags & SPL_FLAGS.TARGETS_INVISIBLE) && target.isInvisibleTo(sender, 7)) ||
				(tar.getInternalFlag() & (IF.ACTIVE | IF.VISIBLE)) !== (IF.ACTIVE | IF.VISIBLE) ||
				target.getStat(IE.IE_AVATARREMOVAL))
		) {
			sender.releaseCurrentAction();
			sender.addTrigger(new TriggerEntry(TRIGGER.targetunreachable, tar.getGlobalID()));
			runtime.displaymsg?.displayConstantStringName(HCStrings.NoSeeNoCast, GUIColors.RED, sender); // GSUtils.cpp:2346
			// Port deviation (rule 25, TARGETPAUSE-1): GSUtils.cpp:2347 pauses for enemies, too
			if (sender.InParty) runtime.autopause?.(AUTOPAUSE.NOTARGET, sender);
			gameData?.freeSpell(spl, sender.SpellResRef, false); // GSUtils.cpp:2345
			return;
		}
		// move near to target
		if (flags & SC.RANGE_CHECK && dist !== 0x7fffffff) {
			if (personalDistanceScriptables(tar, sender) > dist) {
				gameData?.freeSpell(spl, sender.SpellResRef, false); // :2352
				moveNearerTo(sender, tar, dist, 2 /* MNT.FinalDistance */, runtime);
				return;
			}
			if (!sender.getCurrentArea()?.isVisibleLOS(sender.SMPos, tar.SMPos)) {
				if (!(spl?.Flags & SPL_FLAGS.NO_LOS)) {
					gameData?.freeSpell(spl, sender.SpellResRef, false); // :2358
					moveNearerTo(sender, tar, dist, 2 /* MNT.FinalDistance */, runtime);
					return;
				}
			}
			if (act.inMove()) {
				gameData?.freeSpell(spl, sender.SpellResRef, false); // :2367 (finish approach first)
				return; // finish approach before casting
			}
		}
		if (tar !== sender) act.setOrientationFromPoints(act.Pos, tar.Pos, false);
		act.setModal(Modal.None); // stop doing anything else
		gameData?.freeSpell(spl, sender.SpellResRef, false); // :2377
	}
	if (flags & SC.AURA_CHECK && action.int2Parameter && sender.auraPolluted()) return;
	sender.CurrentActionInterruptible = false; // guard the casting part
	let duration;
	if (!action.int2Parameter) {
		duration = sender.CurrentActionState--;
	} else {
		duration = sender.castSpell(
			tar,
			!!(flags & SC.DEPLETE),
			!!(flags & SC.INSTANT),
			!!(flags & SC.NOINTERRUPT),
			level,
		);
	}
	if (sender.Type === ST_DOOR) duration = 0;
	if (duration === -1) {
		action.int2Parameter = 0;
		sender.releaseCurrentAction();
		return;
	} else if (duration > 0) {
		if (action.int2Parameter) {
			sender.CurrentActionState = duration;
			action.int2Parameter = 0;
		}
		if (!(flags & SC.NOINTERRUPT) && interruptSpellcasting(sender, runtime)) {
			action.int2Parameter = 0;
			sender.releaseCurrentAction();
		}
		return;
	}
	if (!(flags & SC.NOINTERRUPT) && interruptSpellcasting(sender, runtime)) {
		action.int2Parameter = 0;
		sender.releaseCurrentAction();
		return;
	}
	if (sender.objects.LastSpellTarget) {
		sender.castSpellEnd(level, !!(flags & SC.INSTANT));
	} else if (!sender.objects.LastTargetPos.isInvalid()) {
		sender.castSpellPointEnd(level, !!(flags & SC.INSTANT));
	} else {
		// GSUtils.cpp:2430 — the cast lost its target mid-flight
		(runtime.log ?? defaultRuntimeLog)(
			"error",
			`SpellCore: Action (${action.actionID}) lost target somewhere!`,
		);
	}
	action.int2Parameter = 0;
	sender.releaseCurrentAction();
}

/** SpellPointCore (GSUtils.cpp:2439–2552) — verified, unit-tested (r1571-gsutils-spellpointcore.test.js; line-by-line match).
 * Deviation: a missing spell resource is tolerated (C++ would dereference null). */
export function spellPointCore(sender, action, flags, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	let level = 0;
	const r = resolveSpellName(action, gameData);
	if (!r.ok) {
		sender.releaseCurrentAction();
		return;
	}
	const spellRes = r.spellRes;
	if (!sender.SpellResRef || sender.SpellResRef !== spellRes) {
		if (sender.CurrentActionTicks) {
			// GSUtils.cpp:2445
			(runtime.log ?? defaultRuntimeLog)(
				"warning",
				`SpellPointCore: Action (${action.actionID}) lost spell somewhere!`,
			);
		}
		sender.setSpellResRef(spellRes);
	}
	if (!sender.CurrentActionTicks) action.int2Parameter = 1;
	if (flags & SC.SETLEVEL)
		level = action.resref0Parameter ? action.int0Parameter : action.int1Parameter;
	const act = asActor(sender);
	if (act) {
		if (act.immobile()) {
			sender.releaseCurrentAction();
			return;
		}
		if (flags & SC.RANGE_CHECK) {
			const dist = getSpellDistance(
				spellRes,
				sender,
				action.pointParameter,
				runtime.gameData ?? runtime.matching.game?.services?.gameData,
			);
			if (personalDistance(action.pointParameter, sender) > dist) {
				moveNearerToPoint(sender, action.pointParameter, dist, 2 /* MNT.FinalDistance */, runtime);
				return;
			}
			const spl = gameData?.getSpell(sender.SpellResRef, true);
			if (
				!sender
					.getCurrentArea()
					?.isVisibleLOS(sender.SMPos, new SearchmapPoint(action.pointParameter))
			) {
				// GSUtils.cpp:2481–2488: free the spell in BOTH arms of the LOS check
				if (!(spl?.Flags & SPL_FLAGS.NO_LOS)) {
					gameData?.freeSpell(spl, sender.SpellResRef, false);
					moveNearerToPoint(
						sender,
						action.pointParameter,
						dist,
						2 /* MNT.FinalDistance */,
						runtime,
					);
					return;
				}
				gameData?.freeSpell(spl, sender.SpellResRef, false);
			}
			if (act.inMove()) return;
		}
		act.setOrientationFromPoints(act.Pos, action.pointParameter, false);
		act.setModal(Modal.None);
	}
	if (flags & SC.AURA_CHECK && action.int2Parameter && sender.auraPolluted()) return;
	sender.CurrentActionInterruptible = false;
	let duration;
	if (!action.int2Parameter) {
		duration = sender.CurrentActionState--;
	} else {
		duration = sender.castSpellPoint(
			action.pointParameter,
			!!(flags & SC.DEPLETE),
			!!(flags & SC.INSTANT),
			!!(flags & SC.NOINTERRUPT),
			level,
		);
	}
	if (sender.Type === ST_DOOR) duration = 0;
	if (duration === -1) {
		sender.releaseCurrentAction();
		return;
	} else if (duration > 0) {
		if (action.int2Parameter) {
			sender.CurrentActionState = duration;
			action.int2Parameter = 0;
		}
		if (!(flags & SC.NOINTERRUPT) && interruptSpellcasting(sender, runtime))
			sender.releaseCurrentAction();
		return;
	}
	if (!(flags & SC.NOINTERRUPT) && interruptSpellcasting(sender, runtime)) {
		sender.releaseCurrentAction();
		return;
	}
	if (!sender.objects.LastTargetPos.isInvalid()) {
		sender.castSpellPointEnd(level, !!(flags & SC.INSTANT));
	} else {
		// GSUtils.cpp:2547 — the point cast lost its target mid-flight
		(runtime.log ?? defaultRuntimeLog)(
			"error",
			`SpellPointCore: Action (${action.actionID}) lost target somewhere!`,
		);
	}
	sender.releaseCurrentAction();
}

/** AddXPCore (GSUtils.cpp:2554–2583) — verified: exptable/xplist lookup, P_ prefix
 * party split, divide flag, DS_GOTXP. Pinned by xp-core.test.js. */
export function addXPCore(action, runtime, divide) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const game = runtime.matching.game;
	const xptable = gameData?.loadTable(
		runtime.hasFeature(GFFlags.HAS_EXPTABLE) ? "exptable" : "xplist",
	);
	// GSUtils.cpp:2564–2566 — DisplayString(ieStrRef, GUIColors::XPCHANGE, STRING_FLAGS::SOUND):
	// the strref goes through the TLK and the colour/flag constants, not a literal. The former
	// single-argument `runtime.displayString?.()` made the host print "Experience: <strref>"
	// (wave-13 S6-03).
	if (action.int0Parameter > 0 && (runtime.hasFeedback?.(32 /* FT_MISC */) ?? true)) {
		const msg = runtime.displaymsg;
		if (msg?.displayStringRef) {
			msg.displayStringRef(action.int0Parameter, GUIColors.XPCHANGE, STRING_FLAGS.SOUND);
		} else {
			// Upstream's `core->GetDisplayMessage()` always exists; the port's runtime seam is
			// boot-patched, and the optional call dropped the XP line silently (wave-14 S6-03).
			Log(
				LogLevel.WARNING,
				"GameScript",
				"AddXP: no displaymsg seam — the experience message is dropped (strref {})",
				action.int0Parameter,
			);
		}
	}
	if (!xptable) {
		Log(LogLevel.ERROR, "GameScript", "Can't perform AddXP2DA/AddXPVar!"); // GSUtils.cpp:2568
		return;
	}
	const xpvalue = String(xptable.queryField(action.string0Parameter, "0") ?? "0"); // level unused
	const atoi = (str) => Number.parseInt(str, 10) || 0;
	// GSUtils.cpp:1093–1102: AddXPVar forces a party divide on the raw value (atoi, so a
	// "P_" value gives 0); otherwise "P_" divides, and anything else goes to everyone
	if (divide) game?.shareXP(atoi(xpvalue), 1 /* SX_DIVIDE */);
	else if (xpvalue.startsWith("P_")) game?.shareXP(atoi(xpvalue.slice(2)), 1 /* SX_DIVIDE */);
	else game?.shareXP(atoi(xpvalue), 0);
	runtime.playDefaultSound?.(31 /* DS_GOTXP, defsounds.h:43 */, SFXChannel.ACTIONS); // GSUtils.cpp:2583
}

/** RunAwayFromCore (GSUtils.cpp:2652–2714) — verified: dead/STOPATTACK release,
 * pst int1 => NoInterrupt (:2667), flee-state countdown, threat point or stored
 * actor, max distance from gamedata->GetStepTime() (:2697–2701, area-independent),
 * MOD_ABSOLUTE morale reset (:2711). Upstream's own TODO stands: LeaveArea only
 * resets morale (:2708–2710). Pinned by runaway-core.test.js. */
export function runAwayFromCore(sender, action, runtime, flags) {
	const actor = asActor(sender);
	if (!actor) {
		sender.releaseCurrentAction();
		return;
	}
	// Avenger: being dead still interrupts RunAwayFromNoInterrupt (:2624).
	if (sender.getInternalFlag() & IF.STOPATTACK) {
		sender.releaseCurrentAction();
		return;
	}
	let runFlags = flags;
	if (action.int1Parameter) runFlags |= RunAway.NoInterrupt; // :2632–2634
	if (sender.CurrentActionState > 0) {
		sender.CurrentActionState--;
		return;
	}
	if (sender.CurrentActionTicks > 0) {
		if (runFlags & RunAway.NoInterrupt) actor.interrupt();
		sender.releaseCurrentAction();
		return;
	}
	sender.CurrentActionState = action.int0Parameter;
	let start = action.pointParameter;
	if (!(runFlags & RunAway.UsePoint)) {
		const tar = runtime.matching.getStoredActorFromObject(sender, action);
		if (!tar) {
			sender.releaseCurrentAction();
			return;
		}
		start = tar.Pos;
	}
	const speed = actor.getSpeed();
	let maxDistance = action.int0Parameter;
	if (speed) {
		// gamedata->GetStepTime() via the engine's one step-time resolver (Map.getStepTime);
		// an area-less actor reads gamedata directly — upstream needs no area here.
		const stepTime =
			actor.getCurrentArea()?.getStepTime(actor) ??
			(runtime.gameData ?? actor.services?.gameData)?.getStepTime();
		if (stepTime === undefined) {
			Log(LogLevel.WARNING, "GameScript", "RunAwayFromCore: no gamedata step time; distance 0");
		}
		// int * int / float_t, then static_cast<int> (:2665).
		maxDistance = Math.trunc(Math.fround(Math.imul(maxDistance, stepTime ?? 0) / speed));
	}
	if (runFlags & RunAway.NoInterrupt) actor.noInterrupt();
	actor.runAwayFrom(start, maxDistance, false);
	if (runFlags & RunAway.LeaveArea && actor.shouldModifyMorale()) {
		actor.newBase(IE.IE_MORALE, 20, MOD_TYPE.ABSOLUTE);
	}
}

/** MoveGlobalObjectCore (GSUtils.cpp:2716–2742) — verified: target/to resolution,
 * offscreen dest, persistent/movement-effect gate, MoveBetweenAreasCore + familiars
 * for the protagonist. Pinned by move-global.test.js. */
export function moveGlobalObjectCore(sender, action, flags, runtime) {
	const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
	if (!actor) {
		(runtime.log ?? defaultRuntimeLog)(
			"warning",
			`Action ${action.actionID}: target object not found`,
		);
		return;
	}
	const to = runtime.matching.getScriptableFromObject2(sender, action);
	if (!to) return;
	const map = to.getCurrentArea();
	if (!map) return;
	let dest = to.Pos;
	if (flags & CC.OFFSCREEN) {
		dest = findOffScreenPoint(to, CC.OBJECT, 0, runtime);
		if (dest.x === 0 && dest.y === 0) dest = findOffScreenPoint(to, CC.OBJECT, 1, runtime);
	}
	const game = runtime.matching.game;
	if (actor.persistent() || !createMovementEffect(game, actor, map.getScriptRef(), dest, 0)) {
		moveBetweenAreasCore(game, actor, map.getScriptRef(), dest, -1, true);
		if (actor === game?.getPC(0, false)) {
			game.moveFamiliars(map.getScriptRef(), dest, -1);
		}
	}
}

/**
 * SetVariable / SetPointVariable / CheckVariable / CheckPointVariable / VariableExists
 * (GSUtils.cpp:1787–1922). Upstream reads the core->GetGame() / NoCreate / HasKaputz
 * globals; this holder carries them as injected state (DI seam for `core->` globals).
 */
export class ScriptVariables {
	constructor(game, { noCreate = false, hasKaputz = false } = {}) {
		this.game = game;
		this.noCreate = noCreate;
		this.hasKaputz = hasKaputz;
	}

	/** FindMap/GetMap(index) (Game.cpp:668–686) only looks at loaded areas. */
	#areaLocals(context) {
		if (!this.game) return null;
		const index = this.game.findMap(context);
		return index < 0 ? null : this.game.getMap(index)?.locals;
	}

	/** SetVariable / CheckVariable address decoding (GSUtils.cpp:1787–1829,1837–1888). */
	#address(sender, name, context) {
		let scope = context.slice(0, RESREF_SIZE);
		let key = name;
		if (!scope) {
			scope = name.slice(0, 6);
			key = name.slice(name[6] === ":" ? 7 : 6);
		}
		scope = scope.toUpperCase();
		let vars;
		switch (scope) {
			case "MYAREA":
				vars = sender.getCurrentArea()?.locals;
				break;
			case "LOCALS":
				vars = sender.locals;
				break;
			case "GLOBAL":
				vars = this.game?.locals;
				break;
			default:
				vars = this.hasKaputz && scope === "KAPUTZ" ? this.game?.kaputz : this.#areaLocals(scope);
		}
		return { vars, key: key.slice(0, IE_VARIABLE_SIZE) };
	}

	setVariable(sender, name, value, context = "") {
		const { vars, key } = this.#address(sender, name, context);
		if (!vars) {
			// GSUtils.cpp:1826–1828
			if (inDebugMode(DebugMode.VARIABLES))
				Log(LogLevel.WARNING, "GameScript", "Invalid variable {} {} in SetVariable", context, name);
			return;
		}
		// Port addition: the VARIABLES trace of every successful set (globals are
		// game state; upstream only reports the invalid case above).
		if (inDebugMode(DebugMode.VARIABLES))
			logData(
				LogLevel.DEBUG,
				"Variables",
				{
					scope: context || null,
					name: key,
					value: value >>> 0,
					sender: sender?.getScriptName?.() ?? null,
				},
				"SetVariable {}{} = {}",
				context ? `${context}:` : "",
				key,
				value >>> 0,
			);
		vars.updateOrCreate(key, value >>> 0, this.noCreate);
	}

	/** Null represents an invalid scope. An unset variable in a valid scope reads as zero. */
	checkVariable(sender, name, context = "") {
		const { vars, key } = this.#address(sender, name, context);
		return vars ? (vars.find(key)?.value ?? 0) >>> 0 : null;
	}

	/** SetPointVariable (GSUtils.cpp:1832–1835) / CheckPointVariable (:1890–1894). */
	setPointVariable(sender, name, point, context) {
		this.setVariable(sender, name, ((point.y & 0xffff) << 16) | (point.x & 0xffff), context);
	}

	checkPointVariable(sender, name, context) {
		const value = this.checkVariable(sender, name, context);
		// GSUtils.cpp:1890–1894 — an invalid scope yields val 0, i.e. Point(0,0),
		// never null (CheckVariable's valid out-param is ignored here upstream)
		return value === null ? new Point(0, 0) : new Point(value & 0xffff, value >>> 16);
	}

	/** VariableExists (GSUtils.cpp:1897–1923). Uses the literal name in every scope. */
	variableExists(sender, name, context = "") {
		const key = name.slice(0, IE_VARIABLE_SIZE);
		return Boolean(
			sender.getCurrentArea()?.locals.find(key) ||
				sender.locals.find(key) ||
				(this.hasKaputz && this.game?.kaputz.find(key)) ||
				this.game?.locals.find(key) ||
				this.#areaLocals(context.slice(0, RESREF_SIZE).toUpperCase())?.find(key),
		);
	}
}

// GetPolygon2DA (GSUtils.cpp:2187–2217) — ISLANDxx.2da vertex lists, cached per
// index. MAX_ISLAND_POLYGONS=10 (GSUtils.cpp:2186). Upstream keeps the cache in a
// function-local `static` `polygons` array, which dies with the process; the port
// hangs one bounded 10-slot array off the owning GameData in a WeakMap instead, so a
// second game booted in the same process cannot read the first game's polygons and
// the cache is collected with its GameData (w10 GS-12; rule 21 — one slot per index,
// no growth). — verified, unit-tested (r1674-wave10-lowbatch2.test.js).
const MAX_ISLAND_POLYGONS = 10;
const islandPolygonCaches = new WeakMap();
function islandPolygonCache(gameData) {
	let cache = islandPolygonCaches.get(gameData);
	if (!cache) {
		cache = new Array(MAX_ISLAND_POLYGONS).fill(null);
		islandPolygonCaches.set(gameData, cache);
	}
	return cache;
}
export function getPolygon2DA(index, gameData) {
	if (index >= MAX_ISLAND_POLYGONS) return null;
	const islandPolygons = islandPolygonCache(gameData);
	if (islandPolygons[index]) return islandPolygons[index];
	const resRef = `ISLAND${String(index).padStart(2, "0")}`;
	const tm = gameData.loadTable?.(resRef);
	if (!tm) return null;
	const cnt = tm.getRowCount();
	if (!cnt) return null;
	const p = [];
	for (let i = 0; i < cnt; i++) {
		p.push(new Point(tm.queryFieldSigned(i, 0), tm.queryFieldSigned(i, 1)));
	}
	islandPolygons[index] = new GemPolygon(p, null);
	return islandPolygons[index];
}

/**
 * OverrideStatsIDS (GSUtils.cpp:2746–2758) — 3ed remaps a handful of precompiled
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

const APP_NOTURN = 0x4000; // Actor.h:210 — doesn't face gabber in dialogue

/** BeginDialog's inline turn-to-face block (GSUtils.cpp:1347–1359), shared by both limbs. */
function face(actor, other) {
	if (
		!actor ||
		actor.svc().immobile(actor) ||
		actor.getStat(IE.IE_STATE_ID) & IE.STATE_SLEEP ||
		actor.AppearanceFlags & APP_NOTURN
	)
		return false;
	actor.setOrientationFromPoints(actor.Pos, other.Pos, true);
	if (actor.InParty) actor.setStance(IE_ANI.READY);
	return true;
}

/**
 * Port addition (owner directive 2026-12-23, The Black Pits): where the hero's death does not end the
 * game (team rule), a conversation meant for the dead hero goes to the first living member in the same
 * area. Upstream refuses it, and a won arena fight then never ends: OHBARE1.BCS opens Dennaton's
 * closing talk with Player1 only, and the raise (OHBRAISE) comes after that talk.
 */
function standInForFallenHero(sender, action, game, runtime) {
	if (game?.protagonistMode !== 2 /* ProtagonistMode.Team (Game.h:51) */) return null;
	if (!runtime.hasFeature?.(GFFlags.HAS_EE_EFFECTS)) return null;
	const hero = game.getPC(0, false);
	const isDown = (pc) => Boolean(pc.getStat(IE.IE_STATE_ID) & IE.STATE_NOSAVE);
	if (!hero || !isDown(hero)) return null;
	if (runtime.matching.getStoredActorFromObject(sender, action, 0) !== hero) return null;
	const area = hero.getCurrentArea();
	const standIn = game.pcs.find((pc) => !isDown(pc) && pc.getCurrentArea() === area) ?? null;
	if (standIn)
		Log(
			LogLevel.MESSAGE,
			"GameScript",
			"{} answers for the fallen hero (Sender: {})",
			standIn.getName(),
			sender.getScriptName(),
		);
	return standIn;
}

/**
 * Port addition (owner directive 2026-12-23, The Black Pits): a cutscene's talk with [PC] reaches the
 * nearest living party member in the area even beyond the speaker's sight. Upstream matches [PC] by
 * sight only (Matching.cpp:96–122); in OHBCUT24.BCS Dennaton stands on a dais about 750 pixels from
 * where OH8400 lets the party in, so the talk was refused and the cutscene never ended.
 */
function partyMemberOutOfSight(sender, action, game, runtime) {
	if (!runtime.hasFeature?.(GFFlags.HAS_EE_EFFECTS)) return null;
	if (!runtime.gameControl?.inCutscene?.()) return null;
	const object = action.objects?.[1];
	if (!object || object.objectName) return null;
	const [ea, ...rest] = object.objectFields ?? [];
	if (ea !== IE.EA_PC || rest.some(Boolean) || object.objectFilters?.some(Boolean)) return null;
	const area = sender.getCurrentArea?.();
	let nearest = null;
	let best = Number.POSITIVE_INFINITY;
	for (const pc of game?.pcs ?? []) {
		if (pc.getStat(IE.IE_STATE_ID) & IE.STATE_NOSAVE || pc.getCurrentArea() !== area) continue;
		const distance = squaredDistance(sender.Pos, pc.Pos);
		if (distance < best) [nearest, best] = [pc, distance];
	}
	if (nearest)
		Log(
			LogLevel.MESSAGE,
			"GameScript",
			"{} is out of sight of {} and is addressed all the same (cutscene)",
			nearest.getName(),
			sender.getScriptName(),
		);
	return nearest;
}

/** BeginDialog (GSUtils.cpp:1135–1387). Approach branches retain the blocking action.
 * The refusal arms and the end-to-end flow are pinned by r1854-gsutils-travel-dialog.test.js
 * and dialog-links.test.js. — verified, unit-tested (r1854-gsutils-travel-dialog.test.js). */
export function beginDialog(sender, action, flags, runtime) {
	const handler = runtime.dialogHandler;
	const gameControl = handler?.gameControl;
	const game = handler?.game ?? runtime.matching?.game;
	let target =
		runtime.matching.getStoredActorFromObject(sender, action, GA.NO_DEAD) ??
		standInForFallenHero(sender, action, game, runtime) ??
		partyMemberOutOfSight(sender, action, game, runtime);
	let source = flags & BD.OWN ? target : sender;
	if (!source) {
		// GSUtils.cpp:1148–1153 — names the sender, its type and the flags (DMA-2)
		Log(
			LogLevel.ERROR,
			"GameScript",
			"Speaker for dialog couldn't be found (Sender: {}, Type: {}) Flags:{}.",
			sender.getScriptName(),
			sender.Type,
			flags,
		);
		sender.releaseCurrentAction();
		return;
	}
	if (!(source.getInternalFlag() & IF.VISIBLE)) {
		sender.releaseCurrentAction();
		return;
	}
	if (!asActor(target)) {
		// GSUtils.cpp:1161–1175 — the sender, its debug dump and the target object (DMA-2). Somebody who
		// waits for "a hero" to come into sight asks every second: no error (QUIETLOG-1).
		const object = action.objects?.[1];
		const level = object && !object.objectName ? LogLevel.MESSAGE : LogLevel.ERROR;
		Log(
			level,
			"GameScript",
			"Target for dialog couldn't be found (Sender: {}, Type: {}).",
			sender.getScriptName(),
			sender.Type,
		);
		if (level === LogLevel.ERROR) asActor(sender)?.dump?.();
		Log(
			level,
			"GameScript",
			"{}",
			`Target object: ${object ? dumpObject(object, false) : "<NULL>\n"}`,
		);
		sender.releaseCurrentAction();
		return;
	}

	const speaker = asActor(source);
	if (speaker && speaker.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) {
		runtime.log("error", "Speaker is dead, cannot start dialogue");
		sender.releaseCurrentAction();
		return;
	}
	const protagonist = speaker ? game?.getPC(0, false) : null;
	const swap = !speaker || target === protagonist || (speaker !== protagonist && target.InParty);
	const range = runtime.maxOperatingDistance;
	if (flags & BD.CHECKDIST) {
		if (speaker) {
			const pstBonus = runtime.hasFeature(GFFlags.PST_STATE_FLAGS) ? 160 : 0;
			const max = (range + speaker.getBase(IE.IE_DIALOGRANGE) + pstBonus) >>> 0;
			if (
				source.getCurrentArea() !== target.getCurrentArea() ||
				personalDistanceScriptables(source, target) > max
			) {
				moveNearerTo(sender, target, range, MNT.FinalDistance, runtime);
				return;
			}
		} else {
			if (target.inMove()) return;
			const point = getTalkPositionFromScriptable(source);
			if (
				personalDistance(point, target) > range &&
				!moveNearerToPoint(target, point, range, MNT.NoRelease, runtime)
			)
				return;
		}
	}

	if (!gameControl) {
		runtime.log("warning", "Dialog cannot be initiated because there is no GameControl");
		sender.releaseCurrentAction();
		return;
	}
	const inDialog = () => Boolean(gameControl.getDialogueFlags() & DF_IN_DIALOG);
	if (inDialog() && flags & BD.INTERRUPT) handler.endDialog(true);
	if (inDialog()) {
		runtime.log("warning", "Dialog cannot be initiated because there is already one");
		sender.releaseCurrentAction();
		return;
	}
	handler.setCutSceneMode(false);

	const busy = (name, entity) => {
		runtime.dialogTokens.set("TARGET", name);
		handler.emit({ type: "feedback", constant: HCStrings.TargetBusy, entity });
	};
	const feedbackDialog = (actor) => actor.getDialog(GD_FEEDBACK, (name) => busy(name, actor));
	const location = flags & BD.LOCMASK;
	let ref = "";
	switch (location) {
		case BD.STRING0:
			ref = action.string0Parameter.slice(0, RESREF_SIZE);
			if (flags & BD.SETDIALOG) source.setDialog(ref);
			break;
		case BD.SOURCE:
			ref = speaker && !swap ? feedbackDialog(speaker) : source.getDialog();
			break;
		case BD.TARGET:
			ref = swap || speaker === target ? source.getDialog() : feedbackDialog(target);
			break;
		case BD.RESERVED:
			ref = "PLAYER1";
			break;
		case BD.INTERACT: {
			if (game.banterBlockFlag || game.banterBlockTime) {
				runtime.log("message", "Banterblock disabled interaction");
				sender.releaseCurrentAction();
				return;
			}
			const table = handler.loadTable("interdia");
			const column = game.expansion === GAME_TOB ? "25FILE" : "FILE";
			ref = table?.queryField(source.getScriptName(), column).slice(0, RESREF_SIZE) ?? "";
			break;
		}
		default:
			break;
	}
	if (speaker !== target) {
		const queued = target.getNextAction();
		const current = target.getCurrentAction();
		if (
			(target.getInternalFlag() & IF.NOINT && !current && queued) ||
			(!swap && !(flags & BD.INTERRUPT) && (current || queued))
		) {
			busy(target.getName(), target);
			sender.releaseCurrentAction();
			return;
		}
		if (swap) [source, target] = [target, source];
	}
	if (runtime.hasFeature(GFFlags.RULES_3ED)) {
		for (let i = game.getPartySize(false) - 1; i >= 0; i--)
			game.getPC(i, false).clearActions(2, runtime);
	}
	if (source !== target) {
		face(asActor(source), target);
		const listener = asActor(target);
		if (face(listener, source) && !gameControl.inCutscene?.()) {
			gameControl.setDialogueFlags(DF_IN_DIALOG, BitOp.OR);
			try {
				listener.dialogInterrupt((kind) =>
					handler.emit({ type: "verbal", entity: listener, kind }),
				);
			} finally {
				gameControl.setDialogueFlags(DF_IN_DIALOG, BitOp.NAND);
			}
		}
	}
	if (flags & BD.TALKCOUNT) gameControl.setDialogueFlags(DF_TALKCOUNT, BitOp.OR);
	else if (location === BD.INTERACT) gameControl.setDialogueFlags(DF_INTERACT, BitOp.OR);
	handler.dictionary.set("DialogChoose", -1);
	if (!handler.initDialog(source, target, ref) && !(flags & BD.NOEMPTY)) {
		handler.emit({ type: "feedback", constant: HCStrings.NothingToSay, entity: target });
	}
	sender.releaseCurrentAction();
}
