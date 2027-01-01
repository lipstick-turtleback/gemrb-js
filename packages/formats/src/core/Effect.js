// GemRB port metadata (generated)
// Upstream: core/Effect.cpp core/Effect.h
// Purpose: Effect implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Effect.h + core/Effect.cpp (round 313, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The spell/spell-like effect record (== ITMFeature == SPLFeature). Field
// names kept verbatim (PascalCase). The C++ union (ResourceGroup overlaying
// VariableName, Effect.h:101–105) becomes two fields with IsVariable deciding
// which is authoritative — the copy/equals laws are preserved exactly; there
// is no memory overlay in JS (documented deviation).
//
// Pos/Source default to (0,0) like upstream; the IMPORTERS invalidate them
// (EFFImporter.cpp:112–113, EffectQueue.cpp:320) — SetPosition only writes an
// invalid point ("don't modify position in case it was already set").

import { Point } from "./Region.js";

// --- Effect target types (Effect.h:22–32) ---
export const FX_TARGET = Object.freeze({
	UNKNOWN: 0,
	SELF: 1,
	PRESET: 2,
	PARTY: 3,
	ALL: 4,
	ALL_BUT_PARTY: 5,
	OWN_SIDE: 6,
	OTHER_SIDE: 7,
	ALL_BUT_SELF: 8,
	ORIGINAL: 9,
});

// --- Effect duration/timing types (Effect.h:35–48) ---
export const FX_DURATION = Object.freeze({
	INSTANT_LIMITED: 0,
	INSTANT_PERMANENT: 1,
	INSTANT_WHILE_EQUIPPED: 2,
	DELAY_LIMITED: 3, // relative onset (delay) also used as duration; transforms to 0 when applied
	DELAY_PERMANENT: 4, // transforms to 9 (i guess)
	DELAY_UNSAVED: 5, // transforms to 8
	DELAY_LIMITED_PENDING: 6, // absolute onset time and a duration
	AFTER_EXPIRES: 7, // delayed non-permanent (resolves to JUST_EXPIRED)
	PERMANENT_UNSAVED: 8,
	INSTANT_PERMANENT_AFTER_BONUSES: 9, // a special permanent
	INSTANT_LIMITED_TICKS: 10, // same as 0, but in ticks instead of seconds
	JUST_EXPIRED: 11, // internal (INSTANT_LIMITED_TICKS + 1)
	ABSOLUTE: 0x1000, // no need of conversion
});
export const MAX_TIMING_MODE = FX_DURATION.JUST_EXPIRED + 1;

// --- Effect resistance types (Effect.h:51–58) ---
export const FX_RESIST = Object.freeze({
	NO_RESIST_NO_DISPEL: 0,
	CAN_DISPEL: 1,
	CAN_RESIST_CAN_DISPEL: 1,
	NO_RESIST_CAN_DISPEL: 3,
	NO_RESIST_BYPASS_BOUNCE: 4, // EE bit: bypass deflection/reflection/trap
	NO_RESIST_SELF_TARGETED: 8, // EE exploit-fix bit
	SET_BY_ITEM: 0x80000000, // EE bit for opcode 324
});

// --- Effect save flags (ToBEx, EE) (Effect.h:61–66) ---
export const SF = Object.freeze({
	LINE_PRO_NO_PRIMARY: 0x400,
	LINE_PRO_NO_SECONDARY: 0x800,
	LIMIT_EFFECT_STACKING: 0x800000, // internal TobEx bit, set in the importer
	BYPASS_MIRROR_IMAGE: 0x1000000,
	IGNORE_DIFFICULTY: 0x2000000, // EE (TobEx had LIMIT_EFFECT_STACKING here)
});

/**
 * Variable:StoreLocalVariable opcode (bg2/effects.ids:189 = 0xbb). Upstream
 * Persistent() resolves the name through EffectQueue::ResolveEffect; until the
 * engine's EffectQueue lands (wave 3) the BG2 value is the default resolver.
 */
export const FX_VARIABLE_STORE_LOCAL = 0xbb;

