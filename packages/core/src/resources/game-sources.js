/**
 * Wires the resource pipeline for a game installation, porting the source
 * order from GemRB `Interface.cpp::InitAddResourceSources`:
 *
 *   override  >  loose data dir  >  chitin.key (BIF archives)  >  GemRB
 *   unhardcoded engine data
 *
 * (Movies/Sounds/Scripts/Cache/Mod sources are desktop-install specifics we
 * add as their milestones require.) The unhardcoded sources carry GemRB's own
 * distribution tables — the engine files that are not part of any game
 * install — and are last, so modded game files always win (Interface.cpp
 * :393-401). GameType selection is not ported yet: we always mount the BG2
 * set (`bg2ee`, our target data), a documented deviation.
 */

import { LOG_LEVEL, mainLogger } from "../../../engine/src/core/Logging/MainLogger.js";
import {
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_SHARED,
} from "../../../engine/src/data/unhardcoded/index.js";
import { parseChitinKey } from "../formats/key.js";
import { DirectorySource } from "./directory-source.js";
import { KeySource } from "./key-source.js";
import { ResourceScheduler } from "./scheduler.js";
import { StaticSource } from "./unhardcoded-source.js";

/**
 * @typedef {Object} GameSources
 * @property {ResourceScheduler} scheduler
 * @property {import("../formats/key.js").ChitinKey|null} key
 */

/**
 * @param {import("./contracts.js").GameFilesystem} filesystem
 * @param {import("./contracts.js").GameConfig} config
 * @param {{ compression?: import("./contracts.js").CompressionService, logger?: ReturnType<typeof import("../../../engine/src/core/Logging/MainLogger.js").createLogger> }} [services]
 * @returns {Promise<GameSources>}
 */
export async function createGameSources(filesystem, config, services = {}) {
	const logger = services.logger ?? mainLogger;
	const scheduler = new ResourceScheduler({ logger });
	const dataPath = config.dataPath ?? "data";

	// Highest priority first (see file header).
	scheduler.addSource(
		new DirectorySource("Override", filesystem, config.overridePath ?? "override"),
	);
	logger.debug("Sources", "mounted source Override ({})", config.overridePath ?? "override");
	if (await filesystem.exists(dataPath)) {
		scheduler.addSource(new DirectorySource("Data", filesystem, dataPath));
		logger.debug("Sources", "mounted source Data ({})", dataPath);
	}

	/** @type {import("../formats/key.js").ChitinKey|null} */
	let key = null;
	const keyPath = (await filesystem.exists("chitin.key")) ? "chitin.key" : null;
	if (keyPath) {
		const keyFile = await filesystem.open(keyPath);
		try {
			key = await parseChitinKey(keyFile);
		} catch (err) {
			logger.error("Sources", "chitin.key is unreadable: {}", err.message);
			throw err;
		} finally {
			await keyFile.close();
		}
		logger.message(
			"Sources",
			"chitin.key parsed: {} resources indexed, {} archives",
			key.resourceCount,
			key.bifs.length,
		);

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
		scheduler.addSource(
			new KeySource(key, { bifResolver, compression: services.compression, logger }),
		);
	} else {
		logger.warning(
			"Sources",
			"no chitin.key at the game root — running on loose data/override only (area and animation resources may be missing)",
		);
	}

	// GemRB's own distribution data, lowest priority (Interface.cpp:395-401):
	// first unhardcoded/<gameType>, then unhardcoded/shared. Classic BG2
	// (GameType "bg2") also mounts its own dir, whose itemtype.2da supplies
	// the item→slot matrix (Interface.cpp:2676-2700); vendored subset.
	scheduler.addSource(new StaticSource("GemRB Unhardcoded data", UNHARDCODED_BG2EE));
	scheduler.addSource(new StaticSource("bg2 GemRB Unhardcoded data", UNHARDCODED_BG2));
	scheduler.addSource(new StaticSource("shared GemRB Unhardcoded data", UNHARDCODED_SHARED));
	logger.debug(
		"Sources",
		"mounted source GemRB Unhardcoded data ({} files)",
		Object.keys(UNHARDCODED_BG2EE).length,
	);
	if (logger.getLevel() >= LOG_LEVEL.DEBUG) {
		logger.debug(
			"Sources",
			"resource pipeline ready: {} source(s){}",
			scheduler.sources.length,
			key ? "" : " (no KEY)",
		);
	}

	return { scheduler, key };
}

/** @param {string} p @param {string} ext */
function replaceExtension(p, ext) {
	const dot = p.lastIndexOf(".");
	return dot === -1 ? `${p}.${ext}` : `${p.slice(0, dot)}.${ext}`;
}
