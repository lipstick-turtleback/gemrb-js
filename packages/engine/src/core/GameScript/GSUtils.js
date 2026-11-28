// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/GSUtils.cpp core/GameScript/GSUtils.h
// Purpose: GSUtils implementation for game script evaluation and dispatch.
// Readiness: 53% (partial) / 46% (partial)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Object matching helpers from GemRB core/GameScript/GSUtils.cpp.

import { GA, IE } from "../../includes/ie_stats.js";
import { SClassID } from "../../includes/SClassID.js";
import { SFXChannel } from "../Audio/AudioSettings.js";
import { distance, ScriptableType, squaredDistance, withinRange } from "../Core.js";
import { GUIColors } from "../DisplayMessage.js";
import { FX_DURATION } from "../Effect.js";
import { EffectQueue, MAX_EFFECTS } from "../EffectQueue.js";
import { BitOp, GFFlags, setBits } from "../globals.js";
import { SLOT } from "../Inventory.js";
import { DiffMode, ieStrRef, RESREF_SIZE, resRefEquals } from "../ie_types.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { clampToOrientation } from "../Orientation.js";
import { Point, Region } from "../Region.js";
import { IE_ANI } from "../Scriptable/Movable.js";
import { Scriptable } from "../Scriptable/Scriptable.js";
import { getSpellDistance as canonicalGetSpellDistance } from "../Spell.js";
import { WMP_ENTRY } from "../WorldMap.js";
import { defineStringUnion } from "./ActionParams.js";
import { ACTION_DEFERRED, DSF } from "./ScriptFlags.js";
import { Targets } from "./Targets.js";

const { ST_ACTOR, ST_AREA, ST_GLOBAL, ST_TRIGGER, ST_PROXIMITY, ST_TRAVEL, ST_DOOR, ST_CONTAINER } =
	ScriptableType;
const asActor = (entity) => (entity?.Type === ST_ACTOR ? entity : null);

// TODO(unverified): DisplayStringCore/DisplayStringCoreVC (GSUtils.cpp:434–559) remain host-injected seams in boot.js; migrating their text/audio policy requires cross-file service wiring.

/** SetMarkedSpell (Actions.cpp:5687–5703), also used by Triggers.cpp:2343–2349. */
export function setMarkedSpell(sender, spellID) {
	const actor = asActor(sender);
	if (!actor) return;
	if (spellID && (actor.objects.LastMarkedSpell || !actor.spellbook?.haveSpellById(spellID, 0))) {
		return;
	}
	actor.objects.LastMarkedSpell = spellID;
}

