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
// The MATCH_* macros become predicate helpers; the timing helpers mask the
// low byte (upstream takes ieByte, truncating the ABSOLUTE 0x1000 bit).

import { Effect, FX_DURATION } from "./Effect.js";
import { Point } from "./Region.js";

// --- FX_RESULT (EffectQueue.h:33–42) ---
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

// --- timing classification (EffectQueue.cpp:267–305) ---
export const TimingType = Object.freeze({ Invalid: -1, Permanent: 0, Delayed: 1, Duration: 2 });

const MAX_TIMING_MODE = FX_DURATION.JUST_EXPIRED + 1; // 12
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

export function delayType(timingmode) {
	const t = timingmode & 0xff;
	if (t >= MAX_TIMING_MODE) return TimingType.Invalid;
	return fx_prepared[t];
}
export function isRemovable(timingmode) {
	const t = timingmode & 0xff;
	if (t >= MAX_TIMING_MODE) return true;
	return fx_removable[t];
}
export function isLive(timingmode) {
	const t = timingmode & 0xff;
	if (t >= MAX_TIMING_MODE) return false;
	return fx_live[t];
}
export function triggeredEffect(timingmode) {
	const t = timingmode & 0xff;
	if (t >= MAX_TIMING_MODE) return false;
	return fx_triggered[t];
}
export function needPrepare(timingmode) {
	const t = timingmode & 0xff;
	if (t >= MAX_TIMING_MODE) return false;
	return fx_relative[t];
}
export function isEquipped(timingmode) {
	const t = timingmode & 0xff;
	if (t >= MAX_TIMING_MODE) return false;
	return fx_equipped[t];
}

/** EffectQueue (EffectQueue.h:225–387). */
export class EffectQueue {
	constructor(services = {}) {
		this.effects = [];
		this.Owner = null;
		this.services = services;
	}

	svc() {
		return {
			resolveEffect: (ref) => (typeof ref === "number" ? ref : ref.opcode),
			getGameTime: () => 0,
			defaultTicksPerSec: 15,
			opcodeFlags: () => 0,
			getOpcodeDesc: () => null, // { flags, fn, strref } | null
			checkResistances: () => -1,
			attackedBy: () => {},
			displayString: () => {},
			hasOpcodeWithSource: () => false,
			hasEffectWithParamPair: () => null,
			pstflags: false,
			applyEffect: () => FX_RESULT.APPLIED,
			...this.services,
		};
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

	/** AddEffect(fx, insert) (EffectQueue.cpp:407–415). */
	addEffect(fx, insert = false) {
		if (insert) this.effects.unshift(fx);
		else this.effects.push(fx);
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

	/** CreateEffect (EffectQueue.cpp:307–322). */
	createEffect(opcode, param1, param2, timing) {
		if (opcode === 0xffffffff) return null;
		const fx = new Effect();
		fx.Target = 1; // FX_TARGET_SELF
		fx.Opcode = opcode;
		fx.ProbabilityRangeMax = 100;
		fx.Parameter1 = param1;
		fx.Parameter2 = param2;
		fx.TimingMode = timing;
		fx.Pos.invalidate();
		return fx;
	}

	/** CreateEffectCopy (EffectQueue.cpp:369–379). */
	createEffectCopy(oldfx, opcode, param1, param2) {
		if (opcode === 0xffffffff) return null;
		const fx = oldfx.clone();
		fx.Opcode = opcode;
		fx.Parameter1 = param1;
		fx.Parameter2 = param2;
		return fx;
	}

	/** ModifyAllEffectSources (EffectQueue.cpp:349–354). */
	modifyAllEffectSources(source) {
		for (const fx of this.effects) fx.Source = new Point(source.x, source.y);
	}

	// --- query family (MATCH_OPCODE + MATCH_LIVE_FX [+ params]) ---

	/** HasOpcode (EffectQueue.cpp:1731–1740). */
	hasOpcode(opcode) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			return fx;
		}
		return null;
	}

	/** HasEffect (EffectQueue.cpp:1742–1749) — EffectRef or opcode. */
	hasEffect(ref) {
		const opcode = this.svc().resolveEffect(ref);
		if (opcode < 0) return null;
		return this.hasOpcode(opcode);
	}

