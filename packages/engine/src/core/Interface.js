// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Interface.cpp core/Interface.h
// Purpose: Interface implementation for core engine behavior.
// Readiness: 99% (partial)
// Priority: wave 5
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import {
	ANI_DEFAULT_FRAMERATE,
	setAnimationClock,
	setAnimationFreezeProbe,
} from "@gemrb-js/formats/core/Animation.js";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { GEM_ERROR, GEM_OK } from "@gemrb-js/formats/core/errors.js";
import {
	BitOp,
	clearFeature,
	GFFlags,
	hasFeature,
	setFeature,
	setGameFeatures,
	strtounsigned,
} from "@gemrb-js/formats/core/globals.js";
import { IE_ITEM } from "@gemrb-js/formats/core/Item.js";
import {
	ieStrRef,
	makeVariable,
	RESREF_SIZE,
	resRefEquals,
} from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { LOG_LEVEL } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { reduceToHalf } from "@gemrb-js/formats/core/Orientation.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import {
	RM_REPLACE_SAME_SOURCE,
	RM_SILENT,
	RM_USE_EMPTY_SOURCE,
} from "@gemrb-js/formats/core/ResourceManager.js";
import { typeExt } from "@gemrb-js/formats/core/ResourceSource.js";
import { ADD_ON_FOLDER } from "@gemrb-js/formats/core/Resources/archive-fs.js";
import { Color, ColorBlack, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { roll as coreRoll, RAND, roll as rollRNG } from "@gemrb-js/formats/core/RNG.js";
import { StreamError } from "@gemrb-js/formats/core/Streams/DataStream.js";
import {
	CacheFileStream,
	CachePath,
	cacheDirectory,
} from "@gemrb-js/formats/core/Streams/FileCache.js";
import { FileStream } from "@gemrb-js/formats/core/Streams/FileStream.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { stringToUpper } from "@gemrb-js/formats/core/Strings/String.js";
import {
	EncodingStruct,
	mbStringFromString,
} from "@gemrb-js/formats/core/Strings/StringConversion.js";
import { CaselessMap } from "@gemrb-js/formats/core/Strings/StringMap.js";
import { ExtFilter, OrPredicate } from "@gemrb-js/formats/core/System/FileFilters.js";
import {
	DirectoryIterator,
	dirExists,
	fileExists,
	pathJoin,
	pathJoinExt,
	writeFileSync,
} from "@gemrb-js/formats/core/System/VFS.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	CachedDirectoryImporter,
	CachePathImporter,
	DirectoryImporter,
	StaticDirectoryImporter,
} from "@gemrb-js/formats/plugins/DirectoryImporter/DirectoryImporter.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { IniFile, parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { KEYImporter } from "@gemrb-js/formats/plugins/KEYImporter/KEYImporter.js";
import { setPvrzPageSource } from "@gemrb-js/formats/plugins/PVRZImporter/PVRZImporter.js";
import { addToSaveGame, createArchive } from "@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js";
import { putWorldMap } from "@gemrb-js/formats/plugins/WMPImporter/WMPImporter.js";
import { IE_CURSOR } from "../includes/ie_cursors.js";
import { HCStrings } from "../includes/strrefs.js";
import { putArea } from "../plugins/AREImporter/AREImporter.js";
import { gamStoredFileSize, putGame } from "../plugins/GAMImporter/GAMImporter.js";
import { NullSource } from "../plugins/NullSource/NullSource.js";
import { ScriptableType } from "./Core.js";
import { FT, GUIColors, isInvalidStrRef } from "./DisplayMessage.js";
import { FX_RESULT } from "./EffectQueue.js";
import { SELECT_REPLACE } from "./Game.js"; // Game.h constant; runtime-only use (cycle-safe)
import { Control, ControlType, INVALID_VALUE } from "./GUI/Control.js";
import { EventMgr, EventType, GEM_MOD } from "./GUI/EventMgr.js"; // Interface.cpp:322–323 statics
import { DF, GameControl, ScreenFlags } from "./GUI/GameControl.js";
import { globalColorCycle } from "./GUI/GUIAnimation.js";
import {
	getGuiDictionary,
	getScriptingView,
	getViews,
	getWindow,
	setGuiDictionary,
	setLabelFeatureProvider,
	viewAddAlias,
} from "./GUI/GUIScriptInterface.js";
import { Tooltip } from "./GUI/Tooltip.js";
import { DragOp, ViewFlags } from "./GUI/View.js";
import { WindowFlags } from "./GUI/Window.js";
import { CursorFeedback, WindowManager } from "./GUI/WindowManager.js";
import { GEMRB_STRING } from "./InterfaceConfig.js";
import {
	IE_INV_ITEM,
	Inventory,
	sanitizeItem as inventorySanitizeItem,
	SLOT,
	SLOT_EFFECT,
} from "./Inventory.js";
import { KEY_SETTING } from "./KeyMap.js";
import { SubtitleSet } from "./MoviePlayer.js";
import { CFGCache, Verbal } from "./Scriptable/Actor.js";
import { SCR, Scriptable, TRIGGER, TriggerEntry } from "./Scriptable/Scriptable.js";
import { ScriptEngine } from "./ScriptEngine.js";
import { Spellbook } from "./Spellbook.js";
import { Timer } from "./Timer.js";
import { setVideoDriver, VideoDriver } from "./Video/Video.js";
import { GAMVersion } from "./versions.js";

// FeedbackType already has its canonical home in DisplayMessage.js; Interface.h:245–255 only
// declares the same bit values, so re-export them instead of maintaining a second table.
export { FT as FeedbackType };

/** SlotType (Interface.h:81–89) and the slottype.2da half of the ctor (Interface.cpp:2735–2805). */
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
		// Interface::SlotTypes/slotTypes canonical store (Interface.cpp:2742–2745)
		slotTypesStore = this.slots;
	}

	/** FindSlot (Interface.cpp:2808–2816) uses the first matching file row. */
	findSlot(index) {
		const slot = index >>> 0;
		const row = this.slots.findIndex((entry) => entry.slot === slot);
		return Math.max(0, row);
	}

	// QuerySlot accessors (Interface.cpp:2818–2873) address the indexed entry.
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
 * InitItemTypes' slotmatrix (Interface.cpp:2681–2705) + CanUseItemType / CheckItemType
 * (Interface.cpp:2929–3021): which slot types each ITM type may enter, and whether an actor
 * may use an item there (two-handed rule, class/race/alignment usability, UMD marker,
 * has-a-usable-ability check). `say(hcString)` receives the constant feedback strings.
 */
// Interface.cpp:171–174
const IDT_FAILURE = 0;
const IDT_CRITRANGE = 1;
const IDT_CRITMULTI = 2;
const IDT_SKILLPENALTY = 3;

export class ItemTypeTable {
	/** InitItemTypes' item-type half (Interface.cpp:2681–2732) — verified, unit-tested (interface-itemtype.test.js).
	 * @param itemtype itemtype.2da; @param itemdata itemdata.2da (optional, IWD2) */
	constructor(itemtype, itemdata = null) {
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
		// itemtype data (Interface.cpp:2708–2732): armor failure, crit range, crit multiplier,
		// skill penalty; weapons default to 20 / x2, everything else to zeros
		this.itemtypedata = [];
		for (let i = 0; i < count; i++) {
			this.itemtypedata.push(
				this.slotmatrix[i] & SLOT.WEAPON ? [0, 20, 2, 0] : [0, 0, 0, 0], // IDT_* order
			);
		}
		if (itemdata) {
			const colcount = itemdata.getColumnCount();
			for (let i = 0; i < itemdata.getRowCount(); i++) {
				const itemtype = itemdata.queryFieldUnsigned(i, 0) & 0xffff;
				if (itemtype >= count) continue;
				// we don't need the itemtype column, since it is equal to the position
				for (let j = 0; j < colcount - 1 && j < 4; j++)
					this.itemtypedata[itemtype][j] = itemdata.queryFieldSigned(i, j + 1);
			}
		}
	}

	/** GetArmorFailure (Interface.cpp:2875–2882) — verified, unit-tested (interface-itemtype.test.js). */
	getArmorFailure(itemtype) {
		return this.#typeData(itemtype, SLOT.ARMOUR, IDT_FAILURE, 0);
	}

	/** GetShieldFailure (Interface.cpp:2884–2891) — verified, unit-tested (interface-itemtype.test.js). */
	getShieldFailure(itemtype) {
		return this.#typeData(itemtype, SLOT.SHIELD, IDT_FAILURE, 0);
	}

	/** GetArmorPenalty (Interface.cpp:2893–2900) — verified, unit-tested (interface-itemtype.test.js). */
	getArmorPenalty(itemtype) {
		return this.#typeData(itemtype, SLOT.ARMOUR, IDT_SKILLPENALTY, 0);
	}

	/** GetShieldPenalty (Interface.cpp:2902–2909) — verified, unit-tested (interface-itemtype.test.js). */
	getShieldPenalty(itemtype) {
		return this.#typeData(itemtype, SLOT.SHIELD, IDT_SKILLPENALTY, 0);
	}

	/** GetCriticalMultiplier (Interface.cpp:2911–2918) — verified, unit-tested (interface-itemtype.test.js). */
	getCriticalMultiplier(itemtype) {
		return this.#typeData(itemtype, SLOT.WEAPON, IDT_CRITMULTI, 2);
	}

	/** GetCriticalRange (Interface.cpp:2920–2927) — verified, unit-tested (interface-itemtype.test.js). */
	getCriticalRange(itemtype) {
		return this.#typeData(itemtype, SLOT.WEAPON, IDT_CRITRANGE, 20);
	}

	#typeData(itemtype, slot, field, fallback) {
		if (!(itemtype < this.slotmatrix.length)) return fallback; // itemtype >= ItemTypes
		if (this.slotmatrix[itemtype] & slot) return this.itemtypedata[itemtype][field];
		return fallback;
	}

	/** CheckItemType (Interface.cpp:3024–3027) — verified, unit-tested (interface-itemtype.test.js). */
	checkItemType(item, slotType) {
		return (this.slotmatrix[item.ItemType] ?? 0) & slotType;
	}

	/**
	 * CanUseItemType (Interface.cpp:2931–3022) — verified, unit-tested (interface-itemtype.test.js).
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
			// Interface.cpp:2962–2964 — `ieStrRef str = actor->Disabled(...)`; the test is
			// `str != ieStrRef::INVALID`, i.e. the *unsigned* all-ones sentinel (INV-8, r2140).
			const str = actor.disabled?.(item.Name, item.ItemType) ?? ieStrRef.INVALID; // custom strings
			if (!isInvalidStrRef(str) && !equipped) {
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
// The order GameData resolves resources in. The profile override branch currently
// mounts portraits and scripts. GemRB's own override/ and unhardcoded/ dirs are vendored static
// maps (StaticDirectoryImporter); the Cache dir is FileCache's in-memory CachePath.

/** RESOURCE_DIRECTORY (Interface.h:238–243). */
export const RESOURCE_DIRECTORY = Object.freeze({
	CHR_PORTRAITS: 0,
	CHR_SOUNDS: 1,
	CHR_EXPORTS: 2,
	CHR_SCRIPTS: 3,
});

/**
 * GetResourceDirectory (Interface.cpp:2272–2310). The profile folder is relative
 * to the host filesystem's root when no profile base path is supplied.
 */
export function getResourceDirectory(
	{ config, hasFeature, userProfilePath = "" },
	type,
	profile = false,
	localized = false,
) {
	let resourcePath = "";
	let filter = null;
	switch (type) {
		case RESOURCE_DIRECTORY.CHR_PORTRAITS:
			resourcePath = config.GamePortraitsPath;
			filter = new ExtFilter("bmp");
			if (isAvailable(SClassID.IE_PNG_CLASS_ID)) {
				filter = new OrPredicate(filter, new ExtFilter("png"));
			}
			break;
		case RESOURCE_DIRECTORY.CHR_SOUNDS:
			resourcePath = config.GameSoundsPath;
			if (!hasFeature?.(GFFlags.SOUNDFOLDERS)) filter = new ExtFilter("wav");
			break;
		case RESOURCE_DIRECTORY.CHR_EXPORTS:
			resourcePath = config.GameCharactersPath;
			filter = new ExtFilter("chr");
			break;
		case RESOURCE_DIRECTORY.CHR_SCRIPTS:
			resourcePath = config.GameScriptsPath;
			filter = new OrPredicate(new ExtFilter("bs"), new ExtFilter("bcs"));
			break;
		default:
			Log(LogLevel.ERROR, "Interface", "Unknown resource directory type: {}!", type);
	}
	let basePath = profile ? pathJoin(userProfilePath, config.GameProfile) : config.GamePath;
	// Port addition: list the same localized voice directory mounted by AddGameOverrides
	// (Interface.cpp:265–272). EE installations ship their stock voices there.
	if (localized) basePath = pathJoin(basePath, config.GameLanguagePath);
	const dirIt = new DirectoryIterator(pathJoin(basePath, resourcePath));
	dirIt.setFilterPredicate(filter);
	return dirIt;
}

/**
 * engine.lua's `engine_name` (Interface.cpp:232–242) — the EE profile folder name, read with
 * upstream's token walk: the first line containing `engine_name`, the first quote at or after
 * column 11, then the value between that quote and the last-but-one character.
 * @param {?string} text engine.lua content (the file lives in the game folder, not a BIF)
 * @returns {string} the profile name, "" when the file names none
 */
export function readEngineName(text) {
	if (!text) return "";
	for (const line of String(text).split(/\r?\n/)) {
		if (!line.includes("engine_name")) continue;
		const quote = line.indexOf('"', 11);
		if (quote < 0) {
			// Upstream's substr would throw here (npos); report and keep the default (rule 12).
			Log(LogLevel.WARNING, "Interface", "engine.lua engine_name line has no quoted value");
			return "";
		}
		return line.substr(quote + 1, line.length - quote - 2);
	}
	return "";
}

/**
 * AddGameOverrides (Interface.cpp:208–283) — one function with upstream's `home` flag.
 *
 * `home` mounts the user-profile copies of the same folders *before* the game-side ones: EE
 * installs keep the player's own portraits, characters, sounds and overrides there, and the
 * profile folder name comes from `<GamePath>/engine.lua`'s `engine_name` (Interface.cpp:232–253), falling
 * back to GemRB's literal when the file names none. The call itself sets
 * `config.GameProfile`, which `getResourceDirectory(..., profile=true)` later reads
 * (Interface.cpp:2278).
 *
 * @param {import("@gemrb-js/formats/core/ResourceManager.js").ResourceManager} rm
 * @param {import("./InterfaceConfig.js").CoreSettings} config
 * @param {boolean} home home/profile arm (Interface.cpp:216–253) vs the game arm (Interface.cpp:255–282)
 * @param {{ userProfilePath?: string, engineLuaText?: ?string, dirExists?: (p: string) => boolean, makeDirectory?: (p: string) => boolean }} [deps]
 */
export function addGameOverrides(rm, config, home = false, deps = {}) {
	let basePath = config.GamePath;
	let flags = 0;
	if (home) {
		flags = RM_SILENT;
		basePath = deps.userProfilePath ?? "";
		if (basePath === "") return; // Interface.cpp:221 — no home directory, nothing to mount
		// Interface.cpp:226–227 — a game folder without engine.lua is not an EE install
		if (deps.engineLuaText === null || deps.engineLuaText === undefined) return;
		let profile = readEngineName(deps.engineLuaText);
		if (profile === "") {
			profile = "Infinity Engine - Enhanced Edition"; // Interface.cpp:245–247
			basePath = pathJoin(basePath, profile);
			if (!deps.makeDirectory?.(basePath)) return;
		} else {
			basePath = pathJoin(basePath, profile); // Interface.cpp:249
		}
		if (!deps.dirExists?.(basePath)) return; // Interface.cpp:252
		config.GameProfile = profile; // Interface.cpp:253
	}
	if (!home) {
		// Interface.cpp:255–257 — the localized movie folder exists only under GamePath
		rm.addSource(
			pathJoin(basePath, config.GameLanguagePath, config.GameMoviesPath),
			"Movies i18n",
			() => new DirectoryImporter(),
			0,
			true,
		);
	}
	rm.addSource(
		pathJoin(basePath, config.GameMoviesPath),
		"Movies",
		() => new DirectoryImporter(),
		flags,
		true,
	);
	rm.addSource(
		pathJoin(basePath, config.GamePortraitsPath),
		"Portraits",
		() => new CachedDirectoryImporter(),
		flags,
	);
	if (!home) {
		// Interface.cpp:269–271 — same for the localized sounds
		rm.addSource(
			pathJoin(basePath, config.GameLanguagePath, config.GameSoundsPath),
			"Sounds i18n",
			() => new DirectoryImporter(),
			0,
			true,
		);
	}
	rm.addSource(
		pathJoin(basePath, config.GameSoundsPath),
		"Sounds",
		() => new DirectoryImporter(),
		flags,
		true,
	);
	rm.addSource(
		pathJoin(basePath, config.GameScriptsPath),
		"Scripts",
		() => new CachedDirectoryImporter(),
		flags,
	);
	rm.addSource(
		pathJoin(basePath, config.GameOverridePath),
		"Override",
		() => new CachedDirectoryImporter(),
		flags,
	);
}

/**
 * FileStream::Create(folder, name, type) into a save folder, or into CachePath, which is
 * an in-memory directory in the port (FileCache.js). Returns a stream; close() commits.
 */
function createOutput(folder, name, ext) {
	if (folder === CachePath) {
		const path = pathJoinExt(CachePath, name, ext);
		return new CacheFileStream(path);
	}
	const str = new FileStream();
	return str.create(pathJoinExt(folder, name, ext)) ? str : null;
}

/** Interface::GlobalScript (Interface.h:372) + WorldMapName[2] (:373) — canonical
 * stores; written by GemRB.SetMasterScript (GUIScript.cpp:1504–1514). */
let globalScript = "BALDUR";
let worldMapNames = ["WORLDMAP", ""];

export function setGlobalScript(ref) {
	globalScript = String(ref ?? "").trim();
}

export function getGlobalScript() {
	return globalScript;
}

export function setWorldMapNames(name1, name2 = "") {
	worldMapNames = [String(name1 ?? "").trim(), String(name2 ?? "").trim()];
}

export function getWorldMapNames() {
	return worldMapNames;
}

/**
 * Interface::UpdateMasterScript (Interface.cpp:2658–2679): re-arm the game's
 * master script (Game.cpp:72 — scratch 0 = SCR_OVERRIDE, not the default!) and
 * reload the world map pair when present.
 * Deviation (thin seam, rule 13): upstream opens a WorldMapMgr plugin over two
 * streams; plugin plumbing is the host's scheduler, so the reload arrives as an
 * injected `loadWorldMap(names)` returning the WorldMapArray.
 * @param {{ game?: object|null, loadWorldMap?: ((names: string[]) => object|null)|null }} opts
 */
export function updateMasterScript({ game = null, loadWorldMap = null } = {}) {
	if (game) game.setScript?.(globalScript, SCR.OVERRIDE); // Interface.cpp:2660, Game.cpp:72
	if (!loadWorldMap) {
		// Rule 12 port addition: upstream's failed MakePluginHolder is silent-ish.
		Log(LogLevel.DEBUG, "Core", "UpdateMasterScript: no worldmap loader injected");
		return;
	}
	// Interface.cpp:2667–2673 — on a failed Open upstream still assigns
	// worldmap = wmp_mgr->GetWorldMapArray() (null/empty), it does NOT keep the old map.
	const wmp = loadWorldMap(worldMapNames);
	if (!wmp) {
		Log(
			LogLevel.WARNING,
			"Core",
			"UpdateMasterScript: could not load world map '{}' (companion '{}'); the live map is dropped (Interface.cpp:2673)",
			worldMapNames[0],
			worldMapNames[1] || "<none>",
		);
	}
	worldMapInstance = wmp ?? null;
}

let worldMapInstance = null;

/** Interface::worldmap (Interface.h) — the live world map array. */
export function getWorldMap() {
	return worldMapInstance;
}

/** Set the live world map (assigned by LoadGame/UpdateMasterScript upstream). */
export function setWorldMap(map) {
	worldMapInstance = map ?? null;
}

/**
 * Interface::GetWorldMap(const ResRef&) (Interface.cpp:1302–1307) — find the map
 * containing `area` AND set it current (FindAndSetCurrentMap mutates; upstream
 * GetWorldMap() (Interface.cpp:1294–1300) is the same law against game->CurrentArea).
 */
export function getWorldMapForArea(area) {
	if (!worldMapInstance) {
		Log(LogLevel.ERROR, "Core", "GetWorldMap: no world map loaded ('{}')", area);
		return null;
	}
	return worldMapInstance.getWorldMap(worldMapInstance.findAndSetCurrentMap(area));
}

/** Interface::GetWorldMap() (Interface.cpp:1294–1300). */
export function getCurrentWorldMap(game) {
	return getWorldMapForArea(game?.currentArea ?? "");
}

/** Interface::IsAvailable (Interface.cpp:1289–1292) — PluginMgr::Get()->IsAvailable. */
export function isAvailable(filetype) {
	return PluginMgr.Get().isAvailable(filetype);
}

/**
 * Interface::ThrowException — GemRB logs ERROR then aborts (exit); a portable
 * host cannot exit the process from library code, so this logs (rule 12) and
 * throws the same message to the caller/boot. Interface.cpp:69–73.
 */
export function throwException(message) {
	Log(LogLevel.ERROR, "Core", message);
	throw new Error(message);
}

// PluginFlags (PluginLoader.h:13–19): per-plugin SKIP/DELAY from the config.
const PluginFlagsType = Object.freeze({ SKIP: 0, DELAY: 1 });
let pluginFlags = new Map();

export function getPluginFlags() {
	return pluginFlags;
}

/** plugin_flags_t (PluginLoader.h:19) — StringMap::Set for one name. */
export function setPluginFlag(name, type) {
	pluginFlags.set(String(name).toUpperCase(), type);
}

/**
 * Interface::LoadPlugins (Interface.cpp:1154–1185): config SkipPlugin /
 * DelayPlugin arm the plugin flags; the loader seam stands for the dynamic
 * `GemRB::LoadPlugins(PluginsPath)` walk (ES-module imports replace dlopen —
 * PluginLoader.js ledger says "replaced"); zero plugins or a missing REQUIRED
 * plugin (2DA/INI/TLK/BAM) throws; plugins then get `RunInitializers(config)`.
 * @param {{ config?: object|null, loadPluginsImpl?: ((flags: Map<string, number>) => void)|null } & object} seams
 */
export function loadPlugins(seams = {}) {
	const config = seams.config ?? getConfig();
	pluginFlags = new Map();
	if (config?.SkipPlugin) setPluginFlag(config.SkipPlugin, PluginFlagsType.SKIP); // Interface.cpp:1157–1159
	if (config?.DelayPlugin) setPluginFlag(config.DelayPlugin, PluginFlagsType.DELAY); // Interface.cpp:1161–1163

	Log(LogLevel.MESSAGE, "Core", "Starting Plugin Manager..."); // Interface.cpp:1165
	const plugin = PluginMgr.Get(); // Interface.cpp:1166
	seams.loadPluginsImpl?.(pluginFlags); // Interface.cpp:1173–1179 (config.PluginsPath walk)
	if (plugin && plugin.getPluginCount()) {
		Log(LogLevel.MESSAGE, "Core", "Plugin Loading Complete..."); // Interface.cpp:1181
	} else {
		throwException("Plugin Loading Failed, check path..."); // Interface.cpp:1183
	}
	plugin.runInitializers(config); // Interface.cpp:1185

	for (const type of [
		SClassID.IE_2DA_CLASS_ID,
		SClassID.IE_INI_CLASS_ID,
		SClassID.IE_TLK_CLASS_ID,
		SClassID.IE_BAM_CLASS_ID,
	]) {
		if (!isAvailable(type)) {
			throwException(`Missing required plugin for ${typeExt(type)}`); // Interface.cpp:1187–1191
		}
	}
}

// Interface's audio members (Interface.h): AudioDriver, AudioSettings,
// AmbientMgr, AudioPlayback — canonical stores for the core-> getters
// (:1312–1332). The audio backend is a platform seam (skipped for boot today).
let audioDriver = null;
let audioSettings = null;
let ambientManager = null;
let audioPlayback = null;

export function setAudioDriver(driver) {
	audioDriver = driver ?? null;
}

/** Interface::GetAudioDrv (Interface.cpp:1320–1323). */
export function getAudioDrv() {
	return audioDriver;
}

export function setAudioSettings(settings) {
	audioSettings = settings ?? null;
}

/** Interface::GetAudioSettings (Interface.cpp:1325–1328). */
export function getAudioSettings() {
	return audioSettings;
}

export function setAmbientManager(manager) {
	ambientManager = manager ?? null;
}

/** Interface::GetAmbientManager (Interface.cpp:1315–1318). */
export function getAmbientManager() {
	return ambientManager;
}

export function setAudioPlayback(playback) {
	audioPlayback = playback ?? null;
}

/** Interface::GetAudioPlayback (Interface.cpp:1330–1333). */
export function getAudioPlayback() {
	return audioPlayback;
}

// Interface::strrefHandle (Interface.h:374) — the one-shot playback started by a
// TLK entry's sound (`TLKImporter::GetString`, TLKImporter.cpp:413–414), kept so
// PlayMovie can stop it before the movie audio starts (Interface.cpp:2138–2140).
let strrefHandle = null;

export function getStrrefHandle() {
	return strrefHandle;
}

export function setStrrefHandle(handle) {
	strrefHandle = handle ?? null;
}

// The VideoDriver store lives in core/Video/Video.js (ES live binding, Video.h:208
// assigned at Interface.cpp:1087). InitAudio's members (:1143–1149) are stored here.
let musicHolder = null;
let iniResdata = null;
let audioSpatialMonitor = null;
let musicLoop = null;
// Interface::INIparty/INIbeasts/INIquests (Interface.h:463–474) — loaded from GamePath only
// for HAS_PARTY_INI (iwd2) / HAS_BEASTS_INI (pst) games (Interface.cpp:572–606); null elsewhere.
let partyIni = null;
let beastsIni = null;
let questsIni = null;
// Interface::palettes16/32/256 (Interface.h:402–404 members) — LoadPalette<SIZE> fills them
// (Interface.cpp:536–539); boot registers the decoded rows here.
let palettes16 = [];
let palettes32 = [];
let palettes256 = [];
// SetGame/GetGame (Interface.h:480–484) — the Interface's own `Interface::game` member.
let gameHolder = null;

/** Interface::GetVideoDriver (Interface.h) — reads the Video.js live binding. */
export function getVideoDriver() {
	return VideoDriver;
}

export function getMusicMgr() {
	return musicHolder; // Interface::GetMusicMgr (Interface.cpp:2037–2040)
}
export function getIniResdata() {
	return iniResdata;
}
/**
 * Test/host injection for the Interface::INIresdata member (read by GetResDataINI,
 * Interface.h:475–478). Upstream has no setter: the canonical writer is
 * `initAudioResdata` (Interface.cpp:1125–1134), which boot calls; this seam only lets a
 * harness install a parsed INI without a resource stream (wave-15 W15-32).
 */
export function setIniResdata(ini) {
	iniResdata = ini ?? null;
}

/** Interface::GetPartyINI (Interface.h:463–466). */
export function setPartyIni(ini) {
	partyIni = ini ?? null;
}
export function getPartyIni() {
	return partyIni;
}
/** Interface::GetBeastsINI (Interface.h:467–470). */
export function setBeastsIni(ini) {
	beastsIni = ini ?? null;
}
export function getBeastsIni() {
	return beastsIni;
}
/** Interface::GetQuestsINI (Interface.h:471–474). */
export function setQuestsIni(ini) {
	questsIni = ini ?? null;
}
export function getQuestsIni() {
	return questsIni;
}

/** Interface::SetGame / GetGame (Interface.h:480–484). */
export function setGame(game) {
	gameHolder = game ?? null;
}
export function getGame() {
	return gameHolder;
}

/** Registers the decoded LoadPalette<SIZE> rows (Interface.cpp:536–539). */
export function setPaletteRows(size, rows) {
	if (size === 16) palettes16 = rows ?? [];
	else if (size === 32) palettes32 = rows ?? [];
	else if (size === 256) palettes256 = rows ?? [];
}
/** GetPalette16/32/256 (Interface.h:402–404): an out-of-range idx falls back to palette 0.
 * Empty table returns null — deviation: upstream indexes [0] of the vector unconditionally
 * (UB when LoadPalette failed); the port cannot fabricate a palette. */
