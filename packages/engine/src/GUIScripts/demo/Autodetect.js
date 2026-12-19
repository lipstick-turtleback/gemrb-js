// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/demo/Autodetect.py — the GemRB demo's contribution to `GameType=auto`.
//
// Three PNG screens and the riddler dialog that only GemRB's own GPL demo ships earn a
// priority-110 hint (`demo/Autodetect.py:9–17`). This is GemRB's demo game, not BG2's
// classic demo (that one is `bg2` with `BG2Demo` set, `Autodetect.js`).
//
// The port runs the module body through `detect()` (the hint is computed once the game path
// is known) rather than at import, for the reason recorded in `AutodetectCommon.js`.

import { checkFiles } from "../AutodetectCommon.js";
import { RES } from "../ieRestype.js";

/** demo/Autodetect.py:9–14. */
export const FILES = Object.freeze([
	["itinfwin", "png", RES.RES_PNG],
	["mapwinbg", "png", RES.RES_PNG],
	["worldmap", "png", RES.RES_PNG],
	["riddler", "dlg", RES.RES_DLG],
]);

/**
 * The module body (demo/Autodetect.py:16–17).
 * @param {object} svc the GUI-script facade
 * @param {(files: Iterable<unknown[]>) => boolean} [check] the probe, for tests
 */
export function detect(svc, check = (files) => checkFiles(svc, files)) {
	if (!check(FILES)) return;
	svc?.AddGameTypeHint?.("demo", 110);
}
