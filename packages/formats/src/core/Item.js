// GemRB port metadata (generated)
// Upstream: core/Item.cpp core/Item.h
// Purpose: Item implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Item.h + core/Item.cpp (round 313, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The .itm record: Item + ITMExtHeader (the 56-byte extended header) + the
// item flag/recharge/location/attack/target/charge vocabularies. Field names
// verbatim. The pure methods are exact; the four that read global services
// upstream (GetEffectBlock/GetProjectile/BuildGlowEffect/GetDamageOpcodesDetails)
// take an injected `services` object — the engine has no global `core`
// (platform-interface law). Their logic is ported 1:1, and the transports they
// need are live: `EffectQueue::ResolveEffect` is wired through
// `services.resolveEffect` (boot.js) and the ProjectileServer through
// `services.getProjectileByIndex`. The BG2 effects.ids values (Damage 0xc,
// Color:PulseRGB 0x9) remain only as the documented defaults of those seams.
// (r1687 W10-ITEM-18: the header still said the defaults applied "until
// EffectQueue::ResolveEffect lands".)

import { Effect, FX_DURATION, FX_TARGET, createEffect as fxCreateEffect } from "./Effect.js";
import { makeDefaultEffectQueue } from "./EffectQueueFactory.js";
import { CHARGE_COUNTERS } from "./globals.js";
import { ieStrRef } from "./ie_types.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";

/** once-per-module latch for the missing-opcodeFlags warning in getEffectBlock (rule 12). */
let presetTargetWarned = false;

// --- Item flags (Item.h:27–49) — keep synchronized with GUIDefines.h ---
export const IE_ITEM = Object.freeze({
	CRITICAL: 0x00000001,
	TWO_HANDED: 0x00000002,
	MOVABLE: 0x00000004,
	DISPLAYABLE: 0x00000008,
	CURSED: 0x00000010,
	NOT_COPYABLE: 0x00000020, // unused; ITMExtHeader dictates this
	MAGICAL: 0x00000040,
	BOW: 0x00000080,
	SILVER: 0x00000100,
	COLD_IRON: 0x00000200,
	STOLEN: 0x00000400,
	CONVERSABLE: 0x00000800,
	PULSATING: 0x00001000,
	UNSELLABLE: 0x00000001 | 0x00000400, // CRITICAL|STOLEN; BUYCRITS may override
	FORCE_2H: 0x00002000,
	NOT_OFFHAND: 0x00004000,
	INV_USABLE: 0x00008000, // pstee; shared with ADAMANTINE
	ADAMANTINE: 0x00008000, // bgee
	NO_DISPEL: 0x01000000, // tobex; BODYPART in ee
	TOGGLE_CRITS: 0x02000000,
	NO_INVIS: 0x04000000,
});

// --- Extended header recharge flags (Item.h:52–62) ---
export const IE_ITEM_RECHARGE = Object.freeze({
	USESTRENGTH: 1,
	BREAKABLE: 2,
	USESTRENGTH_DMG: 4, // EE
	USESTRENGTH_HIT: 8, // EE
	USEDEXTERITY: 16, // gemrb weapon finesse
	HOSTILE: 0x400,
	RECHARGE: 0x800,
	BYPASS: 0x10000, // bypass shield and armor bonus
	KEEN: 0x20000,
	BACKSTAB: 0x01000000, // modder ext: ranged backstab
});

// --- item use locations (Item.h:65–68) ---
export const ITEM_LOC = Object.freeze({ WEAPON: 1, EQUIPMENT: 3 });
// --- attack types (Item.h:71–74) ---
export const ITEM_AT = Object.freeze({ MELEE: 1, PROJECTILE: 2, MAGIC: 3, BOW: 4 });
// --- projectile qualifiers (Item.h:90–92) ---
export const PROJ = Object.freeze({ ARROW: 1, BOLT: 2, BULLET: 4 });
// --- target types (Item.h:77–84) ---
export const ITEM_TARGET = Object.freeze({
	INVALID: 0,
	CREA: 1,
	INV: 2,
	DEAD: 3,
	AREA: 4,
	SELF: 5,
	UNKNOWN: 6,
	NONE: 7,
});
// --- charge depletion flags (Item.h:92–95) ---
export const CHG = Object.freeze({ NONE: 0, BREAK: 1, NOSOUND: 2, DAY: 3 });

