// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/GSUtils.cpp core/GameScript/GSUtils.h
// Purpose: GSUtils implementation for game script evaluation and dispatch.
// Readiness: 44% (partial) / 46% (partial)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Object matching helpers from GemRB core/GameScript/GSUtils.cpp.

import { GA, IE } from "../../includes/ie_stats.js";
import { distance, ScriptableType, squaredDistance, withinRange } from "../Core.js";
import { FX_DURATION } from "../Effect.js";
import { EffectQueue, MAX_EFFECTS } from "../EffectQueue.js";
import { BitOp, GFFlags, strtounsigned } from "../globals.js";
import { SLOT } from "../Inventory.js";
import { DiffMode, RESREF_SIZE } from "../ie_types.js";
import { clampToOrientation } from "../Orientation.js";
import { Point, Region } from "../Region.js";
import { IE_ANI } from "../Scriptable/Movable.js";
import { Scriptable } from "../Scriptable/Scriptable.js";
import { WMP_ENTRY } from "../WorldMap.js";
import { Targets } from "./Targets.js";

const { ST_ACTOR } = ScriptableType;
const asActor = (entity) => (entity?.Type === ST_ACTOR ? entity : null);

/** CreateMovementEffect (GSUtils.cpp:1363–1379, Interface.cpp:3679–3721). */
export function createMovementEffect(game, actor, area, position, face) {
	if (actor.AreaName.slice(0, RESREF_SIZE).toLowerCase() === area.toLowerCase()) return false;
	if (game.svc().hasFeature(GFFlags.RULES_3ED) && game.services.saveAsOriginal && !actor.InParty)
		return true;

	const effects = actor.fxqueue;
	if (!effects) return false;
	const opcode = effects.svc().resolveEffect({ name: "MoveToArea", opcode: -1 });
	if (!Number.isInteger(opcode) || opcode < 0 || opcode >= MAX_EFFECTS) return false;
	const effect = effects.createEffect(opcode, 0, face >>> 0, FX_DURATION.INSTANT_PERMANENT);
	if (!effect) return false;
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
	return true;
}

/** MoveBetweenAreasCore (GSUtils.cpp:1382–1417). A failed load keeps the source intact. */
export function moveBetweenAreasCore(game, actor, area, position, face, adjust) {
	const source = actor.getCurrentArea();
	const destination = area.slice(0, RESREF_SIZE).toLowerCase();
	if (destination && destination !== source?.getScriptRef().toLowerCase()) {
		const map = game.getMap(area, false);
		if (!map) return false;
		source?.removeActor(actor);
		map.addActor(actor, true);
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
	if (scr && hasFeature(GFFlags.RULES_3ED) && (target.services.getRangerLevel?.(target) ?? 0)) {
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

// spell resref prefixes by type (GSUtils.cpp:147)
const spellSuffices = ["SPIT", "SPPR", "SPWI", "SPIN", "SPCL"];

/**
 * ResolveSpellName, numeric overload (GSUtils.cpp:167–177) — spell number →
 * resref. Types above 4 fold back to 0 (SPIT), unlike the action overload.
 * JS returns the string instead of writing an out-param.
 */
export function resolveSpellNameFromNumber(number) {
	const n = number >>> 0;
	let type = Math.trunc(n / 1000);
	const spellid = n % 1000;
	if (type > 4) type = 0;
	return spellSuffices[type] + String(spellid).padStart(3, "0");
}

/**
 * ResolveSpellName, action overload (GSUtils.cpp:151–166) — the Spell[RES]
 * polymorphism: an explicit resref0 wins, otherwise int0 encodes type*1000+id
 * and type > 4 FAILS (no fold). Existence check: upstream gamedata->Exists;
 * the port uses a silent getSpell (same truth value, RCCache-cached).
 */
export function resolveSpellName(action, gameData) {
	let spellRes = action.resref0Parameter ?? "";
	if (spellRes === "") {
		const int0 = action.int0Parameter >>> 0;
		const type = Math.trunc(int0 / 1000);
		const spellid = int0 % 1000;
		if (type > 4) return { ok: false, spellRes: "" };
		spellRes = spellSuffices[type] + String(spellid).padStart(3, "0");
	}
	return { ok: gameData.getSpell(spellRes, true) !== null, spellRes };
}

/**
 * ResolveSpellNumber (GSUtils.cpp:178–194) — resref → spell number, the
 * inverse mapping. The prefix must be one of the five suffices; the tail
 * must parse to a nonzero unsigned. 0xffffffff means "not a spell number".
 */
export function resolveSpellNumber(spellRef) {
	// ResRef::Format("{:.4}") truncates; ResRef compares with strnicmp
	// (ie_types.h:104), so the prefix match is case-insensitive.
	const prefix = spellRef.slice(0, 4).toLowerCase();
	for (let i = 0; i < 5; i++) {
		if (prefix === spellSuffices[i].toLowerCase()) {
			const n = strtounsigned(spellRef.slice(4)).val;
			if (!n) return 0xffffffff;
			return i * 1000 + n;
		}
	}
	return 0xffffffff;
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

/** ParamCopyNoOverride (GSUtils.cpp:1737–1751). A new action starts with zero flags. */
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
	const objects = [
		null,
		...action.objects.slice(1).map(
			(object) =>
				object && {
					...object,
					objectFields: [...object.objectFields],
					objectFilters: [...object.objectFilters],
					objectRect: new Region(object.objectRect),
				},
		),
	];
	return {
		actionID,
		int0Parameter,
		int1Parameter,
		int2Parameter,
		pointParameter: new Point(pointParameter.x, pointParameter.y),
		string0Parameter,
		string1Parameter,
		objects,
		flags: 0,
	};
}
