// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SaveGameIterator.cpp core/SaveGameIterator.h
// Purpose: SaveGameIterator implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { GEM_ERROR, GEM_OK } from "@gemrb-js/formats/core/errors.js";
import { strtosigned } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log, logData } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { GEM_STREAM_START, StreamError } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { FileStream } from "@gemrb-js/formats/core/Streams/FileStream.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import {
	DirectoryIterator,
	delTree,
	dirExists,
	fileExists,
	fileModificationTime,
	makeDirectories,
	makeDirectory,
	pathJoin,
	pathJoinExt,
	removeDirectory,
	renameDirectory,
} from "@gemrb-js/formats/core/System/VFS.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { BMPImporter } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";
import { BMPWriter } from "@gemrb-js/formats/plugins/BMPWriter/BMPWriter.js";
import { DirectoryImporter } from "@gemrb-js/formats/plugins/DirectoryImporter/DirectoryImporter.js";
import { HCStrings } from "../includes/strrefs.js";
import { FT, GUIColors } from "./DisplayMessage.js";
import { AF_DIALOG } from "./GameScript/ScriptFlags.js";
import { SaveGame } from "./SaveGame.js";

const disableRest = { name: "DisableRest", opcode: -1 };

/** SaveDir (SaveGameIterator.cpp:175–178) — the "SaveDir" token, "save" by default. */
function saveDir(tokens) {
	return tokens?.get?.("SaveDir") ?? "save";
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (value) => String(value).padStart(2, "0");

/** SaveGame date, fmt "{:%a %Od %b %T %EY}" (SaveGameIterator.cpp:113–126) — verified, unit-tested (r1849-savegame-slot-date.test.js). */
export function formatSaveDate(time) {
	const year = time.tm_year + 1900;
	return `${WEEKDAYS[time.tm_wday]} ${pad2(time.tm_mday)} ${MONTHS[time.tm_mon]} ${pad2(time.tm_hour)}:${pad2(time.tm_min)}:${pad2(time.tm_sec)} ${String(year).padStart(4, "0")}`;
}

/** ParseGameDate (SaveGameIterator.cpp:42–50,74–110), BG2 and BG2EE, plus the
 * BG1 BREAKABLE_WEAPONS branch (:56–73): GameTime -= 2100 and CHAPTER0 from the
 * last journal entry's chapter byte. */
export function parseGameDate(stream, { time, tokens, getString, getStringReference, hasFeature }) {
	if (!stream) return "";
	let seconds;
	try {
		const signature = stream.read(8);
		seconds = stream.readDwordSigned();
		if (
			signature === StreamError ||
			String.fromCharCode(...signature.subarray(0, 4)) !== "GAME" ||
			seconds === null
		)
			return "ERROR";
		// SaveGameIterator.cpp:56–73 — BG1 branch (BREAKABLE_WEAPONS = BG1)
		if (hasFeature?.("BREAKABLE_WEAPONS")) {
			seconds -= 2100;
			let chapter = 0;
			stream.seek(0x4c, GEM_STREAM_START);
			const journalCount = stream.readDword();
			if (journalCount) {
				const journalOffset = stream.readDword();
				// last 12-byte journal entry, skip text+time fields
				stream.seek(journalOffset + (journalCount - 1) * 12 + 8, GEM_STREAM_START);
				chapter = stream.readByte?.() ?? stream.read(1)?.[0] ?? 0;
			}
			tokens.set("CHAPTER0", String(chapter));
		}
	} finally {
		stream.close?.();
	}
	// SaveGameIterator.cpp:74 — `hour_sec` is `unsigned int` (Interface.h:109), so
	// `(int) GameTime / hour_sec` is an UNSIGNED division.
	const elapsedHours = Math.trunc((seconds >>> 0) / time.hour_sec);
	const days = Math.trunc(elapsedHours / 24);
	const hours = elapsedHours % 24;
	tokens.set("GAMEDAYS", String(days));
	tokens.set("HOUR", String(hours));
	const day = getStringReference(HCStrings.Day);
	const daysRef = getStringReference(HCStrings.Days);
	if (day === daysRef) return getString(ieStrRef.DATE2);
	const dayText = days ? getString(days === 1 ? day : daysRef) : "";
	if (!hours && dayText) return dayText;
	const hourText = getString(getStringReference(hours === 1 ? HCStrings.Hour : HCStrings.Hours));
	const and = dayText ? getString(ieStrRef.DATE1) : "";
	return and ? `${dayText} ${and} ${hourText}` : dayText + hourText;
}

/**
 * Port addition (SAVECHAPTER-1): the chapter a BG2 save was made in, from its own global variables (header
 * 0x38 offset, 0x3c count; 84 bytes each: a name of 32, the value at 0x28). null when it does not say.
 */
export function parseChapter(stream) {
	if (!stream) return null;
	try {
		if (stream.seek(0x38, GEM_STREAM_START) !== 0) return null;
		const offset = stream.readDword();
		const count = Math.min(stream.readDword(), Math.floor(stream.size / 84)); // no more than fit
		for (let i = 0; i < count; i++) {
			stream.seek(offset + i * 84, GEM_STREAM_START);
			const name = stream.read(32);
			if (name === StreamError) {
				Log(LogLevel.WARNING, "SaveGameIterator", "the save ends inside its global variables");
				return null;
			}
			if (String.fromCharCode(...name.subarray(0, 8)).toUpperCase() !== "CHAPTER\0") continue;
			stream.seek(offset + i * 84 + 0x28, GEM_STREAM_START);
			return stream.readDword();
		}
		return null;
	} finally {
		stream.close?.();
	}
}

/** CanSave result codes (SaveGameIterator.cpp:453–554), named for the log only. */
const CAN_SAVE_REASONS = Object.freeze({
	1: "cutscene or store",
	2: "dialog",
	3: "combat",
	4: "area forbids saving",
	5: "party member not controllable",
	6: "party split across areas",
	7: "enemies nearby",
	8: "dialog action near the leader",
	9: "resting disabled",
	10: "active area-of-effect projectile",
});

/** CanSave (SaveGameIterator.cpp:453–554) — the body ends at `:553`'s `return 0`; `CreateSavePath` is `:556`. */
export function canSave({ gameControl, game, currentStore, displayMessage, actionFlags }) {
	const reject = (result, ref = HCStrings.CantSave) => {
		// Port addition (debugging aid): GemRB only shows the centered string.
		logData(
			LogLevel.WARNING,
			"SaveGameIterator",
			{
				result,
				reason: CAN_SAVE_REASONS[result] ?? "error",
				combatCounter: game?.combatCounter ?? 0,
				lastPartyAttack: game?.lastPartyAttack ?? null,
			},
			"Save refused ({}): {}",
			result,
			CAN_SAVE_REASONS[result] ?? "error",
		);
		displayMessage.displayMsgCentered(ref, FT.ANY, GUIColors.XPCHANGE);
		return result;
	};
	if (gameControl?.inCutSceneMode()) return reject(1);
	if (currentStore) return reject(1, HCStrings.CantSaveStore);
	if (!gameControl) return reject(GEM_ERROR);
	if (gameControl.inDialog()) return reject(2, HCStrings.CantSaveDialog);
	if (!game) return reject(GEM_ERROR);
	if (game.combatCounter) return reject(3, HCStrings.CantSaveCombat);

	const area = game.getCurrentArea();
	if (!area) return reject(GEM_ERROR);
	if (area.getNextTrap(0, 1).trap) return reject(10);
	if (area.isNoSave()) return reject(4);
	for (let i = game.getPartySize(true) - 1; i >= 0; i--) {
		const actor = game.getPC(i, true);
		if (!actor) continue;
		if (
			actor.getStat(IE.IE_STATE_ID) & (IE.STATE_NOSAVE | IE.STATE_MINDLESS) ||
			actor.getStat(IE.IE_CHECKFORBERSERK)
		)
			return reject(5, HCStrings.CantSaveNoCtrl);
		if (actor.getCurrentArea() !== area) return reject(6);
		if (area.anyEnemyNearPoint(actor.Pos, game)) return reject(7, HCStrings.CantSaveMonsters);
		const effect = actor.fxqueue.hasEffect(disableRest);
		if (effect && effect.Parameter2 !== 0) {
			Log(LogLevel.WARNING, "SaveGameIterator", "Save refused (9): {}", CAN_SAVE_REASONS[9]);
			displayMessage.displayStringRef(
				effect.Parameter1,
				displayMessage.getColor(GUIColors.XPCHANGE),
				STRING_FLAGS.SOUND,
			);
			return 9;
		}
	}

	const leader = game.getPC(0, true);
	// A host can call this before a party exists. GemRB's GUI assumes a leader.
	if (!leader) return reject(GEM_ERROR);
	const neighbours = area.getAllActorsInRadius(leader.Pos, GA.NO_DEAD | GA.NO_UNSCHEDULED, 15);
	for (const neighbour of neighbours) {
		const action = neighbour.getCurrentAction();
		// Action metadata is held by the runtime table (GameScript.js), indexed by action ID.
		if (action && actionFlags?.[action.actionID] & AF_DIALOG)
			return reject(8, HCStrings.CantSaveDialog2);
	}
	return GEM_OK;
}

export class SaveGameIterator {
	#savePathWarned = false;

	constructor(services) {
		this.services = services;
		this.saveSlots = [];
	}

	/**
	 * The save root every slot path hangs from (SaveGameIterator.cpp:267, 323, 345, 553, 674):
	 * `PathJoin(core->config.SavePath, SaveDir())`. `SavePath` is a config path, computed by
	 * `CONFIG_PATH("SavePath", config.SavePath, config.GamePath)` (InterfaceConfig.cpp:296 /
	 * InterfaceConfig.js:267), and it reaches this class on the `savePath` service key — one
	 * seam, four callers, so the join cannot drift between them again (w19 S2-01).
	 *
	 * Rule 12: a bag without `savePath` used to fall through `?? ""` and write every slot under
	 * the host's root, which is only the right directory when `SavePath == GamePath` (the
	 * default). That is a silently ignored `Save Path=` setting, so the miss is logged — once per
	 * iterator, not once per slot, because a boot rescan would otherwise repeat it per save.
	 */
	#saveRoot() {
		const dir = saveDir(this.services.tokens);
		const { savePath } = this.services;
		if (savePath === undefined || savePath === null || savePath === "") {
			if (!this.#savePathWarned) {
				this.#savePathWarned = true;
				Log(
					LogLevel.WARNING,
					"SaveGameIterator",
					"No config SavePath supplied (services.savePath) — resolving save slots under the host root instead of the configured Save Path= (SaveGameIterator.cpp:267)",
				);
			}
			return pathJoin("", dir);
		}
		return pathJoin(savePath, dir);
	}

	/** RescanSaveGames (SaveGameIterator.cpp:262–299) — verified, unit-tested (save-writing.test.js). */
	#rescanSaveGames() {
		this.saveSlots = [];
		const root = this.#saveRoot(); // SaveGameIterator.cpp:267
		if (!dirExists(root) && !makeDirectories(root)) {
			Log(LogLevel.ERROR, "SaveGameIterator", "Unable to create save game directory '{}'", root);
			return false;
		}
		const entries = new DirectoryIterator(root);
		if (!entries.valid()) {
			// Port addition (rule 12): GemRB returns silently here (`VFS.h:190`'s operator bool is
			// "has entries"). An empty save directory is the normal state of a fresh install and of
			// a game whose last save was deleted, so it is not an error (SVLW56-5).
			Log(LogLevel.DEBUG, "SaveGameIterator", "The save game directory '{}' is empty", root);
			return false;
		}

		entries.setFlags(DirectoryIterator.Directories);
		const slots = new Set();
		for (; entries.valid(); entries.next()) {
			const slotname = entries.getName();
			if (isSaveGameSlot(root, slotname, this.services)) slots.add(slotname);
		}
		for (const slotname of [...slots].sort()) {
			const save = this.#buildSaveGame({
				path: pathJoin(root, slotname),
				slotname,
				name: saveSlotName(slotname),
				id: saveSlotId(slotname),
			});
			if (save) this.saveSlots.push(save);
		}
		return true;
	}

	/** GetSaveGames (SaveGameIterator.cpp:301–306) — verified, unit-tested (save-writing.test.js). */
	getSaveGames() {
		this.#rescanSaveGames();
		return this.saveSlots;
	}

	/** GetSaveGame (SaveGameIterator.cpp:308–318) — match the displayed name exactly. */
	getSaveGame(name) {
		return this.getSaveGames().find((save) => save.getName() === name) ?? null;
	}

	/** CreateSaveGame(int, ...) (SaveGameIterator.cpp:578–630).
	 *
	 * Upstream reads the savegame.2da row first and has **no** index guard (`QueryField`
	 * returns "" out of range), runs the quick-save prune *before* `CanSave()` and then
	 * writes. The port had invented a numeric guard and pruned after `CanSave`, so a
	 * refused quicksave left the aging untouched (w10 WORLD-9). The order is now
	 * upstream's; the only port addition left is the `validSlotName` refusal, which is
	 * logged because upstream would happily build a save in a nameless directory
	 * (rule 12 — a nameless slot cannot be loaded again, so refusing is the safer port).
	 */
	createSaveGameAtIndex(index, preview, displaySuccess = true, multipleQuickSaves = false) {
		const table = this.services.loadTable?.("savegame");
		const slotname = table?.queryField(index, 0) ?? "";
		const quickSave = strtosigned(table?.queryField(index, 1) ?? "").val;
		if (multipleQuickSaves && !quickSave) {
			Log(
				LogLevel.ERROR,
				"SaveGameIterator",
				"Slot {} is not a quicksave (savegame.2da column 1 is 0)",
				index,
			);
			return GEM_ERROR;
		}
		// SaveGameIterator.cpp:589–595 — PruneQuickSave runs before CanSave
		if (multipleQuickSaves && !this.#pruneQuickSave(this.getSaveGames(), slotname)) {
			return this.#saveFailed();
		}
		const cannotSave = this.services.canSave?.() ?? GEM_OK;
		if (cannotSave) return cannotSave;
		if (!validSlotName(slotname)) {
			// port addition (see the doc comment): upstream installs a save with an empty name
			Log(LogLevel.ERROR, "SaveGameIterator", "No usable save name for slot {}", index);
			return GEM_ERROR;
		}

		const saves = this.getSaveGames();
		Log(LogLevel.MESSAGE, "SaveGameIterator", "Saving {} into slot {}", slotname, index);
		const feedback = displaySuccess && (quickSave ? HCStrings.QSaveSuccess : HCStrings.SaveSuccess);
		const previous = numberedSlot(saves, index);
		const overrideRunning = this.#replaceSave(previous);
		if (overrideRunning === GEM_ERROR) return GEM_ERROR;
		return this.#writeSlot(index, slotname, preview, overrideRunning, feedback);
	}

	/**
	 * PruneQuickSave (SaveGameIterator.cpp:342–382) — age the quick-save history by one.
	 *
	 * Upstream deletes the pruned slot (`DelTree` + `rmdir`) and then bare-`rename`s the
	 * rest, aborting the process on a rename error (`error(...)`). Two marked deviations,
	 * both rule-1 recording rather than invention for its own sake (w10 WORLD-10):
	 * - the pruned slot is moved to a hidden `.<slot>.pruned` backup and only deleted once
	 *   the new save is written, and every rename is reversed on failure, because a
	 *   half-pruned history is unrecoverable data loss and the port has no process abort;
	 * - upstream's shift loop reads `myslots[i]` with `i == size`, an out-of-bounds read on
	 *   its own vector, which cannot be reproduced (and would be a bug) in JS — the port
	 *   shifts the entries it actually has.
	 * Returns true when the history is settled, false when a rename failed.
	 */
	#pruneQuickSave(saves, slotname) {
		const history = saves
			.filter((save) => isQuickSaveSlot(slotname, save.getSlotName()) !== 0)
			.sort((a, b) => a.getSaveID() - b.getSaveID());
		if (!history.length) return true;
		const oldest = history.at(-1).getSaveID();
		if (oldest >= 0x7fffffff) return false;

		const root = this.#saveRoot(); // SaveGameIterator.cpp:345 (FormatQuickSavePath)
		const slotPath = (age) => pathJoin(root, slotDirName(age, slotname));
		const hole = getHole(oldest);
		const pruned = hole < history.length ? history.splice(hole, 1)[0] : null;
		const moves = history
			.toReversed()
			.map((save) => [save.getPath(), slotPath(save.getSaveID() + 1)]);
		let backup = null;
		if (pruned) {
			// Hold the pruned entry until the whole shift succeeded (the deviation noted
			// above): it is deleted at the end of this method, or moved back on failure.
			const prefix = pathJoin(root, `.${pruned.getSlotName()}.pruned`);
			backup = prefix;
			for (let suffix = 1; dirExists(backup) || fileExists(backup); suffix++)
				backup = `${prefix}.${suffix}`;
			moves.unshift([pruned.getPath(), backup]);
		}

		let complete = 0;
		let failed = true;
		try {
			for (const [from, to] of moves) {
				if (!renameDirectory(from, to)) {
					// SaveGameIterator.cpp:381 — upstream error() (FATAL); the port keeps
					// the save-failed path (no abort) and logs ERROR here (rule 12)
					Log(
						LogLevel.ERROR,
						"SaveGameIterator",
						"Rename error when pruning quicksaves: {} -> {}",
						from,
						to,
					);
					return false;
				}
				complete++;
			}
			// PruneQuickSave only ages the history; the caller writes the new slot after
			// CanSave(), exactly like SaveGameIterator.cpp:589–595 (w10 WORLD-9).
			failed = false;
			return true;
		} finally {
			if (!failed) {
				if (backup) deleteSavePath(backup);
			} else {
				while (complete > 0) {
					const [from, to] = moves[--complete];
					renameDirectory(to, from);
				}
			}
		}
	}

	/**
	 * CreateSaveGame for a named slot (SaveGameIterator.cpp:632–703). An existing save
	 * is replaced in its index; otherwise the next free index after the savegame.2da
	 * rows and every existing slot is used. Services: canSave, doSaveGame,
	 * displayMsgCentered, loadTable, saveGameAREExtractor.
	 *
	 * Upstream's only refusal is an empty `StringView` (`:634–636`); the `validSlotName`
	 * guard is the port's (a `\`, `/` or control character cannot be a slot folder, and
	 * the GUI has already replaced `/` with `|` — GUISAVE.py:180, `GUISAVE.js:312`), so it
	 * logs the reason like its `createSaveGameAtIndex` twin (`:296–299`) instead of
	 * returning bare (rule 12 — SAVE-1, 2026-12-14). The return value stays GemRB's
	 * `GEM_ERROR`.
	 */
	createSaveGame(save, slotname, preview, force = false, displaySuccess = true) {
		const services = this.services;
		const refusal = slotNameRefusal(slotname);
		if (refusal) {
			Log(LogLevel.ERROR, "SaveGameIterator", "No usable save name '{}': {}", slotname, refusal);
			return GEM_ERROR;
		}
		const cannotSave = services.canSave?.() ?? 0;
		if (cannotSave && !force) return cannotSave;

		let index;
		let overrideRunning = false;
		if (save) {
			index = save.getSaveID();
			Log(
				LogLevel.MESSAGE,
				"SaveGameIterator",
				"Saving '{}' over '{}' ({})",
				slotname,
				save.getName(),
				save.getPath(),
			);
			overrideRunning = this.#replaceSave(save);
			if (overrideRunning === GEM_ERROR) return GEM_ERROR;
		} else {
			// leave space for autosaves (savegame.2da holds the hardcoded slot names)
			index = 7;
			const tab = services.loadTable?.("savegame", true);
			if (tab) index = tab.getRowCount() + 1;
			for (const save2 of this.getSaveGames()) {
				if (save2.getSaveID() >= index) index = save2.getSaveID() + 1;
			}
			// normal and expansion saves could share a name; skip taken folders
			const basePath = this.#saveRoot(); // SaveGameIterator.cpp:679
			let path = basePath;
			if (!makeDirectory(basePath)) {
				Log(
					LogLevel.ERROR,
					"SaveGameIterator",
					"Unable to create base save game directory '{}'",
					basePath,
				); // SaveGameIterator.cpp:682
				return GEM_ERROR;
			}
			index--;
			while (dirExists(path)) {
				index++;
				path = pathJoin(basePath, slotDirName(index, slotname));
			}
			Log(LogLevel.MESSAGE, "SaveGameIterator", "Saving '{}' into new slot {}", slotname, index);
		}

		return this.#writeSlot(
			index,
			slotname,
			preview,
			overrideRunning,
			displaySuccess && HCStrings.SaveSuccess,
		);
	}

	#replaceSave(save) {
		if (!save) return false;
		const extractor = this.services.saveGameAREExtractor;
		const overrideRunning = extractor?.isRunningSaveGame(save) ?? false;
		if (overrideRunning && extractor.createCacheBlob() === GEM_ERROR) {
			Log(LogLevel.ERROR, "SaveGameIterator", "Could not keep the running save's areas");
			return GEM_ERROR;
		}
		if (!this.deleteSaveGame(save)) {
			Log(LogLevel.ERROR, "SaveGameIterator", "Could not remove the old slot '{}'", save.getPath());
			return GEM_ERROR;
		}
		return overrideRunning;
	}

	#writeSlot(index, slotname, preview, overrideRunning, feedback) {
		const path = this.createSavePath(index, slotname);
		if (path === null || !this.services.doSaveGame?.(path, overrideRunning, preview)) {
			Log(LogLevel.ERROR, "SaveGameIterator", "Saving '{}' failed", slotname);
			return this.#saveFailed();
		}
		Log(LogLevel.MESSAGE, "SaveGameIterator", "Saved '{}' to {}", slotname, path);
		if (feedback) this.services.displayMsgCentered?.(feedback);
		return GEM_OK;
	}

	#saveFailed() {
		// rule 12: exempt — every caller names the slot and the reason before falling through
		// to here (`Saving '{}' failed`, `CreateSavePath`'s directory failure), so this is the
		// user-facing tail of a failure that is already on the console, not a silent one.
		this.services.displayMsgCentered?.(HCStrings.CantSave);
		return GEM_ERROR;
	}

	/** CreateSavePath (SaveGameIterator.cpp:556–575) — a fresh, empty slot folder. */
	createSavePath(index, slotname) {
		let path = this.#saveRoot(); // SaveGameIterator.cpp:558
		if (!makeDirectory(path)) {
			Log(LogLevel.ERROR, "SaveGameIterator", "Unable to create save game directory '{}'", path); // SaveGameIterator.cpp:562
			return null;
		}
		path = pathJoin(path, slotDirName(index, slotname));
		// this is required in case the old slot wasn't recognised but still there
		delTree(path, false);
		if (makeDirectory(path)) return path;
		Log(LogLevel.ERROR, "SaveGameIterator", "Unable to create save game directory '{}'", path); // SaveGameIterator.cpp:572
		return null;
	}

	/** DeleteSaveGame (SaveGameIterator.cpp:711–719). */
	deleteSaveGame(game) {
		if (!game) return false;
		const deleted = deleteSavePath(game.getPath());
		Log(
			deleted ? LogLevel.MESSAGE : LogLevel.ERROR,
			"SaveGameIterator",
			deleted ? "Deleted save '{}'" : "Could not delete save '{}'",
			game.getPath(),
		);
		return deleted;
	}

	/** BuildSaveGame (SaveGameIterator.cpp:319–340) — verified, unit-tested (save-writing.test.js). */
	#buildSaveGame({ path, slotname, name, id }) {
		if (!dirExists(path)) {
			Log(LogLevel.ERROR, "SaveGameIterator", "Unable to open save slot '{}'", path);
			return null;
		}
		const entries = new DirectoryIterator(path);
		let portraits = 0;
		for (; entries.valid(); entries.next()) {
			if (entries.getName().toUpperCase().startsWith("PORTRT")) portraits++;
		}
		const resources = new ResourceManager();
		resources.addSource(path, name, () => new DirectoryImporter());
		const bitmaps = new Map();
		const manager = {
			getResourceStream: (ref, type) => resources.getResourceStream(ref, type, true),
			getResourceHolder(ref) {
				if (!bitmaps.has(ref)) {
					const stream = resources.getResourceStream(ref, SClassID.IE_BMP_CLASS_ID, true);
					const importer = new BMPImporter();
					let sprite = null;
					if (stream) {
						try {
							const bytes = stream.read(stream.size);
							if (bytes !== StreamError && importer.import({ name: stream.filename, bytes }))
								sprite = importer.getSprite2D();
						} finally {
							stream.close();
						}
					}
					bitmaps.set(ref, { getSprite2D: () => sprite });
				}
				return bitmaps.get(ref);
			},
		};
		const { prefix, worldMapName } = this.services;
		return new SaveGame(path, name, prefix, slotname, portraits, id, {
			manager,
			worldMapName,
			getSaveDate: (slotPath, resRef) => {
				const time = fileModificationTime(pathJoinExt(slotPath, resRef, "bmp"));
				return time ? formatSaveDate(time) : "n/a";
			},
			parseGameDate: (stream) => parseGameDate(stream, this.services),
			parseChapter,
		});
	}
}

