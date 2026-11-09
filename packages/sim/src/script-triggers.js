// Trigger registry for the script runner. GemRB resolves trigger opcodes
// by looking the *name* up in the game's trigger.ids (IdsMgr); we mirror
// that: implementations register under a name, and the runner asks the
// active IdsTable (demo ships GemRB's own TRIGGER.ids in the KEY) for the
// numeric ids to bind. Without a table (synthetic tests) callers bind
// explicit ids.
//
//   registerTrigger(registry, "See", fn)          // name-keyed contract
//   bindTriggerIds(registry, triggerIdsTable)     // name -> numeric id(s)
//
// fn({ trigger, owner, world }) -> boolean. Missing implementations log and
// evaluate false, like GemRB's "trigger not found" path.
// SPDX-License-Identifier: GPL-2.0-or-later

import { IF_REALLYDIED, TRIGGER_WASINDIALOG } from "./constants.js";

/**
 * @param {{ triggersByName: Map<string, fn>, triggersById: Map<number, fn> }} registry
 * @param {string} name  trigger name, case-insensitive ("See")
 * @param {(ctx: { trigger: object, owner: object, world: object }) => boolean} fn
 */
export function registerTrigger(registry, name, fn) {
	registry.triggersByName.set(name.toLowerCase(), fn);
	return registry;
}

/**
 * Bind numeric ids for every registered name found in an IdsTable-like
 * object ({ symbolToValue: Map<string, number> }). One name can map to
 * several ids in the wild (EE aliases); all get bound.
 */
export function bindTriggerIds(registry, ids) {
	for (const [symbol, value] of ids.symbolToValue ?? []) {
		const fn = registry.triggersByName.get(symbol.split("(")[0].toLowerCase());
		if (fn) registry.triggersById.set(value & 0x3fff, fn);
	}
	return registry;
}

/**
 * The core BG2 subset needed to run area/actor scripts in the demo world:
 * enough to evaluate the real scripts of AR0601 without a "missing opcode"
 * for the common case. Grows as more triggers land.
 */
