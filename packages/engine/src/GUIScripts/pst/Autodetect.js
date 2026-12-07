// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/Autodetect.py — PST's contribution to `GameType=auto`.
//
// Six files earn the game a priority-100 hint (`pst/Autodetect.py:9–21`): the three start-up
// files every Infinity Engine game shares (START.CHU, STARTPOS.2DA, STARTARE.2DA) and then
// the three PST-only ones — VAR.VAR, RESDATA.INI and BEAST.INI. The last two are INI files,
// not the BESTIARY resource the engine reads through GAM/BEAST.INI at runtime, which is why
// the tuple carries RES_INI for both.
//
// The port runs the module body through `detect()` (the hint is computed once the game path
// is known) rather than at import, for the reason recorded in `AutodetectCommon.js`.

import { checkFiles } from "../AutodetectCommon.js";
import { RES } from "../ieRestype.js";

/** pst/Autodetect.py:9–17 — the six files that make this PST. */
export const FILES = Object.freeze([
	["START", "CHU", RES.RES_CHU],
	["STARTPOS", "2DA", RES.RES_2DA],
	["STARTARE", "2DA", RES.RES_2DA],

	["VAR", "VAR", RES.RES_VAR],
	["RESDATA", "INI", RES.RES_INI],
	["BEAST", "INI", RES.RES_INI],
]);

/**
 * The module body (pst/Autodetect.py:20–21).
 * @param {object} svc the GUI-script facade
 * @param {(files: Iterable<unknown[]>) => boolean} [check] the probe, for tests
 */
export function detect(svc, check = (files) => checkFiles(svc, files)) {
	if (!check(FILES)) return; // :20
	svc?.AddGameTypeHint?.("pst", 100); // :21
}
