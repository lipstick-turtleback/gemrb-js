// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: pure data. Only the registry knows the names of individual games.
import { bg2ee } from "./bg2ee.js";
import { bgee } from "./bgee.js";
import { iwd2 } from "./iwd2.js";
import { iwdee } from "./iwdee.js";
import { pstee } from "./pstee.js";

/**
 * @typedef {object} GameProfile
 * @property {Record<string, {rows?: Record<string,string>, columns?: Record<string,string>}>} [tableAliases] missing 2DA names by table and axis
 * @property {boolean} [selfContainedClock] the animation already paints the whole clock
 * @property {boolean} [extendedSpellControls] spell and ability selection uses controls 41–43
 * @property {number} [effectColumns] status icons per row
 * @property {boolean} [staticLoadArt] loading artwork is part of the window
 * @property {boolean} [postDialogue] party dismissal uses POST_DIALOG_FILE
 * @property {string} [countFont] action button count font
 * @property {boolean} [animationRates] use the game's movement INIs with its stock rate table
 * @property {ReadonlyArray<{resref: string, fontName: string, pxSize: number, lineHeight?: number}>} [extraFonts] fonts that fonts.2da does not list
 * @property {Readonly<Record<string, number>>} [faceSizes] TrueType face → its size in px, where fonts.2da's is wrong (TITLEFONT-1)
 * @property {readonly string[]} [plainIcons] sets of icon-outlines.js that are a part of the panel here, without a dark line (ICONRULE-1)
 * @property {boolean} [smoothLetters] the game has picture fonts only: draw like letters in their places (OUTLINELETTERS-1)
 * @property {Record<string,number>} [dayParts] day and night token references
 * @property {boolean} [skillCaptions] take skill captions from skills.2da
 * @property {boolean} [splitStealth] separate hiding from moving silently
 * @property {boolean} [fullResistances] show the extended resistance list
 * @property {boolean} [bioInSpeechTable] use the standard biography slot and editing controls
 * @property {boolean} [classBiographies] CLASTEXT.2DA has the first biography of a hero (CLASSBIO-1)
 * @property {{danceTip: number, wildMage: number[], messages: Record<string, number>}} [tableTexts] texts of BG2:EE's tables under the game's own numbers
 * @property {boolean} [armourLock] armour changes are refused in combat
 * @property {string} [deathMovie] party-death movie resref (EE games renamed upstream's "deathand" to "death")
 * @property {Record<string, number|null>} [loadScreenControls] role → control id in the game's GUILS window
 *   (progress, hint, picture); null skips that role with a rule-12 log
 * @property {string} [protagonistMode] "team" (iwd/Game.py:16 — the whole party must fall) or unset for
 *   bg2's "yes" (Game.py:22 — the hero's death ends the game)
 * @property {boolean} [enterGameSaveDir] iwd/Game.py:17 calls GUICommon.SetSaveDir before the message window
 * @property {boolean} [enterGameUnpause] iwd/Game.py:19 calls GamePause(0, 0) after loading the message window
 * @property {number} [expansionLevel] iwd/Game.py:24 upgrades saves straight to this level (no ToB chain)
 * @property {ReadonlySet<string>} corrections ledger ids of the corrections this game takes
 * @property {ReadonlySet<string>} [missingBars] missing scroll bar art that can use the default template
 * @property {Readonly<{from: string, to: string, width: number, height: number}>} [pageFont] the font of a box of text at least that large
 * @property {Readonly<Record<string, Record<string, {from: string, to: string}>>>} [labelFonts] pack → "window:control" → font substitution
 * @property {Readonly<Record<number, number>>} [texts] string number of BG2:EE → that of the same text here
 * @property {Readonly<Record<string, Record<string, number>>>} [captions] window file → "window:label" → its string
 * @property {Readonly<Record<string, Place[]>>} [places] page → where its controls go
 * @property {Readonly<Record<string, Record<string, [number, number, number?, number?]>>>} [textMargins] window file →
 *   "window:control" → what the margin lacks on the left, at the top, at the bottom and on the right
 * @property {readonly number[]} [textRoom] the same for every other box of text with room for more than two lines (TEXTROOM-1)
 * @property {Readonly<Record<string, {trough: number, slider: number}>>} [barFrames] picture file of a scroll bar → its rod and knob
 * @property {Readonly<Record<string, Record<string, number[]>>>} [bars] window file → "window:scroll bar" → its place:
 *   x, y, height, in the window (BARPLACE-1)
 * @property {Readonly<Record<string, Record<string, number>>>} [planks] window file → "window:label" → y of the middle of
 *   the plank painted behind that label (PLANK-1)
 * @property {Readonly<Record<string, number>>} [sliderEnds] bar → the last place of its knob
 * @property {Readonly<Record<string, number[]>>} [portraits] frame → its opening, x, y, width, height
 * @property {Readonly<Record<string, object[]>>} [customPortraitTexts] window file → the page's explanations
 * @property {ReadonlyArray<Array>} [unusedVideo] settings of the graphics page that mean nothing here
 * @property {Readonly<Record<string,Array<[number,number,number,string|null,number|string]>>>} [optionRows] box, buddy, caption, setting (null disables), help
 * @property {Readonly<Record<number,string>>} [optionHelp] descriptions missing from the string table
 * @property {[string, number]} [optionsSprite] picture and row of the additional options button, those of Return beside it
 * @property {{x: number, y: number, w: number, h: number}} [itemPlate] the middle and the size of the plate for the name of an item (ITEMNAME-1)
 * @property {Readonly<Record<string, string>>} [plainFonts] font of a label → the one shown instead (PLAINLABEL-1)
 * @property {Readonly<Record<string, Record<string, readonly [number, number]>>>} [labelShifts] window file → "window:label" → how far the label moves to the middle of its plate (LABELPLATE-1)
 * @property {boolean} [spellPlate] the page of a spell has a plate for the name, under its title
 * @property {Readonly<Record<string, number>>} [surgeTexts] BG2:EE's number of each wild surge message → the game's own
 * @property {readonly string[]} [creatures] rows of avatars.2da for creatures that only this game has (IWDCREATURE-1)
 * @property {ReadonlyArray<readonly number[]>} [creatureStances] animation, pose without art, the pose drawn instead
 * @property {HitSounds} [hitSounds] what a hit sounds like in a game without dmgtypes.2da (HITSOUND-1)
 * @property {Readonly<Record<number, StrikeLimit>>} [strikeLimits] number of a projectile → whom its area strikes at most (STRIKELIMIT-1)
 * @property {readonly number[]} [defaultActions] the first three buttons of the action bar, where a hero's own follow (SAVEBAR-1)
 * @property {Record<string,number[]>} [modalMessages] beginning and end of each modal action
 * @property {Record<string,number[]>} [inventoryEmblems] centres painted into the inventory background instead of a separate picture
 * @property {number} [mageSlots] known spells in the larger mage grid
 * @property {number} [preparedSlots] number of consecutive slots in the original book grid
 * @property {string} [newGameScript] GUI script New Game leads to, in place of `CharGen`
 * @property {boolean} [campaignChooser] the game's `Start` opens a choice of campaigns, so its menu has a way back
 * @property {string} [expansionXP] row of STARTARE.2DA with the experience of a character who begins in the expansion
 * @property {readonly {name: string, unless?: string}[]} [openingGlobals] variables set when a game is entered without them
 * @property {readonly number[]} [startVersion] version label in the campaign chooser, x, y, width and height
 * @property {number} [versionRise] how far above the foot of the start windows the version stands
 * @property {Record<number, {names: number[], points: number[], press: number[], pairs: number[][]}>} [skillRows] the controls of the
 *   rows of skills, by LUSKILLS_TYPE_* (2 creation, 4 second class), in a game with more of them than upstream counts (SKILLROW7-1)
 * @property {Readonly<{levelUp: number, creation?: number}>} [barMiddles] the middle of the black bar over the points
 * @property {{names: number, buttons: number, bar: number}} [creationShift] the same for the page of weapons of a new character
 * @property {{names: number, buttons: number, bar: number}} [dualClassShift] the same as levelUpShift, for the page of weapons
 *   of a second class, whose bar stood on the post between the panels
 * @property {{names: number, buttons: number, bar: number}} [levelUpShift] how far the parts of the list of weapons move on the
 *   level-up page, so that its bar stands midway between the buttons and the frame (POINTBAR-1)
 * @property {{covers: {to: number[], from: number[], rows: number}[], text?: number[], bar?: number[]}} [skillRoom] the pieces
 *   of the level-up page that cover what it paints around its skills, and where the description of a weapon and its bar go then
 *   (SKILLROOM-1)
 * @property {number} [prologue] the name of chapter 0 in the journal (PROLOGUE-1)
 * @property {Readonly<{left: number, width: number, row: number}>} [bookStrip] the paper strip of the mage book
 * @property {readonly number[]} [hints] the hints of the load screen, where the table names other texts (LOADHINT-1)
 * @property {readonly number[]} [staleHints] hints of the table that are not true in this game (LOADHINT-1)
 * @property {Readonly<{first: number, refs: number[]}>} [chapters] the names of the chapters
 */