/** ITMExtHeader (Item.h:113) — the 56-byte extended header record. */
export class ITMExtHeader {
	constructor() {
		this.AttackType = 0;
		this.IDReq = 0; // pst: also the spl friendly bit (2 senseless users)
		this.Location = 0;
		this.AltDiceSides = 0;
		this.UseIcon = "";
		this.Tooltip = ieStrRef.INVALID;
		this.Target = 0;
		this.TargetNumber = 0;
		this.Range = 0;
		this.AltDiceThrown = 0;
		this.Speed = 0;
		this.AltDamageBonus = 0;
		this.THAC0Bonus = 0;
		this.DiceSides = 0;
		this.DiceThrown = 0;
		this.DamageBonus = 0; // ieWordSigned — this must be signed!!!
		this.DamageType = 0;
		this.FeatureOffset = 0;
		this.Charges = 0;
		this.ChargeDepletion = 0;
		this.RechargeFlags = 0;
		this.ProjectileAnimation = 0;
		this.MeleeAnimation = [0, 0, 0];
		this.ProjectileQualifier = 0; // derived on load (projectiles/launchers too)
		this.features = []; // Effect[]
	}
}

/** Item (Item.h:156). */
/** miscrule.2da ITEM_CASTERLEVEL's own default (unhardcoded/shared.js carries 10). */
const DEFAULT_ITEM_CASTERLEVEL = 10;

/**
 * Item.cpp:42 — `EffectQueue Item::GetEffectBlock(...)` returns a real queue **by value**,
 * exactly like Spell.cpp:189. `EffectQueue.js` registers its constructor with
 * `EffectQueueFactory.js` so this module can build one without importing the queue (which
 * imports Scriptable/Actor and would close an import cycle — see that file's header).
 */
function defaultQueue() {
	const queue = makeDefaultEffectQueue();
	if (!queue) {
		// Loud, never a silent stand-in (rule 12): upstream always returns a real queue.
		Log(
			LogLevel.ERROR,
			"Item",
			"no EffectQueue factory registered — GetEffectBlock cannot build its queue",
		);
		throw new Error("Item.defaultQueue: EffectQueue factory not registered");
	}
	return queue;
}
let casterLevelReported = false;

/**
 * Item::GetEffectBlock's `casterLevel` (Item.cpp:66): `gamedata->GetMiscRule("ITEM_CASTERLEVEL")`.
 * A caller that already resolved it (boot's `itemServices.casterLevel`) wins; otherwise the
 * runner's gameData is asked. The BG2 value is a documented default, reported once (rule 12).
 */
function itemCasterLevel(services) {
	if (typeof services.casterLevel === "number") return services.casterLevel;
	const rule = services.gameData?.getMiscRule?.("ITEM_CASTERLEVEL");
	if (Number.isFinite(rule)) return rule;
	if (!casterLevelReported) {
		casterLevelReported = true;
		Log(
			LogLevel.WARNING,
			"Item",
			"GetEffectBlock: no gameData ITEM_CASTERLEVEL; using the BG2 default {} (Item.cpp:66)",
			DEFAULT_ITEM_CASTERLEVEL,
		);
	}
	return DEFAULT_ITEM_CASTERLEVEL;
}

let damageOpcodeReported = false;

/** The `effects.ids` "Damage" lookup, reported once when no seam supplies it (Item.cpp:255). */
// Shipped `effects.ids` values for the two refs Item.cpp resolves by name (`Damage` at
// Item.cpp:255, `Color:PulseRGB` at Item.cpp:230–241). Used only when a caller supplies no
// resolver, so the fallback is the data's own value, not an invented constant (rules 12/15).
const ITEM_OPCODE_FALLBACK = Object.freeze({ Damage: 12, "Color:PulseRGB": 9 });
function defaultItemResolveEffect(name) {
	if (!damageOpcodeReported) {
		damageOpcodeReported = true;
		Log(
			LogLevel.WARNING,
			"Item",
			"resolveEffect seam missing; item effects resolved from the shipped fallback table for {} (Item.cpp:230,255)",
			name,
		);
	}
	return ITEM_OPCODE_FALLBACK[name] ?? -1;
}

