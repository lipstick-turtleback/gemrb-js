// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Interface.cpp core/Interface.h
// Purpose: Interface implementation for core engine behavior.
// Readiness: 35% (partial) / 36% (partial)
// Priority: wave 5; target packages/engine/src/core/GameData.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { HCStrings } from "../includes/strrefs.js";
import {
	CachedDirectoryImporter,
	CachePathImporter,
	DirectoryImporter,
	StaticDirectoryImporter,
} from "../plugins/DirectoryImporter/DirectoryImporter.js";
import { KEYImporter } from "../plugins/KEYImporter/KEYImporter.js";
import { strtounsigned } from "./globals.js";
import { Inventory, SLOT, SLOT_EFFECT } from "./Inventory.js";
import { IE_ITEM } from "./Item.js";
import { RESREF_SIZE } from "./ie_types.js";
import { RM_SILENT, RM_USE_EMPTY_SOURCE } from "./ResourceManager.js";
import { CachePath } from "./Streams/FileCache.js";
import { dirExists, pathJoin } from "./System/VFS.js";

/** SlotType and the slottype.2da half of InitSlotTypes (Interface.h:80–88, Interface.cpp:2730–2800). */
export class SlotTable {
	constructor(table, hasFeature) {
		this.slots = Array.from({ length: table.getRowCount() }, () => ({
			slot: 0,
			type: 0,
			id: 0,
			resref: "",
			tip: 0,
			effects: SLOT_EFFECT.ALIAS,
			flags: 0,
		}));
		Inventory.init(hasFeature);
		for (let row = 0; row < this.slots.length; row++) {
			const idx = strtounsigned(table.getRowName(row)).val;
			if (idx >= this.slots.length) continue;
			this.slots[row].slot = idx;
			const alias = this.slots[idx].effects !== SLOT_EFFECT.ALIAS;
			const slot = this.slots[alias ? row : idx];
			slot.type = table.queryFieldUnsigned(row, 0);
			slot.id = table.queryFieldUnsigned(row, 1);
			slot.resref = table.queryField(row, 2).slice(0, RESREF_SIZE);
			slot.tip = table.queryFieldUnsigned(row, 3);
			slot.flags = table.queryFieldUnsigned(row, 5);
			if (alias) continue;

			slot.effects = table.queryFieldUnsigned(row, 4);
			if (slot.type & SLOT.ITEM) {
				if (slot.type & SLOT.INVENTORY) Inventory.setInventorySlot(idx);
				else Inventory.setQuickSlot(idx);
			}
			switch (slot.effects) {
				case SLOT_EFFECT.FIST:
					Inventory.setFistSlot(idx);
					break;
				case SLOT_EFFECT.MAGIC:
					Inventory.setMagicSlot(idx);
					break;
				case SLOT_EFFECT.MELEE:
					Inventory.setWeaponSlot(idx);
					break;
				case SLOT_EFFECT.MISSILE:
					Inventory.setRangedSlot(idx);
					break;
				case SLOT_EFFECT.LEFT:
					Inventory.setShieldSlot(idx);
					break;
				case SLOT_EFFECT.HEAD:
					Inventory.setHeadSlot(idx);
					break;
				case SLOT_EFFECT.ITEM:
					Inventory.setArmorSlot(idx);
					break;
			}
		}
	}

	/** FindSlot (Interface.cpp:2803–2811) uses the first matching file row. */
	findSlot(index) {
		const slot = index >>> 0;
		const row = this.slots.findIndex((entry) => entry.slot === slot);
		return Math.max(0, row);
	}

	// QuerySlot accessors (Interface.cpp:2813–2868) address the indexed entry.
	querySlot(index) {
		return this.slots[index >>> 0]?.slot ?? 0;
	}
	querySlotType(index) {
		return this.slots[index >>> 0]?.type ?? 0;
	}
	querySlotID(index) {
		return this.slots[index >>> 0]?.id ?? 0;
	}
	querySlotTip(index) {
		return this.slots[index >>> 0]?.tip ?? 0;
	}
	querySlotEffects(index) {
		return this.slots[index >>> 0]?.effects ?? 0;
	}
	querySlotFlags(index) {
		return this.slots[index >>> 0]?.flags ?? 0;
	}
	querySlotResRef(index) {
		return this.slots[index >>> 0]?.resref ?? "";
	}
}

