// SPDX-License-Identifier: GPL-2.0-or-later
//
// EffectQueue port: core/EffectQueue.{h,cpp} + core/Effect.cpp. This is the
// per-actor fx store with GemRB's *timing-mode law*: durations are stored in
// seconds on the record and converted to absolute GameTime ticks on first
// apply; delayed modes fire at onset and transition to their triggered mode;
// expired modes become a JUST_EXPIRED tombstone that Cleanup() sweeps.
//
// Scope this round: the queue + duration state machine + per-tick effect pass
// (Map::UpdateEffects → RefreshEffects re-apply, Map.cpp:1602; Cleanup per
// actor per tick, Map.cpp:501/570). The opcode table itself is OPCODE_HANDLERS
// in spells.js, injected via the constructor so this module stays free of the
// handler side's dependencies.
//
// Known deviations (stated per AGENTS.md rule 1):
// - GemRB stores effects by value in a std::vector and compares whole records
//   for removal (EffectQueue.cpp:415 `fx == *newfx` via Effect's operator==);
//   we hold the record objects and remove by identity. Behaviorally equal for
//   our single-writer (spells.js) call sites.
// - No CheckImmunity/MagicResistance/saves here (stat system pending; spells.js
//   keeps the probability roll for RNG-stream parity).
// - Interface::ApplyEffectQueue's target fan-out/area targeting/projectile
//   carriage is pending; spells.js applies to the preset target directly.

import { DEFAULT_TICKS_PER_SEC } from "./time.js";

/**
 * FX_DURATION_* timing modes (Effect.h:33-48). The 0x1000 bit marks an
 * already-absolute duration (FX_DURATION_ABSOLUTE, EffectQueue.h:42).
 */
export const FX_DURATION = Object.freeze({
	INSTANT_LIMITED: 0,
	INSTANT_PERMANENT: 1,
	INSTANT_WHILE_EQUIPPED: 2,
	DELAY_LIMITED: 3,
	DELAY_PERMANENT: 4,
	DELAY_UNSAVED: 5,
	DELAY_LIMITED_PENDING: 6,
	AFTER_EXPIRES: 7,
	PERMANENT_UNSAVED: 8,
	INSTANT_PERMANENT_AFTER_BONUSES: 9,
	INSTANT_LIMITED_TICKS: 10,
	JUST_EXPIRED: 11,
	ABSOLUTE: 0x1000,
});

/** FX_RESULT codes (EffectQueue.h:31-40). */
export const FX_RESULT = Object.freeze({
	ABORT: 0,
	APPLIED: 1,
	PERMANENT: 2,
	NOT_APPLIED: 3,
	INSERT: 4,
	/**
	 * Explicit unconditional tombstone — identical to ABORT/NOT_APPLIED since
	 * round 234 restored the upstream semantics (EffectQueue.cpp:1250–1255:
	 * both results set FX_DURATION_JUST_EXPIRED on ANY timing mode). Kept as
	 * a separate code for handler readability (e.g. fx_set_poisoned_state's
	 * spent percentage pool, FXOpcodes.cpp:1961).
	 */
	REMOVE: 5,
});

/** Globals::MAX_EFFECTS (EffectQueue.h:194): opcode ids at/above this are
 * rejected outright — tombstone + FX_NOT_APPLIED (EffectQueue.cpp:1135–1138). */
export const MAX_EFFECTS = 512;

/** EFFECT_REINIT_ON_LOAD opcodes (EffectQueue.h:150 flag; FXOpcodes.cpp EffectDesc):
 * MoveToArea (186), PlayVisualEffect (215), Protection:Weapons (120). On save load
 * their first apply is re-run (EffectQueue.cpp:431-444) because decoded state (e.g.
 * op120's Parameter3/4) is not part of the CRE effect record. Only op120 is ported. */
export const REINIT_ON_LOAD = new Set([120, 186, 215]);

/** EFFECT_NO_ACTOR opcodes (EffectQueue.h:150 flag) — the BG2 set, resolved from
 * gemrb/unhardcoded/bg2/effects.ids (the `effects` symbol table, hex opcode → name,
 * Globals::Init EffectQueue.cpp:85-106) cross-referenced with the FXOpcodes.cpp
 * EffectDesc EFFECT_NO_ACTOR flags. A targetless apply of any other opcode is skipped
 * (EffectQueue.cpp:1235-1238). Crash/AlterAnimation/Unknown are not BG2 opcodes. */
