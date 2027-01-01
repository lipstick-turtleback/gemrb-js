// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: core/Interface.cpp:328–401 (the search path) + core/ResourceManager.cpp:166
// (lazy reads) — the game-installation mount and byte facade the boot path builds.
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
 * Both vendored GemRB sets follow the detected GameType exactly as upstream's search path does:
 * `override/<GameType>` + `override/shared` above the game files (Interface.cpp:347–360) and
 * `unhardcoded/<GameType>` + `unhardcoded/shared` below them (Interface.cpp:388–399). r1693
 * (W10-SVC-27) removed the old deviation that mounted bg2ee, bg2 AND shared unhardcoded sets for
 * every install, which fed BG2's tables (`clastext.2da`, `k_m_*.2da`, `lightb.pro`, …) to a
 * non-BG2 game through the lowest-priority source.
 */

import {
	LOG_LEVEL,
	logTo,
	mainLogger,
	parseLogLevel,
} from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { ResourceBytes } from "@gemrb-js/formats/core/Resources/resource-bytes.js";
import {
	dirExists,
	makeDirectory,
	setPlatformFilesystem,
	userProfilePath,
} from "@gemrb-js/formats/core/System/VFS.js";
import { defaultCDFolders, keyMapKey } from "@gemrb-js/formats/plugins/KEYImporter/KEYImporter.js";
import { setPvrzPageSource } from "@gemrb-js/formats/plugins/PVRZImporter/PVRZImporter.js";
import { setZLibCodec } from "@gemrb-js/formats/plugins/ZLibManager/ZLibManager.js";
import {
	CLASSIC_FALLBACK,
	EE_FALLBACK,
	MODE_HELP,
	OVERRIDE_BY_TYPE,
	TYPE_BY_MODE,
	UNHARDCODED_BY_TYPE,
} from "../../data/installations.js";
import { OVERRIDE_SHARED } from "../../data/override/index.js";
import { UNHARDCODED_SHARED } from "../../data/unhardcoded/index.js";
import { initializeSearchPath, mountUnhardcoded, remountGameType } from "../Interface.js";
import { CoreSettings } from "../InterfaceConfig.js";

/**
 * Read a small text file straight from the install (engine.lua is not a BIF resource).
 * Interface.cpp:226–227 tests `FileExists(PathJoin(GamePath, "engine.lua"))`, so a missing
 * file answers null ("not an EE game") rather than an error.
 * @param {any} filesystem the host GameFilesystem
 * @param {string} name path relative to the game root
 * @param {{ warning: Function }} logger rule-12 sink for an unreadable file
 * @returns {?string} the text, or null when the install has no such file
 */
function readInstallText(filesystem, name, logger) {
	if (!filesystem?.existsSync?.(name)) return null;
	try {
		const file = filesystem.openSync(name);
		const bytes = file.readSync(0, file.size);
		file.close?.();
		return new TextDecoder("windows-1252", { fatal: false }).decode(bytes);
	} catch (error) {
		logger.warning("Core", `could not read ${name}: ${error.message}`);
		return null;
	}
}

export { OVERRIDE_BY_TYPE, ResourceBytes, UNHARDCODED_BY_TYPE };
// Standalone callers without a mounted game retain the original table selection.
export const DEFAULT_AVATAR_TABLES = UNHARDCODED_BY_TYPE[EE_FALLBACK];

/**
 * The port's choice of GemRB's game type (GemRB.cfg `GameType`, InterfaceConfig.cpp:248).
 * - An explicit `config.gameType` wins, as the config line does upstream.
 * - Unset means `auto`, upstream's own default (InterfaceConfig.h `GameType = "auto"`).
 * - `auto` with an `engine.lua` at the root is an Enhanced Edition, named by its `engine_mode`
 *   (port extension, r2275/r2276). It is asked before the vote: the pinned checkout ships no EE
 *   `Autodetect.py`, and all four EE installs carry BG2's five probe files in their BIFs, so the
 *   vote answers `bg2` for each of them (UE-UA-2). Upstream has the user write the type into
 *   GemRB.cfg (`GemRB.cfg.sample.in:20–31`); the hosts here have no such file.
 * - Otherwise `GUIScript::Autodetect` executes every game's `Autodetect.py` and the heaviest hint
 *   wins (GUIScript.cpp:13277–13304). The checkout ships seven, and boot injects the ported
 *   bg1, bg2, demo, iwd, iwd2, pst and test bodies as `autodetect` (`runAutodetect` in
 *   plugins/GUIScript/ScriptModules.js), which keeps core free of the GUIScripts layer.
 * - With no hint upstream leaves "auto" in place and every later module lookup fails
 *   (GUIScript.cpp:13300 logs it). The port says so and tries "bg2" (decisions.md, r2004).
 * Downstream branches stay data-driven so every game type slots in (AGENTS.md rule 15).
 * @param {{ existsSync?: (path: string) => boolean }} [filesystem]
 * @param {{ gameType?: string }} [config]
 * @param {(() => string) | null} [autodetect] the injected Autodetect runner
 * @param {{guessed?: boolean}} [report] told whether the answer was read or guessed; a guess
 *   must not mount another game's override and unhardcoded packs above this one's data
 * @returns {string}
 */
