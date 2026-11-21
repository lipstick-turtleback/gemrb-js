// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SaveGameIterator.cpp core/SaveGameIterator.h
// Purpose: SaveGameIterator implementation for core engine behavior.
// Readiness: 60% (partial) / seam
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { SClassID } from "../includes/SClassID.js";
import { HCStrings } from "../includes/strrefs.js";
import { BMPImporter } from "../plugins/BMPImporter/BMPImporter.js";
import { BMPWriter } from "../plugins/BMPWriter/BMPWriter.js";
import { DirectoryImporter } from "../plugins/DirectoryImporter/DirectoryImporter.js";
import { GEM_ERROR, GEM_OK } from "./errors.js";
import { ieStrRef } from "./ie_types.js";
import { ResourceManager } from "./ResourceManager.js";
import { SaveGame } from "./SaveGame.js";
import { StreamError } from "./Streams/DataStream.js";
import { FileStream } from "./Streams/FileStream.js";
import {
	DirectoryIterator,
	delTree,
	dirExists,
	fileExists,
	makeDirectory,
	pathJoin,
	pathJoinExt,
	removeDirectory,
} from "./System/VFS.js";

/** SaveDir (SaveGameIterator.cpp:175–178) — the "SaveDir" token, "save" by default. */
function saveDir(tokens) {
	return tokens?.get?.("SaveDir") ?? "save";
}

/** ParseGameDate (SaveGameIterator.cpp:42–50,74–110), BG2 and BG2EE. */
export function parseGameDate(stream, { time, tokens, getString, getStringReference }) {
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
	} finally {
		stream.close?.();
	}
	const elapsedHours = Math.trunc(seconds / time.hour_sec);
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

/** Read-only save discovery (SaveGameIterator.cpp:213–305,319–339). */
export class SaveGameIterator {
	constructor(services) {
		this.services = services;
	}

	getSaveGames() {
		const { prefix, worldMapName, enhancedEdition } = this.services;
		// GUICommon.py:723–729 selects "save" for BG2. A missing folder is empty
		// on the read-only mount, which cannot create it (SaveGameIterator.cpp:269–280).
		const root = pathJoin(this.services.savePath ?? "", saveDir(this.services.tokens));
		if (!dirExists(root)) return [];
		const entries = new DirectoryIterator(root);
		entries.setFlags(DirectoryIterator.Directories);
		const slots = [];
		for (; entries.valid(); entries.next()) {
			const slotname = entries.getName();
			const match = /^(\d+)\s*-\s*([^\r\n\\/]+)$/u.exec(slotname); // SaveGameIterator.h:16
			if (!match) continue;
			const path = pathJoin(root, slotname);
			if (!fileExists(pathJoinExt(path, prefix, "bmp"))) continue;
			if (
				!enhancedEdition &&
				!worldMapName.every((ref) => fileExists(pathJoinExt(path, ref, "wmp")))
			)
				continue;
			slots.push({ path, slotname, name: match[2], id: Number(match[1]) });
		}
		return slots
			.sort((a, b) => (a.slotname < b.slotname ? -1 : a.slotname > b.slotname ? 1 : 0))
			.map((slot) => this.#buildSaveGame(slot));
	}

	/**
	 * CreateSaveGame for a named slot (SaveGameIterator.cpp:627–698). An existing save
	 * is replaced in its index; otherwise the next free index after the savegame.2da
	 * rows and every existing slot is used. Services: canSave, doSaveGame,
	 * displayMsgCentered, loadTable, saveGameAREExtractor.
	 */
	createSaveGame(save, slotname, preview, force = false) {
		const services = this.services;
		if (!slotname) return GEM_ERROR;
		const cannotSave = services.canSave?.() ?? 0;
		if (cannotSave && !force) return cannotSave;

		let index;
		let overrideRunning = false;
		if (save) {
			index = save.getSaveID();
			const extractor = services.saveGameAREExtractor;
			if (extractor?.isRunningSaveGame(save)) {
				overrideRunning = true;
				if (extractor.createCacheBlob() === GEM_ERROR) return GEM_ERROR;
			}
			this.deleteSaveGame(save);
		} else {
			// leave space for autosaves (savegame.2da holds the hardcoded slot names)
			index = 7;
			const tab = services.loadTable?.("savegame", true);
			if (tab) index = tab.getRowCount() + 1;
			for (const save2 of this.getSaveGames()) {
				if (save2.getSaveID() >= index) index = save2.getSaveID() + 1;
			}
			// normal and expansion saves could share a name; skip taken folders
			const basePath = pathJoin(services.savePath ?? "", saveDir(services.tokens));
			let path = basePath;
			if (!makeDirectory(basePath)) return GEM_ERROR;
			index--;
			while (dirExists(path)) {
				index++;
				path = pathJoin(basePath, slotDirName(index, slotname));
			}
		}

		const path = this.createSavePath(index, slotname);
		if (path === null || !services.doSaveGame?.(path, overrideRunning, preview)) {
			services.displayMsgCentered?.(HCStrings.CantSave);
			return GEM_ERROR;
		}
		services.displayMsgCentered?.(HCStrings.SaveSuccess);
		return GEM_OK;
	}

	/** CreateSavePath (SaveGameIterator.cpp:547–566) — a fresh, empty slot folder. */
	createSavePath(index, slotname) {
		let path = pathJoin(this.services.savePath ?? "", saveDir(this.services.tokens));
		if (!makeDirectory(path)) return null;
		path = pathJoin(path, slotDirName(index, slotname));
		// this is required in case the old slot wasn't recognised but still there
		delTree(path, false);
		return makeDirectory(path) ? path : null;
	}

	/** DeleteSaveGame (SaveGameIterator.cpp:706–714). */
	deleteSaveGame(game) {
		if (!game) return;
		delTree(game.getPath(), false);
		removeDirectory(game.getPath());
	}

	#buildSaveGame({ path, slotname, name, id }) {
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
			parseGameDate: (stream) => parseGameDate(stream, this.services),
		});
	}
}

/** The slot folder name, fmt "{:09d}-{}" (SaveGameIterator.cpp:556,683). */
function slotDirName(index, slotname) {
	return `${String(index).padStart(9, "0")}-${slotname}`;
}

/**
 * DoSaveGame (SaveGameIterator.cpp:385–446). The live-state writers are services:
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
	while (mc--) {
		if (services.swapoutArea(game.getMap(mc))) return false;
	}
	services.saveAllStores();
	// the EEs keep the world map inside the SAV
	const wmpPath = services.hasEEEffects ? (services.cachePath ?? "") : path;
	if (services.writeWorldMap(wmpPath)) return false;
	// compress the cached .STO and .ARE files; no .CRE is saved in the cache
	if (services.compressSave(path, overrideRunning)) return false;
	if (services.writeGame(path)) return false;

	const im = new BMPWriter();
	for (let i = 0; i < game.getPartySize(false); i++) {
		const portrait = game.getPC(i, false)?.copyPortrait?.(true);
		if (portrait) {
			// the true portrait size is saved; the GUI scales it (SaveGameIterator.cpp:426–431)
			writeImage(im, pathJoinExt(path, `PORTRT${i}`, "bmp"), portrait);
		}
	}
	writeImage(im, pathJoinExt(path, services.gameNameResRef, "bmp"), preview);
	return true;
}

/** FileStream::Create + ImageWriter::PutImage; closing flushes the file. */
function writeImage(writer, file, sprite) {
	const out = new FileStream();
	if (!out.create(file)) return;
	try {
		writer.putImage(out, sprite);
	} finally {
		out.close();
	}
}