/**
 * InitItemTypes' slotmatrix (Interface.cpp:2676–2700) + CanUseItemType / CheckItemType
 * (Interface.cpp:2924–3016): which slot types each ITM type may enter, and whether an actor
 * may use an item there (two-handed rule, class/race/alignment usability, UMD marker,
 * has-a-usable-ability check). `say(hcString)` receives the constant feedback strings.
 */
export class ItemTypeTable {
	constructor(itemtype) {
		const count = itemtype.getRowCount();
		const cols = Math.min(itemtype.getColumnCount(), 32);
		this.slotmatrix = [];
		for (let i = 0; i < count; i++) {
			let value = 0;
			let k = 1;
			for (let j = 0; j < cols; j++) {
				if (itemtype.queryFieldSigned(i, j)) value |= k;
				k = (k << 1) >>> 0;
			}
			// we let any items in the inventory
			this.slotmatrix[i] = (value | SLOT.INVENTORY) >>> 0;
		}
	}

	/** CheckItemType (Interface.cpp:3011–3014). */
	checkItemType(item, slotType) {
		return (this.slotmatrix[item.ItemType] ?? 0) & slotType;
	}

	/**
	 * @returns {number} usable slot bits (0 = no). With `feedback`, reports why via `say`.
	 */
	canUseItemType(slottype, item, actor = null, feedback = false, equipped = false, say = () => {}) {
		// inventory is a special case, we allow any items to enter it
		if (slottype === -1) return SLOT.INVENTORY;
		let st = slottype;
		// if we look for ALL slot types, then SLOT_SHIELD shouldn't interfere with twohandedness
		if (item.Flags & IE_ITEM.TWO_HANDED) {
			if (st & ~SLOT.SHIELD) st &= ~SLOT.SHIELD; // drop the shield slot if there are more
			if (st & SLOT.SHIELD) {
				if (feedback) say(HCStrings.NotInOffhand); // cannot equip twohanded in offhand
				return 0;
			}
		}
		if (item.ItemType >= this.slotmatrix.length) {
			if (feedback) say(HCStrings.WrongItemType); // invalid itemtype
			return 0;
		}
		// if actor is supplied, check its usability fields
		if (actor) {
			const str = actor.disabled?.(item.Name, item.ItemType) ?? -1; // custom strings
			if (str !== -1 && !equipped) {
				if (feedback) say(str, true);
				return 0;
			}
			const idx = actor.unusable?.(item) ?? HCStrings.count; // constant strings
			if (idx !== HCStrings.count) {
				if (feedback) say(idx);
				return 0;
			}
		}
		// if any bit is true, the answer counts as true
		let ret = this.slotmatrix[item.ItemType] & st;
		if (ret && actor?.requiresUMD?.(item)) ret |= SLOT.UMD; // use-magic-device marker
		if (!ret) {
			if (feedback) say(HCStrings.WrongItemType);
			return 0;
		}
		// this warning comes only when feedback is enabled
		if (!feedback) return ret;
		if (!(ret & (SLOT.QUIVER | SLOT.WEAPON | SLOT.ITEM))) return ret;
		let flg = 0;
		if (ret & SLOT.QUIVER && item.getWeaponHeader(true)) flg = 1;
		if (ret & SLOT.WEAPON) {
			if (item.getWeaponHeader(false)) flg = 1; // melee
			if (!flg && item.getWeaponHeader(true)) flg = 1; // ranged
		}
		if (ret & SLOT.ITEM && item.getEquipmentHeaderNumber(0) !== 0xffff) flg = 1;
		if (!flg) {
			say(HCStrings.ItemUnusable);
			return 0;
		}
		return ret;
	}
}

// --- Search path (Interface::Interface, Interface.cpp:328–401 + AddGameOverrides 205–279) -----
// The order GameData resolves every resource in. Deviations: the "home" (user profile) game
// overrides are skipped — a host has no OS user profile dir (UserProfilePath() == "" upstream
// returns early the same way); GemRB's own override/ and unhardcoded/ dirs are the vendored
// static maps (StaticDirectoryImporter); the Cache dir is FileCache's in-memory CachePath.