export function detectGameType(filesystem, config = {}, autodetect = null, report = null) {
	/** Neither read from the config, nor from engine.lua: a guess. @param {string} type */
	const guess = (type) => {
		if (report) report.guessed = true;
		return type;
	};
	/** Read, not guessed. @param {string} type */
	const read = (type) => {
		if (report) report.guessed = false;
		return type;
	};
	if (config.gameType && config.gameType !== "auto") return read(config.gameType);
	if (!filesystem?.existsSync?.("engine.lua")) {
		const hint = autodetect?.() ?? "";
		if (hint) return read(hint);
		if (autodetect)
			logTo(
				mainLogger,
				LOG_LEVEL.ERROR,
				"Resources",
				`GameType auto: no hint and no engine.lua, falling back to ${CLASSIC_FALLBACK} — set GameType to override`,
			);
		return guess(CLASSIC_FALLBACK);
	}
	const mode = readEngineMode(readInstallText(filesystem, "engine.lua", mainLogger));
	const type = TYPE_BY_MODE[mode];
	if (type) return read(type);
	// UE-RES-3: tell both the caller and the user when identity is only a guess.
	logTo(
		mainLogger,
		LOG_LEVEL.WARNING,
		"Resources",
		`engine.lua engine_mode ${mode ?? "(none)"} is not a known EE game (${MODE_HELP}); booting as ${EE_FALLBACK} — set GameType to override`,
	);
	return guess(EE_FALLBACK);
}

/**
 * engine.lua's `engine_mode = N` (port extension, r2275). Read with the same line walk as
 * readEngineName (Interface.cpp:232–242): the first line naming `engine_mode`.
 * @param {?string} text engine.lua content
 * @returns {?number} the mode, or null when the file names none
 */
export function readEngineMode(text) {
	if (!text) return null;
	// bound: one pass over the file's lines
	for (const line of String(text).split(/\r?\n/)) {
		if (!line.includes("engine_mode")) continue;
		const match = /engine_mode\s*=\s*(\d+)/.exec(line);
		if (!match) {
			logTo(
				mainLogger,
				LOG_LEVEL.WARNING,
				"Resources",
				"engine.lua engine_mode line has no number",
			);
			return null;
		}
		return Number(match[1]);
	}
	return null;
}

/**
 * @param {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem} filesystem host filesystem rooted at the game dir
 * @param {import("@gemrb-js/formats/core/Resources/contracts.js").GameConfig} config
 * @param {{ compression?: import("@gemrb-js/formats/core/Resources/contracts.js").CompressionService, logger?: ReturnType<typeof import("@gemrb-js/formats/core/Logging/MainLogger.js").createLogger> }} [services]
 * @returns {Promise<{ scheduler: ResourceBytes, key: { resourceCount: number, bifs: object[] } | null, resourceManager: ResourceManager, gameType: string }>}
 */
