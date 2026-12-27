// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — one profile for each game that needs corrections of its own.
//
// Upstream's own checks (`GameCheck.IsBG2EE ()` and the like) stay where upstream has them. What this port
// corrects beyond that differs from game to game, since each has its own window files, art and texts. Those
// corrections are data here, and the shared code asks for them by name, never for the game
// (engine-docs mechanics/runtime/per-game-corrections.md; `npm run check:games`).

import { isBG2OrEE } from "../GUIScripts/GameCheck.js";
import { bg2ee } from "./bg2ee.js";
import { bgee } from "./bgee.js";
import { iwd2 } from "./iwd2.js";
import { iwdee } from "./iwdee.js";

/**
 * @typedef {object} GameProfile
 * @property {ReadonlySet<string>} corrections ledger ids of the corrections this game takes
 * @property {ReadonlySet<string>} [missingBars] missing scroll bar art that can use the default template
 * @property {Readonly<Record<string, Record<string, {from: string, to: string}>>>} [labelFonts] pack → "window:control" → font substitution
 * @property {Readonly<Record<number, number>>} [texts] string number of BG2:EE → that of the same text here
 * @property {Readonly<Record<string, Record<string, number>>>} [captions] window file → "window:label" → its string
 * @property {Readonly<Record<string, Place[]>>} [places] page → where its controls go
 * @property {Readonly<Record<string, Record<string, [number, number]>>>} [textMargins] window file →
 *   "window:control" → what the margin lacks on the left and at the top
 * @property {Readonly<Record<string, {trough: number, slider: number}>>} [barFrames] picture file of a scroll bar → its rod and knob
 * @property {Readonly<Record<string, Record<string, number[]>>>} [bars] window file → "window:scroll bar" → its place:
 *   x, y, height, in the window (BARPLACE-1)
 * @property {Readonly<Record<string, number>>} [sliderEnds] bar → the last place of its knob
 * @property {Readonly<Record<string, number[]>>} [portraits] frame → its opening, x, y, width, height
 * @property {Readonly<Record<string, object[]>>} [customPortraitTexts] window file → the page's explanations
 * @property {ReadonlyArray<Array>} [unusedVideo] settings of the graphics page that mean nothing here
 * @property {number} [versionRise] how far above the foot of the start windows the version stands
 * @property {Readonly<{levelUp: number, creation: number}>} [barMiddles] the middle of the black bar over the points
 * @property {number} [levelUpShift] how far the list of weapons moves on the level-up page (POINTBAR-1)
 * @property {number} [skillPost] x of the post in the picture of the level-up page, between the names and the buttons of the skills
 * @property {Readonly<{left: number, width: number, row: number}>} [bookStrip] the paper strip of the mage book
 * @property {readonly number[]} [hints] the hints of the load screen, where the table names other texts (LOADHINT-1)
 * @property {Readonly<{first: number, refs: number[]}>} [chapters] the names of the chapters
 */

/** @typedef {[id: number, x: number|null, y: number|null, w?: number|null, h?: number|null]} Place null keeps the file's */

/** @type {GameProfile} A game without a profile takes no correction. */
const NONE = Object.freeze({ corrections: new Set() });

const PROFILES = Object.freeze({ bg2ee, bgee, iwdee, iwd2 });

/** @returns {GameProfile} the profile of the running game */
export function gameProfile(svc) {
	const type = svc?.gameType;
	return Object.hasOwn(PROFILES, type) ? PROFILES[type] : NONE;
}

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
