// Action registry for the script runner — same shape as script-triggers:
// implementations register under BG2 ACTION.ids names; bindActionIds maps
// numeric ids through an IdsTable; the runner queues (action, world) pairs
// on the owner and Scriptable.processActions() drains them one per tick,
// honoring GemRB's "one current action, queue waits" model
// (Scriptable::ProcessActions). Unknown opcodes are treated as instant
// no-ops (GemRB logs and skips).
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, mainLogger } from "@grb/core";
import { beginBanter } from "./banter.js";
import { attackPass } from "./combat.js";
import {
	DS_AREA,
	DS_CONSOLE,
	DS_HEAD,
	DS_NONAME,
	DS_SPEECH,
	DS_WAIT,
	IF_REALLYDIED,
	TYPE,
} from "./constants.js";
import { describeActor } from "./debug-label.js";
import { displayStringCore } from "./display.js";
import { SC, spellCoreAction } from "./spells.js";

/**
 * fn({ action, owner, world }) -> undefined|"done" — "done" releases the
 * current action so the next queued one may start.
 *
 * The wrapper is the engine-wide "an opcode ran on an actor" flight
 * recorder line (DEBUG tier); SetGlobal & friends add their own
 * world-state-visible lines on top of it.
 */
export function registerAction(registry, name, fn) {
	const traced = (ctx) => {
		if (mainLogger.getLevel() >= LOG_LEVEL.DEBUG) {
			mainLogger.debug("Action", "exec {} on {}", name, describeActor(ctx.owner));
		}
		return fn(ctx);
	};
	registry.actionsByName.set(name.toLowerCase(), traced);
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
/**
 * Resolve a trigger opcode's numeric id the way the disc does: the runner
 * dispatches by id from the game's TRIGGER.ids, so stored events must carry
 * the same id the evaluator will look up. Reverse-scan triggersById for the
 * named handler. Returns undefined when the registry has no binding (the
 * event is then simply never stored, matching GemRB's never-arriving
 * TriggerEntry when the opcode table is missing).
 */
export function triggerIdByName(registry, name) {
	const fn = registry?.triggersByName?.get(name.toLowerCase());
	if (!fn) return undefined;
	for (const [id, f] of registry.triggersById ?? new Map()) if (f === fn) return id;
	return undefined;
}

/**
 * Debug aid: human name for a numeric action opcode. Aliases share one impl
 * fn (e.g. ForceSpell/ReallyForceSpell), so we cache a fn→name map built
 * from actionsByName and take the first name seen for the handler; unknown
 * ids print as "#id".
 */
const nameMaps = new WeakMap();
export function actionNameById(registry, id) {
	if (!registry) return `#${id}`;
	let entry = nameMaps.get(registry);
	const source = registry.actionsByName ?? new Map();
	if (!entry || entry.size !== source.size) {
		const byFn = new Map();
		for (const [name, fn] of source) if (!byFn.has(fn)) byFn.set(fn, name);
		entry = { size: source.size, byFn };
		nameMaps.set(registry, entry);
	}
	const name = entry.byFn.get(registry.actionsById.get(id));
	return name ? `${name}#${id}` : `#${id}`;
}

// GemRB audible distance for BG2 (Core.cpp:188 WithinAudibleRange):
// BETTER_OF_HEARING gives (3 * GetVisualRange()) / 2. GetVisualRange reads
// the IE_VISUALRANGE stat (Scriptable.cpp:1644), 28 for BG2 actors — same
// as the Scriptable.cpp:34 VOODOO_VISUAL_RANGE default — so 42 feet.
const AUDIBLE_RANGE_FT = 42;

/**
 * Core.cpp:175 Feet2Pixels — the isometric "foot" is an ellipse:
 * 1/( (cos a / 16)^2 + (sin a / 12)^2 ) is the squared pixel radius for
 * one foot at angle a (radians; GemRB's trig calls take radians and the
 * angle here comes from atan2 in Geometry.cpp pseudoAtan2).
 */
function feetToPixels(feet, angle) {
	const sin2 = (Math.sin(angle) / 12) ** 2;
	const cos2 = (Math.cos(angle) / 16) ** 2;
	return Math.sqrt(1 / (cos2 + sin2)) * feet;
}

/**
 * Core.cpp:201 WithinRange(shouter, listenerPos, 42): Euclidean pixel
 * distance must not exceed Feet2Pixels at the connecting angle. The angle
 * sign is irrelevant because only sin²/cos² enter Feet2Pixels.
 */
function withinAudibleRange(shouter, listener) {
	const dx = shouter.x - listener.x;
	const dy = shouter.y - listener.y;
	return Math.hypot(dx, dy) <= feetToPixels(AUDIBLE_RANGE_FT, Math.atan2(dy, dx));
}

/**
 * Map::Shout port (Map.cpp:1623), shared by Shout/GlobalShout/Help
 * (Actions.cpp:5140/5153/5166). Broadcast is scoped to the shouter's area
 * (Sender->GetCurrentArea()), the shouter itself is skipped (so
 * LastHeardBy(Myself) can distinguish actors, Map.cpp:1626), and listeners
 * outside the 42-foot ellipse are skipped unless the shout is "global"
 * (GlobalShout passes global=true only to cancel the distance gate — it is
 * still one map). shoutID!=0 stores TriggerEntry(trigger_heard, shouter,
 * shoutID) + objects.LastHeard; shoutID==0 (Help()) stores
 * TriggerEntry(trigger_help, shouter) + objects.LastHelp. There is no
 * dead-listener filter — dead actors "hear" too (Map.cpp:1628).
 */
function broadcastShout(owner, world, shoutID, unlimitedRange) {
	// Actions.cpp:5142-5144: Scriptable::As<Actor> fails for non-actors, and
	// STATE_DEAD shouters are skipped ("skip dead ones or the paladin ogres
	// turn Garren hostile").
	if (owner?.type !== TYPE.ACTOR || owner.dead) return;
	const map = owner.map ?? world.maps?.find((m) => m.actors?.includes(owner)); // GetCurrentArea()
	if (!map) return;
	const heardId = triggerIdByName(world.scriptRegistry, "Heard");
	const helpId = triggerIdByName(world.scriptRegistry, "Help");
	let reached = 0;
	for (const listener of map.actors) {
		if (listener === owner) continue; // Map.cpp:1626 skip the shouter
		if (!unlimitedRange && !withinAudibleRange(owner, listener)) continue; // :1632
		if (shoutID) {
			if (heardId === undefined) continue;
			listener.addTrigger?.(heardId, owner.globalId, shoutID); // :1635
			listener.lastHeard = owner.globalId; // :1636 objects.LastHeard
		} else {
			if (helpId === undefined) continue;
			listener.addTrigger?.(helpId, owner.globalId); // :1638
			listener.lastHelp = owner.globalId; // :1639 objects.LastHelp
		}
		reached++;
	}
	mainLogger.debug(
		"GameScript",
		"{} shout({}) reached {} listener(s)",
		describeActor(owner),
		shoutID ?? "help",
		reached,
	);
}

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
	// DisplayString(O:OBJECT,I:STRREF*) — Actions.cpp:1749–1764. The strref
	// is int0Parameter; the object operand names the message target and
	// falls back to the sender — compiled BG2 leaves it empty (verified on
	// all 2 725 demo .bcs), so in practice every line hangs off the sender.
	// Flags: DS_CONSOLE, plus DS_AREA for a non-actor sender (:1757). The
	// previous in-file comment claiming int1 was a "message category" was
	// fabricated — the compiled format carries no category int, DS_* flags
	// are the whole story (display.js; docs/engine/decisions.md).
	registerAction(registry, "DisplayString", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
		let flags = DS_CONSOLE;
		if (owner.type !== TYPE.ACTOR) flags |= DS_AREA; // Actions.cpp:1757 Sender->Type
		displayStringCore(world, target, {
			strref: action.int0,
			text: action.str0 || undefined,
			flags,
		});
		return "done";
	});
	// DisplayStringHead(O:OBJECT,I:STRREF*) — Actions.cpp:1656–1670: the
	// speaker's words go to the overhead bubble only (DS_HEAD|DS_SPEECH).
	// GemRB's Subtitles console echo for on-screen speakers is skipped —
	// documented deviation in display.js.
	registerAction(registry, "DisplayStringHead", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
		displayStringCore(world, target, {
			strref: action.int0,
			text: action.str0 || undefined,
			flags: DS_HEAD | DS_SPEECH,
		});
		return "done";
	});
	// DisplayStringNoName(O:OBJECT,I:STRREF*) — Actions.cpp:1624–1638:
	// actor sender → DS_CONSOLE|DS_NONAME; non-actor sender adds DS_AREA
	// (area chatter like "you hear a noise" has no name to print).
	registerAction(registry, "DisplayStringNoName", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
		let flags = DS_CONSOLE | DS_NONAME;
		if (owner.type !== TYPE.ACTOR) flags |= DS_AREA;
		displayStringCore(world, target, {
			strref: action.int0,
			text: action.str0 || undefined,
			flags,
		});
		return "done";
	});
	// DisplayStringWait(O:OBJECT,I:STRREF*) — Actions.cpp:1767–1786, the
	// two-phase cutscene line: first pass displays with
	// DS_CONSOLE|DS_WAIT|DS_SPEECH|DS_HEAD and holds the action until the
	// deadline. GemRB stores the deadline in int2Parameter (GameTime minus
	// the target's GetWait() stat); we keep it on the owner because
	// compiled action records are shared between scriptables here, unlike
	// GemRB's per-scriptable Action copies. GetWait() is unmodeled → the
	// full ROUND_TICKS hold.
	registerAction(registry, "DisplayStringWait", ({ action, owner, world }) => {
		if (owner.displayStringWaitUntil === undefined) {
			const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
			displayStringCore(world, target, {
				strref: action.int0,
				text: action.str0 || undefined,
				flags: DS_CONSOLE | DS_WAIT | DS_SPEECH | DS_HEAD,
			});
			owner.displayStringWaitUntil = (world.gameTime ?? 0) + ROUND_TICKS;
			return undefined; // hold: current action stays occupied
		}
		if ((world.gameTime ?? 0) < owner.displayStringWaitUntil) return undefined;
		owner.displayStringWaitUntil = undefined;
		return "done";
	});
	// GameScript.cpp SetGlobal(S:NAME, S:AREA, I:VALUE) — the whole quest
	// flag machinery hangs off this one action.
	registerAction(registry, "SetGlobal", ({ action, world }) => {
		world.setVariable?.(action.str0, action.str1, action.int0);
		return "done";
	});
	// GameScript.cpp BanterBlock(I:FLAG) / BanterBlockTime(I:TIME) —
	// Actions.cpp:7701–7709: raw ints onto the game, no translation.
	registerAction(registry, "BanterBlockFlag", ({ action, world }) => {
		world.banterBlockFlag = action.int0;
		return "done";
	});
	registerAction(registry, "BanterBlockTime", ({ action, world }) => {
		world.banterBlockTime = action.int0;
		return "done";
	});
	// GameScript.cpp Interact(O:Object*) — Actions.cpp:2331–2334:
	// BeginDialog(BD_INTERACT | BD_NOEMPTY). The dialog itself is async
	// here (resource loads); the action completes immediately, matching
	// GemRB's R_DONE — banter.md documents the queue-inline deviation.
	registerAction(registry, "Interact", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (target) void beginBanter(world, owner, target);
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
	// ACTION.ids 106 Shout(I:ID*): area-local, distance-gated broadcast;
	// Heard() is the matching predicate (see broadcastShout).
	registerAction(registry, "Shout", ({ action, owner, world }) => {
		broadcastShout(owner, world, action.int0, false);
		return "done";
	});
	// ACTION.ids 212 GlobalShout(I:ID*): same as Shout with the distance
	// limit cancelled (Actions.cpp:5153; still the shouter's area only).
	registerAction(registry, "GlobalShout", ({ action, owner, world }) => {
		broadcastShout(owner, world, action.int0, true);
		return "done";
	});
	// ACTION.ids 17 Help(): Map::Shout(actor, 0, false) (Actions.cpp:5166)
	// — the shoutID==0 path stores trigger_help instead of trigger_heard.
	registerAction(registry, "Help", ({ owner, world }) => {
		broadcastShout(owner, world, 0, false);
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
	// Spell-casting wrappers of SpellCore (GSUtils.cpp:2236). Flags per
	// Actions.cpp: ForceSpell (:2721) = SC_NOINTERRUPT|SC_SETLEVEL — no
	// range check, no spellbook; ReallyForceSpell (:2745) adds SC_INSTANT.
	// Both run the multi-pass state machine in spells.js.
	registerAction(registry, "ForceSpell", spellCoreAction(SC.NOINTERRUPT | SC.SETLEVEL));
	registerAction(
		registry,
		"ReallyForceSpell",
		spellCoreAction(SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT),
	);
	return registry;
}