export function registerCoreTriggers(registry) {
	registerTrigger(registry, "True", () => true);
	// Or(N) pseudo-trigger: returns its operand count so the condition
	// evaluator groups the next N triggers as one OR (Triggers.cpp Or()).
	registerTrigger(registry, "Or", ({ trigger }) => trigger.int0);
	registerTrigger(
		registry,
		"Dead",
		({ trigger, owner, world }) =>
			!!world.resolveObject(trigger.object ?? trigger.str0, owner)?.dead,
	);
	registerTrigger(registry, "See", ({ trigger, owner, world }) => {
		// GemRB GetTriggerObject defaults the object to the script owner;
		// without it EE-layout selectors (Myself-subject at fields[7])
		// resolve to nothing and See(NearestEnemyOf) never sees anyone.
		const target = world.resolveObject(trigger.object, owner);
		return !!target && (owner.canSee ? owner.canSee(target, world) : true);
	});
	registerTrigger(registry, "Allegiance", ({ trigger, owner, world }) => {
		const target = world.resolveObject(trigger.object, owner) ?? owner;
		return target.allegiance === trigger.int0;
	});
	registerTrigger(
		registry,
		"RealTime",
		({ trigger, owner }) => (owner.realtime ?? 0) >= trigger.int0,
	);
	registerTrigger(
		registry,
		"InParty",
		({ trigger, world }) => !!world.party?.has?.(trigger.object?.name ?? trigger.str0),
	);
	// Triggers.cpp OnCreation(): true only the very first time this
	// trigger instance evaluates for this scriptable (TRG_ONCE). Compiled
	// scripts are shared between actors, so the once-flags live per owner.
	registerTrigger(registry, "OnCreation", ({ trigger, owner }) => {
		if (!owner.onCreationSeen) owner.onCreationSeen = new Map();
		const once = owner.onCreationSeen;
		if (once.get(trigger)) return 0;
		once.set(trigger, true);
		return 1;
	});
	// Triggers.cpp Global(S:NAME, S:AREA, I:VALUE): value comparison;
	// int0 == 0 asks only whether the variable exists at all.
	registerTrigger(registry, "Global", ({ trigger, world }) => {
		const actual = world.getVariable?.(trigger.str0, trigger.str1);
		if (trigger.int0 === 0) return actual !== undefined;
		return actual === trigger.int0 ? 1 : 0;
	});
	// Triggers.cpp Delay(I:DELAY*): true once `int0` seconds have passed
	// since the trigger last returned true. Countdowns are per scriptable
	// (compiled scripts are shared), and the sim clock is 10 Hz.
	registerTrigger(registry, "Delay", ({ trigger, owner, world }) => {
		if (!owner.delays) owner.delays = new Map();
		const delays = owner.delays;
		const now = world.ticks ?? owner.ticks;
		const last = delays.get(trigger);
		if (last !== undefined && now - last < trigger.int0 * 10) return 0;
		delays.set(trigger, now);
		return 1;
	});
	// Triggers.cpp GlobalLT / GlobalGT: a missing variable never compares.
	for (const [name, cmp] of [
		["GlobalLT", (a, b) => a < b],
		["GlobalGT", (a, b) => a > b],
	]) {
		registerTrigger(registry, name, ({ trigger, world }) => {
			const actual = world.getVariable?.(trigger.str0, trigger.str1);
			return actual !== undefined && cmp(actual, trigger.int0) ? 1 : 0;
		});
	}
	registerTrigger(registry, "ActionListEmpty", ({ owner }) =>
		owner.actionQueue.length === 0 && !owner.currentAction ? 1 : 0,
	);
	// Combat-event predicates: GemRB records "who did what to whom" on the
	// actor when the event happens (Actor.cpp OnAttackedBy etc.); until
	// combat exists these fields simply stay unset and the trigger is false.
	// Triggers.cpp Range(O,R): GemRB uses Manhattan PosDistance, and the
	// IDS units are feet — 10 px/foot in BG2 world coordinates.
	registerTrigger(registry, "Range", ({ trigger, owner, world }) => {
		const target = world.resolveObject?.(trigger.object ?? null, owner);
		if (!target || target === owner) return 0;
		const dist = Math.abs(target.x - owner.x) + Math.abs(target.y - owner.y);
		return dist <= trigger.int0 * 10 ? 1 : 0;
	});
	// Triggers.cpp Class(O,I): CRE header class byte vs IDS value.
	registerTrigger(registry, "Class", ({ trigger, owner, world }) => {
		const target = world.resolveObject?.(trigger.object ?? null, owner) ?? owner;
		return target.classId === trigger.int0 ? 1 : 0;
	});
	registerTrigger(registry, "AttackedBy", ({ trigger, owner, world }) => {
		const attacker = world.resolveObject?.(trigger.object ?? null, owner);
		return (
			!!attacker &&
			(owner.lastAttacker === attacker ||
				owner.lastAttacker === attacker.globalId ||
				owner.attackers?.has(attacker))
		);
	});
	registerTrigger(registry, "HitBy", ({ trigger, owner }) => {
		// I:DAMETYPE* with 0/-1 meaning "any damage type" (Triggers.cpp HitBy).
		return (trigger.int0 & 0xffff) === 0xffff || owner.lastHitByType === trigger.int0 ? 1 : 0;
	});
	// Triggers.cpp:339 Heard(O:Object*,I:ID*) → Scriptable::
	// MatchTriggerWithObject (Scriptable.cpp:672): scan the listener's stored
	// TriggerEntries for trigger_heard; the shout id must equal int0 unless
	// int0==0 (wildcard shout id), and MatchActor (Matching.cpp:393) must
	// accept the stored shouter. A null/unresolved selector matches ANY
	// shouter (Matching.cpp:404 `if (!oC) return true`; on this disc the
	// Heard objects are all null or selector "Nothing" (fields[0]==0), and a
	// missing IDS-targeting table degrades to no-op in GemRB too —
	// DoObjectIDSCheck skips null idtargets entries).
	registerTrigger(registry, "Heard", ({ trigger, owner, world }) => {
		const obj = trigger.object ? (world.resolveObject?.(trigger.object, owner) ?? null) : null;
		return !!owner.triggers?.some?.(
			(t) =>
				t.id === trigger.id &&
				(trigger.int0 === 0 || t.param2 === trigger.int0) &&
				(!obj || obj.globalId === t.param1),
		);
	});
	// Triggers.cpp:3501 Help(O:Object*) — same MatchTriggerWithObject scan
	// for trigger_help (stored by Shout(shoutID==0)/Help()); the default
	// param cancels the shout-id gate, only the object selector filters.
	registerTrigger(registry, "Help", ({ trigger, owner, world }) => {
		const obj = trigger.object ? (world.resolveObject?.(trigger.object, owner) ?? null) : null;
		return !!owner.triggers?.some?.(
			(t) => t.id === trigger.id && (!obj || obj.globalId === t.param1),
		);
	});
	// Triggers.cpp:849 WasInDialog() → MatchTrigger(trigger_wasindialog):
	// true while the entry stored by Scriptable::LeftDialog survives; both
	// conversation participants get one at EndDialog (DialogHandler.cpp:148–151).
	// GemRB matches the fixed enum (Scriptable.h:178, 0xa5 `// pst`), and the
	// BG2 demo KEY's TRIGGER.ids verified here has no WasInDialog row — BG2
	// scripts cannot bind this id, so only text-compiled scripts (and a future
	// PST install) ever evaluate it.
	registerTrigger(registry, "WasInDialog", ({ owner }) =>
		owner.triggers?.some?.((t) => t.id === TRIGGER_WASINDIALOG) ? 1 : 0,
	);
	registerTrigger(registry, "Entered", ({ trigger, owner, world }) => {
		const actor = world.resolveObject(trigger.object, owner);
		return (
			!!actor && actor.currentArea === world.area?.name && owner.entered?.has?.(actor.globalId)
		);
	});
	// Triggers.cpp HitPoints{EQ,GT,LT}(O,I): compare the target's HP stat;
	// GetTriggerObject defaults the object to Self. GemRB reports a dead
	// actor at 0 HP (death zeroes the stat), so we treat IF_REALLYDIED as 0
	// here too; objects without an HP stat compare as 0. Unresolvable
	// objects are false like the other O: triggers (R_ERROR).
	const effectiveHp = (a) => (!a || (a.internalFlags ?? 0) & IF_REALLYDIED ? 0 : (a.hp ?? 0));
	for (const [name, cmp] of [
		["HPEQ", (a, b) => a === b],
		["HPGT", (a, b) => a > b],
		["HPLT", (a, b) => a < b],
	]) {
		registerTrigger(registry, name, ({ trigger, owner, world }) => {
			const target = world.resolveObject?.(trigger.object ?? null, owner) ?? owner;
			return cmp(effectiveHp(target), trigger.int0) ? 1 : 0;
		});
	}
	// NumTimesTalkedTo / GT / LT (Triggers.cpp:1347/1361/1375): resolve the
	// object operand (empty defaults to the sender — `GetScriptableFromObject`,
	// "in fact this could be used only on Sender, but we want to enhance…"),
	// then compare TalkCount against int0. The comparison is unsigned
	// (`(ieDword) parameters->int0Parameter`), so a negative int0 wraps to a
	// huge value and never passes GT/LT nor matches — kept verbatim via
	// >>>0. Non-actors (the sim's object search only names actors) return 0.
	const talkCountOf = ({ trigger, owner, world }) => {
		const who = world.resolveObject?.(trigger.object ?? null, owner) ?? owner;
		return who?.talkCount ?? 0;
	};
	registerTrigger(
		registry,
		"NumTimesTalkedTo",
		({ trigger, owner, world }) => talkCountOf({ trigger, owner, world }) === trigger.int0 >>> 0,
	);
	registerTrigger(
		registry,
		"NumTimesTalkedToGT",
		({ trigger, owner, world }) => talkCountOf({ trigger, owner, world }) > trigger.int0 >>> 0,
	);
	registerTrigger(
		registry,
		"NumTimesTalkedToLT",
		({ trigger, owner, world }) => talkCountOf({ trigger, owner, world }) < trigger.int0 >>> 0,
	);
	return registry;
}