export async function createGameSources(filesystem, config = {}, services = {}) {
	const logger = services.logger ?? mainLogger;
	// A host filesystem may need one async preparation before it can answer synchronously
	// (a host picker may index its file handles); reads themselves stay synchronous.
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
	// Interface.cpp:265–272 — use the same voice directories as resource listing.
	settings.GameLanguagePath = config.GameLanguagePath ?? settings.GameLanguagePath;
	settings.GameSoundsPath = config.GameSoundsPath ?? settings.GameSoundsPath;
	settings.GamePortraitsPath = config.GamePortraitsPath ?? settings.GamePortraitsPath;
	settings.GameScriptsPath = config.GameScriptsPath ?? settings.GameScriptsPath;
	settings.GameProfile = config.GameProfile ?? settings.GameProfile;
	// "auto" stays in place while the search path is built, because the vote below reads the
	// mounted game (Interface.cpp:342–402, then GUIScript::Init at :409).
	settings.GameType = config.gameType || "auto";
	// InterfaceConfig.cpp:336–351 — CDs that the settings do not name are looked for beside the key file (CDPATHS-1).
	settings.CD = settings.CD.map((_, i) =>
		i === 0 && config.cdPaths?.length
			? config.cdPaths
			: defaultCDFolders(settings.GamePath, settings.GameDataPath, i),
	);

	// ResourceManager/KEYImporter pass GemRB's (LEVEL, owner, msg) — keep the level.
	const log = (level, owner, msg) =>
		logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), owner, msg);
	const rm = new ResourceManager({ log });
	// GemRB mounts GemRBOverridePath/override/<GameType> and override/shared ABOVE the game
	// files (Interface.cpp:347–360), which is how `override/bg2ee/itemtype.2da` reaches
	// InitItemTypes instead of BG2:EE's own sound-oriented itemtype.2da.
	// BELOW the game files it mounts unhardcoded/<GameType> and unhardcoded/shared
	// (Interface.cpp:388–399) — "most of the old gemrb override files" that a mod should be
	// able to shadow. Both sets follow the DETECTED type (rule 15): a non-BG2 install must not
	// receive BG2's tables through the lowest-priority source (r1693, W10-SVC-27).
	// AddGameOverrides(true, config) runs before the game directories (Interface.cpp:353–354).
	// The profile path comes from the host (VFS UserProfilePath, VFS.cpp:549–586); the folder
	// name from `<GamePath>/engine.lua`'s `engine_name` (:230–257), read here because the file
	// sits in the install, not in a BIF.
	const keyed = initializeSearchPath(rm, settings, {
		gemrbOverride: OVERRIDE_BY_TYPE[settings.GameType] ?? null,
		sharedOverride: OVERRIDE_SHARED,
		unhardcoded: UNHARDCODED_BY_TYPE[settings.GameType] ?? null,
		sharedUnhardcoded: UNHARDCODED_SHARED,
		userProfilePath: services.userProfilePath ?? userProfilePath(),
		engineLuaText: readInstallText(filesystem, "engine.lua", logger),
		dirExists,
		makeDirectory,
		log,
	});

	// Upstream keeps ONE CoreSettings object (Interface::config): AddGameOverrides(true) sets
	// config.GameProfile from engine.lua (Interface.cpp:253) and GetResourceDirectory (:2278),
	// WriteCharacter (:3789) and GameData (:68) read it back. The port's `settings` is that
	// object for the search path, so publish the name to the caller's config as well.
	config.GameProfile = settings.GameProfile;

	if (settings.GameType === "auto") {
		const { autodetect } = services;
		const report = {};
		settings.GameType = detectGameType(
			filesystem,
			config,
			autodetect ? () => autodetect(rm) : null,
			report,
		);
		// A guessed type is a placeholder, not a fact: mounting its override and unhardcoded
		// packs would put another game's tables above this install's own data (COREGAME-3). The
		// boot keeps trying, as it must to get anywhere, but on `shared` alone — which is what
		// upstream leaves a type it cannot resolve with (Interface.cpp:388–399).
		const guessed = report.guessed === true;
		if (guessed) {
			logger.warning(
				"Core",
				`GameType ${settings.GameType} was guessed, not read: mounting only unhardcoded/shared, not another game's override and tables`,
			);
		}
		remountGameType(rm, settings.GameType, {
			gemrbOverride: guessed ? null : (OVERRIDE_BY_TYPE[settings.GameType] ?? null),
			unhardcoded: guessed ? null : (UNHARDCODED_BY_TYPE[settings.GameType] ?? null),
		});
	}

	const keySource = rm.searchPath.find((s) => s.getDescription() === "chitin.key") ?? null;
	const key = keySource ? keyIndexView(keySource) : null;
	if (!keyed) {
		// Upstream throws on a missing chitin.key (Interface.cpp:381–386), so the unhardcoded
		// mounts that follow it always ran there. The port keeps going on a bare filesystem
		// (harness boots), and `initializeSearchPath` returns BEFORE those mounts — so a keyless
		// boot would lose every engine table (`itemtype.2da` → ItemTypeTable). Re-mount the same
		// type-gated sets here, in the same lowest-priority position (r1693 W10-SVC-27).
		mountUnhardcoded(rm, settings.GameType, {
			unhardcoded: UNHARDCODED_BY_TYPE[settings.GameType] ?? null,
			sharedUnhardcoded: UNHARDCODED_SHARED,
		});
	}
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
	const scheduler = new ResourceBytes(rm, logger);
	// The importers that decode PVRZ-backed art (MOS V2, BAM V2) resolve their `mos%04d` pages
	// through gamedata in GemRB, which is always there (MOSImporter.cpp:47–110,
	// BAMImporter.cpp:177–231). Install the game's own source the way the zlib codec is
	// installed above, so a decode never depends on the caller threading one.
	setPvrzPageSource(scheduler);
	return {
		scheduler,
		key,
		resourceManager: rm,
		gameType: settings.GameType,
	};
}

/**
 * Read-only index view of the opened chitin.key for tools and the host's area picker:
 * `resources` (KEYImporter's canonical `RESREF\0type` key → {resRef,type,locator}),
 * `bifs` ({name, locator, resolvedPath}), `resourceCount`, `keyOf`, `has`, `lookup`.
 * Reads still go through the ResourceManager.
 * Exported for tests (r1693 W10-SVC-28) — the key format is the thing under test.
 * @param {import("@gemrb-js/formats/plugins/KEYImporter/KEYImporter.js").KEYImporter} keySource
 */
export function keyIndexView(keySource) {
	const resources = new Map();
	for (const [mapKey, locator] of keySource.resources) {
		// One canonical index key — KEYImporter's keyMapKey (r1693 W10-SVC-28). This view used to
		// re-key the same entries as `RESREF:type`, so a has()/lookup() built from the other pair
		// silently answered false for every query.
		const [resRef, type] = mapKey.split("\u0000");
		const t = Number(type);
		resources.set(keyMapKey(resRef, t), {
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
		/** The key format `resources` is indexed by — reuse it, never rebuild one. */
		keyOf: keyMapKey,
		has: (resRef, type) => resources.has(keyMapKey(resRef, type)),
		lookup: (resRef, type) => resources.get(keyMapKey(resRef, type)),
	};
}
