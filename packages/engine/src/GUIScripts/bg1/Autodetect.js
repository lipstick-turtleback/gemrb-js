// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg1/Autodetect.py — BG1's contribution to `GameType=auto`.
//
// The three start-up files every Infinity Engine game shares earn a priority-80 hint
// (`bg1/Autodetect.py:9–17`). Every richer game also carries them, which is why the weight is
// the lowest: BG2 (90), IWD (90/95), IWD2/PST (100) outvote it on their own installs.
//
// The port runs the module body through `detect()` (the hint is computed once the game path
// is known) rather than at import, for the reason recorded in `AutodetectCommon.js`.

import { checkFiles } from "../AutodetectCommon.js";
import { RES } from "../ieRestype.js";

/** bg1/Autodetect.py:9–13. */
export const FILES = Object.freeze([
	["START", "CHU", RES.RES_CHU],
	["STARTPOS", "2DA", RES.RES_2DA],
	["STARTARE", "2DA", RES.RES_2DA],
]);

/**
 * The module body (bg1/Autodetect.py:16–17).
 * @param {object} svc the GUI-script facade
 * @param {(files: Iterable<unknown[]>) => boolean} [check] the probe, for tests
 */
export function detect(svc, check = (files) => checkFiles(svc, files)) {
	if (!check(FILES)) return;
	svc?.AddGameTypeHint?.("bg1", 80);
}
