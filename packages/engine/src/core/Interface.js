// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Interface.cpp core/Interface.h
// Purpose: Interface implementation for core engine behavior.
// Readiness: 39% (partial) / 36% (partial)
// Priority: wave 5; target packages/engine/src/core/GameData.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { IE_CURSOR } from "../includes/ie_cursors.js";
import { GA, IE } from "../includes/ie_stats.js";
import { SClassID } from "../includes/SClassID.js";
import { HCStrings } from "../includes/strrefs.js";
import { putArea } from "../plugins/AREImporter/AREImporter.js";
import {
	CachedDirectoryImporter,
	CachePathImporter,
	DirectoryImporter,
	StaticDirectoryImporter,
} from "../plugins/DirectoryImporter/DirectoryImporter.js";
import { putGame } from "../plugins/GAMImporter/GAMImporter.js";
import { KEYImporter } from "../plugins/KEYImporter/KEYImporter.js";
import { addToSaveGame, createArchive } from "../plugins/SAVImporter/SAVImporter.js";
import { putWorldMap } from "../plugins/WMPImporter/WMPImporter.js";
import { FT } from "./DisplayMessage.js";
import { FX_DURATION } from "./Effect.js";
import { GEM_ERROR, GEM_OK } from "./errors.js";
import { Control, INVALID_VALUE } from "./GUI/Control.js";
import {
	getGuiDictionary,
	getScriptingView,
	getViews,
	getWindow,
} from "./GUI/GUIScriptInterface.js";
import { DragOp, ViewFlags } from "./GUI/View.js";
import { CursorFeedback, WindowManager } from "./GUI/WindowManager.js";
import { BitOp, GFFlags, strtounsigned } from "./globals.js";
import { IE_INV_ITEM, Inventory, SLOT, SLOT_EFFECT, sanitizeItem } from "./Inventory.js";
import { IE_ITEM } from "./Item.js";
import { makeVariable, RESREF_SIZE, resRefEquals } from "./ie_types.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
import { LOG_LEVEL } from "./Logging/MainLogger.js";
import { Region } from "./Region.js";
import { RM_SILENT, RM_USE_EMPTY_SOURCE } from "./ResourceManager.js";
import { typeExt } from "./ResourceSource.js";
import { roll as coreRoll, RAND } from "./RNG.js";
import { Verbal } from "./Scriptable/Actor.js";
import { TRIGGER, TriggerEntry } from "./Scriptable/Scriptable.js";
import { StreamError } from "./Streams/DataStream.js";
import { CacheFileStream, CachePath, cacheDirectory } from "./Streams/FileCache.js";
import { FileStream } from "./Streams/FileStream.js";
import { STRING_FLAGS } from "./StringMgr.js";
import { stringToUpper } from "./Strings/String.js";
import { mbStringFromString } from "./Strings/StringConversion.js";
import { ExtFilter, OrPredicate } from "./System/FileFilters.js";
import {
	DirectoryIterator,
	dirExists,
	pathJoin,
	pathJoinExt,
	writeFileSync,
} from "./System/VFS.js";
import { Timer } from "./Timer.js";

// FeedbackType already has its canonical home in DisplayMessage.js; Interface.h:243–253 only
// declares the same bit values, so re-export them instead of maintaining a second table.
export { FT as FeedbackType };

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
// Interface.cpp:171–174
const IDT_FAILURE = 0;
const IDT_CRITRANGE = 1;
const IDT_CRITMULTI = 2;
const IDT_SKILLPENALTY = 3;

export class ItemTypeTable {
	/** @param itemtype itemtype.2da; @param itemdata itemdata.2da (optional, IWD2) */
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
		// itemtype data (Interface.cpp:2703–2727): armor failure, crit range, crit multiplier,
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

	/** GetArmorFailure (Interface.cpp:2869–2876). */
	getArmorFailure(itemtype) {
		return this.#typeData(itemtype, SLOT.ARMOUR, IDT_FAILURE, 0);
	}

	/** GetShieldFailure (Interface.cpp:2878–2885). */
	getShieldFailure(itemtype) {
		return this.#typeData(itemtype, SLOT.SHIELD, IDT_FAILURE, 0);
	}

	/** GetArmorPenalty (Interface.cpp:2887–2894). */
	getArmorPenalty(itemtype) {
		return this.#typeData(itemtype, SLOT.ARMOUR, IDT_SKILLPENALTY, 0);
	}

	/** GetShieldPenalty (Interface.cpp:2896–2903). */
	getShieldPenalty(itemtype) {
		return this.#typeData(itemtype, SLOT.SHIELD, IDT_SKILLPENALTY, 0);
	}

