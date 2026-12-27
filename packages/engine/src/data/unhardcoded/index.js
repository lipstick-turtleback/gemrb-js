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
import { correctCreatures, correctDolls, correctHits, correctSteps } from "./bg2ee-creatures.js";

export const UNHARDCODED_BG2EE = Object.freeze({
	...bg2ee,
	"avatars.2da": correctCreatures(bg2ee["avatars.2da"]),
	"pdolls.2da": correctDolls(bg2ee["pdolls.2da"]),
	"shtable.2da": correctHits(bg2ee["shtable.2da"]),
	"walksnd.2da": correctSteps(bg2ee["walksnd.2da"]),
});

import { UNHARDCODED_BG1 as bg1 } from "./bg1.js";
import { UNHARDCODED_BGEE as bgee } from "./bgee.js";
import { correctMessages, correctPronouns } from "./bgee-texts.js";
import { UNHARDCODED_SHARED as shared } from "./shared.js";

// Port correction to unhardcoded/bgee/skills.2da:1–10. BG:EE's TLK
// uses different references for the four split stealth and trap rows.
// Keep the original table's priority so installed overrides still win.
export const UNHARDCODED_BGEE = Object.freeze({
	...bgee,
	"gender.2da": correctPronouns(bgee["gender.2da"]),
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
