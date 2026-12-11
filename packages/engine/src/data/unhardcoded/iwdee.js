// SPDX-License-Identifier: GPL-2.0-or-later
// Upstream: unhardcoded/iwd/ + unhardcoded/bg2ee/ (vendored GemRB engine tables, not game data)
/**
 * The IWD:EE `unhardcoded` profile (decisions.md r2275). GemRB ships none
 * (GUIScript.cpp:13220–13221). It is composed the way upstream composed `unhardcoded/bgee`
 * from `bg1` and `bg2ee`: the classic game's set first, every bg2ee file replacing an
 * overlapping one, then the four adapted files of `iwdee-patch.js`
 * (scripts/vendor-iwdee.mjs).
 *
 * @module data/unhardcoded/iwdee
 */
import { UNHARDCODED_BG2EE } from "./bg2ee.js";
import { UNHARDCODED_IWD } from "./iwd.js";
import { UNHARDCODED_IWDEE_PATCH } from "./iwdee-patch.js";

export const UNHARDCODED_IWDEE = Object.freeze({
	...UNHARDCODED_IWD,
	...UNHARDCODED_BG2EE,
	...UNHARDCODED_IWDEE_PATCH,
});