/** AddGameOverrides(home=false) (Interface.cpp:205–279). */
function addGameOverrides(rm, config) {
	const basePath = config.GamePath;
	const flags = 0;
	rm.addSource(
		pathJoin(basePath, config.GameLanguagePath, config.GameMoviesPath),
		"Movies i18n",
		() => new DirectoryImporter(),
		RM_SILENT,
		true,
	);
	rm.addSource(
		pathJoin(basePath, config.GameMoviesPath),
		"Movies",
		() => new DirectoryImporter(),
		flags | RM_SILENT,
		true,
	);
	rm.addSource(
		pathJoin(basePath, config.GamePortraitsPath),
		"Portraits",
		() => new CachedDirectoryImporter(),
		flags | RM_SILENT,
	);
	rm.addSource(
		pathJoin(basePath, config.GameLanguagePath, config.GameSoundsPath),
		"Sounds i18n",
		() => new DirectoryImporter(),
		RM_SILENT,
		true,
	);
	rm.addSource(
		pathJoin(basePath, config.GameSoundsPath),
		"Sounds",
		() => new DirectoryImporter(),
		flags | RM_SILENT,
		true,
	);
	rm.addSource(
		pathJoin(basePath, config.GameScriptsPath),
		"Scripts",
		() => new CachedDirectoryImporter(),
		flags | RM_SILENT,
	);
	rm.addSource(
		pathJoin(basePath, config.GameOverridePath),
		"Override",
		() => new CachedDirectoryImporter(),
		flags | RM_SILENT,
	);
}

/**
 * Build GameData's search path like Interface::Interface (Interface.cpp:328–401).
 * @param {import("./ResourceManager.js").ResourceManager} rm
 * @param {import("./InterfaceConfig.js").CoreSettings} config
 * @param {{ gemrbOverride?: Record<string, any>, sharedOverride?: Record<string, any>, unhardcoded?: Record<string, any>, sharedUnhardcoded?: Record<string, any>, log?: Function }} vendored
 * @returns {boolean} false when chitin.key could not be loaded (upstream throws)
 */
export function initializeSearchPath(rm, config, vendored = {}) {
	const log = vendored.log ?? null;
	rm.addSource(CachePath, "Cache", () => new CachePathImporter(), RM_USE_EMPTY_SOURCE);
	for (const modPath of config.ModPath ?? [])
		rm.addSource(modPath, "Mod paths", () => new CachedDirectoryImporter());
	if (vendored.gemrbOverride)
		rm.addSource(
			`override/${config.GameType}`,
			"GemRB Override",
			() => new StaticDirectoryImporter(vendored.gemrbOverride),
		);
	if (vendored.sharedOverride)
		rm.addSource(
			"override/shared",
			"shared GemRB Override",
			() => new StaticDirectoryImporter(vendored.sharedOverride),
		);
	addGameOverrides(rm, config);
	rm.addSource(
		pathJoin(config.GamePath, config.GameDataPath),
		"Data",
		() => new CachedDirectoryImporter(),
		RM_SILENT,
	);
	// accommodating silly installers that create a data/Data/.* structure
	const dataData = pathJoin(config.GamePath, config.GameDataPath, "Data");
	if (
		dirExists(dataData) &&
		dataData.toLowerCase() !== pathJoin(config.GamePath, config.GameDataPath).toLowerCase()
	) {
		rm.addSource(dataData, "Data", () => new CachedDirectoryImporter());
	}
	for (let i = 0; i < (config.CD ?? []).length; i++) {
		for (const cd of [].concat(config.CD[i] ?? [])) {
			const path = pathJoin(cd, config.GameDataPath);
			if (dirExists(path)) rm.addSource(path, `CD${i}/data`, () => new CachedDirectoryImporter());
		}
	}
	const chitinPath = pathJoin(config.GamePath, "chitin.key");
	if (
		!rm.addSource(
			chitinPath,
			"chitin.key",
			() => new KEYImporter(config, log ? (l, m) => log(l, "KEYImporter", m) : null),
		)
	) {
		log?.("FATAL", "Core", 'Failed to load "chitin.key"');
		return false;
	}
	// Inject language specific data BIFs
	const languageDataPath = pathJoin(config.GamePath, config.GameLanguagePath, "data");
	if (dirExists(languageDataPath)) rm.addPathToSource(languageDataPath, "chitin.key");
	if (vendored.unhardcoded)
		rm.addSource(
			`unhardcoded/${config.GameType}`,
			"GemRB Unhardcoded data",
			() => new StaticDirectoryImporter(vendored.unhardcoded),
		);
	if (vendored.sharedUnhardcoded)
		rm.addSource(
			"unhardcoded/shared",
			"shared GemRB Unhardcoded data",
			() => new StaticDirectoryImporter(vendored.sharedUnhardcoded),
		);
	return true;
}