/** Effect (Effect.h:87). */
export class Effect {
	constructor() {
		this.Opcode = 0;
		this.Target = 0;
		this.Power = 0; // the effect level
		this.Parameter1 = 0;
		this.Parameter2 = 0;
		this.TimingMode = 0;
		this.unknown2 = 0;
		this.Resistance = 0;
		this.Duration = 0;
		this.ProbabilityRangeMax = 0;
		this.ProbabilityRangeMin = 0;
		// union stand-in: resources OR variableName (IsVariable decides)
		this.Resource = "";
		this.Resource2 = ""; // vvc in a lot of effects
		this.Resource3 = "";
		this.Resource4 = "";
		this.VariableName = "";
		this.DiceThrown = 0;
		this.DiceSides = 0;
		this.SavingThrowType = 0;
		this.SavingThrowBonus = 0;
		// IsVariable is the EE "Special" field; in PST: personalized critical
		// type / onset-delay override for FX_DURATION_DELAY_LIMITED (Effect.h:36, :116–117)
		this.IsVariable = 0;
		this.IsSaveForHalfDamage = 0;
		// EFF V2.0 fields
		this.PrimaryType = 0; // school
		this.JeremyIsAnIdiot = 0; // name from the original; used in iwd1 data
		this.MinAffectedLevel = 0;
		this.MaxAffectedLevel = 0;
		this.Parameter3 = 0;
		this.Parameter4 = 0;
		this.Parameter5 = 0;
		this.Parameter6 = 0;
		this.Source = new Point(0, 0);
		this.Pos = new Point(0, 0);
		this.SourceType = 0; // 1-item, 2-spell
		this.SourceRef = "";
		this.SourceFlags = 0;
		this.Projectile = 0;
		this.InventorySlot = 0; // ieDwordSigned
		this.CasterLevel = 0;
		this.FirstApply = 0;
		this.SecondaryType = 0;
		this.SecondaryDelay = 0; // still not sure about this (upstream comment)
		this.CasterID = 0;
		this.RandomValue = 0; // precomputed, not in the IE files
		this.SpellLevel = 0; // Power ≠ source level in iwd2; items stay 0
	}

	/** SetPosition (Effect.cpp:13–18) — only writes an invalid point. */
	setPosition(p) {
		if (this.Pos.isInvalid()) this.Pos = new Point(p.x, p.y);
	}

	/** SetSourcePosition (Effect.cpp:19–24). */
	setSourcePosition(p) {
		if (this.Source.isInvalid()) this.Source = new Point(p.x, p.y);
	}

	/** copy ctor / operator= (Effect.cpp:26–88) — skips unknown2; union branch. */
	clone() {
		const e = new Effect();
		e.Opcode = this.Opcode;
		e.Target = this.Target;
		e.Power = this.Power;
		e.Parameter1 = this.Parameter1;
		e.Parameter2 = this.Parameter2;
		e.TimingMode = this.TimingMode;
		// skip unknown2
		e.Resistance = this.Resistance;
		e.Duration = this.Duration;
		e.ProbabilityRangeMax = this.ProbabilityRangeMax;
		e.ProbabilityRangeMin = this.ProbabilityRangeMin;
		e.DiceThrown = this.DiceThrown;
		e.DiceSides = this.DiceSides;
		e.SavingThrowType = this.SavingThrowType;
		e.SavingThrowBonus = this.SavingThrowBonus;
		e.IsVariable = this.IsVariable;
		e.IsSaveForHalfDamage = this.IsSaveForHalfDamage;
		e.PrimaryType = this.PrimaryType;
		e.JeremyIsAnIdiot = this.JeremyIsAnIdiot;
		e.MinAffectedLevel = this.MinAffectedLevel;
		e.MaxAffectedLevel = this.MaxAffectedLevel;
		e.Parameter3 = this.Parameter3;
		e.Parameter4 = this.Parameter4;
		e.Parameter5 = this.Parameter5;
		e.Parameter6 = this.Parameter6;
		e.Source = new Point(this.Source.x, this.Source.y);
		e.Pos = new Point(this.Pos.x, this.Pos.y);
		e.SourceType = this.SourceType;
		e.SourceRef = this.SourceRef;
		e.SourceFlags = this.SourceFlags;
		e.Projectile = this.Projectile;
		e.InventorySlot = this.InventorySlot;
		e.CasterLevel = this.CasterLevel;
		e.FirstApply = this.FirstApply;
		e.SecondaryType = this.SecondaryType;
		e.SecondaryDelay = this.SecondaryDelay;
		e.CasterID = this.CasterID;
		e.RandomValue = this.RandomValue;
		e.SpellLevel = this.SpellLevel;
		// Effect.cpp:74–79 copies one member of a union or the other, and both are the same bytes. They are two fields here,
		// so both are copied: with one of them, each effect with a "special" number lost its spell (UNIONCOPY-1).
		e.VariableName = this.VariableName;
		e.Resource = this.Resource;
		e.Resource2 = this.Resource2;
		e.Resource3 = this.Resource3;
		e.Resource4 = this.Resource4;
		return e;
	}

