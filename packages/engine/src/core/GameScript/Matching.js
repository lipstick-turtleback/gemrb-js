// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Matching.cpp core/GameScript/Matching.h
// Purpose: Matching implementation for game script evaluation and dispatch.
// Readiness: 100% (verified)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB core/GameScript/Matching.{h,cpp}. An instance binds the GameScript
// globals to one game. Map, TileMap, Game and IDS/filter dispatch are engine
// dependencies injected by callers until their structural ports land.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { scriptNameEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { distance, ScriptableType, squaredDistance, withinRange } from "../Core.js";
import { GroupType, getGroup, isInObjectRect } from "./GSUtils.js";
import { ACF_MISSING_OBJECT, TF_MISSING_OBJECT } from "./ScriptFlags.js";
import { Targets } from "./Targets.js";

const { ST_ACTOR, ST_ANY, ST_DOOR } = ScriptableType;
const protectionCreature = { name: "Protection:Creature", opcode: -1 };
const protectionStats = [
	IE.IE_EA,
	IE.IE_GENERAL,
	IE.IE_RACE,
	IE.IE_CLASS,
	IE.IE_SPECIFIC,
	IE.IE_SEX,
	IE.IE_ALIGNMENT,
]; // Matching.cpp:128

/** Senders already reported by getAllActors' map-less refusal (rule 12, logged once). */
const mapLessSendersLogged = new WeakSet();

/** ReturnScriptableAsTarget (Matching.cpp:23–29). */
function returnScriptableAsTarget(scriptable) {
	if (!scriptable) return null;
	const targets = new Targets();
	targets.AddTarget(scriptable, 0, 0);
	return targets;
}

/** Match the Action, Trigger and Object overloads (Matching.cpp:217–227,305–348,464–468). */
function objectOperand(operand, anyone, slot = 1) {
	if (operand?.objects) {
		return [operand.objects[slot], Boolean(operand.flags & ACF_MISSING_OBJECT)];
	}
	if (operand && "objectParameter" in operand) {
		return [operand.objectParameter, Boolean(operand.flags & TF_MISSING_OBJECT)];
	}
	return [operand, anyone];
}

/** GetActorObject (Matching.cpp:281–302). Container precedence is required by AR1512. */
export function getActorObject(tileMap, name) {
	if (!tileMap) return null; // a map without a loaded tilemap has no doors/containers/triggers
	return tileMap.getDoor(name) ?? tileMap.getContainer(name) ?? tileMap.getInfoPoint(name) ?? null;
}

/** GetMyTarget (Matching.cpp:518–534). */
export function getMyTarget(sender, actor, targets, flags) {
	const origin = actor ?? (sender.Type === ST_ACTOR ? sender : null);
	targets.Clear();
	if (origin) {
		targets.AddTarget(
			origin.getCurrentArea().getActorByGlobalID(origin.objects.LastTarget),
			0,
			flags,
		);
	}
	return targets;
}

/** XthNearestDoor (Matching.cpp:536–563). */
export function xthNearestDoor(targets, count) {
	const origin = targets.GetTarget(0, ST_ANY);
	targets.Clear();
	if (!origin) return targets;
	const doors = origin.getCurrentArea().getTileMap().getDoors();
	const index = count >>> 0;
	if (index > doors.length) return targets;
	for (const door of doors) {
		targets.AddTarget(door, distance(origin, door), 0);
	}
	const door = targets.GetTarget(index, ST_DOOR);
	targets.Clear();
	targets.AddTarget(door, 0, 0);
	return targets;
}

/** XthNearestOf (Matching.cpp:565–585). */
export function xthNearestOf(targets, count, flags) {
	const actor =
		count < 0 ? targets.GetLastTarget(ST_ACTOR)?.actor : targets.GetTarget(count, ST_ACTOR);
	targets.Clear();
	targets.AddTarget(actor, 0, flags);
	return targets;
}

/** XthNearestMyGroupOfType (Matching.cpp:588–617). */
export function xthNearestMyGroupOfType(origin, targets, count, flags) {
	if (origin.Type !== ST_ACTOR) {
		targets.Clear();
		return targets;
	}
	const cursor = Targets.cursor();
	let entry = targets.GetFirstTarget(cursor, ST_ACTOR);
	if (!entry) return targets;

	const specific = origin.getStat(IE.IE_SPECIFIC);
	while (entry) {
		if (entry.actor.Type !== ST_ACTOR || entry.actor.getStat(IE.IE_SPECIFIC) !== specific) {
			entry = targets.RemoveTargetAt(cursor);
		} else {
			entry = targets.GetNextTarget(cursor, ST_ACTOR);
		}
	}
	return xthNearestOf(targets, count >>> 0, flags);
}

