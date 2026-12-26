// SPDX-License-Identifier: GPL-2.0-or-later
// The browser's copy of gem-baldur.ini. GemRB writes its settings to that file and reads them at
// the next start (Interface.cpp:432–447, 2384–2425); a page may not write into the game folder, so
// the same text is kept in browser storage and handed to bootEngine as `config.iniText`.

import { AUTOPAUSE, mainLogger, UNHARDCODED_SHARED } from "@gemrb-js/engine";

const CONFIG_KEY = "grb.config.ini";
/** The key used before the whole file was kept: a JSON object with about 30 of the settings. */
const OLD_CONFIG_KEY = "grb.gameplayOptions";

/**
 * An enemy, a trap, a serious wound, a death. In twenty seconds of a fight "attacked" and "hit" would
 * stop the game 13 to 28 times each, "end of round" up to 10 and "weapon unusable" up to 5 times.
 */
const FIRST_PAUSES = [AUTOPAUSE.ENEMY, AUTOPAUSE.TRAP, AUTOPAUSE.WOUNDED, AUTOPAUSE.DEAD].reduce(
	(bits, flag) => bits | (1 << flag),
	0,
);

/**
 * What the page starts with when nothing was saved yet (owner, 2026-12-24 and 25). The engine takes every
 * other value from GemRB's `defaults.ini`. Why each was chosen: packages/engine-docs/mechanics/interface/options-window.md
 */
export const FIRST_CONFIG = `[Program Options]
Display Movie Subtitles = 1
Display Subtitles = 1
Tooltips = 20 ; half a second
Volume Ambients = 50 ; a brook is no louder than a sword
Volume Movie = 70 ; not twice as loud as the music before it
Volume Music = 50
Volume SFX = 50
[Game Options]
Always Dither = 1 ; who stands behind a wall stays visible
Auto Pause State = ${FIRST_PAUSES}
Bored Timeout = 3000 ; GemRB's own value when the key is missing
Cheats = 0 ; one ctrl and a letter would be enough to spoil a game
Difficulty Level = 1 ; Normal
Gore = 1 ; as the original game starts (owner)
Subtitles = 1
[Graphics]
Zoom Lock = 0
`;

/** First line of every stored text, an INI comment. A text without one is the oldest. */
const stamp = (version) => `; stored settings, version ${version}\n`;
const VERSION = 4;

/** Values an older version wrote without anybody choosing them, dropped or put right once. */
function forgetUnchosen(text) {
	if (text.startsWith(stamp(VERSION))) return text;
	// INFRAOPT-1: every text holds GemRB's 1, which never had an effect.
	const unseen = text.replace(/^Infravision\s*=\s*1\b/mu, "Infravision = 0");
	if (text.startsWith(stamp(3))) return unseen;
	// ZOOMLOCK-1: until 2026-12-24 the page started with GemRB's own lock (defaults.ini:69) and
	// stored it with every other setting, so the wheel went on moving the view instead of zooming.
	const unlocked = unseen.replace(/^Zoom Lock\s*=\s*1\b/mu, "Zoom Lock = 0");
	if (text.startsWith(stamp(2))) return unlocked;
	// KEYSCROLL-1: the text holds 64, the old default, or 0, which opening Gameplay Options wrote by
	// itself; the engine ignored both. Without the line it takes the default.
	return unlocked.replace(/^Keyboard Scroll Speed\s*=\s*(?:0|64)\s*$\n?/mu, "");
}

/** The old settings written into GemRB's defaults, which hold the section of each key. */
function oldConfigText(json) {
	const saved = JSON.parse(json);
	// The old code could store the unset difficulty 0 without anybody choosing it (DIFFSTART-1).
	if (saved?.["Difficulty Level"] === 0) delete saved["Difficulty Level"];
	if ([0, 64].includes(saved?.["Keyboard Scroll Speed"])) delete saved["Keyboard Scroll Speed"];
	return UNHARDCODED_SHARED["defaults.ini"].replace(/^([^=;[\n]+?)\s*=\s*-?\d+/gmu, (line, key) =>
		Number.isSafeInteger(saved?.[key]) && saved[key] >= 0 ? `${key} = ${saved[key]}` : line,
	);
}

/** @returns {string | null} the settings text, or null when nothing was saved yet */
export function readStoredConfig(storage = () => globalThis.localStorage) {
	try {
		const store = storage(); // reading the property itself can throw in a private window
		const text = store.getItem(CONFIG_KEY);
		if (text !== null) return forgetUnchosen(text);
		const old = store.getItem(OLD_CONFIG_KEY);
		return old === null ? null : forgetUnchosen(oldConfigText(old));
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
		storage().setItem(CONFIG_KEY, stamp(VERSION) + text);
		return true;
	} catch (error) {
		mainLogger.warning("Config", "Could not save the settings: {}", error.message);
		return false;
	}
}