	/** HasOpcodeWithParam (EffectQueue.cpp:1772–1782). */
	hasOpcodeWithParam(opcode, param2) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx.Parameter2 !== param2) continue;
			return fx;
		}
		return null;
	}

	hasEffectWithParam(ref, param2) {
		const opcode = this.svc().resolveEffect(ref);
		if (opcode < 0) return null;
		return this.hasOpcodeWithParam(opcode, param2);
	}

	/** HasOpcodeWithParamPair (EffectQueue.cpp:1795–1809) — param1 0 wildcard. */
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

	/** HasEffectWithResource (EffectQueue.cpp:2081). */
	hasOpcodeWithResource(opcode, resource) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			if (fx.Resource !== resource) continue;
			return fx;
		}
		return null;
	}

	/** CountEffects (EffectQueue.cpp:2211–2228) — 0xffffffff wildcards. */
	countEffects(opcode, param1 = 0xffffffff, param2 = 0xffffffff, resource = "", source = "") {
		let cnt = 0;
		for (const fx of this.effects) {
			if (opcode !== 0xffffffff && fx.Opcode !== opcode) continue;
			if (param1 !== 0xffffffff && fx.Parameter1 !== param1) continue;
			if (param2 !== 0xffffffff && fx.Parameter2 !== param2) continue;
			if (resource !== "" && fx.Resource !== resource) continue;
			if (source !== "" && fx.SourceRef !== source) continue;
			cnt++;
		}
		return cnt;
	}

	// --- removal (mark JUST_EXPIRED; Cleanup sweeps) ---

	/** RemoveAllEffects(opcode) (EffectQueue.cpp:1321–1329). */
	removeAllEffects(opcode) {
		for (const fx of this.effects) {
			if (fx.Opcode !== opcode) continue;
			if (!isLive(fx.TimingMode)) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** RemoveAllEffectsWithProjectile (EffectQueue.cpp:1411–1419). */
	removeAllEffectsWithProjectile(projectile) {
		for (const fx of this.effects) {
			if (fx.Projectile !== projectile) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** RemoveEquippingEffects (EffectQueue.cpp:1396–1409). */
	removeEquippingEffects(slotCode) {
		let removed = false;
		for (const fx of this.effects) {
			if (fx.InventorySlot !== slotCode) continue;
			if ((fx.TimingMode & 0xff) !== FX_DURATION.INSTANT_WHILE_EQUIPPED) continue;
			fx.TimingMode = FX_DURATION.JUST_EXPIRED;
			removed = true;
		}
		return removed;
	}

	/** RemoveExpiredEffects (EffectQueue.cpp:1623–1642). */
	removeExpiredEffects(futuretime) {
		const { getGameTime } = this.svc();
		let gameTime = getGameTime();
		if (gameTime + futuretime < gameTime)
			gameTime = 0xffffffff; // overflow guard
		else gameTime += futuretime;
		for (const fx of this.effects) {
			if (delayType(fx.TimingMode) !== TimingType.Permanent && fx.Duration <= gameTime) {
				fx.TimingMode = FX_DURATION.JUST_EXPIRED;
			}
		}
	}

	/** RemoveAllNonPermanentEffects (EffectQueue.cpp:1644–1653). */
	removeAllNonPermanentEffects() {
		for (const fx of this.effects) {
			if (isRemovable(fx.TimingMode)) fx.TimingMode = FX_DURATION.JUST_EXPIRED;
		}
	}

	/** Cleanup (EffectQueue.cpp:446–456) — sweep JUST_EXPIRED tombstones. */
	cleanup() {
		this.effects = this.effects.filter((fx) => fx.TimingMode !== FX_DURATION.JUST_EXPIRED);
	}

	/**
	 * ApplyEffect (EffectQueue.cpp:1127–1284) — the timing transition + opcode
	 * dispatch. CheckResistances/AttackedBy/DisplayString/the opcode handler are
	 * injected; the timing law (first-apply preparation, delayed trigger,
	 * duration expiry, result handling) is ported 1:1.
	 */
	applyEffect(target, fx, first_apply = 0, resistance = 0) {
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
				fx.ProbabilityRangeMax = OwnerActor.getSafeStat(fx.ProbabilityRangeMax);
			}
			if (resistance) {
				const resisted = s.checkResistances(fx, target);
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
					fx.Duration = (fx.Duration ? fx.Duration : 1) + GameTime;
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
				break;
		}

		let res = FX_RESULT.ABORT;
		if (fx.Opcode >= MAX_EFFECTS) return res;
		const ed = s.getOpcodeDesc(fx.Opcode);
		if (!ed) return res; // unknown opcode → ABORT
		if (!target && !(ed.flags & EFFECT_FLAGS.NO_ACTOR)) return FX_RESULT.NOT_APPLIED;

		if (target && fx.FirstApply) {
			if (!s.hasEffectWithParamPair(target, fx.Parameter1, 0)) {
				s.displayString(ed.strref, target);
			}
		}

		// tobex SF_LIMIT_EFFECT_STACKING (0x800000)
		if (
			fx.SavingThrowType & 0x800000 &&
			s.hasOpcodeWithSource(target, fx.Opcode, fx.SourceRef, fx)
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
				break;
		}
		return res;
	}

	/** ApplyAllEffects (EffectQueue.cpp:432–444) — reinit-on-load flag. */
	applyAllEffects(target) {
		const { opcodeFlags, applyEffect } = this.svc();
		for (const fx of this.effects) {
			const first = opcodeFlags(fx.Opcode) & EFFECT_FLAGS.REINIT_ON_LOAD ? 1 : 0;
			applyEffect(target, fx, first);
		}
	}
}