export class Item {
	constructor() {
		this.extHeaders = [];
		this.equipping_features = []; // Effect[]
		this.Name = ""; // the resref of the item itself
		this.ItemName = ieStrRef.INVALID;
		this.ItemNameIdentified = ieStrRef.INVALID;
		this.ReplacementItem = "";
		this.Flags = 0;
		this.ItemType = 0;
		this.UsabilityBitmask = 0;
		this.AnimationType = ""; // AnimRef (CharAnimations.h:148)
		this.MinLevel = 0;
		this.unknown1 = 0; // ee: part of MinLevel word — useless
		this.MinStrength = 0;
		this.unknown2 = 0;
		this.MinStrengthBonus = 0;
		this.MinIntelligence = 0; // kit1
		this.MinDexterity = 0; // kit2
		this.MinWisdom = 0; // kit3
		this.MinConstitution = 0; // kit4
		this.WeaProf = 0;
		this.MinCharisma = 0;
		this.unknown3 = 0;
		this.KitUsability = 0;
		this.Price = 0;
		this.MaxStackAmount = 0;
		this.ItemIcon = "";
		this.LoreToID = 0;
		this.GroundIcon = "";
		this.Weight = 0;
		this.ItemDesc = ieStrRef.INVALID;
		this.ItemDescIdentified = ieStrRef.INVALID;
		this.DescriptionIcon = "";
		this.Enchantment = 0;
		this.ExtHeaderOffset = 0;
		this.FeatureBlockOffset = 0;
		this.EquippingFeatureOffset = 0;
		this.EquippingFeatureCount = 0;
		this.Dialog = ""; // PST and BG2
		this.DialogName = ieStrRef.INVALID;
		this.WieldColor = 0; // PST
		this.unknown = new Uint8Array(26); // PST and IWD2
		this.ItemExcl = 0; // mutually-exclusive equip flag
	}

	/** GetItemName (Item.cpp:19–29) — signed strref fallback. */
	getItemName(identified) {
		if (identified) {
			if ((this.ItemNameIdentified | 0) >= 0) return this.ItemNameIdentified;
			return this.ItemName;
		}
		if ((this.ItemName | 0) >= 0) return this.ItemName;
		return this.ItemNameIdentified;
	}

	/** GetItemDesc (Item.cpp:31–41). */
	getItemDesc(identified) {
		if (identified) {
			if ((this.ItemDescIdentified | 0) >= 0) return this.ItemDescIdentified;
			return this.ItemDesc;
		}
		if ((this.ItemDesc | 0) >= 0) return this.ItemDesc;
		return this.ItemDescIdentified;
	}

	/** GetWieldedGradient (Item.h:224–227). */
	getWieldedGradient() {
		return this.WieldColor;
	}

	/** GetDamagePotential (Item.cpp:110–118) — average damage, int division. */
	getDamagePotential(ranged) {
		const header = this.getWeaponHeader(ranged);
		if (header) {
			return Math.trunc((header.DiceThrown * (header.DiceSides + 1)) / 2) + header.DamageBonus;
		}
		return -1;
	}

	/** GetWeaponHeaderNumber (Item.cpp:119–140) — 0xffff when none. */
	getWeaponHeaderNumber(ranged) {
		for (let ehc = 0; ehc < this.extHeaders.length; ehc++) {
			const eh = this.extHeaders[ehc];
			if (eh.Location !== ITEM_LOC.WEAPON) continue;
			const at = eh.AttackType;
			if (ranged) {
				if (at !== ITEM_AT.PROJECTILE && at !== ITEM_AT.BOW) continue;
			} else if (at !== ITEM_AT.MELEE) continue;
			return ehc;
		}
		return 0xffff;
	}

