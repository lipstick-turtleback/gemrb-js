/**
 * Wires the resource pipeline for a game installation, porting the source
 * order from GemRB `Interface.cpp::InitAddResourceSources`:
 *
 *   override  >  loose data dir  >  chitin.key (BIF archives)
 *
 * (Movies/Sounds/Scripts/Cache/Mod sources are desktop-install specifics we
 * add as their milestones require.)
 */

import { parseChitinKey } from "../formats/key.js";
import { DirectorySource } from "./directory-source.js";
import { KeySource } from "./key-source.js";
import { ResourceScheduler } from "./scheduler.js";

/**
 * @typedef {Object} GameSources
 * @property {ResourceScheduler} scheduler
 * @property {import("../formats/key.js").ChitinKey|null} key
 */

/**
 * @param {import("./contracts.js").GameFilesystem} filesystem
 * @param {import("./contracts.js").GameConfig} config
 * @param {{ compression?: import("./contracts.js").CompressionService }} [services]
 * @returns {Promise<GameSources>}
 */
export async function createGameSources(filesystem, config, services = {}) {
	const scheduler = new ResourceScheduler();
	const dataPath = config.dataPath ?? "data";

	// Highest priority first (see file header).
	scheduler.addSource(
		new DirectorySource("Override", filesystem, config.overridePath ?? "override"),
	);
	if (await filesystem.exists(dataPath)) {
		scheduler.addSource(new DirectorySource("Data", filesystem, dataPath));
	}

	/** @type {import("../formats/key.js").ChitinKey|null} */
	let key = null;
	const keyPath = (await filesystem.exists("chitin.key")) ? "chitin.key" : null;
	if (keyPath) {
		const keyFile = await filesystem.open(keyPath);
		try {
			key = await parseChitinKey(keyFile);
		} finally {
			await keyFile.close();
		}

		const candidates = [
			"", // archives stored relative to the game root
			dataPath, // GOG-style data/data layout
			...(config.cdPaths ?? []),
		];
		/** @type {import("./key-source.js").BifPathResolver} */
		const bifResolver = async (keyPathName) => {
			const posix = keyPathName.replaceAll("\\", "/");
			const alternatives = [posix, replaceExtension(posix, "cbf")];
			for (const base of candidates) {
				for (const alt of alternatives) {
					const rel = base === "" ? alt : `${base}/${alt}`;
					if (await filesystem.exists(rel)) return filesystem.open(rel);
				}
			}
			return null;
		};
		scheduler.addSource(new KeySource(key, { bifResolver, compression: services.compression }));
	}

	return { scheduler, key };
}

/** @param {string} p @param {string} ext */
function replaceExtension(p, ext) {
	const dot = p.lastIndexOf(".");
	return dot === -1 ? `${p}.${ext}` : `${p.slice(0, dot)}.${ext}`;
}
