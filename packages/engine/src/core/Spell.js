// GemRB port metadata (generated)
// Upstream: core/Spell.cpp core/Spell.h
// Purpose: Spell implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Spell.h + core/Spell.cpp (round 314, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The .spl record: Spell + SPLExtHeader + the spell usability/type vocabularies.
// Like Item, the global-core reads (SpellTables/splfocus/spldurat, audio,
// ProjectileServer, EffectQueue) arrive via an injected `services` object;
// the logic is ported 1:1 and the wave-2/3 transports plug into the same hooks.
//
// QUIRK KEPT: GetEffectBlock's song branch compares SpellType against
// IE_SPELL_TYPE_SONG = 3 (Spellbook.h:53) — but SpellType holds IE_SPL_* values
// where 3 is PSION and 5 is SONG. The branch therefore fires for psion spells,
// not songs. Upstream bug, GemRB is the oracle — kept and pinned.

import { IE } from "../includes/ie_stats.js";
import { Effect, FX_DURATION, FX_TARGET } from "./Effect.js";
import { GFFlags } from "./globals.js";
import { ieStrRef } from "./ie_types.js";

// --- Spell usability flags (Spell.h:27–40) — exported as SPL_FLAGS to avoid
// colliding with Effect.js's SF save-flag registry (upstream uses SF_ for both).
export const SPL_FLAGS = Object.freeze({
	BREAK_SANCTUARY: 0x200, // EE: force-remove sanctuary
	HOSTILE: 0x400, // bit 18
	NO_LOS: 0x800,
	NOT_INDOORS: 0x2000,
	HLA: 0x4000, // nonmagical ability; ignores dead-magic/wild surge
	TRIGGER: 0x8000,
	NOT_IN_COMBAT: 0x10000, // bit 24 unused
	TARGETS_INVISIBLE: 0x1000000, // tobex/ee
	IGNORES_SILENCE: 0x2000000, // tobex/ee
	SIMPLIFIED_DURATION: 0x40, // relocated bit (iwd2 uses 0x4000)
});

// --- spell types (Spell.h:43–49) ---
export const IE_SPL = Object.freeze({
	ITEM: 0,
	WIZARD: 1,
	PRIEST: 2,
	PSION: 3,
	INNATE: 4,
	SONG: 5,
});
export const NUM_SPELL_TYPES = 6; // not the book types (3 or 11)

/** IE_SPELL_TYPE_SONG (Spellbook.h:53) — the song-branch comparison value (3). */
export const IE_SPELL_TYPE_SONG = 3;

/** BG2 EFFECT_TAMING opcodes (FXOpcodes.cpp EffectDesc flags): Cure:Death 32,
 * FindFamiliar 192, CastFromList 214, CastSpellOnCondition 232,
 * CreateContingency 234, Sequencer:Store 256, Sequencer:Create 257. */
export const TAMING_OPCODES = new Set([32, 192, 214, 232, 234, 256, 257]);

/** SPLExtHeader (Spell.h:55–80). */
export class SPLExtHeader {
	constructor() {
		this.SpellForm = 0;
		this.Hostile = 0;
		this.Location = 0;
		this.unknown2 = 0;
		this.memorisedIcon = "";
		this.Target = 0;
		this.TargetNumber = 0;
		this.Range = 0;
		this.RequiredLevel = 0;
		this.CastingTime = 0;
		this.DiceSides = 0;
		this.DiceThrown = 0;
		this.DamageBonus = 0;
		this.DamageType = 0;
		this.FeatureOffset = 0;
		this.Charges = 0;
		this.ChargeDepletion = 0;
		this.ProjectileAnimation = 0;
		this.features = []; // Effect[]
	}
}

/** Spell (Spell.h:88–163). */
export class Spell {
	constructor() {
		this.ext_headers = [];
		this.casting_features = [];
		this.Name = "";
		this.SpellName = ieStrRef.INVALID;
		this.SpellNameIdentified = ieStrRef.INVALID;
		this.CompletionSound = "";
		this.Flags = 0;
		this.SpellType = 0;
		this.ExclusionSchool = 0;
		this.PriestType = 0;
		this.CastingGraphics = 0;
		this.unknown1 = 0;
		this.PrimaryType = 0;
		this.SecondaryType = 0;
		this.unknown2 = 0;
		this.unknown3 = 0;
		this.unknown4 = 0;
		this.SpellLevel = 0;
		this.unknown5 = 0;
		this.SpellbookIcon = "";
		this.unknown6 = 0;
		this.unknown7 = 0;
		this.unknown8 = 0;
		this.unknown9 = 0;
		this.SpellDesc = ieStrRef.INVALID;
		this.SpellDescIdentified = ieStrRef.INVALID;
		this.unknown10 = 0;
		this.unknown11 = 0;
		this.unknown12 = 0;
		this.ExtHeaderOffset = 0;
		this.FeatureBlockOffset = 0;
		this.CastingFeatureOffset = 0;
		this.CastingFeatureCount = 0;
		// IWD2 only
		this.TimePerLevel = 0;
		this.TimeConstant = 0;
		this.unknown13 = new Uint8Array(14);
		// derived
		this.CastingSound = 0;
	}

