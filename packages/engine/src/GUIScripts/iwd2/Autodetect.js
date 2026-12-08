// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Autodetect.py — IWD2's contribution to `GameType=auto`.
//
// Eight files earn the game a priority-100 hint (`iwd2/Autodetect.py:9–24`): the three
// start-up files every Infinity Engine game shares, then EXPTABLE.2DA, MUSIC.2DA,
// CHMB1A1.BAM and TRACKING.2DA — tables and a movie that only IWD2 ships — and finally
// SUBRACES.2DA, which is the one file BG2 does not have at all.
//
// The port runs the module body through `detect()` (the hint is computed once the game
// path is known) rather than at import, for the reason recorded in `AutodetectCommon.js`.

import { checkFiles } from "../AutodetectCommon.js";
import { RES } from "../ieRestype.js";

/** iwd2/Autodetect.py:9–20 — the eight files that make this IWD2. */
export const FILES = Object.freeze([
	["START", "CHU", RES.RES_CHU],
	["STARTPOS", "2DA", RES.RES_2DA],
	["STARTARE", "2DA", RES.RES_2DA],

	["EXPTABLE", "2DA", RES.RES_2DA],
	["MUSIC", "2DA", RES.RES_2DA],
	["CHMB1A1", "BAM", RES.RES_BAM],
	["TRACKING", "2DA", RES.RES_2DA],

	["SUBRACES", "2DA", RES.RES_2DA],
]);

/**
 * The module body (iwd2/Autodetect.py:22–24).
 * @param {object} svc the GUI-script facade
 * @param {(files: Iterable<unknown[]>) => boolean} [check] the probe, for tests
 */
export function detect(svc, check = (files) => checkFiles(svc, files)) {
	if (!check(FILES)) return; // :23
	svc?.AddGameTypeHint?.("iwd2", 100); // :24
}