function paletteAt(rows, idx) {
	if (!rows.length) return null;
	const at = idx & 0xff; // the parameter is a uint8_t: a colour stat packs four gradients
	return rows[at >= rows.length ? 0 : at];
}
export function getPalette16(idx) {
	return paletteAt(palettes16, idx);
}
export function getPalette32(idx) {
	return paletteAt(palettes32, idx);
}
export function getPalette256(idx) {
	return paletteAt(palettes256, idx);
}
/** GetMusicLoop (Interface.cpp:1340–1343). */
export function getMusicLoop() {
	return musicLoop;
}
/** Interface::InitAudio member store (:1148–1149) — host/boot injects the loop. */
export function setMusicLoop(loop) {
	musicLoop = loop ?? null;
}
/** Interface::GetMusicMgr holder store (:1110–1114) — host/boot injects the plugin. */
export function setMusicMgr(mgr) {
	musicHolder = mgr ?? null;
}
/** GetAudioSpatialMonitor (Interface.cpp:1335–1338). */
export function getAudioSpatialMonitor() {
	return audioSpatialMonitor;
}
/** Interface::InitAudio member store (:1150) — host/boot injects the monitor. */
export function setAudioSpatialMonitor(monitor) {
	audioSpatialMonitor = monitor ?? null;
}

/**
 * Interface::InitVideo (Interface.cpp:1084–1093): pick the driver by config
 * name, throw when there is none or Init fails. The driver factory is a seam
 * (the host's video plugin — PluginMgr.getDriver upstream).
 */
export function initVideo(seams = {}) {
	Log(LogLevel.MESSAGE, "Core", "Initializing Video Driver..."); // Interface.cpp:1086
	const config = seams.config ?? getConfig();
	const driver =
		seams.getDriver?.(String(config?.VideoDriverName ?? "")) ??
		PluginMgr.Get().getDriver("video", String(config?.VideoDriverName ?? "")); // Interface.cpp:1087
	if (!driver) throwException("No Video Driver Available."); // Interface.cpp:1088–1090
	if (typeof driver.init !== "function") {
		// Port addition: a malformed injected driver cannot satisfy the virtual Init contract.
		Log(LogLevel.ERROR, "Core", "Cannot initialize video driver: Init method unavailable");
		throwException("Cannot Initialize Video Driver.");
	}
	const result = driver.init();
	if (!Number.isInteger(result)) {
		Log(LogLevel.ERROR, "Core", "Cannot initialize video driver: invalid Init result {}", result);
		throwException("Cannot Initialize Video Driver.");
	}
	if (result === GEM_ERROR) throwException("Cannot Initialize Video Driver."); // Interface.cpp:1091–1093
	setVideoDriver(driver); // the Video.js live binding (Interface.cpp:1087)
}

/**
 * Interface::Setup input statics (Interface.cpp:322–325), right after InitVideo:
 * the touch probe (config.TouchInput < 0 asks the video driver; CoreSettings
 * default −1, InterfaceConfig.h), the double-click/repeat delays and the GC
 * debug flags land on the EventMgr/Control/GameControl class statics. A missing
 * driver headless reads touch as false (port addition for the harness; upstream
 * Setup throws before this line when no driver exists).
 */
export function setupInputStatics(config = getConfig()) {
	EventMgr.TouchInputEnabled = Boolean(
		(config?.TouchInput ?? -1) < 0
			? (VideoDriver?.touchInputEnabled?.() ?? false)
			: config.TouchInput,
	); // :322
	EventMgr.DCDelay = config?.DoubleClickDelay ?? 250; // :323 (InterfaceConfig.h default)
	Control.ActionRepeatDelay = config?.ActionRepeatDelay ?? 250; // :324 (Control.cpp:22 default)
	GameControl.DebugFlags = config?.DebugFlags ?? 0; // :327
	// :328 — the gamepad pointer settings (UE-PI-1: this line was missing, so the pointer speed
	// stayed 0 and the left stick never moved the cursor). Defaults are InterfaceConfig.h's.
	if (VideoDriver?.configurePointer) {
		VideoDriver.configurePointer(
			config?.GamepadPointerSpeed ?? 10,
			config?.GamepadPointerAccel ?? 103,
			config?.GamepadLDeadZone ?? 5000,
			config?.GamepadRDeadZone ?? 5000,
		);
	} else {
		// Port addition (rule 12): upstream always has a driver here (InitVideo throws first).
		Log(
			LogLevel.DEBUG,
			"Core",
			"setupInputStatics: no video driver with configurePointer; gamepad pointer not configured",
		);
	}
}

/**
 * Interface::InitAudio (Interface.cpp:1096–1152): sound driver (throw on
 * missing/failed init), Music Manager holder (throw), music list from
 * `songlist` col 1 with HAS_SONGLIST else `music` col 0 (Interface.cpp:1114–1126),
 * resdata/sounds INI when RESDATA_INI/SOUNDS_INI (Interface.cpp:1128–1138), SFX channel
 * table (Interface.cpp:1140–1144), screen size into AudioSettings (:1146), then the
 * AmbientMgr / AudioPlayback / SpatialMonitor / MusicLoop members (Interface.cpp:1148–1152).
 * Every backend piece is a seam — audio is a platform boundary.
 */
export function initAudio(seams = {}) {
	const config = seams.config ?? getConfig();
	initAudioDriver(seams); // Interface.cpp:1098–1106
	initAudioMusicManager(seams); // Interface.cpp:1108–1112
	initAudioMusicList(seams); // Interface.cpp:1114–1126
	initAudioResdata(seams); // Interface.cpp:1128–1138
	initAudioSoundChannels(seams); // Interface.cpp:1140–1144

	getAudioSettings()?.setScreenSize?.({ width: config?.Width ?? 0, height: config?.Height ?? 0 }); // Interface.cpp:1146

	ambientManager = seams.makeAmbientManager?.() ?? null; // Interface.cpp:1148
	audioPlayback = seams.makeAudioPlayback?.(seams.defaultSounds ?? null) ?? null; // Interface.cpp:1149
	audioSpatialMonitor = seams.makeSpatialMonitor?.() ?? null; // Interface.cpp:1150
	musicLoop = seams.makeMusicLoop?.() ?? null; // Interface.cpp:1151
}

/**
 * Interface::InitAudio's sound-driver step (Interface.cpp:1098–1107): pick the
 * driver by config name, throw when there is none or Init fails, then publish it
 * as the Interface's AudioDriver. Split out (port addition) because boot's
 * audio happens before GameData exists — the same step runs early, the rest of
 * InitAudio later (deviation r1185).
 */
export function initAudioDriver(seams = {}) {
	const config = seams.config ?? getConfig();
	Log(LogLevel.MESSAGE, "Core", "Starting up the Sound Driver..."); // :1098
	const driver = seams.getAudioDriverImpl?.(String(config?.AudioDriverName ?? "")) ?? null; // :1099–1101
	if (!driver) throwException("Failed to load sound driver."); // :1102–1104
	if (!driver.init?.()) throwException("Failed to initialize sound driver."); // :1105–1107
	setAudioDriver(driver);
	return driver;
}

/** Interface::InitAudio's MusicMgr holder step (Interface.cpp:1109–1113). */
export function initAudioMusicManager(seams = {}) {
	Log(LogLevel.MESSAGE, "Core", "Initializing Music Manager..."); // :1109
	const music = seams.makeMusicMgr?.() ?? null; // :1110 MakePluginHolder<MusicMgr>
	if (!music) throwException("Failed to load Music Manager."); // :1111–1113
	musicHolder = music;
	return music;
}

/** Interface::InitAudio's music-list step (Interface.cpp:1115–1123). */
export function initAudioMusicList(seams = {}) {
	Log(LogLevel.MESSAGE, "Core", "Loading music list..."); // :1115
	// bg1/pst have no songlist .2da — an override `music` table supplies it (:1117–1119)
	const ret = (seams.hasFeature ?? hasFeature)(GFFlags.HAS_SONGLIST)
		? readMusicTable("songlist", 1, seams) // :1116
		: readMusicTable("music", 0, seams); // :1119
	if (!ret) Log(LogLevel.WARNING, "Core", "Didn't find music list."); // :1121–1123
	return ret;
}

/** Interface::InitAudio's resdata/sounds INI step (Interface.cpp:1125–1134). */
export function initAudioResdata(seams = {}) {
	// the sibling steps read `seams.hasFeature`; reading the module flag made this step
	// undrivable by injection (wave-14 S2-07)
	const hf = seams.hasFeature ?? hasFeature;
	const resdata = hf(GFFlags.RESDATA_INI); // :1125
	if (resdata || hf(GFFlags.SOUNDS_INI)) {
		Log(LogLevel.MESSAGE, "Core", "Loading resource data File..."); // :1130
		const dataMgr = seams.makeIniDataFile?.() ?? null; // :1128 MakePluginHolder<DataFileMgr>
		const stream = seams.getResourceStream?.(resdata ? "resdata" : "sounds"); // :1129–1130
		if (!stream || !dataMgr || !dataMgr.open?.(stream)) {
			Log(LogLevel.WARNING, "Core", "Failed to load resource data."); // :1132–1134
		} else {
			iniResdata = dataMgr;
		}
	}
}

/** Interface::InitAudio's SFX channel table step (Interface.cpp:1137–1141). */
export function initAudioSoundChannels(seams = {}) {
	Log(LogLevel.MESSAGE, "Core", "Setting up SFX channels..."); // :1137
	if (!readSoundChannelsTable(seams)) {
		// :1138
		Log(LogLevel.WARNING, "Core", "Failed to read channel table."); // :1139–1141
		return false;
	}
	return true;
}

// Interface::itemTypeTable (Interface.h) — InitItemTypes' ItemTypeTable, the
// home of the itemtype-based AC/penalty/critical queries (:2869–2922) and the
// equip rules (:2924–3016).
let itemTypeTableStore = null;

export function setItemTypeTable(table) {
	itemTypeTableStore = table ?? null;
}

export function getItemTypeTable() {
	return itemTypeTableStore;
}

function itemTypeQuery(itemtype, method, fallback) {
	if (!itemTypeTableStore) return fallback; // rule 12: silent 0 upstream before InitItemTypes
	return itemTypeTableStore[method]?.(itemtype) ?? fallback;
}

/** GetArmorFailure (Interface.cpp:2875–2882). */
export function getArmorFailure(itemtype) {
	return itemTypeQuery(itemtype, "getArmorFailure", 0);
}

/** GetShieldFailure (Interface.cpp:2884–2891). */
export function getShieldFailure(itemtype) {
	return itemTypeQuery(itemtype, "getShieldFailure", 0);
}

/** GetArmorPenalty (Interface.cpp:2893–2900). */
export function getArmorPenalty(itemtype) {
	return itemTypeQuery(itemtype, "getArmorPenalty", 0);
}

/** GetShieldPenalty (Interface.cpp:2902–2909). */
export function getShieldPenalty(itemtype) {
	return itemTypeQuery(itemtype, "getShieldPenalty", 0);
}

/** GetCriticalMultiplier (:2911–2918) — default 2 when the type isn't a weapon. */
export function getCriticalMultiplier(itemtype) {
	return itemTypeQuery(itemtype, "getCriticalMultiplier", 2);
}

/** GetCriticalRange (:2920–2927) — default 20. */
export function getCriticalRange(itemtype) {
	return itemTypeQuery(itemtype, "getCriticalRange", 20);
}

/** CanUseItemType (:2929–3015) over the canonical table. */
export function canUseItemType(
	slottype,
	item,
	actor = null,
	feedback = false,
	equipped = false,
	say = () => {},
) {
	return itemTypeTableStore?.canUseItemType?.(slottype, item, actor, feedback, equipped, say) ?? 0;
}

/** CheckItemType (Interface.cpp:3024–3027) over the canonical table. */
export function checkItemType(item, slotType) {
	return itemTypeTableStore?.checkItemType?.(item, slotType) ?? 0;
}

// Interface::slotTypes queries (Interface.cpp:2808–2873) over the canonical
// SlotTable store (SlotTypes = entries - 1, Interface.h:515). Out-of-range
// returns 0 (or an empty resref) exactly like upstream's guards.
function slotEntry(idx) {
	if (!slotTypesStore || idx >= slotTypesStore.length) return null;
	return slotTypesStore[idx >>> 0] ?? null;
}

/** FindSlot (Interface.cpp:2808–2816): first row whose slot matches; 0 when none. */
export function findSlot(slot) {
	if (!slotTypesStore) return 0;
	const row = slotTypesStore.findIndex((entry) => entry.slot === slot);
	return Math.max(0, row);
}

export function querySlot(idx) {
	return slotEntry(idx)?.slot ?? 0; // Interface.cpp:2818–2824
}

export function querySlotType(idx) {
	return slotEntry(idx)?.type ?? 0; // Interface.cpp:2826–2832
}

export function querySlotID(idx) {
	return slotEntry(idx)?.id ?? 0; // Interface.cpp:2834–2840
}

export function querySlotTip(idx) {
	return slotEntry(idx)?.tip ?? 0; // Interface.cpp:2842–2848
}

export function querySlotEffects(idx) {
	return slotEntry(idx)?.effects ?? 0; // Interface.cpp:2850–2856
}

export function querySlotFlags(idx) {
	return slotEntry(idx)?.flags ?? 0; // Interface.cpp:2858–2864
}

/** QuerySlotResRef (Interface.cpp:2866–2874): a blank resref when the index is out of range. */
export function querySlotResRef(idx) {
	return slotEntry(idx)?.resref ?? "";
}

// Interface::tokens / Interface::vars (Interface.h) — the two dictionaries every
// GUI script, dialog and script action shares via GetDictionary (:2012–2015)
// and GetTokenDictionary (:2016–2019). One process-wide store, like upstream.
// It starts empty (KEYSCROLL-1): InitializeVarsWithINI skips a key that is already there.
// Both ignore case (variables_t, InterfaceConfig.h:35; tokens_t, Interface.h:282).
const varsStore = new CaselessMap();
const tokensStore = new CaselessMap();

/** Interface::GetDictionary (Interface.cpp:2017–2020). */
export function getDictionary() {
	return varsStore;
}

/** Interface::GetTokenDictionary (Interface.cpp:2021–2024). */
export function getTokenDictionary() {
	return tokensStore;
}

/** Interface::GetToken (Interface.cpp:2026–2034): token lookup with a fallback. */
export function getToken(key, fallback = "") {
	return tokensStore.has(key) ? tokensStore.get(key) : fallback;
}

/** Interface::Roll (Interface.cpp:2255–2270) — delegates to the RNG law holder. */
export function roll(dice, size, add) {
	return rollRNG(dice, size, add);
}

/** Harness-only reset (rule 13 thin seam): upstream constructs one Interface per
 * process; a test creating a fresh engine clears the dictionaries to match. */
export function resetDictionaries() {
	varsStore.clear();
	tokensStore.clear();
}

/**
 * Interface::AskAndExit (Interface.cpp:1993–2012): movies stop first (they eat
 * events); the first attempt pauses the game, arms `AskAndExit=1`, opens the
 * GUIOPT quit message; the second attempt exits immediately.
 * @param {{ moviePlaying?: () => boolean, movieStop?: Function|null, game?: object|null,
 *   setPause?: (on: boolean) => void, runGUI?: ((m: string, f: string) => void)|null }} seams
 */
export function askAndExit(seams = {}) {
	const askExit = varsStore.get("AskAndExit") ?? 0; // Interface.cpp:1995
	if (seams.moviePlaying?.()) seams.movieStop?.(); // Interface.cpp:1998–2000
	if (seams.game && !askExit) {
		seams.setPause?.(true); // Interface.cpp:2003 SetPause(On)
		varsStore.set("AskAndExit", 1); // Interface.cpp:2004
		seams.runGUI?.("GUIOPT", "OpenQuitMsgWindow"); // Interface.cpp:2006
		Log(LogLevel.MESSAGE, "Info", "Press ctrl-c (or close the window) again to quit GemRB."); // Interface.cpp:2007
	} else {
		quitFlag |= QuitFlags.EXITGAME; // Interface.cpp:2009
	}
}

// Interface::CurrentContainer + UseContainer (Interface.h) — the loot-window
// pair HandleGUIBehaviour (:1953–1970) reads.
let currentContainer = null;
let useContainer = false;

/** Interface::GetCurrentContainer (Interface.cpp:3475–3478). */
export function getCurrentContainer() {
	return currentContainer;
}

export function getUseContainer() {
	return useContainer;
}

/**
 * Interface::GetFirstSelectedPC (Interface.cpp:3571–3592) — canonical home. The
 * selected PC with the lowest InParty slot; `forced` falls back to FindPC(1)
 * when nothing is selected. Game.js delegates here (the roster owner supplies
 * the game object — no class-graph edge INTO Interface.js, lesson r1148).
 */
export function getFirstSelectedPC(game, forced = false) {
	let ret = null;
	let slot = 0;
	const partySize = game?.getPartySize?.(false) ?? 0; // Interface.cpp:3574–3576
	if (!partySize) return null;
	for (let i = 0; i < partySize; i++) {
		const actor = game.getPC?.(i, false); // Interface.cpp:3578
		if (!actor?.isSelected?.()) continue; // Interface.cpp:3579–3580
		if (actor.InParty < slot || !ret) {
			ret = actor; // Interface.cpp:3582–3585
			slot = actor.InParty;
		}
	}
	if (forced && !ret) return game.findPC?.(1) ?? null; // Interface.cpp:3587–3589
	return ret;
}

/** Interface::GetFirstSelectedActor (Interface.cpp:3594–3601) — selected[0]. */
export function getFirstSelectedActor(game) {
	return game?.selected?.[0] ?? null;
}

// Interface::ProjectileServer / GuiScriptEngine holders (Interface.h) —
// canonical stores behind the core-> getters (GetProjectileServer :1304–1307).
let projectileServer = null;
let guiScriptEngine = null;

export function setProjectileServer(server) {
	projectileServer = server ?? null;
}

/** GetProjectileServer (Interface.cpp:1305–1308). */
export function getProjectileServer() {
	return projectileServer;
}

export function setGuiScriptEngine(engine) {
	guiScriptEngine = engine ?? null;
}

export function getGuiScriptEngine() {
	return guiScriptEngine;
}

/**
 * Interface::GetAnimationFPS (Interface.cpp:4242–4255) — canonical home: the
 * `animfps.2da` row-name lookup, first matching row's column 0; a missing table
 * or row falls back to ANI_DEFAULT_FRAMERATE (Animation.h:19). GameData holds a
 * delegate to this (GameData must not import Interface.js — lesson r1148 TDZ);
 * boot injects it with the gameData object.
 */
export function getAnimationFPS(gamedata, anim) {
	const table = gamedata?.loadTable?.("animfps", true); // Interface.cpp:4244
	if (!table) return ANI_DEFAULT_FRAMERATE; // Interface.cpp:4245
	const rows = table.getRowCount(); // upstream's function-local static (Interface.cpp:4247)
	const ref = String(anim).toLowerCase(); // ResRef compare is case-insensitive
	for (let i = 0; i < rows; i++) {
		if (ref !== table.getRowName(i).toLowerCase()) continue; // Interface.cpp:4249
		return table.queryFieldUnsigned(i, 0); // Interface.cpp:4251–4252
	}
	return ANI_DEFAULT_FRAMERATE; // Interface.cpp:4254
}

/**
 * Interface::GetRumour (Interface.cpp:3549–3568) — canonical home: load the DLG,
 * refuse with ERROR + -1 (Interface.cpp:3554–3558), read the selected PC (Interface.cpp:3559), forcefully
 * rerandomize `RandomNumValue` (Interface.cpp:3560; the script runtime owns the value,
 * GameScript.cpp:1882), and return the random eligible state's StrRef (Interface.cpp:3562–3566).
 * The GUIScript percent gate (GUIScript.cpp:7833–7849) stays in its own home.
 */
export function getRumour(dlgref, seams = {}) {
	const stream = seams.getResourceStream?.(String(dlgref)) ?? null; // Interface.cpp:3550
	const mgr = seams.makeDialogMgr?.(stream) ?? null; // Interface.cpp:3550 GetImporter<DialogMgr>
	const dlg = mgr?.getDialog?.() ?? null; // Interface.cpp:3551–3552
	if (!dlg) {
		Log(LogLevel.ERROR, "Interface", `Cannot load dialog: ${dlgref}`); // Interface.cpp:3554–3558
		return -1;
	}
	const pc = seams.getSelectedPCSingle?.(false) ?? null; // Interface.cpp:3559
	seams.rerandomize?.(); // Interface.cpp:3560 — RandomNumValue = RAND<int>()
	let ret = -1;
	const i = dlg.findRandomState?.(pc, seams.runtime) ?? -1; // Interface.cpp:3562
	if (i >= 0) {
		ret = dlg.getState?.(i)?.StrRef ?? -1; // Interface.cpp:3563–3566
	}
	return ret;
}

/** Interface::lists (Interface.h:297) — the GetListFrom2DA cache, keyed by table. */
const listsStore = new Map();

/** Interface::GetListFrom2DAInternal (Interface.cpp:4126–4139) — column 0 of a
 * 2DA as unsigned dword rows; a missing table yields an empty list. */
export function getListFrom2DAInternal(gamedata, resref) {
	const ret = [];
	const tab = gamedata?.loadTable?.(resref) ?? null; // Interface.cpp:4129
	if (tab) {
		const count = tab.getRowCount(); // Interface.cpp:4131–4135
		for (let i = 0; i < count; i++) ret.push(tab.queryFieldUnsigned(i, 0));
	}
	return ret;
}

/** Interface::GetListFrom2DA (Interface.cpp:4141–4148) — cached by table name;
 * GameData delegates here through a boot-injected impl (r1148 TDZ). */
export function getListFrom2DA(gamedata, tablename) {
	if (listsStore.has(tablename)) return listsStore.get(tablename); // Interface.cpp:4143–4144
	const list = getListFrom2DAInternal(gamedata, tablename); // Interface.cpp:4145
	listsStore.set(tablename, list); // Interface.cpp:4146
	return list;
}

/** Clear the 2DA-list cache (fresh tables after a game reload). */
export function resetLists() {
	listsStore.clear();
}

// Interface::DeathVarFormat (Interface.cpp:169): the death-variable format
// string; the Interface constructor arms IWD2's "_DEAD{}" for a game with
// GFFlags::IWD2_DEATHVARFORMAT (Interface.cpp:584–586, inside `Interface::Interface` :281).
const IWD2DeathVarFormat = "_DEAD{}"; // :168
let deathVarFormat = "SPRITE_IS_DEAD{}"; // :169

/** Interface::GetDeathVarFormat (Interface.cpp:920–923). */
export function getDeathVarFormat() {
	return deathVarFormat;
}

/** The Interface constructor's arm (:584–586) — switch to the IWD2 format when the game flags it. */
export function setDeathVarFormatFromFeature(hasFeature) {
	if (hasFeature?.(GFFlags.IWD2_DEATHVARFORMAT)) deathVarFormat = IWD2DeathVarFormat;
	else deathVarFormat = "SPRITE_IS_DEAD{}";
}

/**
 * Interface::SetCurrentContainer (Interface.cpp:3492–3500): the action is
 * aborted (pointer cleared) when the first selected PC is not the actor that
 * opened the container; `flag` is the upstream UseContainer.
 */
export function setCurrentContainer(actor, container, flag = false, getFirstSelectedPC = null) {
	if (actor !== (getFirstSelectedPC?.() ?? null)) {
		currentContainer = null; // Interface.cpp:3495–3498
		return;
	}
	currentContainer = container;
	useContainer = Boolean(flag);
}

/** Interface::CloseCurrentContainer (Interface.cpp:3480–3490): drop
 * UseContainer, remove empty ground piles, clear the pointer; -1 when nothing
 * was open. */
export function closeCurrentContainer({ cleanupContainer = null } = {}) {
	useContainer = false; // Interface.cpp:3481
	if (!currentContainer) return -1; // Interface.cpp:3482–3485
	cleanupContainer?.(currentContainer); // CurrentContainer->GetCurrentArea()->TMap->CleanupContainer (Interface.cpp:3488)
	currentContainer = null;
	return 0;
}

// Interface::CurrentStore (Interface.h) — the barter store scripts open.
let currentStore = null;

/** Interface::GetCurrentStore (Interface.cpp:3503–3506). */
export function getCurrentStore() {
	return currentStore;
}

/** Interface::CloseCurrentStore (Interface.cpp:3508–3513): save the store
 * (not simply delete it), clear it, reset BARTER_PC. */
export function closeCurrentStore({ saveStore = null } = {}) {
	saveStore?.(currentStore); // Interface.cpp:3509 gamedata->SaveStore
	currentStore = null;
	varsStore.set("BARTER_PC", 0); // Interface.cpp:3511
}

/**
 * Interface::SetCurrentStore (Interface.cpp:3515–3537): the same resRef returns
 * the live store; a different one saves the old store first; a missing store
 * resets BARTER_PC; opening arms BARTER_PC with the single selected PC (it is
 * NOT updated when changing PC — upstream comment Interface.cpp:3531), and `owner` is set.
 */
export function setCurrentStore(resName, owner = 0, { gamedata = null, game = null } = {}) {
	if (currentStore) {
		if (resRefEquals(currentStore.Name, resName)) return currentStore; // Interface.cpp:3516–3519
		closeCurrentStore({ saveStore: (s) => gamedata?.saveStore?.(s) }); // Interface.cpp:3521–3523
	}
	currentStore = gamedata?.getStore?.(resName) ?? null; // Interface.cpp:3525
	if (!currentStore) {
		// Port addition (rule 12): upstream is silent here, and a caller that then
		// expects a barter window just sees nothing; name the resref and the reason.
		Log(
			LogLevel.WARNING,
			"Interface",
			"SetCurrentStore: store '{}' is unavailable{}",
			resName,
			gamedata?.getStore ? "" : " (no game data store loader)",
		);
		varsStore.set("BARTER_PC", 0); // Interface.cpp:3527–3530
		return null;
	}
	// Interface.cpp:3532 — `vars.Set("BARTER_PC", game->GetSelectedPCSingle())`: the **int**
	// overload, i.e. `Game::SelectedSingle` (a party slot), not the Actor. Storing the actor
	// object left `PortraitWindow`'s `=== pcID` compare permanently false, so the bartering
	// portrait icon (155) could never appear (party20-F1, r2110).
	varsStore.set("BARTER_PC", game?.selectedSingle ?? 0);
	if (owner) currentStore.setOwnerID?.(owner); // Interface.cpp:3533–3535
	return currentStore;
}

// Interface::sgIterator (Interface.h) — the save-game manager.
let saveGameIterator = null;

/** Interface::GetSaveGameIterator (Interface.cpp:1988–1992). */
export function getSaveGameIterator() {
	return saveGameIterator;
}

export function setSaveGameIterator(iterator) {
	saveGameIterator = iterator ?? null;
}

// Interface::CutSceneRunner (Interface.h:350; Get/Set at :453–455).
let cutSceneRunner = null;

/** Interface::GetCutSceneRunner (Interface.h:455). */
export function getCutSceneRunner() {
	return cutSceneRunner;
}

/** Interface::SetCutSceneRunner (Interface.cpp:2434–2437). */
export function setCutSceneRunner(runner) {
	cutSceneRunner = runner ?? null;
}

/**
 * Interface::SetCutSceneMode (Interface.cpp:2440–2453): GameControl gets the
 * mode, GUI chrome toggles with the mode (`ToggleViewsVisible(!active,
 * "HIDE_CUT")`, which also moves `Game::ControlStatus`'s `CS_HIDEGUI` bit —
 * `Interface.cpp:1846–1848`), entering closes the top window, and **exiting
 * clears the runner**. The `game` seam is what raises/lowers `CS_HIDEGUI`;
 * without it the views hid but the status bit never changed, so a later
 * `EF_CONTROL` re-showed the HIDE_CUT group inside a cutscene (SCENE23-F1).
 */
export function setCutSceneMode(active, { gameControl = null, runGUI = null, game = null } = {}) {
	gameControl?.setCutSceneMode?.(Boolean(active)); // Interface.cpp:2442–2445
	toggleViewsVisible(!active, "HIDE_CUT", game); // Interface.cpp:2446 → :1844–1852
	if (active) {
		runGUI?.("GUICommonWindows", "CloseTopWindow"); // Interface.cpp:2448–2450
	} else {
		setCutSceneRunner(null); // Interface.cpp:2451–2452
	}
}

/**
 * Interface::UpdateWorldMap (Interface.cpp:2629–2657): open the wmp stream
 * fresh, and carry the **status of previously existing areas** into the new
 * array by resref (SET — visited/visible/accessible survive), then swap the
 * store and re-arm WorldMapName[0]. Failure logs and leaves the old map.
 * @param {string} wmResRef
 * @param {{ getResourceStream?: ((ref: string) => object|null)|null,
 *   makeWorldMapMgr?: (() => object|null)|null,
 *   areaStatusServices?: object|null }} seams
 */