/** IsSaveGameSlot (SaveGameIterator.cpp:214–260) — verified, unit-tested (r1849-savegame-slot-date.test.js)
 * (r1849-savegame-slot-date.test.js). Exported as a test seam (rule 8). */
export function isSaveGameSlot(root, slotname, services) {
	if (slotname.startsWith(".")) return false;
	const match = saveSlotMatch(slotname);
	if (!match) {
		Log(
			LogLevel.ERROR,
			"SaveGameIterator",
			"Invalid savegame directory '{}' in {}",
			slotname,
			root,
		);
		return false;
	}
	const path = pathJoin(root, slotname);
	if (!fileExists(pathJoinExt(path, services.prefix, "bmp"))) {
		Log(
			LogLevel.WARNING,
			"SaveGameIterator",
			"Ignoring slot {} because of no appropriate preview!",
			path,
		);
		return false;
	}
	if (services.enhancedEdition) return true;
	const firstWorldMap = services.worldMapName?.[0];
	if (!firstWorldMap || !fileExists(pathJoinExt(path, firstWorldMap, "wmp"))) {
		// Port addition (rule 12): upstream intentionally skips expansion-only slots silently.
		Log(
			LogLevel.DEBUG,
			"SaveGameIterator",
			"Ignoring slot {} because of no appropriate worldmap!",
			path,
		);
		return false;
	}
	const secondWorldMap = services.worldMapName?.[1];
	if (secondWorldMap && !fileExists(pathJoinExt(path, secondWorldMap, "wmp"))) {
		Log(
			LogLevel.WARNING,
			"SaveGameIterator",
			"Ignoring slot {} because of no appropriate second worldmap!",
			path,
		);
		return false;
	}
	return true;
}