/**
 * @typedef {object} StrikeLimit one of the first three, and who is out of the question
 * @property {[count: number|"caster", sides: number]} [levels] dice for the sum of their levels, one for each level of the caster
 * @property {[count: number, sides: number]} [creatures] dice for their number
 * @property {number} [hitPoints] the sum of their hit points
 * @property {number} [most] nobody with more levels or hit points than this
 * @property {readonly number[]} [general] only creatures of these kinds, of GENERAL.IDS
 * @property {readonly number[]} [not] none of these kinds
 */

/**
 * @typedef {object} HitSounds
 * @property {Record<string, string>} sounds word of a type of damage → its sound, `*` for none
 * @property {Record<number, {name: string, takes: Record<string, number>}>} weapons type of damage → what H_ names it, and its recordings
 * @property {Record<string, string>} armors first letter of the picture of an armor → what H_ names it
 * @property {readonly string[]} bodies what H_ names a body without armor, by the size of its circle from 1
 * @property {readonly number[]} bones animations that rattle
 */

/** @typedef {[id: number, x: number|null, y: number|null, w?: number|null, h?: number|null]} Place null keeps the file's */

/** @type {GameProfile} A game without a profile takes no correction. */
const NONE = Object.freeze({ corrections: new Set() });

const PROFILES = Object.freeze({ bg2ee, bgee, iwdee, iwd2, pstee });

export { ICON_SETS, isPlainIcon } from "./icon-outlines.js";

/** @returns {GameProfile} the profile of the running game */
export function profileFor(type) {
	return Object.hasOwn(PROFILES, type) ? PROFILES[type] : NONE;
}