	/** GetEquipmentHeaderNumber (Item.cpp:141–159) — cnt-th magic equipment header. */
	getEquipmentHeaderNumber(cnt) {
		let remaining = cnt;
		for (let ehc = 0; ehc < this.extHeaders.length; ehc++) {
			const eh = this.extHeaders[ehc];
			if (eh.Location !== ITEM_LOC.EQUIPMENT) continue;
			if (eh.AttackType !== ITEM_AT.MAGIC) continue;
			if (remaining) {
				remaining--;
				continue;
			}
			return ehc;
		}
		return 0xffff;
	}

	/** GetWeaponHeader (Item.cpp:161–165). */
	getWeaponHeader(ranged) {
		return this.getExtHeader(this.getWeaponHeaderNumber(ranged));
	}

	/** GetExtHeader (Item.cpp:169–178) — -1 melee, -2 ranged; null out of range. */
	getExtHeader(which) {
		if (which < 0) return this.getWeaponHeader(which === -2);
		if (this.extHeaders.length <= which) return null;
		return this.extHeaders[which];
	}

	getExtHeaderCount() {
		return this.extHeaders.length;
	}

	/**
	 * UseCharge (Item.cpp:179–206) — charge depletion law. charges is a
	 * CHARGE_COUNTERS array (mutated). header out of range or stacked → 0.
	 */
	useCharge(charges, header, expend) {
		const ieh = this.getExtHeader(header);
		if (!ieh) return 0;
		const type = ieh.ChargeDepletion;
		let slot = header;
		if (header >= CHARGE_COUNTERS || header < 0 || this.MaxStackAmount) {
			slot = 0;
		}
		let ccount = charges[slot];
		// if the item started from 0 charges, then it isn't depleting
		if (ieh.Charges === 0) return CHG.NONE;
		// Item.cpp:179–206 UseCharge; the assignment itself is :195–197 — it lands in an ieWord,
		// so 0 → 0xFFFF (wrap)
		if (expend) charges[slot] = --ccount & 0xffff;
		if (ccount > 0) return CHG.NONE;
		if (type === CHG.NONE) charges[slot] = 0;
		return type;
	}

	/** GetCastingDistance (Item.cpp:245–254) — the header Range, 0 if missing. */
	getCastingDistance(idx) {
		const seh = this.getExtHeader(idx);
		if (!seh) {
			// Item.cpp:248–250
			Log(
				LogLevel.ERROR,
				"Item",
				"Cannot retrieve item header!!! required header: {}, maximum: {}",
				idx,
				this.extHeaders.length,
			);
			return 0;
		}
		return seh.Range;
	}