function saveSlotMatch(slotname) {
	return /^[ \t\n\r\v\f]*([+-]?\d+)[ \t\n\r\v\f]*-[ \t\n\r\v\f]*([^\n\\/]+)/u.exec(slotname); // SaveGameIterator.h:16
}

function saveSlotName(slotname) {
	const bytes = new TextEncoder().encode(saveSlotMatch(slotname)[2]);
	return new TextDecoder().decode(bytes.subarray(0, 254)); // char savegameName[255]
}

function saveSlotId(slotname) {
	return Number(saveSlotMatch(slotname)[1]);
}

/** IsQuickSaveSlot (SaveGameIterator.cpp:197–209) — verified, unit-tested (r1849-savegame-slot-date.test.js)
 * (r1849-savegame-slot-date.test.js). Exported as a test seam (rule 8). */
export function isQuickSaveSlot(match, slotname) {
	const parsed = saveSlotMatch(slotname);
	if (!parsed || !sameSlotName(parsed[2], match)) return 0;
	return Number(parsed[1]);
}

const asciiLower = (value) => value.replace(/[A-Z]/g, (char) => char.toLowerCase());
const sameSlotName = (a, b) => asciiLower(a) === asciiLower(b); // strnicmp, C locale

function numberedSlot(saves, index) {
	// SaveGameIterator.cpp:597–609 — the FIRST slot with GetSaveID() == index is
	// deleted (`break` right after), no name-based preference.
	return saves.find((save) => save.getSaveID() === index) ?? null;
}

