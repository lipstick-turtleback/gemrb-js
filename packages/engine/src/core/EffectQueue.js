// GemRB port metadata (generated)
// Upstream: core/EffectQueue.cpp core/EffectQueue.h
// Purpose: Effect dispatch, durations, resistance, and application order.
// Readiness: 99% (partial)
// Priority: wave 1; target packages/engine/src/core/OpcodeRegistry.js
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/EffectQueue.h + the queue-management/query
// slice of EffectQueue.cpp (round 325, wave 3).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// EffectQueue holds the spell effects on one Actor. This slice ports the
// container + the timing classification tables + the query family (HasOpcode/
// HasEffectWithParam/CountEffects) + removal/cleanup. The opcode-dispatch
// ApplyEffect/AddEffect(self,pretarget,dest) (the resistance/level/bounce gates
// + handler dispatch) is the behavioral heart and lands in the next slice;
// applyAllEffects takes an injected applyEffect + opcode-flags resolver here.
//
// The MATCH_* macros become predicate helpers. DelayType/IsRemovable/NeedPrepare/
// IsEquipped take ieWord upstream; only IsLive/TriggeredEffect truncate to ieByte.

import {
	createEffect,
	Effect,
	FX_DURATION,
	FX_RESIST,
	FX_TARGET,
	MAX_TIMING_MODE,
} from "@gemrb-js/formats/core/Effect.js";
import { setEffectQueueFactory } from "@gemrb-js/formats/core/EffectQueueFactory.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { DiffMode, ieStrRef, resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log, error as logError } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { DAMAGE } from "../includes/damages.js";
import { Feat } from "../includes/ie_feats.js";
import { OpcodeParams } from "../includes/opcode_params.js";
import { OV } from "../includes/overlays.js";
import { HCStrings } from "../includes/strrefs.js";
import { eaRelation, withinRange } from "./Core.js";
import { GUIColors } from "./DisplayMessage.js";
import { diffCore } from "./GameScript/GSUtils.js";
import { idAllegiance } from "./GameScript/StatTriggerLinks.js";
import { getTokenDictionary } from "./Interface.js"; // core->GetTokenDictionary (Interface.cpp:2021–2024)
import { DamageFlags, MOD_TYPE } from "./Scriptable/Actor.js";
import { memoSvc } from "./ServiceCache.js";
import { eyeStops, forgetEyes } from "./SevenEyes.js";

// Unported-opcode reports are tracked per queue instance (`_unportedOpcodes`, see
// applyEffect). A module-level Set survived engine rebuilds, so a second boot's first
// unported-opcode hit was silently swallowed (w9-EFFECTS-5).

// STITypes (EffectQueue.h:155–183) — spell-prot IDS targeting rows.
const STI = Object.freeze({
	SOURCE_TARGET: 0x100,
	SOURCE_NOT_TARGET: 0x101,
	CIRCLESIZE: 0x102,
	TWO_ROWS: 0x103,
	NOT_TWO_ROWS: 0x104,
	MORAL_ALIGNMENT: 0x105,
	AREATYPE: 0x106,
	DAYTIME: 0x107,
	EA_RELATION: 0x108,
	EVASION: 0x109,
	EA: 0x10a,
	GENERAL: 0x10b,
	RACE: 0x10c,
	CLASS: 0x10d,
	SPECIFIC: 0x10e,
	GENDER: 0x10f,
	WATERY: 0x110,
	STATE: 0x111,
	SPELLSTATE: 0x112,
	ALLIES: 0x113,
	ENEMIES: 0x114,
	SUMMONED_NUM: 0x115,
	CHAPTER_CHECK: 0x116,
	INVALID: 0xffff,
});

const IE_STATE_ID = IE.IE_STATE_ID;
const IE_EA = IE.IE_EA;
const IE_SPECIFIC = IE.IE_SPECIFIC;
const IE_RESISTMAGIC = IE.IE_RESISTMAGIC;
const DAMAGE_ELECTRICITY = DAMAGE.DAMAGE_ELECTRICITY;
const DAMAGE_FIRE = DAMAGE.DAMAGE_FIRE;

/** ids_stats (EffectQueue.cpp:1890) — BonusAgainstCreature ids → stat index. */
const IDS_STATS = [
	IE.IE_FACTION,
	IE.IE_TEAM,
	IE.IE_EA,
	IE.IE_GENERAL,
	IE.IE_RACE,
	IE.IE_CLASS,
	IE.IE_SPECIFIC,
	IE.IE_SEX,
	IE.IE_ALIGNMENT,
];

// --- the FX_* result defines (EffectQueue.h:31–40) ---
export const FX_RESULT = Object.freeze({
	ABORT: 0, // stop adding any other effect
	APPLIED: 1, // always sticks around (permanent/duration)
	PERMANENT: 2, // doesn't stick as permanent; modifies a base stat
	NOT_APPLIED: 3, // never sticks (instant effects like damage)
	INSERT: 4, // insert instead of push back
});

// --- remove-level flags (EffectQueue.h:45–48) ---
export const RL = Object.freeze({
	DISPELLABLE: 1,
	MATCHSCHOOL: 2,
	MATCHSECTYPE: 4,
	REMOVEFIRST: 8,
});

// --- bouncing immunities (EffectQueue.h:51–62) ---
export const BNC = Object.freeze({
	PROJECTILE: 1,
	OPCODE: 2,
	LEVEL: 4,
	SCHOOL: 8,
	SECTYPE: 0x10,
	RESOURCE: 0x20,
	PROJECTILE_DEC: 0x100,
	OPCODE_DEC: 0x200,
	LEVEL_DEC: 0x400,
	SCHOOL_DEC: 0x800,
	SECTYPE_DEC: 0x1000,
	RESOURCE_DEC: 0x2000,
});

// --- normal immunities (EffectQueue.h:65–77) ---
export const IMM = Object.freeze({
	PROJECTILE: 1,
	OPCODE: 2,
	LEVEL: 4,
	SCHOOL: 8,
	SECTYPE: 16,
	RESOURCE: 32,
	PROJECTILE_DEC: 0x100,
	OPCODE_DEC: 0x200,
	LEVEL_DEC: 0x400,
	SCHOOL_DEC: 0x800,
	SECTYPE_DEC: 0x1000,
	RESOURCE_DEC: 0x2000,
	GUARDIAN: 0x80000000,
});

export const MAX_EFFECTS = 512;

/** EffectFlags (EffectQueue.h:145–154). */
export const EFFECT_FLAGS = Object.freeze({
	NORMAL: 0,
	DICED: 1,
	NO_LEVEL_CHECK: 2,
	NO_ACTOR: 4,
	REINIT_ON_LOAD: 8,
	PRESET_TARGET: 16,
	SPECIAL_UNDO: 32,
	TAMING: 64,
});

// --- timing classification (EffectQueue.cpp:267–305) — tables verified, unit-tested (r1597-formation-timing-tables.test.js) ---
export const TimingType = Object.freeze({ Invalid: -1, Permanent: 0, Delayed: 1, Duration: 2 });

// MAX_TIMING_MODE (Effect.h:45) lives in Effect.js.

// --- stat-modification macros (EffectQueue.h:84–112), the one home every opcode plugin
// imports. STAT_GET reads the live Modified value; *_MUL use integer percent. ---
export const STAT_GET = (target, stat) => target.getStat(stat);
export const STAT_ADD = (target, stat, mod) => target.setStat(stat, target.getStat(stat) + mod, 0);
export const STAT_SUB = (target, stat, mod) => target.setStat(stat, target.getStat(stat) - mod, 0);
export const STAT_BIT_OR = (target, stat, mod) =>
	target.setStat(stat, target.getStat(stat) | mod, 0);
export const STAT_SET = (target, stat, mod) => target.setStat(stat, mod, 0);
export const STAT_SET_PCF = (target, stat, mod) => target.setStat(stat, mod, 1);
export const STAT_BIT_OR_PCF = (target, stat, mod) => target.newStat(stat, mod, MOD_TYPE.BITOR);
export const STAT_MUL = (target, stat, mod) =>
	// EffectQueue.h:94 — ieDword*int wraps mod 2^32 BEFORE the unsigned /100
	target.setStat(stat, Math.trunc(((target.getStat(stat) * mod) >>> 0) / 100), 0);
export const STAT_MOD = (target, stat, fx) => target.newStat(stat, fx.Parameter1, fx.Parameter2);
export const BASE_SET = (target, stat, mod) => target.setBase(stat, mod);
export const BASE_ADD = (target, stat, mod) => target.setBase(stat, target.getBase(stat) + mod);
export const BASE_SUB = (target, stat, mod) => target.setBase(stat, target.getBase(stat) - mod);
export const BASE_MUL = (target, stat, mod) =>
	// EffectQueue.h:107 — ieDword*int wraps mod 2^32 BEFORE the unsigned /100
	target.setBase(stat, Math.trunc(((target.getBase(stat) * mod) >>> 0) / 100));
export const BASE_MOD = (target, stat, fx) => target.newBase(stat, fx.Parameter1, fx.Parameter2);
const fx_prepared = [
	TimingType.Duration,
	TimingType.Permanent,
	TimingType.Permanent, // 0-2
	TimingType.Delayed,
	TimingType.Delayed,
	TimingType.Delayed,
	TimingType.Delayed,
	TimingType.Delayed, // 3-7
	TimingType.Permanent,
	TimingType.Permanent,
	TimingType.Duration,
	TimingType.Permanent, // 8-11
];
const fx_removable = [true, true, false, true, true, false, true, true, false, false, true, true];
const fx_live = [true, true, true, false, false, false, false, false, true, true, true, false];
const fx_triggered = [
	FX_DURATION.JUST_EXPIRED,
	FX_DURATION.INSTANT_PERMANENT, // 0,1
	FX_DURATION.INSTANT_WHILE_EQUIPPED,
	FX_DURATION.INSTANT_LIMITED, // 2,3
	FX_DURATION.INSTANT_PERMANENT,
	FX_DURATION.PERMANENT_UNSAVED, // 4,5
	FX_DURATION.INSTANT_LIMITED,
	FX_DURATION.JUST_EXPIRED,
	FX_DURATION.PERMANENT_UNSAVED, // 6,7,8
	FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
	FX_DURATION.JUST_EXPIRED, // 9,10
	FX_DURATION.JUST_EXPIRED, // 11
];
const fx_relative = [true, false, false, true, true, true, false, false, false, false, true, false];
const fx_equipped = [
	false,
	false,
	true,
	false,
	false,
	true,
	false,
	false,
	true,
	false,
	false,
	false,
];

/** DelayType (EffectQueue.cpp:278–285). */
export function delayType(timingmode) {
	if (timingmode >= MAX_TIMING_MODE) return TimingType.Invalid;
	return fx_prepared[timingmode];
}
/** IsRemovable (EffectQueue.cpp:287–294). */
export function isRemovable(timingmode) {
	if (timingmode >= MAX_TIMING_MODE) return true;
	return fx_removable[timingmode];
}
/** IsLive (EffectQueue.cpp:1303–1307) — the fx_live row, masked to ieByte (line 21). */
export function isLive(timingmode) {
	const t = timingmode & 0xff;
	if (t >= MAX_TIMING_MODE) return false;
	return fx_live[t];
}
/** TriggeredEffect (EffectQueue.cpp:301–305) — the fx_triggered row, masked to ieByte. */
export function triggeredEffect(timingmode) {
	const t = timingmode & 0xff;
	if (t >= MAX_TIMING_MODE) return false;
	return fx_triggered[t];
}
/** NeedPrepare (EffectQueue.cpp:261–267). */
export function needPrepare(timingmode) {
	if (timingmode >= MAX_TIMING_MODE) return false;
	return fx_relative[timingmode];
}
/** IsEquipped (EffectQueue.cpp:253–259). */
export function isEquipped(timingmode) {
	if (timingmode >= MAX_TIMING_MODE) return false;
	return fx_equipped[timingmode];
}

/**
 * match_ids (EffectQueue.cpp:180–240) — the IDS targeting matcher used by
 * projectiles and hold/charm/sleep/kill etc. `table` selects the .ids category,
 * `value` the required value (0 = always match): EA through
 * GameScript::ID_Allegiance, CLASS through the active class, the class mask
 * through Actor::GetClassMask, ALIGNMENT by law/chaos and good/evil nibbles.
 * Verified. (A trailing ctx argument from older callers is ignored.)
 */