	/**
	 * GetEffectBlock (Item.cpp:45–104) — stamp + split the feature block.
	 * usage -1 → equipping features; else the usage-th header's features.
	 * `services` injects the global-core reads: { casterLevel (miscrule
	 * ITEM_CASTERLEVEL), overrideTarget(fx), applyEffectQueue(q, target, self),
	 * makeQueue() }. SELF effects go to a self-queue applied immediately to an
	 * actor target; the rest carry the projectile. The PST pulse glow is added
	 * for equipping blocks of pulsating items (WieldColor != 0xffff).
	 */
	getEffectBlock(self, pos, usage, invslot, pro, services = {}) {
		const {
			// Item.cpp:76–78 → EffectQueue::OverrideTarget (EffectQueue.cpp:2332–2338): the
			// opcode table's EFFECT_PRESET_TARGET bit. Upstream reads the global `Opcodes[]`;
			// the port injects that table, so the default reads the caller's `opcodeFlags`
			// and warns once when the caller supplies none (r1707 — the bare `() => false`
			// meant the override never ran anywhere in the tree).
			overrideTarget = (fx) => {
				if (typeof services.opcodeFlags !== "function") {
					if (!presetTargetWarned) {
						presetTargetWarned = true;
						Log(
							LogLevel.WARNING,
							"Item",
							"getEffectBlock: no opcodeFlags seam; EFFECT_PRESET_TARGET overrides skipped",
						);
					}
					return false;
				}
				return (services.opcodeFlags(fx.Opcode) & 16) /* EFFECT_FLAGS.PRESET_TARGET */ !== 0;
			},
			applyEffectQueue = () => {},
			// Item.cpp:42 — `EffectQueue Item::GetEffectBlock(...)` returns a real queue **by
			// value**, the twin of Spell.cpp:189 (r1686 W10-FXA-10 fixed that side). A plain
			// object stand-in has no setOwner/checkImmunity/addAllEffects, so every caller that
			// omitted `makeQueue` silently got a degraded queue and the SELF block handed to
			// `applyEffectQueue` lost its immunity checks.
			makeQueue = defaultQueue,
			buildGlowEffect = (g) => this.buildGlowEffect(g, services),
		} = services;
		// Item.cpp:66 — `static int casterLevel = gamedata->GetMiscRule("ITEM_CASTERLEVEL")`,
		// i.e. a game-data read, not a caller constant. r1689 W10-ITEM-15: the port defaulted
		// to a bare 10, so `Inventory.addSlotEffects` (which passes the actor services) and
		// `Actor.useItemPoint` (which reads the misc rule) could disagree on the same item.
		const casterLevel = itemCasterLevel(services);

		if (usage >= this.extHeaders.length) return makeQueue();
		const source = usage >= 0 ? this.extHeaders[usage].features : this.equipping_features;

		const fxqueue = makeQueue();
		const selfqueue = makeQueue();
		const isActor = self && self.Type === 0; // ST_ACTOR

		for (const fx of source) {
			fx.InventorySlot = invslot;
			fx.CasterLevel = casterLevel;
			fx.CasterID = self ? self.getGlobalID() : 0;
			fx.SourceFlags = usage >= 0 ? this.extHeaders[usage].RechargeFlags : 0;
			if (fx.Target !== FX_TARGET.PRESET && overrideTarget(fx)) {
				fx.Target = FX_TARGET.PRESET;
			}
			if (fx.Target === FX_TARGET.SELF) {
				fx.Projectile = 0;
				fx.Pos = pos;
				if (isActor) selfqueue.addEffect(fx.clone());
			} else {
				fx.Projectile = pro;
				fxqueue.addEffect(fx.clone());
			}
		}
		if (isActor && selfqueue.getEffectsCount()) {
			// Port deviation (owner directive 2026-12-16, SL39-F1): the SELF block of every
			// equipped item is applied straight into the actor's queue (Item.cpp:112–114),
			// so a restored queue already carrying it would get a second copy on each load.
			// EffectQueue.claimSavedEffects drops what this actor's save already holds.
			selfqueue.effects = self.fxqueue?.claimSavedEffects?.(selfqueue.effects) ?? selfqueue.effects;
			if (selfqueue.getEffectsCount()) applyEffectQueue(selfqueue, self, self);
		}
		// PST weapon pulse: equipping block of a pulsating item
		if (usage === -1 && this.WieldColor !== 0xffff && this.Flags & IE_ITEM.PULSATING) {
			const tmp = buildGlowEffect(this.WieldColor);
			if (tmp) {
				tmp.InventorySlot = invslot;
				tmp.Projectile = pro;
				fxqueue.addEffect(tmp);
			}
		}
		return fxqueue;
	}

	/**
	 * GetProjectile (Item.cpp:209–231) — `services.getProjectileByIndex(idx)`
	 * stands in for ProjectileServer (wave 6); the returned projectile gets
	 * Range/form and (unless miss) the effect block.
	 */
	getProjectile(self, header, target, invslot, miss, services = {}) {
		const eh = this.getExtHeader(header);
		if (!eh) return null;
		const idx = eh.ProjectileAnimation;
		const pro = services.getProjectileByIndex ? services.getProjectileByIndex(idx) : null;
		if (!pro) {
			// Upstream dereferences the result, so a bad index crashes rather than
			// silently turning a ranged attack into a no-effect one; the port returns
			// null, so it must say so (rule 12, marked port addition).
			// r1687 W10-ITEM-16.
			Log(
				LogLevel.ERROR,
				"Item",
				"No projectile for ProjectileAnimation {} (header {}) of {} — the attack has no effect",
				idx,
				header,
				this.ItemResRef || this.Name || "?",
			);
			return null;
		}
		const usage = header >= 0 ? header : this.getWeaponHeaderNumber(header === -2);
		if (!miss) {
			pro.setEffects(this.getEffectBlock(self, target, usage, invslot, idx, services));
		}
		pro.Range = eh.Range;
		pro.form = eh.AttackType;
		return pro;
	}

