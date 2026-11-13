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

import { SEARCHMAP_TILE_HEIGHT, SEARCHMAP_TILE_WIDTH, spellNumberToResRef } from "@grb/core";
import {
	getWeaponRange,
	isInvisibleTo,
	withinPersonalRangeFeet,
	withinRangeFeet,
} from "./combat.js";
import {
	IF_REALLYDIED,
	TRIGGER_CLICKED,
	TRIGGER_DIED,
	TRIGGER_JOINS,
	TRIGGER_WASINDIALOG,
	TYPE,
} from "./constants.js";
import { hasInventoryItem } from "./inventory.js";
import { readScriptVariable } from "./script-variables.js";
import { STAT, STATE } from "./stats.js";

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
	// Triggers.cpp:1704–1707. A null selector accepts any click source.
	registerTrigger(registry, "Clicked", ({ trigger, owner, world }) => {
		const target = trigger.object ? world.resolveObject(trigger.object, owner) : null;
		return owner.triggers.some(
			(entry) =>
				entry.id === TRIGGER_CLICKED && (!trigger.object || entry.param1 === target?.globalId),
		);
	});
	// Or(N) pseudo-trigger: returns its operand count so the condition
	// evaluator groups the next N triggers as one OR (Triggers.cpp Or()).
	registerTrigger(registry, "Or", ({ trigger }) => trigger.int0);
	registerTrigger(
		registry,
		"Dead",
		({ trigger, owner, world }) =>
			!!world.resolveObject(trigger.object ?? trigger.str0, owner)?.dead,
	);
	// See / Detect law (this replaced a stub that returned true for ANY
	// resolved object — which let actors open NPC↔NPC conversations across
	// the whole map, e.g. the AR0602 bridge skit firing while the PC was
	// 1100+ px away).
	//
	// GameScript::See Triggers.cpp:2381 = SeeCore(Sender, params, 4);
	// GameScript::Detect Triggers.cpp:2387-2391 = SeeCore(Sender, params, 2).
	// SeeCore GSUtils.cpp:604-641: resolve the object under the visibility
	// flags (null ⇒ 0); GA_NO_DEAD is added when int0 is zero — the only
	// flag we can honour: hidden/invisible (GA_NO_HIDDEN/GA_DETECT) and
	// unscheduled (GA_NO_UNSCHEDULED) actors are not modelled in the sim.
	// CanSee GSUtils.cpp:560-599: actor target must pass ValidTarget (same
	// dead filter), both must be on the same non-null map, and the target
	// must be within the sender's visual range. GetVisualRange
	// Scriptable.cpp:1644-1652: Modified[IE_VISUALRANGE] in FEET for actors
	// (CRE import seeds 28 — CREImporter.cpp:827 ← VOODOO_VISUAL_RANGE,
	// ARE boot mirrors it, see area-boot.js), else
	// VOODOO_VISUAL_RANGE = 28 (Scriptable.cpp:34). WithinRange Core.cpp:
	// 201-204 compares to Feet2Pixels (Core.cpp:175-181), whose sin²/cos²
	// ellipse (16 px/foot horizontal, 12 vertical — the BG2 isometric 2:1.5
	// grid) is exactly `(dx/16)² + (dy/12)² ≤ feet²`. Final limb
	// (GSUtils.cpp:596): map->IsVisibleLOS(target->SMPos, Sender->SMPos) —
	// SIDEWALL cells (plus the GetBlockedTile DOOR_OPAQUE fixup) block
	// sight, impassable terrain and stamped actors do not (Map.cpp:2314–2317);
	// our Map::isVisibleLOS ports exactly that (pathfinder.js raycast).
	// The limb only constrains ACTOR senders: a non-actor sender takes the
	// `los = HasFeature(RULES_3ED)` branch — false on BG2 — and returns 1
	// after the range check alone (GSUtils.cpp:581–595, upstream's own
	// ar6102 SeeDeadMandal note), so area scripts see through walls.
	// DEV (documented): LastSeen/LastMarked/LastTrigger bookkeeping
	// (GSUtils.cpp:626-638) is skipped — no objects bag on Scriptable yet.
	const seeCore = ({ trigger, owner, world, detect }) => {
		const target = world.resolveObject?.(trigger.object ?? null, owner) ?? null;
		if (!target) return 0;
		// Protection:Creature (op 100, Matching.cpp:125-137): a protected target
		// is un-matchable by this source.
		if (world.isProtectedFromCreature?.(target, owner)) return 0;
		if (!trigger.int0 && target.dead) return 0; // GA_NO_DEAD
		if (!target.map || target.map !== owner.map) return 0;
		const feet = owner.stats?.getStat?.(STAT.VISUALRANGE) ?? 28;
		if (!withinRangeFeet(owner, target, feet)) return 0;
		if (owner.type === TYPE.ACTOR && !target.map.isVisibleLOS(owner.pos, target.pos)) return 0;
		// GA_DETECT (Detect) skips the invisible filter; See does not.
		// isInvisibleTo ≡ Actor.cpp:11482–11512 (SEEINVISIBLE escapes).
		if (!detect && isInvisibleTo(target, owner)) return 0;
		return 1;
	};
	registerTrigger(registry, "See", (ctx) => seeCore({ ...ctx, detect: false }));
	registerTrigger(registry, "Detect", (ctx) => seeCore({ ...ctx, detect: true }));
	// GameScript::InWeaponRange (Triggers.cpp:3625–3650): no actor or no
	// resolved target ⇒ 0; otherwise range = GetWeaponRange of each hand
	// that carries a header (max of both for dual-wielders) and compare
	// WithinPersonalRange. Our single-weaponInfo port: an unarmed actor
	// still carries the fist ITM (Actor::SetupFist, Actor.cpp:10098–10116
	// → gamedata->GetFist, BG2 fists.2da Range 0 ⇒ 1 ft), so
	// GetWeapon never returns null here and the max() limb is moot —
	// getWeaponRange(owner) is the whole expression.
	registerTrigger(registry, "InWeaponRange", ({ trigger, owner, world }) => {
		const tar = world.resolveObject?.(trigger.object ?? null, owner) ?? null;
		if (!tar) return false;
		return withinPersonalRangeFeet(owner, tar, getWeaponRange(owner));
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
	// InParty(O:OBJECT*) (Triggers.cpp:3190-3200): true iff the resolved
	// actor is one of the party members (`for (i...) if (partymember == actor)`).
	// Round-59 fix: the old body called `.has()` on world.party — an Array —
	// so it silently evaluated false forever. Empty selector falls back to
	// the sender like every other GetScriptableFromObject trigger.
	registerTrigger(registry, "InParty", ({ trigger, owner, world }) => {
		const who = resolveTarget({ trigger, owner, world });
		return who && world.party?.some((p) => p === who) ? 1 : 0;
	});
	// Triggers.cpp HaveSpell(O:OBJECT*,I:SPELL*): GemRB Spellbook.cpp:281–301
	// checks for a *usable* memorized copy (Flags bit0), so a spent spell fails
	// the trigger until rest recharges it. Deviation: known innate (SPIN) spells
	// are treated as always usable — GemRB memorizes innates in the innate book,
	// the sim keeps them known-only, so they must not deplete.
	registerTrigger(registry, "HaveSpell", ({ trigger, owner, world }) => {
		const who = resolveTarget({ trigger, owner, world }) ?? owner;
		const resRef = spellNumberToResRef(trigger.int0);
		if (!who || !resRef) return 0;
		const cre = who.cre ?? {};
		const memoUsable = (cre.memorizedSpells ?? who.memorizedSpells ?? []).some(
			(s) => (s.resRef ?? s).toUpperCase() === resRef && ((s.flags ?? 1) & 1) !== 0,
		);
		if (memoUsable) return 1;
		const knownInnate =
			/^SPIN/i.test(resRef) &&
			(cre.knownSpells ?? who.knownSpells ?? []).some(
				(s) => (s.resRef ?? s).toUpperCase() === resRef,
			);
		return knownInnate ? 1 : 0;
	});
	// Triggers.cpp:111–140 Reputation / ReputationGT / ReputationLT: compare
	// game Reputation/10 against int0.
	const rep = (world) => Math.floor((world.reputation ?? 100) / 10);
	registerTrigger(registry, "Reputation", ({ trigger, world }) =>
		rep(world) === (trigger.int0 | 0) ? 1 : 0,
	);
	registerTrigger(registry, "ReputationGT", ({ trigger, world }) =>
		rep(world) > (trigger.int0 | 0) ? 1 : 0,
	);
	registerTrigger(registry, "ReputationLT", ({ trigger, world }) =>
		rep(world) < (trigger.int0 | 0) ? 1 : 0,
	);
	// Triggers.cpp OpenState(O:OBJECT*,I:STATE*): door open-state / container
	// lock-state compared against int0 (verbatim double-negation).
	registerTrigger(registry, "OpenState", ({ trigger, owner, world }) => {
		const tar = resolveTarget({ trigger, owner, world });
		if (!tar) return 0;
		if (tar.type === TYPE.DOOR) return !tar.isDoorOpen() === !trigger.int0 ? 1 : 0;
		if (tar.type === TYPE.CONTAINER) return !tar.isLocked() === !trigger.int0 ? 1 : 0;
		return 0;
	});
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
	// Triggers.cpp:672–710: signed comparisons, including zero for unset keys.
	for (const [name, cmp] of [
		["Global", (a, b) => a === b],
		["GlobalLT", (a, b) => a < b],
		["GlobalGT", (a, b) => a > b],
	]) {
		registerTrigger(registry, name, ({ trigger, owner, world }) => {
			const actual = readScriptVariable(trigger, owner, world);
			return actual !== undefined && cmp(actual | 0, trigger.int0 | 0) ? 1 : 0;
		});
	}
	registerTrigger(registry, "ActionListEmpty", ({ owner }) =>
		owner.actionQueue.length === 0 && !owner.currentAction ? 1 : 0,
	);
	// Triggers.cpp Range(O,R) :1535-1581 (this replaced a stub that used
	// Manhattan distance in "feet × 10" — both the metric and the units
	// were wrong; the AR0602 greetings rely on the exact number):
	// null object ⇒ 0; different (or missing) area ⇒ 0. The distance is
	// Euclidean squared in RAW MAP UNITS — sender SMPos (actors; :1552)
	// vs `target->Pos` — compared as DiffCore(dist², (int0+1)², int1)
	// (:1574-1577): int0 is in px already, NOT feet, and the DiffMode
	// enum starts LESS_OR_EQUALS=0 (ie_types.h:213-222), so the common
	// Range(x) with int1=0 is dist ≤ x+1. No self-exclusion:
	// Range(Myself) is 0 ≤ (int0+1)² = true. LastTrigger/LastMarked
	// bookkeeping (:1578-1580) skipped — no objects bag yet.
	const diffModes = [
		(a, b) => a <= b, // DiffMode LESS_OR_EQUALS = 0
		(a, b) => a === b, // EQUALS = 1
		(a, b) => a < b, // LESS_THAN = 2
		(a, b) => a > b, // GREATER_THAN = 3
		(a, b) => a >= b, // GREATER_OR_EQUALS = 4
		(a, b) => a !== b, // NOT_EQUALS = 5
	];
	registerTrigger(registry, "Range", ({ trigger, owner, world }) => {
		const target = world.resolveObject?.(trigger.object ?? null, owner);
		if (!target) return 0;
		if (!target.map || target.map !== owner.map) return 0;
		let dx = (target.x ?? 0) - (owner.x ?? 0);
		let dy = (target.y ?? 0) - (owner.y ?? 0);
		// Triggers.cpp:1554–1563 and Region.h:92–100: click regions
		// compare searchmap cells, even if the center is inside a wall.
		if (owner.type === TYPE.TRIGGER) {
			dx = Math.trunc(target.x / SEARCHMAP_TILE_WIDTH) - Math.trunc(owner.x / SEARCHMAP_TILE_WIDTH);
			dy =
				Math.trunc(target.y / SEARCHMAP_TILE_HEIGHT) - Math.trunc(owner.y / SEARCHMAP_TILE_HEIGHT);
		}
		const cmp = diffModes[trigger.int1] ?? diffModes[0];
		return cmp(dx * dx + dy * dy, (trigger.int0 + 1) * (trigger.int0 + 1)) ? 1 : 0;
	});
	// Triggers.cpp:1635 NearLocation(O:Object*,P:Point*,I:Range*): with a zero
	// point, int0<0 uses the sender's position else (int0,int1), range int2;
	// with a real point, range is int0. WithinPersonalRange (Core.cpp:213).
	registerTrigger(registry, "NearLocation", ({ trigger, owner, world }) => {
		const target = resolveTarget({ trigger, owner, world });
		if (!target) return 0;
		const point = trigger.point;
		if (!point || (point.x === 0 && point.y === 0)) {
			const p =
				trigger.int0 < 0
					? { x: owner.x ?? 0, y: owner.y ?? 0 }
					: { x: trigger.int0, y: trigger.int1 };
			return withinPersonalRangeFeet(target, p, trigger.int2) ? 1 : 0;
		}
		return withinPersonalRangeFeet(target, point, trigger.int0) ? 1 : 0;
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
	// Triggers.cpp:3515–3518, MatchTriggerWithObject on the game sender.
	registerTrigger(registry, "Joins", ({ trigger, owner, world }) => {
		const target = trigger.object ? world.resolveObject(trigger.object, owner) : null;
		return owner.triggers.some(
			(entry) => entry.id === TRIGGER_JOINS && (!target || entry.param1 === target.globalId),
		);
	});
	// Triggers.cpp:1878 Died(O:Object*) → MatchTriggerWithObject(trigger_died):
	// scan the stored trigger entries for a death event matching the object
	// selector (a null selector matches any death). Same shape as Joins/Help.
	registerTrigger(registry, "Died", ({ trigger, owner, world }) => {
		const target = trigger.object ? (world.resolveObject?.(trigger.object, owner) ?? null) : null;
		return owner.triggers?.some?.(
			(entry) => entry.id === TRIGGER_DIED && (!target || entry.param1 === target.globalId),
		)
			? 1
			: 0;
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
	// GetScriptableFromObject law (Scriptable.cpp), shared by the O: triggers
	// below: an *empty* object operand defaults to the sender, but a named
	// object that fails to resolve is NULL and every caller returns false on
	// it (`if (!scr) return 0`, e.g. Triggers.cpp:343/2062/2566). The
	// previous `resolveObject(...) ?? owner` shape wrongly returned the
	// sender in that second case (round 58 correction).
	const resolveTarget = ({ trigger, owner, world }) =>
		trigger.object == null ? owner : (world.resolveObject?.(trigger.object, owner) ?? null);
	// Triggers.cpp:1020–1032/1045–1081: Contains only accepts containers;
	// HasItem with a named resref accepts actors and containers. The empty
	// HasItem operand takes the unported HasItemType (ITM flag) branch.
	// Deviation from HasItemCore (GSUtils.cpp:370–394): no bag stores yet.
	registerTrigger(registry, "Contains", (ctx) => {
		const target = resolveTarget(ctx);
		const { str0, int0 } = ctx.trigger;
		return target?.type === TYPE.CONTAINER && hasInventoryItem(target.items, str0, int0);
	});
	registerTrigger(registry, "HasItem", (ctx) => {
		const target = resolveTarget(ctx);
		const { str0, int0 } = ctx.trigger;
		if (!str0) return false;
		if (target?.type === TYPE.ACTOR) return hasInventoryItem(target.inv?.items, str0, int0);
		return target?.type === TYPE.CONTAINER && hasInventoryItem(target.items, str0, int0);
	});
	// Triggers.cpp:1151–1170 HasItemEquipped: the resref is present in a worn
	// slot (not the backpack / magic slot). The sim marks worn entries with
	// location>=0; the magic-slot exclusion is approximated by that same worn
	// test (deviation: no separate magic-slot index in the sim layout).
	registerTrigger(registry, "HasItemEquipped", (ctx) => {
		const target = resolveTarget(ctx);
		const { str0 } = ctx.trigger;
		if (!str0 || target?.type !== TYPE.ACTOR) return 0;
		return (target.inv?.items ?? []).some(
			(e) => e.resref.toUpperCase() === str0.toUpperCase() && (e.location ?? -1) >= 0,
		)
			? 1
			: 0;
	});
	// Triggers.cpp:1217–1229 checks GetPC(i, true) for i < GetPartySize(true).
	// Game.cpp:222–236/510–522: size counts living members, but GetPC
	// decrements the index even for a dead member. The scan skips dead slots
	// and can miss a living member beyond the living-size bound.
	const living = (actor) =>
		actor &&
		!(actor.internalFlags & IF_REALLYDIED) &&
		!(actor.stats?.getStat(STAT.STATE_ID) & STATE.DEAD);
	registerTrigger(registry, "PartyHasItem", ({ trigger, world }) => {
		const party = world.party ?? [];
		return party
			.slice(0, party.filter(living).length)
			.some(
				(actor) => living(actor) && hasInventoryItem(actor.inv?.items, trigger.str0, trigger.int0),
			);
	});
	for (const [name, cmp] of [
		["HPEQ", (a, b) => a === b],
		["HPGT", (a, b) => a > b],
		["HPLT", (a, b) => a < b],
	]) {
		registerTrigger(registry, name, ({ trigger, owner, world }) => {
			const target = resolveTarget({ trigger, owner, world });
			return target && cmp(effectiveHp(target), trigger.int0) ? 1 : 0;
		});
	}
	// Triggers.cpp:1928 HP(O:Object*,I:HP*): signed GetBase(IE_HITPOINTS) == int0.
	// The sim's actor.hp mirrors the base (damage lowers base upstream), so
	// effectiveHp stands in. SetLastTrigger(trigger_hpgt) is unmodeled (the HPGT
	// precedent above).
	registerTrigger(registry, "HP", ({ trigger, owner, world }) => {
		const target = resolveTarget({ trigger, owner, world });
		return target && effectiveHp(target) === trigger.int0 ? 1 : 0;
	});
	// Triggers.cpp:2921 InMyArea(O:Object*): sender and target share an area.
	registerTrigger(registry, "InMyArea", ({ trigger, owner, world }) => {
		if (!owner.map) return 0;
		const target = resolveTarget({ trigger, owner, world });
		return target && owner.map === target.map ? 1 : 0;
	});
	// Triggers.cpp:3692 HasWeaponEquipped(O:Object*): true unless the main hand
	// is the fist slot. The sim projects the equipped weapon onto actor.weapon
	// (null = fists; the equipped-word/fist-slot ranking is unported, equip.js
	// header note), so a non-null projection stands in for "not fists".
	registerTrigger(registry, "HasWeaponEquipped", ({ trigger, owner, world }) => {
		const target = resolveTarget({ trigger, owner, world });
		return target?.weapon ? 1 : 0;
	});
	// NumTimesTalkedTo / GT / LT (Triggers.cpp:1347/1361/1375): resolve the
	// object operand (empty defaults to the sender — `GetScriptableFromObject`,
	// "in fact this could be used only on Sender, but we want to enhance…"),
	// then compare TalkCount against int0. The comparison is unsigned
	// (`(ieDword) parameters->int0Parameter`), so a negative int0 wraps to a
	// huge value and never passes GT/LT nor matches — kept verbatim via
	// >>>0. Non-actors (the sim's object search only names actors) return 0.
	const talkCountOf = ({ trigger, owner, world }) => {
		const who = resolveTarget({ trigger, owner, world });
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
	// The global-timer family: a "timer" is a GLOBAL-scoped variable holding
	// an absolute expiry tick, written by SetGlobalTimer (Actions.cpp:138–145).
	// Triggers.cpp:818–827 GlobalTimerExpired fires when the variable exists,
	// is non-zero, and the expiry is strictly behind GameTime (`value1 <
	// GameTime`; BG2 never sets the ZERO_TIMER_IS_VALID feature, so a zero or
	// missing timer is never "expired"). Triggers.cpp:830–839
	// GlobalTimerNotExpired is the strict `value1 > GameTime` arm ("if the
	// timer doesn't exist or is zero, it returns false") — so a missing or
	// zero timer answers *both* triggers false, and at expiry==GameTime both
	// answer false. Kept verbatim, both strict.
	registerTrigger(registry, "GlobalTimerExpired", ({ trigger, owner, world }) => {
		const value = readScriptVariable(trigger, owner, world) ?? 0;
		return value !== 0 && value < (world.gameTime ?? 0) ? 1 : 0;
	});
	registerTrigger(registry, "GlobalTimerNotExpired", ({ trigger, owner, world }) => {
		const value = readScriptVariable(trigger, owner, world) ?? 0;
		return value !== 0 && value > (world.gameTime ?? 0) ? 1 : 0;
	});
	// Triggers.cpp:809 GlobalTimerExact: `valid && value1 == GameTime` — no
	// non-zero guard (unlike the Real family). The sim's readScriptVariable
	// defaults a missing variable to 0, so the "exists" guard degrades to that
	// default (a missing timer only matches at GameTime 0 — documented deviation).
	registerTrigger(registry, "GlobalTimerExact", ({ trigger, owner, world }) => {
		const value = readScriptVariable(trigger, owner, world) ?? 0;
		return value === (world.gameTime ?? 0) ? 1 : 0;
	});
	// The RealGlobalTimer family (Triggers.cpp:778–805) is the same three
	// comparisons with `valid && value1` guards, but against Game::RealTime
	// (Game.h:254 — ticks spent inside the engine, which also run during
	// frozen dialogs; GlobalTimer.cpp:30/161/186), written by the
	// RealSetGlobalTimer action (Actions.cpp:176–182). Exact is not just
	// `value1 == RealTime`: the variable must exist *and* be non-zero
	// (Triggers.cpp:782–788), so a missing timer is never "exact". Disc ids
	// TRIGGER.ids 0x40B5/0x40B6/0x40B7 → dispatch-masked (GameScript.cpp
	// :1394–1395, `i &= 0x3fff`) to 181/182/183; RealGlobalTimerExpired is
	// the disc's only user (×6: bgscript.bcs, ar0602.bcs …).
	registerTrigger(registry, "RealGlobalTimerExact", ({ trigger, owner, world }) => {
		const value = readScriptVariable(trigger, owner, world) ?? 0;
		return value !== 0 && value === (world.realTime ?? 0) ? 1 : 0;
	});
	registerTrigger(registry, "RealGlobalTimerExpired", ({ trigger, owner, world }) => {
		const value = readScriptVariable(trigger, owner, world) ?? 0;
		return value !== 0 && value < (world.realTime ?? 0) ? 1 : 0;
	});
	registerTrigger(registry, "RealGlobalTimerNotExpired", ({ trigger, owner, world }) => {
		const value = readScriptVariable(trigger, owner, world) ?? 0;
		return value !== 0 && value > (world.realTime ?? 0) ? 1 : 0;
	});
	// Triggers.cpp:4064–4070 TimerExpired(I:TimerID) → Scriptable::TimerExpired
	// (Scriptable.cpp:1663–1675): the per-scriptable timer started by the
	// StartTimer action. Two quirks kept verbatim: expiry `<=` GameTime
	// counts as expired here (unlike the strict `<` of the global timers),
	// and "expired timers become inactive after being checked" — the entry
	// is erased on the first true. A missing timer is false.
	registerTrigger(registry, "TimerExpired", ({ trigger, owner, world }) => {
		const timers = owner.scriptTimers;
		const expiry = timers?.get(trigger.int0);
		if (expiry === undefined) return 0;
		if (expiry > (world.gameTime ?? 0)) return 0;
		timers.delete(trigger.int0);
		return 1;
	});
	// Triggers.cpp:2566–2578 StateCheck(O:Object*, I:StateMask): bitmask over
	// IE_STATE_ID (206) on the object (defaulting to the sender,
	// GetScriptableFromObject); non-actor/unresolvable → false. Upstream's
	// SetLastTrigger is not modeled in the sim. NotStateCheck (:2596–2608)
	// is NOT the negation: it fires on `stat & ~mask`, i.e. the actor has
	// some state bit *outside* the mask — an actor with no states at all
	// fails both arms.
	registerTrigger(registry, "StateCheck", ({ trigger, owner, world }) => {
		const target = resolveTarget({ trigger, owner, world });
		return (target?.stats?.stateGet?.(trigger.int0) ?? 0) !== 0 ? 1 : 0;
	});
	registerTrigger(registry, "NotStateCheck", ({ trigger, owner, world }) => {
		const target = resolveTarget({ trigger, owner, world });
		const stat = target?.stats?.getStat?.(STAT.STATE_ID) ?? 0;
		return (stat & ~trigger.int0) !== 0 ? 1 : 0;
	});
	// Triggers.cpp HPPercent{EQ,GT,LT}(O:Object*, I:Percent) (:2062/:2075/
	// :2090): compare against GetHPPercent (GSUtils.cpp:121–136): non-actor
	// → 0; maxHP < 1 → 0; currentHP < 1 → 0; otherwise integer `hp*100/max`.
	// GemRB's "current HP" is GetBase(IE_HITPOINTS) because its damage is an
	// AT_ADD_PERMANENT effect lowering the *base*; the sim keeps current HP
	// in `actor.hp`, which therefore mirrors the base. GemRB reads modified
	// max HP; the sim has no max-HP modifiers yet and reads the boot-time
	// `hpMax`. Unresolvable objects are false on all three arms; the
	// int0 cast is unsigned. Upstream's SetLastTrigger(trigger_hpgt) is
	// unmodeled (skipped).
	const hpPercentOf = (a) => {
		const hp = effectiveHp(a);
		const max = a?.hpMax ?? 0;
		if (max < 1 || hp < 1) return 0;
		return Math.floor((hp * 100) / max);
	};
	for (const [name, cmp] of [
		["HPPercent", (a, b) => a === b],
		["HPPercentGT", (a, b) => a > b],
		["HPPercentLT", (a, b) => a < b],
	]) {
		registerTrigger(registry, name, ({ trigger, owner, world }) => {
			const target = resolveTarget({ trigger, owner, world });
			return target && cmp(hpPercentOf(target), trigger.int0 >>> 0) ? 1 : 0;
		});
	}
	// Triggers.cpp:2816–2823 AreaCheck(S:AreaName): the current area's
	// script resref equal to str0. BG2 ARE headers carry no script-ref field
	// (no EEF), so GemRB's area resref == area name is what the scripts
	// compare against; we match world.area.name case-insensitively (ResRef
	// equality in GemRB is case-insensitive). No current area → false.
	registerTrigger(registry, "AreaCheck", ({ trigger, world }) => {
		const area = world.area;
		if (!area) return 0;
		return (area.name ?? "").toUpperCase() === (trigger.str0 ?? "").toUpperCase() ? 1 : 0;
	});
	// Triggers.cpp:3292–3306 CombatCounter{,GT,LT}(I:Value): unsigned
	// (`(ieDword) int0Parameter`) comparison against Game->CombatCounter
	// (the sim's game.combatCounter decays the same way). >>>0 keeps the
	// unsigned wrap verbatim, as in the NumTimesTalkedTo family above.
	for (const [name, cmp] of [
		["CombatCounter", (a, b) => a === b],
		["CombatCounterGT", (a, b) => a > b],
		["CombatCounterLT", (a, b) => a < b],
	]) {
		registerTrigger(registry, name, ({ trigger, world }) =>
			cmp((world.combatCounter ?? 0) >>> 0, trigger.int0 >>> 0) ? 1 : 0,
		);
	}
	// Triggers.cpp:343–350 Exists(O:Object*): true while the object still
	// resolves (dead actors resolve until removal — resolveObject does the
	// same). An empty operand defaults to the sender (GetScriptableFromObject,
	// so a bare Exists() is true), while a named object that does not resolve
	// is NULL → false. Upstream's SetLastTrigger(trigger_exists) is
	// unmodeled (skipped).
	registerTrigger(registry, "Exists", ({ trigger, owner, world }) =>
		resolveTarget({ trigger, owner, world }) ? 1 : 0,
	);

	// --- Round 59: stat / identity / party / clock batch ---------------------
	// The sim's object search only ever names actors, and area-boot actors
	// carry a StatTable, so the `?.stats` guard below stands in for
	// upstream's `Scriptable::As<Actor>` null guard ("non-Actor → 0").

	// CheckStat / CheckStatGT / CheckStatLT (Triggers.cpp:2159/2200/2242).
	// Operand law, the family's unusual part: the *stat id* is int1 and the
	// *compare value* is int0 (GemRB's ids prototypes read
	// `CheckStat(O:OBJECT*,I:STAT*,I:VALUE*)`, but the binary layout puts
	// STAT first after the object and the text dump prints int0 before int1 —
	// verified against Triggers.cpp bodies: every one reads
	// parameters->int1Parameter for the stat and int0Parameter for the value).
	// GT/LT compare **signed** (plain `int` C++); IE_ENCUMBRANCE (71) is
	// special-cased to fail ("encumbrance handled by a dedicated action",
	// Triggers.cpp:2170-2173 comment) — kept verbatim.
	for (const [name, cmp] of [
		["CheckStat", (a, b) => a === b],
		["CheckStatGT", (a, b) => a > b],
		["CheckStatLT", (a, b) => a < b],
	]) {
		registerTrigger(registry, name, ({ trigger, owner, world }) => {
			const target = resolveTarget({ trigger, owner, world });
			if (!target?.stats) return 0;
			if (trigger.int1 === STAT.ENCUMBRANCE) return 0; // Triggers.cpp:2171 quirk
			return cmp(target.stats.getStat(trigger.int1) | 0, trigger.int0 | 0) ? 1 : 0;
		});
	}
	// XPGT / XPLT (Triggers.cpp:2115/2129): IE_XP against int0 with C's
	// `(ieDword)` cast on the operand — **unsigned** compare both ways.
	for (const [name, cmp] of [
		["XPGT", (a, b) => a >>> 0 > b >>> 0],
		["XPLT", (a, b) => a >>> 0 < b >>> 0],
	]) {
		registerTrigger(registry, name, ({ trigger, owner, world }) => {
			const target = resolveTarget({ trigger, owner, world });
			if (!target?.stats) return 0;
			return cmp(target.stats.getStat(STAT.XP), trigger.int0 >>> 0) ? 1 : 0;
		});
	}
	// LevelGT (Triggers.cpp:2723): GetXPLevel(true) > (unsigned)int0.
	// GetXPLevel (Actor.cpp:5162-5190) averages the *positive* entries of
	// IE_LEVEL/IE_LEVEL2/IE_LEVEL3 and rounds half-up. DEVIATION: upstream
	// counts the multiclass slots via a bitmask in IE_CLASS (multiclass-only
	// games); counting positive slots instead is identical for BG2 (all
	// single- and dual-class) — the sim has no IE_CLASS→slot map.
	registerTrigger(registry, "LevelGT", ({ trigger, owner, world }) => {
		const target = resolveTarget({ trigger, owner, world });
		if (!target?.stats) return 0;
		const levels = [STAT.LEVEL, STAT.LEVEL2, STAT.LEVEL3]
			.map((id) => target.stats.getStat(id))
			.filter((l) => l > 0);
		const xpLevel =
			levels.length === 0 ? 0 : Math.floor(levels.reduce((a, b) => a + b, 0) / levels.length + 0.5);
		return xpLevel > trigger.int0 >>> 0 ? 1 : 0;
	});
	// Identity triggers — all resolve the object operand (empty → sender),
	// all return 0 for non-actors:
	// Gender → IE_SEX (ie_stats.h:256), Race → IE_RACE (231), General →
	// IE_GENERAL (233): plain `GetStat(x) == int0Parameter` equality.
	for (const [name, statId] of [
		["Gender", STAT.SEX], // Objects.cpp:1370 ID_Sex equality
		["Race", STAT.RACE], // Objects.cpp:1346 ID_Race equality
		["General", STAT.GENERAL], // Objects.cpp:1376 ID_General equality
	]) {
		registerTrigger(registry, name, ({ trigger, owner, world }) => {
			const target = resolveTarget({ trigger, owner, world });
			if (!target?.stats) return 0;
			return target.stats.getStat(statId) === trigger.int0 ? 1 : 0;
		});
	}
	// Alignment (Triggers.cpp:141-153 → ID_Alignment, Objects.cpp:1204-1220):
	// the 16×16 alignment grid is matched as two independent nibbles —
	// `a = param & 0x0f` against `value & 0x0f`, then `a = param & 0xf0`
	// against `value & 0xf0` — and a zero nibble in the operand is a
	// wildcard. So Alignment(0) matches everything.
	registerTrigger(registry, "Alignment", ({ trigger, owner, world }) => {
		const target = resolveTarget({ trigger, owner, world });
		if (!target?.stats) return 0;
		const value = target.stats.getStat(STAT.ALIGNMENT);
		const lo = trigger.int0 & 0x0f;
		if (lo !== 0 && lo !== (value & 0x0f)) return 0;
		const hi = trigger.int0 & 0xf0;
		if (hi !== 0 && hi !== (value & 0xf0)) return 0;
		return 1;
	});
	// Name(S:NAME*) = the "CalledByName" trigger (GameScript.cpp:299 →
	// Triggers.cpp:3210-3221): exact string equality against the actor's
	// *script name* (the CRE 0x280 field GemRB keeps as the Scriptable's
	// identity). Upstream is case-**sensitive**; our bcs parser lower-cases
	// str0 (bcs.js:252), so the comparison runs lower-case both ways —
	// BG2 CRE script names are stored lower-case anyway. Non-actors → 0.
	registerTrigger(registry, "Name", ({ trigger, owner, world }) => {
		const target = resolveTarget({ trigger, owner, world });
		if (!target?.stats || typeof target.scriptName !== "string") return 0;
		return target.scriptName.toLowerCase() === trigger.str0 ? 1 : 0;
	});
	// InPartySlot (Triggers.cpp:336-348): true iff GetParty(int0) == actor;
	// a slot index >= party size never matches (Array access returns
	// undefined). This one tests the *sender* implicitly upstream (`actor`),
	// and with an object operand the resolved actor.
	registerTrigger(registry, "InPartySlot", ({ trigger, owner, world }) => {
		const who = resolveTarget({ trigger, owner, world });
		return who != null && world.party?.[trigger.int0] === who ? 1 : 0;
	});
	// NumInParty / GT / LT and NumInPartyAlive / GT / LT
	// (Triggers.cpp:2982-3010, all against GetPartySize(Game.cpp:510-522):
	// party size without the living filter, or with it (`!IsDead()`, which
	// reads the STATE_DEAD bit — the sim's `actor.dead` flag). The compare
	// casts the operand `(ieDword)` — unsigned both ways.
	const partyCounts = ({ world }) => ({
		total: world.party?.length ?? 0,
		alive: (world.party ?? []).filter((p) => !p?.dead).length,
	});
	for (const [name, pick, cmp] of [
		["NumInParty", (c) => c.total, (a, b) => a === b],
		["NumInPartyGT", (c) => c.total, (a, b) => a >>> 0 > b >>> 0],
		["NumInPartyLT", (c) => c.total, (a, b) => a >>> 0 < b >>> 0],
		["NumInPartyAlive", (c) => c.alive, (a, b) => a === b],
		["NumInPartyAliveGT", (c) => c.alive, (a, b) => a >>> 0 > b >>> 0],
		["NumInPartyAliveLT", (c) => c.alive, (a, b) => a >>> 0 < b >>> 0],
	]) {
		registerTrigger(registry, name, ({ trigger, world }) =>
			cmp(pick(partyCounts({ world })) >>> 0, trigger.int0 >>> 0) ? 1 : 0,
		);
	}
	// --- Clock (Time) triggers ------------------------------------------------
	// GameCore::Schedule law (globals.h:158 SCHEDULE_MASK(time) =
	// 1 << GetHour(time - Time.hour_size/2), TimeStruct fields from
	// Interface.h:100-115 / Interface.cpp:908-911: hour_sec=300,
	// hour_size=hour_sec*tps=4500, day_sec=7200, day_size=day_sec*tps):
	// a game "hour" is a 4500-tick window offset by half an hour (2250), so
	// bit h-1 (Time(h), 1-based) covers ticks [4500(h-1)+2250, 4500h+2249].
	// The `time - 2250` subtraction is ieDword arithmetic — keep the unsigned
	// wrap via >>> 0. DEVIATION: the arithmetic is verbatim upstream's 15 tps
	// encoding, but the sim's world.gameTime counter advances at 10 tps, so
	// wall-clock day length is 1.5× upstream; per-tick behavior is identical.
	const scheduleMask = (t) => {
		const u = (t - 2250) >>> 0; // time - hour_size/2 (ieDword wrap)
		const sec = Math.floor(u / 15) % 7200; // GetHour's (t/15) % day_sec
		return 1 << Math.floor(sec / 300); // 1 << GetHour(t)
	};
	// Time(I:hour) (Triggers.cpp:3262-3270): hour out of 0..23 → never;
	// hour 0 is the *end-of-day* alias for 24, hence `1 << (h-1)`.
	registerTrigger(registry, "Time", ({ trigger, world }) => {
		const h = trigger.int0;
		if (h < 0 || h > 23) return 0;
		const hour = h === 0 ? 24 : h;
		return scheduleMask(world.gameTime ?? 0) & (1 << (hour - 1)) ? 1 : 0;
	});
	// TimeGT(I:hour) (Triggers.cpp:3272-3278): "from hour h onward" —
	// valid h 0..22, mask of bits h..23; TimeLT (Triggers.cpp:3280-3288):
	// "before hour h" — valid h 1..23, mask of bits 0..h−2 (the hours before
	// h) | (1 << 23) — upstream ORs the end-of-day bit in unconditionally,
	// so the degenerate TimeLT(1) only holds in the hour-24 window.
	registerTrigger(registry, "TimeGT", ({ trigger, world }) => {
		const h = trigger.int0;
		if (h < 0 || h > 22) return 0;
		return scheduleMask(world.gameTime ?? 0) & ((0xffffff << h) & 0x7fffff) ? 1 : 0;
	});
	registerTrigger(registry, "TimeLT", ({ trigger, world }) => {
		const h = trigger.int0;
		if (h < 1 || h > 23) return 0;
		return scheduleMask(world.gameTime ?? 0) & ((0xffffff >>> (25 - h)) | (1 << 23)) ? 1 : 0;
	});
	return registry;
}
