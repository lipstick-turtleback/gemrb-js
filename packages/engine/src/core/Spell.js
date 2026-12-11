// GemRB port metadata (generated)
// Upstream: core/Spell.cpp core/Spell.h
// Purpose: Spell implementation for core engine behavior.
// Readiness: 100% (ported)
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
import { SClassID } from "../includes/SClassID.js";
import { SFXChannel } from "./Audio/AudioSettings.js";
import { feet2Pixels, ScriptableType } from "./Core.js";
import { Effect, FX_DURATION, FX_TARGET, createEffect as fxCreateEffect } from "./Effect.js";
import { makeDefaultEffectQueue } from "./EffectQueueFactory.js";
import { angleFromPoints } from "./Geometry.js";
import { GFFlags, strtounsigned } from "./globals.js";
import { ieStrRef } from "./ie_types.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";

/** once-per-module latch for the missing-opcodeFlags warning in getEffectBlock (rule 12). */
let presetTargetWarned = false;

import { Point } from "./Region.js";
import { IE_SPELL_TYPE_SONG } from "./Spellbook.js"; // Spellbook.h:53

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

/** BG2 EFFECT_TAMING opcodes (FXOpcodes.cpp EffectDesc flags): Cure:Death 32,
 * FindFamiliar 192, CastFromList 214, CastSpellOnCondition 232,
 * CreateContingency 234, Sequencer:Store 256, Sequencer:Create 257. */
export const TAMING_OPCODES = new Set([32, 192, 214, 232, 234, 256, 257]);

/** SPLExtHeader (Spell.h:56). */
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

// spell resref prefixes by type (GSUtils.cpp:147)
const spellSuffices = ["SPIT", "SPPR", "SPWI", "SPIN", "SPCL"];

/**
 * ResolveSpellName, numeric overload (GSUtils.cpp:167–177) — spell number →
 * resref. Types above 4 fold back to 0 (SPIT), unlike the action overload.
 * JS returns the string instead of writing an out-param.
 */
export function resolveSpellNameFromNumber(number) {
	const n = number >>> 0;
	let type = Math.trunc(n / 1000);
	const spellid = n % 1000;
	if (type > 4) type = 0;
	return spellSuffices[type] + String(spellid).padStart(3, "0");
}

/**
 * ResolveSpellName, action overload (GSUtils.cpp:151–166) — the Spell[RES]
 * polymorphism: an explicit resref0 wins, otherwise int0 encodes type*1000+id
 * and type > 4 FAILS (no fold). GameData::Exists checks the resource sources
 * without opening a spell.
 */
export function resolveSpellName(action, gameData) {
	let spellRes = action.resref0Parameter ?? "";
	if (spellRes === "") {
		const int0 = action.int0Parameter >>> 0;
		const type = Math.trunc(int0 / 1000);
		const spellid = int0 % 1000;
		if (type > 4) return { ok: false, spellRes: "" };
		spellRes = spellSuffices[type] + String(spellid).padStart(3, "0");
	}
	return { ok: spellResourceExists(gameData, spellRes), spellRes };
}

/** Resource-only check (GSUtils.cpp:164, Scriptable.cpp:1221,1243,1477). */
export function spellResourceExists(gameData, spellRef, lookup = gameData) {
	if (typeof gameData?.exists === "function") {
		return gameData.exists(spellRef, SClassID.IE_SPL_CLASS_ID, true);
	}
	// Isolated callers can provide a spell lookup without a resource manager.
	const spell = lookup?.getSpell?.(spellRef, true);
	if (!spell) return false;
	lookup.freeSpell?.(spell, spellRef, false);
	return true;
}

/**
 * ResolveSpellNumber (GSUtils.cpp:178–194) — resref → spell number, the
 * inverse mapping. The prefix must be one of the five suffices; the tail
 * must parse to a nonzero unsigned. 0xffffffff means "not a spell number".
 */
