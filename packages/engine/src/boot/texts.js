// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// The texts of a game: its strings in their encoding, the names of its scripts, and loose files.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { LOG_LEVEL, logTo, mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { parseTlkSync } from "@gemrb-js/formats/plugins/TLKImporter/TLKImporter.js";
import { addOnFolders } from "../core/Interface.js";
import { UNHARDCODED_SHARED } from "../data/unhardcoded/index.js";

/**
 * LoadSymbol ("gemact"/"gemtrig") through GemRB's search path: the game's own table
 * wins whole, and only a *missing* one falls back to the vendored unhardcoded/shared
 * copy (Interface.cpp:328–401 mounts unhardcoded/shared last, and
 * ResourceManager::GetResourceStream resolves per resource, ResourceManager.cpp:166).
 *
 * Marked deviation, actions only: the demo's gemact.ids is partial (it has no
 * ForceSpellRES, which scroll/cast-spell effects need), so absent entries are filled
 * from the shared table with the game's own entries winning — IdsTable.findString scans
 * backward, so the game text goes last. `gemtrig` must NOT be merged: SetupOverrideTriggers
 * remembers the first entry named NextTriggerObject(O:Object*) in table order
 * (GameScript.cpp:1606), so a merged shared line would silently take over the game's own
 * id (IWD2 declares only 0x4100; the shared table also carries 0x40e0).
 *
 * A shared entry whose number the game's own action.ids gives to another action stays out (ACTIONID-1). The number 394 is
 * SetTrackString in the shared list and MoveContainerContents in the Enhanced Editions.
 * Upstream has no such clash, because the list it ships for them does not hold the shared entries.
 *
 * @param {string} name "gemact" | "gemtrig"
 * @param {object|null} gameTable the game's parsed table, null when absent
 * @param {Record<string, string>} sharedTables the vendored unhardcoded/shared texts
 * @param {(text: string, name: string) => object} parseIds
 * @param {object|null} [actionTable] the game's own action.ids
 * @returns {object|null}
 */
export function loadScriptSymbolTable(name, gameTable, sharedTables, parseIds, actionTable = null) {
	const fallbackText = name === "gemact" || name === "gemtrig" ? sharedTables[`${name}.ids`] : null;
	if (!fallbackText) return gameTable;
	if (!gameTable) return parseIds(fallbackText, name);
	// a found but empty table shadows shared, exactly as the search path does
	if (!gameTable.entries.length) return gameTable;
	if (name === "gemact") {
		const asText = (entries) => entries.map((e) => `${e.value} ${e.symbol}`).join("\n");
		const verb = (symbol) => symbol.split("(")[0].trim().toLowerCase();
		const taken = ({ value, symbol }) => {
			const own = (actionTable?.entries ?? []).filter((e) => e.value === value);
			return (
				own.length > 0 && !own.some((e) => ["reserved", verb(symbol)].includes(verb(e.symbol)))
			);
		};
		// 113 is ForceSpell and ForceSpellRES in both: the game's list has several names for a number
		const free = parseIds(fallbackText, name).entries.filter((e) => !taken(e));
		return parseIds(`${asText(free)}\n${asText(gameTable.entries)}`, name);
	}
	return gameTable;
}

/**
 * The one text encoding (Interface::LoadEncoding, Interface.cpp:1611–1634): every EE game type
 * is UTF-8 by game-type suffix (:1613–1617), a classic install reads `config.Encoding`'s table
 * — the same vendored `unhardcoded/shared` INI LoadEncoding opens through the mount
 * (`unhardcoded/shared/{chinese,japanese,korean}.ini`) — and otherwise keeps `EncodingStruct`'s
 * ISO-8859-1 default (StringConversion.h:13–18). Boot's TLK cache and every importer ask this
 * one function, so a bg2ee-shaped guess and a TLK-path heuristic cannot disagree again (r2055).
 * A missing table is LoadEncoding's own silent `false` (:1620–1622); boot logs that at the
 * caller (:492–494) when a non-default encoding was requested.
 * @param {string} gameType `bg2`, `bg2ee`, `iwd2`, `pst`, `bgee`, `iwdee`, …
 * @param {string} [encoding] `config.Encoding` (`default` when unset)
 * @returns {string} a decoder label (`UTF-8`, `ISO-8859-1`, `EUCKR`, `GBK`, `SJIS`, `BIG5`)
 */
export function textEncodingLabelFor(gameType, encoding = "default") {
	if (String(gameType).slice(-2) === "ee") return "UTF-8"; // Interface.cpp:1614–1618
	const table = UNHARDCODED_SHARED[`${String(encoding ?? "default")}.ini`];
	if (typeof table === "string") {
		return parseIni(table).getKeyAsString("encoding", "TLKEncoding", "ISO-8859-1");
	}
	return "ISO-8859-1"; // EncodingStruct default
}

