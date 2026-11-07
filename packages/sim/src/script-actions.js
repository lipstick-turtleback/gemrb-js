// Action registry for the script runner — same shape as script-triggers:
// implementations register under BG2 ACTION.ids names; bindActionIds maps
// numeric ids through an IdsTable; the runner queues (action, world) pairs
// on the owner and Scriptable.processActions() drains them one per tick,
// honoring GemRB's "one current action, queue waits" model
// (Scriptable::ProcessActions). Unknown opcodes are treated as instant
// no-ops (GemRB logs and skips).
// SPDX-License-Identifier: GPL-2.0-or-later

import { attackPass } from "./combat.js";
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
/**
 * The first real selector of a compiled action. parseBcs stores an EE .bcs
 * action's up-to-three object operands in `action.objects`; the operand the
 * opcode acts on is the first non-null one (verified on AR0601: AttackReevaluate
 * keeps NearestEnemyOf(Myself) in objects[1], objects[0] is the null
 * placeholder). `action.object` is kept for the hand-built actions tests.
 */
export function actionObject(action) {
	return action.objects?.find((o) => o !== null && o !== undefined) ?? action.object ?? null;
}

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
	// GameScript.cpp DisplayString(I:STRREF*,I:CATEGORY*): GemRB hands the
	// strref to the GUI (Game::PrintMessage → TextWindow/ChatWindow); the
	// strref stays a number on the wire — hosts that hold dialog.tlk resolve
	// it, so the sim never needs the TLK itself. int1 is the message
	// category (0=Normal, 1=Combat, 2=Overlay, 3=FailedRoll, 4=Scroll).
	// Compiled text scripts can inline the literal into str0; prefer it.
	registerAction(registry, "DisplayString", ({ action, owner, world }) => {
		world.onDisplayString?.({
			owner,
			strref: action.int0,
			category: action.int1,
			text: action.str0 || undefined,
		});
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
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!mv || !target) return "done"; // GemRB R_ERROR ends the action too
		if (!mv.hasPath && !mv.inMove && !mv.walkTo({ x: target.x, y: target.y })) return "done";
		if (mv.blockedBy === target) {
			mv.stop();
			return "done";
		}
		return mv.inMove ? undefined : "done";
	});
	// GemRB turns to face the target before attacking (Actor::Attack does
	// Stop + SetOrientation). 16 compass dirs, 0 = north, clockwise
	// (GetHeadingFromVector maps the same way).
	function faceTarget(owner, target) {
		const dx = target.x - owner.x;
		const dy = target.y - owner.y;
		if (dx || dy) {
			owner.facing = ((Math.round((Math.atan2(dx, -dy) * 180) / Math.PI / 22.5) % 16) + 16) % 16;
		}
	}
	// Combat resolution runs through beginAttack: the action queues stand
	// the actor, face the target and record GemRB's combat bookkeeping on
	// every pass (AttackedBy/LastAttackerOf keep firing while the actor is
	// held in AttackReevaluate), and once per combat round it rolls real
	// THAC0 swings + weapon damage through combat.attackPass.
	const ROUND_TICKS = 60; // one 6 s GemRB combat round at the 10 Hz sim tick
	function beginAttack(owner, target, world) {
		owner.movable?.stop(); // GemRB Stop() before turning to attack
		faceTarget(owner, target);
		owner.currentTarget = target;
		owner.inCombat = true;
		// GemRB combat bookkeeping: the victim records its attacker so
		// AttackedBy/LastAttackerOf/LastHitter can fire. The real chain
		// fires on the attack roll; our pass-based pacing records the
		// latest hit, close enough for the scripts that read it.
		owner.lastAttackTarget = target;
		target.lastAttacker = owner;
		if (!target.attackers) target.attackers = new Set();
		target.attackers.add(owner);
		target.lastAttackedTick = world?.gameTime ?? 0;
		const now = world?.gameTime ?? 0;
		if (owner.nextAttackTick === undefined || now >= owner.nextAttackTick) {
			owner.nextAttackTick = now + ROUND_TICKS;
			attackPass({ game: world, attacker: owner, target });
		}
	}
	const isDead = (a) => (a.internalFlags ?? 0) & IF_REALLYDIED;
	// GameScript.cpp Enemy(): flips the hostile stance that Reaction-style
	// AI checks; no target involved.
	registerAction(registry, "Enemy", ({ owner }) => {
		owner.hostile = true;
		return "done";
	});
	// GameScript/Actions.cpp:5197 AttackOneRound: the stored object is
	// re-resolved every pass (invalid → release, GA_NO_DEAD); the first
	// pass opens CurrentActionState = core->Time.round_size (60), AttackCore
	// runs every pass, and the action releases when the round drains.
	// beginAttack's nextAttackTick clock is the swing gate, mirroring
	// Actor::Attack's round check under GemRB's per-pass AttackCore.
	registerAction(registry, "AttackOneRound", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target || isDead(target)) return "done"; // R_ERROR
		const state = owner.currentActionState ?? 0;
		beginAttack(owner, target, world);
		const next = state === 0 ? ROUND_TICKS - 1 : state - 1; // open round_size, then drain
		if (next <= 0) {
			owner.currentActionState = 0;
			return "done";
		}
		owner.currentActionState = next;
		return undefined;
	});
	// GameScript/Actions.cpp:5340 AttackReevaluate(O, I:Recheck): the hold
	// window is int0 ticks (30 on disc). Each pass re-resolves the object —
	// GemRB drops the cached CurrentActionTarget when the stored actor fails
	// ValidTarget(GA_NO_DEAD|GA_NO_UNSCHEDULED|GA_NO_HIDDEN), letting the
	// selector re-evaluate (e.g. to a fresh NearestEnemyOf). On window
	// expiry it releases *even if the target lives*: the script itself then
	// re-runs and re-issues the action, and that re-issue is the
	// reevaluation loop. int0 = 0 degenerates to a single pass.
	registerAction(registry, "AttackReevaluate", ({ action, owner, world }) => {
		const state = owner.currentActionState ?? 0;
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target || isDead(target)) return "done";
		beginAttack(owner, target, world); // re-face every pass so it tracks the target
		const next = state === 0 ? action.int0 - 1 : state - 1;
		if (next <= 0) {
			owner.currentActionState = 0;
			return "done";
		}
		owner.currentActionState = next;
		return undefined;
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
		for (const map of world.maps ?? []) {
			for (const actor of map.actors) {
				if (!actor.lastHeard) actor.lastHeard = new Set();
				actor.lastHeard.add(action.int0);
			}
		}
		return "done";
	});
	registerAction(registry, "Deactivate", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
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