	/** GetExtHeader (Spell.h:127–137) — simplified duration always header 0. */
	getExtHeader(which) {
		let idx = which;
		if (this.Flags & SPL_FLAGS.SIMPLIFIED_DURATION) idx = 0;
		if (this.ext_headers.length <= idx) return null;
		return this.ext_headers[idx];
	}

	/** GetHeaderIndexFromLevel (Spell.cpp:66–79) — wanted level → block index. */
	getHeaderIndexFromLevel(level) {
		if (level < 0 || this.ext_headers.length === 0) return -1;
		if (this.Flags & SPL_FLAGS.SIMPLIFIED_DURATION) return level;
		for (let i = 0; i < this.ext_headers.length - 1; i++) {
			if (this.ext_headers[i + 1].RequiredLevel > level) return i;
		}
		return this.ext_headers.length - 1;
	}

	/**
	 * GetCastingDistance (Spell.cpp:288–313) — min(header Range, visual range);
	 * TARGET_DEAD → 0x7fffffff; level floored at 1; no actor → level 0 → 1.
	 * `sender` = { GetVisualRange(), Type, GetCasterLevel(spellType) }.
	 */
	getCastingDistance(sender) {
		let level = 0;
		const limit = sender.GetVisualRange();
		if (sender.Type === 0) {
			// ST_ACTOR
			level = sender.GetCasterLevel(this.SpellType);
		}
		if (level < 1) level = 1;
		const idx = this.getHeaderIndexFromLevel(level);
		const seh = this.getExtHeader(idx);
		if (!seh) return 0;
		if (seh.Target === 3) return 0x7fffffff; // TARGET_DEAD
		return Math.min(seh.Range, limit);
	}

	/** ContainsDamageOpcode (Spell.cpp:315–328) — simplified breaks after header 0. */
	containsDamageOpcode(services = {}) {
		const damageOpcode = services.damageOpcode ?? 12; // bg2 Damage = 0xc
		for (const header of this.ext_headers) {
			for (const fx of header.features) {
				if (fx.Opcode === damageOpcode) return true;
			}
			if (this.Flags & SPL_FLAGS.SIMPLIFIED_DURATION) break; // iwd2: one header
		}
		return false;
	}

	/** ContainsTamingOpcode (Spell.cpp:330–341) — ignores casting_features. */
	containsTamingOpcode(services = {}) {
		const isTaming = services.isTamingOpcode ?? ((op) => TAMING_OPCODES.has(op));
		for (const header of this.ext_headers) {
			for (const fx of header.features) {
				if (isTaming(fx.Opcode)) return true;
			}
		}
		return false;
	}