export function updateWorldMap(wmResRef, seams = {}) {
	const wmpStream = seams.getResourceStream?.(wmResRef) ?? null;
	const mgr = seams.makeWorldMapMgr?.() ?? null; // PluginHolder<WorldMapMgr> (Interface.cpp:2631)
	if (!wmpStream || !mgr || !mgr.open?.(wmpStream, null)) {
		Log(LogLevel.ERROR, "Core", "Could not update world map {}", wmResRef); // Interface.cpp:2634–2637
		return;
	}

	const newArray = mgr.getWorldMapArray?.() ?? null;
	const wm = worldMapInstance?.getWorldMap?.(0) ?? null;
	const nwm = newArray?.getWorldMap?.(0) ?? null;
	if (!newArray || !wm || !nwm) {
		Log(LogLevel.ERROR, "Core", "UpdateWorldMap: {} has no usable map array", wmResRef); // rule 12
		return;
	}

	const ec = wm.getEntryCount(); // Interface.cpp:2644
	// update status of the previously existing areas (Interface.cpp:2645–2653)
	for (let i = 0; i < ec; i++) {
		const ae = wm.getEntry(i);
		const nae = nwm.getArea(ae.AreaResRef);
		if (nae) nae.setAreaStatus(ae.getAreaStatus(false, seams.areaStatusServices ?? {}), BitOp.SET);
	}

	setWorldMap(newArray); // Interface.cpp:2653 worldmap = std::move(new_worldmap)
	if (worldMapNames) worldMapNames[0] = wmResRef; // :2654 WorldMapName[0]
}

/**
 * Interface::QuitGame (Interface.cpp:2481–2501): leave cutscene mode, end the
 * ingame music/ambients BEFORE deleting the game, then drop game and worldmap;
 * `BackToMain` re-arms the Start script; GSUpdate(true) restarts the clock.
 * Audio/music/game are injected seams (thin, rule 13 — drivers live above).
 * @param {boolean} backToMain
 * @param {{ setCutSceneMode?: Function|null, music?: object|null, ambientManager?: object|null,
 *   musicLoop?: object|null, audioDriver?: object|null, gameReset?: Function|null,
 *   worldmapReset?: Function|null, getGameControl?: Function|null }} seams
 */
export function quitGame(backToMain, seams = {}) {
	seams.setCutSceneMode?.(false); // Interface.cpp:2483
	if (seams.music) seams.music.hardEnd?.(); // Interface.cpp:2486–2489 (before the game dies)
	if (seams.audioDriver) {
		seams.ambientManager?.deactivate?.(); // Interface.cpp:2491–2495
		seams.musicLoop?.stop?.(); // also kills sounds
	}
	if (!seams.gameReset) {
		// Rule 12 port addition: upstream always owns a live Game here.
		Log(LogLevel.DEBUG, "Core", "QuitGame: no game-reset seam injected");
	} else {
		seams.gameReset(); // Interface.cpp:2496 game.reset()
	}
	seams.worldmapReset?.(); // Interface.cpp:2497 worldmap.reset()
	if (backToMain) setNextScript("Start"); // Interface.cpp:2499–2501
	gsUpdate(true, seams.timer ?? null); // Interface.cpp:2502
}

// Interface::slotTypes / SlotTypes (Interface.h:371, filled by the ctor's slottype block
// :2737–2740) — canonical store; SlotTable's ctor owns it.
let slotTypesStore = [];

export function getSlotTypes() {
	return slotTypesStore;
}

/** Interface::GetInventorySize (Interface.h:515) — SlotTypes - 1 (inventory excluded). */
export function getInventorySize() {
	return slotTypesStore.length - 1;
}

/** GemRB.SetMasterScript (GUIScript.cpp:1504–1514). */
export function setMasterScript(
	script,
	worldmap1,
	worldmap2 = "",
	{ game = null, loadWorldMap = null } = {},
) {
	setGlobalScript(script);
	setWorldMapNames(worldmap1, worldmap2);
	updateMasterScript({ game, loadWorldMap });
}

/**
 * WriteWorldMap (Interface.cpp:3845–3882) — the live world map as WorldMapName[0].wmp
 * (and WorldMapName[1].wmp when it is not single) in folder.
 * @param {{ worldmap: import("@gemrb-js/formats/core/WorldMap.js").WorldMapArray, worldMapName: string[], log?: Function }} services
 * @returns {number} 0 on success, -1 on failure
 */
export function writeWorldMap(folder, services) {
	const { worldmap, worldMapName } = services;
	// rule-12 marked addition: upstream returns -1 silently here (Interface.cpp:3848–3851)
	if (!worldmap) {
		services.log?.("WARNING", "Core", `WriteWorldMap: no worldmap loaded, cannot save ${folder}`);
		return -1;
	}
	if (worldMapName[1]) worldmap.setSingle(false);
	let files;
	try {
		files = putWorldMap(worldmap);
	} catch (error) {
		services.log?.(
			"WARNING",
			"Core",
			`Internal error, worldmap cannot be saved: ${folder} (${error.message})`,
		);
		return -1;
	}
	for (const [i, bytes] of files.entries()) {
		if (!bytes) continue;
		const str = createOutput(folder, worldMapName[i], "wmp");
		// rule-12 marked addition: upstream returns -1 silently (Interface.cpp:3876–3878)
		if (!str) {
			services.log?.(
				"WARNING",
				"Core",
				`WriteWorldMap: cannot create ${worldMapName[i]}.wmp in ${folder}`,
			);
			return -1;
		}
		str.write(bytes);
		str.close();
	}
	return 0;
}

/** CompressSave (Interface.cpp:3893–3946) — verified, unit-tested (save-pipeline.test.js). */
/**
 * CompressSave — pack the cached .ARE/.STO/.WMP files, then .TOT/.TOH, into
 * <GameNameResRef>.sav in folder.
 *
 * Unvisited AREs are copied directly from the immutable running archive first.
 * When overriding the running save, its retained AREs are already in ares.blb;
 * that blob is copied as an already-compressed SAV entry and the extractor's
 * locations are rebased before the copy. Other entries still in the archive
 * stand in for the files GemRB extracts into CachePath on load. The in-memory
 * input stays readable even if its slot is overwritten.
 * @param {{ gameNameResRef: string, compression: { deflateSync: Function },
 *   runningSave?: { names: string[], getBytesSync: Function } | null,
 *   saveGameAREExtractor?: import("@gemrb-js/formats/core/SaveGameAREExtractor.js").SaveGameAREExtractor,
 *   serializeAux?: () => {name: string, bytes: Uint8Array}[],
 *   savedExtension: (name: string) => number, log?: Function }} services
 */
export function compressSave(folder, overrideRunning, services) {
	const { compression, runningSave, savedExtension, saveGameAREExtractor } = services;
	const str = createOutput(folder, services.gameNameResRef, "sav");
	if (!str) {
		Log(LogLevel.ERROR, "Interface", "Cannot create save archive in {}", folder);
		return GEM_ERROR;
	}
	const start = services.getMilliseconds?.() ?? 0;
	try {
		if (!createArchive(str)) {
			Log(LogLevel.ERROR, "Interface", "Cannot initialize save archive in {}", folder);
			return GEM_ERROR;
		}
		if (!overrideRunning) {
			// Interface.cpp:3908–3910 + SaveGameAREExtractor.cpp:18–20 — a null
			// extractor means "no retained AREs" (copyRetainedAREs returns GEM_OK
			// when saveGame == nullptr), so the save proceeds.
			if (saveGameAREExtractor && saveGameAREExtractor.copyRetainedAREs(str) === GEM_ERROR) {
				Log(LogLevel.ERROR, "Interface", "Failed to copy ARE files into new save game.");
				return GEM_ERROR;
			}
		}
		const prefix = `${CachePath}/`.toLowerCase();
		const auxFiles = services.serializeAux?.() ?? [];
		const auxNames = new Set(auxFiles.map((file) => file.name.toLowerCase()));
		const files = [...cacheDirectory]
			.filter(
				([path]) =>
					path.toLowerCase().startsWith(prefix) && !path.slice(prefix.length).includes("/"),
			)
			.map(([path, bytes]) => ({ name: path.slice(prefix.length), bytes: () => bytes }))
			.filter((file) => !auxNames.has(file.name.toLowerCase()));
		for (const { name, bytes } of auxFiles) files.push({ name, bytes: () => bytes });
		const cached = new Set(files.map((file) => file.name.toLowerCase()));
		const running = overrideRunning
			? []
			: (runningSave?.names ?? [])
					.filter((name) => !name.toLowerCase().endsWith(".are") && !cached.has(name.toLowerCase()))
					.map((name) => ({ name, bytes: () => runningSave.getBytesSync(name, compression) }));
		const rest = [...files, ...running];
		// .tot and .toh should be saved last, because they are updated when an .are is saved
		for (const priority of [2, 1]) {
			for (const file of rest) {
				if (savedExtension(file.name) !== priority) continue;
				const bytes = file.bytes();
				if (!bytes) {
					// Interface.cpp:3923–3924 — upstream logs and still calls
					// AddToSaveGame (return ignored); the save completes GEM_OK.
					Log(LogLevel.ERROR, "Interface", "Failed to open save entry {}", file.name);
					continue;
				}
				const lower = file.name.toLowerCase();
				const isBlob = lower.indexOf(".blb") === lower.length - 4;
				if (isBlob) {
					if (!overrideRunning) continue;
					if (!saveGameAREExtractor) {
						Log(LogLevel.ERROR, "Interface", "Cannot rebase retained AREs without an extractor");
						return GEM_ERROR;
					}
					saveGameAREExtractor.updateSaveGame(str.Pos);
					if (str.write(bytes) !== bytes.length) {
						Log(LogLevel.ERROR, "Interface", "Failed to copy compressed save entry {}", file.name);
						return GEM_ERROR;
					}
				} else if (!addToSaveGame(str, file.name, bytes, compression)) {
					Log(LogLevel.ERROR, "Interface", "Failed to add save entry {}", file.name);
					return GEM_ERROR;
				}
			}
		}
	} finally {
		str.close();
	}
	const end = services.getMilliseconds?.() ?? 0;
	// Port deviation (QUIETLOG-1): upstream warns. A saved game is nothing to warn of.
	services.log?.("MESSAGE", "Core", `${end - start} ms (compressing SAV file)`);
	return GEM_OK;
}

/**
 * SwapoutArea (Interface.cpp:3737–3774): `AF_NOSAVE` areas (ambushes) are not
 * saved — DEBUG log + cache removal (Interface.cpp:3745–3750); a missing ARE importer
 * returns -1 (Interface.cpp:3752–3755); `GetStoredFileSize > 0` writes the area into
 * CachePath removal and a failed write (Interface.cpp:3756–3765, `PutArea != GEM_OK`) or an empty
 * size warns and **removes the cache entry** (Interface.cpp:3765–3770) — a successful write
 * keeps it, so the next read finds the cached area first.
 * @param {import("./Map.js").AreaMap} map
 * @param {{ log?: Function } & object} [services] the ARE writer's services (see exportArea)
 * @returns {number} 0, or -1 when no importer is available
 */
export function swapoutArea(map, services = {}) {
	const removeFromCache = () => {
		const path = pathJoinExt(CachePath, map.getScriptRef(), "are");
		for (const key of [...cacheDirectory.keys()])
			if (key.toLowerCase() === path.toLowerCase()) cacheDirectory.delete(key);
	};

	// refuse to save ambush areas, for example (Interface.cpp:3745–3750)
	if (map.isNoSave?.()) {
		services.log?.("DEBUG", "Core", `Not saving area ${map.getScriptName()}`);
		removeFromCache();
		return 0;
	}

	let bytes;
	try {
		bytes = putArea(map, services); // GetImporter<MapMgr> + GetStoredFileSize + PutArea
	} catch (error) {
		// PutArea != GEM_OK (Interface.cpp:3764)
		services.log?.("WARNING", "Core", `Area removed: ${map.getScriptName()} (${error.message})`);
		removeFromCache();
		return 0;
	}
	if (bytes === null) {
		// Port addition (rule 12): upstream returns -1 silently (Interface.cpp:3752–3755)
		Log(
			LogLevel.WARNING,
			"Core",
			"SwapoutArea: no ARE importer available for {}",
			map.getScriptName(),
		);
		return -1;
	}

	if (bytes.length > 0) {
		// created streams are always autofree (close on return, Interface.cpp:3757–3759)
		const str = new CacheFileStream(pathJoinExt(CachePath, map.getScriptName(), "are"));
		str.write(bytes);
		str.close();
	} else {
		services.log?.("WARNING", "Core", `Area removed: ${map.getScriptName()}`); // Interface.cpp:3765–3769
		removeFromCache();
	}
	return 0;
}

/**
 * WriteGame (Interface.cpp:3819–3843) — the live game as <GameNameResRef>.gam in folder.
 * @param {{ gameNameResRef: string, putActor: Function, log?: Function } & object} services
 *   the GAM writer's services (see exportGame)
 * @returns {number} 0 on success, -1 on failure
 */
export function writeGame(folder, game, services) {
	// Interface.cpp:3819–3825 — `gm->GetStoredFileSize(game)`: the importer sizes the GAM before
	// anything is created, and a non-positive size is the "internal error" branch (:3836–3839).
	// The seam is the injected importer; without one the canonical GAM writer answers, so the gate
	// is reachable on every path instead of defaulting to a size that is always 1.
	const getSize = services.getStoredFileSize ?? ((g) => gamStoredFileSize(g, services));
	const storedSize = getSize(game);
	if (!(storedSize > 0)) {
		Log(LogLevel.WARNING, "Interface", "Internal error, game cannot be saved: {}", folder);
		return -1;
	}
	// created streams are always autofree (close file on destruct)
	const str = new FileStream();
	str.create(pathJoinExt(folder, services.gameNameResRef, "gam"));
	try {
		if (putGame(str, game, services) < 0) {
			services.log?.("WARNING", "Core", `Game cannot be saved: ${folder}`);
			return -1;
		}
	} finally {
		str.close();
	}
	return 0;
}

/**
 * The `defaults` INI holder SaveConfig iterates: `gamedata->GetResourceStream("defaults",
 * IE_INI_CLASS_ID)` + `defaultsINI->Open(...)` (Interface.cpp:2404–2406). Returns null for
 * upstream's `!INIStream || !defaultsINI->Open(...)` branch.
 * @param {{ getResourceStream?: (ref: string, type: number, silent?: boolean) => any } | null} gamedata
 */
function openDefaultsINI(gamedata) {
	const stream = gamedata?.getResourceStream?.("defaults", SClassID.IE_INI_CLASS_ID, true) ?? null;
	if (!stream) return null;
	try {
		return parseIni(typeof stream === "string" ? stream : streamText(stream));
	} catch (error) {
		// marked port addition (rule 12): upstream's Open() reports the failure by returning false
		Log(
			LogLevel.ERROR,
			"Core",
			`SaveConfig: defaults INI could not be opened: ${error?.message ?? error}`,
		);
		return null;
	}
}

/** Port addition (ASSIGNKEYS-1): the settings section of the keys the player changed. */
const KEY_SECTION = "Keys";

/**
 * The text SaveConfig writes (Interface.cpp:2410–2420): every key of the game's `defaults` INI
 * with its live value. The settings page lists the same text (GUIOPTExtra.py:133–136).
 * @param {{ tags?: Iterable<object> }} whitelist the opened `defaults` INI
 * @param {Map<string, number>} dictionary
 * @returns {string} empty when the whitelist holds no variable
 */
function configText(whitelist, dictionary) {
	let contents = "";
	for (const group of whitelist.tags ?? []) {
		contents += `[${group.getName()}]\n`;
		for (const key of group.kvMap.keys()) {
			if (!dictionary.has?.(key)) {
				Log(LogLevel.ERROR, "Interface", "SaveConfig: variable {} missing", key);
				continue;
			}
			// upstream `vars` is `variables_t = StringMap<int32_t>` (InterfaceConfig.h:35), so
			// `*vars.Get(key)` is always an int32_t printed as a decimal (Interface.cpp:2417–2419).
			// The port's dictionary is untyped, so it is coerced on write the way the GUI bindings
			// already do (boot/gui-script-services.js:437/7296 `Number(value) | 0`): a string value stores 0, a float
			// truncates, and an out-of-range number wraps like C++'s int cast rather than throwing
			// (W19-S1-10).
			const stored = Number(dictionary.get(key)) | 0;
			contents += `${key} = ${stored}\n`;
		}
	}
	// Port addition (ASSIGNKEYS-1): the keys the player changed, which no `defaults` INI lists.
	const keys = [...(dictionary.keys?.() ?? [])].filter((key) => key.startsWith(KEY_SETTING));
	if (contents && keys.length) {
		contents += `[${KEY_SECTION}]\n`;
		for (const key of keys) contents += `${key} = ${Number(dictionary.get(key)) | 0}\n`;
	}
	return contents;
}

/**
 * Port addition (CONFLIST-1): the text of `gem-<INIConfig>` as SaveConfig would leave it, without
 * writing. Upstream saves the file and reads it back; a host may keep its settings elsewhere.
 * @returns {string | null} null when the whitelist is unavailable (logged)
 */
export function currentConfigText({ dictionary = getGuiDictionary(), gamedata = null } = {}) {
	const whitelist = openDefaultsINI(gamedata);
	if (!whitelist) {
		Log(LogLevel.ERROR, "Interface", "currentConfigText: the defaults INI is unavailable");
		return null;
	}
	return configText(whitelist, dictionary) || null;
}

/**
 * SaveConfig (Interface.cpp:2389–2430) — verified, unit-tested (interface-small-laws.test.js,
 * wave19-s1-saveconfig-defaults.test.js). Dump the game's own `defaults` INI (which upstream
 * opens here, :2399–2401) with the live values of the variable dictionary; a pre-prefixed
 * INIConfig leaves the file name empty (:2388–2391).
 *
 * W19-S1-02: the whitelist used to arrive as a `defaults` parameter **no caller supplied**, so
 * every call logged "Unable to open GemRB defaults", wrote 0 bytes — after `FileStream::Create`
 * had already truncated `gem-<INIConfig>.ini` — and still answered `true`. The list is now
 * resolved the way upstream resolves it (through the gamedata seam, still overridable for a
 * caller that holds an opened holder, as `initializeVarsWithINI`'s `defaultsText` is), and it is
 * resolved *before* `Create()` so a failed lookup cannot destroy a user's INI.
 *
 * Marked deviations (rule 12), all on the failure branch: upstream truncates the target first,
 * writes nothing and returns `true` (:2418–2421); the port refuses before touching the target
 * and returns `false`, because two shipped callers report the answer — the movie tail
 * (`Interface.cpp:2249–2251`) and `pst/GUIOPT.js:91`'s `saveConfig() === false`. A short write
 * is likewise an error instead of being ignored, and a whitelist that yields no bytes is a
 * failure, not a success.
 * @param {{ config: { GamePath: string, SavePath: string },
 *   dictionary?: Map<string, number>, defaults?: { tags: Iterable<object> } | null,
 *   gamedata?: { getResourceStream?: Function } | null, fileStream?: typeof FileStream }} opts
 */
export function saveConfig({
	config,
	dictionary = getGuiDictionary(),
	defaults = null,
	gamedata = null,
	fileStream = FileStream,
} = {}) {
	if (!config?.GamePath || !config?.SavePath || typeof dictionary?.get !== "function") {
		Log(LogLevel.ERROR, "Interface", "SaveConfig: paths or variable dictionary unavailable");
		return false;
	}
	// Preserve the upstream branch exactly: a pre-prefixed INIConfig leaves gemrbINI empty.
	const gemrbINI = iniConfig.startsWith("gem-") ? "" : `gem-${iniConfig}`;
	let iniPath = pathJoin(config.GamePath, gemrbINI);
	// The whitelist, resolved before the target is opened (:2399–2401).
	const whitelist = defaults ?? openDefaultsINI(gamedata);
	if (!whitelist) {
		Log(
			LogLevel.ERROR,
			"Core",
			"Unable to open GemRB defaults. Cannot determine what values to write to {}.",
			iniPath,
		);
		Log(LogLevel.WARNING, "Interface", "SaveConfig wrote nothing; {} is left untouched", iniPath);
		return false;
	}
	// The dump is assembled first: a whitelist that yields no key must not truncate the file it
	// cannot fill.
	const contents = configText(whitelist, dictionary);
	if (!contents.length) {
		Log(
			LogLevel.ERROR,
			"Interface",
			"SaveConfig: defaults hold no variable; {} is left untouched",
			iniPath,
		);
		return false;
	}
	const bytes = mbStringFromString(contents);
	const stream = new fileStream();
	if (!stream.create(iniPath)) {
		iniPath = pathJoin(config.SavePath, gemrbINI);
		if (!stream.create(iniPath)) {
			Log(LogLevel.ERROR, "Interface", "SaveConfig: cannot create {}", iniPath);
			stream.close();
			return false;
		}
	}
	try {
		const count = stream.write(bytes); // fs->Write( contents.c_str(), contents.size() ) (:2418)
		if (count !== bytes.length) {
			Log(
				LogLevel.ERROR,
				"Interface",
				"SaveConfig: failed writing {} ({} bytes expected)",
				iniPath,
				bytes.length,
			);
			return false;
		}
	} finally {
		stream.close();
	}
	return true;
}

// Canonical GetString seams (core->stringMgr/stringMgr2 members): boot wires
// them once; engine-side callers without a seams argument (IESubtitles::Get,
// Interface.cpp:2167–2196) read the store.
let getStringSeams = null;

/** Host wiring for the core string sources (boot). */
export function setGetStringSeams(seams) {
	getStringSeams = seams ?? null;
}

/**
 * GetString (Interface.cpp:1355–1374) — canonical string-resolution law: the
 * dictionary's "Strref On" flag unless the caller opted out (STRREFOFF),
 * ALL_STRINGS_TAGGED forcing RESOLVE_TAGS, and the ALTREF bit routing to the
 * alternate TLK (`strings2`, dialogf.tlk). The alternate table exists whenever the
 * main TLK's language id is not 0 (TLKImporter::HasAltTLK, TLKImporter.cpp:426–430),
 * i.e. on every localised install — English ships no dialogf.tlk and upstream then
 * falls back to the main manager (Interface.cpp:518–538). boot wires the seam
 * (W10-SVC-2); a host without one keeps the male text.
 * @param {number} strref @param {number} options
 * @param {{ getStringFrom: (ref:number, flags:number)=>string, dictionary?: Map<string, number>,
 *   hasFeature?: (flag:number)=>boolean, strings2?: { getString: Function } | null }} seams
 */
export function getString(strref, options, seams = getStringSeams ?? {}) {
	const { getStringFrom, dictionary, hasFeature, strings2 = null } = seams;
	if (!getStringFrom) {
		// marked port addition (rule 12): upstream reads the core stringMgr member
		Log(LogLevel.ERROR, "Interface", `GetString(${strref}): no string source wired`);
		return "";
	}
	let flags = STRING_FLAGS.NONE;
	if (!(options & STRING_FLAGS.STRREFOFF)) {
		// UnderType default: NONE (Interface.cpp:1359)
		flags = dictionary?.get?.("Strref On") ?? STRING_FLAGS.NONE;
	}
	// Upstream mutates `options` (Interface.cpp:1367); a local keeps the law without a param write.
	let opts = options;
	if (hasFeature?.(GFFlags.ALL_STRINGS_TAGGED)) {
		opts |= STRING_FLAGS.RESOLVE_TAGS;
	}
	// `str != ieStrRef::INVALID` in the *unsigned* spelling: a JS `-1` is the same sentinel and
	// `-1 & ALTREF` is truthy, so the signed compare sent GetString(-1) to dialogf.tlk where the
	// oracle reads the main table (round-50 MW50-3, the fifth sentinel case).
	if (strings2 && !isInvalidStrRef(strref) && strref & ieStrRef.ALTREF) {
		return strings2.getString(strref, flags | opts);
	}
	return getStringFrom(strref, flags | opts);
}

/** GetMBString (Interface.cpp:1382–1386) — the host-facing byte form. */
export function getMBString(strref, options, seams = {}) {
	return mbStringFromString(getString(strref, options, seams));
}

/** UpdateString (Interface.cpp:1345–1352) — re-write the TLK only when the text differs. */
export function updateString(strref, text, seams = {}) {
	const current = getString(strref, STRING_FLAGS.NONE, seams);
	if (current !== text) return seams.strings.updateString(strref, text);
	return strref;
}

/** EnableCheatKeys (Interface.h:712–715) / CheatEnabled (Interface.h:717–720). */
export function enableCheatKeys(config, flag) {
	config.CheatFlag = flag > 0;
}

/** Port addition: upstream's `core->config` always exists, while the port injects it through the DI seam
 * (`getConfig()`, Interface.h:717–720 reads `config.CheatFlag`). A headless/hand-built game has no boot
 * config, so the query must answer "off" and say why instead of dereferencing null (rule 12). */
export function cheatEnabled(config) {
	if (!config) {
		Log(LogLevel.DEBUG, "Interface", "CheatEnabled: no boot config injected; cheat keys are off");
		return false;
	}
	return !!config.CheatFlag;
}

/** Full text of an opened stream via the ReadLine loop (upstream parses the file whole). */
function streamText(stream) {
	let text = "";
	// bound: the stream returns null at EOF (DataStream::ReadLine), so the walk ends with the file.
	for (;;) {
		const line = stream.readLine();
		if (line === null) break;
		text += `${line}\n`;
	}
	return text;
}

/**
 * InitializeVarsWithINI (Interface.cpp:2313–2382) — seed the variable dictionary
 * from GemRB's `defaults.ini`, with the user INI file taking priority. An empty
 * iniFileName builds defaults without an INI; a failed file read warns and falls
 * back to the GemRB defaults (Interface.cpp:2325–2329). Special cases: Sound=0 → null audio
 * driver, Cheats → cheat keys, GUIEnhancements sentinel populates the deprecated
 * config value (Interface.cpp:2366–2368), Darkvision=0 → Infravision=0, and the resolution
 * fallback (ConfigWidth/ConfigHeight else Program Options Resolution at 4:3).
 * @param {{ dictionary: Map<string, number>, config: import("./InterfaceConfig.js").CoreSettings,
 *   iniFileName?: string, defaultsText?: string | null, gamedata?: { getResourceStream?: Function } | null,
 *   fileStream?: typeof FileStream, isAvailable?: () => boolean }} opts
 */
export function initializeVarsWithINI(opts = {}) {
	const {
		dictionary,
		config,
		iniFileName = "",
		// Port addition (CONFSTORE-1): the user INI's text, from a host that stores it outside the
		// game folder. It takes the place of the opened file.
		iniText = null,
		defaultsText = null,
		gamedata = null,
		fileStream = FileStream,
	} = opts;
	// IsAvailable(IE_INI_CLASS_ID) (Interface.cpp:2315) — the INI plugin is always
	// registered in this build; the seam keeps the upstream refusal reachable.
	if (!(opts.isAvailable?.() ?? true)) return false;

	const ini = new fileStream();
	const opened = iniFileName ? ini.open(iniFileName) : false;
	// One parse per holder: upstream keeps the DataFileMgr and iterates it repeatedly.
	const iniParsed =
		iniText !== null ? parseIni(iniText) : opened ? parseIni(streamText(ini)) : null;
	let overrides = null;
	if (iniFileName && !opened) {
		Log(
			LogLevel.WARNING,
			"Core",
			"Unable to read defaults from '{}'. Using GemRB default values.",
			iniFileName,
		);
	} else {
		overrides = iniParsed;
	}

	// GetResourceStream("defaults", IE_INI) — the vendored GemRB defaults.
	const gemStream =
		defaultsText !== null
			? defaultsText
			: gamedata?.getResourceStream?.("defaults", SClassID.IE_INI_CLASS_ID, true);
	const gemINI = gemStream
		? parseIni(typeof gemStream === "string" ? gemStream : streamText(gemStream))
		: null;
	let defaults;
	if (!gemINI) {
		Log(LogLevel.WARNING, "Core", "Unable to load GemRB default values.");
		// Upstream moves the (possibly unopened) ini holder — empty when it failed.
		defaults = iniParsed ?? new IniFile();
	} else {
		defaults = gemINI;
	}
	if (!overrides) overrides = defaults;

	for (const group of defaults.tags) {
		for (const key of group.kvMap.keys()) {
			// skip existing entries: GemRB.cfg has priority (Interface.cpp:2343–2348)
			if (dictionary.has(key)) continue;
			const value = group.getAsInt(key, 0);
			dictionary.set(key, overrides.getKeyAsInt(group.getName(), key, value));
		}
	}

	// Port addition (ASSIGNKEYS-1): the keys the player changed.
	for (const group of overrides.tags) {
		if (group.getName().toLowerCase() !== KEY_SECTION.toLowerCase()) continue;
		for (const key of group.kvMap.keys()) dictionary.set(key, group.getAsInt(key, 0));
	}

	if (!overrides.getKeyAsInt("Config", "Sound", 1)) {
		config.AudioDriverName = "null";
	}
	if (overrides.getKeyAsInt("Game Options", "Cheats", 1)) {
		enableCheatKeys(config, 1);
	}
	if ((dictionary.get("GUIEnhancements") ?? 0xffff) === 0xffff) {
		// populate with the deprecated key if any (Interface.cpp:2366–2368)
		dictionary.set("GUIEnhancements", config.GUIEnhancements);
	}
	if (!overrides.getKeyAsInt("Game Options", "Darkvision", 1)) {
		dictionary.set("Infravision", 0);
	}

	// Port addition (rule 12 safety): a host config without a CoreSettings inherits
	// InterfaceConfig.h:78–79 defaults (640x480) so the resolution fallback never yields NaN.
	config.Width = config.Width ?? 640;
	config.Height = config.Height ?? 480;

	if (!config.Width || !config.Height) {
		config.Height = overrides.getKeyAsInt("Config", "ConfigHeight", config.Height);
		const tmpWidth = overrides.getKeyAsInt("Config", "ConfigWidth", 0);
		if (!tmpWidth) {
			// Resolution is stored as width only; assume a 4:3 ratio (Interface.cpp:2374–2379)
			config.Width = overrides.getKeyAsInt("Program Options", "Resolution", config.Width);
			config.Height = Math.trunc(0.75 * config.Width); // C++ int assignment truncates
		}
	}
	Log(LogLevel.MESSAGE, "Core", "Using resolution {}x{}", config.Width, config.Height);
	return true;
}

