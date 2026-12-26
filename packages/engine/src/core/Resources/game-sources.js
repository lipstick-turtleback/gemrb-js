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
	OVERRIDE_BG1,
	OVERRIDE_BG2,
	OVERRIDE_BG2EE,
	OVERRIDE_BGEE,
	OVERRIDE_HOW,
	OVERRIDE_IWD,
	OVERRIDE_IWD2,
	OVERRIDE_PST,
	OVERRIDE_SHARED,
} from "../../data/override/index.js";
import {
	PSTEE_OVERRIDE,
	UNHARDCODED_BG1,
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_BGEE,
	UNHARDCODED_HOW,
	UNHARDCODED_IWD,
	UNHARDCODED_IWD2,
	UNHARDCODED_IWDEE,
	UNHARDCODED_PST,
	UNHARDCODED_PSTEE,
	UNHARDCODED_SHARED,
} from "../../data/unhardcoded/index.js";
import { keyMapKey } from "../../plugins/KEYImporter/KEYImporter.js";
import { setPvrzPageSource } from "../../plugins/PVRZImporter/PVRZImporter.js";
import { setZLibCodec } from "../../plugins/ZLibManager/ZLibManager.js";
import { initializeSearchPath, mountUnhardcoded, remountGameType } from "../Interface.js";
import { CoreSettings } from "../InterfaceConfig.js";
import { LOG_LEVEL, logTo, mainLogger, parseLogLevel } from "../Logging/MainLogger.js";
import { ResourceManager } from "../ResourceManager.js";
import { GEM_STREAM_START, StreamError } from "../Streams/DataStream.js";
import { decryptIfEncrypted } from "../Streams/Encryption.js";
import { dirExists, makeDirectory, setPlatformFilesystem, userProfilePath } from "../System/VFS.js";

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

	/** Port addition (READAHEAD-1): a hint to the platform. A promise while the bytes are on their way, else null. */
	willNeed(resRef, type) {
		const ref = normalize(resRef);
		return ref ? this.rm.willNeed(ref, type) : null;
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
 * The port's choice of GemRB's game type (GemRB.cfg `GameType`, InterfaceConfig.cpp:249).
 * - An explicit `config.gameType` wins, as the config line does upstream.
 * - Unset means `auto`, upstream's own default (InterfaceConfig.h `GameType = "auto"`).
 * - `auto` with an `engine.lua` at the root is an Enhanced Edition, named by its `engine_mode`
 *   (port extension, r2275/r2276). It is asked before the vote: the pinned checkout ships no EE
 *   `Autodetect.py`, and all four EE installs carry BG2's five probe files in their BIFs, so the
 *   vote answers `bg2` for each of them (UE-UA-2). Upstream has the user write the type into
 *   GemRB.cfg (`GemRB.cfg.sample.in:20–31`); the hosts here have no such file.
 * - Otherwise `GUIScript::Autodetect` executes every game's `Autodetect.py` and the heaviest hint
 *   wins (GUIScript.cpp:13256–13283). The checkout ships seven, and boot injects the ported
 *   bg1, bg2, demo, iwd, iwd2, pst and test bodies as `autodetect` (boot.js `AUTODETECT_MODULES`), which keeps core free of the GUIScripts layer.
 * - With no hint upstream leaves "auto" in place and every later module lookup fails
 *   (GUIScript.cpp:13279 logs it). The port says so and tries "bg2" (decisions.md, r2004).
 * Downstream branches stay data-driven so every game type slots in (AGENTS.md rule 15).
 * @param {{ existsSync?: (path: string) => boolean }} [filesystem]
 * @param {{ gameType?: string }} [config]
 * @param {(() => string) | null} [autodetect] the injected Autodetect runner
 * @returns {string}
 */
export function detectGameType(filesystem, config = {}, autodetect = null) {
	if (config.gameType && config.gameType !== "auto") return config.gameType;
	if (!filesystem?.existsSync?.("engine.lua")) {
		const hint = autodetect?.() ?? "";
		if (hint) return hint;
		if (autodetect)
			logTo(
				mainLogger,
				LOG_LEVEL.ERROR,
				"Resources",
				"GameType auto: no hint and no engine.lua, falling back to bg2 — set GameType to override",
			);
		return "bg2";
	}
	// r2275/r2276 (port extension, decisions.md): engine.lua names the EE game in
	// `engine_mode` (0 = BGEE, 1 = BG2EE, 2 = IWDEE). GemRB never reads it — EE types come
	// from GemRB.cfg — so it stands in for the config line the hosts do not have. Any other
	// value (or none) keeps the established "bg2ee".
	const mode = readEngineMode(readInstallText(filesystem, "engine.lua", mainLogger));
	if (mode === 0) return "bgee";
	if (mode === 2) return "iwdee";
	// 2026-12-14 (port extension): engine_mode 3 is PST:EE's (its engine.lua:2).
	if (mode === 3) return "pstee";
	if (mode !== 1) {
		// UE-RES-3 (rule 12): an install whose engine.lua names no mode, or a mode this heuristic
		// does not know, used to become bg2ee silently. It still does — there is no profile to
		// choose instead — but says so.
		logTo(
			mainLogger,
			LOG_LEVEL.WARNING,
			"Resources",
			`engine.lua engine_mode ${mode ?? "(none)"} is not a known EE game (0 BGEE, 1 BG2EE, 2 IWDEE, 3 PSTEE); booting as bg2ee — set GameType to override`,
		);
	}
	return "bg2ee";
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
 * GemRB's own `override/<gameType>/` sets, vendored (scripts/vendor-override.mjs). Upstream
 * ships these for every game type; the port vendors the types it targets and maps them here.
 */
// r2280 (port deviation, decisions.md): every EE install ships the EE-format ITEMTYPE.2DA
// (TAKESOUND/DROPSOUND/SLOT) in its BIFs, which beats GemRB's unhardcoded slot table
// (game data precedes unhardcoded/, Interface.cpp:356–396). Read as a slot table it lets only
// shields into equipment slots. Upstream's fix is override/bg2ee/itemtype.2da, mounted above
// the game files; override/bgee lacks it, so BG:EE and the composed IWD:EE take it too.
const OVERRIDE_EE_ITEMTYPE = Object.freeze({ "itemtype.2da": OVERRIDE_BG2EE["itemtype.2da"] });

export const OVERRIDE_BY_TYPE = Object.freeze({
	bg2ee: OVERRIDE_BG2EE,
	bg2: OVERRIDE_BG2,
	// OVR-BG1-1 (wave 18): upstream mounts `override/<GameType>` ABOVE the game files
	// (Interface.cpp:347–360), and bg1's set is not bg2's — efftext.2da and minorglb.vvc are
	// its own copies. Without the key a BG1 game sees only `override/shared`.
	bg1: OVERRIDE_BG1,
	// r2276: upstream's own BG:EE set (bg2ee's EE-engine wildmag.2da), plus the EE slot table.
	bgee: Object.freeze({ ...OVERRIDE_BGEE, ...OVERRIDE_EE_ITEMTYPE }),
	// r2275: IWD:EE takes bgee's override set (the BG2 content fixes stay behind).
	iwdee: Object.freeze({ ...OVERRIDE_BGEE, ...OVERRIDE_EE_ITEMTYPE }),
	// Phase 7 item 1 (r1961): the IWD2 3ED tables (`efftext`, `skillrac`). Mounted
	// ABOVE the game files (Interface.cpp:347–360); its 781 KB arena script is
	// deliberately not vendored — see scripts/vendor-override.mjs and decisions.md.
	iwd2: OVERRIDE_IWD2,
	// OVR-HOW-1 (wave 22): classic IWD and Heart of Winter. Upstream ships three files for each
	// (baldur.bcs 994 B, drmtxt2.2da 0 B, efftext.2da 225 B) and the two directories are
	// byte-identical, so this is a presence key like OVR-BG1-1's bg1 row: before it, both games
	// mounted `override/shared` only.
	iwd: OVERRIDE_IWD,
	how: OVERRIDE_HOW,
	// OVR-HOW-1 (wave 23), the last of the nine upstream directories: PST's own 7 files
	// (13 135 B payload — `ar1200.ini` 112 B, `cannon.mve` 100 B, `drmtxt2.2da` 0 B,
	// `efftext.2da` 12 B, `rndtreas.2da` 1 834 B, `spwi506.spl` 298 B, `wmmos1.mos` 10 779 B).
	// Six payloads are unique to it; `drmtxt2.2da` is the empty placeholder iwd/iwd2/how share.
	pst: OVERRIDE_PST,
	// 2026-12-14 (port extension): PST:EE mounts none of override/pst. Those seven files patch
	// the classic release's data (its spwi506.spl, rndtreas.2da, wmmos1.mos, ar1200.ini, …) and
	// would sit ABOVE PST:EE's own, already re-mastered copies (Interface.cpp:347–360). It
	// mounts GemRB's pst/clastext.2da there instead (data/unhardcoded/pstee.js says why).
	pstee: PSTEE_OVERRIDE,
});

/**
 * GemRB's vendored `unhardcoded/<gameType>/` sets, mirroring OVERRIDE_BY_TYPE: a mount only
 * ever receives its own game type's tables plus the shared set (Interface.cpp:388–399).
 */
export const UNHARDCODED_BY_TYPE = Object.freeze({
	bg2ee: UNHARDCODED_BG2EE,
	bg2: UNHARDCODED_BG2,
	// BG1PROF-1: upstream mounts `unhardcoded/<GameType>` (Interface.cpp:395), and bg1's set is
	// not bg2's — its gemrb.ini:143 sets RandomBanterDialogs = 1 where bg2/gemrb.ini:144 sets 0,
	// which is the flag `Actor::GetPartyComment`'s V1 branch reads (Actor.cpp:3713–3716; the flag
	// name itself is Interface.cpp:1478, the V1 helper it calls Actor.cpp:3703–3708).
	bg1: UNHARDCODED_BG1,
	// IWD-PROF-1 (wave 19): classic IWD's own 387-file set. It has been vendored since r2275 as
	// the base layer of the IWD:EE composition, but the type itself had no key, so a classic IWD
	// install mounted only `unhardcoded/shared` (110 files, and no gemrb.ini at all) and fell back
	// to bg2's ini. `unhardcoded/iwd/gemrb.ini` differs from bg2's in 49 of 112 keys.
	iwd: UNHARDCODED_IWD,
	// UNHARDCODED-HOW-1 (wave 22): Heart of Winter's own 390-file set. It is not a copy of `iwd`:
	// 372 of the 386 shared names are byte-identical, 14 differ (gemrb.ini among them — 5 keys
	// against iwd's, 49 against bg2's), it adds four files iwd lacks and it lacks iwd's
	// mpal256.bmp, so composing it from iwd would not reproduce upstream's directory.
	how: UNHARDCODED_HOW,
	// Phase 7 item 1 (r1961): IWD2's own 474-file set. Upstream mounts
	// `unhardcoded/<GameType>` then `unhardcoded/shared` (Interface.cpp:393–402), so a
	// game type without an entry gets only the shared tables — which is why adding the
	// key is the whole wiring step.
	iwd2: UNHARDCODED_IWD2,
	// Phase 8 item 1 (r2020): PST's own 304-file set. Same licence exception and the same
	// wiring law — a game type without an entry gets only `unhardcoded/shared`.
	pst: UNHARDCODED_PST,
	// r2276: upstream's own BG:EE set (unhardcoded/bgee).
	bgee: UNHARDCODED_BGEE,
	// r2275: IWD:EE's composed profile (data/unhardcoded/iwdee.js) — iwd + bg2ee + the
	// four adapted files, built the way upstream built unhardcoded/bgee.
	iwdee: UNHARDCODED_IWDEE,
	// 2026-12-14: PST:EE's composed profile (data/unhardcoded/pstee.js) — classic pst's set.
	pstee: UNHARDCODED_PSTEE,
});

/**
 * @param {import("./contracts.js").GameFilesystem} filesystem host filesystem rooted at the game dir
 * @param {import("./contracts.js").GameConfig} config
 * @param {{ compression?: import("./contracts.js").CompressionService, logger?: ReturnType<typeof import("../Logging/MainLogger.js").createLogger> }} [services]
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
	settings.CD = [config.cdPaths ?? []];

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
	// The profile path comes from the host (VFS UserProfilePath, VFS.cpp:523–560); the folder
	// name from `<GamePath>/engine.lua`'s `engine_name` (:226–253), read here because the file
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
	// config.GameProfile from engine.lua (Interface.cpp:253) and GetResourceDirectory (:2273),
	// WriteCharacter (:3791) and GameData (:68) read it back. The port's `settings` is that
	// object for the search path, so publish the name to the caller's config as well.
	config.GameProfile = settings.GameProfile;

	if (settings.GameType === "auto") {
		const { autodetect } = services;
		settings.GameType = detectGameType(
			filesystem,
			config,
			autodetect ? () => autodetect(rm) : null,
		);
		remountGameType(rm, settings.GameType, {
			gemrbOverride: OVERRIDE_BY_TYPE[settings.GameType] ?? null,
			unhardcoded: UNHARDCODED_BY_TYPE[settings.GameType] ?? null,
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
 * @param {import("../../plugins/KEYImporter/KEYImporter.js").KEYImporter} keySource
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
