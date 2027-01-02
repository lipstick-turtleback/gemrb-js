// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What a game and its player set: the files of settings, and what follows from the kind of game.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { LOG_LEVEL, logTo, mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { FileStream } from "@gemrb-js/formats/core/Streams/FileStream.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { UNHARDCODED_BY_TYPE } from "../core/Resources/game-sources.js";
import { CLASSIC_FALLBACK } from "../data/installations.js";
import { corrects, gameProfile } from "../games/index.js";
import { rememberBounded } from "./resource-cache.js";

/**
 * Assemble a bootable engine from injected platform services. Returns the resource
 * pipeline, cache, GameData and Game plus the platform proxies. `config` is the
 * GameConfig (dataPath/overridePath/cdPaths). Audio may be a no-op proxy; movies skipped.
 *
 * @param {{ filesystem: object, compression?: object, config?: object,
 *   video?: object, audio?: object, input?: object, time?: object, ui?: object,
 *   hasFeature?: (flag:number)=>boolean, logger?: object }} deps
 */
/**
 * The kinds of messages a game begins with, from its settings. Port addition (rule 25; CASTTEXT-1): bit 64, the
 * casts, is upstream's own, and its options page sets it unasked (GUIOPT.py:366). The settings of IWD2 know it not,
 * and no cast was told until that page was opened.
 */
export function feedbackLevelOf(gameType, level = 0) {
	return corrects({ gameType }, "CASTTEXT-1") ? level | 64 : level;
}

/**
 * The vendored `unhardcoded/<gameType>/gemrb.ini` sets boot may read. Upstream never picks a
 * table by name: `LoadGemRBINI` asks for the `gemrb` resref (`Interface.cpp:1500`) and the
 * resource manager answers with the mounted `unhardcoded/<GameType>` set (`:388–402`), so the
 * setup is always the running game's own. The port mounts the same sets as data, and this map
 * is the resref lookup over them.
 */
/**
 * IWE-8, WALKRATE-1 (port deviation, rule 25): Actor.cpp:401–431 notes EE per-animation INIs, but upstream takes
 * the rates of the older games, or the number of pictures in a walk. general.move_scale is a movement
 * rate, not the inverse PST walkscale. Only replace the inherited stock table, never a mod's table.
 */
export function createAnimationRateLookup(gameType, scheduler) {
	if (!gameProfile({ gameType }).animationRates) return null;
	const stock = UNHARDCODED_BY_TYPE[gameType];
	if (!stock) return null;
	const table = scheduler.getTextSync("MOVERATE", extToType("2da"));
	if (table !== stock["moverate.2da"]) return null;
	const rates = new Map();
	return (id) => {
		if (!Number.isInteger(id) || id < 0 || id > 0xffff) return null;
		if (rates.has(id)) return rates.get(id);
		const ref = id.toString(16).padStart(4, "0").toUpperCase();
		const text = scheduler.getTextSync(ref, extToType("ini"));
		const raw = text ? parseIni(text).getKeyAsString("general", "move_scale", "").trim() : "";
		const rate = /^\d+$/.test(raw) && Number(raw) <= 255 ? Number(raw) : null;
		if (raw && rate === null)
			Log(LogLevel.WARNING, "Boot", "Invalid move_scale {} in {}.ini", raw, ref);
		return rememberBounded(rates, id, rate, 256);
	};
}

/**
 * The options file in the folder of the game (`icewind2.ini`), which GemRB reads until the player has one of their own
 * (Interface.cpp:432–444). Only the older games keep it there.
 * @returns {string | null} null without one
 */
export function readGameIniText(name) {
	const stream = name ? FileStream.openFile(name) : null;
	if (!stream) return null;
	try {
		const bytes = stream.read(stream.size);
		if (!(bytes instanceof Uint8Array)) return null;
		Log(LogLevel.MESSAGE, "Core", "Loading original game options from {}", name);
		return new TextDecoder("windows-1252").decode(bytes);
	} finally {
		stream.close();
	}
}

/**
 * Interface::GameNameResRef (Interface.cpp:485–489) — INIConfig with its extension chopped
 * (`torment.ini` → `torment`, `icewind2.ini` → `icewind2`), which is the base name of every
 * GAM/SAV/BMP the save layer reads and writes (Interface.cpp:2546, :3832) and what
 * SaveGameIterator names its slots after (SaveGameIterator.cpp:233–238,339,446). A host may
 * override the base with `config.gameName`; a game without an INIConfig falls back to baldur.ini.
 * @param {string} iniConfig Interface::INIConfig
 * @param {string} [override] config.gameName
 */
export function saveBaseName(iniConfig, override) {
	if (override) return String(override);
	const name = String(iniConfig || "baldur.ini");
	const dot = name.indexOf(".");
	// ResRefs are upper case everywhere else in the port (the VFS folds case), and the
	// previous default was "BALDUR"; keep that convention so file names stay stable.
	return (dot > 0 ? name.slice(0, dot) : name).toUpperCase();
}

export function loadGemRBINI(gameType, logger = mainLogger, scheduler = null) {
	// Interface.cpp:1500 — `gamedata->GetResourceStream("gemrb", IE_INI_CLASS_ID)` walks the
	// whole search path, so a gemrb.ini in the game's override/ (the mod mechanism) beats the
	// mounted unhardcoded/<GameType> copy (UE-UA-3). Since r1693 the mount is the game's own
	// set, so the search path answers with the right file for every vendored type.
	const iniType = extToType("ini");
	// getTextSync answers "" for a miss, so ask whether the resource exists first
	const mounted = scheduler?.hasSync?.("GEMRB", iniType)
		? scheduler.getTextSync("GEMRB", iniType)
		: null;
	if (typeof mounted === "string") {
		logger.message("Core", "Loading game type-specific GemRB setup '{}'", "gemrb.ini");
		return parseIni(mounted);
	}
	if (scheduler) {
		Log(
			LogLevel.WARNING,
			"Core",
			"gemrb.ini is not on the search path for game type {}; reading the vendored set",
			gameType,
		);
	}
	const set = UNHARDCODED_BY_TYPE[gameType];
	if (!set) {
		// A type with no vendored set (every upstream directory is keyed since wave 22; a mod or a
		// future game id is not) keeps BG2's engine setup — what the bg2 fallback gave it before —
		// and a missing setup must be visible, not silent (rule 12).
		logTo(
			logger,
			LOG_LEVEL.WARNING,
			"Core",
			`No vendored unhardcoded/${gameType}/gemrb.ini; using unhardcoded/${CLASSIC_FALLBACK}'s setup`,
		);
	}
	const text = (set ?? UNHARDCODED_BY_TYPE[CLASSIC_FALLBACK])["gemrb.ini"];
	if (typeof text !== "string") {
		// upstream ThrowException("could not open gemrb.ini")
		throw new Error(`could not open gemrb.ini for game type ${gameType}`);
	}
	logger.message(
		"Core",
		"Loading game type-specific GemRB setup '{}'",
		`unhardcoded/${gameType}/gemrb.ini`,
	);
	return parseIni(text);
}