/**
 * Interface::symbols (Interface.h:300) — loaded SymbolMgr tables, index order.
 * Deviation: the engine's IDS importer hands back a parsed `IdsTable` instead of
 * a `SymbolMgr` plugin instance (the abstract class mirrors SymbolMgr.h; the
 * concrete decode lives in plugins/IDSImporter).
 */
const symbols = [];

/** GetSymbolIndex (Interface.cpp:2078–2087) — loaded table index, -1 when absent. */
export function getSymbolIndex(ref) {
	for (let i = 0; i < symbols.length; i++) {
		if (!symbols[i]?.sm) continue;
		// Interface.cpp:2080–2087 — ResRef == is case-insensitive (strnicmp)
		if (symbols[i].symbolName.toLowerCase() === String(ref).toLowerCase()) return i;
	}
	return -1;
}

/** GetSymbol (Interface.cpp:2089–2098) — table by index, null on error. */
export function getSymbol(index) {
	// Interface.h:446 — unsigned index; a negative wraps huge and fails the bound
	if (index >>> 0 >= symbols.length) return null;
	if (!symbols[index].sm) return null;
	return symbols[index].sm;
}

/** DelSymbol (Interface.cpp:2100–2108) — free a loaded table; false on error. */
export function delSymbol(index) {
	if (index >>> 0 >= symbols.length) return false;
	if (!symbols[index].sm) return false;
	symbols[index].sm = null;
	return true;
}

/** Full stream bytes decoded windows-1252 (IDS payloads are byte data). */
function idsText(stream) {
	if (typeof stream.read === "function" && typeof stream.size === "number") {
		const bytes = stream.read(stream.size);
		if (bytes) return new TextDecoder("windows-1252", { fatal: false }).decode(bytes);
	}
	return streamText(stream);
}

/**
 * LoadSymbol (Interface.cpp:2042–2076) — load an IDS symbol table into the
 * symbols vector, reusing a freed slot first (Interface.cpp:2061–2067), else append.
 * Upstream returns -1 silently on failure; rule 12: each refusal is logged
 * (marked port additions).
 * @param {string} ref @param {{ getResourceStream?: Function } | null} gamedata
 */
export function loadSymbol(ref, gamedata) {
	const found = getSymbolIndex(ref);
	if (found !== -1) return found;
	const str = gamedata?.getResourceStream?.(ref, SClassID.IE_IDS_CLASS_ID, true);
	if (!str) {
		Log(LogLevel.ERROR, "Interface", `LoadSymbol: '${ref}' IDS resource not found`);
		return -1;
	}
	let sm = null;
	try {
		sm = parseIds(idsText(str), ref);
	} catch (error) {
		Log(LogLevel.ERROR, "Interface", `LoadSymbol: '${ref}' could not be parsed: ${error.message}`);
		return -1;
	}
	let slot = -1;
	for (let i = 0; i < symbols.length; i++) {
		if (!symbols[i]?.sm) {
			slot = i;
			break;
		}
	}
	if (slot !== -1) {
		symbols[slot] = { sm, symbolName: ref };
		return slot;
	}
	symbols.push({ sm, symbolName: ref });
	return symbols.length - 1;
}

/** Interface::EventFlag member and the inline accessors (Interface.h:721–727).
 * Module-level canonical store: the boot loop delegates through these instead of
 * owning a duplicate copy (rule: one canonical home). */
// Interface.h:368 — `int EventFlag = EF_CONTROL;` (EventFlags is defined below; EF_CONTROL = 1)
let eventFlagValue = 1;

export function getEventFlag() {
	return eventFlagValue;
}

/** Full member assignment (the C++ `EventFlag = x` write sites). Port seam. */
export function setEventFlagValue(value) {
	eventFlagValue = value;
}

export function setEventFlag(flag) {
	eventFlagValue |= flag;
}

export function resetEventFlag(flag) {
	eventFlagValue &= ~flag;
}

/** ResetActionBar (Interface.h:730–735) — ActionLevel back to 0, EF_ACTION set. */
export function resetActionBar(dictionary) {
	dictionary.set("ActionLevel", 0);
	setEventFlag(EventFlags.ACTION);
}

/** the PF_* pause flags (Interface.h:187–188). */
export const PauseFlags = Object.freeze({
	QUIET: 1, // PF_QUIET — no feedback
	FORCED: 2, // PF_FORCED — pause even in cutscene/dialog
});

/** InCutSceneMode (Interface.cpp:2457–2467) — cutscene screen flag or an open dialog. */
export function inCutSceneMode(getGameControl, checkDialog = true) {
	const gc = getGameControl?.();
	if (!gc) return false;
	if (gc.getScreenFlags() & (1 << ScreenFlags.Cutscene)) return true;
	if (checkDialog && gc.inDialog?.()) return true;
	return false;
}

/**
 * SetPause (Interface.cpp:4049–4072) — soft pauses are refused in cutscenes
 * unless PF_FORCED; a real state change flips DF_FREEZE_SCRIPTS, shows the
 * Paused/Unpaused constant in red, and (when pausing) sets the display text
 * with time 0 (removed instantly on unpause, for pst). PF_QUIET suppresses the
 * feedback. @returns {boolean} whether the state changed
 */
export function setPause(pause, flags = 0, seams = {}) {
	const { getGameControl, displayConstantString = null } = seams;
	let gc = getGameControl?.() ?? null;
	if (!(flags & PauseFlags.FORCED) && inCutSceneMode(getGameControl)) {
		gc = null;
	}
	if (gc && Boolean(gc.getDialogueFlags() & DF.FREEZE_SCRIPTS) !== Boolean(pause)) {
		const strref = pause ? HCStrings.Paused : HCStrings.Unpaused;
		gc.setDialogueFlags(DF.FREEZE_SCRIPTS, pause ? BitOp.OR : BitOp.NAND);
		if (!(flags & PauseFlags.QUIET)) {
			if (pause) gc.setDisplayText?.(strref, 0);
			displayConstantString?.(strref, GUIColors.RED);
		}
		return true;
	}
	return false;
}

/** TogglePause (Interface.cpp:4040–4047) — flip the frozen state; Off when no GameControl. */
export function togglePause(seams = {}) {
	const gc = seams.getGameControl?.();
	if (!gc) return PauseState.Off;
	const pause = (gc.getDialogueFlags() & DF.FREEZE_SCRIPTS) === 0;
	if (setPause(pause, 0, seams)) return pause ? PauseState.On : PauseState.Off;
	return gc.getDialogueFlags() & DF.FREEZE_SCRIPTS ? PauseState.On : PauseState.Off;
}

/** Interface::update_scripts (GameLoop, Interface.cpp:1151–1156) + IsFreezed (:1892). */
let updateScriptsValue = false;

export function setUpdateScripts(value) {
	updateScriptsValue = Boolean(value);
}

/** IsFreezed (Interface.cpp:1892–1895). */
export function isFreezed() {
	return !updateScriptsValue;
}

// Animation.cpp:61,85 read core->IsFreezed(): every Animation follows this one answer
// (audit-pause-2026-12-12 PAU-1 — the seam was never installed, so game animations ran
// through the pause).
setAnimationFreezeProbe(isFreezed);

/** GSUpdate (Interface.cpp:2471–2478) — run the timer only while unpaused. */
export function gsUpdate(update, timer) {
	if (update) {
		// Upstream cannot reach this state (the GlobalTimer is a member object), so a missing
		// seam must be loud: answering "the clock advanced" ran UpdateScripts on frozen time and
		// began the next round (wave-14 S2-04, rule 12).
		if (!timer?.update) {
			Log(LogLevel.WARNING, "Core", "GSUpdate: no timer seam — the clock cannot advance");
			return false;
		}
		return timer.update();
	}
	timer?.freeze?.();
	return false;
}

/** Every party member is in a loaded area other than the one shown. */
function wholePartyLeft(game) {
	const pcs = game.pcs ?? [];
	return pcs.length > 0 && pcs.every((pc) => pc.AreaName && pc.AreaName !== game.currentArea);
}

/**
 * Interface::GameLoop (Interface.cpp:1897–1916): derive `update_scripts` from the
 * dialogue freeze flag, run GSUpdate, then — only with a live game — retarget the
 * map to the first selected PC and run the game's (area) scripts when time
 * advanced. `timer` is the host-owned GlobalTimer seam.
 * @param {{ game?: object|null, gameControl?: object|null, timer?: object|null }} opts
 * @returns {boolean} whether the clock advanced
 */
export function gameLoop({ game = null, gameControl = null, timer = null } = {}) {
	setUpdateScripts(gameControl ? !(gameControl.getDialogueFlags() & DF.FREEZE_SCRIPTS) : false); // Interface.cpp:1899–1903
	const doUpdate = gsUpdate(updateScriptsValue, timer); // Interface.cpp:1905
	// A game that is over has no party: it would be taken for one that has died (GAMEGONE-1).
	if (game && !game.isOver) {
		// Port deviation (owner directive 2026-12-23, The Black Pits): upstream follows the party only
		// while someone is selected (Interface.cpp:1908). A party raised and carried off by a script has
		// no selection left, and the player would be left looking at the area everyone is gone from.
		if (gameControl && (game.selected.length || wholePartyLeft(game))) {
			gameControl.changeMap(game.getFirstSelectedPC(true), false); // Interface.cpp:1908–1910
		}
		if (doUpdate) game.updateScripts(); // Interface.cpp:1911–1915 — area scripts ride the game object
	}
	return doUpdate;
}

/** HasCurrentArea (Interface.cpp:3602–3606). */
export function hasCurrentArea(game) {
	if (!game) return false;
	return game.getCurrentArea() != null;
}

/** Interface::TLKEncoding (Interface.h:363, StringConversion.h:13–18) — the
 * canonical encoding struct for TLK text. Default ISO-8859-1 until LoadEncoding. */
const tlkEncoding = new EncodingStruct();

export function getTLKEncoding() {
	return tlkEncoding;
}

/**
 * Interface::LoadEncoding (Interface.cpp:1612–1667). EEs ship UTF-8; classic
 * games read `config.Encoding` as an INI whose `TLKEncoding.encoding` selects the
 * charset, `NoSpaces` sets zerospace, and the wide/multibyte lists flip the flags.
 * @param {{ config?: object|null, gamedata?: { getResourceStream?: Function }|null }} opts
 */
export function loadEncoding({ config = null, gamedata = null } = {}) {
	const cfg = config ?? configInstance;
	const enc = tlkEncoding;
	// EEs come with UTF-8 thankfully (:1614–1619)
	if (
		String(cfg?.GameType ?? "")
			.slice(-2)
			.toLowerCase() === "ee"
	) {
		enc.encoding = "UTF-8";
		enc.multibyte = true;
		return true;
	}
	const stream = gamedata?.getResourceStream?.(
		cfg?.Encoding ?? "default",
		SClassID.IE_INI_CLASS_ID,
		true,
	);
	if (!stream) {
		// Upstream LoadEncoding is silent here (Interface.cpp:1622–1624); the caller
		// (Interface.cpp:493, wired in boot.js) logs "Cannot load encoding from {}."
		// when a non-default encoding was requested.
		return false;
	}
	const text = typeof stream === "string" ? stream : streamText(stream);
	Log(
		LogLevel.MESSAGE,
		"Core",
		"Loading encoding definition for {}: '{}'",
		cfg?.Encoding,
		text.split("\n")[0],
	);
	const ini = parseIni(text);
	enc.encoding = ini.getKeyAsString("encoding", "TLKEncoding", enc.encoding);
	enc.zerospace = ini.getKeyAsBool("encoding", "NoSpaces", false);
	// TODO upstream (:1630): lists are incomplete — kept verbatim
	const wideEncodings = ["GBK", "BIG5", "EUCKR", "SJIS"]; // Chinese, Korean, Japanese
	for (const e of wideEncodings) {
		if (enc.encoding === e) {
			enc.widechar = true;
			break;
		}
	}
	for (const e of ["UTF-8"]) {
		if (enc.encoding === e) {
			enc.multibyte = true;
			break;
		}
	}
	return true;
}

/** Interface::FeedbackLevel (Interface.h:704) + SetFeedbackLevel/HasFeedback
 * (Interface.cpp:3039–3048). Written by Actor::UpdateActorConfig
 * (Actor.cpp:1577–1578) from the "Effect Text Level" dictionary bitfield. */
let feedbackLevel = 0;

/** SetFeedbackLevel (Interface.cpp:3039–3042). */
export function setFeedbackLevel(level) {
	feedbackLevel = level;
}

/** Interface::HasFeedback (Interface.cpp:3045–3048). */
export function hasFeedback(type) {
	return (feedbackLevel & type) !== 0;
}

/** Interface::config (Interface.h:333 `CoreSettings config`; core->config) —
 * canonical settings store. The engine's DI replacement for the core global. */
let configInstance = null;

export function setConfig(cfg) {
	configInstance = cfg ?? null;
}

export function getConfig() {
	return configInstance;
}

/** Interface::fogRenderer (core->GetFogRenderer) — canonical instance store. */
let fogRendererInstance = null;

export function setFogRenderer(fog) {
	fogRendererInstance = fog;
}

/** GetFogRenderer (Interface.cpp:1310–1313). */
export function getFogRenderer() {
	return fogRendererInstance;
}

// Interface::gamectrl (Interface.h) — core->GetGameControl(). Canonical instance
// store; boot injects the GameControl once the GUI is assembled.
let gameControlInstance = null;

/** Interface::SetGameControl host wiring (upstream assigns gamectrl in Init). */
export function setGameControl(gc) {
	gameControlInstance = gc ?? null;
}

/** core->GetGameControl() (Interface.cpp accessor pair). */
export function getGameControl() {
	return gameControlInstance;
}

/** Interface::StartGameControl (Interface.cpp:701–710): create the game control
 * over the screen region, alias it as "GC", and store it. The constructor needs
 * injected services, so it arrives as a factory (DI seam for `new GameControl`).
 * The upstream `assert(gamectrl == nullptr)` (Interface.cpp:703) becomes a logged refusal. */
export function startGameControl(factory, width, height) {
	if (gameControlInstance) {
		Log(LogLevel.ERROR, "Core", "StartGameControl: a game control already exists"); // Interface.cpp:703
		return gameControlInstance;
	}
	const gc = factory(new Region(0, 0, width, height)); // Interface.cpp:705
	if (!gc) return null; // rule 12
	gameControlInstance = gc;
	viewAddAlias(gc, "GC", 0, true); // Interface.cpp:707 — AssignScriptingRef(0, "GC")
	return gc;
}

/**
 * The GameControl teardown half of HandleFlags (Interface.cpp:832–836):
 *
 * ```
 * delete winmgr->GetGameWindow()->RemoveSubview(gamectrl);
 * gamectrl = nullptr;
 * winmgr->GetGameWindow()->SetVisible(false);
 * ```
 *
 * `delete` runs ~GameControl → ~View (View.cpp:35–47: ClearScriptingRefs, then the
 * superView unlink and the subview cascade), so the "GC" scripting alias dies with
 * it — otherwise a later StartGameControl (:867) would find the stale instance and
 * refuse to create the game control for the next game. Canonical here because the
 * GameControl store and the WindowManager are both Interface members, exactly as
 * upstream; the host supplies neither.
 */
export function detachGameControl() {
	const win = getWindowManager()?.getGameWindow?.() ?? null;
	const gc = gameControlInstance;
	if (!gc && !win) return; // pregame / headless: nothing bound yet (no failure)
	if (!win) {
		// rule-12 port addition: upstream would dereference a null winmgr
		Log(
			LogLevel.ERROR,
			"Core",
			"detachGameControl: no game window to remove the game control from",
		);
	} else {
		win.removeSubview(gc); // :832 — RemoveSubview(gamectrl)
	}
	gc?.clearScriptingRefs?.(); // ~View → ClearScriptingRefs (View.cpp:920–930) — the destructor calls it at :37; the cite names the declaration (W19-S1-03)
	gameControlInstance = null; // :833 — gamectrl = nullptr
	win?.setVisible(false); // :835 — gamewin->SetVisible(false)
}

/**
 * The attach half of Interface.cpp:878–882 — the step that makes the GameControl part of the
 * game window:
 *
 * ```
 * Window* gamewin = winmgr->GetGameWindow();
 * gamewin->AddSubviewInFrontOfView(gc);
 * gamewin->SetDisabled(false);
 * gamewin->SetVisible(true);
 * gamewin->Focus();
 * ```
 *
 * r1694e: the port created the control (StartGameControl) but never attached it, so
 * `gc.window` stayed null. That is the reason `GameControl::DispatchEvent`
 * (GameControl.cpp:687–690) and `OnGlobalMouseMove` (:1698–1702) — which both read
 * `!window || window->IsDisabled() || (Flags() & IgnoreEvents)` — were ported as a
 * host-invented `services.ignoreEvents` flag: the upstream condition could not be
 * evaluated. With the attach in place both gates read the law.
 * @returns {boolean} true when the control is attached to the game window
 */
export function attachGameControl() {
	const win = getWindowManager()?.getGameWindow?.() ?? null;
	const gc = gameControlInstance;
	if (!gc) {
		Log(LogLevel.ERROR, "Core", "attachGameControl: no game control to attach");
		return false;
	}
	if (!win) {
		// rule-12 port addition: upstream would dereference a null winmgr
		Log(LogLevel.ERROR, "Core", "attachGameControl: no game window to attach the control to");
		return false;
	}
	win.addSubviewInFrontOfView(gc); // :886
	win.setFlags(ViewFlags.Disabled, BitOp.NAND); // :887 SetDisabled(false)
	win.setFlags(ViewFlags.Invisible, BitOp.NAND); // :888 SetVisible(true)
	win.focus(); // :889
	return true;
}

// Global `displaymsg` (Interface.cpp:554: displaymsg = make_unique<DisplayMessage>()).
// Canonical instance store; boot injects it the same way InitGame does.
let displaymsgInstance = null;

export function setDisplayMessage(dm) {
	displaymsgInstance = dm ?? null;
}

/** core->GetDisplayMessage-equivalent reads (OverHeadMsg::Draw, :142–151). */
export function getDisplayMessage() {
	return displaymsgInstance;
}

/** Interface::wm (Interface.h WindowManager member; core->GetWindowManager()).
 * Canonical instance store — hosts inject the WindowManager through boot. */ let windowManagerInstance =
	null;

export function setWindowManager(wm) {
	// core->HasFeature is a live global (Label.cpp:39,61), so the active WindowManager's
	// service bag publishes it for controls created before they are parented (r1743 S5-10).
	setLabelFeatureProvider(
		typeof wm?.services?.hasFeature === "function" ? (flag) => wm.services.hasFeature(flag) : null,
	);
	windowManagerInstance = wm;
}

export function getWindowManager() {
	return windowManagerInstance;
}

/** Interface::ScrollCursorBam (Interface.h:311); LoadConfig ASSIGN_RESREF (:1517). */
let scrollCursorBam = "ScrollCursorBAM";

export function setScrollCursorBam(ref) {
	scrollCursorBam = ref;
}

export function getScrollCursorBam() {
	return scrollCursorBam;
}

/**
 * GetScrollCursorSprite (Interface.cpp:3614–3621) — sixteen orientations fold to
 * eight BAM cycles (ReduceToHalf), cycle = clamp(6 - orient/2, 0, 7), and the
 * sprite number is the animation frame (numScrollCursor cycles 0..14 in
 * GameControl.cpp:439–441).
 */
export function getScrollCursorSprite(orient, spriteNum, gamedata) {
	const folded = reduceToHalf(orient);
	// Interface.cpp:3618–3619 — `uint8_t frame = 6 - (orient / 2)` wraps through 8 bits
	// before `Clamp<uint8_t>(frame, 0, 7)`, so orient 14/15 (folded 14) lands on cycle 7,
	// not 0. A signed JS subtraction clamped 0..7 gave the opposite arrow.
	const frame = (6 - Math.trunc(folded / 2)) & 0xff;
	const cycle = Math.max(0, Math.min(7, frame));
	const sprite = gamedata?.getBAMSprite?.(scrollCursorBam, cycle, spriteNum, true) ?? null;
	if (!sprite) {
		// Rule 12 port addition: upstream relies on GetBAMSprite's own error log.
		Log(
			LogLevel.WARNING,
			"Interface",
			`GetScrollCursorSprite: '${scrollCursorBam}' cycle ${cycle} frame ${spriteNum} produced no sprite`,
		);
	}
	return sprite;
}

// Interface::mousescrollspd (Interface.h:343) starts at 10; Main replaces it through
// SetMouseScrollSpeed before the first frame.
let mouseScrollSpeedValue = 10;
/** What the step was derived from, and whether the setting is 0 (EDGESPEED-1). */
const edgeScroll = { capFPS: 0, refreshRate: 0, off: false };

/** SetMouseScrollSpeed (Interface.cpp:3539–3542) — verified, unit-tested (interface-music-sound.test.js). */
export function setMouseScrollSpeed(speed) {
	mouseScrollSpeedValue = speed * 2;
}

/** GetMouseScrollSpeed (Interface.cpp:3544–3547) — verified, unit-tested (interface-music-sound.test.js). */
export function getMouseScrollSpeed() {
	return mouseScrollSpeedValue;
}

/**
 * Interface::Main's scroll-speed setup (Interface.cpp:997–1014) and
 * SetMouseScrollSpeed (Interface.cpp:3539–3542): the per-frame edge-scroll step
 * GetMouseScrollSpeed returns. The step keeps the original 36 px per frame at
 * 30 fps for any refresh rate or FPS cap.
 * @param {number} speed the "Mouse Scroll Speed" variable
 * @param {number} capFPS CoreSettings.CapFPS
 * @param {number} refreshRate VideoDriver::GetDisplayRefreshRate, 0 when unknown
 */
export function mouseScrollSpeed(speed, capFPS = 0, refreshRate = 0) {
	const scrollSpeed = (fps) => Math.max(Math.trunc((1080 * (speed / 36)) / fps), 1);
	let value = speed + 1;
	if (capFPS === 0) {
		if (refreshRate > 0) value = scrollSpeed(refreshRate);
	} else if (capFPS >= 30) {
		value = scrollSpeed(capFPS);
	}
	setMouseScrollSpeed(value);
	Object.assign(edgeScroll, { capFPS, refreshRate, off: speed <= 0 });
	return mouseScrollSpeedValue;
}

/**
 * The options slider's new value. Port deviation (rule 25, EDGESPEED-1): `GemRB.SetMouseScrollSpeed`
 * stores the bare setting (GUIScript.cpp:11490–11496), without the frame rate Main puts into it, so
 * touching the slider doubled the speed until the next start. The port derives it the same way twice.
 */
export function changeMouseScrollSpeed(speed) {
	return mouseScrollSpeed(speed, edgeScroll.capFPS, edgeScroll.refreshRate);
}

/**
 * The step for the edges of the screen: 0 when the setting is 0 (EDGESPEED-2). Main turns a 0 into
 * the smallest step (Interface.cpp:1004). GetMouseScrollSpeed keeps that step, because the driver
 * multiplies the mouse wheel by it (SDL20Video.cpp:941): with 0 the wheel would do nothing at all.
 */
export function getEdgeScrollSpeed() {
	return edgeScroll.off ? 0 : mouseScrollSpeedValue;
}

/** The length of the frame that step was made for, in milliseconds (EDGESPEED-3). */
export function getScrollFrameMs() {
	const { capFPS, refreshRate } = edgeScroll;
	if (capFPS >= 30) return 1000 / capFPS;
	return 1000 / (capFPS === 0 && refreshRate > 0 ? refreshRate : 30);
}

/**
 * Port addition (rule 25; ADDON-1): the folders of installed expansions, `dlc/<name>` with a `mod.key`. GemRB knows none;
 * its players unpack such an expansion into the game with a tool, after which its files stand above those of the game.
 * @param {string} gamePath
 * @returns {string[]}
 */
export function addOnFolders(gamePath) {
	const parent = pathJoin(gamePath, ADD_ON_FOLDER);
	if (!dirExists(parent)) return [];
	const found = [];
	for (const it = new DirectoryIterator(parent); it.valid(); it.next()) {
		const path = pathJoin(parent, it.getName());
		if (fileExists(pathJoin(path, "mod.key"))) found.push(path);
	}
	return found.sort();
}

/**
 * What an expansion has too, and the game's own serves: windows, and the pictures drawn in them. Those of
 * Siege of Dragonspear are made for the menus of patch 2.0, which no CHU describes; with them a page loses its background.
 */
const WINDOW_TYPES = new Set([
	SClassID.IE_CHU_CLASS_ID,
	SClassID.IE_MOS_CLASS_ID,
	SClassID.IE_BAM_CLASS_ID,
	SClassID.IE_BMP_CLASS_ID,
]);

/** Leave the windows and pictures that the game has itself to the game (ADDON-1). */
function yieldWindows(rm, folders) {
	const named = (names) => rm.searchPath.filter((s) => names.includes(s.getDescription()));
	const [own] = named(["chitin.key"]);
	for (const { resources } of named(folders))
		for (const key of resources.keys())
			if (own?.resources.has(key) && WINDOW_TYPES.has(Number(key.split("\0")[1])))
				resources.delete(key);
}

/** Mount what an expansion adds (ADDON-1): the same folders as the game's own, then its key file with its archives. */
function addAddOns(rm, config, keyLog) {
	const folders = addOnFolders(config.GamePath);
	for (const path of folders) {
		const own = Object.assign(Object.create(config), { GamePath: path });
		// An archive that the key names and the expansion does not bring is the game's.
		own.CD = [[config.GamePath], ...(config.CD ?? [])];
		addGameOverrides(rm, own, false);
		rm.addSource(pathJoin(path, "mod.key"), path, () => new KEYImporter(own, keyLog));
	}
	return folders;
}

/**
 * Build GameData's search path like Interface::Interface (Interface.cpp:328–401).
 * @param {import("@gemrb-js/formats/core/ResourceManager.js").ResourceManager} rm
 * @param {import("./InterfaceConfig.js").CoreSettings} config
 * @param {{ gemrbOverride?: Record<string, any>, sharedOverride?: Record<string, any>, unhardcoded?: Record<string, any>, sharedUnhardcoded?: Record<string, any>, userProfilePath?: string, log?: Function }} vendored
 * @returns {boolean} false when chitin.key could not be loaded (upstream throws)
 */