export const NO_ACTOR = new Set([
	67, 117, 120, 125, 127, 146, 152, 168, 174, 177, 180, 253, 254, 265, 269, 273, 298, 304, 320,
]);

// fx_relative[MAX_TIMING_MODE] — "duration is relative and must be prepared"
// (EffectQueue.cpp:260; modes 0, 3, 4, 5, 10). Indexed by the *full* word so
// FX_DURATION_ABSOLUTE (0x1000 ≥ 12) is out of range → false (:263-266
// bounds-checks before indexing; NeedPrepare).
const FX_RELATIVE = [true, false, false, true, true, true, false, false, false, false, true, false];

// fx_prepared: TimingType per mode — how DelayType classifies the mode
// (EffectQueue.cpp:270-277; DelayType masks `& 0xff`, :279-282).
const TIMING_TYPE = Object.freeze([
	"duration", // 0 INSTANT_LIMITED
	"permanent", // 1 INSTANT_PERMANENT
	"permanent", // 2 INSTANT_WHILE_EQUIPPED
	"delayed", // 3 DELAY_LIMITED
	"delayed", // 4 DELAY_PERMANENT
	"delayed", // 5 DELAY_UNSAVED
	"delayed", // 6 DELAY_LIMITED_PENDING
	"delayed", // 7 AFTER_EXPIRES
	"permanent", // 8 PERMANENT_UNSAVED
	"permanent", // 9 INSTANT_PERMANENT_AFTER_BONUSES
	"duration", // 10 INSTANT_LIMITED_TICKS
	"permanent", // 11 JUST_EXPIRED
]);

// fx_triggered: post-trigger mode of a delayed effect (EffectQueue.cpp:290-294;
// TriggeredEffect() takes an ieByte — the 0x1000 ABSOLUTE bit is dropped on the
// transition, EffectQueue.cpp:301-306).
const FX_TRIGGERED = Object.freeze([11, 1, 2, 0, 1, 8, 0, 11, 8, 9, 11, 11]);

// fx_removable[MAX_TIMING_MODE] (EffectQueue.cpp:286-289; IsRemovable returns
// true for out-of-range modes). Governs dispel/remove-magic eligibility.
const FX_REMOVABLE = [true, true, false, true, true, false, true, true, false, false, true, true];