/** CreateMovementEffect (GSUtils.cpp:1363–1379, Interface.cpp:3679–3721). */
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
	if (game.svc().hasFeature(GFFlags.RULES_3ED) && game.services.saveAsOriginal && !actor.InParty) {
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

/** Async resource seam for synchronous GetMap in GSUtils.cpp:1382–1395. */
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
 * Port seam for Actions.cpp:732–743,2671–2684,3194–3235. GemRB can load the
 * direct destination synchronously (GSUtils.cpp:1382–1395). A host resource cache
 * miss holds the action and its followers until the destination is prepared.
 * Returns true only for a successful direct move.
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

/** MoveBetweenAreasCore (GSUtils.cpp:1382–1417). A failed load keeps the source intact. */
export function moveBetweenAreasCore(game, actor, area, position, face, adjust) {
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

/** MIC (GSUtils.h:54–60) — verified, unit-tested. */
export const MIC = Object.freeze({ Invalid: -2, Full: -1, NoItem: 0, GotItem: 1 });

/** MNT (GSUtils.h:62–67) — verified, unit-tested. */
export const MNT = Object.freeze({ None: 0, NoRelease: 1, FinalDistance: 2 });

export const GroupType = Object.freeze({ Enemy: 0, PC: 1, Neutral: 2 }); // Matching.h:24–28

/** StoreHasItemCore (GSUtils.cpp:217–232). Triggers are deliberately not used
 * (pst style) — they could create infinite loops. The store stays cached: no
 * SaveStore since nothing changed. */
export function storeHasItemCore(storename, itemname, gameData, log = () => {}) {
	const store = gameData.getStore(storename);
	if (!store) {
		log("error", "Store cannot be opened!");
		return false;
	}
	return store.findItem(itemname, false) !== -1;
}

/** HasItemCore (GSUtils.cpp:370–399) — inventory search, recursing into bags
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

/** RemoveStoreItem (GSUtils.cpp:401–408) — the store changed, so save it. */
export function removeStoreItem(storeName, itemName, gameData, count = 0, log = () => {}) {
	const store = gameData.getStore(storeName);
	if (!store) {
		log("error", "Store cannot be opened!");
		return false;
	}
	store.removeItemByName(itemName, count);
	gameData.saveStore(store);
	return true;
}

/** IsInObjectRect (GSUtils.cpp:1684–1708). */
export function isInObjectRect(pos, rect, hasAdditionalRect, third) {
	if (!hasAdditionalRect || !rect || rect.x < 0 || rect.y < 0 || rect.w <= 0) return true;
	if (third && !rect.origin.isZero()) return false;
	if (rect.h <= 0) return squaredDistance(pos, rect.origin) <= Math.imul(rect.w, rect.w) >>> 0;
	return rect.pointInside(pos);
}

/** GetGroup (GSUtils.cpp:1920–1929). */
export function getGroup(actor) {
	const allegiance = actor.getStat(IE.IE_EA);
	if (allegiance <= IE.EA_GOODCUTOFF) return GroupType.PC;
	if (allegiance >= IE.EA_EVILCUTOFF) return GroupType.Enemy;
	return GroupType.Neutral;
}

/**
 * GetReaction (GSUtils.cpp:69–98) — base 10 + reputation mod (rmodrep) +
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
 * GetHappiness (GSUtils.cpp:100–120) — the happy.2da mood of a party member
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
 * GetHPPercent (GSUtils.cpp:121–136) — current HP as an integer percent of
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
	return Math.trunc((hp2 * 100) / hp1);
}

// Spell-number resolution lives in Spell.js (the cast pipeline needs it
// without importing GSUtils, which would close an import cycle via Movable).
export { resolveSpellName, resolveSpellNameFromNumber, resolveSpellNumber } from "../Spell.js";

/** GetSpellDistance (GSUtils.cpp:2019–2046) — verified, unit-tested. */
export function getSpellDistance(
	spellRes,
	sender,
	target = new Point(),
	gameData = sender?.services?.gameData,
) {
	return canonicalGetSpellDistance(spellRes, sender, target, gameData);
}

/**
 * ResolveItemName (GSUtils.cpp:195–204) — the item in the actor's slot, if
 * the resource exists. Existence via silent getItem (see resolveSpellName).
 */
export function resolveItemName(act, slot, gameData) {
	const itm = act.inventory.getSlotItem(slot);
	if (itm) {
		return { ok: gameData.getItem(itm.ItemResRef, true) !== null, itemres: itm.ItemResRef };
	}
	return { ok: false, itemres: "" };
}

// whoseeswho for GetNearestEnemy (GSUtils.h:23–25)
export const ENEMY_SEES_ORIGIN = 1;
export const ORIGIN_SEES_ENEMY = 2;

/**
 * GetNearestEnemyOf (GSUtils.cpp:1930–1974) — nearest actor of the opposing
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

/** GetNearestOf (GSUtils.cpp:1976–2003) — nearest actor, any allegiance. */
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
 * DiffCore (GSUtils.cpp:1890–1917) — the comparison/binary-mode switch the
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
 * CanSee (GSUtils.cpp:561–599) — validity + same-area + visual-range + LOS.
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
 * SeeCore (GSUtils.cpp:604–640) — the See/Detect/LOS perception core. extraFlags:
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
 * ParamCopyNoOverride (GSUtils.cpp:1737–1751) — verified, unit-tested. A new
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
 * CreateItemCore (GSUtils.cpp:1485–1509) — verified, unit-tested: fill a CREItem from a resref with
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
	item.Expired = expiry & 0xffff; // CreateItemCore takes an ieWord (GSUtils.cpp:1485).
	svc.sanitizeItem?.(item);
	return true;
}

/** HandleBitMod (GSUtils.cpp:139–142) — verified, unit-tested: pure SetBits pass-through. */
export function handleBitMod(value1, value2, opcode) {
	return setBits(value1, value2, opcode);
}

/** StoreCountItems (GSUtils.cpp:205–215) — verified, unit-tested. */
export function storeCountItems(storeName, itemName, gameData, log = () => {}) {
	const store = gameData.getStore(storeName);
	if (!store) {
		log("error", "Store cannot be opened!");
		return 0;
	}
	return store.countItems(itemName);
}

/**
 * GetEntryPoint (GSUtils.cpp:2005–2015) — entries.2da "x.y" lookup; verified,
 * unit-tested. sscanf("%d.%d") partial conversion: leading whitespace/sign ok,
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
 * NumItemsCore (GSUtils.cpp:2551–2569) — verified, unit-tested. Counts stacks
 * (CountItems' second arg). resref0Parameter is the 8-char ResRef view of the
 * string0 union (GameScript.h:152–156); the actor inventory fallback to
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
 * GetTalkPositionFromScriptable (GSUtils.cpp:1044–1073) — verified, unit-tested.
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
 * GetPositionFromScriptable (GSUtils.cpp:1075–1108) — verified, unit-tested.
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
 * NumBouncingSpellLevelCore (GSUtils.cpp:2573–2592) — verified, unit-tested.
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

/** NumImmuneToSpellLevelCore (GSUtils.cpp:2596–2615) — verified, unit-tested. */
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
 * ObjectCopy (GSUtils.cpp:1710–1719) — verified, unit-tested. Copies the four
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
 * ParamCopy (GSUtils.cpp:1721–1735) — verified, unit-tested. Copies all three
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

/** GetVVCEffect (GSUtils.cpp:933–950) — verified, unit-tested. */
export function getVVCEffect(effect, iterations, gameData, ticksPerSec, log = () => {}) {
	if (!effect) return null;
	const vvc = gameData.getScriptedAnimation(effect, false);
	if (!vvc) {
		log("error", `Failed to create effect ${effect}`);
		return null;
	}
	if (iterations > 1) {
		vvc.setDefaultDuration(vvc.getSequenceDuration(ticksPerSec * iterations));
	} else {
		vvc.playOnce();
	}
	return vvc;
}

/** GetVVCEffect through the runtime's GameData and clock (GSUtils.cpp:933–950). */
function vvcEffect(effect, iterations, runtime) {
	const gameData = runtime.gameData ?? runtime.matching?.game?.services?.gameData;
	if (!gameData) {
		runtime.log?.("warning", `Cannot create visual effect ${effect} without game data`);
		return null;
	}
	const ticks = runtime.matching?.game?.time?.defaultTicksPerSec ?? 15;
	return getVVCEffect(effect, iterations, gameData, ticks, runtime.log);
}

/**
 * CreateVisualEffectCore actor overload (GSUtils.cpp:952–958): the effect sticks to the actor.
 * Upstream has no position here; every (Scriptable, Point, …) call is the point overload
 * below, which places it on the area.
 */
export function createVisualEffectCore(target, effect, iterations, runtime) {
	const vvc = vvcEffect(effect, iterations, runtime);
	if (vvc) target.addVVCell?.(vvc);
}

/** CreateVisualEffectCore point overload (GSUtils.cpp:960–979): a VEF composition, else a
 * VVC, placed on the area at `position`. The VEF branch was deferred until GetVEFObject existed. */
export function createVisualEffectCorePoint(sender, position, effect, iterations, runtime) {
	const area = sender.getCurrentArea();
	if (!area) {
		runtime.log?.("warning", "Skipping visual effect positioning due to missing area!");
		return;
	}
	const gameData = runtime.gameData ?? runtime.matching?.game?.services?.gameData;
	if (gameData?.exists?.(effect, SClassID.IE_VEF_CLASS_ID, true)) {
		const vef = gameData.getVEFObject(effect, false);
		if (!vef) {
			runtime.log?.("warning", `Cannot create visual effect ${effect}: VEF load failed`);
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

/** StoreGetItemCore (GSUtils.cpp:234–261) — pull an item out of a (bag) store; verified, unit-tested. */
export function storeGetItemCore(item, storename, itemname, count, gameData, log = () => {}) {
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
	if (item.MaxStackAmount) item.Usages[0] = count;
	if (si.InfiniteSupply !== -1) {
		if (si.AmountInStock > count) si.AmountInStock -= count;
		else store.removeItem(si);
		// store changed, save it
		gameData.saveStore(store);
	}
	return true;
}

/** GetItemContainer (GSUtils.cpp:411–433) — search bags for an item; verified, unit-tested. */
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

// DisplayStringCore / DisplayStringCoreVC (GSUtils.cpp:468–557, 434–466).
// svc seams (the platform boundary stays outside): dictionary ("Subtitles"),
// hasFeature, getStringBlock(strref) → StringBlock,
// displaymsg, audio {settings, playback}, time {defaultTicksPerSec},
// inCutScene(), inDialog().

/** SFXChannel voice choice (:523–531): party slot, monster, or dialog. */
function voiceChannel(sender, flags) {
	if (!(flags & DSF.CONST)) return SFXChannel.DIALOG;
	const actor = sender.Type === ScriptableType.ST_ACTOR ? sender : null;
	if (!actor) return SFXChannel.DIALOG;
	if (actor.InParty > 0) return SFXChannel.CHAR0 + actor.InParty - 1; // CharN derived (:527)
	if (actor.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF) return SFXChannel.MONSTER; // :529
	return SFXChannel.DIALOG;
}

/** DisplayStringCore (GSUtils.cpp:468–557). */
export function displayStringCore(sender, strref, flags = 0, soundpath = null, svc = {}) {
	// :469 — nothing to show and nothing to hear
	if (strref === ieStrRef.INVALID && !soundpath) return;
	if (!sender) {
		Log(LogLevel.ERROR, "GameScript", `displayStringCore: no sender for ${strref}`);
		return;
	}

	// :472–479 — subtitles on: echo to the console unless the head text is
	// outside the sender area's visible fog (GSUtils.cpp:474–478).
	const charactersubtitles = svc.dictionary?.get?.("Subtitles", 0) ?? 0;
	let f = flags;
	if (
		charactersubtitles &&
		(!(f & DSF.HEAD) || sender.getCurrentArea?.()?.isVisible?.(sender.Pos))
	) {
		f |= DSF.CONSOLE; // :478
	}
	// :481–487 — onscreen-text games (PST) never console-echo; an actor's
	// string without subtitles is speech only, but area strings stay
	if (
		svc.hasFeature?.(GFFlags.ONSCREEN_TEXT) ||
		(sender.Type === ScriptableType.ST_ACTOR && !charactersubtitles)
	) {
		f &= ~DSF.CONSOLE;
	}

	// :489–499 — the string block's own sound wins when none was given
	let path = soundpath;
	if (!path || path[0] === "\0") {
		const sb = svc.getStringBlock?.(strref) ?? {
			text: svc.getString?.(strref) ?? "",
			Sound: "",
		};
		if (sb.Sound) path = sb.Sound; // :492–495
		if (sb.text) {
			// :497–510 console limb (sound delayed: the length is needed first)
			if (f & DSF.CONSOLE && svc.displaymsg) {
				if (f & DSF.NONAME) {
					svc.displaymsg.displayStringSimple?.(sb.text); // :503 DisplayString(text)
				} else {
					// :506–509 white, party colour for party speakers
					const actor = sender.Type === ScriptableType.ST_ACTOR ? sender : null;
					const color = actor?.InParty ? GUIColors.MSGPARTY : GUIColors.MSG;
					svc.displaymsg.displayStringNameRef?.(strref, color, sender, 0);
				}
			}
			// :512–517 head / area limbs
			if (f & (DSF.HEAD | DSF.AREA)) {
				sender.overHead?.setText?.(sb.text, true, Boolean(f & DSF.APPEND));
				if (f & DSF.AREA) sender.overHead?.fixPos?.(new Point(sender.Pos.x, sender.Pos.y));
			}
		}
	}

	// :521–556 audio limb
	if (path && path[0] && !(f & DSF.SILENT)) {
		const audio = svc.audio;
		if (!audio?.playback) {
			// marked port addition (rule 12): upstream plays through the audio plugin
			Log(LogLevel.DEBUG, "GameScript", `displayStringCore: no audio playback for '${path}'`);
			return;
		}
		const channel = voiceChannel(sender, f); // :522–531
		const actor = sender.Type === ScriptableType.ST_ACTOR ? sender : null;
		let config = audio.settings?.configPresetEnvVoice?.(channel); // :533
		// :535–538 spatial unless PC, cutscene or dialog
		if (actor && !actor.InParty && !svc.inCutScene?.() && !svc.inDialog?.()) {
			config = audio.settings?.configPresetSpatialVoice?.(channel, sender.Pos);
		}
		let length = 0; // :540–546
		if (f & DSF.SPEECH) {
			length = audio.playback.playSpeech?.(path, config, !(f & DSF.QUEUE)) ?? 0;
		} else {
			const handle = audio.playback.play?.(path, config);
			length = handle?.getLengthMs?.() ?? 0;
		}
		const counter = Math.trunc(((svc.time?.defaultTicksPerSec ?? 15) * length) / 1000); // :547
		if (actor && length > 0 && f & DSF.CIRCLE) actor.setAnimatedTalking?.(length); // :549–551
		if (counter !== 0 && f & DSF.WAIT) sender.setWait?.(counter); // :553–555
	}
}

/** DisplayStringCoreVC (GSUtils.cpp:434–466). */
export function displayStringCoreVC(sender, vc, flags = 0, svc = {}) {
	// :436–439 nobody hears you in Limbo
	if (!sender || !sender.getCurrentArea?.()) return;
	Log(LogLevel.MESSAGE, "GameScript", `Displaying string on: ${sender.getScriptName?.() ?? ""}`); // :441

	const f = flags | DSF.CONST; // :444
	const actor = sender.Type === ScriptableType.ST_ACTOR ? sender : null;
	if (!actor) {
		// :446–449 verbal constants only exist on actors
		Log(
			LogLevel.ERROR,
			"GameScript",
			`displayStringCoreVC: verbal constant on non-actor ${sender.Type}`,
		);
		return;
	}

	const strref = actor.getVerbalConstant?.(vc) ?? ieStrRef.INVALID;
	// :453–465 no text (or an exported iwd soundset): play the soundset WAV instead
	if (strref === ieStrRef.INVALID || actor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE) {
		const soundRef = { ref: "" };
		actor.getVerbalConstantSound?.(soundRef, vc, f & DSF.RESOLVED); // :458
		let sound = soundRef.ref;
		// :460–464 a PC's soundset lives in its own folder
		const folder = actor.PCStats?.SoundFolder ?? "";
		if (folder && folder[0]) sound = `${folder}${DELIMITER}${sound}`;
		return displayStringCore(sender, strref, f, sound || null, svc);
	}
	displayStringCore(sender, strref, f, null, svc); // :465
}

const DELIMITER = "/"; // PathDelimiter (System/Paths.h), kept platform-neutral here
