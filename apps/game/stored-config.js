// SPDX-License-Identifier: GPL-2.0-or-later
// The browser's copy of gem-baldur.ini. GemRB writes its settings to that file and reads them at
// the next start (Interface.cpp:432–447, 2384–2425); a page may not write into the game folder, so
// the same text is kept in browser storage and handed to bootEngine as `config.iniText`.

import { mainLogger, UNHARDCODED_SHARED } from "@grb/engine";

const CONFIG_KEY = "grb.config.ini";
/** The key used before the whole file was kept: a JSON object with about 30 of the settings. */
const OLD_CONFIG_KEY = "grb.gameplayOptions";

/**
 * What the page starts with when nothing was saved yet (owner, 2026-12-23): GemRB's defaults, with
 * music and effects quieter than its 100. The engine takes every other value from `defaults.ini`.
 */
export const FIRST_CONFIG = "[Program Options]\nVolume Music = 50\nVolume SFX = 65\n";

/** The old settings written into GemRB's defaults, which hold the section of each key. */
function oldConfigText(json) {
	const saved = JSON.parse(json);
	// The old code could store the unset difficulty 0 without anybody choosing it (DIFFSTART-1).
	if (saved?.["Difficulty Level"] === 0) delete saved["Difficulty Level"];
	return UNHARDCODED_SHARED["defaults.ini"].replace(/^([^=;[\n]+?)\s*=\s*-?\d+/gmu, (line, key) =>
		Number.isSafeInteger(saved?.[key]) && saved[key] >= 0 ? `${key} = ${saved[key]}` : line,
	);
}

/** @returns {string | null} the settings text, or null when nothing was saved yet */
export function readStoredConfig(storage = () => globalThis.localStorage) {
	try {
		const store = storage(); // reading the property itself can throw in a private window
		const text = store.getItem(CONFIG_KEY);
		if (text !== null) return text;
		const old = store.getItem(OLD_CONFIG_KEY);
		return old === null ? null : oldConfigText(old);
	} catch (error) {
		mainLogger.warning("Config", "Could not restore the settings: {}", error.message);
		return null;
	}
}

/** @returns {boolean} whether the settings were stored; a failure is logged */
export function writeStoredConfig(text, storage = () => globalThis.localStorage) {
	if (!text) {
		mainLogger.warning("Config", "Could not save the settings: the engine gave no text");
		return false;
	}
	try {
		storage().setItem(CONFIG_KEY, text);
		return true;
	} catch (error) {
		mainLogger.warning("Config", "Could not save the settings: {}", error.message);
		return false;
	}
}