/**
 * dialog.tlk string access, read synchronously on first use and memoised (TLKImporter::GetString
 * reads its FileStream on demand). `prefetchString` is the same read behind a promise for hosts
 * that still await.
 */
export function createTlkStringCache(
	filesystem,
	{ logger = mainLogger, languagePath = "lang/en_US", textEncoding = null, memoLimit = 4096 } = {},
) {
	const strings = new Map();
	const soundRefs = new Map();
	const entryFlags = new Map(); // the TLK entry type bits (1 text, 2 sound, 4 tokens)
	// PORT ADDITION (rule 21): upstream's TLKImporter caches nothing (TLKImporter.cpp:381–447
	// re-reads the table per call), so the memo is our convenience — and it must be bounded, or
	// every strref the game ever shows is retained for the session (wave-17 S1-05). Past the cap
	// the oldest strref is dropped and simply re-read on its next use.
	const TLK_MEMO_LIMIT = Math.max(1, memoLimit);
	function remember(map, key, value) {
		map.set(key, value);
		if (map.size > TLK_MEMO_LIMIT) map.delete(map.keys().next().value);
		return value;
	}
	// GemRB Interface.cpp:500–512: try <root>/dialog.tlk, then
	// <root>/<config.GameLanguagePath>/dialog.tlk — the EE multi-language
	// deployment. r1648 W10-SVC-1: the language dir used to be hardcoded to
	// `lang/en_US`, so any non-English install booted with no TLK at all and
	// therefore empty text for every string in the game. The charset is not a
	// property of the path: it is `Interface::TLKEncoding`, which LoadEncoding
	// fills (Interface.cpp:1611–1634), so boot passes that law in
	// (`textEncoding`, r2055). A standalone cache (tests, previews) keeps the
	// classic default when the caller names none.
	// The TLK is opened/parsed once and shared across all strref reads.
	let tlk;
	/** Where a talk table may be. The one of an expansion holds the texts of the game too (ADDON-1). */
	function talkTables(name) {
		const localized = `${languagePath.replace(/\/+$/u, "")}/${name}`;
		return [...addOnFolders("").map((folder) => `${folder}/${localized}`), name, localized];
	}
	function loadTlk() {
		if (tlk !== undefined) return tlk;
		tlk = null; // missing/invalid TLK degrades to empty strings
		const encoding =
			typeof textEncoding === "function" ? textEncoding() : (textEncoding ?? "windows-1252");
		for (const path of talkTables("dialog.tlk")) {
			let file;
			try {
				file = filesystem.openSync(path);
			} catch (err) {
				// rule-12 marked port addition (deliberate layout probe): classic root TLK absent → EE layout
				logTo(logger, LOG_LEVEL.DEBUG, "boot", `TLK probe ${path}: ${err?.message ?? err}`);
				continue;
			}
			try {
				tlk = parseTlkSync(file, { encoding });
				break;
			} catch (err) {
				file.close?.(); // invalid TLK: don't leak the handle
				// rule-12 marked port addition: invalid TLK at this path, trying the next
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"boot",
					`TLK parse failed {}: {}`,
					path,
					err?.message ?? err,
				);
			}
		}
		if (!tlk) {
			// Interface.cpp:510–512 — upstream ThrowException("Cannot find
			// Dialog.tlk."). The port degrades to empty strings instead of
			// aborting the boot, but says so loudly (rule 12): every string in
			// the game reads as "" from here on.
			logTo(
				logger,
				LOG_LEVEL.ERROR,
				"boot",
				`no dialog.tlk found (tried dialog.tlk and ${languagePath}/dialog.tlk) — every game string will be empty`,
			);
		}
		return tlk;
	}
	function getString(strref) {
		if (strings.has(strref)) return strings.get(strref);
		let text = "";
		let soundRef = "";
		const t = loadTlk();
		if (t) {
			const entry = t.getEntrySync(strref);
			if (entry) soundRef = entry.soundRef ?? "";
			if (entry) remember(entryFlags, strref, entry.flags);
			text = t.getStringSync(strref) ?? "";
		}
		// a voice line without words, such as a grunt, misses nothing (BG2:EE has 1,545)
		if (!text && !soundRef && strref > 0 && strref < 0xffffffff) {
			logger.warning("TLK", "missing text strref {} (dialog.tlk)", strref);
		}
		remember(strings, strref, text);
		remember(soundRefs, strref, soundRef);
		return text;
	}
	// --- alternate (female) talk table, dialogf.tlk (Interface.cpp:518–538) -------
	// TLKImporter::HasAltTLK (:426–430) is "the language id is not 0", i.e. every
	// localised install has one; English (0) has none. The ALTREF bit
	// (strref & 0x0100000) routes a lookup here (Interface.getString, :1367–1372).
	const altStrings = new Map();
	let altTlk; // undefined = not probed, null = absent
	function loadAltTlk() {
		if (altTlk !== undefined) return altTlk;
		altTlk = null;
		const main = loadTlk();
		if (!main?.language) return altTlk; // HasAltTLK() is false for English
		logTo(logger, LOG_LEVEL.MESSAGE, "Core", "Loading DialogF.tlk file...");
		const encoding =
			typeof textEncoding === "function" ? textEncoding() : (textEncoding ?? "windows-1252");
		for (const path of talkTables("dialogf.tlk")) {
			let file;
			try {
				file = filesystem.openSync(path);
			} catch (err) {
				// rule-12 marked port addition (deliberate layout probe)
				logTo(logger, LOG_LEVEL.DEBUG, "boot", `DialogF probe ${path}: ${err?.message ?? err}`);
				continue;
			}
			try {
				altTlk = parseTlkSync(file, { encoding });
				break;
			} catch (err) {
				file.close?.();
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"boot",
					`DialogF parse failed {}: {}`,
					path,
					err?.message ?? err,
				);
			}
		}
		if (!altTlk) {
			// Interface.cpp:524–529 — upstream keeps going on the main table, loudly.
			logTo(
				logger,
				LOG_LEVEL.ERROR,
				"Core",
				"Cannot find DialogF.tlk. Let us know which translation you are using.",
			);
			logTo(
				logger,
				LOG_LEVEL.ERROR,
				"Core",
				"Falling back to main TLK file, so female text may be wrong!",
			);
		}
		return altTlk;
	}
	/** HasAltTLK + a usable alt table (the fallback keeps the main one). */
	function hasAltTlk() {
		return Boolean(loadAltTlk());
	}
	/** The alternate table's text (a StringMgr lookup: no token resolution). */
	function getString2(strref) {
		if (altStrings.has(strref)) return altStrings.get(strref);
		let text = "";
		const t = loadAltTlk();
		if (t) text = t.getStringSync(strref) ?? "";
		if (!text && strref > 0 && strref < 0xffffffff && !t?.getEntrySync(strref)?.soundRef) {
			logger.warning("TLK", "missing text strref {} (dialogf.tlk)", strref);
		}
		remember(altStrings, strref, text);
		return text;
	}
	return {
		prefetchString: async (strref) => getString(strref),
		getString,
		getString2,
		hasAltTlk,
		/** TLKImporter.cpp:83 — the opened dialog.tlk's language word (`Language`). */
		getLanguage: () => loadTlk()?.language ?? 0,
		/** Raw TLK entry header and text (TLKImporter.cpp:381–399,432–447). */
		getEntry: (strref) => {
			const text = getString(strref);
			if (!entryFlags.has(strref)) return null;
			return { text, flags: entryFlags.get(strref), soundRef: soundRefs.get(strref) };
		},
		getSoundRef: (strref) => {
			if (!soundRefs.has(strref)) getString(strref);
			return soundRefs.get(strref) ?? "";
		},
		/** PORT ADDITION (rule 21): the memo sizes, so the bound is pin-able and observable. */
		cacheSizes: () => ({
			strings: strings.size,
			soundRefs: soundRefs.size,
			entryFlags: entryFlags.size,
			altStrings: altStrings.size,
			limit: TLK_MEMO_LIMIT,
		}),
	};
}