	/** GetCriticalMultiplier (Interface.cpp:2906–2913). */
	getCriticalMultiplier(itemtype) {
		return this.#typeData(itemtype, SLOT.WEAPON, IDT_CRITMULTI, 2);
	}

	/** GetCriticalRange (Interface.cpp:2915–2922). */
	getCriticalRange(itemtype) {
		return this.#typeData(itemtype, SLOT.WEAPON, IDT_CRITRANGE, 20);
	}

	#typeData(itemtype, slot, field, fallback) {
		if (!(itemtype < this.slotmatrix.length)) return fallback; // itemtype >= ItemTypes
		if (this.slotmatrix[itemtype] & slot) return this.itemtypedata[itemtype][field];
		return fallback;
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

/** RESOURCE_DIRECTORY (Interface.h:236–241). */
export const RESOURCE_DIRECTORY = Object.freeze({
	CHR_PORTRAITS: 0,
	CHR_SOUNDS: 1,
	CHR_EXPORTS: 2,
	CHR_SCRIPTS: 3,
});

/**
 * GetResourceDirectory (Interface.cpp:2267–2305). `profile` mirrors the user-profile
 * branch: the host has no OS profile dir (UserProfilePath() == "" upstream returns
 * the same way), so a profile listing is simply empty — rule 12 names it.
 */
export function getResourceDirectory({ config, gameData, hasFeature }, type, profile = false) {
	let resourcePath = "";
	let filter = null;
	switch (type) {
		case RESOURCE_DIRECTORY.CHR_PORTRAITS:
			resourcePath = config.GamePortraitsPath;
			filter = new ExtFilter("bmp");
			if (gameData?.isAvailable?.(SClassID.IE_PNG_CLASS_ID)) {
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
	const basePath = profile ? pathJoin("", config.GameProfile) : config.GamePath;
	if (profile) {
		Log(LogLevel.DEBUG, "Interface", "GetResourceDirectory: no user profile dir on this host");
	}
	const dirIt = new DirectoryIterator(pathJoin(basePath, resourcePath));
	dirIt.setFilterPredicate(filter);
	return dirIt;
}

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
 * FileStream::Create(folder, name, type) into a save folder, or into CachePath, which is
 * an in-memory directory in the port (FileCache.js). Returns a stream; close() commits.
 */
function createOutput(folder, name, ext) {
	if (folder === CachePath) {
		const path = pathJoinExt(CachePath, name, ext);
		for (const key of [...cacheDirectory.keys()])
			if (key.toLowerCase() === path.toLowerCase()) cacheDirectory.delete(key);
		return new CacheFileStream(path);
	}
	const str = new FileStream();
	return str.create(pathJoinExt(folder, name, ext)) ? str : null;
}

/**
 * WriteWorldMap (Interface.cpp:3847–3884) — the live world map as WorldMapName[0].wmp
 * (and WorldMapName[1].wmp when it is not single) in folder.
 * @param {{ worldmap: import("./WorldMap.js").WorldMapArray, worldMapName: string[], log?: Function }} services
 * @returns {number} 0 on success, -1 on failure
 */
export function writeWorldMap(folder, services) {
	const { worldmap, worldMapName } = services;
	if (!worldmap) return -1;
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
		if (!str) return -1;
		str.write(bytes);
		str.close();
	}
	return 0;
}

/** CompressSave (Interface.cpp:3895–3948) — unverified, mechanically translated. */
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
 *   saveGameAREExtractor?: import("./SaveGameAREExtractor.js").SaveGameAREExtractor,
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
			if (!saveGameAREExtractor || saveGameAREExtractor.copyRetainedAREs(str) === GEM_ERROR) {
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
					Log(LogLevel.ERROR, "Interface", "Failed to open save entry {}", file.name);
					return GEM_ERROR;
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
	services.log?.("WARNING", "Core", `${end - start} ms (compressing SAV file)`);
	return GEM_OK;
}

/**
 * SwapoutArea (Interface.cpp:3739–3770) — write the live area into CachePath, where the
 * resource search finds it before the game data; AF_NOSAVE areas (ambushes) are removed
 * from the cache instead. A failed write also removes it.
 * @param {import("./Map.js").AreaMap} map
 * @param {{ log?: Function } & object} [services] the ARE writer's services (see exportArea)
 * @returns {number} 0, as upstream
 */
export function swapoutArea(map, services = {}) {
	const path = pathJoinExt(CachePath, map.getScriptRef(), "are");
	const removeFromCache = () => {
		for (const key of [...cacheDirectory.keys()])
			if (key.toLowerCase() === path.toLowerCase()) cacheDirectory.delete(key);
	};
	// refuse to save ambush areas, for example
	if (map.isNoSave()) {
		services.log?.("DEBUG", "Core", `Not saving area ${map.getScriptName()}`);
		removeFromCache();
		return 0;
	}
	let bytes;
	try {
		bytes = putArea(map, services);
	} catch (error) {
		services.log?.("WARNING", "Core", `Area removed: ${map.getScriptName()} (${error.message})`);
		removeFromCache();
		return 0;
	}
	removeFromCache();
	const str = new CacheFileStream(pathJoinExt(CachePath, map.getScriptName(), "are"));
	str.write(bytes);
	str.close();
	return 0;
}

/**
 * WriteGame (Interface.cpp:3821–3845) — the live game as <GameNameResRef>.gam in folder.
 * @param {{ gameNameResRef: string, putActor: Function, log?: Function } & object} services
 *   the GAM writer's services (see exportGame)
 * @returns {number} 0 on success, -1 on failure
 */
export function writeGame(folder, game, services) {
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

/** SaveConfig (Interface.cpp:2384–2425) — unverified, mechanically translated. */
export function saveConfig({
	config,
	dictionary = getGuiDictionary(),
	defaults = null,
	fileStream = FileStream,
} = {}) {
	if (!config?.GamePath || !config?.SavePath || typeof dictionary?.get !== "function") {
		Log(LogLevel.ERROR, "Interface", "SaveConfig: paths or variable dictionary unavailable");
		return false;
	}
	// Preserve the upstream branch exactly: a pre-prefixed INIConfig leaves gemrbINI empty.
	const gemrbINI = iniConfig.startsWith("gem-") ? "" : `gem-${iniConfig}`;
	let iniPath = pathJoin(config.GamePath, gemrbINI);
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
		if (defaults?.tags) {
			let contents = "";
			for (const group of defaults.tags) {
				contents += `[${group.getName()}]\n`;
				for (const key of group.kvMap.keys()) {
					if (!dictionary.has?.(key)) {
						Log(LogLevel.ERROR, "Interface", "SaveConfig: variable {} missing", key);
						continue;
					}
					contents += `${key} = ${dictionary.get(key)}\n`;
				}
			}
			const bytes = mbStringFromString(contents);
			if (stream.write(bytes) !== bytes.length) {
				Log(LogLevel.ERROR, "Interface", "SaveConfig: failed writing {}", iniPath);
			}
		} else {
			Log(LogLevel.ERROR, "Interface", "Unable to open GemRB defaults for {}", iniPath);
		}
	} finally {
		stream.close();
	}
	return true;
}

// Interface::mousescrollspd (Interface.h:341) starts at 10; Main replaces it through
// SetMouseScrollSpeed before the first frame.
let mouseScrollSpeedValue = 10;

/** SetMouseScrollSpeed (Interface.cpp:3541–3544) — unverified, mechanically translated. */
export function setMouseScrollSpeed(speed) {
	mouseScrollSpeedValue = speed * 2;
}

/** GetMouseScrollSpeed (Interface.cpp:3546–3549) — unverified, mechanically translated. */
export function getMouseScrollSpeed() {
	return mouseScrollSpeedValue;
}

/**
 * Interface::Main's scroll-speed setup (Interface.cpp:996–1013) and
 * SetMouseScrollSpeed (Interface.cpp:3541–3544): the per-frame edge-scroll step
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
	return mouseScrollSpeedValue;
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

// Interface::MaximumAbility / INIConfig / TextCursorBam (Interface.h:308, :350, :695).
// The first two start at their header defaults; LoadGemRBINI replaces them below.
let maximumAbility = 0;
let iniConfig = "baldur.ini";
let textCursorResRef = "";

/**
 * The GFFlags half of LoadGemRBINI (Interface.cpp:1584–1591): every flag is set or cleared from
 * its `[resources]` key, defaulting to off. Also retains the scalar MaximumAbility, INIConfig and
 * TextCursorBAM values consumed by Interface's accessors. Returns the enabled GFFlags values.
 * Not ported here (other ini keys): fonts/cursors/tooltip resrefs, FistStat, StepTime,
 * GroundCircleBAM*, TextScreenSpeed, MaxFXOpcode.
 * @param {{ getKeyAsBool(tag: string, key: string, def: boolean): boolean,
 *   getKeyAsInt?: (tag: string, key: string, def: number) => number,
 *   getKeyAsString?: (tag: string, key: string, def?: string) => string }} ini
 * @returns {Set<number>}
 */
export function loadGemRBFeatures(ini) {
	const features = new Set();
	for (let flag = 0; flag < game_flags.length; flag++) {
		if (ini.getKeyAsBool("resources", game_flags[flag], false)) features.add(flag);
	}
	maximumAbility = ini.getKeyAsInt?.("resources", "MaximumAbility", 25) ?? 25;
	const configuredIni = ini.getKeyAsString?.("resources", "INIConfig");
	if (configuredIni) iniConfig = String(configuredIni);
	textCursorResRef = String(ini.getKeyAsString?.("resources", "TextCursorBAM", "") ?? "");
	return features;
}

/** GetMaximumAbility (Interface.cpp:3950–3953) — unverified, mechanically translated. */
export function getMaximumAbility() {
	return maximumAbility;
}

// Interface::musiclist (Interface.h:376), appended by ReadMusicTable in table order.
const musiclist = [];

/** ReadMusicTable (Interface.cpp:924–935) — unverified, mechanically translated. */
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

/** GetMusicPlaylist (Interface.cpp:981–985) — unverified, mechanically translated. */
export function getMusicPlaylist(songType) {
	const index = songType >>> 0;
	return index < musiclist.length ? musiclist[index] : "*";
}

/** DisableMusicPlaylist (Interface.cpp:987–992) — unverified, mechanically translated. */
export function disableMusicPlaylist(songType) {
	const index = songType >>> 0;
	if (index < musiclist.length) musiclist[index] = "*";
}

/** ReadSoundChannelsTable (Interface.cpp:957–978) — unverified, mechanically translated. */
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
	// TODO(unverified): AudioSettings.UpdateChannel has no concrete JS implementation; boot must inject it (Interface.cpp:975).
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

/** GetResRefFrom2DA (Interface.cpp:4108–4126) — unverified, mechanically translated. */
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
 * Interface.h `fonts` map (the member that GetFont reads, Interface.h:404): CHU font
 * ResRef -> preloaded Font. Upstream ResRef keys are case-insensitive; we store the
 * uppercased RESREF column value.
 */
const loadedFonts = new Map();

// Interface.cpp:1518/:1522 ASSIGN_RESREF(ButtonFontResRef, "ButtonFont") /
// ASSIGN_RESREF(TextFontResRef, "TextFont") — the [resources] ini keys the engine
// defaults to (the vendored unhardcoded config ships TextFont = FLOATTXT,
// ButtonFont = STONESML). bootEngine's Interface::Init equivalent sets them.
let textFontResRef = "";
let buttonFontResRef = "";

/**
 * Sets the engine default font ResRefs from the game ini. The two ASSIGN_RESREF lines
 * in Interface::Init (Interface.cpp:1518, :1522).
 */
export function setFontConfigResRefs({ textFont = "", buttonFont = "" } = {}) {
	textFontResRef = String(textFont).trim();
	buttonFontResRef = String(buttonFont).trim();
}

/**
 * Interface::GetFont (Interface.cpp:1665–1672) — the preloaded font for a CHU/GUIScript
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

/** Interface::GetTextFont (Interface.cpp:1674–1677) — TextArea/TextEdit/View default. */
export function getTextFont() {
	return getFont(textFontResRef);
}

/** Interface::GetButtonFont (Interface.cpp:1679–1682) — Button ctor default (Button.cpp:24). */
export function getButtonFont() {
	return getFont(buttonFontResRef);
}

/**
 * Interface::Cursors (Interface.h:374) — the cursor sprite table, indexed by the
 * IE_CURSOR_* values (ie_cursors.h). Filled by loadSprites.
 */
const cursors = [];

// Interface::gamedata is a core singleton upstream; the port keeps only the sprite lookup needed
// by the no-argument GetCursorSprite overload, installed with the other cursor resources.
let textCursorSource = null;

/**
 * Interface::LoadSprites (Interface.cpp:1192–1244), called from MainInit (:548) right
 * after the resources are up, before the GUI is built. It reads the cursor table from
 * the `MainCursorsImage` ResRef (:1515, assigned from the game ini) through upstream's
 * two paths (:1196–1217): a BAM factory gives one sprite per cycle at frame 0, and a
 * non-BAM cursor pack is read as `MainCursorsImage` + `NN` until the resources run out
 * — the original layout, where the odd index is the pressed image. Fewer than
 * IE_CURSOR_WAY cursors is fatal upstream (ThrowException :1219–1222); this port throws
 * too, and the caller decides whether a missing cursor table is survivable. The
 * standard pair is then handed to the WindowManager, which draws it whenever no window
 * overrides the cursor (WindowManager.cpp:514–517).
 * services: { cursorResref, bamFactory(resref) -> AnimationFactory|null,
 *             imageSprite(resref) -> Sprite2D|null }.
 * Deviation: the PST-only ground-circle block (:1226–1243, `GroundCircleBam` →
 * `GroundCircles[size][i]`, scaled by `GroundCircleScale`) is not ported — it is fed by
 * PST ini keys, no BG2 feature reads it, and the PST feature flags are inert here.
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
		// pressed cursor image (:1205–1217)
		while (cursors.length < 99) {
			const fileName = `${resref}${String(cursors.length).padStart(2, "0")}`;
			const sprite = services.imageSprite?.(fileName) ?? null;
			if (!sprite) break;
			cursors.push(sprite);
		}
	}

	// this is the last existing cursor type (:1219)
	if (cursors.length < IE_CURSOR.IE_CURSOR_WAY) {
		throw new Error(
			`Failed to load enough cursors (${cursors.length} < ${IE_CURSOR.IE_CURSOR_WAY}).`,
		);
	}
	WindowManager.CursorMouseUp = cursors[0];
	WindowManager.CursorMouseDown = cursors[1];
	return cursors.length;
}

// The existing numeric overload is the separate Cursors[index] table accessor (Interface.h:374).
/** GetCursorSprite (Interface.cpp:3611–3614) — unverified, mechanically translated. */
export function getCursorSprite(index) {
	if (index !== undefined) return cursors[index] ?? null;
	if (typeof textCursorSource !== "function") {
		Log(LogLevel.ERROR, "Interface", "GetCursorSprite: text cursor sprite source unavailable");
		return null;
	}
	return textCursorSource(textCursorResRef, 0, 0) ?? null;
}

/**
 * Interface::LoadFonts (Interface.cpp:1245–1285), called from MainInit at
 * Interface.cpp:549 (after palettes + defsound, before PreloadColors at :551). Reads
 * fonts.2da and for each row loads the FONT_NAME resource through a FontManager plugin
 * (BAM → BAMFontManager, TTF → TTFImporter), keying the resulting Font under the row's
 * RESREF — the name CHU controls and GUIScript hand to GetFont (GUIScript.cpp:2005,
 * :2015, :2069, :2563–2569). Both failures are fatal upstream: ThrowException for the
 * missing table (:1249), error() = FATAL + exit(1) for the unresolvable font
 * (Logging.h:37–43); this port throws instead of exiting (a host may have no exit).
 * services: { loadTable(ref) -> Table|null, resolveFont(fontName, { pxSize, style,
 * background, preferredType }) -> Font|null }.
 * Deviation: TTFImporter is unported; BAMFontManager (BAMFontManager.cpp:34–100) is the
 * only FontManager plugin we have. FLAGS&1 only picks a *preferredType* hint for
 * ResourceManager::GetResourceHolder (ResourceManager.h:48) — any plugin recognizing
 * the stream still loads it — so the classic/BG2EE tables (every FONT_NAME is a BAM)
 * resolve fully; a TTF-backed row (e.g. GemRB's demo/override/fonts.2da) needs the
 * plugin ported. pxSize/style are consumed by the TTF importer only, not BAM fonts
 * ("not available in BAM fonts", the comment at Interface.cpp:1272).
 */
export function loadFonts(services = {}) {
	Log(LOG_LEVEL.MESSAGE, "Core", "Loading Fonts...");
	const tab = services.loadTable?.("fonts") ?? null;
	if (!tab) {
		// Interface.cpp:1249 ThrowException("Cannot find fonts.2da.")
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
			services.resolveFont?.(fontName, { pxSize, style, background, preferredType }) ?? null;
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

// Summoned-creature allegiance modes (Interface.h:197–202).
export const EAM = Object.freeze({
	SOURCEALLY: 0,
	SOURCEENEMY: 1,
	ENEMY: 2,
	ALLY: 3,
	NEUTRAL: 4,
	DEFAULT: 5,
});

/**
 * Interface::SummonCreature (Interface.cpp:1691–1828). Creates up to 10 copies of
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
				Math.trunc((vvc.getSequenceDuration(svc.defaultTicksPerSec) * 9) / 10) +
				(game?.gameTime ?? 0);
			map.addVVCell(vvc);
			// set up the summon disable effect
			const newfx = svc.createEffect?.(
				{ name: "AvatarRemovalModifier", opcode: -1 },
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
 * ReadItem's tail (Interface.cpp:3229–3256): after the 20 raw bytes, resolve the expiry against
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
		itm.Usages[0] += svc.roll?.(1, itm.Usages[1], -1) ?? 0;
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
		hasFeature: services.hasFeature ?? (() => false),
	};
}

/** AUTOPAUSE (Interface.h:170–182) — the "Auto Pause State" bit numbers. */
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

/**
 * CanMoveItem (Interface.cpp:3632–3645): 0 when the slot item can't be moved, -1 for an ordinary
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
 * local (Scriptable.js:205).
 */
let itemDragDummy = null;
function getItemDragDummy() {
	itemDragDummy ??= new Control(new Region());
	return itemDragDummy;
}

/**
 * ItemDragOp (Interface.h:252–266, Interface.cpp:181–204): the item lifted onto the
 * cursor and its dragging icon, frame 1 of the inventory icon BAM, else frame 0.
 * Upstream derives it from `Control::ControlDragOp` over the static dummy control
 * (`: ControlDragOp(&dragDummy)`) whose GUI variable is "itembutton" (see the
 * destructor below), and carries the upstream TODO (Interface.h:252–257): "there is no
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
 * (Interface.cpp:3154–3155); the JS host projects it at the pointer instead (rule 5,
 * Window.cursor over services.getDraggedItem).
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
		// Interface.cpp:195–196 — "FIXME: this VarName is not consistent": the dummy
		// source control is bound to the GUI variable "itembutton", the only
		// variable-binding an interface drag ever carries.
		dummy.bindDictVariable("itembutton", INVALID_VALUE);
	}

	/** Source / Destination (Control.h:84–92). */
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

// Interface::DraggedItem (Interface.h:334, a std::unique_ptr): one item on the cursor
// for the whole core; clearing it runs ~ItemDragOp.
const draggedItems = new WeakMap();

/** GetDraggedItem (Interface.h:538). */
export function getDraggedItem(gameData) {
	return draggedItems.get(gameData) ?? null;
}

/**
 * ReleaseDraggedItem (Interface.cpp:3135–3139): `DraggedItem = nullptr` runs
 * ~ItemDragOp (the WIN_INV refocus above). The trailing
 * `GetGameWindow()->SetCursor(nullptr)` is the documented host deviation: the view
 * projects `getDraggedItem()?.cursor` at the pointer, so nothing has to be undone.
 */
export function releaseDraggedItem(gameData) {
	draggedItems.get(gameData)?.dispose();
	draggedItems.delete(gameData);
}

/** DragItem (Interface.cpp:3141–3156); the picture argument is unused upstream too. */
export function dragItem(item, gameData) {
	const draggedItem = getDraggedItem(gameData);
	// We should drop the dragged item and pick this up, we shouldn't have a valid
	// DraggedItem at this point. Anyway, if there is still a dragged item, it is
	// destroyed (Interface.cpp:3145–3148: the WARNING, then the owned CREItem and the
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
	draggedItems.set(gameData, new ItemDragOp(item, gameData));
}

/** ControlStatus (Interface.h:68–75) — the CS_* game window status bits.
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

/** EventFlags (Interface.h:154–167) — the lazy-update bitmask Interface::MainLoop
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

/** Quit flags (Interface.h:143–150). */
export const QuitFlags = Object.freeze({
	NORMAL: 0,
	QUITGAME: 1,
	EXITGAME: 2,
	CHANGESCRIPT: 4,
	LOADGAME: 8,
	ENTERGAME: 16,
	KILL: 32,
});

/** PauseState (Interface.h:230–234). */
export const PauseState = Object.freeze({
	Off: 0,
	On: 1,
	Toggle: 2,
});

// Interface::QuitFlag / nextScript (Interface.h:344, :365). boot's loop consumes these through
// the small accessors below; keeping them here preserves SetNextScript's atomic flag update.
let quitFlag = QuitFlags.NORMAL;
let nextScript = "";

/** Port seam for the Interface::QuitFlag field (Interface.h:365). */
export function getQuitFlag() {
	return quitFlag;
}

/** Port seam for the Interface::QuitFlag field (Interface.h:365). */
export function setQuitFlag(flags) {
	quitFlag = flags >>> 0;
}

/** Port seam for the Interface::nextScript field (Interface.h:344). */
export function getNextScript() {
	return nextScript;
}

/** The QF_CHANGESCRIPT half of HandleFlags (Interface.cpp:889–893). */
export function consumeNextScript() {
	if (!(quitFlag & QuitFlags.CHANGESCRIPT)) return null;
	quitFlag &= ~QuitFlags.CHANGESCRIPT;
	return nextScript;
}

/** SetNextScript (Interface.cpp:4238–4242) — unverified, mechanically translated. */
export function setNextScript(script) {
	nextScript = String(script);
	quitFlag |= QuitFlags.CHANGESCRIPT;
}

/** AskAndExit (Interface.cpp:1988–2007) — unverified, mechanically translated. */
export function askAndExit({
	dictionary = getGuiDictionary(),
	game = null,
	moviePlayer = null,
	setPause = null,
	runGUIScript = null,
} = {}) {
	if (typeof dictionary?.get !== "function" || typeof dictionary?.set !== "function") {
		Log(LogLevel.ERROR, "Interface", "AskAndExit: variable dictionary unavailable");
		return;
	}
	const askExit = dictionary.get("AskAndExit") ?? 0;
	if (typeof moviePlayer?.isPlaying === "function" && moviePlayer.isPlaying()) {
		if (typeof moviePlayer.stop !== "function") {
			Log(LogLevel.ERROR, "Interface", "AskAndExit: movie stop seam unavailable");
			return;
		}
		moviePlayer.stop();
	}
	if (game && !askExit) {
		if (typeof setPause !== "function" || typeof runGUIScript !== "function") {
			Log(LogLevel.ERROR, "Interface", "AskAndExit: pause or GUIScript seam unavailable");
			return;
		}
		setPause(PauseState.On);
		dictionary.set("AskAndExit", 1);
		runGUIScript("GUIOPT", "OpenQuitMsgWindow");
		Log(LogLevel.MESSAGE, "Info", "Press ctrl-c (or close the window) again to quit GemRB.");
	} else {
		quitFlag |= QuitFlags.EXITGAME;
	}
}

/** ApplyTooltipDelay (Interface.cpp:4259–4276) — unverified, mechanically translated. */
export function applyTooltipDelay(hasFeature, dictionary = getGuiDictionary()) {
	if (typeof hasFeature !== "function" || typeof dictionary?.get !== "function") {
		Log(LogLevel.ERROR, "Interface", "ApplyTooltipDelay: feature or dictionary seam unavailable");
		return;
	}
	const tooltipDelay = Number(dictionary.get("Tooltips") ?? 0);
	const delay = hasFeature(GFFlags.PST_STATE_FLAGS)
		? tooltipDelay >= 119
			? 0x7fffffff
			: tooltipDelay * 21
		: tooltipDelay >= 100
			? 0x7fffffff
			: tooltipDelay * 25;
	WindowManager.setTooltipDelay(delay);
}

/** PlayingMovie (Interface.cpp:4278–4282) — unverified, mechanically translated. */
export function playingMovie(moviePlayer) {
	if (!moviePlayer) return false;
	if (typeof moviePlayer.isPlaying !== "function") {
		Log(LogLevel.ERROR, "Interface", "PlayingMovie: movie state seam unavailable");
		return false;
	}
	return moviePlayer.isPlaying();
}

/** PlayMovie (Interface.cpp:2107–2248) — unverified, mechanically translated. */
export function playMovie(movieRef) {
	if (String(movieRef) === "*") {
		Log(LogLevel.DEBUG, "Interface", "PlayMovie: empty movie reference");
		return -1;
	}
	// TODO(unverified): movie overrides, subtitle tables, modal playback and audio shutdown need the boot movie/audio seams (Interface.cpp:2112–2246).
	Log(LogLevel.ERROR, "Interface", "PlayMovie {}: playback seam unavailable", movieRef);
	return -1;
}

/** WaitForDisc (Interface.cpp:4216–4230) — unverified, mechanically translated. */
export function waitForDisc(discNumber, path) {
	// TODO(unverified): the disc prompt and synchronous disc-polling loop need the GUIScript/video/CD-path seams (Interface.cpp:4218–4229).
	Log(
		LogLevel.ERROR,
		"Interface",
		"WaitForDisc {} {}: disc prompt seam unavailable",
		discNumber,
		path,
	);
}

/** IsConsoleWindowOpen (Interface.cpp:4284–4289) — unverified, mechanically translated. */
export function isConsoleWindowOpen() {
	const consoleWindow = getWindow(0, "WIN_CON");
	if (!consoleWindow) return false;
	if (typeof consoleWindow.hasFocus !== "function") {
		Log(LogLevel.ERROR, "Interface", "IsConsoleWindowOpen: window focus seam unavailable");
		return false;
	}
	return consoleWindow.hasFocus();
}

/** SetGroupViewFlags (Interface.cpp:1832–1837) — file-local inline upstream. */
function setGroupViewFlags(views, flags, op) {
	for (const view of views) view.setFlags(flags, op);
}

/** ToggleViewsVisible (Interface.cpp:1839–1847) — show/hide a scripting group;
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

/** ToggleViewsEnabled (Interface.cpp:1849–1853) — the Disabled sibling. */
export function toggleViewsEnabled(enabled, group) {
	setGroupViewFlags(getViews(group), ViewFlags.Disabled, enabled ? BitOp.NAND : BitOp.OR);
}

/** LoadInitialValues (Interface.cpp:1855–1885) — unverified, mechanically translated. */
export function loadInitialValues(name, map, { config } = {}) {
	if (!config?.GamePath) {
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
			if (!String(name).startsWith(record.slice(0, 6))) continue;
			const variable = stringToUpper(makeVariable(record.slice(8, 40)));
			map.set(variable, value);
		}
	} finally {
		stream.close();
	}
}

/** GetMessageLabel (Interface.cpp:3024–3027) — unverified, mechanically translated. */
export function getMessageLabel() {
	return getScriptingView("MsgSys", 1);
}

/** GetMessageTextArea (Interface.cpp:3029–3032) — unverified, mechanically translated. */
export function getMessageTextArea(which = 0) {
	return getScriptingView("MsgSys", which);
}

/** LoadProgress (Interface.cpp:3116–3133) — unverified, mechanically translated. */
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
	const progress = getScriptingView("LOAD_PROG", 0);
	if (progress) {
		progress.setValue(percent);
		if (percent === 100) progress.setDisabled(true);
	} else {
		Log(LogLevel.DEBUG, "Interface", "LoadProgress: LOAD_PROG control unavailable");
	}
	video.swapBuffers(0);
}

/** DisableGameControl (Interface.cpp:3625–3629) — unverified, mechanically translated. */
export function disableGameControl(disable, { gameControl = null, inCutSceneMode = false } = {}) {
	if (!gameControl || inCutSceneMode) {
		Log(LogLevel.DEBUG, "Interface", "DisableGameControl: no editable game control");
		return;
	}
	gameControl.setFlags(ViewFlags.IgnoreEvents, disable ? BitOp.OR : BitOp.NAND);
}

/** StupidityDetector (Interface.cpp:3084–3114) — unverified, mechanically translated. */
export function stupidityDetector(path, { protectedExtension } = {}) {
	if (typeof protectedExtension !== "function") {
		Log(LogLevel.ERROR, "Interface", "StupidityDetector {}: extension guard unavailable", path);
		return true;
	}
	const directory = new DirectoryIterator(path);
	directory.setFlags(DirectoryIterator.All, true);
	if (!directory.valid()) {
		Log(LogLevel.ERROR, "Interface", "StupidityDetector {}: cannot open", path);
		return true;
	}
	do {
		const name = directory.getName();
		if (directory.isDirectory()) {
			if (name === "." || name === "..") continue;
			Log(LogLevel.ERROR, "Interface", "StupidityDetector {}: contains directory {}", path, name);
			return true;
		}
		if (protectedExtension(name)) {
			Log(
				LogLevel.ERROR,
				"Interface",
				"StupidityDetector {}: contains protected file {}",
				path,
				name,
			);
			return true;
		}
	} while (directory.next().valid());
	return false;
}

/** The EF_CONTROL slice of Interface::HandleEvents (Interface.cpp:746–755) —
 * "handle this before clearing EF_CONTROL or we do this every frame". Upstream
 * reads the member Interface::EventFlag (Interface.h:186); our port keeps the
 * flag in boot.js's loop closure, so `flags` is a {get,set}-backed {eventFlag}.
 * Returns true when the flag was consumed (HandleEvents returns after it). */
export function consumeControlFlag(game, flags, runGUIScript) {
	if (!(flags.eventFlag & EventFlags.CONTROL)) return false;
	toggleViewsVisible(!(game.controlStatus & ControlStatus.HIDEGUI), "HIDE_CUT", game);
	flags.eventFlag &= ~EventFlags.CONTROL;
	runGUIScript("MessageWindow", "UpdateControlStatus");
	return true;
}

// --- Timers: Interface::SetTimer + the MainLoop timer deque ------------------
// Interface.h:346 keeps `std::deque<Timer> timers`; SetTimer (Interface.cpp:4232–4236)
// appends one and returns it, and the MainLoop (Interface.cpp:1030–1039) updates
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
}

/** Interface::SetTimer (Interface.cpp:4232–4236) — repeats: -1 forever (the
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

/** The timer sweep at the top of Interface::MainLoop's frame (Interface.cpp:1030–1039). */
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

/** Interface::WriteCharacter (Interface.cpp:3780–3811) — export an actor to a
 * .chr file (and the .bio string) in the game or user-profile characters dir.
 * GemRB's EE build writes only to the user profile dir (chrPaths[0]="" at
 * :3789); on this host the profile dir is supplied by the host filesystem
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
	let saved = false;
	let path = "";
	for (const chrPath of chrPaths) {
		if (!chrPath) continue;
		const bytes = putActor(actor);
		if (!bytes) continue;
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
	// write the BIO string (:3805–3810), never embedding the string reference
	if (!hasFeature?.(GFFlags.NO_BIOGRAPHY)) {
		const text = getString?.(actor.getVerbalConstant(Verbal.Bio), STRING_FLAGS.STRREFOFF) ?? "";
		const write = writeFile ?? writeFileSync;
		if (
			!write(
				pathJoinExt(path, name, typeExt(SClassID.IE_BIO_CLASS_ID, false)),
				mbStringFromString(text),
			)
		) {
			Log(LogLevel.WARNING, "Core", "WriteCharacter: biography could not be written: {}", name);
		}
	}
	return 0;
}