export function matchIds(target, table, value) {
	if (value === 0) return true;
	let stat;
	switch (table) {
		case 0:
			stat = IE.IE_FACTION;
			break;
		case 1:
			stat = IE.IE_TEAM;
			break;
		case 2: // EA
			return idAllegiance(target, value);
		case 3: // GENERAL
			// this is a hack to support dead only projectiles in PST
			if (value === IE.GEN_DEAD && target.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return true;
			stat = IE.IE_GENERAL;
			break;
		case 4: // RACE
			stat = IE.IE_RACE;
			break;
		case 5: // CLASS
			stat = IE.IE_CLASS;
			break;
		case 6: // SPECIFIC
			stat = IE.IE_SPECIFIC;
			break;
		case 7: // GENDER
			stat = IE.IE_SEX;
			break;
		case 8: {
			// ALIGNMENT
			const s = target.getStat(IE.IE_ALIGNMENT);
			let a = value & 15;
			if (a && a !== (s & 15)) return false;
			a = value & 0xf0;
			if (a && a !== (s & 0xf0)) return false;
			return true;
		}
		case 9:
			return Boolean(value & target.getClassMask());
		default:
			return false;
	}
	if (stat === IE.IE_CLASS) return target.getActiveClass() === value;
	return target.getStat(stat) === value;
}

/** EffectQueue (EffectQueue.h:228). */
// static EffectQueue::CreateEffect(opcode, …) lives in Effect.js (import-cycle note there).
export { createEffect };

export class EffectQueue {
	constructor(services = {}) {
		this.effects = [];
		this.Owner = null;
		this.services = services;
	}

	svc() {
		return memoSvc(this, "_svcQ", null, () => ({
			resolveEffect: (ref) => (typeof ref === "number" ? ref : ref.opcode),
			getGameTime: () => 0,
			defaultTicksPerSec: 15,
			opcodeFlags: () => 0,
			getOpcodeDesc: () => null, // { flags, fn, strref } | null
			attackedBy: () => {},
			// displaymsg->DisplayStringName(ieStrRef, color, speaker, flags) (DisplayMessage.cpp:343–348)
			displayStringName: (ref, _color, _speaker, _flags) =>
				Log(
					LogLevel.WARNING,
					"EffectQueue",
					"Cannot display effect text {}: service unavailable",
					ref,
				),
			// displaymsg->DisplayConstantStringName(ref, color, speaker) (DisplayMessage.cpp:302–316)
			displayConstantStringName: (ref, _color, _actor) =>
				Log(LogLevel.WARNING, "EffectQueue", "Cannot display message {}: service unavailable", ref),
			hasOpcodeWithSource: () => false,
			hasEffectWithParamPair: () => null,
			pstflags: false,
			applyEffect: () => FX_RESULT.APPLIED,
			getSpell: () => null, // gameData.getSpell (RemoveAllEffects by source)
			freeSpell: () => {},
			roll: (dice, _sides, adj) => (adj | 0) + dice, // resistance pipeline dice
			hasFeature: () => false,
			checkMagicResistance: (target, fx, caster) => this.checkMagicResistance(target, fx, caster),
			checkSaves: (target, fx) => this.checkSaves(target, fx),
			// gamedata->LoadTable / displaymsg->DisplayRollStringName (EffectQueue.cpp:1682–1694).
			// A harness that supplies neither is named instead of silently losing the line.
			loadTable: (ref) => {
				Log(LogLevel.WARNING, "EffectQueue", "LoadTable({}): no table service supplied", ref);
				return null;
			},
			displayRollStringName: (ref) =>
				Log(LogLevel.WARNING, "EffectQueue", "Cannot display message {}: service unavailable", ref),
			getCasterObject: () => null, // game->GetActorByGlobalID(fx.CasterID)
			getActors: () => [], // area actor enumeration (party=true → all incl. party; false → non-party)
			getParty: () => [], // game->GetPC list (FX_TARGET_PARTY)
			...this.services,
		}));
	}

	setOwner(act) {
		this.Owner = act;
	}
	getOwner() {
		return this.Owner;
	}
	getEffectsCount() {
		return this.effects.length;
	}
	/** operator bool — non-empty. */
	hasEffects() {
		return this.effects.length > 0;
	}

	/**
	 * AddEffect(fx, insert) (EffectQueue.cpp:407–415). Upstream takes a
	 * `std::unique_ptr<Effect>` and copies it into the deque, so the queue owns its
	 * effects; the port stores the caller's object, and the queue mutates timing and
	 * duration in place during ApplyEffect — which reached straight back into the
	 * caller's Effect. When that caller is a cached spell's or item's effect list
	 * (Spell/Item `effects`, shared by every cast of the resource), one cast rewrote
	 * the resource for the next. Copy on store, as upstream does (r1505).
	 */
	addEffect(fx, insert = false) {
		// Port guard (rule 12): only an Effect knows how to copy itself. A duck-typed
		// stand-in (host/test seam) is stored as given, logged rather than thrown.
		let owned = fx;
		if (typeof fx?.clone === "function") {
			owned = fx.clone();
		} else {
			Log(
				LogLevel.WARNING,
				"EffectQueue",
				`AddEffect: opcode ${fx?.Opcode} is not an Effect; storing it by reference`,
			);
		}
		if (insert) this.effects.unshift(owned);
		else this.effects.push(owned);
	}

	/**
	 * Port-only (owner directive 2026-12-16, SL39-F1). The oracle has no way to tell an
	 * effect restored from a saved actor from one applied by the running game, so
	 * `Inventory::AddSlotEffects` (Inventory.cpp:171–205) re-applies an equipping block
	 * the save already carries — a save/load cycle grows the queue every time (round-39
	 * measurement: AR0602's Smoke Mephit 15 → 22 → 29 effects, +1 848 B per load). The
	 * importers register restored effects here so `Inventory.addSlotEffects` can claim
	 * them; the marker lives on the stored entry only and is deliberately **not** copied
	 * by `Effect.clone()`, so an effect that is later applied to another actor starts
	 * unmarked.
	 */
	addSavedEffect(fx) {
		this.addEffect(fx);
		const stored = this.effects[this.effects.length - 1];
		if (stored) stored._fromSave = true;
		else Log(LogLevel.ERROR, "EffectQueue", `AddSavedEffect: opcode ${fx?.Opcode} was not stored`);
	}

	/**
	 * Port-only (owner directive 2026-12-16, SL39-F1): drop from an incoming equipping block
	 * the effects this queue already holds from a save, and consume those markers.
	 *
	 * Upstream re-applies each equipped item's block whenever an actor gets its first area
	 * (`Actor::SetMap`, Actor.cpp:5138–5172 → `Inventory::EquipItem`/`SetEquippedSlot` →
	 * `Inventory::AddSlotEffects`, Inventory.cpp:171–205 → `Item::GetEffectBlock`,
	 * Item.cpp:42–118), on top of the block a restored CRE already carries, so every save/load
	 * cycle appended another copy (round-39 measurement: AR0602's Smoke Mephit held 15 effects
	 * on a fresh load, 22 after one cycle, 29 after two; `ar0602.are` grew +1 848 B each time).
	 * The claim only *suppresses* a re-application: live equipping never matches (its own
	 * copies are unmarked), so equipping two identical items still applies the block twice, and
	 * a re-equip after `Inventory::RemoveSlotEffects` has nothing left to match.
	 *
	 * `Item::GetEffectBlock` applies TARGET_SELF features straight into the actor's queue
	 * (`applyEffectQueue(selfqueue, self, self)`, Item.cpp:112–114) — what the retail items use —
	 * so both that site and `Inventory.addSlotEffects`' returned queue go through this one law.
	 *
	 * Matching is per `Effect.savedSignature` and **counted**, not paired: handlers rewrite
	 * `Parameter2`…`Parameter6` while applying (e.g. FXOpcodes.cpp:7364–7370), so the queue's
	 * copy and the item's fresh copy differ there. Copies of a signature are interchangeable,
	 * so `min(block count, saved count)` claims; a block effect whose family the queue does not
	 * hold still applies. Returns the effects to apply — the caller's list when nothing matched.
	 */
	claimSavedEffects(incoming) {
		const marked = this.effects?.filter((fx) => fx._fromSave);
		if (!marked?.length || !incoming?.length) return incoming;
		const pool = new Map();
		for (const fx of marked) {
			const key = Effect.savedSignature(fx);
			const list = pool.get(key);
			if (list) list.push(fx);
			else pool.set(key, [fx]);
		}
		const claimed = [];
		const kept = [];
		for (const fx of incoming) {
			const twin = pool.get(Effect.savedSignature(fx))?.shift();
			if (twin) claimed.push(twin);
			else kept.push(fx);
		}
		if (!claimed.length) return incoming;
		for (const twin of claimed) twin._fromSave = false;
		Log(
			LogLevel.DEBUG,
			"EffectQueue",
			`ClaimSavedEffects: the restored queue already carried ${claimed.length} of ` +
				`${incoming.length} equipping effects; re-applied ${kept.length} (SL39-F1 port deviation)`,
		);
		return kept;
	}

	/**
	 * Port deviation (rule 25; WORN-TWICE-1): run `equip`, which applies the block of the
	 * item `ref` worn in `slot` again, so that it adds only what this queue does not hold.
	 *
	 * `Actor::SetMap`'s first-area pass (Actor.cpp:5133–5171) means to *delay* the equipping
	 * effects until the actor has an area, but `Inventory::AddSlotItem` (Inventory.cpp:630)
	 * and GemRB.CreateItem (GUIScript.cpp:9766) have applied them already, so an actor that
	 * got its gear before its first area kept every worn item twice. The claim is SL39-F1's;
	 * marks nothing consumed are taken back, so later live equipping never matches.
	 */
	withoutRepeats(slot, ref, equip) {
		const marked = this.effects.filter(
			(fx) => !fx._fromSave && fx.InventorySlot === slot && resRefEquals(fx.SourceRef, ref),
		);
		for (const fx of marked) fx._fromSave = true;
		try {
			return equip();
		} finally {
			for (const fx of marked) fx._fromSave = false;
		}
	}

	/**
	 * `EffectQueue(fxqueue)`, the copy `Actor::CopySelf` hands to `AddEffects`
	 * (Actor.cpp:10791): the source keeps its owner. What `holder` — the new actor, already
	 * wearing the copied items — holds by itself is left out (port deviation, WORN-TWICE-1).
	 */
	copyFor(holder) {
		const copy = new EffectQueue(this.services);
		const worn = new EffectQueue(this.services);
		for (const fx of holder?.effects ?? []) worn.addSavedEffect(fx);
		for (const fx of worn.claimSavedEffects(this.effects)) copy.addEffect(fx);
		return copy;
	}

	/** RemoveEffect (EffectQueue.cpp:418–430) — content match. */
	removeEffect(fx) {
		for (let i = 0; i < this.effects.length; i++) {
			if (fx.equals(this.effects[i])) {
				this.effects.splice(i, 1);
				return true;
			}
		}
		return false;
	}

	/** CreateEffect's EffectRef& overload (EffectQueue.cpp:356–363): resolve the ref
	 * first (unresolvable → null), then the static opcode overload. */
	createEffect(opcode, param1, param2, timing) {
		let op = opcode;
		// A name string is the EffectRef overload too (as in createEffectCopy): only the
		// ieDword overload takes a number. r1708: PSTOpcodes passes names ("Curse").
		if (typeof op === "string" || (op !== null && typeof op === "object")) {
			op = this.svc().resolveEffect(op);
			if (op < 0) return null;
		}
		return createEffect(op, param1, param2, timing);
	}

	/** CreateEffectCopy (EffectQueue.cpp:369–379,381–388) — the second span is the
	 * EffectRef overload. */
	createEffectCopy(oldfx, opcode, param1, param2) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op === 0xffffffff || op < 0) return null;
		const fx = oldfx.clone();
		fx.Opcode = op;
		fx.Parameter1 = param1;
		fx.Parameter2 = param2;
		return fx;
	}

	/** ModifyAllEffectSources (EffectQueue.cpp:349–354) — verified, unit-tested (r1608-effectqueue-queries.test.js). */
	modifyAllEffectSources(source) {
		for (const fx of this.effects) fx.Source = new Point(source.x, source.y);
	}

	// --- query family (MATCH_OPCODE + MATCH_LIVE_FX [+ params]) ---

	/** HasOpcode (EffectQueue.cpp:1734–1743,1754–1763) — the const and non-const twins are
	 * the same scan; JS has no const overload, so one body serves both. */
	hasOpcode(opcode) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			return fx;
		}
		return null;
	}

	/** HasEffect (EffectQueue.cpp:1745–1752,1765–1772) — EffectRef or opcode (const and
	 * non-const twins share this body). */
	hasEffect(ref) {
		const opcode = this.svc().resolveEffect(ref);
		if (opcode < 0) return null;
		return this.hasOpcode(opcode);
	}

	/** HasOpcodeWithParam (EffectQueue.cpp:1775–1785). */
	hasOpcodeWithParam(opcode, param2) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx.Parameter2 !== param2) continue;
			return fx;
		}
		return null;
	}

	/** HasEffectWithParam (EffectQueue.cpp:1787–1794) — resolve the ref, then
	 * hasOpcodeWithParam (delegation upstream does too). */
	hasEffectWithParam(ref, param2) {
		const opcode = this.svc().resolveEffect(ref);
		if (opcode < 0) return null;
		return this.hasOpcodeWithParam(opcode, param2);
	}

	/** HasOpcodeWithParamPair (EffectQueue.cpp:1799–1813) — param1 0 wildcard. */
	hasOpcodeWithParamPair(opcode, param1, param2) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx.Parameter2 !== param2) continue;
			if (param1 && fx.Parameter1 !== param1) continue;
			return fx;
		}
		return null;
	}

	/** HasEffectWithParamPair (EffectQueue.cpp:1816–1823). */
	hasEffectWithParamPair(effectReference, param1, param2) {
		const opcode = this.svc().resolveEffect(effectReference);
		if (opcode < 0) return null;
		return this.hasOpcodeWithParamPair(opcode, param1, param2);
	}

	/** HasEffectWithResource (EffectQueue.cpp:2084). */
	/** HasOpcodeWithResource (EffectQueue.cpp:2072–2082) — verified, unit-tested (r1608-effectqueue-queries.test.js). */
	hasOpcodeWithResource(opcode, resource) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (!resRefEquals(fx.Resource, resource)) continue;
			return fx;
		}
		return null;
	}

	/** HasEffectWithResource (EffectQueue.cpp:2084–2088). */
	hasEffectWithResource(ref, resource) {
		return this.hasOpcodeWithResource(this.svc().resolveEffect(ref), resource);
	}

	/** HasEffectWithPower (EffectQueue.cpp:2091–2095). */
	hasEffectWithPower(ref, power) {
		return this.hasOpcodeWithPower(this.svc().resolveEffect(ref), power);
	}

	/** HasOpcodeWithPower (EffectQueue.cpp:2097–2107) — matches >= power. */
	hasOpcodeWithPower(opcode, power) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx.Power < power) continue; // NOTE: greater-or-equal
			return fx;
		}
		return null;
	}

	/** HasSource (EffectQueue.cpp:2111–2121). */
	hasSource(removed) {
		for (const fx of this.effects) {
			if (!isLive(fx.TimingMode)) continue;
			// ResRef != is case-insensitive (ie_types.h:104)
			if (!resRefEquals(removed, fx.SourceRef)) continue;
			return fx;
		}
		return null;
	}

	/** HasOpcodeWithSource (EffectQueue.cpp:2125–2140). */
	hasOpcodeWithSource(opcode, removed, sourceFx = null) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (!resRefEquals(removed, fx.SourceRef)) continue;
			if (sourceFx && sourceFx === fx) continue;
			return fx;
		}
		return null;
	}

	/** HasEffectWithSource (EffectQueue.cpp:2142–2146). */
	hasEffectWithSource(ref, resource) {
		return this.hasOpcodeWithSource(this.svc().resolveEffect(ref), resource);
	}

	/** HasHostileEffects (EffectQueue.cpp:2343–2355). */
	hasHostileEffects() {
		for (const fx of this.effects) {
			if (fx.SourceFlags & 0x400) return true; // SF_HOSTILE
		}
		return false;
	}

	/** HasAnyDispellableEffect (EffectQueue.cpp:2148–2156). */
	hasAnyDispellableEffect() {
		for (const fx of this.effects) {
			if (fx.Resistance & 1) return true; // FX_CAN_DISPEL
		}
		return false;
	}

	/** CreateUnsummonEffect (EffectQueue.cpp:390–405). */
	createUnsummonEffect(fx) {
		if ((fx.TimingMode & 0xff) !== FX_DURATION.INSTANT_LIMITED) return null;
		const newfx = this.createEffectCopy(
			fx,
			this.svc().resolveEffect({ name: "UnsummonCreature", opcode: -1 }),
			0,
			0,
		);
		newfx.TimingMode = FX_DURATION.DELAY_PERMANENT;
		newfx.Target = 2; // FX_TARGET_PRESET
		newfx.Resource = !newfx.Resource3 ? "SPGFLSH1" : newfx.Resource3;
		if (fx.TimingMode === FX_DURATION.ABSOLUTE) {
			// unprepare duration (EffectQueue.cpp:400–403): Duration and GameTime are
			// ieDword — the subtraction wraps unsigned, then C++ unsigned division truncs
			const s = this.svc();
			const elapsed = (newfx.Duration - (s.getGameTime?.() ?? 0)) >>> 0;
			newfx.Duration = Math.trunc(elapsed / (s.defaultTicksPerSec ?? 15)); // a number (svc field), not a function
		}
		return newfx;
	}

	/** RollDispelChance (EffectQueue.cpp:1716–1732) — 50% base, +5%/-10% per level. */
	rollDispelChance(casterLevel, level) {
		const diff = (level - casterLevel) | 0; // EffectQueue.cpp:1720 — signed level difference
		const threshold = (50 + Math.imul(diff, diff > 0 ? 5 : 10)) | 0;
		const roll = this.svc().roll(1, 100, 0);
		if (roll === 1) return false; // always at least 1% failure
		if (roll === 100 || roll < threshold) return true;
		return false;
	}

	/** DispelEffects (EffectQueue.cpp:1700–1714). */
	dispelEffects(dispeller, level) {
		for (const fx of this.effects) {
			if (fx === dispeller) continue;
			if (!(fx.Resistance & FX_RESIST.CAN_DISPEL)) continue;
			if (!this.rollDispelChance(fx.CasterLevel, level)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** AffectAllInRange (EffectQueue.cpp:2310–2341) — area effect application. */
	affectAllInRange(map, pos, idstype, idsvalue, range, except) {
		let cnt = map.getActorCount(true);
		while (cnt--) {
			const actor = map.getActor(cnt, true);
			if (except === actor) continue;
			if (!withinRange(actor, pos, range)) continue;
			if (!matchIds(actor, idstype, idsvalue)) continue;
			if (!map.isVisibleLOS(actor.SMPos, pos)) continue;
			this.addAllEffects(actor, actor.Pos);
		}
	}

	/** GetSavedEffectsCount (EffectQueue.cpp:2257–2272). */
	getSavedEffectsCount() {
		const gameTime = this.svc().getGameTime();
		const resolve = (ref) => this.svc().resolveEffect(ref);
		let cnt = 0;
		for (const fx of this.effects) if (fx.persistent(gameTime, resolve)) cnt++;
		return cnt;
	}

	/** GetNextSavedEffect (EffectQueue.cpp:2189–2212) — iterator-style scan. */
	getNextSavedEffect(startIndex = 0) {
		const gameTime = this.svc().getGameTime();
		const resolve = (ref) => this.svc().resolveEffect(ref);
		for (let i = startIndex; i < this.effects.length; i++) {
			if (this.effects[i].persistent(gameTime, resolve))
				return { effect: this.effects[i], next: i + 1 };
		}
		return null;
	}

	/** GetEffectOrder (EffectQueue.cpp:2232–2244) — 1-based position of fx2. */
	getEffectOrder(ref, fx2) {
		let cnt = 1;
		const opcode = this.svc().resolveEffect(ref);
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx === fx2) break;
			cnt++;
		}
		return cnt;
	}

	/** DecreaseParam1OfEffect (EffectQueue.cpp:1826–1851). */
	decreaseParam1OfEffect(opcode, amount) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return false;
		const spent = amount >>> 0;
		let found = false;
		for (const fx of this.effects) {
			if (fx.Opcode !== op) continue;
			if (!isLive(fx.TimingMode)) continue;
			const available = fx.Parameter1 >>> 0;
			if (!available) continue;
			fx.Parameter1 = Math.max(0, available - spent);
			found = true;
		}
		return found;
	}

	/** DecreaseParam3OfEffect (EffectQueue.cpp:1855–1888) — damage left after absorption. */
	decreaseParam3OfEffect(effectReference, amount, param2) {
		const opcode =
			typeof effectReference === "number"
				? effectReference
				: this.svc().resolveEffect(effectReference);
		let remaining = amount >>> 0;
		if (opcode < 0) return remaining | 0;
		for (const fx of this.effects) {
			// `fx->Parameter2 != param2` compares ieDwords (EffectQueue.cpp:1853–1886): the PRST
			// armour block passes -1, which is 0xffffffff in the stored field.
			if (fx.Opcode !== opcode || !isLive(fx.TimingMode) || fx.Parameter2 >>> 0 !== param2 >>> 0)
				continue;
			const available = fx.Parameter3 >>> 0;
			const absorbed = Math.min(available, remaining);
			fx.Parameter3 = available - absorbed;
			remaining -= absorbed;
			if (fx.Parameter3 !== 0) return 0;
		}
		return remaining | 0;
	}

	/** CheckIWDTargeting (EffectQueue.cpp:2383–2473) — spell-prot IDS targeting. */
	checkIWDTargeting(owner, target, value, type, fx) {
		const s = this.svc();
		// gamedata->GetSpellProt (EffectQueue.cpp:2385). Without the splprot table every
		// STI entry silently returns false, i.e. the whole IWD/EE targeting-ids matcher is
		// dead — name it instead (rule 12). One line per queue instance: the miss is a
		// property of the service set, not of this effect, so the log is bounded (rule 21).
		if (typeof s.getSpellProt !== "function") {
			if (!this._noSpellProtLog) {
				this._noSpellProtLog = true;
				Log(
					LogLevel.ERROR,
					"EffectQueue",
					"CheckIWDTargeting: no GetSpellProt service supplied (see boot.js fxServices) — spell-prot target ids cannot match",
				);
			}
			return false;
		}
		const entry = s.getSpellProt(type);
		if (!entry) return false;
		const idx = entry.stat;
		let val = entry.value;
		const rel = entry.relation;
		if (idx === STI.INVALID) return false; // bad entry
		// IDS value 'anything' → the supplied value is in Parameter1.
		if (val === 0xffffffff) val = value;
		const STAT_GET = (s) => target.getStat(s);
		switch (idx) {
			case STI.EA_RELATION:
				return diffCore(eaRelation(owner, target), val, rel);
			case STI.ALLIES:
				return diffCore(eaRelation(owner, target), 0 /* EAR_FRIEND */, rel);
			case STI.ENEMIES:
				return diffCore(eaRelation(owner, target), 2 /* EAR_HOSTILE */, rel);
			case STI.DAYTIME: {
				const timeofday = this.svc().getHour?.(this.svc().getGameTime()) ?? 0;
				const limit = rel;
				// handle the clock jumping at midnight.
				if (val > limit) return timeofday >= val || timeofday <= limit;
				return timeofday >= val && timeofday <= limit;
			}
			case STI.AREATYPE: {
				const area = target.getCurrentArea();
				return area && diffCore(area.AreaType, val, rel);
			}
			case STI.MORAL_ALIGNMENT: {
				const ownerActor = owner?.getStat ? owner : null;
				if (ownerActor) {
					return diffCore(
						ownerActor.getStat(IE.IE_ALIGNMENT) & IE.AL_GE_MASK,
						STAT_GET(IE.IE_ALIGNMENT) & IE.AL_GE_MASK,
						rel,
					);
				}
				return diffCore(IE.AL_TRUE_NEUTRAL, STAT_GET(IE.IE_ALIGNMENT) & IE.AL_GE_MASK, rel);
			}
			case STI.TWO_ROWS:
				return (
					this.checkIWDTargeting(owner, target, value, rel, fx) ||
					this.checkIWDTargeting(owner, target, value, val, fx)
				);
			case STI.NOT_TWO_ROWS:
				return !(
					this.checkIWDTargeting(owner, target, value, rel, fx) ||
					this.checkIWDTargeting(owner, target, value, val, fx)
				);
			case STI.SOURCE_TARGET:
				return owner === target;
			case STI.SOURCE_NOT_TARGET:
				return owner !== target;
			case STI.CIRCLESIZE:
				return diffCore(target.getAnims?.()?.getCircleSize?.() ?? 0, val, rel);
			case STI.SPELLSTATE:
				if (rel === DiffMode.EQUALS) return target.hasSpellState(val);
				return !target.hasSpellState(val);
			case STI.SUMMONED_NUM: {
				const count = target.getCurrentArea()?.countSummons?.(GA.NO_DEAD, IE.SEX_SUMMON) ?? 0;
				return diffCore(count, val, rel);
			}
			case STI.CHAPTER_CHECK: {
				const chapter = this.svc().getGlobal?.("CHAPTER", 0) ?? 0;
				return diffCore(chapter, val, rel);
			}
			case STI.EVASION:
				if (this.svc().hasFeature?.(GFFlags.ENHANCED_EFFECTS)) {
					if ((target.getThiefLevel?.() ?? 0) < 2 && (target.getMonkLevel?.() ?? 0) < 1)
						return false;
					return target.getSavingThrow(4, 0, fx); // reflex
				}
				if ((target.getThiefLevel?.() ?? 0) < 7) return false;
				return target.getSavingThrow(1, 0, fx); // breath
			case STI.WATERY:
				if (rel === DiffMode.LESS_OR_EQUALS) {
					// hardcoded via animation id (sahuagin/water elementals/weirds).
					const animID = target.getSafeStat(IE.IE_ANIMATION_ID);
					let ret = !val;
					if ([0xf40b, 0xf41b, 0xe238, 0xe298, 0xe252].includes(animID)) ret = val;
					return ret;
				}
				// EE alignment check (upstream falls through to the stat arm).
				return this.iwdStatTarget(target, IE.IE_ALIGNMENT, val, rel);
			default:
				return this.iwdStatTarget(target, idx, val, rel);
		}
	}

	/** iwdStatTarget — the stat-row arm of CheckIWDTargeting (fake2real mapping
	 * with the subrace/alignment masks). */
	iwdStatTarget(target, idx, val, rel) {
		let statIdx = idx;
		if (statIdx >= STI.EA && statIdx <= STI.STATE) {
			const fake2real = [
				IE.IE_EA,
				IE.IE_GENERAL,
				IE.IE_RACE,
				IE.IE_CLASS,
				IE.IE_SPECIFIC,
				IE.IE_SEX,
				0,
				IE.IE_STATE_ID,
			];
			statIdx = fake2real[statIdx - STI.EA];
		}
		let stat = target.getStat(statIdx);
		if (statIdx === IE.IE_SUBRACE) {
			stat |= target.getStat(IE.IE_RACE) << 16;
		} else if (statIdx === IE.IE_ALIGNMENT) {
			let almask = 0;
			if (val & IE.AL_GE_MASK) almask |= IE.AL_GE_MASK;
			if (val & IE.AL_LC_MASK) almask |= IE.AL_LC_MASK;
			stat &= almask;
		}
		return diffCore(stat, val, rel);
	}

	/** HackColorEffects (EffectQueue.cpp:2176–2186) — off-hand gradient fixup. */
	hackColorEffects(owner, fx) {
		const inventory = owner.inventory ?? this.svc().inventory;
		if (fx.InventorySlot !== inventory?.getShieldSlot?.()) return;
		let gradienttype = fx.Parameter2 & 0xf0;
		if (gradienttype === 0x10) {
			gradienttype = 0x20; // off-hand
			fx.Parameter2 &= ~0xf0;
			fx.Parameter2 |= gradienttype;
		}
	}

	/** CountEffects (EffectQueue.cpp:326–335,2214–2230) — wildcard parameters and
	 * resource/source filters; the first span is the EffectRef overload. */
	countEffects(opcode, param1 = 0xffffffff, param2 = 0xffffffff, resource = "", source = "") {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return 0;
		// The C++ parameters are ieDword, so a caller's literal -1 arrives as 0xffffffff
		// ("any"). JS keeps -1 negative, which made every `CountEffects(ref, -1, -1)`
		// count zero (FX-16, r1806); the unsigned conversion happens at this boundary
		// exactly as the C++ call does.
		const p1 = param1 >>> 0;
		const p2 = param2 >>> 0;
		let cnt = 0;
		for (const fx of this.effects) {
			if (op !== 0xffffffff && fx.Opcode !== op) continue;
			if (p1 !== 0xffffffff && fx.Parameter1 !== p1) continue;
			if (p2 !== 0xffffffff && fx.Parameter2 !== p2) continue;
			if (resource !== "" && !resRefEquals(fx.Resource, resource)) continue;
			if (source !== "" && !resRefEquals(fx.SourceRef, source)) continue;
			cnt++;
		}
		return cnt;
	}

	// --- removal (mark JUST_EXPIRED; Cleanup sweeps) ---

	/** RemoveAllEffects (EffectQueue.cpp:1324–1332,1506–1513) — opcode/EffectRef. */
	removeAllEffects(opcode) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return;
		for (const fx of this.effects) {
			if (fx.Opcode !== op) continue;
			if (!isLive(fx.TimingMode)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/**
	 * RemoveAllEffects(resource) (EffectQueue.cpp:1424–1473) — expire all live
	 * effects from a source, then undo the source spell's INSTANT_PERMANENT
	 * SPECIAL_UNDO effects by applying the reverse (Parameter1 = ~Parameter1), so
	 * permanent stat mods from a removed clab are reverted (e.g. the Oozemaster
	 * druid kit's charisma degradation) — verified, unit-tested (effectqueue.test.js).
	 */
	removeAllEffectsBySource(removed) {
		for (const fx of this.effects) {
			if (!isLive(fx.TimingMode)) continue;
			if (!resRefEquals(removed, fx.SourceRef)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
		const ownerActor = this.Owner?.getStat ? this.Owner : null;
		if (!ownerActor) return;
		// we didn't catch effects that don't persist — they still need to be undone
		const svc = this.svc();
		const spell = svc.getSpell(removed, true);
		if (!spell) return; // can be hit until all the iwd2 clabs are implemented
		try {
			if (spell.ext_headers.length > 1) {
				Log(
					LogLevel.WARNING,
					"EffectQueue",
					"Spell {} has more than one extended header, removing only first!",
					removed,
				);
			}
			const sph = spell.getExtHeader(0);
			if (!sph) return; // some iwd2 clabs are only markers
			for (const origfx of sph.features) {
				if (origfx.TimingMode !== FX_DURATION.INSTANT_PERMANENT) continue;
				if (!(svc.opcodeFlags(origfx.Opcode) & EFFECT_FLAGS.SPECIAL_UNDO)) continue;
				// unapply by applying the reverse; don't alter the spell itself
				const fx = this.createEffectCopy(
					origfx,
					origfx.Opcode,
					origfx.Parameter1,
					origfx.Parameter2,
				);
				if (!fx) continue;
				fx.Parameter1 = (0xffffffff - fx.Parameter1) >>> 0; // over/underflow intentional
				Log(
					LogLevel.DEBUG,
					"EffectQueue",
					"Manually removing effect {} (from {})",
					fx.Opcode,
					removed,
				);
				this.applyEffect(ownerActor, fx, 1, 0);
			}
		} finally {
			// EffectQueue.cpp:1472. The port also releases the acquisition for a marker spell.
			svc.freeSpell(spell, removed, false);
		}
	}

	/**
	 * RemoveAllEffects(resource, timing) (EffectQueue.cpp:1476–1514) — by source
	 * resource; a sane timing matches as-is, otherwise timing-MAX is a mode
	 * (1 equipping-only, 2 timed-only, 0/other all).
	 */
	removeAllEffectsByResource(removed, timing) {
		for (const fx of this.effects) {
			if (timing < MAX_TIMING_MODE) {
				if (fx.TimingMode !== timing) continue;
			} else {
				const mode = timing - MAX_TIMING_MODE;
				if (mode === 1 && fx.TimingMode !== FX_DURATION.INSTANT_WHILE_EQUIPPED) continue;
				if (
					mode === 2 &&
					(fx.TimingMode === FX_DURATION.INSTANT_WHILE_EQUIPPED ||
						fx.TimingMode === FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES)
				)
					continue;
			}
			if (!resRefEquals(removed, fx.SourceRef)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** RemoveAllEffectsWithProjectile (EffectQueue.cpp:1414–1422). */
	removeAllEffectsWithProjectile(projectile) {
		for (const fx of this.effects) {
			if (fx.Projectile !== projectile) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** RemoveAllEffectsWithResource (EffectQueue.cpp:1516–1534). */
	removeAllEffectsWithResource(opcode, resource) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return;
		for (const fx of this.effects) {
			if (fx.Opcode !== op) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (!resRefEquals(fx.Resource, resource)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/**
	 * RemoveLevelEffects (EffectQueue.cpp:1658–1698) — dispel by power level with
	 * school/secondary-type matching, the dispellable filter, and the
	 * remove-first (one resource) mode. The mschool/msectype feedback rides a seam.
	 */
	removeLevelEffects(level, flags, match, target) {
		const svc = this.svc();
		const maxLevel = level >>> 0;
		const matchType = match >>> 0;
		let removed = "";
		for (const fx of this.effects) {
			if (fx.Power > maxLevel) continue;
			if (removed && !resRefEquals(removed, fx.SourceRef)) continue;
			if (flags & RL.MATCHSCHOOL && fx.PrimaryType !== matchType) continue;
			if (flags & RL.MATCHSECTYPE && fx.SecondaryType !== matchType) continue;
			// if dispellable was not set, or the effect is dispellable, remove it
			if (flags & RL.DISPELLABLE && !(fx.Resistance & FX_RESIST.CAN_DISPEL)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
			if (flags & RL.REMOVEFIRST) removed = fx.SourceRef;
			// provide feedback (EffectQueue.cpp:1682–1694): the spell-school / secondary
			// type table's first column is the removable-spell line, shown with
			// DisplayRollStringName(msg, WHITE, target). The port had invented a
			// `displayDispelFeedback` seam that nothing supplied, so the line was lost
			// (w9-EFFECTS-2).
			if (flags & RL.MATCHSCHOOL) {
				const schoolTable = svc.loadTable?.("mschool", true) ?? null;
				if (!schoolTable) continue;
				const msg = schoolTable.queryFieldAsStrRef(fx.PrimaryType, 0);
				svc.displayRollStringName?.(msg, GUIColors.WHITE, target);
			} else if (flags & RL.MATCHSECTYPE) {
				const secTable = svc.loadTable?.("msectype", true) ?? null;
				if (!secTable) continue;
				const msg = secTable.queryFieldAsStrRef(fx.SecondaryType, 0);
				svc.displayRollStringName?.(msg, GUIColors.WHITE, target);
			}
		}
	}

	/** RemoveAllEffectsWithParam (EffectQueue.cpp:1575–1601) — param1=false matches Parameter2. */
	removeAllEffectsWithParam(opcode, param, param1 = false) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return;
		for (const fx of this.effects) {
			if (fx.Opcode !== op) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (param1) {
				if (fx.Parameter1 !== param) continue;
			} else if (fx.Parameter2 !== param) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** RemoveAllEffectsWithParam1 (EffectQueue.cpp:1597–1601). */
	removeAllEffectsWithParam1(effectReference, param1) {
		this.removeAllEffectsWithParam(this.svc().resolveEffect(effectReference), param1, true);
	}

	/** RemoveAllEffectsWithParamAndResource (EffectQueue.cpp:1604–1622). */
	removeAllEffectsWithParamAndResource(opcode, param2, resource) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return;
		for (const fx of this.effects) {
			if (fx.Opcode !== op) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx.Parameter2 !== param2) continue;
			if (resource && !resRefEquals(fx.Resource, resource)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** RemoveEquippingEffects (EffectQueue.cpp:1399–1411). */
	removeEquippingEffects(slotCode) {
		let removed = false;
		for (const fx of this.effects) {
			if (!isEquipped(fx.TimingMode)) continue;
			if (slotCode !== 0xffffffff && fx.InventorySlot !== (slotCode | 0)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
			this.removeBonusMemorizations(fx);
			removed = true;
		}
		return removed;
	}

	/** RemoveExpiredEffects (EffectQueue.cpp:1626–1645). */
	removeExpiredEffects(futuretime) {
		const { getGameTime } = this.svc();
		const deadline = Math.min(0xffffffff, (getGameTime() >>> 0) + (futuretime >>> 0));
		for (const fx of this.effects) {
			if (delayType(fx.TimingMode) !== TimingType.Permanent && fx.Duration >>> 0 <= deadline) {
				fx.TimingMode = FX_DURATION.JUST_EXPIRED;
			}
		}
	}

	/** RemoveAllNonPermanentEffects (EffectQueue.cpp:1647–1656). */
	removeAllNonPermanentEffects() {
		for (const fx of this.effects) {
			if (isRemovable(fx.TimingMode)) fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** Cleanup (EffectQueue.cpp:446–456) — sweep JUST_EXPIRED tombstones. */
	cleanup() {
		const expired = this.effects.filter((fx) => fx.TimingMode === FX_DURATION.JUST_EXPIRED);
		if (!expired.length) return;
		if (this.Owner?.spellbook) forgetEyes(this.Owner, expired, this.svc()); // port addition (SEVENEYES-1)
		this.effects = this.effects.filter((fx) => fx.TimingMode !== FX_DURATION.JUST_EXPIRED);
	}

	/**
	 * ApplyEffect (EffectQueue.cpp:1130–1287) — the timing transition + opcode
	 * dispatch. CheckResistances/AttackedBy/DisplayString/the opcode handler are
	 * injected; the timing law (first-apply preparation, delayed trigger,
	 * duration expiry, result handling) is ported 1:1.
	 */
	applyEffect(target, fx, first_apply = 0, resistance = 1) {
		const s = this.svc();
		if (fx.TimingMode === FX_DURATION.JUST_EXPIRED) return FX_RESULT.NOT_APPLIED;
		if (fx.Opcode >= MAX_EFFECTS) {
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
			return FX_RESULT.NOT_APPLIED;
		}
		const GameTime = s.getGameTime();

		if (first_apply) {
			fx.FirstApply = 1;
			if (target) fx.setPosition(target.Pos);
			// gemrb stat-based chance: ProbabilityRangeMin==100 → read the stat
			const OwnerActor = this.Owner && this.Owner.Type === 0 ? this.Owner : null;
			if (fx.ProbabilityRangeMin === 100 && OwnerActor) {
				fx.ProbabilityRangeMin = 0;
				// EffectQueue.cpp:1154 — `static_cast<ieWord>(…)`: the stat is truncated to 16 bits.
				fx.ProbabilityRangeMax = OwnerActor.getSafeStat(fx.ProbabilityRangeMax) & 0xffff;
			}
			if (resistance) {
				const resisted = this.checkResistances(fx, target);
				if (resisted !== -1) {
					fx.TimingMode = FX_DURATION.JUST_EXPIRED;
					return resisted;
				}
			}
			// SF_HOSTILE (0x400) → AttackedBy
			if (fx.SourceFlags & 0x400) {
				if (target && target !== this.Owner && OwnerActor) s.attackedBy(target, OwnerActor);
			}
			if (needPrepare(fx.TimingMode)) {
				fx.SecondaryDelay = fx.Duration;
				let inTicks = false;
				if (fx.TimingMode === FX_DURATION.INSTANT_LIMITED) {
					fx.TimingMode = FX_DURATION.ABSOLUTE;
				} else if (fx.TimingMode === FX_DURATION.DELAY_LIMITED && fx.IsVariable && s.pstflags) {
					fx.Duration = fx.IsVariable;
					inTicks = true;
				}
				if (fx.TimingMode === FX_DURATION.INSTANT_LIMITED_TICKS) {
					fx.TimingMode = FX_DURATION.ABSOLUTE;
					inTicks = true;
				} else if (
					s.pstflags &&
					!(fx.SourceFlags & 0x40) &&
					fx.TimingMode !== FX_DURATION.ABSOLUTE
				) {
					inTicks = true;
				}
				if (inTicks) {
					// ieDword addition wraps mod 2^32 (EffectQueue.cpp:1194)
					fx.Duration = ((fx.Duration ? fx.Duration : 1) + GameTime) >>> 0;
				} else {
					fx.prepareDuration(GameTime, s.defaultTicksPerSec);
				}
			}
		}

		// triggered or expired?
		switch (delayType(fx.TimingMode & 0xff)) {
			case TimingType.Delayed:
				if (fx.Duration > GameTime) return FX_RESULT.NOT_APPLIED;
				if (needPrepare(fx.TimingMode)) {
					fx.Duration = fx.SecondaryDelay;
					fx.prepareDuration(GameTime, s.defaultTicksPerSec);
				}
				fx.TimingMode = triggeredEffect(fx.TimingMode);
				break;
			case TimingType.Duration:
				if (fx.Duration <= GameTime) fx.TimingMode = FX_DURATION.JUST_EXPIRED;
				break;
			case TimingType.Permanent:
				break;
			default:
				// EffectQueue.cpp:1226 is `error(...)` — FATAL + throw, not a recoverable log
				// (:1252 is the tobex stacking guard):
				// the effect pipeline cannot continue with an unknown delay type.
				logError(
					"EffectQueue",
					"Unknown delay type: {} (from {})",
					delayType(fx.TimingMode & 0xff),
					fx.TimingMode,
				);
				break;
		}

		let res = FX_RESULT.ABORT;
		if (fx.Opcode >= MAX_EFFECTS) return res;
		const ed = s.getOpcodeDesc(fx.Opcode);
		if (!ed) {
			// unknown opcode → FX_ABORT (EffectQueue.cpp:1229), silent upstream because
			// GemRB registers every opcode). Port addition: in this port a missing
			// descriptor means an unported opcode, so it is reported once per opcode.
			this._unportedOpcodes ??= new Set();
			if (!this._unportedOpcodes.has(fx.Opcode)) {
				this._unportedOpcodes.add(fx.Opcode);
				Log(
					LogLevel.WARNING,
					"EffectQueue",
					"Opcode {} has no handler in this port (from {}) — effect skipped",
					fx.Opcode,
					fx.SourceRef || "?",
				);
			}
			return res;
		}
		if (!target && !(ed.flags & EFFECT_FLAGS.NO_ACTOR)) {
			// EffectQueue.cpp:1240
			Log(
				LogLevel.MESSAGE,
				"EffectQueue",
				"Targetless opcode without EFFECT_NO_ACTOR: {}, skipping!",
				fx.Opcode,
			);
			return FX_RESULT.NOT_APPLIED;
		}

		if (target && fx.FirstApply) {
			// EffectQueue.cpp:1245 — the ONLY suppressor is the target's own
			// Protection:String effect with the same Parameter1 (the mass-cure spam guard).
			// The port used to add a second, host-supplied lookup; an actor passed where an
			// effect reference belongs made it inert, and a host that supplied the seam would
			// have swallowed real effect messages (wave-13 S4-09).
			const suppressed = target.fxqueue?.hasEffectWithParamPair(
				{ name: "Protection:String", opcode: -1 },
				fx.Parameter1,
				0,
			);
			if (!suppressed) {
				// EffectQueue.cpp:1246 — DisplayStringName(ed.Strref, WHITE, target, SOUND): the
				// speaker-prefixed, white line with the string's sound. r1708: the port emitted the
				// bare text through a host string seam, dropping the name, colour and sound.
				s.displayStringName(ed.strref, GUIColors.WHITE, target, STRING_FLAGS.SOUND);
			}
		}

		// tobex SF_LIMIT_EFFECT_STACKING (0x800000)
		if (
			fx.SavingThrowType & 0x800000 &&
			target?.fxqueue?.hasOpcodeWithSource(fx.Opcode, fx.SourceRef, fx)
		) {
			res = FX_RESULT.APPLIED; // skip execution, keep around
		} else {
			res = ed.fn(this.Owner, target, fx);
			fx.FirstApply = 0;
		}

		switch (res) {
			case FX_RESULT.APPLIED:
				break;
			case FX_RESULT.ABORT:
			case FX_RESULT.NOT_APPLIED:
				fx.TimingMode = FX_DURATION.JUST_EXPIRED;
				break;
			case FX_RESULT.INSERT:
			case FX_RESULT.PERMANENT:
				if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) {
					fx.TimingMode = FX_DURATION.JUST_EXPIRED;
				}
				break;
			default:
				// EffectQueue.cpp:1314 — `error(...)`, i.e. FATAL: no handler may return an
				// unknown FX_RESULT and continue.
				logError("EffectQueue", "Unknown effect result '{}', aborting ...", res);
				break;
		}
		return res;
	}

	/** ApplyAllEffects (EffectQueue.cpp:432–444) — reinit-on-load flag. */
	applyAllEffects(target) {
		const { opcodeFlags } = this.svc();
		for (const fx of this.effects) {
			const first = opcodeFlags(fx.Opcode) & EFFECT_FLAGS.REINIT_ON_LOAD ? 1 : 0;
			this.applyEffect(target, fx, first, 1);
		}
	}

	// --- resistance pipeline (EffectQueue.cpp:736–1118) ---

	/** CheckProbability (EffectQueue.cpp:737–745) — d100 in [Min, Max]. */
	checkProbability(fx) {
		return !(fx.RandomValue < fx.ProbabilityRangeMin || fx.RandomValue > fx.ProbabilityRangeMax);
	}

	/**
	 * CheckLevel (EffectQueue.cpp:695–733) — true if resisted. EFFECT_DICED
	 * pre-rolls Parameter1; NO_LEVEL_CHECK/NO_ACTOR skip; Min/MaxAffectedLevel
	 * vs the target's XP level. Dice roll + opcode flags injected.
	 */
	checkLevel(target, fx) {
		const s = this.svc();
		const flags = s.opcodeFlags(fx.Opcode);
		if (flags & EFFECT_FLAGS.DICED) {
			// Port deviation (rule 25; DICE-SPECIAL-1): the field is a yes/no in the older games but a
			// set of flags in the Enhanced Editions ("save for half" is 0x100, IESDP op 12), where
			// upstream adds the caster level all the same (EffectQueue.cpp:698–700): a level 10
			// Fireball rolled 20d6. The EE files already carry the dice for each caster level.
			if (fx.IsVariable && !s.hasFeature(GFFlags.HAS_EE_EFFECTS))
				fx.DiceThrown = (fx.DiceThrown + fx.CasterLevel) >>> 0;
			fx.Parameter1 = s.roll(fx.DiceThrown | 0, fx.DiceSides | 0, fx.Parameter1 | 0) >>> 0;
			if (s.hasFeature(GFFlags.SAVE_FOR_HALF)) {
				if (fx.Resource && !resRefEquals(fx.Resource.slice(0, 3), "NEG"))
					fx.IsSaveForHalfDamage = 1;
			} else if ((fx.Parameter2 & 3) === 3) {
				fx.IsSaveForHalfDamage = 1;
			}
			return false;
		}
		if (flags & (EFFECT_FLAGS.NO_LEVEL_CHECK | EFFECT_FLAGS.NO_ACTOR)) return false;
		if (!target || fx.Target === 1) return false; // FX_TARGET_SELF
		const level = target.getXPLevel(true);
		if ((fx.MinAffectedLevel | 0) > 0 && (level | 0) < (fx.MinAffectedLevel | 0)) return true;
		if ((fx.MaxAffectedLevel | 0) > 0 && (level | 0) > (fx.MaxAffectedLevel | 0)) return true;
		return false;
	}

	/** CheckOpcodeImmunity (EffectQueue.cpp:746–765) — op 101 / iwd op2. */
	checkOpcodeImmunity(fx, target) {
		const s = this.svc();
		const imm1 = s.resolveEffect({ name: "Protection:Opcode", opcode: -1 });
		if (imm1 >= 0 && target.fxqueue.hasEffectWithParam(imm1, fx.Opcode)) {
			Log(
				LogLevel.MESSAGE,
				"EffectQueue",
				"{} is immune to effect: {}",
				target.getName?.() ?? "unknown",
				s.getOpcodeDesc(fx.Opcode)?.name ?? fx.Opcode,
			); // :755
			return FX_RESULT.NOT_APPLIED;
		}
		const imm2 = s.resolveEffect({ name: "Protection:Opcode2", opcode: -1 });
		if (imm2 >= 0 && target.fxqueue.hasEffectWithParam(imm2, fx.Opcode)) {
			Log(
				LogLevel.MESSAGE,
				"EffectQueue",
				"{} is immune2 to effect: {}",
				target.getName?.() ?? "unknown",
				s.getOpcodeDesc(fx.Opcode)?.name ?? fx.Opcode,
			); // :760
			return FX_RESULT.ABORT;
		}
		return -1;
	}

	/**
	 * CheckResistances (EffectQueue.cpp:1081–1118) — probability → level →
	 * antimagic → opcode immunity → magic resistance → saves. MR/saves injected.
	 * Returns -1 when not resisted, else the FX_RESULT to abort with.
	 */
	checkResistances(fx, target) {
		const s = this.svc();
		if (!this.checkProbability(fx)) return FX_RESULT.NOT_APPLIED;
		if (this.checkLevel(target, fx)) return FX_RESULT.NOT_APPLIED;
		if (!target) return -1;
		if (s.pstflags && target.getSafeStat(IE_STATE_ID) & IE.STATE_ANTIMAGIC) return -1;
		if (target.hasSpellState?.(OpcodeParams.SS_ANTIMAGIC)) return -1;
		const immune = this.checkOpcodeImmunity(fx, target);
		if (immune !== -1) return immune;
		const caster = s.getCasterObject ? s.getCasterObject(fx) : null;
		if (
			fx.Resistance === FX_RESIST.CAN_RESIST_CAN_DISPEL &&
			s.checkMagicResistance(target, fx, caster) === FX_RESULT.NOT_APPLIED
		) {
			const sequencer = s.resolveEffect({ name: "Sequencer:Activate", opcode: -1 });
			if ((fx.Opcode | 0) !== sequencer) return FX_RESULT.NOT_APPLIED;
		}
		const saved = s.checkSaves(target, fx);
		// Port addition (rule 25; SEVENEYES-1): what would have struck meets the eyes of 7EYES.2DA.
		if (saved === -1 && eyeStops(target, fx, s)) return FX_RESULT.ABORT;
		return saved;
	}

	/**
	 * CheckMagicResistance (EffectQueue.cpp:954–994) — self/equipped exempt;
	 * 3ed (iwd2fx) rolls d20+casterLevel+penetration vs RESISTMAGIC, 2.5 compares
	 * the pre-rolled RandomValue. Returns FX_NOT_APPLIED if resisted, else -1.
	 */
	checkMagicResistance(actor, fx, caster) {
		const s = this.svc();
		if (fx.CasterID === actor.getGlobalID() && s.hasFeature(GFFlags.SELECTIVE_MAGIC_RES)) return -1;
		if (isEquipped(fx.TimingMode)) return -1;
		const val = actor.getStat(IE_RESISTMAGIC);
		let resisted = false;
		if (s.iwd2fx) {
			const roll = s.roll(1, 20, 0);
			let check = fx.CasterLevel + roll;
			let penetration = 0;
			// EffectQueue.cpp:976 — `caster->GetFeat(Feat::SpellPenetration)`. The enum, never
			// a name: `getFeat` compares `idx >= Feat.count` and shifts it, so a string
			// short-circuits to 0 and the (greater) spell-penetration feat never counted.
			if (caster?.getFeat) penetration = 2 * caster.getFeat(Feat.SpellPenetration);
			check += penetration;
			resisted = (check | 0) < (val | 0);
			// EffectQueue.cpp:977–980 — the ~Spell Resistance check~ roll line
			// (ieStrRef::ROLL16): "%d vs. (d20 + caster level + spell resistance mod) =
			// %d + %d + %d". r1686 W10-FXA-14: the port skipped it even though the
			// displayRollStringName service is wired.
			s.displayRollStringName(
				ieStrRef.ROLL16,
				GUIColors.LIGHTGREY,
				actor,
				val,
				roll,
				fx.CasterLevel,
				penetration,
			);
		} else {
			resisted = (fx.RandomValue | 0) < (val | 0);
		}
		if (resisted) {
			s.displayConstantStringName(HCStrings.MagicResisted, GUIColors.WHITE, actor);
			Log(
				LogLevel.MESSAGE,
				"EffectQueue",
				"{} resisted effect: {}",
				actor.getName?.() ?? "unknown",
				s.getOpcodeDesc(fx.Opcode)?.name ?? fx.Opcode,
			);
			return FX_RESULT.NOT_APPLIED;
		}
		return -1;
	}

	/**
	 * CheckSaves (EffectQueue.cpp:997–1079) — the saving-throw orchestration:
	 * school/creature/focus/specialist bonuses, the 5 save-type loop, and the
	 * save-for-half / evasion / fail-for-half damage adjustments.
	 */
	checkSaves(actor, fx) {
		if (!actor) return -1;
		const s = this.svc();
		const caster = s.getCasterObject ? s.getCasterObject(fx) : null;
		const re = (name) => s.resolveEffect({ name, opcode: -1 });

		const saveBonus = fx.SavingThrowBonus | 0;
		let bonus =
			saveBonus +
			(actor.fxqueue ? actor.fxqueue.bonusForParam2(re("SpellResistance"), fx.PrimaryType) : 0);
		if (caster) {
			// generic AC&saves bonus vs this creature type (actor's queue, caster as target)
			if (actor.fxqueue)
				bonus += actor.fxqueue.bonusAgainstCreature(re("ACVsCreatureType"), caster);
			// caster's school focus makes the save harder (caster's queue)
			if (caster.fxqueue) bonus -= caster.fxqueue.bonusForParam2(re("SpellFocus"), fx.PrimaryType);
		}
		if (!s.pstflags && !s.iwd2fx && fx.PrimaryType) {
			if (caster?.getSpecialistSaveBonus) bonus -= caster.getSpecialistSaveBonus(fx.PrimaryType);
			if (actor.getSpecialistSaveBonus) bonus += actor.getSpecialistSaveBonus(fx.PrimaryType);
		}
		const damageOpcode = re("Damage");
		const isDamageFx = (fx.Opcode | 0) === damageOpcode;
		if (
			s.hasFeature(GFFlags.IWD_REST_SPAWNS) &&
			isDamageFx &&
			fx.Parameter2 & ((DAMAGE_ELECTRICITY | DAMAGE_FIRE) << 16) &&
			actor.getDruidLevel?.()
		) {
			bonus += 2;
		}

		const modifier = (s.iwd2fx ? bonus - saveBonus : bonus) | 0;
		let saved = false;
		for (let i = 0; i < 5; i++) {
			if (fx.SavingThrowType & (1 << i)) {
				saved = actor.getSavingThrow(i, modifier, fx);
				if (saved) break;
			}
		}

		const saveForHalf =
			fx.IsSaveForHalfDamage || (isDamageFx && fx.IsVariable & DamageFlags.SaveForHalf);
		if (saved && saveForHalf) {
			if (
				s.iwd2fx &&
				((actor.getThiefLevel && actor.getThiefLevel() > 1) || actor.getMonkLevel?.())
			) {
				fx.Parameter1 = 0; // evasion: no damage
				/** CheckSaves evasion feedback (EffectQueue.cpp:1047–1062) — verified, unit-tested (r1828-effectqueue-evasion-feedback.test.js). */
				if (!fx.SourceRef || fx.SourceType !== 2) {
					s.displayConstantStringName(HCStrings.Evaded2, GUIColors.WHITE, actor);
				} else {
					const spell = s.getSpell(fx.SourceRef, true);
					if (!spell) {
						Log(
							LogLevel.ERROR,
							"EffectQueue",
							"Evasion source spell '{}' is missing",
							fx.SourceRef,
						);
					} else {
						const resourceName = s.getString?.(spell.SpellName) ?? "";
						// EffectQueue.cpp:1059 — `core->GetTokenDictionary()["RESOURCE"] =
						// core->GetString(spl->SpellName)`: the *token* dictionary, the one
						// <TOKEN> tags resolve through, which is not `core->GetDictionary()`
						// (the GetVar/SetVar store this used to write — W19-S4-03).
						getTokenDictionary().set("RESOURCE", resourceName);
						s.displayConstantStringName(HCStrings.Evaded1, GUIColors.WHITE, actor);
					}
				}
				return FX_RESULT.NOT_APPLIED;
			}
			fx.Parameter1 >>>= 1;
		} else if (saved) {
			Log(
				LogLevel.MESSAGE,
				"EffectQueue",
				"{} saved against effect: {}",
				actor.getName?.() ?? "unknown",
				s.getOpcodeDesc(fx.Opcode)?.name ?? fx.Opcode,
			);
			return FX_RESULT.NOT_APPLIED;
		} else {
			if (isDamageFx && fx.IsVariable & DamageFlags.FailForHalf) fx.Parameter1 >>>= 1;
			// EffectQueue.cpp:1074 — `actor->HasFeat(Feat::ImprovedEvasion)`: a string name
			// makes the bit test read `BaseStats[NaN]`, i.e. the arm was dead.
			if (s.iwd2fx && fx.IsSaveForHalfDamage && actor.hasFeat?.(Feat.ImprovedEvasion)) {
				fx.Parameter1 >>>= 1;
			}
		}
		return -1;
	}

	/** BonusForParam2 (EffectQueue.cpp:1945–1955,1957–1964) — sum Parameter1 of the
	 * matching live effects; the second span is the EffectRef overload. */
	bonusForParam2(opcode, param2) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return 0;
		let sum = 0;
		for (const fx of this.effects) {
			if (fx.Opcode !== op) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx.Parameter2 !== param2) continue;
			// EffectQueue.cpp:1952 — `int sum` accumulates an `ieDword`, so a negative
			// Parameter1 (0xfffffff6 = -10) wraps to its signed value; `| 0` is that wrap.
			sum = (sum + fx.Parameter1) | 0;
		}
		return sum;
	}

	/**
	 * MaxParam1 (EffectQueue.cpp:1966–1980,1982–1989) — extreme signed Parameter1 of the
	 * matching live effects; the EffectRef overload resolves the reference then delegates.
	 * Verified, unit-tested (r1608-effectqueue-queries.test.js).
	 */
	maxParam1(opcode, positive) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return 0;
		let max = 0;
		for (const fx of this.effects) {
			if (fx.Opcode !== op) continue;
			if (!isLive(fx.TimingMode)) continue;
			const param1 = fx.Parameter1 | 0;
			if ((positive && param1 > max) || (!positive && param1 < max)) max = param1;
		}
		return max;
	}

	/** BonusAgainstCreature (EffectQueue.cpp:1893–1934,1936–1943) — ids-targeted bonus
	 * sum; the second span is the EffectRef overload. */
	bonusAgainstCreature(opcode, actor) {
		const op = typeof opcode === "number" ? opcode : this.svc().resolveEffect(opcode);
		if (op < 0) return 0;
		let sum = 0;
		for (const fx of this.effects) {
			if (fx.Opcode !== op) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx.Parameter1) {
				const ids = fx.Parameter2;
				let param1;
				if (ids === 5) {
					param1 = actor.getActiveClass ? actor.getActiveClass() : 0;
					if (param1 !== fx.Parameter1) continue;
				} else if (ids === 9) {
					param1 = (actor.getClassMask ? actor.getClassMask() : 0) & fx.Parameter1;
					if (!param1) continue;
				} else if (ids <= 8 && IDS_STATS[ids] !== undefined) {
					param1 = actor.getStat(IDS_STATS[ids]);
					if (param1 !== fx.Parameter1) continue;
				}
				// EffectQueue.cpp:1916–1917 — upstream's `default: break;` falls out of the switch
				// and still adds the bonus, so an effect aimed at an ids table the engine does not
				// support (ids > 9) counts as an unconditional bonus. r1703: the port `continue`d
				// here and silently dropped it (a stricter rule than the oracle's).
			}
			// EffectQueue.cpp:1925–1932 — an ieDword sum (Parameter3 is a dword, 0 → 2),
			// returned through static_cast<int>, so a negative amount stays negative.
			sum = (sum + (fx.Parameter3 >>> 0 || 2)) >>> 0;
		}
		return sum | 0;
	}

	/**
	 * AddAllEffects (EffectQueue.cpp:657–690) — pre-roll d100, RollSaves, then
	 * fan each effect out via addEffectToTarget; ABORT stops the stack.
	 */
	addAllEffects(target, destination) {
		const s = this.svc();
		let res = FX_RESULT.NOT_APPLIED;
		const randomValue = s.roll(1, 100, -1);
		if (target?.rollSaves) target.rollSaves();
		for (const fx of this.effects) {
			fx.RandomValue = randomValue;
			const tmp = this.addEffectToTarget(fx.clone(), this.Owner, target, destination);
			if (tmp === FX_RESULT.ABORT) {
				res = FX_RESULT.NOT_APPLIED;
				break;
			}
			if (tmp !== FX_RESULT.NOT_APPLIED) res = FX_RESULT.APPLIED;
		}
		return res;
	}

	/**
	 * AddEffect(fx, self, pretarget, dest) (EffectQueue.cpp:458–650) — the
	 * FX_TARGET_* resolution. Single-target (SELF/ORIGINAL/PRESET) applies to
	 * one actor; area targets fan out over the map (injected getActors). The
	 * applyEffect + queue insertion use this queue's applyEffect/addEffect.
	 */
	addEffectToTarget(fx, self, pretarget, dest) {
		const s = this.svc();
		const st = self && self.Type === 0 ? self : null;
		// container self-target hack (00p2229.baf)
		if (!st && self && self.Type === 5 && fx.Target === 1) fx.Target = 2; // ST_CONTAINER, SELF→PRESET
		if (self) {
			fx.CasterID = self.getGlobalID();
			fx.setSourcePosition(self.Pos);
		} else if (this.Owner) {
			fx.CasterID = this.Owner.getGlobalID();
			fx.setSourcePosition(this.Owner.Pos);
		}
		/** AddEffect caster-level fallback (EffectQueue.cpp:478–486) — verified, unit-tested (effectqueue-resist.test.js). */
		if (!fx.CasterLevel) {
			const caster = s.getCasterObject?.(fx);
			if (caster?.getAnyActiveCasterLevel) fx.CasterLevel = caster.getAnyActiveCasterLevel();
		}
		let targetType = fx.Target;
		if (
			(targetType === 6 && (!st || st.InParty)) ||
			(targetType === 7 && (!pretarget || pretarget.InParty))
		) {
			targetType = 3; // OWN_SIDE/OTHER_SIDE → PARTY
		}
		/**
		 * Every fan-out list upstream is walked BACKWARDS — `i = map->GetActorCount(true);
		 * while (i--)` (EffectQueue.cpp:522–529, 576–583, 600–611, 616–623, 638–645) and
		 * `i = game->GetPartySize(false); while (i--)` for PARTY (:591–598). The order is
		 * observable: each per-target ApplyEffect draws dice (the save d20 in CheckSaves,
		 * the iwd2 MR d20, Evasion), so a forward walk consumes the shared RNG stream in
		 * the opposite order and every area effect's per-target outcome diverges
		 * (r1648 W10-FXA-3). Bounded by the list length (rule 21).
		 */
		const reverse = (list) => {
			const out = [];
			for (let i = list.length - 1; i >= 0; i--) out.push(list[i]);
			return out;
		};
		const applyAndKeep = (actor, effect, pos) => {
			effect.setPosition(pos);
			const flg = this.applyEffect(actor, effect, 1, 1);
			if (effect.TimingMode !== FX_DURATION.JUST_EXPIRED && actor) {
				actor.fxqueue.addEffect(effect, flg === FX_RESULT.INSERT);
			}
			return flg;
		};
		switch (targetType) {
			case 9: // ORIGINAL
				return applyAndKeep(st, fx, self.Pos);
			case 1: // SELF
				return applyAndKeep(st, fx, dest);
			case 2: {
				// PRESET
				return applyAndKeep(pretarget, fx, dest);
			}
			case 3: {
				// PARTY — game->GetPC list (not area actors). EffectQueue.cpp:603 forces
				// FX_APPLIED after the fan-out; returning the last member's result made a
				// party-wide effect look refused whenever the final member failed, which
				// truncated stacks early (w9-EFFECTS-4).
				for (const actor of reverse(s.getParty())) applyAndKeep(actor, fx.clone(), actor.Pos);
				return FX_RESULT.APPLIED;
			}
			case 8: {
				// ALL_BUT_SELF
				for (const actor of reverse(s.getActors(true))) {
					if (st === actor) continue;
					applyAndKeep(actor, fx.clone(), actor.Pos);
				}
				return FX_RESULT.APPLIED;
			}
			case 4: {
				// ALL
				for (const actor of reverse(s.getActors(true))) {
					const nf = fx.clone();
					const flg = this.applyEffect(actor, nf, 1, 1);
					if (nf.TimingMode !== FX_DURATION.JUST_EXPIRED) {
						nf.Target = 1;
						actor.fxqueue.addEffect(nf, flg === FX_RESULT.INSERT);
					}
				}
				return FX_RESULT.APPLIED;
			}
			case 5: {
				// ALL_BUT_PARTY
				for (const actor of reverse(s.getActors(false))) {
					if (actor.getBase(IE_EA) === 3) continue; // EA_FAMILIAR
					applyAndKeep(actor, fx.clone(), actor.Pos);
				}
				return FX_RESULT.APPLIED;
			}
			case 6: {
				// OWN_SIDE
				const spec = st.getStat(IE_SPECIFIC);
				for (const actor of reverse(s.getActors(false))) {
					if (actor.getStat(IE_SPECIFIC) !== spec) continue;
					applyAndKeep(actor, fx.clone(), actor.Pos);
				}
				return FX_RESULT.APPLIED;
			}
			case 7: {
				// OTHER_SIDE
				const spec = pretarget.getStat(IE_SPECIFIC);
				for (const actor of reverse(s.getActors(false))) {
					if (actor.getStat(IE_SPECIFIC) !== spec) continue;
					applyAndKeep(actor, fx.clone(), actor.Pos);
				}
				return FX_RESULT.APPLIED;
			}
			default:
				Log(
					LogLevel.MESSAGE,
					"EffectQueue",
					"Unknown FX target type: {} ({})",
					targetType,
					fx.Target,
				);
				return FX_RESULT.ABORT;
		}
	}

	// --- weapon immunity / damage reduction / taming (round 653, Batch 276) ---

	/**
	 * WeaponImmunity (EffectQueue.cpp:1991–2021) — both overloads merged by
	 * arity. 3-arg `(opcode, enchantment, weapontype)` scans live effects of
	 * that opcode; 2-arg `(enchantment, weapontype)` resolves
	 * "Protection:Weapons" first (fx_weapon_immunity_ref, :178).
	 * Parameter1 = enchantment threshold (signed: 0 blocks only non-enchanted
	 * weapons, >0 blocks up to that enchantment, negative ignores enchantment);
	 * Parameter3 = weapon-type mask, Parameter4 = required masked value.
	 */
	weaponImmunity(a, b, c) {
		let opcode;
		let enchantment;
		let weapontype;
		if (c !== undefined) {
			opcode = a;
			enchantment = b;
			weapontype = c;
		} else {
			opcode = this.svc().resolveEffect({ name: "Protection:Weapons", opcode: -1 });
			if (opcode < 0) return false;
			enchantment = a;
			weapontype = b;
		}
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			const magic = fx.Parameter1 | 0; // (int) fx.Parameter1
			const mask = fx.Parameter3;
			const value = fx.Parameter4;
			if (magic === 0 && enchantment) continue;
			else if (magic > 0 && enchantment > magic) continue;
			if ((weapontype & mask) !== value) continue;
			return true;
		}
		return false;
	}

	/**
	 * SumDamageReduction (EffectQueue.cpp:2046–2070) — physical damage reduction
	 * for a weapon enchantment. Returns `{ remaining, total }`: `remaining`
	 * sums Parameter1 of live effects whose Parameter2 is 0 (ignores
	 * enchantment) or > weaponEnchantment; `total` sums all live matches.
	 * Both sums narrow to signed int (EffectQueue.cpp:2046–2062).
	 * `remaining` is -1 when nothing matched. The upstream `int& total`
	 * out-param becomes the returned object (caller: Actor::GetDamageReduction,
	 * Actor.cpp:7744–7747).
	 */
	sumDamageReduction(effectReference, weaponEnchantment) {
		const opcode = this.svc().resolveEffect(effectReference);
		let remaining = 0;
		let total = 0;
		let count = 0;
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			count++;
			// add up if the effect has enough enchantment (or ignores it)
			if (!fx.Parameter2 || fx.Parameter2 > weaponEnchantment) {
				remaining = (remaining + fx.Parameter1) | 0;
			}
			total = (total + fx.Parameter1) | 0;
		}
		return { remaining: count ? remaining : -1, total };
	}

	/**
	 * IsTamingOpcode (EffectQueue.cpp:2357–2361) — EFFECT_TAMING flag on the
	 * bound opcode descriptor. Static upstream (Globals::Get().Opcodes); the
	 * port reads the injected registry via svc().opcodeFlags.
	 */
	isTamingOpcode(opcode) {
		return (this.svc().opcodeFlags(opcode) & EFFECT_FLAGS.TAMING) !== 0;
	}

	// --- resolve / target-override / effect-point (round 654, Batch 277) ---

	/**
	 * ResolveEffect (EffectQueue.cpp:2268–2272) — resolve the reference in place
	 * and return its opcode. Thin wrapper over the injected resolver.
	 */
	resolveEffect(effectReference) {
		return this.svc().resolveEffect(effectReference);
	}

	/**
	 * OverrideTarget (EffectQueue.cpp:2335–2342) — whole-block check: true when
	 * the first effect's opcode carries EFFECT_PRESET_TARGET. (The upstream
	 * comment mentions 0/-1 returns, but the body is a plain flag test.)
	 */
	overrideTarget(fx) {
		if (!fx) return false;
		return (this.svc().opcodeFlags(fx.Opcode) & EFFECT_FLAGS.PRESET_TARGET) !== 0;
	}

	/**
	 * ModifyEffectPoint (EffectQueue.cpp:340–347,2246–2255) — both overloads
	 * merged by first-arg type (number = opcode form, ref = resolve form).
	 * Sets the FIRST effect of the opcode to Point(x,y) and zeroes Parameter3.
	 * NOTE: MATCH_OPCODE only — no live-effect filter, and it stops at the
	 * first match (live or expired).
	 */
	modifyEffectPoint(effectReference, x, y) {
		const opcode =
			typeof effectReference === "number"
				? effectReference
				: this.svc().resolveEffect(effectReference);
		if (opcode < 0) return;
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			fx.Pos = new Point(x, y);
			fx.Parameter3 = 0;
			return;
		}
	}

	// --- detrimental removal + effect iteration (round 655, Batch 278) ---

	/**
	 * RemoveAllDetrimentalEffects (EffectQueue.cpp:1538–1569) — both overloads
	 * merged by first-arg type (number = opcode form, ref = resolve form).
	 * Expires live effects of the opcode whose Parameter1 makes them a penalty,
	 * judged by Parameter2 (the stat-modifier mode):
	 *   0/3 → detrimental when Parameter1 < 0 (a negative modifier);
	 *   1/4 → detrimental when Parameter1 < current (sets below the current value);
	 *   2/5 → detrimental when Parameter1 < 100 (a percentage below 100);
	 *   default → always detrimental.
	 * Parameter1 and current are compared as signed ints.
	 */
	removeAllDetrimentalEffects(opcodeOrRef, current) {
		const opcode =
			typeof opcodeOrRef === "number" ? opcodeOrRef : this.svc().resolveEffect(opcodeOrRef);
		const cur = current | 0;
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			const p1 = fx.Parameter1 | 0; // (signed) fx.Parameter1
			switch (fx.Parameter2) {
				case 0:
				case 3:
					if (p1 >= 0) continue;
					break;
				case 1:
				case 4:
					if (p1 >= cur) continue;
					break;
				case 2:
				case 5:
					if (p1 >= 100) continue;
					break;
				default:
					break;
			}
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/**
	 * GetNextEffect (EffectQueue.cpp:2208–2217) — the upstream iterator accessor
	 * (`return &(*f++)`) becomes an index-based step, matching getNextSavedEffect:
	 * returns `{ effect, next }` or null at the end. JS `for…of` covers most
	 * upstream call sites; this keeps the stepped-scan contract available.
	 */
	getNextEffect(startIndex = 0) {
		if (startIndex < this.effects.length) {
			return { effect: this.effects[startIndex], next: startIndex + 1 };
		}
		return null;
	}

	/** AddWeaponEffects (EffectQueue.cpp:2023–2043) — every live SetMelee/RangedEffect
	 * contributes its EFF resource (at its power) to the attack projectile. A zero
	 * param2 matches only effects with param2 0. Verified. */
	addWeaponEffects(fxqueue, fxRef, param2 = 1) {
		const opcode = this.svc().resolveEffect(fxRef);
		if (opcode < 0) return;
		if (!this.svc().getEffect) {
			Log(LogLevel.ERROR, "EffectQueue", "AddWeaponEffects: no core GetEffect seam");
			return;
		}
		const p = new Point(-1, -1);
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (!param2 && fx.Parameter2 !== param2) continue;
			const fx2 = this.svc().getEffect(fx.Resource, fx.Power, p);
			if (!fx2) continue;
			fx2.Target = FX_TARGET.PRESET;
			fxqueue.addEffect(fx2, true);
		}
	}

	/** CheckImmunity (EffectQueue.cpp:2280–2306). */
	checkImmunity(target) {
		// don't resist if target is non living
		if (!target) return 1;
		if (this.effects.length === 0) return 0;
		// projectile immunity
		const fx = this.effects[0];
		if (target.immuneToProjectile?.(fx.Projectile)) return 0;
		// check level resistances / specific spell immunity / school/sectype immunity
		const ret = this.checkType(target, fx);
		if (ret < 0 && target.Modified[IE.IE_SANCTUARY] & (1 << OV.OV_BOUNCE)) {
			target.Modified[IE.IE_SANCTUARY] =
				(target.Modified[IE.IE_SANCTUARY] | (1 << OV.OV_BOUNCE2)) >>> 0;
		}
		return ret;
	}

	/**
	 * CheckType (check_type, EffectQueue.cpp:777–952) — the immunity/bounce gauntlet:
	 * level/source/projectile/school/sectype immunities (plain + decrementing),
	 * spelltrap absorption, then the bounce checks. 1 = applies, 0 = resisted,
	 * -1 = bounced (getTarget redirects to the caster).
	 */
	checkType(actor, fx) {
		const s = this.svc();
		const q = actor.fxqueue;
		if (!q) return 1;
		const caster = s.getCasterObject?.(fx) ?? null;
		// Cannot resist own spells! Even bounced hostile ones (but not source immunity).
		const self = caster === actor;
		// MagicAttack spells pierce most generic magical defences (SecondaryType 4).
		const pierce = fx.SecondaryType === 4;
		const bypassBounce = fx.Resistance === FX_RESIST.NO_RESIST_BYPASS_BOUNCE;
		const dec = (efx) => {
			// DecreaseEffect (EffectQueue.cpp:767–774)
			if (efx?.Parameter1) {
				efx.Parameter1--;
				return true;
			}
			return false;
		};
		// spell level immunity
		if (
			fx.Power &&
			q.hasEffectWithParamPair({ name: "Protection:SpellLevel", opcode: -1 }, fx.Power, 0) &&
			!self
		) {
			Log(LogLevel.DEBUG, "EffectQueue", "Resisted by level immunity"); // :790
			return 0;
		}
		// source immunity (spell name); unspecified source is never resisted
		if (fx.SourceRef !== "") {
			if (q.hasEffectWithResource({ name: "Protection:Spell", opcode: -1 }, fx.SourceRef)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Resisted by spell immunity ({})", fx.SourceRef); // :803
				return 0;
			}
			if (q.hasEffectWithResource({ name: "Protection:Spell2", opcode: -1 }, fx.SourceRef)) {
				// "detect" is our secret door pervasive effect — no log upstream (:808–809)
				if (!resRefEquals(fx.SourceRef, "detect"))
					Log(LogLevel.DEBUG, "EffectQueue", "Resisted by spell immunity2 ({})", fx.SourceRef);
				return 0;
			}
		}
		if (q.hasEffectWithParam({ name: "Protection:Projectile", opcode: -1 }, fx.Projectile)) {
			Log(LogLevel.DEBUG, "EffectQueue", "Resisted by projectile"); // :818
			return 0;
		}
		// primary type immunity (school)
		if (fx.PrimaryType && !self && !pierce) {
			if (q.hasEffectWithParam({ name: "Protection:School", opcode: -1 }, fx.PrimaryType)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Resisted by school/primary type"); // :826
				return 0;
			}
		}
		// secondary type immunity (usage)
		if (fx.SecondaryType && !self) {
			if (
				q.hasEffectWithParam({ name: "Protection:SecondaryType", opcode: -1 }, fx.SecondaryType)
			) {
				Log(LogLevel.DEBUG, "EffectQueue", "Resisted by usage/secondary type"); // :834
				return 0;
			}
		}
		// decrementing level immunity
		if (
			fx.Power &&
			!bypassBounce &&
			!self &&
			!pierce &&
			q.hasEffectWithParam({ name: "Protection:SpellLevelDec", opcode: -1 }, fx.Power)
		) {
			if (q.decreaseParam1OfEffect({ name: "Protection:SpellLevelDec", opcode: -1 }, fx.Power)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Resisted by level immunity (decrementing)"); // :834
				return 0;
			}
		}
		// decrementing spell immunity
		if (fx.SourceRef !== "") {
			const efx = q.hasEffectWithResource(
				{ name: "Protection:SpellDec", opcode: -1 },
				fx.SourceRef,
			);
			if (efx && dec(efx)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Resisted by spell immunity (decrementing)"); // :844
				return 0;
			}
		}
		// decrementing primary type immunity (school)
		if (fx.PrimaryType && !self && !pierce) {
			const efx = q.hasEffectWithParam(
				{ name: "Protection:SchoolDec", opcode: -1 },
				fx.PrimaryType,
			);
			if (efx && dec(efx)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Resisted by school immunity (decrementing)"); // :852
				return 0;
			}
		}
		// decrementing secondary type immunity (usage)
		if (fx.SecondaryType && !self) {
			const efx = q.hasEffectWithParam(
				{ name: "Protection:SecondaryTypeDec", opcode: -1 },
				fx.SecondaryType,
			);
			if (efx && dec(efx)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Resisted by usage/sectype immunity (decrementing)"); // :860
				return 0;
			}
		}
		// spelltrap (absorb)
		if (fx.Power && !bypassBounce && !self && !pierce) {
			const efx = q.hasEffectWithParamPair({ name: "SpellTrap", opcode: -1 }, 0, fx.Power);
			if (efx) {
				efx.Parameter3 = (efx.Parameter3 + fx.Power) >>> 0; // EffectQueue.cpp:870
				if (q.decreaseParam1OfEffect({ name: "SpellTrap", opcode: -1 }, fx.Power)) {
					Log(LogLevel.DEBUG, "EffectQueue", "Absorbed by spelltrap"); // :875
					return 0;
				}
			}
		}
		// bounce checks; skip all if bypass is set, or casting on oneself
		if (bypassBounce || self) return 1;
		const bounce = actor.getStat(IE.IE_BOUNCE);
		if (fx.Power) {
			if (
				bounce & BNC.LEVEL &&
				q.hasEffectWithParamPair({ name: "Bounce:SpellLevel", opcode: -1 }, 0, fx.Power)
			) {
				Log(LogLevel.DEBUG, "EffectQueue", "Bounced by level"); // :889
				return -1;
			}
		}
		if (
			bounce & BNC.PROJECTILE &&
			q.hasEffectWithParam({ name: "Bounce:Projectile", opcode: -1 }, fx.Projectile)
		) {
			Log(LogLevel.DEBUG, "EffectQueue", "Bounced by projectile"); // :895
			return -1;
		}
		if (
			fx.SourceRef !== "" &&
			bounce & BNC.RESOURCE &&
			q.hasEffectWithResource({ name: "Bounce:Spell", opcode: -1 }, fx.SourceRef)
		) {
			Log(LogLevel.DEBUG, "EffectQueue", "Bounced by resource"); // :901
			return -1;
		}
		if (fx.PrimaryType && bounce & BNC.SCHOOL && !pierce) {
			if (q.hasEffectWithParam({ name: "Bounce:School", opcode: -1 }, fx.PrimaryType)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Bounced by school"); // :907
				return -1;
			}
		}
		if (fx.SecondaryType && bounce & BNC.SECTYPE) {
			if (q.hasEffectWithParam({ name: "Bounce:SecondaryType", opcode: -1 }, fx.SecondaryType)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Bounced by usage/sectype"); // :913
				return -1;
			}
		}
		// decrementing bounce checks
		if (
			fx.Power &&
			bounce & BNC.LEVEL_DEC &&
			!pierce &&
			q.hasEffectWithParamPair({ name: "Bounce:SpellLevelDec", opcode: -1 }, 0, fx.Power)
		) {
			if (q.decreaseParam1OfEffect({ name: "Bounce:SpellLevelDec", opcode: -1 }, fx.Power)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Bounced by level (decrementing)"); // :921
				return -1;
			}
		}
		if (fx.SourceRef !== "" && bounce & BNC.RESOURCE_DEC) {
			// upstream passes fx.Resource here (not SourceRef) — kept verbatim
			const efx = q.hasEffectWithResource({ name: "Bounce:SpellDec", opcode: -1 }, fx.Resource);
			if (efx && dec(efx)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Bounced by resource (decrementing)"); // :930
				return -1;
			}
		}
		if (fx.PrimaryType && bounce & BNC.SCHOOL_DEC && !pierce) {
			const efx = q.hasEffectWithParam({ name: "Bounce:SchoolDec", opcode: -1 }, fx.PrimaryType);
			if (efx && dec(efx)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Bounced by school (decrementing)"); // :938
				return -1;
			}
		}
		if (fx.SecondaryType && bounce & BNC.SECTYPE_DEC) {
			const efx = q.hasEffectWithParam(
				{ name: "Bounce:SecondaryTypeDec", opcode: -1 },
				fx.SecondaryType,
			);
			if (efx && dec(efx)) {
				Log(LogLevel.DEBUG, "EffectQueue", "Bounced by usage (decrementing)"); // :946
				return -1;
			}
		}
		return 1;
	}

	/** RemoveMemo (EffectQueue.cpp:1334–1347) — drop the memorized copies the bonus
	 * slots allowed, at most the bonus amount when one is given. Verified. */
	#removeMemo(ownerActor, type, idx, bonus = 0) {
		const sm = ownerActor.spellbook.getSpellMemorization(type, idx);
		if (!sm) {
			// :1379 lets level == GetSpellLevelCount through; upstream reads past the end.
			Log(LogLevel.ERROR, "EffectQueue", "RemoveMemo: no spell level {} of type {}", idx, type);
			return false;
		}
		let diff = sm.SlotCountWithBonus - sm.SlotCount;
		if (diff === 0) return false;
		if (sm.SlotCount >= sm.memorizedSpells.length) return false;
		diff = Math.min(diff, sm.memorizedSpells.length);
		if (bonus) diff = Math.min(diff, bonus);
		for (let j = 0; j < diff; j++) {
			sm.memorizedSpells.pop();
		}
		return true;
	}

	/** RemoveBonusMemorizations (EffectQueue.cpp:1349–1395) — undo the extra
	 * memorizations a removed spell-slot bonus granted: up to a level (param2 0),
	 * at one level (0x200), or by the param2 level mask. Verified. */
	removeBonusMemorizations(fx) {
		const wizOpcode = this.svc().resolveEffect({ name: "WizardSpellSlotsModifier", opcode: -1 });
		const priestOpcode = this.svc().resolveEffect({ name: "PriestSpellSlotsModifier", opcode: -1 });
		const ownerActor = this.Owner;
		if (!ownerActor?.spellbook) return;
		let type;
		if (fx.Opcode === wizOpcode)
			type = 1; // IE_SPELL_TYPE_WIZARD
		else if (fx.Opcode === priestOpcode)
			type = 0; // IE_SPELL_TYPE_PRIEST
		else return;
		// delete granted memorizations
		if (fx.Parameter2 === 0) {
			// doubled counts up to fx.Parameter1 level
			const level = Math.min(fx.Parameter1, ownerActor.spellbook.getSpellLevelCount(type));
			for (let i = 0; i < level; i++) {
				this.#removeMemo(ownerActor, type, i);
			}
		} else if (fx.Parameter2 === 0x200) {
			// doubled counts at fx.Parameter1 level
			const level = fx.Parameter1;
			if (level > ownerActor.spellbook.getSpellLevelCount(type)) return;
			this.#removeMemo(ownerActor, type, level);
		} else {
			// fx.Parameter1 bonus to all levels in param2 mask
			const level = ownerActor.spellbook.getSpellLevelCount(type);
			let mask = 1;
			for (let i = 0; i < level; i++) {
				if (!(fx.Parameter2 & mask)) {
					mask <<= 1;
					continue;
				}
				this.#removeMemo(ownerActor, type, i, fx.Parameter1);
				mask <<= 1;
			}
		}
	}

	/** dump (EffectQueue.cpp:2158–2173). */
	dump(print = true) {
		let buffer = "EFFECT QUEUE:\n";
		let i = 0;
		for (const fx of this.effects) {
			if (fx.Opcode >= MAX_EFFECTS) {
				Log(
					LogLevel.FATAL,
					"EffectQueue",
					"Encountered opcode off the charts: {}! Report this immediately!",
					fx.Opcode,
				);
				return buffer;
			}
			const desc = this.svc().getOpcodeDesc(fx.Opcode);
			const opcodeName = desc?.name ?? "unknown opcode";
			buffer += ` ${i++}: 0x${fx.Opcode.toString(16)}: ${opcodeName} (${fx.Parameter1}, ${fx.Parameter2}) S:${fx.SourceRef}\n`;
		}
		if (print) Log(LogLevel.DEBUG, "EffectQueue", "{}", buffer);
		return buffer;
	}

	/** match_ids (EffectQueue.cpp:180–240) — the static member, see matchIds. */
	match_ids(target, table, value) {
		return matchIds(target, table, value);
	}
}

// r1686 W10-FXA-10 — Spell::GetEffectBlock returns an EffectQueue by value
// (Spell.cpp:189); this module registers its constructor so Spell.js can build one
// without a static import edge (that edge would close a Scriptable/Actor cycle).
setEffectQueueFactory(() => new EffectQueue({}));
