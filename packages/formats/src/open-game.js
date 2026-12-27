// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: opens the folder of a game and reads its files, without the engine. Unlike the engine it mounts only what is in the
// folder: no tables of GemRB, no saves and no profile of the player.

import { LOG_LEVEL, logTo, mainLogger, parseLogLevel } from "./core/Logging/MainLogger.js";
import { ResourceManager } from "./core/ResourceManager.js";
import { ResourceBytes } from "./core/Resources/resource-bytes.js";
import { EXT_BY_TYPE, extToType } from "./core/Resources/resource-types.js";
import { setPlatformFilesystem } from "./core/System/VFS.js";
import { CachedDirectoryImporter } from "./plugins/DirectoryImporter/DirectoryImporter.js";
import {
	defaultCDFolders,
	KEYImporter,
	MAX_CD,
	splitLocator,
} from "./plugins/KEYImporter/KEYImporter.js";
import { setPvrzPageSource } from "./plugins/PVRZImporter/PVRZImporter.js";
import { setZLibCodec } from "./plugins/ZLibManager/ZLibManager.js";

/** "ar0100.wed" → ["ar0100", 0x3e9]. A name without a known extension is a mistake of the caller. */
function nameAndType(file) {
	const dot = file.lastIndexOf(".");
	const type = dot > 0 ? extToType(file.slice(dot + 1)) : undefined;
	if (type === undefined) throw new Error(`"${file}" has no extension of a game file`);
	return [file.slice(0, dot), type];
}

/** What a source holds, as "ar0100.wed". An index may name files of archives that are not there: those are left out. */
function* namesIn(source) {
	if (!(source instanceof KEYImporter)) {
		yield* source.cache.keys();
		return;
	}
	for (const [key, locator] of source.resources) {
		const [name, type] = key.split("\0");
		if (source.biffiles[splitLocator(locator).bifIndex]?.found)
			yield `${name}.${EXT_BY_TYPE[type]}`.toLowerCase();
	}
}

/** The files of one game: loose ones first, then those in the archives. */
export class GameFiles {
	/** @param {ResourceManager} manager */
	constructor(manager) {
		this.manager = manager;
		/** The same by name and number of the type; what the readers of textures and tables ask for. */
		this.resources = new ResourceBytes(manager);
		const names = new Set(manager.searchPath.flatMap((source) => [...namesIn(source)]));
		this.names = [...names]
			.filter((name) => extToType(name.slice(name.lastIndexOf(".") + 1)) !== undefined)
			.sort();
	}

	/**
	 * @param {string} [extension] such as "bam"
	 * @returns {string[]} every file once, in lower case and in order: "ar0100.wed"
	 */
	list(extension = "") {
		const end = `.${extension.toLowerCase()}`;
		return extension ? this.names.filter((name) => name.endsWith(end)) : [...this.names];
	}

	/** @returns {Uint8Array|null} the whole file, or null when the game has none of this name */
	bytes(file) {
		return this.resources.getBytesSync(...nameAndType(file));
	}

	/** The file as text: tables, symbols, settings. Empty when the game has none of this name. */
	text(file) {
		return this.resources.getTextSync(...nameAndType(file));
	}
}

/**
 * One game at a time: the readers of archives and textures ask the game that was opened last.
 *
 * @param {import("./core/Resources/contracts.js").GameFilesystem} filesystem the folder that holds `chitin.key`
 * @param {object} [options]
 * @param {import("./core/Resources/contracts.js").CompressionService} [options.compression] unpacks compressed archives
 * @param {string[]} [options.folders] the folders of loose files, the most important first
 * @param {string} [options.language] the folder of a language, such as "lang/en_US": its archives replace the common ones
 * @param {(level: string, owner: string, text: string) => void} [options.log]
 * @returns {GameFiles}
 */
export function openGame(filesystem, options = {}) {
	const {
		compression,
		folders = ["override", "data"],
		language,
		log = (level, owner, text) =>
			logTo(mainLogger, parseLogLevel(level, LOG_LEVEL.MESSAGE), owner, text),
	} = options;
	setPlatformFilesystem(filesystem);
	if (compression) setZLibCodec(compression);
	const manager = new ResourceManager({ log });
	for (const folder of folders)
		if (filesystem.isDirectorySync(folder))
			manager.addSource(folder, folder, () => new CachedDirectoryImporter());
	const config = {
		GamePath: "",
		GameDataPath: "data",
		CD: Array.from({ length: MAX_CD }, (_, i) => defaultCDFolders("", "data", i)),
	};
	const archives = () =>
		new KEYImporter(config, (level, text, owner) => log(level, owner ?? "KEYImporter", text));
	if (!manager.addSource("chitin.key", "chitin.key", archives))
		throw new Error(
			"this folder has no chitin.key that can be read, so it is not the folder of a game",
		);
	const translated = language && `${language}/data`;
	if (translated && filesystem.isDirectorySync(translated))
		manager.addPathToSource(translated, "chitin.key");
	const game = new GameFiles(manager);
	setPvrzPageSource(game.resources);
	return game;
}