/**
 * game_flags (Interface.cpp:1402–1494) — the gemrb.ini `[resources]` key for each GFFlags value,
 * in enum order (index = flag).
 */
export const game_flags = Object.freeze([
	"HasKaputz",
	"AllStringsTagged",
	"HasSongList",
	"TeamMovement",
	"UpperButtonText",
	"LowerLabelText",
	"HasPartyIni",
	"SoundFolders",
	"IgnoreButtonFrames",
	"OneByteAnimationID",
	"HasDPLAYER",
	"HasEXPTABLE",
	"HasBeastsIni",
	"HasEEEffects",
	"HasPickSound",
	"IWDMapDimensions",
	"AutomapINI",
	"SmallFog",
	"ReverseDoor",
	"ProtagonistTalks",
	"HasSpellList",
	"IWD2ScriptName",
	"DialogueScrolls",
	"KnowWorld",
	"ReverseToHit",
	"SaveForHalfDamage",
	"CharNameIsGabber",
	"MagicBit",
	"CheckAbilities",
	"ChallengeRating",
	"SpellBookIconHack",
	"EnhancedEffects",
	"DeathOnZeroStat",
	"SpawnIni",
	"IWD2DeathVarFormat",
	"HasResDataIni",
	"BreakableWeapons",
	"3EdRules",
	"LevelslotPerClass",
	"SelectiveMagicRes",
	"HasHideInShadows",
	"AreaVisitedVar",
	"ProperBackstab",
	"OnScreenText",
	"HasSpecificDamageBonus",
	"StrrefSaveGame",
	"SimplifiedDisruption",
	"BiographyIsRes",
	"NoBiography",
	"StealIsAttack",
	"CutsceneAreascripts",
	"FlexibleWorldmap",
	"AutoSearchHidden",
	"PSTStateFlags",
	"NoDropCanMove",
	"JournalHasSections",
	"CastingSounds",
	"EnhancedCastingSounds",
	"ForceAreaScript",
	"AreaOverride",
	"NoNewVariables",
	"HasSoundsIni",
	"HasNoNPCFlag",
	"HasUsePointFlag",
	"HasFloatMenu",
	"NoUndroppable",
	"StartActive",
	"HasInfopointDialogs",
	"ImplicitAreaAnimBackground",
	"HealOn100Plus",
	"InPartyAllowsDead",
	"ZeroTimerIsValid",
	"ShopsRechargeItems",
	"MeleeHeaderUsesProjectile",
	"ForceDialogPause",
	"RandomBanterDialogs",
	"FixedMoraleOpcode",
	"Happiness",
	"EfficientORTrigger",
	"LayeredWaterTiles",
	"ClearingActionOverride",
	"DamageInnocentRep",
	"HasWeaponSets",
	"HighlightOutlineOnly",
	"IWDRestSpawns",
	"HasContinuation",
	"SellableCritsNoConv",
	"BetterOfHearing",
	"GreyDisabledControls",
	"NameEveryoneOnTab",
	"OrderedKnownSpells",
]);

/**
 * The GFFlags half of LoadGemRBINI (Interface.cpp:1584–1591): every flag is set or cleared from
 * its `[resources]` key, defaulting to off. Returns the set of enabled GFFlags values.
 * Not ported here (other ini keys): fonts/cursors/tooltip resrefs, FistStat, StepTime,
 * GroundCircleBAM*, INIConfig, MaximumAbility, TextScreenSpeed, MaxFXOpcode.
 * @param {{ getKeyAsBool(tag: string, key: string, def: boolean): boolean }} ini
 * @returns {Set<number>}
 */
export function loadGemRBFeatures(ini) {
	const features = new Set();
	for (let flag = 0; flag < game_flags.length; flag++) {
		if (ini.getKeyAsBool("resources", game_flags[flag], false)) features.add(flag);
	}
	return features;
}