	/**
	 * GetEffectBlock (Spell.cpp:188–280) — the casting/header feature block.
	 * block_index -1 → casting features (count = CastingFeatureCount); else the
	 * header's features (simplified duration → header 0). Stamps CasterLevel,
	 * InventorySlot 0xffff (spell vs item discriminator), SourceFlags = Flags
	 * (+SF_HOSTILE for damage unless PST-friendly), CasterID, SpellLevel; applies
	 * the simplified-duration / PST duration hacks, the stat-based duration
	 * modifier, spell focus bonuses, target override, and the SELF split.
	 * `services`: { damageOpcode, pstflags, spellfocus[], spldurat(name)→row,
	 * round_sec, overrideTarget, applyEffectQueue, makeQueue, resolveEffect,
	 * hasEffectWithParam(caster, opcode, param) }.
	 */
	getEffectBlock(self, pos, block_index, level, pro = 0, services = {}) {
		const {
			damageOpcode = 12,
			pstflags = false,
			spellfocus = [],
			spldurat = () => null,
			round_sec = 6,
			overrideTarget = () => false,
			applyEffectQueue = () => {},
			makeQueue = defaultQueue,
			resolveEffect = () => 0,
			hasEffectWithParam = () => null,
		} = services;

		let pstFriendly = false;
		let features;
		let count;
		const caster = self && self.Type === 0 ? self : null;

		if (block_index >= 0) {
			if (this.Flags & SPL_FLAGS.SIMPLIFIED_DURATION) {
				features = this.ext_headers[0].features;
				count = features.length;
			} else {
				features = this.ext_headers[block_index].features;
				count = features.length;
				if (pstflags && !(this.ext_headers[block_index].Hostile & 4)) {
					pstFriendly = true;
				}
			}
		} else {
			features = this.casting_features;
			count = this.CastingFeatureCount;
		}

		const fxqueue = makeQueue();
		const selfqueue = makeQueue();

		for (let i = 0; i < count; i++) {
			const fx = features[i];
			fx.CasterLevel = level;
			// hack the effect according to Level
			if (this.Flags & SPL_FLAGS.SIMPLIFIED_DURATION && block_index >= 0 && fx.hasDuration()) {
				fx.Duration = (this.TimePerLevel * block_index + this.TimeConstant) * round_sec;
			} else if (pstflags) {
				adjustPSTDurations(this, fx, i, spldurat);
			}
			fx.InventorySlot = 0xffff; // discern spell from item effect
			fx.SourceFlags = this.Flags;
			if (fx.Opcode === damageOpcode && !pstFriendly) {
				fx.SourceFlags |= SPL_FLAGS.HOSTILE;
			}
			// upstream-cased mocks and the engine's camelCase actors both work
			fx.CasterID = self ? (self.GetGlobalID?.() ?? self.getGlobalID()) : 0;
			fx.SpellLevel = this.SpellLevel;

			// stat-based spell duration modifier
			if (caster) {
				let factor = 0;
				if (this.SpellType === IE_SPL.WIZARD) {
					factor = caster.Modified[IE.IE_SPELLDURATIONMODMAGE];
				} else if (this.SpellType === IE_SPL.PRIEST) {
					factor = caster.Modified[IE.IE_SPELLDURATIONMODPRIEST];
				} else if (this.SpellType === IE_SPELL_TYPE_SONG) {
					// QUIRK: IE_SPELL_TYPE_SONG=3 matches PSION, not SONG=5
					const durFx = hasEffectWithParam(caster, resolveEffect("SpellDurationModifier"), 2);
					factor = durFx ? durFx.Parameter1 : 0;
				}
				if (factor) {
					fx.Duration = Math.trunc((fx.Duration * factor) / 100);
				}
				addSpellFocusBonus(fx, caster, spellfocus);
			}

			// item revisions: fx_cast_spell with no target set
			if (fx.Target === FX_TARGET.UNKNOWN) fx.Target = FX_TARGET.PRESET;
			if (fx.Target !== FX_TARGET.PRESET && overrideTarget(fx)) {
				fx.Target = FX_TARGET.PRESET;
			}
			if (fx.Target === FX_TARGET.SELF) {
				fx.Projectile = 0;
				fx.Pos = pos;
				selfqueue.addEffect(fx.clone());
			} else {
				fx.Projectile = pro;
				fxqueue.addEffect(fx.clone());
			}
		}
		if (self && selfqueue.getEffectsCount()) {
			applyEffectQueue(selfqueue, caster, self);
		}
		return fxqueue;
	}

	/**
	 * AddCastingGlow (Spell.cpp:81–137) — the casting sound resource naming
	 * (BG2 CHA_ vs BG1 CAS_) + the CastingGlow effect (op 140, ABSOLUTE).
	 * `services`: { hasFeature, playDirectional, gameTime, createEffect }.
	 * `fxqueue` carries getOwner() → the caster actor.
	 */
	addCastingGlow(fxqueue, duration, gender, services = {}) {
		const {
			hasFeature = () => true,
			playDirectional = () => 0,
			gameTime = 0,
			createEffect = defaultCreateEffect,
		} = services;
		const cgsound = this.CastingSound;
		if (cgsound >= 0 && duration > 1) {
			let g;
			let t;
			let resource;
			if (cgsound & 0x100) {
				// bg2 style: background sound unless duration > 3
				g = "s";
				if (duration > 3) {
					switch (gender) {
						case IE.SEX_MALE:
						case IE.SEX_SUMMON_DEMON:
							g = "m";
							break;
						case IE.SEX_FEMALE:
						case IE.SEX_BOTH:
							g = "f";
							break;
						default:
							break;
					}
				}
			} else {
				// how style: no pure background sound
				g = gender === IE.SEX_FEMALE ? "f" : "m";
			}
			t = this.SpellType === IE_SPL.PRIEST ? "p" : "m";
			if (!hasFeature(GFFlags.CASTING_SOUNDS) && !hasFeature(GFFlags.CASTING_SOUNDS2)) {
				// bg1: CAS_P{t}{min(cgsound,9)}{g}
				resource = `CAS_P${t}${Math.min(cgsound, 9)}${g}`;
			} else {
				resource = `CHA_${g}${t}${String(Math.min(cgsound & 0xff, 99)).padStart(2, "0")}`;
			}
			const caster = fxqueue.getOwner();
			if (caster) {
				const orient = caster.GetOrientation?.() ?? caster.getOrientation();
				caster.castingSound = playDirectional(resource, caster.Pos, orient);
			}
		}
		// CastingGlow = op 140 (bg2/effects.ids), ABSOLUTE timing
		const fx = createEffect(140, 0, this.CastingGraphics, FX_DURATION.ABSOLUTE);
		fx.Duration = gameTime + duration;
		fx.InventorySlot = 0xffff;
		fx.Projectile = 0;
		fxqueue.addEffect(fx);
	}

