// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd/Autodetect.py — IWD's contribution to `GameType=auto`.
//
// The three shared start-up files plus EXPTABLE.2DA and MUSIC.2DA make IWD
// (`iwd/Autodetect.py:9–16`). CHMB1A1.BAM and TRACKING.2DA on top make Heart of Winter
// (`:18–21`), hinted at 95; plain IWD gets 90 (`:23–27`). IWD2 carries all seven too but
// outvotes both with its own 100 (`iwd2/Autodetect.js`).
//
// The port runs the module body through `detect()` (the hint is computed once the game path
// is known) rather than at import, for the reason recorded in `AutodetectCommon.js`.

import { checkFiles } from "../AutodetectCommon.js";
import { RES } from "../ieRestype.js";

/** iwd/Autodetect.py:9–16. */
export const FILES = Object.freeze([
	["START", "CHU", RES.RES_CHU],
	["STARTPOS", "2DA", RES.RES_2DA],
	["STARTARE", "2DA", RES.RES_2DA],

	["EXPTABLE", "2DA", RES.RES_2DA],
	["MUSIC", "2DA", RES.RES_2DA],
]);

/** iwd/Autodetect.py:18–21 — Heart of Winter's extra files. */
export const FILES_HOW = Object.freeze([
	["CHMB1A1", "BAM", RES.RES_BAM],
	["TRACKING", "2DA", RES.RES_2DA],
]);

/**
 * The module body (iwd/Autodetect.py:23–27).
 * @param {object} svc the GUI-script facade
 * @param {(files: Iterable<unknown[]>) => boolean} [check] the probe, for tests
 */
export function detect(svc, check = (files) => checkFiles(svc, files)) {
	if (!check(FILES)) return;
	if (check(FILES_HOW)) svc?.AddGameTypeHint?.("how", 95);
	else svc?.AddGameTypeHint?.("iwd", 90);
}