	/** operator== (Effect.cpp:90–140) — skips unknown2; union branch. */
	equals(rhs) {
		if (this === rhs) return true;
		if (this.Opcode !== rhs.Opcode) return false;
		if (this.Target !== rhs.Target) return false;
		if (this.Power !== rhs.Power) return false;
		if (this.Parameter1 !== rhs.Parameter1) return false;
		if (this.Parameter2 !== rhs.Parameter2) return false;
		if (this.TimingMode !== rhs.TimingMode) return false;
		// skip unknown2
		if (this.Resistance !== rhs.Resistance) return false;
		if (this.Duration !== rhs.Duration) return false;
		if (this.ProbabilityRangeMax !== rhs.ProbabilityRangeMax) return false;
		if (this.ProbabilityRangeMin !== rhs.ProbabilityRangeMin) return false;
		if (this.DiceThrown !== rhs.DiceThrown) return false;
		if (this.DiceSides !== rhs.DiceSides) return false;
		if (this.SavingThrowType !== rhs.SavingThrowType) return false;
		if (this.SavingThrowBonus !== rhs.SavingThrowBonus) return false;
		if (this.IsVariable !== rhs.IsVariable) return false;
		if (this.IsSaveForHalfDamage !== rhs.IsSaveForHalfDamage) return false;
		if (this.PrimaryType !== rhs.PrimaryType) return false;
		if (this.JeremyIsAnIdiot !== rhs.JeremyIsAnIdiot) return false;
		if (this.MinAffectedLevel !== rhs.MinAffectedLevel) return false;
		if (this.MaxAffectedLevel !== rhs.MaxAffectedLevel) return false;
		if (this.Parameter3 !== rhs.Parameter3) return false;
		if (this.Parameter4 !== rhs.Parameter4) return false;
		if (this.Parameter5 !== rhs.Parameter5) return false;
		if (this.Parameter6 !== rhs.Parameter6) return false;
		if (!this.Source.equals(rhs.Source)) return false;
		if (!this.Pos.equals(rhs.Pos)) return false;
		if (this.SourceType !== rhs.SourceType) return false;
		if (this.SourceRef !== rhs.SourceRef) return false;
		if (this.SourceFlags !== rhs.SourceFlags) return false;
		if (this.Projectile !== rhs.Projectile) return false;
		if (this.InventorySlot !== rhs.InventorySlot) return false;
		if (this.CasterLevel !== rhs.CasterLevel) return false;
		if (this.FirstApply !== rhs.FirstApply) return false;
		if (this.SecondaryType !== rhs.SecondaryType) return false;
		if (this.SecondaryDelay !== rhs.SecondaryDelay) return false;
		if (this.CasterID !== rhs.CasterID) return false;
		if (this.RandomValue !== rhs.RandomValue) return false;
		if (this.SpellLevel !== rhs.SpellLevel) return false;
		// Effect.cpp:128–131 — the `else` binds to the INNER if: a differing variable
		// name is not equal, but a matching one still compares the four resource fields.
		// r1686 W10-FXA-19: the port returned on `IsVariable` alone, so two variable
		// effects with the same name and different resources compared equal — and
		// `equals` drives removeEffect/RemoveEffect.
		if (this.IsVariable && this.VariableName !== rhs.VariableName) return false;
		return (
			this.Resource === rhs.Resource &&
			this.Resource2 === rhs.Resource2 &&
			this.Resource3 === rhs.Resource3 &&
			this.Resource4 === rhs.Resource4
		);
	}

