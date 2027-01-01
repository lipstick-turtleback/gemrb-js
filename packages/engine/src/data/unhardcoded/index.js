// SPDX-License-Identifier: GPL-2.0-or-later
// Upstream: unhardcoded/ (vendored GemRB engine tables, not game data)
/**
 * Vendored GemRB unhardcoded/ engine tables (see sibling files for
 * provenance; scripts/vendor-unhardcoded.mjs regenerates them).
 * Mounted as lowest-priority resource sources by createGameSources().
 *
 * @module data/unhardcoded
 */

export { UNHARDCODED_BG1 } from "./bg1.js";
export { UNHARDCODED_BG2 } from "./bg2.js";

import { UNHARDCODED_BG2EE as bg2ee } from "./bg2ee.js";
import { BG2EE_LOAD_SCREEN } from "./bg2ee-load.js";
import { correctCreatures, correctDolls, correctHits, correctSteps } from "./ee-creatures.js";

// CREATUREART-1, DOLLART-1, HITPUFF-1, STEPCOUNT-1: GemRB's tables are the same for both games, and so are the corrections.
const correctArt = (tables) => ({
	// DOOMSHADOW-1: the EE animation INIs leave these two shadows empty.
	"shadows.2da": shared["shadows.2da"].replace(/^0x640[56]\s+CSHD.*\n/gm, ""),
	"avatars.2da": correctCreatures(tables["avatars.2da"]),
	"pdolls.2da": correctDolls(tables["pdolls.2da"]),
	"shtable.2da": correctHits(tables["shtable.2da"]),
	"walksnd.2da": correctSteps(tables["walksnd.2da"]),
});

export const UNHARDCODED_BG2EE = Object.freeze({
	...bg2ee,
	...correctArt(bg2ee),
	"effects.ids": withPointSequencer(bg2ee["effects.ids"]),
	"gemact.ids": withEquipWeapon(bg2ee["gemact.ids"]),
	// DMGTEXT-1: GemRB's numbers say "History of Halruaa" and "History of Luiren" for the fire and cold of magic, and
	// a ranger who finds no tracks asks "What do ye want, groundling?".
	"strings.2da": correctMessages(
		bg2ee["strings.2da"],
		{ DMG_MAGICFIRE: 103092, DMG_MAGICCOLD: 103093, TRACKINGFAILED: 72749 },
		"bg2ee/strings.2da",
	),
	// BG2EE-LOADBAR-1: the vendored window asks for `COADBAR`, which BG2:EE does not ship
	// (`COADBAR_` is a single 70 × 61 frame, not the 200-frame bar), so its loading screen drew
	// no progress at all. This one is the game's own art — see bg2ee-load.js.
	"guils.chu": BG2EE_LOAD_SCREEN,
});

import { UNHARDCODED_BG1 as bg1 } from "./bg1.js";
import { UNHARDCODED_BGEE as bgee } from "./bgee.js";
import { correctActions, correctMessages, correctModal, correctPronouns } from "./bgee-texts.js";
import { withEquipWeapon, withoutRows, withPointSequencer } from "./rows.js";
import { UNHARDCODED_SHARED as shared } from "./shared.js";

// Port correction to unhardcoded/bgee/skills.2da:1–10. BG:EE's TLK
// uses different references for the four split stealth and trap rows.
// Keep the original table's priority so installed overrides still win.
export const UNHARDCODED_BGEE = Object.freeze({
	...bgee,
	...correctArt(bgee),
	"gender.2da": correctPronouns(bgee["gender.2da"]),
	"guibtact.2da": correctActions(bgee["guibtact.2da"]),
	"modal.2da": correctModal(bgee["modal.2da"]),
	"skills.2da": `2DA V1.0
-1
                 DESC_REF    CAP_REF     ID
PICK_POCKETS     9597        9463        29
OPEN_LOCKS       9598        9460        26
FIND_TRAPS       9599        9462        28
MOVE_SILENTLY    24332       24183       27
HIDE_IN_SHADOWS  24334       24184       135
DETECT_ILLUSION  24335       24185       136
SET_TRAPS        24336       24186       137
`,
	"effects.ids": withPointSequencer(bgee["effects.ids"]),
	"gemact.ids": withEquipWeapon(bgee["gemact.ids"]),
	// PRORAYS-1: GemRB's rows call these two its own LIGHTB and LIGHTBNB. The game has another LIGHTB, one that sends out
	// number 205, so it sent out itself without end. The game's own rows are right: LIGHTGRN and LIGHTNB.
	"gemprjtl.ids": withoutRows(bgee["gemprjtl.ids"], [205, 206]),
	// BGEE-SPLKN-1: upstream has those of BG2 here, where a new mage knows 40 spells of nine levels.
	"splbrdkn.2da": bg1["splbrdkn.2da"],
	"splwizkn.2da": shared["splwizkn.2da"],
	"strings.2da": correctMessages(bgee["strings.2da"]),
});

export { UNHARDCODED_HOW } from "./how.js";
export { UNHARDCODED_IWD } from "./iwd.js";
export { UNHARDCODED_IWD2 } from "./iwd2.js";
export { IWDEE_GUI_ART_SCALE, UNHARDCODED_IWDEE } from "./iwdee.js";
export { UNHARDCODED_PST } from "./pst.js";
export { PSTEE_GUI_ART_SCALE, PSTEE_OVERRIDE, UNHARDCODED_PSTEE } from "./pstee.js";
export { UNHARDCODED_SHARED } from "./shared.js";