/**
 * GameScript matching with per-game configuration (GameScript.cpp:1670–1692).
 * The defaults match GSUtils.cpp:52–55 and BG2's script.2da. The IDS table is
 * indexed by field and the object filter table by filter ID. getXPLevel is the
 * one upstream-injected query (there is no `getActiveClass` seam: the creature
 * protection loop asks the sender itself, `source->GetActiveClass()`,
 * Matching.cpp:126–135 — r1487).
 */
export class Matching {
	constructor({
		game,
		hasFeature = () => false,
		objectIDSCount = 7,
		maxObjectNesting = 5,
		hasAdditionalRect = false,
		objectIDSTableNames = [],
		idTargets = [],
		objects = [],
		warn = () => {},
		getObjectFilterName = () => "",
		getXPLevel = (actor, modified) => actor.getXPLevel(modified),
	} = {}) {
		this.game = game;
		this.hasFeature = hasFeature;
		this.objectIDSCount = objectIDSCount;
		this.maxObjectNesting = maxObjectNesting;
		this.hasAdditionalRect = hasAdditionalRect;
		this.objectIDSTableNames = objectIDSTableNames;
		this.idTargets = idTargets;
		this.objects = objects;
		this.warn = warn;
		this.getObjectFilterName = getObjectFilterName;
		this.getXPLevel = getXPLevel;
	}