/** GetHole (SaveGameIterator.cpp:183–195) returns the first zero bit. */
function getHole(age) {
	let mask = 1;
	let hole = 0;
	while (age & mask) {
		mask <<= 1;
		hole++;
	}
	return hole;
}

function deleteSavePath(path) {
	delTree(path, false);
	return removeDirectory(path);
}

/**
 * Why a slot name cannot be a slot folder, in words (for the rule-12 log), or null
 * when the VFS can take it (SaveGameIterator.h:16 — the folder is `{:09d}-{slotname}`).
 * @param {unknown} name
 * @returns {string|null}
 */
function slotNameRefusal(name) {
	if (typeof name !== "string" || name.length === 0) return "the name is empty";
	const bad = /[/\\\p{Cc}]/u.exec(name);
	if (!bad) return null;
	const kind = /\p{Cc}/u.test(bad[0]) ? "control character" : "path separator";
	const code = (bad[0].codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
	return `it contains the ${kind} U+${code}`;
}

/** The VFS receives a single slot name (SaveGameIterator.h:16). */
function validSlotName(name) {
	return slotNameRefusal(name) === null;
}

/** The slot folder name, fmt "{:09d}-{}" (SaveGameIterator.cpp:561,688). */
function slotDirName(index, slotname) {
	return `${String(index).padStart(9, "0")}-${slotname}`;
}

/**
 * DoSaveGame (SaveGameIterator.cpp:387–448). The live-state writers are services:
 * swapoutArea (Interface::SwapoutArea), saveAllStores, writeWorldMap, compressSave,
 * writeGame — each returns true on failure, like the C++ int results.
 * @param {{ game: object, hasEEEffects?: boolean, cachePath?: string, gameNameResRef: string,
 *   swapoutArea: Function, saveAllStores: Function, writeWorldMap: Function,
 *   compressSave: Function, writeGame: Function }} services
 */
export function doSaveGame(path, overrideRunning, preview, services) {
	const { game } = services;
	// saving areas to cache currently in memory
	let mc = game.getLoadedMapCount();
	// Port addition: name the failing step in the log (GemRB returns silently).
	const failed = (step) => {
		Log(LogLevel.ERROR, "SaveGameIterator", "DoSaveGame failed at {} for {}", step, path);
		return false;
	};
	while (mc--) {
		const map = game.getMap(mc);
		if (services.swapoutArea(map)) return failed(`area ${map?.getScriptName?.() ?? mc}`);
	}
	services.saveAllStores();
	// the EEs keep the world map inside the SAV
	const wmpPath = services.hasEEEffects ? (services.cachePath ?? "") : path;
	if (services.writeWorldMap(wmpPath)) return failed("world map");
	// compress the cached .STO and .ARE files; no .CRE is saved in the cache
	if (services.compressSave(path, overrideRunning)) return failed("SAV archive");
	if (services.writeGame(path)) return failed("GAM");

	const im = new BMPWriter();
	for (let i = 0; i < game.getPartySize(false); i++) {
		const pc = game.getPC(i, false);
		// CopyPortrait(true) is the small portrait (:426–435). A game that ships none of them answers
		// nothing here — IWD:EE has `_L` and `_M` only — so the slot would carry no portrait and the
		// load screen would draw empty frames. The profile-driven fallback (IWDPORT-1, the same one
		// `partyPortrait` makes for the HUD) answers the large one instead, saved at its true size as
		// upstream asks (:437–440); a host without the seam keeps upstream's result exactly.
		const portrait = pc?.copyPortrait?.(true) ?? services.savePortraitFallback?.(pc) ?? null;
		if (portrait) {
			// the true portrait size is saved; the GUI scales it (SaveGameIterator.cpp:426–431)
			writeImage(im, pathJoinExt(path, `PORTRT${i}`, "bmp"), portrait);
		}
	}
	writeImage(im, pathJoinExt(path, services.gameNameResRef, "bmp"), preview);
	return true;
}

/**
 * FileStream::Create + ImageWriter::PutImage; closing flushes the file.
 *
 * The file is **created** even for a null sprite, and stays empty: upstream writes
 * `outfile.Create(...)` first and then `im->PutImage(&outfile, std::move(preview))`, which returns
 * before the header when the sprite is null (`SaveGameIterator.cpp:444–447`,
 * `BMPWriter/BMPWriter.cpp:17`). That empty `<GameName>.bmp` is load-bearing — `IsSaveGame` refuses
 * a slot with no preview file (`SaveGameIterator.cpp:236`), so skipping the create would hide the
 * save from the load screen. A save built headless has no driver screenshot, hence no bytes
 * (SAVEBMP-1); logged per rule 12 because upstream is silent about it.
 */
export function writeImage(writer, file, sprite) {
	const out = new FileStream();
	if (!out.create(file)) {
		Log(LogLevel.ERROR, "SaveGameIterator", "cannot create {}", file);
		return;
	}
	try {
		if (!sprite) {
			Log(
				LogLevel.WARNING,
				"SaveGameIterator",
				"no sprite for {}: an empty preview is written, as upstream's null PutImage leaves it",
				file,
			);
		}
		writer.putImage(out, sprite); // returns before the header for a null sprite (BMPWriter.cpp:17)
	} catch (err) {
		Log(LogLevel.ERROR, "SaveGameIterator", "cannot write {}: {}", file, err?.message ?? err);
	} finally {
		out.close();
	}
}