export function initializeSearchPath(rm, config, vendored = {}) {
	const log = vendored.log ?? null;
	rm.addSource(CachePath, "Cache", () => new CachePathImporter(), RM_USE_EMPTY_SOURCE);
	for (const modPath of config.ModPath ?? [])
		rm.addSource(modPath, "Mod paths", () => new CachedDirectoryImporter());
	if (config.GameType === "auto")
		rm.addSource("override/auto", "GemRB Override", () => new NullSource()); // :343–344
	else if (vendored.gemrbOverride)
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
	// AddGameOverrides(true) precedes the game directories (Interface.cpp:353–354), and sets
	// config.GameProfile from the profile folder it mounts.
	addGameOverrides(rm, config, true, {
		userProfilePath: vendored.userProfilePath ?? "",
		engineLuaText: vendored.engineLuaText ?? null,
		dirExists: vendored.dirExists,
		makeDirectory: vendored.makeDirectory,
	});
	addGameOverrides(rm, config, false);
	// Interface.cpp:357 — upstream passes no flags, so a missing data/ folder warns.
	rm.addSource(
		pathJoin(config.GamePath, config.GameDataPath),
		"Data",
		() => new CachedDirectoryImporter(),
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
	const keyLog = log ? (l, m, o) => log(l, o ?? "KEYImporter", m) : null;
	const addOns = addAddOns(rm, config, keyLog);
	const chitinPath = pathJoin(config.GamePath, "chitin.key");
	if (!rm.addSource(chitinPath, "chitin.key", () => new KEYImporter(config, keyLog))) {
		log?.("FATAL", "Core", 'Failed to load "chitin.key"');
		return false;
	}
	if (addOns.length) yieldWindows(rm, addOns);
	// Inject language specific data BIFs
	const languageDataPath = pathJoin(config.GamePath, config.GameLanguagePath, "data");
	if (dirExists(languageDataPath)) rm.addPathToSource(languageDataPath, "chitin.key");
	mountUnhardcoded(rm, config.GameType, vendored);
	// Interface.cpp:424–425 — "Purposely add the font directory last since we will only ever
	// need it at engine load time": a plain (uncached) directory source, so a TTF the game
	// names but ships only in the system font dir still resolves (wave-14 S2-06). Upstream
	// passes no RM_SILENT, so a missing directory warns rather than staying quiet. The
	// source type is PLUGIN_RESOURCE_DIRECTORY, so the "Empty directory given" refusal
	// applies too (ResourceManager.cpp:81–87): `isPlainDirectory = true` (wave-15 W15-20).
	if (config.CustomFontPath?.[0])
		rm.addSource(config.CustomFontPath, "CustomFonts", () => new DirectoryImporter(), 0, true);
	return true;
}

/**
 * The `unhardcoded/<GameType>` + `unhardcoded/shared` sources (Interface.cpp:388–399), mounted
 * BELOW the game files so a mod can shadow them. Split out because the port keeps going when
 * `chitin.key` is missing (upstream throws, Interface.cpp:381–386) and a keyless harness boot
 * still needs the engine's own tables — `createGameSources` re-mounts them there (r1693
 * W10-SVC-27).
 * @param {import("@gemrb-js/formats/core/ResourceManager.js").ResourceManager} rm
 * @param {string} gameType core->config.GameType
 * @param {{ unhardcoded?: Record<string, any>, sharedUnhardcoded?: Record<string, any> }} [vendored]
 */
export function mountUnhardcoded(rm, gameType, vendored = {}) {
	if (gameType === "auto")
		rm.addSource("unhardcoded/auto", "GemRB Unhardcoded data", () => new NullSource()); // :396–397
	else if (vendored.unhardcoded)
		rm.addSource(
			`unhardcoded/${gameType}`,
			"GemRB Unhardcoded data",
			() => new StaticDirectoryImporter(vendored.unhardcoded),
		);
	if (vendored.sharedUnhardcoded)
		rm.addSource(
			"unhardcoded/shared",
			"shared GemRB Unhardcoded data",
			() => new StaticDirectoryImporter(vendored.sharedUnhardcoded),
		);
}

/**
 * "re-set the gemrb override path, since we now have the correct GameType if 'auto' was used"
 * (Interface.cpp:418–422): swap the two null placeholders for the detected type's own sets, in
 * place, so their priority does not change. A type with no vendored set keeps the placeholder,
 * as upstream does when the directory cannot be opened (ResourceManager.cpp:75–78).
 * @param {import("@gemrb-js/formats/core/ResourceManager.js").ResourceManager} rm
 * @param {string} gameType the detected type
 * @param {{ gemrbOverride?: Record<string, any>, unhardcoded?: Record<string, any> }} [vendored]
 */
export function remountGameType(rm, gameType, vendored = {}) {
	const sets = [
		["override", "GemRB Override", vendored.gemrbOverride],
		["unhardcoded", "GemRB Unhardcoded data", vendored.unhardcoded],
	];
	for (const [dir, description, files] of sets) {
		if (!files) {
			Log(LogLevel.WARNING, "Interface", "no {}/{} set for this game type", dir, gameType);
			continue;
		}
		rm.addSource(
			`${dir}/${gameType}`,
			description,
			() => new StaticDirectoryImporter(files),
			RM_REPLACE_SAME_SOURCE,
		);
	}
}

/**
 * game_flags (Interface.cpp:1403–1495) — the gemrb.ini `[resources]` key for each GFFlags value,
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

// Interface::MaximumAbility / INIConfig / TextCursorBam (Interface.h:310, :352, :702).
// The first two start at their header defaults; LoadGemRBINI replaces them below.
let maximumAbility = 0;
let iniConfig = "baldur.ini";
let textCursorResRef = "";

/**
 * The GFFlags half of LoadGemRBINI (Interface.cpp:1589–1596): every flag is set or cleared from
 * its `[resources]` key, defaulting to off. Also retains the scalar MaximumAbility, INIConfig and
 * TextCursorBAM values consumed by Interface's accessors, and fills `config.GameName` from
 * `[resources] WindowTitle` when it is still the default (Interface.cpp:1550–1558). Returns the
 * enabled GFFlags values.
 * The remaining scalar keys are applied by loadGemRBINIScalars below.
 * @param {{ getKeyAsBool(tag: string, key: string, def: boolean): boolean,
 *   getKeyAsInt?: (tag: string, key: string, def: number) => number,
 *   getKeyAsString?: (tag: string, key: string, def?: string) => string }} ini
 * @returns {Set<number>}
 */
export function loadGemRBFeatures(ini, config = null) {
	const features = new Set();
	for (let flag = 0; flag < game_flags.length; flag++) {
		if (ini.getKeyAsBool("resources", game_flags[flag], false)) features.add(flag);
	}
	maximumAbility = ini.getKeyAsInt?.("resources", "MaximumAbility", 25) ?? 25;
	const configuredIni = ini.getKeyAsString?.("resources", "INIConfig");
	if (configuredIni) iniConfig = String(configuredIni);
	textCursorResRef = String(ini.getKeyAsString?.("resources", "TextCursorBAM", "") ?? "");
	// if unset, manually populate GameName (window title) (Interface.cpp:1550–1558). Upstream
	// compares against GEMRB_STRING, then appends either the ini's `WindowTitle` or the
	// "unknown game" suffix; the default of the read is GEMRB_STRING too, so a game whose
	// gemrb.ini has no WindowTitle gets "GemRB running GemRB" — kept, because it is upstream's
	// own default and the vendored ini files all carry the key.
	if (config && (config.GameName === undefined || config.GameName === GEMRB_STRING)) {
		const sv = ini.getKeyAsString?.("resources", "WindowTitle", GEMRB_STRING);
		config.GameName = sv
			? `${GEMRB_STRING} running ${String(sv)}`
			: `${GEMRB_STRING} running unknown game`;
	}
	return features;
}

/**
 * The scalar half of LoadGemRBINI (Interface.cpp:1534–1605) — verified, unit-tested (interface-gemrbini.test.js)
 * (interface-gemrbini.test.js). Runs after the feature flags are installed (:1584–1591), as
 * upstream does. Applies: FistStat → Actor::SetFistStat (:1530), StepTime → SetStepTime
 * (:1558, default 566), GroundCircleBAM1..3 with the optional "/N" scale-down (:1560–1574),
 * TextScreenSpeed → SetTextSpeed (:1586, default 100), the PST voodoo visual range (:1593–1596),
 * MaxFXOpcode into the dictionary (:1598–1599) and the MinWidth/MinHeight floor on the
 * configured resolution (:1602–1603). The resref keys (fonts, cursors, tooltip) are read by
 * their own consumers in boot.js.
 * @param {{ getKeyAsInt(tag: string, key: string, def: number): number,
 *   getKeyAsString(tag: string, key: string, def?: string): string|undefined }} ini
 * @param {{ gameData: { setStepTime(n: number): void, setTextSpeed(n: number): void },
 *   features: Set<number>, config?: { Width?: number, Height?: number } }} svc
 */
export function loadGemRBINIScalars(ini, { gameData, features, config = null }) {
	CFGCache.fistStat = ini.getKeyAsInt("resources", "FistStat", IE.IE_CLASS); // Actor::SetFistStat
	gameData.setStepTime(ini.getKeyAsInt("resources", "StepTime", 566));
	for (let size = 0; size < MAX_CIRCLE_SIZE; size++) {
		const sv = ini.getKeyAsString("resources", `GroundCircleBAM${size + 1}`);
		if (!sv) continue;
		const text = String(sv);
		const pos = text.indexOf("/");
		if (pos !== -1) {
			groundCircleScale[size] = Number.parseInt(text.slice(pos + 1), 10) || 0; // atoi
			groundCircleBam[size] = text.slice(0, pos);
		} else {
			groundCircleBam[size] = text;
		}
	}
	gameData.setTextSpeed(ini.getKeyAsInt("resources", "TextScreenSpeed", 100));
	// see note in voodooconst.h
	if (features.has(GFFlags.PST_STATE_FLAGS)) Scriptable.VOODOO_VISUAL_RANGE = 34;
	varsStore.set("MaxFXOpcode", ini.getKeyAsInt("resources", "MaxFXOpcode", 999999));
	if (config) {
		config.Width = Math.max(config.Width ?? 0, ini.getKeyAsInt("resources", "MinWidth", 800));
		config.Height = Math.max(config.Height ?? 0, ini.getKeyAsInt("resources", "MinHeight", 600));
	}
}

/** GetMaximumAbility (Interface.cpp:3948–3951) — verified, unit-tested (interface-small-laws.test.js). */
export function getMaximumAbility() {
	return maximumAbility;
}

/** Interface::INIConfig (Interface.h:702) — the ini file name SaveConfig writes
 * (`gem-<name>`, Interface.cpp:2389–2430) and GUIScript's SV_INICONF reports. */
export function getINIConfig() {
	return iniConfig;
}

/** Interface::INIConfig (Interface.h:702, set by Interface::LoadConfig). */
export function setINIConfig(name) {
	iniConfig = String(name ?? "");
}

/**
 * Interface::SanitizeItem (Interface.cpp:3300–3338) — canonical entry for
 * `core->SanitizeItem`; the law holder is `Inventory.js` (same cites, incl.
 * the static `SanitizeCharges` :3260–3286). `svc`: getItem, freeItem,
 * hasFeature, useAsLibrary.
 */
export function sanitizeItem(item, svc) {
	inventorySanitizeItem(item, svc);
}

// Interface's spell-application entry (Interface.cpp:3646–3672). The spell
// law holders (Spell/Projectile paths) are injected: engine avoids an
// Interface→GameScript import edge (lessons-learned r1148).
let spellCoreStore = null;

export function setSpellCore(core) {
	spellCoreStore = core ?? null;
}

/**
 * Installable implementations of Interface::ApplySpell and ApplySpellPoint
 * (Interface.cpp:3646–3672). Resource and projectile services are injected.
 */
export function createSpellCore(gameData, services) {
	function copySpell(spellRef) {
		const base = gameData.getSpell(spellRef, true);
		if (!base) {
			Log(LogLevel.ERROR, "Core", "Could not load spell '{}'", spellRef); // rule 12
			return null;
		}
		try {
			return base.clone();
		} finally {
			// Port addition: release the cached lookup once the cast has its own copy.
			gameData.freeSpell(base, spellRef, false); // GameData.cpp:206–209
		}
	}

	return {
		applySpell(spellRef, actor, caster, level) {
			if (!actor) {
				Log(LogLevel.ERROR, "Core", "ApplySpell '{}': missing target actor", spellRef); // rule 12
				return;
			}
			const spell = copySpell(spellRef);
			if (!spell) return;
			const header = spell.getHeaderIndexFromLevel(level);
			const block = spell.getEffectBlock(caster, actor.Pos, header, level, 0, services);
			applyEffectQueueAt(block, actor, caster, actor.Pos);
		},
		applySpellPoint(spellRef, map, pos, caster, level) {
			if (!map || !caster) {
				Log(LogLevel.ERROR, "Core", "ApplySpellPoint '{}': missing area or caster", spellRef); // rule 12
				return;
			}
			const spell = copySpell(spellRef);
			if (!spell) return;
			const header = spell.getHeaderIndexFromLevel(level);
			const projectile = spell.getProjectile(caster, header, level, pos, services);
			if (!projectile) {
				Log(
					LogLevel.ERROR,
					"Core",
					"ApplySpellPoint '{}': no projectile for header {}",
					spellRef,
					header,
				);
				return;
			}
			projectile.setCaster(caster.getGlobalID(), level);
			map.addProjectile(projectile, caster.Pos, pos);
		},
	};
}

/** Interface::ApplySpell (Interface.cpp:3646–3657). */
export function applySpell(spellRef, actor, caster, level) {
	if (!spellCoreStore) {
		Log(LogLevel.ERROR, "Core", `ApplySpell ${spellRef}: no spell core installed`); // rule 12
		return false;
	}
	return spellCoreStore.applySpell?.(spellRef, actor, caster, level) ?? false;
}

/** Interface::ApplySpellPoint (Interface.cpp:3660–3673). */
export function applySpellPoint(spellRef, map, pos, caster, level) {
	if (!spellCoreStore) {
		Log(LogLevel.ERROR, "Core", `ApplySpellPoint ${spellRef}: no spell core installed`); // rule 12
		return false;
	}
	return spellCoreStore.applySpellPoint?.(spellRef, map, pos, caster, level) ?? false;
}

/**
 * Interface::ApplyEffect (Interface.cpp:3677–3686): one effect goes through a
 * fresh EffectQueue — `svc.createQueue()` mirrors the C++ stack object.
 * @returns {number} -1 reflected, 0 resisted/dropped, 1 applied
 */
export function applyEffect(effect, actor, caster, svc = {}) {
	if (!effect) return 0; // Interface.cpp:3679–3681
	const queue = svc.createQueue?.() ?? null;
	if (!queue) {
		Log(LogLevel.ERROR, "Core", `ApplyEffect on ${actor?.Name ?? "?"}: no fx queue factory`); // rule 12
		return 0;
	}
	queue.addEffect?.(effect);
	return applyEffectQueue(queue, actor, caster, svc);
}

/** Interface::ApplyEffectQueue (Interface.cpp:3689–3693): the Point(-1,-1) overload. */
export function applyEffectQueue(queue, actor, caster, svc = {}) {
	return applyEffectQueueAt(queue, actor, caster, new Point(-1, -1), svc);
}

/**
 * Interface::ApplyEffectQueue (Interface.cpp:3701–3715, the FIXME at :3696:
 * AddAllEffects applies outside Actor::RefreshEffects): immunity check first;
 * a -1 reflect bounces onto the caster only when the caster IS an actor;
 * queue owner is set to the caster; AddAllEffects failure drops the result.
 */
export function applyEffectQueueAt(queue, actor, caster, p, svc = {}) {
	let res = queue.checkImmunity?.(actor) ?? 0; // :3708
	if (res) {
		let target = actor; // the C++ local re-aim, not a param reassign
		if (res === -1 && caster) {
			// bounced back at a nonliving caster (:3710–3715)
			if (caster.Type !== ScriptableType.ST_ACTOR) return 0;
			target = caster;
		}
		queue.setOwner?.(caster); // :3716
		if (queue.addAllEffects?.(target, p) === FX_RESULT.NOT_APPLIED) {
			res = 0; // :3718–3720
		}
	}
	return res;
}

/** Interface::GetEffect (Interface.cpp:3719–3734): the cached effect resource
 * (never freed here), `level` armed into Power (-1 keeps, 0 becomes 1), and the
 * position stamped. */
export function getEffect(resname, level, p, seams = {}) {
	// Don't free this reference, it is cached! (Interface.cpp:3721)
	const effect = seams.gamedata?.getEffect?.(resname) ?? null;
	if (!effect) {
		// upstream is silent here; rule 12 port addition
		Log(LogLevel.ERROR, "Core", `GetEffect: no effect resource '${resname}'`);
		return null;
	}
	if (level !== -1) {
		const power = level === 0 ? 1 : level; // Interface.cpp:3726–3729
		effect.Power = power;
	}
	effect.Pos = p; // Interface.cpp:3732
	return effect;
}

// Interface::GameFeatures (Interface.h:308) and SetFeature/ClearFeature/HasFeature
// (Interface.cpp:1388–1401) live in globals.js beside GFFlags (UE-UA-5: modules this file's
// import graph loads read the same store without a cycle); re-exported as Interface's API.
export { clearFeature, hasFeature, setFeature, setGameFeatures };

// Interface::musiclist (Interface.h:378), appended by ReadMusicTable in table order.
const musiclist = [];

/** ReadMusicTable (Interface.cpp:925–936) — verified, unit-tested (interface-music-sound.test.js). */
export function readMusicTable(tableName, column, { loadTable } = {}) {
	if (typeof loadTable !== "function") {
		Log(LogLevel.ERROR, "Interface", "ReadMusicTable {}: no table loader", tableName);
		return false;
	}
	const table = loadTable(tableName);
	if (!table) {
		Log(LogLevel.DEBUG, "Interface", "ReadMusicTable {}: table unavailable", tableName);
		return false;
	}
	for (let row = 0; row < table.getRowCount(); row++) {
		musiclist.push(String(table.queryField(row, column) ?? ""));
	}
	return true;
}

/** GetMusicPlaylist (Interface.cpp:982–986) — verified, unit-tested (interface-music-sound.test.js). */
export function getMusicPlaylist(songType) {
	const index = songType >>> 0;
	return index < musiclist.length ? musiclist[index] : "*";
}

/** DisableMusicPlaylist (Interface.cpp:988–993) — verified, unit-tested (interface-music-sound.test.js). */
export function disableMusicPlaylist(songType) {
	const index = songType >>> 0;
	if (index < musiclist.length) musiclist[index] = "*";
}

/** ReadSoundChannelsTable (Interface.cpp:958–979) — verified, unit-tested (interface-music-sound.test.js). */
export function readSoundChannelsTable({ loadTable, audioSettings } = {}) {
	if (typeof loadTable !== "function") {
		Log(LogLevel.ERROR, "Interface", "ReadSoundChannelsTable: no table loader");
		return false;
	}
	const table = loadTable("sndchann");
	if (!table) {
		Log(LogLevel.DEBUG, "Interface", "ReadSoundChannelsTable: sndchann unavailable");
		return false;
	}
	// AudioSettings.UpdateChannel is the concrete port (AudioSettings.js r1185,
	// Interface.cpp:976); the seam check below guards hosts without it.
	if (typeof audioSettings?.updateChannel !== "function") {
		Log(
			LogLevel.ERROR,
			"Interface",
			"ReadSoundChannelsTable: audio channel settings seam unavailable",
		);
		return false;
	}
	const volumeColumn = table.getColumnIndex("VOLUME");
	for (let row = 0; row < table.getRowCount(); row++) {
		let name = String(table.getRowName(row) ?? "");
		if (name === "ACTION") name = "ACTIONS";
		else if (name === "SWING") name = "SWINGS";
		audioSettings.updateChannel(name, table.queryFieldSigned(row, volumeColumn));
	}
	return true;
}

/** GetResRefFrom2DA (Interface.cpp:4106–4124) — verified, unit-tested (interface-lists.test.js). */
export function getResRefFrom2DA(resref, { loadTable } = {}) {
	const resources = ["", "", ""];
	if (typeof loadTable !== "function") {
		Log(LogLevel.ERROR, "Interface", "GetResRefFrom2DA {}: no table loader", resref);
		return resources;
	}
	const table = loadTable(resref);
	if (!table) {
		Log(LogLevel.DEBUG, "Interface", "GetResRefFrom2DA {}: table unavailable", resref);
		return resources;
	}
	const rows = table.getRowCount();
	if (rows < 1) {
		Log(LogLevel.WARNING, "Interface", "GetResRefFrom2DA {}: table has no rows", resref);
		return resources;
	}
	const row = RAND(0, rows - 1);
	const columns = Math.min(table.getColumnCount(), 3);
	for (let column = 0; column < columns; column++) {
		resources[column] = String(table.queryField(row, column) ?? "");
	}
	return resources;
}

/**
 * Interface.h `fonts` map (the member that GetFont reads, Interface.h:406): CHU font
 * ResRef -> preloaded Font. Upstream ResRef keys are case-insensitive; we store the
 * uppercased RESREF column value.
 */
const loadedFonts = new Map();

// Interface.cpp:1519/:1520/:1522 ASSIGN_RESREF(ButtonFontResRef, "ButtonFont") /
// ASSIGN_RESREF(MovieFontResRef, "MovieFont") /
// ASSIGN_RESREF(TextFontResRef, "TextFont") — the [resources] ini keys the engine
// defaults to (the vendored unhardcoded config ships TextFont = FLOATTXT,
// ButtonFont = STONESML). bootEngine's Interface::Init equivalent sets them.
let textFontResRef = "";
let buttonFontResRef = "";
let movieFontResRef = "";

/**
 * Sets the engine default font ResRefs from the game ini. The three ASSIGN_RESREF
 * lines in LoadGemRBINI's ASSIGN_RESREF block (Interface.cpp:1519, :1521, :1523).
 */
export function setFontConfigResRefs({ textFont = "", buttonFont = "", movieFont = "" } = {}) {
	textFontResRef = String(textFont).trim();
	buttonFontResRef = String(buttonFont).trim();
	movieFontResRef = String(movieFont).trim(); // :1521
}

/**
 * Interface::GetFont (Interface.cpp:1670–1677) — the preloaded font for a CHU/GUIScript
 * font ResRef, or null on a miss. Upstream is silent on the miss; logged at DEBUG as a
 * marked port addition (rule 12).
 */
export function getFont(resref) {
	const key = String(resref ?? "")
		.trim()
		.toUpperCase();
	const font = loadedFonts.get(key) ?? null;
	if (!font) Log(LOG_LEVEL.DEBUG, "Core", "Font ResRef {} not in the fonts.2da map", key);
	return font;
}

/** Interface::GetTextFont (Interface.cpp:1679–1682) — TextArea/TextEdit/View default. */
export function getTextFont() {
	return getFont(textFontResRef);
}

/** Interface::GetButtonFont (Interface.cpp:1684–1687) — Button ctor default (Button.cpp:23). */
export function getButtonFont() {
	return getFont(buttonFontResRef);
}

/**
 * Interface::Cursors (Interface.h:376) — the cursor sprite table, indexed by the
 * IE_CURSOR_* values (ie_cursors.h). Filled by loadSprites.
 */
const cursors = [];

// Interface::gamedata is a core singleton upstream; the port keeps only the sprite lookup needed
// by the no-argument GetCursorSprite overload, installed with the other cursor resources.
let textCursorSource = null;

// Interface::GroundCircle members (Interface.h:196, :312–313, :377): PST ground
// circle BAM refs, scale factors, and the 3×6 sprite table filled by LoadSprites.
export const MAX_CIRCLE_SIZE = 3; // Interface.h:196
const groundCircleBam = [null, null, null];
const groundCircleScale = [0, 0, 0];
const groundCircles = Array.from({ length: MAX_CIRCLE_SIZE }, () => new Array(6).fill(null));

/** Arm one ground-circle size directly (tests); LoadGemRBINI's GroundCircleBAM keys are the
 * normal writer (Interface.cpp:1565–1579, loadGemRBINIScalars). */
export function setGroundCircle(size, bamRef, scale = 0) {
	groundCircleBam[size] = bamRef ? String(bamRef) : null;
	groundCircleScale[size] = scale;
}

/** Interface::GroundCircles[size][i] (:377) — the loaded circle frame. */
export function getGroundCircle(size, index) {
	return groundCircles[size]?.[index] ?? null;
}

/**
 * Interface::LoadSprites (Interface.cpp:1194–1247), called from MainInit (:548) right
 * after the resources are up, before the GUI is built. It reads the cursor table from
 * the `MainCursorsImage` ResRef (:1516, assigned from the game ini) through upstream's
 * two paths (Interface.cpp:1197–1218): a BAM factory gives one sprite per cycle at frame 0, and a
 * non-BAM cursor pack is read as `MainCursorsImage` + `NN` until the resources run out
 * — the original layout, where the odd index is the pressed image. Fewer than
 * IE_CURSOR_WAY cursors is fatal upstream (ThrowException Interface.cpp:1220–1223); this port throws
 * too, and the caller decides whether a missing cursor table is survivable. The
 * standard pair is then handed to the WindowManager, which draws it whenever no window
 * overrides the cursor (WindowManager.cpp:514–517).
 * services: { cursorResref, bamFactory(resref) -> AnimationFactory|null,
 *             imageSprite(resref) -> Sprite2D|null }.
 * The PST ground-circle block (Interface.cpp:1227–1245) loads the GroundCircleBAM refs LoadGemRBINI
 * read (:1565–1579); games without those keys leave it inert. Scaling uses the
 * VideoDriver::SpriteScaleDown seam.
 */
export function loadSprites(services = {}) {
	Log(LOG_LEVEL.MESSAGE, "Core", "Loading Cursors...");
	const resref = String(services.cursorResref ?? "").trim();
	textCursorSource = typeof services.getBAMSprite === "function" ? services.getBAMSprite : null;
	cursors.length = 0;
	const anim = services.bamFactory?.(resref) ?? null;
	if (anim) {
		const count = anim.getCycleCount();
		for (let i = 0; i < count; i++) cursors.push(anim.getFrame(0, i));
	} else {
		// support non-BAM cursors: load MainCursorsImage + XX until all images are
		// exhausted; same layout as in the originals, with odd indices having the
		// pressed cursor image (Interface.cpp:1206–1218)
		while (cursors.length < 99) {
			const fileName = `${resref}${String(cursors.length).padStart(2, "0")}`;
			const sprite = services.imageSprite?.(fileName) ?? null;
			if (!sprite) break;
			cursors.push(sprite);
		}
	}

	// this is the last existing cursor type (Interface.cpp:1220)
	if (cursors.length < IE_CURSOR.IE_CURSOR_WAY) {
		throw new Error(
			`Failed to load enough cursors (${cursors.length} < ${IE_CURSOR.IE_CURSOR_WAY}).`,
		);
	}
	WindowManager.CursorMouseUp = cursors[0];
	WindowManager.CursorMouseDown = cursors[1];

	// Load ground circle bitmaps (Interface.cpp:1227–1245) from the GroundCircleBAM refs LoadGemRBINI
	// read (:1565–1579); inert for games whose ini has none (rule 15).
	Log(LOG_LEVEL.MESSAGE, "Core", "Loading Ground circle bitmaps...");
	for (let size = 0; size < MAX_CIRCLE_SIZE; size++) {
		if (!groundCircleBam[size]) continue; // ResRef::IsEmpty (Interface.cpp:1229)
		const anim = services.bamFactory?.(String(groundCircleBam[size])) ?? null; // Interface.cpp:1230
		if (!anim || anim.getCycleCount() !== 6) {
			// unknown type of circle anim (Interface.cpp:1231–1243)
			throwException("Failed Loading Ground circle bitmaps...");
		}
		for (let i = 0; i < 6; i++) {
			let sprite = anim.getFrame(0, i); // Interface.cpp:1243
			if (groundCircleScale[size]) {
				sprite = getVideoDriver()?.spriteScaleDown?.(sprite, groundCircleScale[size]) ?? sprite; // Interface.cpp:1240–1243
			}
			groundCircles[size][i] = sprite; // Interface.cpp:1243
		}
	}
	return cursors.length;
}

/** Interface::Cursors (Interface.h:376) — the loaded cursor table, read by index
 * exactly where upstream reads the member: GameControl.cpp:1286,1299 and :2185,
 * MapControl.cpp:228–234, WorldMapControl.cpp:31. Out of range is a plain miss. */
export function cursorAt(index) {
	return cursors[index] ?? null;
}

/** GetCursorSprite (Interface.cpp:3609–3612) — verified, unit-tested (gui-cursor.test.js). The text caret
 * for editable controls: frame 0, palette 0 of `TextCursorBam` (upstream takes no
 * argument; the cursor table above is the separate `Cursors` member). */
export function getCursorSprite() {
	if (typeof textCursorSource !== "function") {
		Log(LogLevel.ERROR, "Interface", "GetCursorSprite: text cursor sprite source unavailable");
		return null;
	}
	return textCursorSource(textCursorResRef, 0, 0) ?? null;
}

/**
 * Interface::LoadFonts (Interface.cpp:1248–1288), called from MainInit at
 * Interface.cpp:549 (after palettes + defsound, before PreloadColors at :551). Reads
 * fonts.2da and for each row loads the FONT_NAME resource through a FontManager plugin
 * (BAM → BAMFontManager, TTF → TTFImporter), keying the resulting Font under the row's
 * RESREF — the name CHU controls and GUIScript hand to GetFont (GUIScript.cpp:2006,
 * :2016, :2070, :2564–2570). Both failures are fatal upstream: ThrowException for the
 * missing table (Interface.cpp:1253), error() = FATAL + exit(1) for the unresolvable font
 * (Logging.h:37–43); this port throws instead of exiting (a host may have no exit).
 * services: { loadTable(ref) -> Table|null, resolveFont(fontName, { pxSize, style,
 * background, preferredType }) -> Font|null or a promise of that value }.
 * The optional await supports platform raster drivers with async face setup.
 * FLAGS&1 is the preferred resource type (ResourceManager.cpp:194–213).
 */
export async function loadFonts(services = {}) {
	Log(LOG_LEVEL.MESSAGE, "Core", "Loading Fonts...");
	const tab = services.loadTable?.("fonts") ?? null;
	if (!tab) {
		// Interface.cpp:1253 ThrowException("Cannot find fonts.2da.")
		throw new Error("Cannot find fonts.2da.");
	}
	for (let row = 0; row < tab.getRowCount(); row++) {
		const rowName = tab.getRowName(row);
		const resref = tab.queryField(rowName, "RESREF");
		const fontName = tab.queryField(rowName, "FONT_NAME");
		const pxSize = tab.queryFieldUnsigned(rowName, "PX_SIZE");
		const style = tab.queryFieldSigned(rowName, "STYLE");
		const background = tab.queryFieldSigned(rowName, "BACKGRND") !== 0;
		const preferredType =
			(tab.queryFieldSigned(rowName, "FLAGS") & 1) !== 0
				? SClassID.IE_BAM_CLASS_ID
				: SClassID.IE_TTF_CLASS_ID;
		const font =
			(await services.resolveFont?.(fontName, { pxSize, style, background, preferredType })) ??
			null;
		if (!font) {
			// error() is [[noreturn]] upstream (Logging.h:37–43): FATAL log + exit(1).
			Log(
				LOG_LEVEL.FATAL,
				"Core",
				"Unable to load font resource: {} for ResRef {} (check fonts.2da)",
				fontName,
				resref,
			);
			throw new Error(
				`Unable to load font resource: ${fontName} for ResRef ${resref} (check fonts.2da)`,
			);
		}
		loadedFonts.set(resref.trim().toUpperCase(), font);
		Log(LOG_LEVEL.MESSAGE, "Core", "Loaded Font: {} for ResRef {}", fontName, resref);
	}
	Log(LOG_LEVEL.MESSAGE, "Core", "Fonts Loaded...");
}

/** Port addition: a font fonts.2da does not list, under its own ResRef (boot.js loadGameFonts). */
export function addLoadedFont(resref, font) {
	loadedFonts.set(resref.trim().toUpperCase(), font);
}

// Summoned-creature allegiance modes (Interface.h:199–204).
export const EAM = Object.freeze({
	SOURCEALLY: 0,
	SOURCEENEMY: 1,
	ENEMY: 2,
	ALLY: 3,
	NEUTRAL: 4,
	DEFAULT: 5,
});

/**
 * Interface::SummonCreature (Interface.cpp:1696–1833). Creates up to 10 copies of
 * `resource` while `level` (the summoned XP budget) lasts, sets their EA from `eamod`,
 * places them at `position`, plays `animRes` once with an AvatarRemovalModifier lasting
 * 9/10 of it, and applies a copy of `fx` (the unsummon timer) to each. Returns the last one.
 * `svc` = { game, gameData, applyEffect(fx, target, caster), createEffect(ref, p1, p2,
 * timing), displayConstantString(idx), defaultTicksPerSec }.
 */
export function summonCreature(
	svc,
	resource,
	animRes,
	Owner,
	target,
	position,
	eamod,
	level,
	fx,
	sexmod = true,
) {
	const { game, gameData } = svc;
	// maximum number of monsters summoned
	let cnt = 10;
	let ab = null;
	let budget = level;
	const map = target
		? target.getCurrentArea()
		: Owner
			? Owner.getCurrentArea()
			: game?.getCurrentArea();
	if (!map) return null;
	const summoner = Owner?.Type === 0 /* ST_ACTOR */ ? Owner : null;
	while (cnt--) {
		const tmp = gameData.getCreature(resource);
		if (!tmp) {
			ab = null;
			break;
		}
		// if the summoner is an actor, filter out opponent summons by clearing the filter;
		// non actors and neutrals can summon as much as they want
		let flag = GA.NO_DEAD | GA.NO_ALLY | GA.NO_ENEMY;
		if (summoner) {
			tmp.objects.LastSummoner = Owner.getGlobalID();
			const ea = summoner.getStat(IE.IE_EA);
			if (ea <= IE.EA_GOODCUTOFF) flag &= ~GA.NO_ALLY;
			else if (ea >= IE.EA_EVILCUTOFF) flag &= ~GA.NO_ENEMY;
		}
		// mark the summon, but only if they don't have a special sex already
		if (
			sexmod &&
			tmp.BaseStats[IE.IE_SEX] < IE.SEX_EXTRA &&
			tmp.BaseStats[IE.IE_SEX] !== IE.SEX_ILLUSION
		) {
			tmp.setBase(IE.IE_SEX, IE.SEX_SUMMON);
		}
		// only allow up to the summoning limit of new summoned creatures, and only limit
		// the party, so spore colonies can reproduce more
		const sex = tmp.getStat(IE.IE_SEX);
		const limit = gameData.getSummoningLimit(sex);
		if (limit && sexmod && map.countSummons(flag, sex) >= limit && summoner?.InParty) {
			svc.displayConstantString?.(HCStrings.SummoningLimit);
			break;
		}
		ab = tmp;
		let enemyally = true;
		if (summoner && (eamod === EAM.SOURCEALLY || eamod === EAM.SOURCEENEMY)) {
			enemyally = summoner.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF;
		} else if (target) {
			enemyally = target.getBase(IE.IE_EA) > IE.EA_GOODCUTOFF;
		}
		switch (eamod) {
			case EAM.SOURCEALLY:
			case EAM.ALLY:
				ab.setBase(IE.IE_EA, enemyally ? IE.EA_ENEMY : IE.EA_CONTROLLED);
				break;
			case EAM.SOURCEENEMY:
			case EAM.ENEMY:
				ab.setBase(IE.IE_EA, enemyally ? IE.EA_CONTROLLED : IE.EA_ENEMY);
				break;
			case EAM.NEUTRAL:
				ab.setBase(IE.IE_EA, IE.EA_NEUTRAL);
				break;
			default:
				break;
		}
		map.addActor(ab, true);
		ab.setPosition(position, true, undefined, ab.circleSize);
		ab.refreshEffects();
		// guessing, since this trigger was unused in the originals
		Owner?.addTrigger(new TriggerEntry(TRIGGER.summoned, ab.getGlobalID()));
		const vvc = animRes ? gameData.getScriptedAnimation(animRes, false) : null;
		if (vvc) {
			// the final position of the summoned creature, not the original target point
			vvc.setPos(ab.Pos);
			vvc.playOnce(); // force the vvc to play only once
			const newDuration =
				// Interface.cpp:1807 — ieDword arithmetic: *9 wraps, +GameTime wraps
				(Math.trunc(((vvc.getSequenceDuration(svc.defaultTicksPerSec) * 9) >>> 0) / 10) +
					(game?.gameTime ?? 0)) >>>
				0;
			map.addVVCell(vvc);
			// set up the summon disable effect
			// Port deviation (rule 25; SUMMON-HOLD-1): Interface.cpp:1698 names it fx_summon_disable
			// but asks for "AvatarRemovalModifier", which only hides the creature. It ran off unseen
			// while its arrival played, walked through everyone, and appeared somewhere else.
			// "SummonDisable" with parameter 1 (FXOpcodes.cpp:7428–7437) hides it and holds its scripts.
			const newfx = svc.createEffect?.(
				{ name: "SummonDisable", opcode: -1 },
				0,
				1,
				FX_DURATION.ABSOLUTE,
			);
			if (newfx) {
				newfx.Duration = newDuration;
				svc.applyEffect(newfx, ab, ab);
			}
		}
		// remove the xp value of friendly summons
		if (ab.BaseStats[IE.IE_EA] < IE.EA_GOODCUTOFF) ab.setBase(IE.IE_XPVALUE, 0);
		if (fx) svc.applyEffect(fx.clone(), ab, Owner);
		// this check should happen after the fact
		budget -= ab.getBase(IE.IE_XP);
		if (budget < 0 || ab.getBase(IE.IE_XP) === 0) break;
	}
	return ab;
}

/**
 * ReadItem's tail (Interface.cpp:3231–3258): after the 20 raw bytes, resolve the expiry against
 * the game clock, roll the iwd extra gold, resolve random treasure and sanitize. Returns the
 * item, or null when it is a bad random-treasure entry (the importers then drop it).
 * `svc`: game, goldResRef, roll, useAsLibrary, resolveRandomItem, getItem, freeItem, hasFeature.
 */
export function readItem(itm, svc = {}) {
	// if the party is read from the GAM while the Game isn't installed yet,
	// later call to Game::ResolveItemExpiry will handle that
	const game = svc.game;
	if (game?.time) itm.resolveExpiry?.(Math.trunc(game.gameTime / game.time.hour_size));
	// iwds used the second gold charge for extra loot randomisation
	if (itm.Usages[1] > 0 && !svc.useAsLibrary && resRefEquals(itm.ItemResRef, svc.goldResRef)) {
		itm.Usages[0] = (itm.Usages[0] + (svc.roll?.(1, itm.Usages[1], -1) ?? 0)) & 0xffff; // Interface.cpp:3249 — ieWord += wraps mod 2^16
		itm.Usages[1] = 0;
	}
	if (svc.resolveRandomItem ? svc.resolveRandomItem(itm) : true) {
		sanitizeItem(itm, svc);
		return itm;
	}
	return null;
}

/** The core/gamedata reach readItem needs, from an actor-services bag (boot's actorServices). */
export function readItemServices(services = {}) {
	const gameData = services.gameData ?? null;
	return {
		game: services.game ?? null,
		goldResRef: gameData?.GoldResRef ?? "",
		roll: services.roll ?? coreRoll,
		useAsLibrary: Boolean(services.useAsLibrary),
		resolveRandomItem: (itm) => gameData?.resolveRandomItem?.(itm) ?? true,
		getItem: services.getItem ?? ((ref, silent) => gameData?.getItem?.(ref, silent) ?? null),
		freeItem: services.freeItem ?? ((itm, ref, free) => gameData?.freeItem?.(itm, ref, free)),
		hasFeature: services.hasFeature ?? hasFeature,
	};
}

/** AUTOPAUSE (Interface.h:172–184) — the "Auto Pause State" bit numbers. */
export const AUTOPAUSE = Object.freeze({
	UNUSABLE: 0,
	ATTACKED: 1,
	HIT: 2,
	WOUNDED: 3,
	DEAD: 4,
	NOTARGET: 5,
	ENDROUND: 6,
	ENEMY: 7,
	TRAP: 8,
	SPELLCAST: 9,
	GENERIC: 10, // needed for Android stuff
});

/** STAT_CON_* (Interface.h:206–211) — the constitution HP bonus table modes.
 * BG2 uses NORMAL/WARRIOR; FATIGUE/TNO_REGEN belong to Planescape:Tno. */
export const STAT_CON = Object.freeze({
	HP_NORMAL: 0, // :206
	HP_WARRIOR: 1, // :207
	HP_MIN: 2, // :208
	HP_REGEN: 3, // :209
	FATIGUE: 4, // :210
	TNO_REGEN: 4, // :211 — same value upstream
});

/** STAT_INT_* (Interface.h:217–219) — the Learn/MaxLevel/MaxNumber integer
 * stat bonuses (pst's wisdom-based tables). */
export const STAT_INT = Object.freeze({
	LEARN: 0, // :217
	MAXLEVEL: 1, // :218
	MAXNUMBER: 2, // :219
});

/**
 * Interface::Autopause (Interface.cpp:4074–4099): if the "Auto Pause State"
 * dictionary bit for `flag` is set, pause quietly (PF_QUIET — no Paused text),
 * name the reason in red (`ApUnusable + flag`), and when "Auto Pause Center"
 * is set, move the viewport to the target and select it if it is a friendly
 * actor (EA < EA_GOODCUTOFF). @returns {boolean} whether the pause happened
 */
export function autopause(flag, target, seams = {}) {
	const dictionary = seams.dictionary ?? getDictionary(); // Interface.cpp:4076
	const autopauseFlags =
		dictionary?.get?.("Auto Pause State", AUTOPAUSE.UNUSABLE) ?? AUTOPAUSE.UNUSABLE;
	if (!(autopauseFlags & (1 << flag))) return false; // Interface.cpp:4078–4080

	const getGameControlImpl = seams.getGameControl ?? getGameControl;
	if (!setPause(true, PauseFlags.QUIET, { getGameControl: getGameControlImpl })) {
		return false; // Interface.cpp:4082–4084
	}

	const dm = seams.displaymsg ?? getDisplayMessage(); // Interface.cpp:4086 (global displaymsg)
	dm?.displayConstantStringName?.(HCStrings.ApUnusable + flag, GUIColors.RED, target); // Interface.cpp:4086

	const centerOnAutoPause = dictionary?.get?.("Auto Pause Center", 0) ?? 0; // Interface.cpp:4088
	if (centerOnAutoPause && target) {
		const gc = getGameControlImpl(); // Interface.cpp:4091
		gc?.moveViewportTo?.(target.Pos, true); // Interface.cpp:4092
		// Scriptable::As<Actor> (Interface.cpp:4093): actors only
		const tar = target.Type === ScriptableType.ST_ACTOR ? target : null;
		if (tar && tar.getStat(IE.IE_EA) < IE.EA_GOODCUTOFF) {
			seams.game?.selectActor?.(tar, true, SELECT_REPLACE); // Interface.cpp:4094–4096
		}
	}
	return true; // Interface.cpp:4098
}

/**
 * CanMoveItem (Interface.cpp:3630–3643): 0 when the slot item can't be moved, -1 for an ordinary
 * item, else the gold stack size (the only coin resref is GoldResRef).
 * `svc`: hasFeature, goldResRef.
 */
export function canMoveItem(item, svc = {}) {
	// this is an inventory slot, switch to IE_ITEM_* if you use Item
	if (item.Flags & IE_INV_ITEM.UNDROPPABLE && !svc.hasFeature?.(GFFlags.NO_DROP_CAN_MOVE)) return 0;
	// not gold: we allow only one single coin ResRef, good for all of the original games
	if (!resRefEquals(svc.goldResRef, item.ItemResRef)) return -1;
	// gold, returns the gold value (stack size)
	return item.Usages[0];
}

/**
 * ItemDragOp::dragDummy (Interface.cpp:175–179): "DragOp should be initialized with
 * the button we are dragging from; for now use a dummy until we truly implement this
 * as a drag event". A plain Control over the zero-sized Region. Built on first use
 * because `new Control()` here would need GUI/Control.js at module-evaluation time
 * across the Interface.js ↔ GUI/Control.js cycle (Control.js imports this module for
 * Interface::SetTimer) — the same reason Scriptable.js keeps such cross-module pieces
 * local (Scriptable.js:210).
 */
let itemDragDummy = null;
function getItemDragDummy() {
	itemDragDummy ??= new Control(new Region());
	return itemDragDummy;
}

/**
 * ItemDragOp (Interface.h:260–268, Interface.cpp:181–204): the item lifted onto the
 * cursor and its dragging icon, frame 1 of the inventory icon BAM, else frame 0.
 * Upstream derives it from `Control::ControlDragOp` over the static dummy control
 * (`: ControlDragOp(&dragDummy)`) whose GUI variable is "itembutton" (see the
 * destructor below), and carries the upstream TODO (Interface.h:254–259): "there is no
 * reason why this can't be generated directly from the inventory button drag event
 * using the button value as the slot id to get the appropriate CREItem". The JS port
 * extends `DragOp` directly instead of `ControlDragOp`: ControlDragOp lives in
 * GUI/Control.js, which imports this module, so a top-level `extends ControlDragOp`
 * would close a module-evaluation cycle. Nothing of the base's law is lost — this
 * operation is never installed as a `Window.drag` (only Control::DragOperation does
 * that), so `dropView` stays null and ~ControlDragOp (Control.h:97–115) sends no
 * DragDropSource/DragDropDest action; its ~DragOp tail, telling the source view that
 * the drag is over, runs unchanged below.
 * Interface::DragItem also installs `cursor` as the game window's cursor
 * (Interface.cpp:3156–3157), which is where WindowManager::DrawCursor looks first
 * (WindowManager.cpp:503–510) — `dragItem` below does exactly that.
 */
export class ItemDragOp extends DragOp {
	constructor(item, gameData) {
		// Control.h:83–84 — ControlDragOp(&dragDummy), whose cursor is
		// Control::DragCursor; replaced by the item icon below.
		const dummy = getItemDragDummy();
		super(dummy, dummy.dragCursor());
		this.item = item;
		const itm = gameData?.getItem(item.ItemResRef);
		// upstream asserts the item exists (Interface.cpp:183); log the broken resref
		// instead of aborting (rule 12).
		if (!itm) Log(LOG_LEVEL.ERROR, "Core", "Dragged item {} has no ITM", item.ItemResRef);
		const icon = itm?.ItemIcon ?? "";
		// Interface.cpp:184–189 — frame 1 (the "dragging" frame) of the icon BAM,
		// falling back to any / the smaller icon at frame 0.
		this.cursor = icon
			? (gameData.getAnySprite(icon, -1, 1, true) ?? gameData.getBAMSprite(icon, -1, 0, true))
			: null;
		// Interface.cpp:190 — `gamedata->FreeItem(i, item->ItemResRef, false)` right after the
		// two icon lookups: a drag start must not pin the ITM in the cache (INV-31).
		if (itm) gameData.freeItem(itm, item.ItemResRef, false);
		// Interface.cpp:195–196 — "FIXME: this VarName is not consistent": the dummy
		// source control is bound to the GUI variable "itembutton", the only
		// variable-binding an interface drag ever carries.
		dummy.bindDictVariable("itembutton", INVALID_VALUE);
	}

	/** Source / Destination (Control.h:91–99). */
	source() {
		return this.dragView;
	}

	destination() {
		return this.dropView;
	}

	/** ~ItemDragOp (Interface.cpp:199–204): `GetWindow(0, "WIN_INV")` and `Focus()` —
	 * the drop may have moved the window focus (a modal or a submenu opened under the
	 * cursor), so releasing the item on the cursor hands the focus back to the
	 * inventory. The base "destructor" runs afterwards, matching the C++ destruction
	 * order (derived body → ~ControlDragOp → ~DragOp). */
	dispose() {
		getWindow(0, "WIN_INV")?.focus();
		super.dispose();
	}
}

// Interface::DraggedItem (Interface.h:336, a std::unique_ptr): one item on the cursor
// for the whole core; clearing it runs ~ItemDragOp.
const draggedItems = new WeakMap();

/** GetDraggedItem (Interface.h:540). */
export function getDraggedItem(gameData) {
	return draggedItems.get(gameData) ?? null;
}

/**
 * ReleaseDraggedItem (Interface.cpp:3137–3141): `DraggedItem = nullptr` runs
 * ~ItemDragOp (the WIN_INV refocus above), then
 * `GetGameWindow()->SetCursor(nullptr)` clears the cursor the drop installed. The
 * game window's `View::cursor` is the first source WindowManager::DrawCursor reads
 * (WindowManager.cpp:510), so clearing it is all that upstream does.
 */
export function releaseDraggedItem(gameData) {
	draggedItems.get(gameData)?.dispose();
	draggedItems.delete(gameData);
	getWindowManager()?.getGameWindow?.()?.setCursor?.(null); // Interface.cpp:3140
}

/** DragItem (Interface.cpp:3143–3158); the picture argument is unused upstream too. */
export function dragItem(item, gameData) {
	const draggedItem = getDraggedItem(gameData);
	// We should drop the dragged item and pick this up, we shouldn't have a valid
	// DraggedItem at this point. Anyway, if there is still a dragged item, it is
	// destroyed (Interface.cpp:3147–3150: the WARNING, then the owned CREItem and the
	// unique_ptr go away — ~ItemDragOp included). JS has no manual delete: the item
	// simply becomes unreachable, and dispose() runs the destructor's law.
	if (draggedItem) {
		Log(
			LOG_LEVEL.WARNING,
			"Core",
			"Forgot to call ReleaseDraggedItem when leaving inventory (item {} destroyed)!",
			draggedItem.item.ItemResRef,
		);
		releaseDraggedItem(gameData);
	}
	if (!item) return;
	const op = new ItemDragOp(item, gameData);
	draggedItems.set(gameData, op);
	// Interface.cpp:3157 — the game window carries the item icon as its cursor:
	// `GetGameWindow()->SetCursor(DraggedItem->cursor)`. WindowManager::DrawCursor
	// reads that before any window/view cursor (WindowManager.cpp:503–510).
	getWindowManager()?.getGameWindow?.()?.setCursor?.(op.cursor);
}

/** ControlStatus (Game.h:262) — the CS_* game window status bits (Game.h:73).
 * GUIScripts/MessageWindow.js GS_* is the GUIScript mirror (GUIDefines.py:176–184). */
export const ControlStatus = Object.freeze({
	PARTY_AI: 1, // CS_PARTY_AI
	MEDIUM: 2, // CS_MEDIUM (dialog size)
	LARGE: 6, // CS_LARGE; CS_DIALOGSIZEMASK = 6
	DIALOG: 8, // CS_DIALOG
	HIDEGUI: 16, // CS_HIDEGUI
	ACTION: 32, // CS_ACTION
	PORTRAIT: 64, // CS_PORTRAIT
});

/** the EF_* event flags (Interface.h:156–169) — the lazy-update bitmask Interface::Main
 * feeds to HandleEvents (Interface.cpp:716–805). */
export const EventFlags = Object.freeze({
	CONTROL: 1, // EF_CONTROL
	SHOWMAP: 2, // EF_SHOWMAP
	PORTRAIT: 4, // EF_PORTRAIT
	ACTION: 8, // EF_ACTION
	UPDATEANIM: 16, // EF_UPDATEANIM
	SEQUENCER: 32, // EF_SEQUENCER
	IDENTIFY: 64, // EF_IDENTIFY
	SELECTION: 128, // EF_SELECTION
	OPENSTORE: 256, // EF_OPENSTORE
	EXPANSION: 512, // EF_EXPANSION
	CREATEMAZE: 1024, // EF_CREATEMAZE
	RESETTARGET: 2048, // EF_RESETTARGET
	TARGETMODE: 4096, // EF_TARGETMODE
	TEXTSCREEN: 8192, // EF_TEXTSCREEN
});

/** Quit flags (Interface.h:145–152). */
export const QuitFlags = Object.freeze({
	NORMAL: 0,
	QUITGAME: 1,
	EXITGAME: 2,
	CHANGESCRIPT: 4,
	LOADGAME: 8,
	ENTERGAME: 16,
	KILL: 32,
});

/** PauseState (Interface.h:232–236). */
export const PauseState = Object.freeze({
	Off: 0,
	On: 1,
	Toggle: 2,
});

// Interface::QuitFlag / nextScript (Interface.h:346, :367). boot's loop consumes these through
// the small accessors below; keeping them here preserves SetNextScript's atomic flag update.
let quitFlag = QuitFlags.NORMAL;
let nextScript = "";

/** Port seam for the Interface::QuitFlag field (Interface.h:367). */
export function getQuitFlag() {
	return quitFlag;
}

/** Port seam for the Interface::QuitFlag field (Interface.h:367). */
export function setQuitFlag(flags) {
	quitFlag = flags >>> 0;
}

/** Port seam for the Interface::nextScript field (Interface.h:346). */
export function getNextScript() {
	return nextScript;
}

/**
 * Drop the script Interface::Init armed (Interface.cpp:408 `SetNextScript("Start")`).
 *
 * Upstream has no "skip the menus" path: a process always runs `Start.OnLoad` first, and the
 * field is only ever replaced by another SetNextScript. Host dev entries do exactly that (they
 * arm DevStart, mechanics/runtime/boot-order.md §3). This seam exists only for headless harnesses — unit
 * tests and soak probes — that build a game by hand without any GUI-script entry, where a
 * pending `Start.OnLoad` would run over the live game on the first flag pass. Not an upstream
 * member (rule 13; decisions.md r2281/r2282).
 */
export function clearNextScript() {
	quitFlag &= ~QuitFlags.CHANGESCRIPT;
	nextScript = "";
}

// BO-6: the suspended flag pass (Interface.cpp:845–851) stays set after a
// load settles until HandleFlags reaches the rest of the same pass.
let suspendedLoad = null;

/** Whether a queued LoadGame is still in flight (BO-6). */
export function isLoadPending() {
	return suspendedLoad !== null && !suspendedLoad.ready;
}

// Interface::gameToLoad (Interface.h:369) — queued by SetupLoadGame.
let gameToLoad = { save: null, versionOverride: GAMVersion.GemRB };

/**
 * Interface::SetupLoadGame (Interface.cpp:2505–2509): queue the save for the
 * main loop; the loop consumes QF_LOADGAME and calls LoadGame.
 */
export function setupLoadGame(save, versionOverride = GAMVersion.GemRB) {
	gameToLoad = { save: save ?? null, versionOverride };
	quitFlag |= QuitFlags.LOADGAME;
}

/** The QF_LOADGAME half of HandleFlags (Interface.cpp:845–851): clear the flag
 * and hand over the queued save, resetting `gameToLoad.save` (:849). */
export function consumeLoadGame() {
	if (!(quitFlag & QuitFlags.LOADGAME)) return null;
	quitFlag &= ~QuitFlags.LOADGAME;
	const queued = gameToLoad;
	gameToLoad = { save: null, versionOverride: GAMVersion.GemRB };
	return queued;
}

/** The QF_CHANGESCRIPT half of HandleFlags (Interface.cpp:889–893). */
export function consumeNextScript() {
	if (!(quitFlag & QuitFlags.CHANGESCRIPT)) return null;
	quitFlag &= ~QuitFlags.CHANGESCRIPT;
	return nextScript;
}

/**
 * Interface::HandleFlags (Interface.cpp:817–894) — the main-loop half that may
 * destroy or create windows. The flag law is verbatim; the window/game teardown,
 * the fresh GlobalTimer, and the GUIScript callbacks arrive as injected seams
 * (thin, rule 13: plugin/window ownership lives above this store).
 * @param {{ game?: object|null, quitGame?: Function|null, loadGame?: Function|null,
 *   closeAllWindows?: Function|null, detachGameControl?: Function|null,
 *   resetTimer?: Function|null, enterGame?: Function|null, loadFailed?: Function|null,
 *   guiscript?: object|null }} seams
 */
export function handleFlags({
	game = null,
	quitGame = null,
	loadGame = null,
	closeAllWindows = null,
	detachGameControl: detachSeam = null,
	resetTimer = null,
	enterGame = null,
	loadFailed = null,
	guiscript = null,
} = {}) {
	if (suspendedLoad) {
		if (isLoadPending()) return;
		suspendedLoad = null; // resume at Interface.cpp:853, after LoadGame
	} else {
		setEventFlagValue(EventFlags.CONTROL); // Interface.cpp:819 — context changed, clear events

		if (quitFlag & (QuitFlags.QUITGAME | QuitFlags.EXITGAME)) {
			closeAllWindows?.(); // Interface.cpp:824 — window close handlers need game/gamectrl valid
			quitGame?.(Boolean(quitFlag & QuitFlags.EXITGAME)); // Interface.cpp:828
		}

		if (
			quitFlag &
			(QuitFlags.QUITGAME | QuitFlags.EXITGAME | QuitFlags.LOADGAME | QuitFlags.ENTERGAME)
		) {
			(detachSeam ?? detachGameControl)(); // Interface.cpp:832–836 — game control + gamewin
			if (resetTimer) resetTimer();
			else
				Log(
					LogLevel.ERROR,
					"Core",
					"HandleFlags: no GlobalTimer seam to reset (Interface.cpp:837)",
				);
			quitFlag &= ~QuitFlags.QUITGAME; // Interface.cpp:838
		}

		if (quitFlag & QuitFlags.EXITGAME) {
			quitFlag = QuitFlags.KILL; // Interface.cpp:840–843
			return;
		}

		if (quitFlag & QuitFlags.LOADGAME) {
			quitFlag &= ~QuitFlags.LOADGAME;
			const loading = loadGame?.(gameToLoad.save, gameToLoad.versionOverride); // Interface.cpp:847
			gameToLoad.save = null; // Interface.cpp:849 — the holder resets after the load
			if (loading && typeof loading.then === "function") {
				// DEVIATION (host boundary, BO-6): upstream's LoadGame is synchronous, so the
				// QF_ENTERGAME below always sees the loaded game. The port's load awaits its
				// resource reads; the pass stops here and resumes once it settles, exactly
				// where upstream's blocked main loop would continue (see mainLoopFrame).
				const pass = { ready: false };
				suspendedLoad = pass;
				Promise.resolve(loading).then(
					() => {
						pass.ready = true;
					},
					(err) => {
						if (suspendedLoad !== pass) {
							Log(LogLevel.DEBUG, "Core", "Closed session's load failed: {}", err?.message ?? err);
							return;
						}
						pass.ready = true;
						// Interface.cpp:2625 error("Core", "Unable to load game.") aborts upstream.
						Log(
							LogLevel.ERROR,
							"Core",
							"HandleFlags: the queued load failed ({}); entry and script change dropped",
							err?.message ?? err,
						);
						quitFlag &= ~QuitFlags.ENTERGAME;
						clearNextScript();
						// Port addition: let the caller settle its entry at the same failure
						// boundary where LoadGame would terminate upstream (Interface.cpp:2625).
						loadFailed?.(err);
					},
				);
				return;
			}
		}
	}

	if (quitFlag & QuitFlags.ENTERGAME) {
		closeAllWindows?.(); // Interface.cpp:854
		quitFlag &= ~QuitFlags.ENTERGAME; // Interface.cpp:855
		if (game) {
			setEventFlag(EventFlags.EXPANSION); // Interface.cpp:857
			if (!enterGame)
				Log(LogLevel.ERROR, "Core", "HandleFlags: QF_ENTERGAME has no EnterGame seam");
			enterGame?.(); // Interface.cpp:858–884 — Console OnLoad, FadeColor, ConsolidateParty,
			// StartGameControl, Game:EnterGame, ChangeMap(protagonist), gamewin reattach
		} else {
			Log(LogLevel.ERROR, "Core", "No game to enter..."); // Interface.cpp:886
			quitFlag = QuitFlags.QUITGAME; // Interface.cpp:887
		}
	}

	if (quitFlag & QuitFlags.CHANGESCRIPT) {
		quitFlag &= ~QuitFlags.CHANGESCRIPT; // Interface.cpp:890
		guiscript?.loadScript?.(nextScript); // Interface.cpp:891
		guiscript?.runFunction?.(nextScript, "OnLoad"); // Interface.cpp:892
	}
}

/**
 * Interface::HandleGUIBehaviour (Interface.cpp:1921–1976) — the hardcoded gui
 * behaviour pump, called after GameLoop: dialog-choose handling and the
 * container open/close. GUIScript calls arrive as the `runGUI(module, fn)` seam
 * (no Python GUI; the JS GUIScripts fill it — decisions.md). `vars` is the
 * dictionary `Interface::vars` reads ("DialogChoose").
 * @param {object} gc GameControl
 * @param {{ vars: { get(k: string, def?: number): number, set(k: string, v: number): void },
 *   dialogHandler?: object|null, runGUI?: Function|null,
 *   currentContainer?: object|null, useContainer?: boolean }} seams
 */
export function handleGUIBehaviour(
	gc,
	{ vars, dialogHandler = null, runGUI = null, currentContainer = null, useContainer = false } = {},
) {
	const flg = gc.getDialogueFlags(); // Interface.cpp:1924 — used all over these hacks

	// initiating dialog (Interface.cpp:1928–1955): -3 noaction, -2 close, -1 open, >=0 option
	if (flg & DF.IN_DIALOG) {
		const chose = vars.get("DialogChoose", -3); // Interface.cpp:1932
		if (chose === -2) {
			// upstream TODO: never called — EndDialog comes from elsewhere
			dialogHandler?.endDialog?.(); // Interface.cpp:1935–1937
		} else if (chose !== -3) {
			if (chose === -1) runGUI?.("GUIWORLD", "DialogStarted"); // Interface.cpp:1939–1941
			dialogHandler?.dialogChoose?.(chose); // Interface.cpp:1942
			// while no continue/end window is queued, the button hides behind options
			if (!(gc.getDialogueFlags() & (DF.OPENCONTINUEWINDOW | DF.OPENENDWINDOW))) {
				runGUI?.("GUIWORLD", "NextDialogState"); // Interface.cpp:1944–1946
			}
			// the last node can start a new dialog — don't interfere (Interface.cpp:1948–1953)
			const newvar = vars.get("DialogChoose", 0); // Interface.cpp:1949 default 0!
			if (chose === -1 || newvar !== -1) vars.set("DialogChoose", -3);
		}
		if (flg & DF.OPENCONTINUEWINDOW) {
			runGUI?.("GUIWORLD", "OpenContinueMessageWindow"); // Interface.cpp:1954–1956
			gc.setDialogueFlags(DF.OPENCONTINUEWINDOW | DF.OPENENDWINDOW, BitOp.NAND);
		} else if (flg & DF.OPENENDWINDOW) {
			runGUI?.("GUIWORLD", "OpenEndMessageWindow"); // Interface.cpp:1957–1959
			gc.setDialogueFlags(DF.OPENCONTINUEWINDOW | DF.OPENENDWINDOW, BitOp.NAND);
		}
	}

	// handling container (Interface.cpp:1958–1975): CurrentContainer && UseContainer
	if (currentContainer && useContainer) {
		if (!(flg & DF.IN_CONTAINER)) {
			gc.setDialogueFlags(DF.IN_CONTAINER, BitOp.OR);
			runGUI?.("Container", "OpenContainerWindow");
		}
	} else if (flg & DF.IN_CONTAINER) {
		gc.setDialogueFlags(DF.IN_CONTAINER, BitOp.NAND);
		runGUI?.("Container", "CloseContainerWindow");
	}
}

// Interface::TooltipFontResRef (Interface.h:319; ASSIGN_RESREF default
// "TooltipFont", Interface.cpp:1520) + Interface::TooltipBG (Interface.h:321).
let tooltipFontResRef = "TooltipFont";
let tooltipBackgroundStore = null;

export function setTooltipFontResRef(ref) {
	tooltipFontResRef = String(ref ?? "").trim() || "TooltipFont";
}

export function getTooltipFontResRef() {
	return tooltipFontResRef;
}

/** Set the loaded TooltipBack art (built by the host's cache, Interface.cpp:1540–1547). */
export function setTooltipBackground(bg) {
	tooltipBackgroundStore = bg ?? null;
}

export function getTooltipBackground() {
	return tooltipBackgroundStore;
}

/**
 * Interface::CreateTooltip (Interface.cpp:1978–1985): empty text, the
 * TooltipFont, displaymsg's TOOLTIP/TOOLTIPBG colors — and it **consumes** the
 * TooltipBackground store (`std::move(TooltipBG)`): after one call the art is
 * owned by the tooltip and the store is empty.
 * @param {{ getColor(c: number): number }|null} displaymsg
 */
export function createTooltip(displaymsg) {
	const colors = {
		fg: displaymsg?.getColor(GUIColors.TOOLTIP) ?? ColorWhite,
		bg: displaymsg?.getColor(GUIColors.TOOLTIPBG) ?? ColorBlack,
	};
	const bg = tooltipBackgroundStore;
	tooltipBackgroundStore = null; // std::move (Interface.cpp:1984)
	// the last one is for a plate, a port addition (STATWHY-1)
	return new Tooltip("", getFont(tooltipFontResRef), colors, bg, getFont("NORMAL"));
}

/** SetNextScript (Interface.cpp:4236–4240) — verified, unit-tested (interface-handleflags.test.js). */
/** The EventMgr the ctor's console hotkey is registered on (LI57-5). */
let interfaceHotKeyOwner = null;

export function setNextScript(script) {
	nextScript = String(script);
	quitFlag |= QuitFlags.CHANGESCRIPT;
}

/**
 * The Interface ctor's Ctrl+Space console hotkey (Interface.cpp:660–671):
 * `EventMgr::RegisterHotKeyCallback(ToggleConsole, ' ', GEM_MOD_CTRL)` on KeyDown.
 *
 * Upstream's EventMgr is a static singleton, so the constructor registers exactly
 * one callback in the process's life. The port's EventMgr belongs to the host and
 * the host attaches it on every boot, so a repeated attach used to *append* a
 * second identical callback (LI57-5): two toggles per press, three after the third
 * attach. The registration is therefore pinned to the instance it was made on — a
 * repeat for the same instance is a no-op, and a different instance takes it over
 * (unregister, then register), which is what "one static EventMgr" means here.
 *
 * @param {object|null} events the host's EventMgr (needs registerHotKeyCallback)
 * @param {(module: string, fn: string) => unknown} [runConsole] `guiscript->RunFunction`
 * @returns {boolean} whether the hotkey is registered on `events`
 */
export function registerInterfaceHotKeys(events, runConsole = null) {
	if (typeof events?.registerHotKeyCallback !== "function") return false;
	if (interfaceHotKeyOwner?.events === events) return true; // already on this instance
	if (interfaceHotKeyOwner) {
		// A new instance replaced the old one: move the callback, never duplicate it.
		interfaceHotKeyOwner.events?.unRegisterHotKeyCallback?.(
			interfaceHotKeyOwner.cb,
			0x20 /* ' ' */,
			GEM_MOD.CTRL,
		);
		interfaceHotKeyOwner = null;
	}
	const toggleConsole = (event) => {
		if (event.type !== EventType.KeyDown) return false;
		runConsole?.("Console", "ToggleConsole");
		return true;
	};
	if (!events.registerHotKeyCallback(toggleConsole, 0x20 /* ' ' */, GEM_MOD.CTRL)) {
		// RegisterHotKeyCallback refuses keys below 0x20 — ' ' is accepted, so a false
		// here means the host's EventMgr refused for its own reason (rule 12).
		Log(LogLevel.ERROR, "Interface", "Ctrl+Space console hotkey was refused by the EventMgr");
		return false;
	}
	interfaceHotKeyOwner = { events, cb: toggleConsole };
	return true;
}

/** Test seam (rule 8): forget the attached EventMgr without touching its table. */
export function resetInterfaceHotKeys() {
	interfaceHotKeyOwner = null;
}

/**
 * Interface::Interface's ctor clock setup (Interface.cpp:473–477): `Maximum Frame
 * Rate` is the game's own tick source, and `Time.ticksPerSec` is **half** of it
 * because the originals used double ticks for haste handling (:475–476).
 * Upstream reads the variable inline in the constructor (:473); the port has to
 * wait for InitializeVarsWithINI (:2313–2382) to seed defaults.ini, so the same
 * two lines live here as a named step boot calls once.
 * A zero result is what upstream's `ieDword / 2` produces for an unusable value;
 * GlobalTimer::UpdateViewport then divides by it (1000 / ticksPerSec), so the port
 * logs the misconfiguration instead of freezing silently (rule 12).
 * @param {{ticksPerSec:number}|null} time Interface::Time (core/Core.js TimeStruct)
 * @param {{get(key:string): any}|null} dictionary Interface::vars
 * @returns {boolean} false when the seams are unavailable
 */
export function applyMaximumFrameRate(time, dictionary = getDictionary()) {
	if (!time || typeof dictionary?.get !== "function") {
		Log(LogLevel.ERROR, "Interface", "ApplyMaximumFrameRate: clock or dictionary seam unavailable");
		return false;
	}
	// vars.Get("Maximum Frame Rate", 30) is an ieDword: atoi semantics, so a
	// missing/unparsable entry is 0 rather than a thrown error.
	const maxRefreshRate = Math.trunc(Number(dictionary.get("Maximum Frame Rate") ?? 30) || 0);
	time.ticksPerSec = Math.trunc(maxRefreshRate / 2); // :476
	if (time.ticksPerSec <= 0) {
		Log(
			LogLevel.ERROR,
			"Interface",
			`ApplyMaximumFrameRate: 'Maximum Frame Rate' = ${maxRefreshRate} gives ticksPerSec ${time.ticksPerSec}; the game clock cannot tick`,
		);
	}
	return true;
}

/** ApplyTooltipDelay (Interface.cpp:4257–4274) — verified, unit-tested (interface-small-laws.test.js). */
export function applyTooltipDelay(hasFeatureFn = hasFeature, dictionary = getGuiDictionary()) {
	if (typeof hasFeatureFn !== "function" || typeof dictionary?.get !== "function") {
		Log(LogLevel.ERROR, "Interface", "ApplyTooltipDelay: feature or dictionary seam unavailable");
		return;
	}
	const tooltipDelay = Number(dictionary.get("Tooltips") ?? 0);
	const delay = hasFeatureFn(GFFlags.PST_STATE_FLAGS)
		? tooltipDelay >= 119
			? 0x7fffffff
			: tooltipDelay * 21
		: tooltipDelay >= 100
			? 0x7fffffff
			: tooltipDelay * 25;
	WindowManager.setTooltipDelay(delay);
}

/** PlayingMovie (Interface.cpp:4276–4280) — verified, unit-tested (interface-small-laws.test.js). */
/** Interface.h:360 — `ResourceHolder<MoviePlayer> moviePlayer`, the player `PlayMovie` created.
 * `Interface::PlayingMovie` (:4278–4282) reads it through `core->GetMoviePlayer()`, which is what
 * BlocksEvents (SDLVideo.cpp:135) asks. The port created the player locally inside
 * `playMovie` and kept no handle, so a driver asking for it got `null` and kept drawing/compositing
 * under a running movie (wave-17 S1-01). */
let currentMoviePlayer = null;

/** the running movie’s player (Interface.h:360 — the `moviePlayer` member) — the player the current movie runs on, or null. */
export function getMoviePlayer() {
	return currentMoviePlayer;
}

/** Interface::PlayingMovie (Interface.cpp:4276–4280) over the stored player. */
export function isPlayingMovie() {
	return playingMovie(currentMoviePlayer);
}

export function playingMovie(moviePlayer) {
	if (!moviePlayer) return false;
	// Interface::PlayingMovie (Interface.cpp:4276–4280) — `moviePlayer->IsPlaying()`.
	// MoviePlayer::IsPlaying (MoviePlayer.cpp:36–39) is `isPlayingNow` here, because the C++
	// member `isPlaying` is the boolean the port kept under that name.
	if (typeof moviePlayer.isPlayingNow === "function") return moviePlayer.isPlayingNow();
	if (typeof moviePlayer.isPlaying === "boolean") return moviePlayer.isPlaying;
	Log(LogLevel.ERROR, "Interface", "PlayingMovie: movie state seam unavailable");
	return false;
}

/**
 * GemRB.PlayMovie's binding law (GUIScript.cpp:4217–4221): a movie the config dictionary
 * already marks as played does not replay, and the call answers the marker. `flag` forces one
 * replay (`if (flag) ind = 0`). Interface.playMovie writes the marker on success
 * (Interface.cpp:2249–2251), so the pair is what makes CREDITS play once.
 *
 * @param {{get: (name: string, fallback?: unknown) => unknown}} dictionary
 * @param {string} movieRef
 * @param {unknown} flag
 * @param {(ref: string) => unknown} play the PlayMovie call itself
 * @returns {unknown} the marker when skipped, else whatever `play` answered
 */
export function playMovieBinding(dictionary, movieRef, flag, play) {
	let played = Number(dictionary?.get?.(movieRef, 0) ?? 0);
	if (flag) played = 0;
	if (played) return played;
	return play(movieRef);
}

/** PlayMovie (Interface.cpp:2112–2253): the full law. `*` refuses (Interface.cpp:2114); the
 * `mvesnd` table overrides the movie and its sound (Interface.cpp:2119–2132); music hard-end,
 * ambients deactivate, speech stops (Interface.cpp:2135–2143); the player comes from the
 * movie resource (Interface.cpp:2145–2148); subtitles come from the dictionary (Interface.cpp:2150–2154)
 * and the movie's own `.mov`-table (Interface.cpp:2199–2211, IESubtitles); a sound override
 * plays on the movie preset (Interface.cpp:2214–2216); playback is modal with the cutscene
 * screen flag restored (Interface.cpp:2219–2239); music/ambients restart (Interface.cpp:2245–2247) and
 * the movie is marked played in the config (Interface.cpp:2250–2251). */
export function playMovie(movieRef, seams = {}) {
	const ref = String(movieRef);
	if (ref === "*") {
		// IsStar (Interface.cpp:2114)
		Log(LogLevel.DEBUG, "Interface", "PlayMovie: empty movie reference");
		return -1;
	}
	let actualMovieRef = ref;
	let soundResref = "";

	// check whether there is an override for this movie (Interface.cpp:2117–2132)
	const mvesnd = seams.gamedata?.loadTable?.("mvesnd", true) ?? null;
	if (mvesnd) {
		const row = mvesnd.getRowIndex?.(ref) ?? -1;
		if (row >= 0) {
			const mvecol = mvesnd.getColumnIndex?.("override") ?? -1;
			if (mvecol >= 0) actualMovieRef = String(mvesnd.queryField?.(row, mvecol) ?? "");
			const sndcol = mvesnd.getColumnIndex?.("sound_override") ?? -1;
			if (sndcol >= 0) soundResref = String(mvesnd.queryField?.(row, sndcol) ?? "");
		}
	}

	// shutting down music and ambients before the movie (Interface.cpp:2134–2143)
	seams.music?.hardEnd?.(); // Interface.cpp:2135–2136
	seams.ambientManager?.deactivate?.(); // Interface.cpp:2137
	if (seams.strrefHandle ?? strrefHandle) {
		const handle = seams.strrefHandle ?? strrefHandle;
		handle.stop?.(); // Interface.cpp:2138–2140
		seams.strrefHandle = null;
		setStrrefHandle(null);
	} else {
		getAudioPlayback()?.stopSpeech?.(); // Interface.cpp:2141–2143
	}

	const moviePlayer = seams.makeMoviePlayer?.(actualMovieRef) ?? null; // Interface.cpp:2145
	if (moviePlayer) {
		// r1740 (wave-13 S1-07): upstream's get_current_time is steady_clock::now()
		// (MoviePlayer.cpp:102–105), i.e. the platform time boundary. The engine owns that
		// seam, so the player gets it here — a host's makeMoviePlayer never has to remember
		// it, and a player constructed without one still refuses loudly (W10-SVC-10).
		moviePlayer.services ??= {};
		if (typeof moviePlayer.services.getMicroseconds !== "function" && seams.getMicroseconds) {
			moviePlayer.services.getMicroseconds = seams.getMicroseconds;
		}
		// Interface.cpp:2227–2231 owns the window manager here, and MoviePlayer::Stop
		// (MoviePlayer.cpp:96–101) resets its fade so an early skip leaves no black screen;
		// without the handle that arm is dead (found-issues MOVIE-3, r2091).
		moviePlayer.services.windowManager ??= seams.windowManager ?? getWindowManager();
	}
	if (!moviePlayer) {
		Log(LogLevel.ERROR, "Interface", `PlayMovie: cannot open movie '${actualMovieRef}'`); // Interface.cpp:2146–2148
		return -1;
	}

	// subtitle switches: IWD(2)/BG2 keys + the always-present one (Interface.cpp:2150–2152)
	const dictionary = getDictionary();
	const subtitles =
		Number(dictionary.get("Display Movie Subtitles", 0)) === 1 ||
		Number(dictionary.get("Display Subtitles", 0)) === 1 ||
		Number(dictionary.get("Subtitles", 0)) === 1;
	moviePlayer.enableSubtitles?.(subtitles); // Interface.cpp:2154

	// the movie's subtitle table + font (Interface.cpp:2199–2211); the default colour is
	// BGEE's cream (0xe9e2ca, Interface.cpp:2164)
	const sttable = seams.gamedata?.loadTable?.(ref) ?? null; // Interface.cpp:2199
	const font = getFont(movieFontResRef); // Interface.cpp:2200
	// The engine 2DA store keeps header names uppercased (2DAImporter.js:97), so
	// the upstream raw `GetColumnName(0) == "Frame"` (Interface.cpp:2201) is compared case-folded.
	if (sttable && font && String(sttable.getColumnName?.(0) ?? "").toUpperCase() === "FRAME") {
		const r = Number(sttable.queryFieldSigned?.("red", "frame") ?? 0); // Interface.cpp:2202–2204
		const g = Number(sttable.queryFieldSigned?.("green", "frame") ?? 0);
		const b = Number(sttable.queryFieldSigned?.("blue", "frame") ?? 0);
		const col = r || g || b ? new Color(r, g, b, 0xff) : new Color(0xe9, 0xe2, 0xca, 0xff); // Interface.cpp:2206–2210
		moviePlayer.setSubtitles?.(new IESubtitles(font, sttable, col));
	}

	// sound override on the movie preset (Interface.cpp:2213–2216)
	let soundOverride = null;
	if (soundResref) {
		soundOverride =
			getAudioPlayback()?.play?.(soundResref, getAudioSettings()?.configPresetMovie?.()) ?? null;
	}

	// modal playback; remember whether the cutscene was already on (Interface.cpp:2218–2229)
	const gc = seams.gameControl ?? null;
	// ScreenFlags::Cutscene is bit 1<<2 (GameControlDefs.js:47)
	const inCutScene = gc ? ((gc.getScreenFlags?.() ?? gc.screenFlags ?? 0) & (1 << 2)) !== 0 : false; // Interface.cpp:2218–2222
	setCutSceneMode(true, { gameControl: gc, game: seams.game ?? null }); // Interface.cpp:2224
	const config = seams.config ?? getConfig();
	const wm = seams.windowManager ?? getWindowManager();
	const screen = new Region(0, 0, config?.Width ?? 0, config?.Height ?? 0); // Interface.cpp:2226
	const win = wm?.makeWindow?.(screen); // Interface.cpp:2227
	if (win) {
		win.setFlags?.(WindowFlags.Borderless | WindowFlags.NoSounds, BitOp.OR); // Interface.cpp:2228
		wm?.presentModalWindow?.(win); // Interface.cpp:2229
	}

	const cur = wm?.setCursorFeedback?.(CursorFeedback.MOUSE_NONE) ?? CursorFeedback.MOUSE_NONE; // Interface.cpp:2230
	wm?.drawWindows?.(seams.video); // Interface.cpp:2231
	const finish = (played) => {
		win?.close?.(); // Interface.cpp:2234
		wm?.setCursorFeedback?.(cur); // Interface.cpp:2235
		if (!inCutScene) setCutSceneMode(false, { gameControl: gc, game: seams.game ?? null }); // Interface.cpp:2236–2239
		soundOverride?.stop?.(); // Interface.cpp:2240–2242
		seams.music?.start?.(); // Interface.cpp:2244–2247
		seams.ambientManager?.activate?.();
		if (played === false) return -1;
		dictionary.set(ref, 1); // Interface.cpp:2249–2251
		if (seams.saveConfig) {
			seams.saveConfig();
		} else {
			// Interface.cpp:2250 — the defaults INI comes from the same gamedata::GetResourceStream
			// the movie's subtitle table used (:2199); without the seam SaveConfig refuses (W19-S1-02).
			saveConfig({ config, dictionary, gamedata: seams.gamedata });
		}
		return 0;
	};
	const failed = (error) => {
		Log(LogLevel.ERROR, "Interface", "PlayMovie {} failed: {}", ref, error?.message ?? error);
		return finish(false);
	};
	// Interface.h:360 — the player is the Interface's member for as long as it plays; the driver's
	// PlayingMovie (SDLVideo.cpp:135) gate and `Interface.cpp:2000`'s `moviePlayer->Stop()` both
	// read it there.
	currentMoviePlayer = moviePlayer;
	const done = (value) => {
		currentMoviePlayer = null;
		return value;
	};
	try {
		const result = moviePlayer.play?.(win); // Interface.cpp:2233
		// Keep the modal open while an asynchronous video driver is playing.
		if (result?.then)
			return result.then(
				(v) => done(finish(v)),
				(e) => done(failed(e)),
			);
		return done(finish(result));
	} catch (error) {
		return done(failed(error));
	}
}

/**
 * Interface::IESubtitles (Interface.cpp:2164–2205): the movie's `.mov`-table
 * subtitle frames, keyed by frame number; the palette rows (non-digit names) are
 * skipped (:2169). Forward-only — upstream's FIXME (:2184).
 *
 * `subs` is a `std::map<size_t, ieStrRef>` upstream, so it iterates in **key** order;
 * W19-S1-06: a JS `Map` iterates in insertion (2DA row) order, which is why `frameKeys`
 * carries the map's order explicitly.
 */
class IESubtitles extends SubtitleSet {
	constructor(font, sttable, col = new Color(0xe9, 0xe2, 0xca, 0xff)) {
		super(font, col); // default colour from BGEE.lua (:2163–2164)
		this.subs = new Map();
		this.nextSubFrame = 0;
		this.cachedSub = "";
		for (let i = 0; i < sttable.getRowCount(); i++) {
			const rowName = sttable.getRowName(i);
			if (!/^\d/.test(rowName)) continue; // skips the palette rows (:2169)
			const frameField = Number(sttable.queryFieldSigned(i, 0)); // :2171
			const strField = Number(sttable.queryFieldAsStrRef?.(i, 1) ?? -1); // :2172
			this.subs.set(frameField, strField);
		}
		// the std::map order `upper_bound` searches (:2186); the map is immutable afterwards
		this.frameKeys = [...this.subs.keys()].sort((a, b) => a - b);
	}

	nextSubtitleFrame() {
		return this.nextSubFrame; // :2177–2180
	}

	subtitleAtFrame(frameNum) {
		if (frameNum >= this.nextSubtitleFrame()) {
			const keys = this.frameKeys;
			if (!keys.length) {
				// marked port addition (rule 12): an empty map makes every upstream step UB
				Log(
					LogLevel.WARNING,
					"Interface",
					`SubtitleAtFrame(${frameNum}): the subtitle table is empty`,
				);
				return this.cachedSub;
			}
			// subs.upper_bound(frameNum) (:2186) — the first key strictly greater, in KEY order.
			let lo = 0;
			let hi = keys.length;
			while (lo < hi) {
				const mid = (lo + hi) >> 1;
				if (keys[mid] <= frameNum) lo = mid + 1;
				else hi = mid;
			}
			const last = keys[keys.length - 1];
			if (lo === keys.length) {
				// `it == subs.end()`: upstream reads `it->first` on end() (:2188) — undefined
				// behaviour. Marked deviation (rule 12): the port keeps the last frame as the
				// next-frame marker and logs; the `--it` below still lands on the last row,
				// which is where a decremented end() lands on a real std::map.
				Log(
					LogLevel.WARNING,
					"Interface",
					`SubtitleAtFrame(${frameNum}): no frame above the table's last key ${last}`,
				);
				this.nextSubFrame = last;
				this.cachedSub = getString(this.subs.get(last) ?? -1) ?? ""; // :2192
				return this.cachedSub;
			}
			this.nextSubFrame = keys[lo]; // :2187
			// if (it != subs.begin()) --it; (:2189–2191) — no decrement at begin()
			const at = lo > 0 ? lo - 1 : lo;
			this.cachedSub = getString(this.subs.get(keys[at]) ?? -1) ?? ""; // :2192
		}
		return this.cachedSub; // :2195
	}
}

/**
 * WaitForDisc (Interface.cpp:4214–4228): open PST's insert-disc window, then
 * redraw windows and poll each configured CD path for `path` until the driver
 * stops swapping buffers; on a hit the window closes. `seams`: runGuiFunction,
 * windowManager, config (CD arrays), fileExists, swapBuffers.
 */
export function waitForDisc(discNumber, path, seams = {}) {
	const runGuiFunction = seams.runGuiFunction;
	if (!runGuiFunction) {
		// marked port addition (rule 12): upstream requires the script engine
		Log(LogLevel.ERROR, "Interface", `WaitForDisc ${discNumber} '${path}': no GUI script engine`);
		return;
	}
	runGuiFunction("GUICommonWindows", "OpenWaitForDiscWindow", discNumber); // Interface.cpp:4216
	do {
		seams.windowManager?.drawWindows?.(); // Interface.cpp:4218
		for (const cd of seams.config?.CD?.[discNumber - 1] ?? []) {
			const name = pathJoin(cd, path); // Interface.cpp:4220
			if (seams.fileExists?.(name)) {
				runGuiFunction("GUICommonWindows", "OpenWaitForDiscWindow"); // Interface.cpp:4222 (no arg closes it)
				return; // Interface.cpp:4223
			}
		}
	} while (seams.swapBuffers?.() === GEM_OK); // Interface.cpp:4227
}

/** IsConsoleWindowOpen (Interface.cpp:4282–4287) — verified, unit-tested (interface-music-sound.test.js). */
export function isConsoleWindowOpen() {
	const consoleWindow = getWindow(0, "WIN_CON");
	if (!consoleWindow) return false;
	if (typeof consoleWindow.hasFocus !== "function") {
		Log(LogLevel.ERROR, "Interface", "IsConsoleWindowOpen: window focus seam unavailable");
		return false;
	}
	return consoleWindow.hasFocus();
}

/** SetGroupViewFlags (Interface.cpp:1837–1842) — file-local inline upstream. */
function setGroupViewFlags(views, flags, op) {
	for (const view of views) view.setFlags(flags, op);
}

/** ToggleViewsVisible (Interface.cpp:1844–1852) — show/hide a scripting group;
 * HIDE_CUT is the GUI chrome group and mirrors CS_HIDEGUI on the game. */
export function toggleViewsVisible(visible, group, game = null) {
	if (game && group === "HIDE_CUT") {
		game.setControlStatus(ControlStatus.HIDEGUI, visible ? BitOp.NAND : BitOp.OR);
	}
	const views = getViews(group);
	if (!views.length) {
		// Upstream is silent; rule 12 surfaces a missing/empty alias group.
		Log(LOG_LEVEL.DEBUG, "Core", "ToggleViewsVisible: group {} has no aliased views", group);
	}
	setGroupViewFlags(views, ViewFlags.Invisible, visible ? BitOp.NAND : BitOp.OR);
}

/** ToggleViewsEnabled (Interface.cpp:1854–1858) — the Disabled sibling. */
export function toggleViewsEnabled(enabled, group) {
	setGroupViewFlags(getViews(group), ViewFlags.Disabled, enabled ? BitOp.NAND : BitOp.OR);
}

/** LoadInitialValues (Interface.cpp:1860–1890) — verified, unit-tested (interface-small-laws.test.js). */
export function loadInitialValues(name, map, { config } = {}) {
	if (config?.GamePath == null) {
		Log(LogLevel.ERROR, "Interface", "LoadInitialValues: GamePath is unavailable");
		return;
	}
	const stream = FileStream.openFile(pathJoin(config.GamePath, "var.var"));
	if (!stream) {
		Log(LogLevel.DEBUG, "Interface", "LoadInitialValues: var.var unavailable");
		return;
	}
	try {
		const decode = (bytes) => String.fromCharCode(...bytes);
		// The first 40-byte name and its dword are the file header, not a variable.
		if (stream.read(40) === StreamError || stream.readDword() === StreamError) {
			Log(LogLevel.WARNING, "Interface", "LoadInitialValues: truncated var.var header");
			return;
		}
		while (stream.Pos < stream.size) {
			const bytes = stream.read(40);
			if (bytes === StreamError) {
				Log(LogLevel.WARNING, "Interface", "LoadInitialValues: truncated var.var entry");
				return;
			}
			const value = stream.readDword();
			if (value === StreamError) {
				Log(LogLevel.WARNING, "Interface", "LoadInitialValues: truncated var.var entry");
				return;
			}
			const record = decode(bytes);
			// Interface.cpp:1879 — ResRef::BeginsWith is a strnicmp (ie_types.h:104)
			if (!String(name).toLowerCase().startsWith(record.slice(0, 6).toLowerCase())) continue;
			const variable = stringToUpper(makeVariable(record.slice(8, 40)));
			map.set(variable, value);
		}
	} finally {
		stream.close();
	}
}

/** `GetControl<T>(group, id)` (GUIScriptInterface.h:140–144) — resolve a scripting
 * alias and cast it to the requested control class: an alias pointing at anything else
 * is a miss, exactly like the upstream `dynamic_cast`. The class check is the ported
 * `View::GetType()` tag (Control.js `ControlType`) because importing the concrete
 * classes here would break the Interface.js ↔ GUI class cycle at module-evaluation
 * time (see the note at `createControl`). Rule 12 logs the wrong alias.
 * `controlType = null` mirrors `GetControl<Control>` (any control). */
function getScriptingControl(group, id, controlType = null) {
	const view = getScriptingView(group, id);
	if (!(view instanceof Control)) {
		Log(LogLevel.DEBUG, "Interface", "{} alias {} is not a control", group, id);
		return null;
	}
	if (controlType !== null && view.ControlType !== controlType) {
		Log(LogLevel.DEBUG, "Interface", "{} alias {} is not control type {}", group, id, controlType);
		return null;
	}
	return view;
}

/** GetMessageLabel (Interface.cpp:3029–3032) — `GetControl<Label>("MsgSys", 1)`, the
 * MsgSys label the message window paints into. A non-Label alias is a miss (logged).
 * — verified, unit-tested (interface-small-laws.test.js). */
export function getMessageLabel() {
	return getScriptingControl("MsgSys", 1, ControlType.LABEL);
}

/** GetMessageTextArea (Interface.cpp:3034–3037, default `which = 0`, Interface.h:428) —
 * `GetControl<TextArea>("MsgSys", which)`; a non-TextArea alias is a miss (logged).
 * — verified, unit-tested (interface-small-laws.test.js). */
export function getMessageTextArea(which = 0) {
	return getScriptingControl("MsgSys", which, ControlType.TEXTAREA);
}

/** LoadProgress (Interface.cpp:3118–3135) — verified, unit-tested (interface-small-laws.test.js). The cursor
 * feedback is saved and restored around one DrawWindows, LOAD_PROG alias 0 is read as a
 * `Control` (a non-Control alias is a miss), and 100 disables it so the EndLoadScreen
 * callback fires only once per started load screen. */
export function loadProgress(percent, { useAsLibrary = false, winmgr = null, video = null } = {}) {
	if (useAsLibrary) {
		Log(LogLevel.DEBUG, "Interface", "LoadProgress: skipped in library mode");
		return;
	}
	if (
		typeof winmgr?.setCursorFeedback !== "function" ||
		typeof winmgr?.drawWindows !== "function" ||
		typeof video?.swapBuffers !== "function"
	) {
		Log(LogLevel.ERROR, "Interface", "LoadProgress: window manager or video seam unavailable");
		return;
	}
	const previous = winmgr.setCursorFeedback(CursorFeedback.MOUSE_NONE);
	try {
		winmgr.drawWindows(video);
	} catch (error) {
		Log(LogLevel.ERROR, "Interface", "LoadProgress: drawing failed: {}", error.message);
		throw error;
	} finally {
		winmgr.setCursorFeedback(previous);
	}
	const progress = getScriptingControl("LOAD_PROG", 0);
	if (progress) {
		progress.setValue(percent);
		if (percent === 100) progress.setDisabled(true);
	} else {
		Log(LogLevel.DEBUG, "Interface", "LoadProgress: LOAD_PROG control unavailable");
	}
	video.swapBuffers(0);
}

/** DisableGameControl (Interface.cpp:3623–3627) — verified, unit-tested (interface-small-laws.test.js). */
export function disableGameControl(disable, { gameControl = null, inCutSceneMode = false } = {}) {
	if (!gameControl || inCutSceneMode) {
		Log(LogLevel.DEBUG, "Interface", "DisableGameControl: no editable game control");
		return;
	}
	gameControl.setFlags(ViewFlags.IgnoreEvents, disable ? BitOp.OR : BitOp.NAND);
}

// Interface.cpp:3049–3050 — the save-priority extension tables.
const savedExtensions = [".are", ".sto", ".wmp", ".blb"];
const savedExtensionsLast = [".tot", ".toh"];
// Interface.cpp:3071 — executables/libraries that must never be saved.
const protectedExtensions = [".exe", ".dll", ".so"];

/** SavedExtension (Interface.cpp:3057–3072) — 2 = save, 1 = save last, 0 = skip;
 * the suffix from the **first** '.' is compared case-insensitively, so
 * "x.are.bak" is 0 (kept upstream's quirk). */
export function savedExtension(filename) {
	const pos = filename.indexOf(".");
	if (pos === -1) return 0;
	const ext = filename.slice(pos).toLowerCase();
	if (savedExtensions.includes(ext)) return 2;
	if (savedExtensionsLast.includes(ext)) return 1;
	return 0;
}

/** ProtectedExtension (Interface.cpp:3074–3086). */
export function protectedExtension(filename) {
	const pos = filename.indexOf(".");
	if (pos === -1) return false;
	return protectedExtensions.includes(filename.slice(pos).toLowerCase());
}

/** StupidityDetector (Interface.cpp:3089–3116) — verified, unit-tested (interface-small-laws.test.js). A cache
 * candidate must hold no subdirectory and no executable/library file. Upstream's
 * "cannot open" is `!dir`, i.e. `Entry == nullptr` (VFS.h:190); POSIX readdir always
 * yields the self entries "." and "..", so that state only ever means `opendir` failed
 * (VFS.cpp:795–812). The port asks the filesystem that directly and keeps the manual
 * "."/".." exclusion (Interface.cpp:3099–3103) for hosts whose listing does include them. */
export function stupidityDetector(path, { protectedExtension: guard = protectedExtension } = {}) {
	if (typeof guard !== "function") {
		Log(LogLevel.ERROR, "Interface", "StupidityDetector {}: extension guard unavailable", path);
		return true;
	}
	const directory = new DirectoryIterator(path);
	directory.setFlags(DirectoryIterator.All, true);
	if (!dirExists(path)) {
		Log(LogLevel.ERROR, "Interface", "StupidityDetector {}: cannot open", path);
		return true;
	}
	while (directory.valid()) {
		const name = directory.getName();
		if (name === "." || name === "..") {
			directory.next();
			continue;
		}
		if (directory.isDirectory()) {
			Log(LogLevel.ERROR, "Interface", "StupidityDetector {}: contains directory {}", path, name);
			return true;
		}
		if (guard(name)) {
			Log(
				LogLevel.ERROR,
				"Interface",
				"StupidityDetector {}: contains protected file {}",
				path,
				name,
			);
			return true;
		}
		directory.next();
	}
	return false;
}

/** The EF_CONTROL slice of Interface::HandleEvents (Interface.cpp:746–755) —
 * "handle this before clearing EF_CONTROL or we do this every frame". Upstream
 * reads the member Interface::EventFlag (Interface.h:368); our port keeps the
 * flag in boot.js's loop closure, so `flags` is a {get,set}-backed {eventFlag}.
 * Returns true when the flag was consumed (HandleEvents returns after it). */
export function consumeControlFlag(game, flags, runGUIScript) {
	if (!(flags.eventFlag & EventFlags.CONTROL)) return false;
	toggleViewsVisible(!(game.controlStatus & ControlStatus.HIDEGUI), "HIDE_CUT", game);
	flags.eventFlag &= ~EventFlags.CONTROL;
	runGUIScript("MessageWindow", "UpdateControlStatus");
	return true;
}

/**
 * Interface::HandleEvents (Interface.cpp:716–806) — the EventFlag dispatch over
 * the canonical flag store. Order and early returns are the law: SELECTION,
 * UPDATEANIM, PORTRAIT (only when PORTWIN exists), ACTION (only when ACTWIN
 * exists), then CONTROL — toggled **before** the flag is cleared, MessageWindow
 * update, and HandleEvents returns (Interface.cpp:746–755). Each later slice runs one GUI
 * script and returns; RESETTARGET/TARGETMODE need a game control (Interface.cpp:790–801).
 * @param {{ runGUI?: ((m: string, f: string, svc?: unknown) => void)|null,
 *   getWindow?: ((idx: number, name: string) => object|null)|null,
 *   game?: object|null, gameControl?: object|null,
 *   cursorFeedback?: ((configValue: number) => void)|null }} seams
 */
export function handleEvents(seams = {}) {
	const { runGUI, getWindow, game, gameControl } = seams;
	if (eventFlagValue & EventFlags.SELECTION) {
		eventFlagValue &= ~EventFlags.SELECTION; // Interface.cpp:718–721
		runGUI?.("GUICommonWindows", "SelectionChanged", false);
	}
	if (eventFlagValue & EventFlags.UPDATEANIM) {
		eventFlagValue &= ~EventFlags.UPDATEANIM; // Interface.cpp:723–726
		runGUI?.("GUICommonWindows", "UpdateAnimation", false);
	}
	if (eventFlagValue & EventFlags.PORTRAIT) {
		eventFlagValue &= ~EventFlags.PORTRAIT; // Interface.cpp:728–735
		if (getWindow?.(0, "PORTWIN")) runGUI?.("PortraitWindow", "UpdatePortraitWindow", true);
	}
	if (eventFlagValue & EventFlags.ACTION) {
		eventFlagValue &= ~EventFlags.ACTION; // Interface.cpp:737–744
		if (getWindow?.(0, "ACTWIN")) runGUI?.("ActionsWindow", "UpdateActionsWindow");
	}
	if (eventFlagValue & EventFlags.CONTROL) {
		// handle before clearing, otherwise we do this every frame (Interface.cpp:746–755)
		toggleViewsVisible(!(game?.controlStatus & ControlStatus.HIDEGUI), "HIDE_CUT", game);
		eventFlagValue &= ~EventFlags.CONTROL;
		runGUI?.("MessageWindow", "UpdateControlStatus");
		return;
	}
	if (eventFlagValue & EventFlags.SHOWMAP) {
		eventFlagValue &= ~EventFlags.SHOWMAP; // Interface.cpp:757–760
		runGUI?.("GUIMA", "ShowMap");
		return;
	}
	if (eventFlagValue & EventFlags.SEQUENCER) {
		eventFlagValue &= ~EventFlags.SEQUENCER; // Interface.cpp:762–765
		runGUI?.("GUIMG", "OpenSequencerWindow");
		return;
	}
	if (eventFlagValue & EventFlags.IDENTIFY) {
		eventFlagValue &= ~EventFlags.IDENTIFY; // Interface.cpp:767–771 (upstream FIXME: unimplemented body)
		runGUI?.("GUICommonWindows", "OpenIdentifyWindow");
		return;
	}
	if (eventFlagValue & EventFlags.OPENSTORE) {
		eventFlagValue &= ~EventFlags.OPENSTORE; // Interface.cpp:773–776
		runGUI?.("GUISTORE", "OpenStoreWindow");
		return;
	}
	if (eventFlagValue & EventFlags.EXPANSION) {
		eventFlagValue &= ~EventFlags.EXPANSION; // Interface.cpp:778–781
		runGUI?.("Game", "GameExpansion", false);
		return;
	}
	if (eventFlagValue & EventFlags.CREATEMAZE) {
		eventFlagValue &= ~EventFlags.CREATEMAZE; // Interface.cpp:783–786
		runGUI?.("Maze", "CreateMaze", false);
		return;
	}
	if (eventFlagValue & EventFlags.RESETTARGET && gameControl) {
		eventFlagValue &= ~EventFlags.RESETTARGET; // Interface.cpp:788–793
		eventFlagValue |= EventFlags.TARGETMODE;
		gameControl.resetTargetMode?.();
		return;
	}
	if (eventFlagValue & EventFlags.TARGETMODE && gameControl) {
		eventFlagValue &= ~EventFlags.TARGETMODE; // Interface.cpp:795–799
		gameControl.updateTargetMode?.();
		return;
	}
	if (eventFlagValue & EventFlags.TEXTSCREEN) {
		eventFlagValue &= ~EventFlags.TEXTSCREEN; // Interface.cpp:802–805
		// Interface.cpp:803 — `winmgr->SetCursorFeedback(config.MouseFeedback)`.
		// config.MouseFeedback defaults to 0 = MOUSE_ALL (WindowManager.h:39), so an
		// unset config must NOT fall back to MOUSE_NONE (3), which hid the cursor.
		seams.cursorFeedback?.(getConfig()?.MouseFeedback ?? CursorFeedback.MOUSE_ALL);
		runGUI?.("TextScreen", "StartTextScreen");
		return;
	}
}

// --- Timers: Interface::SetTimer + the MainLoop timer deque ------------------
// Interface.h:348 keeps `std::deque<Timer> timers`; SetTimer (Interface.cpp:4230–4234)
// appends one and returns it, and the Main loop (Interface.cpp:1031–1040) updates
// every running timer once per frame, erasing the invalidated ones. The tick time
// is passed in explicitly (platform time belongs to the host, like core/Timer.js).

/** @type {Timer[]} */
const timers = [];

/** The one clock GemRB's GetMilliseconds stands for (Interface.h): timers compute
 * their fire date from it and MainLoop sweeps them with it, so both ends must
 * share it. boot installs the host clock here; the default is Date.now. */
let timerClock = () => Date.now();

/** Install the clock the timer deque uses (port DI seam for GetMilliseconds). */
export function setTimerClock(fn) {
	timerClock = fn ?? (() => Date.now());
	// Animation::NextFrame reads the same service (Animation.cpp:64,89), so the one
	// host clock reaches the animation clock too — otherwise each Animation opened a
	// second `Date.now()` clock (wave-7 F13).
	setAnimationClock(timerClock);
}

/** Interface::SetTimer (Interface.cpp:4230–4234) — repeats: -1 forever (the
 * default, used by Control's action timer), >0 counts down, 0 fires once. */
export function setTimer(handler, interval, repeats = -1) {
	const timer = new Timer(interval, handler, repeats, timerClock);
	timers.push(timer);
	return timer;
}

/** Debug seam: the live count of the Interface::SetTimer deque. */
export function timerCount() {
	return timers.length;
}

/** The timer sweep at the top of Interface::MainLoop's frame (Interface.cpp:1031–1040). */
export function updateTimers(time = Date.now()) {
	for (let i = 0; i < timers.length; ) {
		if (timers[i].isRunning()) {
			timers[i].update(time);
			++i;
		} else {
			timers.splice(i, 1);
		}
	}
}

/**
 * One frame of Interface::Main's loop (Interface.cpp:1031–1080). The host owns the
 * `do { … } while (SwapBuffers) && !(QuitFlag & QF_KILL)` shell and calls this
 * each frame: timer sweep → drain HandleFlags while quitting is pending →
 * HandleEvents + HandleGUIBehaviour when a game control exists → tick-gated
 * GameLoop + GlobalColorCycle.AdvanceTime → DrawWindows (+ FPS HUD when
 * config.DrawFPS). `fpsState` carries Main's frame counters.
 * @param {{ getMilliseconds?: () => number, gameControl?: object|null,
 *   flagsSeams?: object, guiSeams?: object, gameLoopSeams?: object,
 *   drawWindows?: Function|null, drawFPS?: Function|null,
 *   fpsState?: { frame: number, timebase: number, frames: number, text: string }|null,
 *   time?: { ticksPerSec: number }|null,
 *   frameClock?: { now?: number }} opts — Main's own `time` variable across frames
 * @returns {boolean} whether the game state updated this frame
 */
export function mainLoopFrame(opts = {}) {
	// Interface::Main keeps `time` across iterations: it is seeded once at :1025 and only
	// refreshed at :1054, AFTER the timer sweep. So the sweep (:1032–1039) runs on the
	// sample taken at the end of the previous frame — not on a fresh one (r1740, S1-18).
	const clock = opts.frameClock ?? {};
	// MOVIE-4: PlayMovie blocks this loop upstream until the film has ended (Interface.cpp:2233). Here a film plays
	// asynchronously, so the loop stands still instead. Else a script asks for its next film during the first and loses it.
	if (opts.moviePending?.()) {
		clock.now = opts.getMilliseconds?.() ?? Date.now();
		return false;
	}
	const previous = clock.now ?? opts.getMilliseconds?.() ?? Date.now(); // :1025 seed
	if (!suspendedLoad) updateTimers(previous); // :1030–1040

	// BO-6: upstream's loop blocks on the synchronous load call in HandleFlags (Interface.cpp:847); only the
	// load screen's LoadProgress draws. While the port's async load is in flight, the frame
	// draws windows and does nothing else; the HandleFlags pass resumes once it settles.
	if (isLoadPending()) {
		opts.drawWindows?.();
		return false;
	}

	// don't change scripts when quitting is pending (:1041–1044); a pass that started an
	// async load stops early (BO-6), so the loop also stops while it is pending.
	// Rule-21 bound (UE-LOOP-1, r2186): upstream's `while` has none and relies on each
	// HandleFlags pass clearing what it handled. A pass that changes neither flag would spin
	// forever and freeze the host without a word, so the port stops after such a pass, logs
	// it, and leaves the flags for the next frame. A pass that makes progress loops on as
	// upstream does. A page of the character creation with nothing to choose asks for the next script while it
	// loads: the flag looks the same, but a step was made. A script that comes round again ends the frame.
	const scripts = new Set();
	while ((suspendedLoad || quitFlag) && quitFlag !== QuitFlags.KILL && !isLoadPending()) {
		const before = quitFlag;
		const beforeLoad = suspendedLoad;
		if (before & QuitFlags.CHANGESCRIPT) scripts.add(nextScript);
		handleFlags(opts.flagsSeams ?? {});
		const another = quitFlag & QuitFlags.CHANGESCRIPT && !scripts.has(nextScript);
		if (quitFlag === before && suspendedLoad === beforeLoad && !isLoadPending() && !another) {
			Log(
				LogLevel.ERROR,
				"Core",
				"Main: HandleFlags cleared nothing (QuitFlag {}); retrying next frame",
				quitFlag,
			);
			break;
		}
	}
	if (isLoadPending()) {
		opts.drawWindows?.();
		return false;
	}

	if (opts.gameControl) {
		// event flags are processed only when there is a game (:1046–1052)
		if (eventFlagValue) opts.handleEvents?.();
		handleGUIBehaviour(opts.gameControl, opts.guiSeams ?? {});
	}

	const time = opts.getMilliseconds?.() ?? Date.now(); // :1054
	clock.now = time; // Main's `time` for the next iteration
	const ticksPerSec = opts.time?.ticksPerSec ?? 15; // Time.ticksPerSec (Core.js:203)
	const oneTick = Math.trunc(1000 / ticksPerSec); // :1056
	const doGameStateUpdate = time - (opts.lastGameUpdate ?? 0) >= oneTick;
	if (doGameStateUpdate) {
		gameLoop(opts.gameLoopSeams ?? {}); // :1058
		globalColorCycle.advanceTime?.(time); // :1061 — animations sync with the game
		opts.lastGameUpdate = time; // :1062 lastGameUpdate = time
		// `lastGameUpdate = time` is Main's OWN sample (:1054) — the one that decided this
		// tick. A driver that re-read the clock after the frame instead (the old boot loops
		// did) measures the next gate from a later instant, so a tick can slide by a frame
		// whenever the second sample crosses a boundary. `frameClock` is the driver's shared
		// frame state; writing it here is the faithful hand-off (wave-14 S2-05).
		if (opts.frameClock) opts.frameClock.lastGameUpdate = time;
	}

	opts.drawWindows?.(); // :1066 winmgr->DrawWindows()
	if (opts.fpsState && opts.drawFPS) {
		opts.fpsState.frame++; // :1066–1074 DrawFPS block
		if (time - opts.fpsState.timebase > 1000) {
			opts.fpsState.frames = (opts.fpsState.frame * 1000.0) / (time - opts.fpsState.timebase);
			opts.fpsState.timebase = time;
			opts.fpsState.frame = 0;
			opts.fpsState.text = `${opts.fpsState.frames.toFixed(3)} fps`;
		}
		opts.drawFPS(opts.fpsState.text);
	}
	return doGameStateUpdate;
}

/** Interface::WriteCharacter (Interface.cpp:3778–3809) — export an actor to a
 * .chr file (and the .bio string) in the game or user-profile characters dir.
 * GemRB's EE build writes only to the user profile dir (chrPaths[0]="" at
 * Interface.cpp:3787); on this host the profile dir is supplied by the host filesystem
 * adapter (`userProfilePath`, `writeFile`), otherwise the export fails loudly. */
export function writeCharacter(
	{ config, hasFeature, putActor, getString, userProfilePath = "", writeFile = null },
	name,
	actor,
) {
	if (!actor) {
		// upstream returns -1 silently; rule 12 names the failure
		Log(LogLevel.WARNING, "Core", "WriteCharacter: no actor");
		return -1;
	}
	if (!putActor) {
		Log(LogLevel.ERROR, "Core", "WriteCharacter: the ActorMgr importer is unavailable");
		return -1;
	}
	const chrPaths = [
		pathJoin(config.GamePath, config.GameCharactersPath),
		pathJoin(userProfilePath, config.GameProfile, config.GameCharactersPath),
	];
	if (hasFeature?.(GFFlags.HAS_EE_EFFECTS)) chrPaths[0] = "";
	let bytes;
	try {
		bytes = putActor(actor);
	} catch (error) {
		Log(LogLevel.WARNING, "Core", "Character cannot be serialized: {} ({})", name, error.message);
		return -1;
	}
	if (!bytes) {
		Log(LogLevel.WARNING, "Core", "Character serialization returned no data: {}", name);
		return -1;
	}
	let saved = false;
	let path = "";
	for (const chrPath of chrPaths) {
		if (!chrPath) continue;
		const write = writeFile ?? writeFileSync;
		if (!write(pathJoinExt(chrPath, name, typeExt(SClassID.IE_CHR_CLASS_ID)), bytes)) continue;
		saved = true;
		path = chrPath;
		break;
	}
	if (!saved) {
		Log(LogLevel.WARNING, "Core", "Character cannot be saved: {}", name);
		return -1;
	}
	// write the BIO string (Interface.cpp:3803–3808), never embedding the string reference
	if (!hasFeature?.(GFFlags.NO_BIOGRAPHY)) {
		const text = getString?.(actor.getVerbalConstant(Verbal.Bio), STRING_FLAGS.STRREFOFF) ?? "";
		const write = writeFile ?? writeFileSync;
		if (
			!write(
				// ResourceManager.cpp:61 via str.Create (Interface.cpp:3811): BIOGRAPHY_RES (PST) → .res (UE-RES-2)
				pathJoinExt(
					path,
					name,
					typeExt(SClassID.IE_BIO_CLASS_ID, Boolean(hasFeature?.(GFFlags.BIOGRAPHY_RES))),
				),
				mbStringFromString(text),
			)
		) {
			Log(LogLevel.WARNING, "Core", "WriteCharacter: biography could not be written: {}", name);
		}
	}
	return 0;
}

/**
 * ~Interface (Interface.cpp:676–699) — GemRB has one `core` per process and deletes it
 * before a new one is constructed, freeing every member. The port keeps those members as
 * module stores, so a second `bootEngine` in one process kept the previous boot's Game (and
 * its area, tiles, sprites and palettes) alive through `gameHolder`, `textCursorSource` and
 * friends until each store happened to be overwritten (r1708, found-issues row 114). This
 * returns every store to its constructed state; `bootEngine` calls it first, as `delete core`
 * precedes `new Interface`.
 */
export function destroyInterface() {
	// ~Interface (Interface.cpp:676–699) destroys the highest objects of the hierarchy first.
	// The cursor sprites live in two WindowManager statics (:678–679) which the destructor
	// clears so a reboot cannot draw the previous boot's cursor.
	WindowManager.CursorMouseUp = null;
	WindowManager.CursorMouseDown = null;
	// :691–692 — Spellbook::ReleaseMemory resets the static init latch "so globals can get
	// regenerated"; a reboot must re-read the game's book rules (IWD2Style/NUM_BOOK_TYPES).
	Spellbook.releaseMemory();
	// ~Interface deletes the AudioDriver, whose destructor (~SDLAudioBackend) closes the mixer
	// and shuts down ChannelManager's process statics; dropping the reference alone left the
	// next boot's ChannelManager.init refused (already initialized) on the old SDL.
	audioDriver?.destructor?.();
	globalScript = "BALDUR";
	worldMapNames = ["WORLDMAP", ""];
	worldMapInstance = null;
	pluginFlags = new Map();
	audioDriver = null;
	audioSettings = null;
	ambientManager = null;
	audioPlayback = null;
	strrefHandle = null;
	musicHolder = null;
	iniResdata = null;
	audioSpatialMonitor = null;
	musicLoop = null;
	partyIni = null;
	beastsIni = null;
	questsIni = null;
	gameHolder = null;
	itemTypeTableStore = null;
	varsStore.clear();
	tokensStore.clear();
	currentContainer = null;
	useContainer = false;
	projectileServer = null;
	guiScriptEngine = null;
	listsStore.clear();
	deathVarFormat = "SPRITE_IS_DEAD{}";
	currentStore = null;
	saveGameIterator = null;
	cutSceneRunner = null;
	slotTypesStore = [];
	getStringSeams = null;
	symbols.length = 0;
	updateScriptsValue = false;
	configInstance = null;
	fogRendererInstance = null;
	gameControlInstance = null;
	displaymsgInstance = null;
	windowManagerInstance = null;
	scrollCursorBam = "ScrollCursorBAM";
	iniConfig = "baldur.ini";
	textCursorResRef = "";
	spellCoreStore = null;
	setGameFeatures(new Set());
	musiclist.length = 0;
	loadedFonts.clear();
	textFontResRef = "";
	buttonFontResRef = "";
	movieFontResRef = "";
	cursors.length = 0;
	textCursorSource = null;
	groundCircleBam.fill(null);
	groundCircleScale.fill(0);
	for (const row of groundCircles) row.fill(null);
	// Interface.h:402–404 — the three palette stores, and Interface.h:360 `moviePlayer`, are
	// *members*: a fresh Interface starts empty. Without these a boot that never asked for a
	// palette kept the previous boot's rows, and a boot that ended mid-movie handed its dead
	// player to the next one (RB-R25-2/RB-R25-3, r2115).
	palettes16 = [];
	palettes32 = [];
	palettes256 = [];
	currentMoviePlayer = null;
	// Interface.h:368 — `int EventFlag = EF_CONTROL` is a *member initialiser*, so a new
	// Interface starts at EF_CONTROL. Boot 2 used to inherit boot 1's pending flags (a stale
	// EF_SELECTION made its first HandleEvents repaint the portraits and the action bar), the
	// one thing a re-boot did not re-initialise (RB-R25-1, r2115).
	eventFlagValue = EventFlags.CONTROL;
	itemDragDummy = null;
	quitFlag = QuitFlags.NORMAL;
	nextScript = "";
	gameToLoad = { save: null, versionOverride: GAMVersion.GemRB };
	suspendedLoad = null;
	tooltipFontResRef = "TooltipFont";
	tooltipBackgroundStore = null;
	timers.length = 0;
	setTimerClock(null);
	// PluginMgr::RunCleanup (PluginMgr.cpp:63–68), which upstream runs once at exit (GemRB.cpp:59).
	// The port re-boots in one realm, so the teardown is the analogue: importers keep module-level
	// caches (ITMImporter's lazy proftype rows capture the caller's `loadTable` closure, which
	// reaches the whole boot scope) and nothing released them — one boot's closure pinned every
	// later boot's graph, 68.7 MB heap + 124.9 MB ArrayBuffers measured on BG2:EE (CACHE28-1, r2118).
	PluginMgr.Get().runCleanup();
	// The four statics a boot installs through a seam and never removes: the label feature provider
	// (setWindowManager), the GUI dictionary (setGuiDictionary), ScriptEngine's scripting refs and
	// the PV​RZ page source. Upstream's equivalents are process statics destroyed with the Interface
	// (~Interface, Interface.cpp:676–699), so a teardown must clear them or boot 2 inherits boot 1's
	// WindowManager, Game and scheduler (CACHE28-4/5/7, r2118).
	setLabelFeatureProvider(null);
	setGuiDictionary(new Map());
	ScriptEngine.GUIDict.clear();
	setPvrzPageSource(null);
}

/**
 * Port addition (SHADOW-1). The Enhanced Editions draw every shadow half transparent and their
 * options have no "Translucent Shadows" switch (GUIOPT.py offers it to the classic games only),
 * so the 0 of GemRB's defaults.ini:20 left them solid black with no way to change it. Runs after
 * the INI values, which can only hold that same 0, and before `[vars]` of the config, which wins.
 */
export function applyEnhancedEditionDefaults(hasFeatureFn, dictionary) {
	if (hasFeatureFn(GFFlags.HAS_EE_EFFECTS)) dictionary.set("Translucent Shadows", 1);
}
