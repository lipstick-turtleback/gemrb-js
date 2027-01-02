// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/Autodetect.py — BG2's contribution to `GameType=auto`.
//
// The flat `GUIScripts/` directory in this port **is** BG2's (`boot/texts.js:50`: the flat table
// holds the bg2 scripts the port was built against), which is why this file has no `bg2/`
// prefix while IWD2's lives in its own directory.
//
// The module body upstream runs at import (`bg2/Autodetect.py:9–29`): five files that only
// BG2 ships — START.CHU, STARTPOS.2DA, STARTARE.2DA, KITLIST.2DA, SONGLIST.2DA — earn the
// game a priority-90 hint, and the two loose TTFs of the classic demo (`benevent`,
// `feine22`) then set `GemRB.BG2Demo`, which the scripts read as a plain module attribute.
//
// The port runs the body through `detect()` instead of at import (every GUI module is
// imported once at boot; the hint must be computed when the game path is known), and keeps
// `BG2Demo` as module state with the getter boot reads.

import { checkFiles } from "./AutodetectCommon.js";
import { RES } from "./ieRestype.js";

/** bg2/Autodetect.py:9–16 — the five files that make this BG2. */
export const FILES = Object.freeze([
	["START", "CHU", RES.RES_CHU],
	["STARTPOS", "2DA", RES.RES_2DA],
	["STARTARE", "2DA", RES.RES_2DA],
	["KITLIST", "2DA", RES.RES_2DA],
	["SONGLIST", "2DA", RES.RES_2DA],
]);

/**
 * bg2/Autodetect.py:18–23 — the demo's two fonts, probed with a dud resource type because
 * both are found through the file dictionary and never through the game data.
 */
export const DEMO_FILES = Object.freeze([
	["benevent", "TTF", 1],
	["feine22", "TTF", 1],
]);

/** bg2/Autodetect.py:25 — `GemRB.BG2Demo`, False until the demo fonts are seen. */
let bg2Demo = false;

/**
 * The module body (bg2/Autodetect.py:9–29).
 * @param {object} svc the GUI-script facade
 * @param {(files: Iterable<unknown[]>) => boolean} [check] the probe, for tests
 */
export function detect(svc, check = (files) => checkFiles(svc, files)) {
	bg2Demo = false;
	if (!check(FILES)) return; // :26–27
	svc?.AddGameTypeHint?.("bg2", 90);
	if (check(DEMO_FILES)) bg2Demo = true; // :28–29
}

/** `GemRB.BG2Demo` — read by boot to pick the demo's data overrides. */
export function isBg2Demo() {
	return bg2Demo;
}

/** Reset the module state — test isolation only. */
export function resetBg2Autodetect() {
	bg2Demo = false;
}