	/**
	 * BuildGlowEffect (Item.cpp:232–243) — PST weapon glow: PAL32 entry 16 →
	 * RGB, Color:PulseRGB (op 9), speed 128<<16, INSTANT_WHILE_EQUIPPED.
	 * `services.getPalette32(gradient)` + `services.createEffect(opcode, p1, p2, timing)`.
	 */
	buildGlowEffect(gradient, services = {}) {
		const getPalette32 = services.getPalette32 ?? (() => null);
		const createEffect = services.createEffect ?? fxCreateEffect;
		const resolveEffect = services.resolveEffect ?? defaultItemResolveEffect;
		const pal32 = getPalette32(gradient);
		if (!pal32) return null;
		// Item.cpp:230–241 — `static EffectRef glowRef = { "Color:PulseRGB", -1 };` then
		// `EffectQueue::CreateEffect(glowRef, ...)`, which resolves the ref through effects.ids.
		// r1703: the port inlined `9`; the value matches every shipped table but breaks the
		// rule-15 shape (a resolved constant where upstream resolves a name).
		const opcode = resolveEffect("Color:PulseRGB");
		if (opcode < 0) {
			Log(
				LogLevel.ERROR,
				"Item",
				"Color:PulseRGB unresolved — {} gets no equipping glow (Item.cpp:230)",
				this.ItemResRef || this.Name || "?",
			);
			return null;
		}
		const rgb = (pal32[16].r << 16) | (pal32[16].g << 8) | pal32[16].b;
		const location = 0;
		const speed = 128 << 16;
		return createEffect(opcode, rgb, location | speed, FX_DURATION.INSTANT_WHILE_EQUIPPED);
	}

	/**
	 * GetDamageOpcodesDetails (Item.cpp:257–292) — fx_damage (op 12) features
	 * with the damage type taken from Parameter2 >> 16 (dmgtype.ids shifted two
	 * bytes). `services.resolveEffect(name)`, `services.damageInfo()`
	 * (the dmginfo.2da Map, damage type → {strref}), `services.getString(strref)`.
	 */
	getDamageOpcodesDetails(header, services = {}) {
		// r1689 W10-ITEM-15: the Damage opcode is a `effects.ids` lookup (Item.cpp:255), so an
		// unwired seam is reported instead of silently answering BG2's 0xc (rules 12/15).
		const resolveEffect = services.resolveEffect ?? defaultItemResolveEffect;
		// Interface.h `multimap<ieDword, DamageInfoStruct> damageInfo` — the same Map seam
		// DisplayCombatFeedback reads (r1702 S1).
		const damageInfoMap = services.damageInfo?.() ?? new Map();
		const getString = services.getString ?? ((s) => String(s));
		const damageOpcode = resolveEffect("Damage");
		const out = [];
		if (!header) return out;
		for (const fx of header.features) {
			if (fx.Opcode !== damageOpcode) continue;
			const damagetype = fx.Parameter2 >>> 16;
			const info = damageInfoMap.get(damagetype);
			if (!info) {
				Log(LogLevel.ERROR, "Combat", "Unhandled damagetype: {}", damagetype); // Item.cpp:276
				continue;
			}
			out.push({
				TypeName: getString(info.strref),
				DiceThrown: fx.DiceThrown,
				DiceSides: fx.DiceSides,
				DiceBonus: fx.Parameter1,
				Chance: fx.ProbabilityRangeMax - fx.ProbabilityRangeMin,
			});
		}
		return out;
	}
}