	/**
	 * GetProjectile (Spell.cpp:282–286 + the scorcher hardcode) — services:
	 * { getProjectileByIndex, hasFeature, createEffect }. The iwd scorcher
	 * (ProjectileAnimation 108, PEF_LINE) gets a 3d6 damage payload if missing.
	 */
	getProjectile(self, header, level, target, services = {}) {
		const {
			getProjectileByIndex = () => null,
			hasFeature = () => false,
			createEffect = defaultCreateEffect,
		} = services;
		const seh = this.getExtHeader(header);
		if (!seh) return null;
		const pro = getProjectileByIndex(seh.ProjectileAnimation);
		if (!pro) return null;
		if (seh.features.length) {
			pro.SetEffects(
				this.getEffectBlock(self, target, header, level, seh.ProjectileAnimation, services),
			);
		}
		if (seh.ProjectileAnimation === 108 && pro.Extension && pro.ExtFlags & PEF_LINE) {
			const fxqueue = pro.GetEffects();
			if (!fxqueue.hasEffect(12)) {
				const fx = createEffect(12, 0, 0x80000, FX_DURATION.INSTANT_PERMANENT);
				fx.DiceThrown = 3;
				fx.DiceSides = 6;
				fx.SavingThrowType = hasFeature(GFFlags.RULES_3ED) ? 8 : 1;
				fx.IsSaveForHalfDamage = 1;
				fx.Target = FX_TARGET.PRESET;
				fxqueue.addEffect(fx);
			}
		}
		pro.Range = this.getCastingDistance(self);
		pro.form = seh.SpellForm;
		return pro;
	}
}

/** PEF_LINE (Projectile.h:80) — solid line source→target (agannazar's scorcher). */
export const PEF_LINE = 16384;

// AdjustPSTDurations (Spell.cpp:139–166) — spldurat.2da override.
function adjustPSTDurations(spl, fx, ignoreFx, spldurat) {
	if (fx.TimingMode !== 0 && fx.TimingMode !== 3) return;
	if (fx.Opcode === 195) return; // fx_tint_screen excluded (spwi308)
	const row = spldurat(spl.Name);
	if (!row) return;
	if (row.skipFx === ignoreFx) return;
	fx.Duration = row.duration + row.perLevel * fx.CasterLevel;
	if (row.maxDuration !== 0) {
		fx.Duration = Math.min(fx.Duration, row.maxDuration);
	}
	if (row.special !== 0) {
		fx.IsVariable = row.special; // onset delay override
	}
}

// AddSpellFocusBonus (Spell.cpp:168–186) — splfocus.2da stat → save bonus.
function addSpellFocusBonus(fx, caster, spellfocus) {
	if (fx.PrimaryType >= spellfocus.length) return;
	const { stat, val1, val2 } = spellfocus[fx.PrimaryType];
	if (stat === 0) return;
	switch (caster.Modified[stat]) {
		case 0:
			break;
		case 1:
			fx.SavingThrowBonus += val1;
			break;
		default:
			fx.SavingThrowBonus += val2;
			break;
	}
}

function defaultQueue() {
	return {
		effects: [],
		addEffect(fx) {
			this.effects.push(fx);
		},
		getEffectsCount() {
			return this.effects.length;
		},
		hasEffect(op) {
			return this.effects.some((fx) => fx.Opcode === op);
		},
	};
}

function defaultCreateEffect(opcode, p1, p2, timing) {
	const fx = new Effect();
	fx.Opcode = opcode;
	fx.Parameter1 = p1;
	fx.Parameter2 = p2;
	fx.TimingMode = timing;
	return fx;
}