export function resolveSpellNumber(spellRef) {
	// ResRef::Format("{:.4}") truncates; ResRef compares with strnicmp
	// (ie_types.h:104), so the prefix match is case-insensitive.
	const prefix = spellRef.slice(0, 4).toLowerCase();
	for (let i = 0; i < 5; i++) {
		if (prefix === spellSuffices[i].toLowerCase()) {
			const n = strtounsigned(spellRef.slice(4)).val;
			if (!n) return 0xffffffff;
			return i * 1000 + n;
		}
	}
	return 0xffffffff;
}

/**
 * GetSpellDistance (GSUtils.cpp:2019–2046) — the spell's casting distance
 * for the sender; 0x7fffffff marks "no distance needed" (targeting mode 3).
 * With a nonzero target the distance is angle-adjusted to pixels (doors
 * measure from TrapLaunch). Lives here, not GSUtils, so the cast pipeline
 * can use it without the GSUtils import cycle.
 */
export function getSpellDistance(spellRes, sender, target = new Point(), gameData = null) {
	const spl = gameData?.getSpell?.(spellRes) ?? null;
	if (!spl) {
		Log(LogLevel.ERROR, "GameScript", "Spell couldn't be found: {}.", spellRes);
		return 0;
	}
	const dist = spl.getCastingDistance(sender);
	gameData?.freeSpell?.(spl, spellRes, false); // GSUtils.cpp:2029
	// special return values (0x7fffffff = the spell doesn't need distance)
	if (dist > 0xff000000) return 0x7fffffff;
	if (!target.isZero()) {
		const pos = sender.Type === ScriptableType.ST_DOOR ? sender.TrapLaunch : sender.Pos;
		return feet2Pixels(dist, angleFromPoints(pos, target));
	}
	// none of the callers not passing a target care about this
	return 0;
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

	/**
	 * Copy-ctor stand-in (Scriptable.cpp:1348–1349 `Spell spl(*splBase)`) — the cast
	 * pipeline mutates the copy (wild surge target/projectile mods), never
	 * the cached base. Scalars copy by value; headers and features deep-copy.
	 * Port addition: upstream's copy is the compiler-generated `Spell` copy ctor
	 * (Spell.h:89 `Spell() noexcept = default;`), which JS has no equivalent of, so this
	 * method spells that copy out.
	 */
	clone() {
		const copy = new Spell();
		Object.assign(copy, this);
		copy.unknown13 = new Uint8Array(this.unknown13);
		copy.ext_headers = this.ext_headers.map((h) => {
			const nh = new SPLExtHeader();
			Object.assign(nh, h);
			nh.features = h.features.map((f) => f.clone());
			return nh;
		});
		copy.casting_features = this.casting_features.map((f) => f.clone());
		return copy;
	}

	/** GetExtHeader (Spell.h:136–146) — simplified duration always header 0. */
	getExtHeader(which) {
		let idx = which;
		if (this.Flags & SPL_FLAGS.SIMPLIFIED_DURATION) idx = 0;
		if (this.ext_headers.length <= idx) return null;
		return this.ext_headers[idx];
	}

	/** GetHeaderIndexFromLevel (Spell.cpp:62–75) — wanted level → block index. */
	getHeaderIndexFromLevel(level) {
		if (level < 0 || this.ext_headers.length === 0) return -1;
		if (this.Flags & SPL_FLAGS.SIMPLIFIED_DURATION) return level;
		for (let i = 0; i < this.ext_headers.length - 1; i++) {
			if (this.ext_headers[i + 1].RequiredLevel > level) return i;
		}
		return this.ext_headers.length - 1;
	}

	/**
	 * GetCastingDistance (Spell.cpp:330–355) — min(header Range, visual range);
	 * TARGET_DEAD → 0x7fffffff; level floored at 1; no actor → level 0 → 1.
	 * `sender` = { GetVisualRange(), Type, GetCasterLevel(spellType) }.
	 */
	getCastingDistance(sender) {
		let level = 0;
		// upstream-cased mocks and the engine's camelCase actors both work
		const limit = sender.getVisualRange();
		if (sender.Type === 0) {
			// ST_ACTOR
			level = sender.getCasterLevel(this.SpellType);
		}
		if (level < 1) level = 1;
		const idx = this.getHeaderIndexFromLevel(level);
		const seh = this.getExtHeader(idx);
		if (!seh) {
			// Spell.cpp:344–348 logs "Cannot retrieve spell header!!! required header: …,
			// maximum: …" on this path; the port was silent (r1686 W10-FXA-8, rule 12).
			Log(
				LogLevel.ERROR,
				"Spell",
				"Cannot retrieve spell header!!! required header: {}, maximum: {}",
				idx,
				this.ext_headers.length,
			);
			return 0;
		}
		if (seh.Target === 3) return 0x7fffffff; // TARGET_DEAD
		return Math.min(seh.Range, limit);
	}

	/** ContainsDamageOpcode (Spell.cpp:357–371) — simplified breaks after header 0. */
	containsDamageOpcode(services = {}) {
		const damageOpcode = effectRef(services, "damageOpcode"); // Spell.cpp:239
		for (const header of this.ext_headers) {
			for (const fx of header.features) {
				if (fx.Opcode === damageOpcode) return true;
			}
			if (this.Flags & SPL_FLAGS.SIMPLIFIED_DURATION) break; // iwd2: one header
		}
		return false;
	}

	/** ContainsTamingOpcode (Spell.cpp:373–381) — ignores casting_features. */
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
	 * GetEffectBlock (Spell.cpp:189–289) — the casting/header feature block.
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
			damageOpcode = effectRef(services, "damageOpcode"),
			pstflags = false,
			spellfocus = [],
			spldurat = () => null,
			round_sec = services.roundSec?.() ?? 6, // Spell.cpp:222, Interface.cpp:903
			// Spell.cpp:269 → EffectQueue::OverrideTarget (EffectQueue.cpp:2332–2338), the
			// same law as Item.GetEffectBlock: the injected opcode table's
			// EFFECT_PRESET_TARGET bit, warned once when no table is supplied (r1707).
			overrideTarget = (fx) => {
				if (typeof services.opcodeFlags !== "function") {
					if (!presetTargetWarned) {
						presetTargetWarned = true;
						Log(
							LogLevel.WARNING,
							"Spell",
							"getEffectBlock: no opcodeFlags seam; EFFECT_PRESET_TARGET overrides skipped",
						);
					}
					return false;
				}
				return (services.opcodeFlags(fx.Opcode) & 16) /* EFFECT_FLAGS.PRESET_TARGET */ !== 0;
			},
			applyEffectQueue = () => {},
			makeQueue = defaultQueue,
			resolveEffect = () => -1,
			hasEffectWithParam = (actor, opcode, param) =>
				actor.fxqueue?.hasOpcodeWithParam(opcode, param),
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
				const rounds = Math.imul(this.TimePerLevel, block_index) + this.TimeConstant;
				fx.Duration = Math.imul(rounds, round_sec) >>> 0; // Spell.cpp:222 ieDword wrap
			} else if (pstflags) {
				adjustPSTDurations(this, fx, i, spldurat);
			}
			fx.InventorySlot = 0xffff; // discern spell from item effect
			fx.SourceFlags = this.Flags;
			if (fx.Opcode === damageOpcode && !pstFriendly) {
				fx.SourceFlags |= SPL_FLAGS.HOSTILE;
			}
			// upstream-cased mocks and the engine's camelCase actors both work
			fx.CasterID = self ? self.getGlobalID() : 0;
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
					const opcode = resolveEffect("SpellDurationModifier");
					const durFx = opcode >= 0 ? hasEffectWithParam(caster, opcode, 2) : null;
					factor = durFx ? durFx.Parameter1 : 0;
				}
				if (factor) {
					fx.Duration = Math.trunc((Math.imul(fx.Duration, factor) >>> 0) / 100); // Spell.cpp:258 — ieDword*factor wraps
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
	 * AddCastingGlow (Spell.cpp:77–187) — the casting sound resource naming
	 * (BG2 CHA_ vs BG1 CAS_) + the CastingGlow effect (op 140, ABSOLUTE).
	 * `services`: { hasFeature, playDirectional, gameTime, createEffect }. The
	 * directional call is `PlayDirectional(Resource, SFXChannel::Casting, Pos,
	 * Orientation)` (Spell.cpp:126–127) — channel included, so the seam has the
	 * audio player's signature and the casting sound is not silently dropped.
	 * `fxqueue` carries getOwner() → the caster actor.
	 */
	addCastingGlow(fxqueue, duration, gender, services = {}) {
		const {
			hasFeature = () => true,
			playDirectional = () => null,
			gameTime = 0,
			createEffect = fxCreateEffect,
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
				const orient = caster.getOrientation();
				caster.castingSound = playDirectional(resource, SFXChannel.CASTING, caster.Pos, orient); // CHU-86: was `.Casting`
			}
		}
		// CastingGlow (Spell.cpp:129 — effects.ids `fx_casting_glow_ref`), ABSOLUTE timing
		const fx = createEffect(
			effectRef(services, "CastingGlow"),
			0,
			this.CastingGraphics,
			FX_DURATION.ABSOLUTE,
		);
		fx.Duration = (gameTime + duration) >>> 0; // Spell.cpp:130 ieDword wrap
		fx.InventorySlot = 0xffff;
		fx.Projectile = 0;
		fxqueue.addEffect(fx);
	}

	/**
	 * GetProjectile (Spell.cpp:291–328 + the scorcher hardcode) — services:
	 * { getProjectileByIndex, hasFeature, createEffect }. The iwd scorcher
	 * (ProjectileAnimation 108, PEF_LINE) gets a 3d6 damage payload if missing.
	 */
	getProjectile(self, header, level, target, services = {}) {
		const {
			getProjectileByIndex = () => null,
			hasFeature = () => false,
			createEffect = fxCreateEffect,
		} = services;
		const seh = this.getExtHeader(header);
		if (!seh) {
			Log(
				LogLevel.ERROR,
				"Spell",
				"Cannot retrieve spell header!!! required header: {}, maximum: {}",
				header,
				this.ext_headers.length,
			); // Spell.cpp:295
			return null;
		}
		const pro = getProjectileByIndex(seh.ProjectileAnimation);
		if (!pro) return null;
		if (seh.features.length) {
			const block = this.getEffectBlock(
				self,
				target,
				header,
				level,
				seh.ProjectileAnimation,
				services,
			);
			if (pro.SetEffects) pro.SetEffects(block);
			else pro.setEffects(block);
		}
		if (seh.ProjectileAnimation === 108 && pro.Extension && pro.ExtFlags & PEF_LINE) {
			const fxqueue = pro.getEffects();
			const damageOpcode = effectRef(services, "damageOpcode"); // Spell.cpp:307–312 dmgRef
			if (!fxqueue.hasEffect(damageOpcode)) {
				const fx = createEffect(damageOpcode, 0, 0x80000, FX_DURATION.INSTANT_PERMANENT);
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

// AdjustPSTDurations (Spell.cpp:137–161) — spldurat.2da override.
function adjustPSTDurations(spl, fx, ignoreFx, spldurat) {
	if (fx.TimingMode !== 0 && fx.TimingMode !== 3) return;
	if (fx.Opcode === 195) return; // fx_tint_screen excluded (spwi308)
	const row = spldurat(spl.Name);
	if (!row) return;
	if (row.skipFx === ignoreFx) return;
	fx.Duration = (row.duration + Math.imul(row.perLevel, fx.CasterLevel)) >>> 0; // Spell.cpp:152–153 ieDword wrap
	if (row.maxDuration !== 0) {
		fx.Duration = Math.min(fx.Duration, row.maxDuration);
	}
	if (row.special !== 0) {
		fx.IsVariable = row.special; // onset delay override
	}
}

/**
 * SpellTables::Get() (Spell.cpp:28–68) — the once-per-core statics `GetEffectBlock` reads: the
 * `Damage` EffectRef, the PST state-flags feature, the `splfocus` save-bonus matrix (built once in
 * the C++ constructor from `gamedata->LoadTable("splfocus")`, :45–58) and the `spldurat` row lookup
 * (`AdjustPSTDurations`, :140 — upstream loads that table on every call and answers nothing when it
 * or the row is missing).
 *
 * Every `getEffectBlock` call site injects this bag: boot's `fxServices`, the per-actor services the
 * cfb path in `Scriptable::CastSpell` spreads, and the two IWD2 opcode contexts. None of them
 * supplied `spellfocus`/`spldurat`, and the actor bag had no `pstflags` either, so PST's only
 * duration/onset override and IWD2's spell-school save bonus were unreachable while every percentage
 * called the file verified (wave-17 S4-02).
 *
 * @param {object} [opts]
 * @param {object|null} [opts.gameData] the engine's GameData (`loadTable`)
 * @param {(flag: number) => boolean} [opts.hasFeature] `core->HasFeature`
 * @param {(name: string) => number} [opts.resolveEffect] `EffectQueue::ResolveEffect`
 * @param {(raw: string) => number} [opts.translateStat] `core->TranslateStat`
 * @returns {{damageOpcode: number, pstflags: boolean, spellfocus: {stat: number, val1: number, val2: number}[], spldurat: (name: string) => object|null}}
 */
export function buildSpellTables({
	gameData = null,
	hasFeature = () => false,
	resolveEffect = () => -1,
	translateStat = () => 0,
} = {}) {
	const damageOpcode = resolveEffect("Damage"); // :43–44
	const pstflags = Boolean(hasFeature(GFFlags.PST_STATE_FLAGS)); // :45

	const spellfocus = [];
	const focusTable = gameData?.loadTable?.("splfocus", true) ?? null;
	if (focusTable) {
		const rows = focusTable.getRowCount();
		for (let i = 0; i < rows; i++) {
			spellfocus.push({
				stat: translateStat(focusTable.queryField(i, 0), gameData?.services), // :54
				val1: focusTable.queryFieldUnsigned(i, 1), // :55
				val2: focusTable.queryFieldUnsigned(i, 2), // :56
			});
		}
	} else {
		// `gamedata->LoadTable("splfocus", true)` — the silent flag is upstream's own (:46), because
		// the table is PST/IWD2-only. Rule 12 keeps the miss visible at debug level instead.
		Log(LogLevel.DEBUG, "Spell", "splfocus is unavailable; spell-school save bonuses are off");
	}

	// :140 — `AdjustPSTDurations` loads `spldurat` per call and answers the row it needs.
	let durationTableWarned = false;
	const spldurat = (name) => {
		const table = gameData?.loadTable?.("spldurat", true) ?? null; // :140
		if (!table) {
			if (!durationTableWarned) {
				durationTableWarned = true;
				// also `LoadTable(..., true)` upstream (:140): PST-only, silent by design.
				Log(
					LogLevel.DEBUG,
					"Spell",
					"spldurat is unavailable; PST duration/onset overrides are off",
				);
			}
			return null;
		}
		const row = table.getRowIndex(name); // :141
		if (row < 0) return null;
		return {
			duration: table.queryFieldUnsigned(row, 0), // :147
			perLevel: table.queryFieldUnsigned(row, 1), // :148
			skipFx: table.queryFieldUnsigned(row, 2), // :145
			special: table.queryFieldUnsigned(row, 3, 16), // :156 — ieWord onset override
			maxDuration: table.queryFieldUnsigned(row, 4), // :150
		};
	};

	return { damageOpcode, pstflags, spellfocus, spldurat };
}

// AddSpellFocusBonus (Spell.cpp:163–182) — splfocus.2da stat → save bonus.
function addSpellFocusBonus(fx, caster, spellfocus) {
	if (fx.PrimaryType >= spellfocus.length) return;
	const { stat, val1, val2 } = spellfocus[fx.PrimaryType];
	if (stat === 0) return;
	// Spell.cpp:175 — `Modified` is a stat-indexed array, so an untouched school stat reads 0 and
	// falls into the `case 0` arm. A sparse stand-in (a plain object) must read the same way.
	switch (caster.Modified?.[stat] ?? 0) {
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

/**
 * Spell.cpp:189 — `EffectQueue Spell::GetEffectBlock(...)` returns a real queue **by
 * value**. r1686 W10-FXA-10: the port returned a plain object with no `setOwner`, no
 * `checkImmunity` and no `addAllEffects`, so the self-target queue handed to
 * `applyEffectQueue` silently degraded whenever a caller omitted `makeQueue`.
 */
export function defaultQueue() {
	const queue = makeDefaultEffectQueue();
	if (!queue) {
		// EffectQueue.js registers the factory when it loads; reaching this means the
		// module graph never loaded it, which upstream cannot happen (Spell.cpp:189
		// always returns a real queue). Loud, never a silent stand-in (rule 12).
		Log(
			LogLevel.ERROR,
			"Spell",
			"no EffectQueue factory registered — GetEffectBlock cannot build its queue",
		);
		throw new Error("Spell.defaultQueue: EffectQueue factory not registered");
	}
	return queue;
}

/**
 * The effect opcodes upstream resolves through `SpellTables` off the running game's
 * `effects.ids` (`Spell.cpp:129` CastingGlow, `:239` damageOpcode, `:307–312` dmgRef).
 * The values below are BG2/BG2:EE (`data/unhardcoded/bg2*.js`: Damage 0xc,
 * CastingGlow 0x8c); a game whose table differs (IWD2/PST) injects
 * `services.effectRef(name)`. r1686 W10-FXA-9: the constants were hard-coded with no
 * seam and no report, so shared engine code carried a BG2 row silently (rule 15).
 */
const EFFECT_REF_DEFAULTS = { damageOpcode: 12, CastingGlow: 140 };
// The upstream EffectRef names: Spell.cpp:41,310 `{ "Damage", -1 }`, :128 `{ "CastingGlow", -1 }`.
const EFFECT_REF_NAMES = { damageOpcode: "Damage", CastingGlow: "CastingGlow" };
const effectRefReported = new Set();
function effectRef(services, name) {
	const supplied = services.effectRef?.(name);
	if (supplied !== undefined) return supplied;
	// EffectQueue::ResolveEffect(ref) — the same resolver every other EffectRef in the port
	// uses (actor/fx services carry it). r1697: Spell never consulted it, so every live cast
	// fell to the BG2 constant below with a warning.
	const resolved = services.resolveEffect?.(EFFECT_REF_NAMES[name]);
	if (typeof resolved === "number" && resolved >= 0) return resolved;
	if (!effectRefReported.has(name)) {
		effectRefReported.add(name);
		Log(
			LogLevel.WARNING,
			"Spell",
			"effects.ids ref {} ({}) not resolvable (services.effectRef/resolveEffect gave {}) — using the BG2 value {}",
			name,
			EFFECT_REF_NAMES[name],
			resolved,
			EFFECT_REF_DEFAULTS[name],
		);
	}
	return EFFECT_REF_DEFAULTS[name];
}