	/** DoObjectIDSCheck (Matching.cpp:34–51). Null replaces a failing result and out-param. */
	#doObjectIDSCheck(object, actor) {
		let filtered = false;
		for (let i = 0; i < this.objectIDSCount; i++) {
			const field = object.objectFields?.[i];
			if (!field) continue;
			filtered = true;
			const match = this.idTargets[i];
			if (!match) {
				this.warn(`Unimplemented IDS targeting opcode: ${i}`);
			} else if (!match(actor, field)) {
				return null;
			}
		}
		return filtered;
	}

	/** DoObjectFiltering (Matching.cpp:54–93). */
	#doObjectFiltering(sender, targets, object, flags) {
		const filterFlags = this.hasFeature(GFFlags.RULES_3ED) ? flags & ~GA.NO_HIDDEN : flags;
		const cursor = Targets.cursor();
		let entry = targets.GetFirstTarget(cursor, ST_ACTOR);
		while (entry) {
			// RemoveTargetAt returns the next entry of any type. Apply the actor
			// death check only to actors in this heterogeneous JS list.
			if (
				entry.actor.Type === ST_ACTOR &&
				!object.objectName &&
				!entry.actor.validTarget(GA.NO_DEAD)
			) {
				entry = targets.RemoveTargetAt(cursor);
			} else {
				entry = targets.GetNextTarget(cursor, ST_ACTOR);
			}
		}

		let filtered = targets;
		for (let i = 0; i < this.maxObjectNesting; i++) {
			const id = object.objectFilters?.[i];
			if (!id) break;
			if (id < 0) continue;
			const filter = this.objects[id];
			if (!filter) {
				this.warn(`Unknown object filter: ${id} ${this.getObjectFilterName(id)}`);
				continue;
			}
			filtered = filter(sender, filtered, filterFlags, this);
			if (!filtered.Count()) return null;
		}
		return filtered;
	}

	/** DoObjectChecks (Matching.cpp:96–140). Return the distance or null for a veto. */
	#doObjectChecks(map, sender, target, ignoreInvis = false, object = null) {
		const dist = squaredDistance(sender, target);
		if (sender.Type !== ST_ACTOR) return dist;

		// Matching.cpp:108 — target->IsInvisibleTo(source), flags default 5 (Actor.h:1081).
		if (!ignoreInvis && target.svc().isInvisibleTo(target, sender, 5)) return null;
		const rect = object?.objectRect;
		if (this.hasAdditionalRect && rect?.size.area() > 0) {
			if (!this.#isInObjectRect(target.Pos, rect)) return null;
		} else if (!withinRange(sender, target.Pos, sender.getVisualRange())) {
			return null;
		}
		if (!map.isVisibleLOS(sender.SMPos, target.SMPos)) return null;

		const queue = target.fxqueue;
		const protection = queue?.hasEffect(protectionCreature);
		if (protection) {
			for (const [i, stat] of protectionStats.entries()) {
				// Matching.cpp:126–135 — the CLASS slot asks the sender itself
				// (`source->GetActiveClass()`); r1487: it read an injected seam that
				// nothing must supply, so the loop threw on every protected target.
				const value = stat === IE.IE_CLASS ? sender.getActiveClass() : sender.Modified[stat];
				if (queue.hasOpcodeWithParamPair(protection.Opcode, value, i + 2)) return null;
			}
		}
		return dist;
	}

	#isInObjectRect(pos, rect) {
		return isInObjectRect(pos, rect, this.hasAdditionalRect, this.hasFeature(GFFlags.RULES_3ED));
	}

	/** EvaluateObject (Matching.cpp:143–215). */
	#evaluateObject(map, sender, object, flags) {
		if (!map) return null;
		if (object.objectName) {
			const name = object.objectNameVar ?? object.objectName;
			return returnScriptableAsTarget(
				map.getActor(name, flags) ?? getActorObject(map.getTileMap(), object.objectName),
			);
		}

		if (object.objectFields?.[0] === -1) {
			const id = object.objectFields[1] >>> 0;
			const actor = map.getActorByGlobalID(id);
			if (actor) return actor.validTarget(flags) ? returnScriptableAsTarget(actor) : null;
			const sameArea = this.game.getMap(map.getScriptRef(), false);
			if (!sameArea) {
				// Marked port addition (rule 12): upstream dereferences map2 unguarded
				// (Matching.cpp:180). Answer null, but say which area was not loaded.
				Log(
					LogLevel.WARNING,
					"GameScript",
					"Matching: global ID {} not found; area {} has no loaded map",
					id,
					map.getScriptRef(),
				);
				return null;
			}
			const target = sameArea.getScriptableByGlobalID(id);
			return target === sameArea ? null : returnScriptableAsTarget(target);
		}

		let targets = null;
		for (let i = map.getActorCount(true) - 1; i >= 0; i--) {
			const actor = map.getActor(i, true);
			if (!actor || (actor === sender && !this.hasFeature(GFFlags.AREA_OVERRIDE))) continue;
			const filtered = this.#doObjectIDSCheck(object, actor);
			if (filtered === null) continue;
			if (!filtered) return null;
			const dist = this.#doObjectChecks(map, sender, actor, Boolean(flags & GA.DETECT), object);
			if (dist !== null) {
				targets ??= new Targets();
				targets.AddTarget(actor, dist, flags);
			}
		}
		return targets;
	}

	/** GetAllObjects (Matching.cpp:227–269). */
	getAllObjects(map, sender, operand, flags = 0, anyone = false) {
		const [object, matchAnyone] = objectOperand(operand, anyone);
		if (matchAnyone || !object) {
			const targets = this.getAllActors(sender, flags);
			if (matchAnyone) targets.Pop(); // Matching.cpp:237–238 pops the first entry.
			return targets;
		}
		const evaluated = this.#evaluateObject(map, sender, object, flags);
		if (!evaluated && object.objectName) return null;
		const targets = this.#doObjectFiltering(sender, evaluated ?? new Targets(), object, flags);
		targets?.FilterObjectRect(object, (pos, rect) => this.#isInObjectRect(pos, rect));
		return targets;
	}

	/** GetAllActors (Matching.cpp:261–278). */
	getAllActors(sender, flags) {
		const targets = new Targets();
		const map = sender.getCurrentArea();
		// Global ActionOverride senders can lack a map (Matching.cpp:145–147); upstream
		// would dereference null here. The port answers an empty list and, as a marked
		// rule-12 addition, says so once per sender (WeakSet: no retention).
		if (!map) {
			if (!mapLessSendersLogged.has(sender)) {
				mapLessSendersLogged.add(sender);
				Log(
					LogLevel.WARNING,
					"GameScript",
					"GetAllActors: sender {} has no current area; no targets",
					sender.getScriptName?.() ?? sender.Type,
				);
			}
			return targets;
		}
		targets.AddTarget(sender, 0, flags);
		for (let i = map.getActorCount(true) - 1; i >= 0; i--) {
			const actor = map.getActor(i, true);
			if (actor !== sender) targets.AddTarget(actor, distance(sender, actor), flags);
		}
		return targets;
	}

	/** GetStoredActorFromObject (Matching.cpp:310–336). */
	getStoredActorFromObject(sender, operand, flags = 0, anyone = false) {
		if (sender.CurrentActionTarget) {
			const target = this.game.getActorByGlobalID(sender.CurrentActionTarget);
			return target?.Type === ST_ACTOR && target.validTarget(flags, sender) ? target : null;
		}
		const [object, matchAnyone] = objectOperand(operand, anyone);
		const target = this.getScriptableFromObject(sender, object, flags, matchAnyone);
		if (target?.Type === ST_ACTOR && object?.objectFilters?.[0]) {
			sender.CurrentActionTarget = target.getGlobalID();
		}
		return target;
	}

	/** GetScriptableFromObject (Matching.cpp:338–346,348–391). */
	getScriptableFromObject(sender, operand, flags = 0, anyone = false) {
		const [object, matchAnyone] = objectOperand(operand, anyone);
		const map = sender.getCurrentArea();
		const targets = this.getAllObjects(map, sender, object, flags, matchAnyone);
		if (targets) {
			const target = targets.GetTarget(0, ST_ANY);
			if (target || object?.objectFields?.[0] !== -1) return target;
			return this.game.getGlobalActorByGlobalID(object.objectFields[1] >>> 0) ?? null;
		}
		if (!object?.objectName) return null;
		const local = map && getActorObject(map.getTileMap(), object.objectName);
		const name = object.objectNameVar ?? object.objectName;
		return local ?? this.game.findPC(name) ?? this.game.findNPC(name) ?? null;
	}

	/** GetScriptableFromObject2 (Matching.cpp:343–346). */
	getScriptableFromObject2(sender, action, flags = 0) {
		const [object, anyone] = objectOperand(action, false, 2);
		return this.getScriptableFromObject(sender, object, flags, anyone);
	}

	/** MatchActor (Matching.cpp:393–462). */
	matchActor(sender, actorID, object) {
		const id = actorID >>> 0;
		const actor = sender?.getCurrentArea()?.getActorByGlobalID(id);
		if (!actor) return false;
		if (!object) return true;
		if (!this.#isInObjectRect(actor.Pos, object.objectRect)) return false;

		let filtered;
		if (object.objectName) {
			const name = object.objectNameVar ?? object.objectName;
			if (!scriptNameEquals(actor.getScriptName(), name)) return false;
			filtered = true;
		} else {
			filtered = this.#doObjectIDSCheck(object, actor);
			if (filtered === null) return false;
		}
		const firstFilter = object.objectFilters?.[0];
		if (firstFilter === -1) {
			// Matching.cpp:427 — `assert(oC->objectFilters[0] != -1);` a debug-only
			// assertion (NDEBUG builds skip it and fall through to the filter loop,
			// where Matching.cpp:76 `filterid < 0 continue` drops the slot).
			// A port cannot abort the engine on bad script data, so the release
			// behaviour is mirrored and the assert becomes a log line (rule 12).
			Log(LogLevel.ERROR, "GameScript", "MatchActor: global-ID object filter slot reached");
		}
		if (!firstFilter) return true;

		const targets = new Targets();
		if (filtered) targets.AddTarget(actor, 0, 0);
		const matches = this.#doObjectFiltering(sender, targets, object, 0);
		if (!matches) return false;
		const cursor = Targets.cursor();
		for (
			let entry = matches.GetFirstTarget(cursor, ST_ACTOR);
			entry;
			entry = matches.GetNextTarget(cursor, ST_ACTOR)
		) {
			if (entry.actor.getGlobalID() === id) return true;
		}
		return false;
	}

	/** GetObjectCount (Matching.cpp:470–491). */
	getObjectCount(sender, operand, anyone = false) {
		const [object, matchAnyone] = objectOperand(operand, anyone);
		if (!object && !matchAnyone) return 0;
		return (
			this.getAllObjects(sender.getCurrentArea(), sender, object, 0, matchAnyone)?.Count() ?? 0
		);
	}

	/** GetObjectLevelCount (Matching.cpp:494–516). */
	getObjectLevelCount(sender, trigger) {
		const [object, anyone] = objectOperand(trigger, false);
		if (!object && !anyone) return 0;
		const targets = this.getAllObjects(sender.getCurrentArea(), sender, object, 0, anyone);
		if (!targets) return 0;
		const cursor = Targets.cursor();
		let count = 0;
		for (
			let entry = targets.GetFirstTarget(cursor, ST_ACTOR);
			entry;
			entry = targets.GetNextTarget(cursor, ST_ACTOR)
		) {
			count += this.getXPLevel(entry.actor, true);
		}
		return count;
	}

	/** ClosestEnemySummoned (Matching.cpp:619–669). The last eligible summon wins. */
	closestEnemySummoned(origin, targets, flags) {
		if (origin.Type !== ST_ACTOR) {
			targets.Clear();
			return targets;
		}
		const cursor = Targets.cursor();
		let entry = targets.GetFirstTarget(cursor, ST_ACTOR);
		if (!entry) return targets;
		const group = getGroup(origin);
		if (group === GroupType.Neutral) {
			targets.Clear();
			return targets;
		}

		const time = this.game.gameTime;
		let summon = null;
		while (entry) {
			const actor = entry.actor;
			const ea = actor.getStat(IE.IE_EA);
			if (
				actor.getStat(IE.IE_SEX) === IE.SEX_SUMMON &&
				actor.svc().schedule(actor, time, true) &&
				(group === GroupType.PC ? ea > IE.EA_GOODCUTOFF : ea < IE.EA_EVILCUTOFF)
			) {
				summon = actor;
			}
			entry = targets.GetNextTarget(cursor, ST_ACTOR);
		}
		targets.Clear();
		targets.AddTarget(summon, 0, flags);
		return targets;
	}

	/** XthNearestEnemyOfType (Matching.cpp:672–719). The cutoffs are strict here. */
	xthNearestEnemyOfType(origin, targets, count, flags) {
		if (origin.Type !== ST_ACTOR) {
			targets.Clear();
			return targets;
		}
		const cursor = Targets.cursor();
		let entry = targets.GetFirstTarget(cursor, ST_ACTOR);
		if (!entry) return targets;
		const group = getGroup(origin);
		if (group === GroupType.Neutral) {
			targets.Clear();
			return targets;
		}

		const time = this.game.gameTime;
		while (entry) {
			const actor = entry.actor;
			if (
				actor.Type !== ST_ACTOR ||
				!actor.svc().schedule(actor, time, true) ||
				(group === GroupType.PC
					? actor.getStat(IE.IE_EA) <= IE.EA_EVILCUTOFF
					: actor.getStat(IE.IE_EA) >= IE.EA_GOODCUTOFF)
			) {
				entry = targets.RemoveTargetAt(cursor);
			} else {
				entry = targets.GetNextTarget(cursor, ST_ACTOR);
			}
		}
		return xthNearestOf(targets, count >>> 0, flags);
	}

	/** XthNearestEnemyOf (Matching.cpp:721–770). */
	xthNearestEnemyOf(targets, count, flags, farthest = false) {
		const origin = targets.GetTarget(0, ST_ACTOR);
		targets.Clear();
		if (!origin) return targets;
		const group = getGroup(origin);
		if (group === GroupType.Neutral) return targets;

		let targetFlags = flags | GA.NO_UNSCHEDULED | GA.NO_DEAD;
		if (this.hasFeature(GFFlags.RULES_3ED)) {
			if (
				origin.getSafeStat(IE.IE_MC_FLAGS) & IE.MC_SEENPARTY &&
				origin.getSafeStat(IE.IE_EA) > IE.EA_NOTEVIL
			) {
				// Actor::SetMCFlag (Actor.cpp:4131–4136) with BitOp::NAND acts on BaseStats.
				origin.setBase(IE.IE_MC_FLAGS, origin.getBase(IE.IE_MC_FLAGS) & ~IE.MC_SEENPARTY);
			}
			targetFlags |= GA.NO_HIDDEN;
		}

		const map = origin.getCurrentArea();
		for (let i = map.getActorCount(true) - 1; i >= 0; i--) {
			const actor = map.getActor(i, true);
			if (actor === origin) continue;
			const dist = this.#doObjectChecks(map, origin, actor);
			if (dist === null) continue;
			const ea = actor.getStat(IE.IE_EA);
			if (group === GroupType.PC ? ea >= IE.EA_EVILCUTOFF : ea <= IE.EA_GOODCUTOFF) {
				// AddTarget takes unsigned int (Targets.h:37), including after negation.
				targets.AddTarget(actor, (farthest ? -dist : dist) >>> 0, targetFlags);
			}
		}
		return xthNearestOf(targets, count, targetFlags);
	}
}
