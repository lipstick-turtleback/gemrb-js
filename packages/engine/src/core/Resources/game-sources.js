/**
 * Opens a game installation the way GemRB's Interface::Interface does: binds the host
 * filesystem + zlib codec (the platform seam), builds GameData's ResourceManager search path
 * (Interface.cpp:328–401 → `initializeSearchPath`) and hands back a thin byte-access facade over
 * it. Every read is synchronous and on demand (ResourceManager::GetResourceStream,
 * ResourceManager.cpp:166) — there is no prefetch.
 *
 * The facade keeps the `getBytes/getText` names existing callers use; `*Sync` are the real
 * reads and the async forms only wrap them for hosts that still `await`.
 *
 * Deviation (kept from the previous pipeline): GameType selection is not ported, so the vendored
 * unhardcoded sets are mounted as bg2ee, then bg2, then shared (lowest priority).
 */

import {
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_SHARED,
} from "../../data/unhardcoded/index.js";
import { StaticDirectoryImporter } from "../../plugins/DirectoryImporter/DirectoryImporter.js";
import { setZLibCodec } from "../../plugins/ZLibManager/ZLibManager.js";
import { initializeSearchPath } from "../Interface.js";
import { CoreSettings } from "../InterfaceConfig.js";
import { LOG_LEVEL, mainLogger } from "../Logging/MainLogger.js";
import { ResourceManager } from "../ResourceManager.js";
import { GEM_STREAM_START, StreamError } from "../Streams/DataStream.js";
import { decryptIfEncrypted } from "../Streams/Encryption.js";
import { setPlatformFilesystem } from "../System/VFS.js";

const WINDOWS_1252 = new TextDecoder("windows-1252", { fatal: false });
const IE_2DA = 0x3f4;
const IE_IDS = 0x3f0;

/** Strip an extension and upper-case (ResRef semantics). */
function normalize(resRefOrId) {
	const s = String(resRefOrId ?? "");
	const dot = s.lastIndexOf(".");
	return (dot > 0 ? s.slice(0, dot) : s).toUpperCase();
}

/** Byte-access facade over a ResourceManager (see module header). */
export class ResourceBytes {
	/** @param {ResourceManager} rm */
	constructor(rm, logger = mainLogger) {
		this.rm = rm;
		this.logger = logger;
	}

	/** @returns {Uint8Array|null} whole resource bytes, read now */
	getBytesSync(resRef, type) {
		const ref = normalize(resRef);
		if (!ref) return null;
		const stream = this.rm.getResourceStream(ref, type, true);
		if (!stream) {
			this.logger.debug("Resources", "miss {}:{}", ref, type);
			return null;
		}
		stream.seek(0, GEM_STREAM_START);
		const bytes = stream.read(stream.size);
		if (bytes === StreamError) return null;
		// DataStream::CheckEncrypted runs only in IDSImporter::Open (:15) / 2DAImporter::Open (:21).
		return type === IE_2DA || type === IE_IDS ? decryptIfEncrypted(bytes) : bytes;
	}

	/** windows-1252 text ("" when missing). */
	getTextSync(resRef, type) {
		const bytes = this.getBytesSync(resRef, type);
		return bytes ? WINDOWS_1252.decode(bytes) : "";
	}

	hasSync(resRef, type) {
		return this.rm.exists(normalize(resRef), type, true);
	}

	async getBytes(resRef, type) {
		return this.getBytesSync(resRef, type);
	}

	async getText(resRef, type) {
		return this.getTextSync(resRef, type);
	}

	async has(resRef, type) {
		return this.hasSync(resRef, type);
	}

	/** The search path, highest priority first (diagnostics). */
	get sources() {
		return this.rm.searchPath;
	}
}

/**
 * @param {import("./contracts.js").GameFilesystem} filesystem host filesystem rooted at the game dir
 * @param {import("./contracts.js").GameConfig} config
 * @param {{ compression?: import("./contracts.js").CompressionService, logger?: ReturnType<typeof import("../Logging/MainLogger.js").createLogger> }} [services]
 * @returns {Promise<{ scheduler: ResourceBytes, key: { resourceCount: number, bifs: object[] } | null, resourceManager: ResourceManager }>}
 */
