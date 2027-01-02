// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — one profile for each game that needs corrections of its own.
//
// Upstream's own checks (`GameCheck.IsBG2EE ()` and the like) stay where upstream has them. What this port
// corrects beyond that differs from game to game, since each has its own window files, art and texts. Those
// corrections are data here, and the shared code asks for them by name, never for the game
// (engine-docs mechanics/runtime/per-game-corrections.md; `npm run check:games`).

import { isPlainIcon as isPlainIn, profileFor } from "@gemrb-js/game-profiles";
import { isBG2OrEE } from "../GUIScripts/GameCheck.js";

export const gameProfile = (svc) => profileFor(svc?.gameType);

/** Is this small picture a part of the panel in the running game, and no thing that lies on it (ICONRULE-1)? */
export const isPlainIcon = (svc, resRef) => isPlainIn(gameProfile(svc), resRef);

/** Does this game take the correction with that ledger id? */
export const corrects = (svc, id) => gameProfile(svc).corrections.has(id);

/**
 * Are the window files of this game laid out like those of BG2? Upstream asks for BG2 in these places and
 * leaves BG1:EE out, though its files have the same controls at the same numbers (BG2PAGES-1).
 */
export const hasBG2Pages = (svc) => isBG2OrEE(svc) || corrects(svc, "BG2PAGES-1");

/**
 * A string number that a script names, for the running game. The scripts are written for BG2, and
 * each Enhanced Edition keeps the same texts at other numbers. Only for numbers in the code: one that comes
 * from a file of the game is right already.
 */
export const textRef = (svc, ref) => gameProfile(svc).texts?.[ref] ?? ref;