	/**
	 * Identity key of an effect as it sits in a save, for the SL39-F1 claim (port-only).
	 *
	 * Port deviation (owner directive 2026-12-16, SL39-F1; the full reasoning is in
	 * `EffectQueue.claimSavedEffects`). The key must survive a save/load cycle **and** an
	 * application, because the queue's copy has already been applied while the block being
	 * re-applied is still fresh from the item:
	 * - `Duration` is rewritten by `PrepareDuration` (Effect.cpp:181–184);
	 * - `SavingThrowType` by `FixSaveFlags` (EFFImporter.cpp:54–64);
	 * - `Parameter2`…`Parameter6` by the opcode handlers — `fx_protection_from_string` clears
	 *   `Parameter2` (FXOpcodes.cpp:7364–7370), which is exactly what the round-40 measurement
	 *   caught on AR0602's Smoke Mephit (saved `op267` holds `Parameter2` 0, the item block
	 *   134/216);
	 * - `Pos`/`Source`/`CasterID` by `EffectQueue.addEffectToTarget` (:1666–1673).
	 * What a *save* keeps is `EffectMgr::PutEffectV2`'s field list (EFFImporter.cpp:211–266);
	 * this key is the intersection of both, so the claim recognises its own copies without
	 * ever pairing two different equipped-block effects (Parameter1, the resources and the
	 * inventory slot separate them).
	 */
	static savedSignature(fx) {
		return [
			fx.Opcode,
			fx.Target,
			fx.Power,
			fx.Parameter1 >>> 0,
			fx.TimingMode & 0xffff,
			fx.Resource ?? "",
			fx.Resource2 ?? "",
			fx.Resource3 ?? "",
			fx.SourceRef ?? "",
			fx.InventorySlot >>> 0,
		].join("\u0000");
	}

	/** HasDuration (Effect.cpp:135–146) — simplified-duration modes 0/3/4 only. */
	hasDuration() {
		switch (this.TimingMode) {
			case FX_DURATION.INSTANT_LIMITED:
			case FX_DURATION.DELAY_LIMITED:
			case FX_DURATION.DELAY_PERMANENT:
				// NOT INSTANT_LIMITED_TICKS — it's in ticks
				return true;
			default:
				return false;
		}
	}

	/**
	 * Persistent (Effect.cpp:150–178) — must this effect be saved?
	 * Variable:StoreLocalVariable always persists (local-variable effects
	 * self-destruct when processed, but unprocessed ones on global actors must
	 * survive). Equipped/delay-unsaved/permanent-unsaved/just-expired do not.
	 * ABSOLUTE with Duration == gameTime+1 is a continuously-reapplied instant
	 * (bg1 helm04's color effects) — not saved.
	 * `resolveEffect(name)` stands in for EffectQueue::ResolveEffect (wave 3).
	 */
	persistent(gameTime, resolveEffect = () => FX_VARIABLE_STORE_LOCAL) {
		if (this.Opcode === resolveEffect("Variable:StoreLocalVariable")) return true;
		switch (this.TimingMode) {
			case FX_DURATION.INSTANT_WHILE_EQUIPPED:
			case FX_DURATION.DELAY_UNSAVED:
			case FX_DURATION.PERMANENT_UNSAVED:
			case FX_DURATION.JUST_EXPIRED:
				return false;
			default:
				break;
		}
		// Effect.cpp:176 — the gameTime+1 sum is ieDword and wraps at 2^32
		if (this.TimingMode === FX_DURATION.ABSOLUTE && this.Duration === (gameTime + 1) >>> 0)
			return false;
		return true;
	}

	/**
	 * PrepareDuration (Effect.cpp:181–185) — "we add +1 so we can handle
	 * effects with 0 duration (apply once only)". Seconds → ticks via
	 * defaultTicksPerSec (15), then absolute against gameTime.
	 */
	prepareDuration(gameTime, defaultTicksPerSec = 15) {
		// The product and addition wrap modulo 2^32 (Effect.cpp:183).
		const ticks = this.Duration ? Math.imul(this.Duration, defaultTicksPerSec) : 1;
		this.Duration = (ticks + gameTime) >>> 0;
	}
}

/** static EffectQueue::CreateEffect(opcode, …) (EffectQueue.cpp:307–322). Its upstream home
 * is EffectQueue; it lives in this leaf module because Spell.js/Item.js need it and
 * importing EffectQueue.js from them closes EffectQueue → Actor → Selectable → Scriptable
 * before the class-extends chain evaluates. EffectQueue.js re-exports it. */
export function createEffect(opcode, param1, param2, timing) {
	if (opcode === 0xffffffff || opcode < 0) return null;
	const fx = new Effect();
	fx.Target = FX_TARGET.SELF;
	fx.Opcode = opcode;
	fx.ProbabilityRangeMax = 100;
	fx.Parameter1 = param1;
	fx.Parameter2 = param2;
	fx.TimingMode = timing;
	fx.Pos.invalidate();
	return fx;
}
