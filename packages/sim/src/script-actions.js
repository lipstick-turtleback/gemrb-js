// Action registry for the script runner — same shape as script-triggers:
// implementations register under BG2 ACTION.ids names; bindActionIds maps
// numeric ids through an IdsTable; the runner queues (action, world) pairs
// on the owner and Scriptable.processActions() drains them one per tick,
// honoring GemRB's "one current action, queue waits" model
// (Scriptable::ProcessActions). Unknown opcodes are treated as instant
// no-ops (GemRB logs and skips).
// SPDX-License-Identifier: GPL-2.0-or-later

import { IF_REALLYDIED } from "./constants.js";

/**
 * fn({ action, owner, world }) -> undefined|"done" — "done" releases the
 * current action so the next queued one may start.
 */
export function registerAction(registry, name, fn) {
	registry.actionsByName.set(name.toLowerCase(), fn);
	return registry;
}

/** Bind numeric ids for every registered name found in an IdsTable. */
export function bindActionIds(registry, ids) {
	for (const [symbol, value] of ids.symbolToValue ?? []) {
		const fn = registry.actionsByName.get(symbol.split("(")[0].toLowerCase());
		if (fn) registry.actionsById.set(value, fn);
	}
	return registry;
}

const TICKS_PER_SECOND = 10; // sim runs at 10 Hz (M2)

/** The first slice of the action table: enough to run ACT01-style area scripts. */
export function registerCoreActions(registry) {
	registerAction(registry, "Wait", ({ action, owner }) => {
		// Set the deadline once on start; re-evaluations only check it.
		if (owner.actionWakeTick === undefined) {
			owner.actionWakeTick = owner.ticks + action.int1 * TICKS_PER_SECOND;
		}
		if (owner.ticks < owner.actionWakeTick) return undefined; // still waiting
		owner.actionWakeTick = undefined;
		return "done";
	});
	registerAction(registry, "DestroySelf", ({ owner }) => {
		owner.destroyed = true;
		owner.internalFlags = (owner.internalFlags ?? 0) | IF_REALLYDIED;
		return "done";
	});
	registerAction(registry, "DisplayString", ({ action, world }) => {
		world.log?.(`DisplayString ${action.str0} ${action.int0}`);
		return "done";
	});
	// GameScript.cpp SetGlobal(S:NAME, S:AREA, I:VALUE) — the whole quest
	// flag machinery hangs off this one action.
	registerAction(registry, "SetGlobal", ({ action, world }) => {
		world.setVariable?.(action.str0, action.str1, action.int0);
		return "done";
	});
	// GameScript.cpp Deactivate(): the target script leaves the scheduler;
	// no object arg means "myself", which is how area scripts switch off.
	// GameScript.cpp MoveToObject(O): walk to the target; the action holds
	// until the walk ends. GemRB bumps its way into contact; our collision
	// model holds short and retries (movement spec §8), so being held by the
	// target itself is the ported equivalent of arrival — stop and drain.
	registerAction(registry, "MoveToObject", ({ action, owner, world }) => {
		const mv = owner.movable;
		const target = world.resolveObject?.(action.object ?? null, owner);
		if (!mv || !target) return "done"; // GemRB R_ERROR ends the action too
		if (!mv.hasPath && !mv.inMove && !mv.walkTo({ x: target.x, y: target.y })) return "done";
		if (mv.blockedBy === target) {
			mv.stop();
			return "done";
		}
		return mv.inMove ? undefined : "done";
	});
	// GameScript.cpp IncrementGlobal(S,S,I): adds, creating from 0.
	registerAction(registry, "IncrementGlobal", ({ action, world }) => {
		const current = world.getVariable?.(action.str0, action.str1) ?? 0;
		world.setVariable?.(action.str0, action.str1, current + action.int0);
		return "done";
	});
	// GameScript.cpp Continue(): drop everything queued (the creature
	// "finishes thinking"), the action doing the dropping is done already.
	registerAction(registry, "Continue", ({ owner }) => {
		owner.actionQueue.length = 0;
		owner.currentAction = null;
		return "done";
	});
	// GameScript.cpp Shout(I:ID*): everyone on any loaded map hears it;
	// Heard() is the matching predicate.
	registerAction(registry, "Shout", ({ action, world }) => {
		for (const map of world.maps ?? [])
			for (const actor of map.actors) (actor.lastHeard ??= new Set()).add(action.int0);
		return "done";
	});
	registerAction(registry, "Deactivate", ({ action, owner, world }) => {
		const target = world.resolveObject?.(action.object ?? null, owner) ?? owner;
		if (target) target.deactivated = true;
		return "done";
	});
	registerAction(registry, "CreateCreature", ({ action, world }) => {
		// area spawning lands with the CRE layer; queue a spawn request so
		// hosts can observe it without the sim needing CRE support.
		if (!world.spawns) world.spawns = [];
		world.spawns.push({
			resRef: action.str0,
			x: action.x,
			y: action.y,
			face: action.int2,
		});
		return "done";
	});
	return registry;
}