/**
 * `fopen(path, "wb")` for the GemRB.log writer (Logging.cpp:101–117). The host filesystem's
 * sync write is the platform seam (VFS writeFileSync/appendFileSync → the injected adapter);
 * creating the file with zero bytes is the "wb" truncation that decides whether the open
 * succeeded, so a refused path (read-only mount, missing directory) returns null and
 * addGemRBLog tries CachePath. Chunks wait in `pending` until `flush` writes them at the file
 * position, exactly like a stdio FILE* (wave-14 S2-01).
 */
/**
 * GameCheck.HasMod's weidu.log read (GameCheck.py:92–116). Upstream is Python's blocking
 * `open()`; the JS shape of a blocking read is the platform filesystem's synchronous
 * contract — `openSync`/`readSync`, the one ResourceManager itself uses — and weidu.log is
 * latin-1 text, the decoder the module's doc names. A missing file (or a filesystem without
 * the sync pair) answers null, which is the caller's own "not present" path, and says so at
 * DEBUG (rule 12) instead of throwing into a GUI script.
 * @param {{openSync?: (path: string) => {size: number, readSync: (o: number, n: number) => Uint8Array}|null}} filesystem
 * @returns {(path: string) => string|null}
 */
export function createLooseTextReader(filesystem) {
	return (path) => {
		try {
			const file = filesystem?.openSync?.(path);
			if (!file) return null;
			return new TextDecoder("latin1").decode(file.readSync(0, file.size));
		} catch (error) {
			Log(LogLevel.DEBUG, "GUIScript", "readTextFile: {} ({})", path, error?.message ?? error);
			return null;
		}
	};
}