export async function createGameSources(filesystem, config = {}, services = {}) {
	const logger = services.logger ?? mainLogger;
	// A host filesystem may need one async preparation before it can answer synchronously
	// (the browser picker indexes its File objects); reads themselves stay synchronous.
	await filesystem?.prepareSync?.();
	if (typeof filesystem?.openSync !== "function") {
		throw new Error(
			"The engine reads game files synchronously (GemRB ResourceManager); this filesystem has no openSync/readSync",
		);
	}
	setPlatformFilesystem(filesystem);
	if (services.compression?.inflateSync) setZLibCodec(services.compression);

	const settings = new CoreSettings();
	settings.GamePath = "";
	settings.GameDataPath = config.dataPath ?? "data";
	settings.GameOverridePath = config.overridePath ?? "override";
	settings.GameType = "bg2ee";
	settings.CD = [config.cdPaths ?? []];

	const log = (level, owner, msg) => {
		if (level === "ERROR" || level === "FATAL") logger.error(owner, "{}", msg);
		else if (level === "WARNING") logger.warning(owner, "{}", msg);
		else logger.debug(owner, "{}", msg);
	};
	const rm = new ResourceManager({ log });
	const keyed = initializeSearchPath(rm, settings, { unhardcoded: UNHARDCODED_BG2EE, log });
	rm.addSource(
		"unhardcoded/bg2",
		"bg2 GemRB Unhardcoded data",
		() => new StaticDirectoryImporter(UNHARDCODED_BG2),
	);
	rm.addSource(
		"unhardcoded/shared",
		"shared GemRB Unhardcoded data",
		() => new StaticDirectoryImporter(UNHARDCODED_SHARED),
	);

	const keySource = rm.searchPath.find((s) => s.getDescription() === "chitin.key") ?? null;
	const key = keySource ? keyIndexView(keySource) : null;
	if (!keyed) {
		logger.warning(
			"Sources",
			"no chitin.key at the game root — running on loose data/override only (area and animation resources may be missing)",
		);
	} else {
		logger.message(
			"Sources",
			"chitin.key parsed: {} resources indexed, {} archives",
			key.resourceCount,
			key.bifs.length,
		);
	}
	if (logger.getLevel() >= LOG_LEVEL.DEBUG) {
		logger.debug(
			"Sources",
			"search path: {}",
			rm.searchPath.map((s) => s.getDescription()).join(" > "),
		);
	}
	return { scheduler: new ResourceBytes(rm, logger), key, resourceManager: rm };
}

/**
 * Read-only index view of the opened chitin.key for tools and the host's area picker:
 * `resources` (RESREF:TYPE → {resRef,type,locator}), `bifs` ({name, locator, resolvedPath}),
 * `resourceCount`, `has`, `lookup`. Reads still go through the ResourceManager.
 * @param {import("../../plugins/KEYImporter/KEYImporter.js").KEYImporter} keySource
 */
function keyIndexView(keySource) {
	const resources = new Map();
	for (const [mapKey, locator] of keySource.resources) {
		const [resRef, type] = mapKey.split("\u0000");
		const t = Number(type);
		resources.set(`${resRef.toUpperCase()}:${t}`, {
			resRef: resRef.toUpperCase(),
			type: t,
			locator,
		});
	}
	return {
		resources,
		bifs: keySource.biffiles.map((b) => ({
			name: b.name,
			locator: b.BIFLocator,
			resolvedPath: b.found ? b.path : null,
		})),
		get resourceCount() {
			return resources.size;
		},
		has: (resRef, type) => resources.has(`${String(resRef).toUpperCase()}:${type}`),
		lookup: (resRef, type) => resources.get(`${String(resRef).toUpperCase()}:${type}`),
	};
}
