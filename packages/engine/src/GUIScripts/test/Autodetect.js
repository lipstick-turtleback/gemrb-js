// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/test/Autodetect.py — GemRB's test game's contribution to
// `GameType=auto`.
//
// One file, PALETTE0.PNG, listed twice because "python insists on at least two entries"
// (`test/Autodetect.py:9–13`), earns a priority-110 hint (`:15–16`). The duplicate is kept so
// the probe sequence matches upstream's.
//
// The port runs the module body through `detect()` (the hint is computed once the game path
// is known) rather than at import, for the reason recorded in `AutodetectCommon.js`.

import { checkFiles } from "../AutodetectCommon.js";
import { RES } from "../ieRestype.js";

/** test/Autodetect.py:10–13. */
export const FILES = Object.freeze([
	["PALETTE0", "PNG", RES.RES_PNG],
	["PALETTE0", "PNG", RES.RES_PNG],
]);

/**
 * The module body (test/Autodetect.py:15–16).
 * @param {object} svc the GUI-script facade
 * @param {(files: Iterable<unknown[]>) => boolean} [check] the probe, for tests
 */
export function detect(svc, check = (files) => checkFiles(svc, files)) {
	if (!check(FILES)) return;
	svc?.AddGameTypeHint?.("test", 110);
}