// fx_equipped[MAX_TIMING_MODE] (EffectQueue.cpp:250-257): IsEquipped — the
// modes an equipping feature block uses (INSTANT_WHILE_EQUIPPED 2,
// DELAY_UNSAVED 5, PERMANENT_UNSAVED 8): they live on the fx queue *while
// the item is equipped* and expire when it is removed (RemoveEquippingEffects).
const FX_EQUIPPED = [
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

/** NeedPrepare: timing mode whose duration is relative seconds (EffectQueue.cpp:263-267). */
export function needPrepare(timingMode) {
	return timingMode >= FX_RELATIVE.length ? false : FX_RELATIVE[timingMode];
}

/** DelayType(mode & 0xff) — TimingType classification (EffectQueue.cpp:279-282). */
export function delayType(timingMode) {
	return TIMING_TYPE[timingMode & 0xff];
}

/** TriggeredEffect(mode) as ieByte — loses the ABSOLUTE 0x1000 flag (EffectQueue.cpp:301-306). */
export function triggeredEffect(timingMode) {
	const mode = timingMode & 0xff; // C++ narrows the ieWord argument to ieByte
	return mode >= FX_TRIGGERED.length ? false : FX_TRIGGERED[mode];
}

/** IsRemovable(mode) (EffectQueue.cpp:296-299). */
export function isRemovable(timingMode) {
	return timingMode >= FX_REMOVABLE.length ? true : FX_REMOVABLE[timingMode];
}

/** IsEquipped(mode) (EffectQueue.cpp:251-257; out-of-range modes are false, unlike IsRemovable). */
export function isEquippedTiming(timingMode) {
	return timingMode < FX_EQUIPPED.length && FX_EQUIPPED[timingMode];
}

/**
 * Effect::PrepareDuration (Effect.cpp:181-184): relative seconds → absolute
 * GameTime ticks; `Duration ? Duration*tps : 1` makes 0-duration effects
 * expire exactly one tick after they were applied (applied once).
 */
export function prepareDuration(fx, gameTime, ticksPerSec) {
	fx.duration = (fx.duration ? fx.duration * ticksPerSec : 1) + gameTime;
}

/**
 * The per-actor fx queue. `owner` is the actor it lives on (refresh re-applies
 * effects against it; GemRB passes it as the ApplyEffect `target`).
 */
export class EffectQueue {
	/**
	 * @param {Record<number, Function>} handlers opcode → handler table (GemRB's
	 *   `globals.Opcodes[fx->Opcode]`, EffectQueue.cpp:1228). Handlers receive
	 *   `(fx, caster, target, game)` and return an FX_RESULT (undefined =
	 *   APPLIED); they must be **idempotent**, because GemRB's per-tick
	 *   RefreshEffects re-applies every live effect every tick (Actor.cpp:2740,
	 *   stat bonuses work off a reset baseline for exactly this reason).
	 * @param {object} owner the actor owning this queue (Actor::fxqueue)
	 */
	constructor(handlers = {}, owner = null) {
		/** @type {Array<object>} live fx records, in insertion order. */
		this.effects = [];
		this.handlers = handlers;
		this.owner = owner;
	}

	/**
	 * EffectQueue::AddEffect — a bare push; persistence is decided by the
	 * caller's apply result (EffectQueue.cpp:407-413).
	 */
	addEffect(fx, insert = false) {
		if (insert) this.effects.unshift(fx);
		else this.effects.push(fx);
	}

	/** EffectQueue::RemoveEffect (EffectQueue.cpp:415-423; identity — see header deviation). */
	removeEffect(fx) {
		const i = this.effects.indexOf(fx);
		if (i < 0) return false;
		this.effects.splice(i, 1);
		return true;
	}

	/**
	 * EffectQueue::Cleanup (EffectQueue.cpp:446-453): *only* sweeps JUST_EXPIRED
	 * tombstones — run per actor every tick from Map::UpdateScripts
	 * (Map.cpp:501; dead/display-only actors too, :570).
	 */
	cleanup() {
		this.effects = this.effects.filter((fx) => (fx.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED);
	}

	/**
	 * EffectQueue::RemoveAllEffects(ieDword opcode) (EffectQueue.cpp:1321–1328):
	 * mark every live effect with this opcode JUST_EXPIRED — the state machine
	 * stops re-applying it immediately and Cleanup() sweeps the tombstone.
	 * This is the removal mechanic Haste/Slow use on each other (upstream does
	 * it by spell resRef; opcode-based is our documented deviation, see
	 * docs/engine/specs/stat-mods.md §"The stacking law").
	 */
	removeAllEffectsByOpcode(opcode) {
		for (const fx of this.effects) {
			if (fx.opcode === opcode) {
				fx.timingMode = FX_DURATION.JUST_EXPIRED; // :1325
			}
		}
	}

	/**
	 * EffectQueue::RemoveAllEffects(const ResRef&) (EffectQueue.cpp): mark every
	 * live effect whose SourceRef matches JUST_EXPIRED. SetModal's None transition
	 * uses it to drop the ModalStateCheck effect's whole source spell (Actor.cpp:6584).
	 * Deviation: the upstream tail also re-undoes the source spell's non-persistent
	 * effects (the multi-header clab case) — unported (no clab system).
	 */
	removeAllEffectsBySource(sourceRef) {
		const want = String(sourceRef ?? "").toUpperCase();
		for (const fx of this.effects) {
			if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue; // MATCH_LIVE_FX
			if (String(fx.sourceRef ?? "").toUpperCase() === want) {
				fx.timingMode = FX_DURATION.JUST_EXPIRED;
			}
		}
	}

	/**
	 * EffectQueue::HasEffect(const EffectRef&) (EffectQueue.cpp): the first live
	 * effect of `opcode`, or null. SetModal reads the ModalStateCheck record to
	 * find its SourceRef (Actor.cpp:6581).
	 */
	hasEffectByOpcode(opcode) {
		for (const fx of this.effects) {
			if (fx.opcode === opcode && (fx.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED) return fx;
		}
		return null;
	}

	/**
	 * EffectQueue::CountEffects (EffectQueue.cpp): the number of live effects of
	 * `opcode`. Used by the charm family to suppress all but the newest charm.
	 */
	countEffects(opcode) {
		let n = 0;
		for (const fx of this.effects) {
			if (fx.opcode === opcode && (fx.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED) n++;
		}
		return n;
	}

	/**
	 * EffectQueue::GetEffectOrder (EffectQueue.cpp:2229): the 1-based position of
	 * `fx2` among the live effects of `opcode` — cnt starts at 1 and increments per
	 * matching live record until fx2 is reached.
	 */
	getEffectOrder(opcode, fx2) {
		let cnt = 1;
		for (const fx of this.effects) {
			if (fx.opcode !== opcode) continue;
			if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue;
			if (fx === fx2) break;
			cnt++;
		}
		return cnt;
	}

	/**
	 * EffectQueue::HasOpcodeWithParam (EffectQueue.cpp): a live (non-tombstoned)
	 * effect of `opcode` whose Parameter2 equals `param2`. MATCH_LIVE_FX excludes
	 * JUST_EXPIRED records. Used by the opcode-immunity gate (op 101).
	 * @returns {object|null}
	 */
	hasOpcodeWithParam(opcode, param2) {
		for (const fx of this.effects) {
			if (fx.opcode !== opcode) continue;
			if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue;
			if ((fx.parameter2 ?? 0) === param2) return fx;
		}
		return null;
	}

	/**
	 * Parameter1 twin of hasOpcodeWithParam: a live effect of `opcode` whose
	 * Parameter1 equals `param1`. Used by the spell-level (minor globe) absorption
	 * gate (op 102 Protection:SpellLevel stores the protected level in Parameter1).
	 * @returns {object|null}
	 */
	hasOpcodeWithParam1(opcode, param1) {
		for (const fx of this.effects) {
			if (fx.opcode !== opcode) continue;
			if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue;
			if ((fx.parameter1 ?? 0) === param1) return fx;
		}
		return null;
	}

	/**
	 * EffectQueue::HasOpcodeWithResource (EffectQueue.cpp): a live effect of
	 * `opcode` whose Resource equals `resource` (case-insensitive ResRef). Used
	 * by the spell-source immunity gate (op 206 Protection:Spell).
	 * @returns {object|null}
	 */
	hasOpcodeWithResource(opcode, resource) {
		const want = String(resource ?? "").toUpperCase();
		if (!want) return null;
		for (const fx of this.effects) {
			if (fx.opcode !== opcode) continue;
			if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue;
			if (String(fx.resource ?? "").toUpperCase() === want) return fx;
		}
		return null;
	}

	/**
	 * EffectQueue::DecreaseParam1OfEffect (EffectQueue.cpp): for every live effect
	 * of `opcode`, subtract `amount` from Parameter1 (clamping at 0). Returns
	 * whether any charge was consumed. Backs the decrementing level immunity
	 * (Spell Shield) and spelltrap gates.
	 */
	decreaseParam1OfEffect(opcode, amount) {
		let found = false;
		for (const fx of this.effects) {
			if (fx.opcode !== opcode) continue;
			if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue;
			const left = fx.parameter1 ?? 0;
			if (left > amount) {
				fx.parameter1 = left - amount;
				found = true;
			} else if (left > 0) {
				fx.parameter1 = 0;
				found = true;
			}
		}
		return found;
	}

	/**
	 * EffectQueue::HasOpcodeWithParamPair (EffectQueue.cpp): a live effect of
	 * `opcode` whose Parameter2 equals `param2` and (when `param1` is non-zero)
	 * whose Parameter1 equals `param1` — 0 is a wildcard for Parameter1. Backs
	 * the spelltrap gate.
	 * @returns {object|null}
	 */
	hasOpcodeWithParamPair(opcode, param1, param2) {
		for (const fx of this.effects) {
			if (fx.opcode !== opcode) continue;
			if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) continue;
			if ((fx.parameter2 ?? 0) !== param2) continue;
			if (param1 && (fx.parameter1 ?? 0) !== param1) continue;
			return fx;
		}
		return null;
	}

	/**
	 * EffectQueue::RemoveEquippingEffects (EffectQueue.cpp:1396–1408): expire
	 * every **equipped** effect of one inventory slot — `slotCode =
	 * 0xffffffff` clears them all (the full-unequip call site is
	 * IniSpawn.cpp:607). Equipped records carry the slot in `inventorySlot`
	 * (the Item::GetEffectBlock InventorySlot stamp, Item.cpp:60). Returns
	 * whether anything was removed; Inventory::RemoveSlotEffects only calls
	 * RefreshEffects when it was true (Inventory.cpp:205–214) — here the map
	 * tick's recompute loop is the RefreshEffects, so callers never need it.
	 */
	removeEquippingEffects(slotCode) {
		let removed = false;
		for (const fx of this.effects) {
			if (!isEquippedTiming(fx.timingMode)) continue; // :1400
			if (slotCode !== 0xffffffff && fx.inventorySlot !== slotCode) continue; // :1402
			fx.timingMode = FX_DURATION.JUST_EXPIRED; // :1404
			// RemoveBonusMemorizations(fx) (:1405) — spell-memorization
			// bonuses, not ported.
			removed = true;
		}
		return removed;
	}

	/**
	 * First application of one fx on `target` (EffectQueue::ApplyEffect's
	 * first_apply path, EffectQueue.cpp:1140-1265 + duration prep :1168-1193).
	 * Returns the FX_RESULT; when the effect did not immediately expire it is
	 * also pushed onto this queue (GemRB copies live effects to the target's
	 * queue, Interface.cpp:3701-3717).
	 */
	applyEffectOnTarget(fx, target, game) {
		const res = this._applyStep(fx, 1, game, target);
		// INSERT effects go to the queue head (AC), the rest to the tail.
		if ((fx.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED) {
			this.addEffect(fx, res === FX_RESULT.INSERT);
		}
		return res;
	}

	/**
	 * EffectQueue::ApplyAllEffects (EffectQueue.cpp:431-444): on save load, re-run
	 * the first apply for REINIT_ON_LOAD opcodes to rebuild decoded state that the
	 * CRE effect record does not carry (op120's Parameter3/4). The handler is re-run
	 * with firstApply=1; the probability/resistance gates are not re-rolled on load.
	 */
	reinitOnLoad(target) {
		for (const fx of this.effects) {
			if (!REINIT_ON_LOAD.has(fx.opcode)) continue;
			fx.firstApply = 1;
			const handler = this.handlers[fx.opcode];
			if (handler) handler(fx, fx.caster ?? null, target, undefined);
			fx.firstApply = 0;
		}
	}

	/**
	 * The per-tick effect pass (Map::UpdateEffects, Map.cpp:1602-1609 →
	 * Actor::RefreshEffects → fxqueue.ApplyAllEffects): re-apply every live
	 * effect, running the trigger/expire state machine first.
	 */
	refresh(game) {
		// Sweep JUST_EXPIRED tombstones first (Map::UpdateScripts Cleanup runs
		// before RefreshEffects each tick, Map.cpp:501) so a removed/cured
		// effect is not re-applied by the pass below.
		this.cleanup();
		for (const fx of this.effects) this._applyStep(fx, 0, game, this.owner);
	}

	/**
	 * One ApplyEffect step minus the gates (probability/resistances live in
	 * spells.js — see header deviations). `firstApply` triggers the
	 * first_apply duration preparation.
	 */
	_applyStep(fx, firstApply, game, target) {
		// EffectQueue.cpp:1129–1131: a tombstoned record never re-applies —
		// the early return is what lets RefreshEffects run before the
		// UpdateScripts Cleanup sweep without resurrecting removed effects.
		if ((fx.timingMode & 0xff) === FX_DURATION.JUST_EXPIRED) return FX_RESULT.NOT_APPLIED;
		// EffectQueue.cpp:1135–1138: out-of-range opcode → tombstone + refuse.
		if (fx.opcode >= MAX_EFFECTS) {
			fx.timingMode = FX_DURATION.JUST_EXPIRED;
			return FX_RESULT.NOT_APPLIED;
		}
		const gameTime = game.gameTime;
		const tps = game.time?.ticksPerSec ?? DEFAULT_TICKS_PER_SEC;

		if (firstApply) {
			// EffectQueue.cpp:1168-1194: relative-duration modes convert their
			// seconds to absolute GameTime ticks on first apply.
			if (needPrepare(fx.timingMode)) {
				fx.secondaryDelay = fx.duration; // :1170-1171 (onset delay, kept for re-prepare)
				let inTicks = false; // :1172
				// GemRB runs two INDEPENDENT if-chains here (:1173 and :1180) —
				// the INSTANT_LIMITED → ABSOLUTE rewrite at :1173 deliberately
				// falls through to the else-branch at :1192 (PrepareDuration).
				if (fx.timingMode === FX_DURATION.INSTANT_LIMITED) {
					fx.timingMode = FX_DURATION.ABSOLUTE; // :1173-1174
				}
				// pstflags-only override (:1175-1179) skipped — BG2 ruleset.
				if (fx.timingMode === FX_DURATION.INSTANT_LIMITED_TICKS) {
					// :1180-1182: this mode already stores ticks, not seconds
					fx.timingMode = FX_DURATION.ABSOLUTE;
					inTicks = true;
				}
				// pstflags-only inTicks variant (:1183-1188) skipped — BG2 ruleset.
				if (inTicks) {
					fx.duration = (fx.duration ? fx.duration : 1) + gameTime; // :1189-1190
				} else {
					prepareDuration(fx, gameTime, tps); // :1192 (Effect.cpp:181; +1 for 0-duration)
				}
			}
		}

		// Trigger/expire switch (EffectQueue.cpp:1195-1223).
		switch (delayType(fx.timingMode)) {
			case "delayed":
				if (fx.duration > gameTime) return FX_RESULT.NOT_APPLIED; // :1200-1202 not yet fired
				if (needPrepare(fx.timingMode)) {
					// :1204-1209 onset fired: Duration was the onset; the real
					// duration waits in SecondaryDelay, re-prepare it.
					fx.duration = fx.secondaryDelay;
					prepareDuration(fx, gameTime, tps);
				}
				fx.timingMode = triggeredEffect(fx.timingMode); // :1210, e.g. 4→1, 3→0
				break;
			case "duration":
				if (fx.duration <= gameTime) {
					// :1212-1216 tombstone; the handler still runs this pass
					// (comment there: "add a return here if 0-duration shouldn't work")
					fx.timingMode = FX_DURATION.JUST_EXPIRED;
				}
				break;
			case "permanent":
				break; // :1217-1218 nothing to check
			default:
				// :1219-1222 GemRB errors("Unknown delay type") — unreachable:
				// the tables cover every masked mode.
				break;
		}

		// EffectQueue.cpp:1141-1143: first apply marks FirstApply and carries the
		// target position (a point-target position already set upstream is kept).
		if (firstApply) {
			fx.firstApply = 1;
			if (target?.pos && !fx.position) fx.position = { x: target.pos.x, y: target.pos.y };
		}
		// EffectQueue.cpp:1235-1238: a targetless opcode without EFFECT_NO_ACTOR is
		// skipped ("Targetless opcode without EFFECT_NO_ACTOR").
		if (!target && !NO_ACTOR.has(fx.opcode)) return FX_RESULT.NOT_APPLIED;
		// Opcode dispatch (EffectQueue.cpp:1224-1233): `globals.Opcodes[fx->Opcode]`.
		const handler = this.handlers[fx.opcode];
		const res = handler ? handler(fx, fx.caster ?? null, target, game) : FX_RESULT.ABORT;
		fx.firstApply = 0; // cleared after the handler (EffectQueue.cpp:1253)

		// Result bookkeeping (EffectQueue.cpp:1240-1283).
		switch (res) {
			case FX_RESULT.INSERT:
			case FX_RESULT.PERMANENT:
				// :1264-1274 "don't stick around if executed permanently"
				if ((fx.timingMode & 0xff) === FX_DURATION.INSTANT_PERMANENT) {
					fx.timingMode = FX_DURATION.JUST_EXPIRED;
				}
				break;
			case FX_RESULT.REMOVE:
			case FX_RESULT.ABORT:
			case FX_RESULT.NOT_APPLIED:
				// EffectQueue.cpp:1250-1255 "instant effect, pending removal":
				// UNCONDITIONAL tombstone on any timing mode (round 234 restored
				// the upstream semantics — the old keep-alive deviation mis-cited
				// the Slow two-pass cancellation, which actually survives via
				// FX_PERMANENT, FXOpcodes.cpp:2270 + EffectQueue.cpp:1264-1274).
				// Damage (FXOpcodes.cpp:1412), duplicate Slow (:2264), dead-target
				// poison (:1924) and unknown opcodes all die here like upstream.
				fx.timingMode = FX_DURATION.JUST_EXPIRED;
				break;
			default:
				break; // APPLIED: normal, keep as-is
		}
		return res;
	}
}
