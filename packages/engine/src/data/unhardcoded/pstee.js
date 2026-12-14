// SPDX-License-Identifier: GPL-2.0-or-later
// Upstream: unhardcoded/pst/ (vendored GemRB engine tables, not game data)
/**
 * The PST:EE `unhardcoded` profile (port extension, decisions.md 2026-12-14). GemRB has no
 * PST:EE game type: `GameCheck.IsPSTEE` (GameCheck.py:48–49) names `pstee`, but no
 * `unhardcoded/pstee`, `override/pstee` or `GUIScripts/pstee` exists, and GUIScript.cpp:13227–13233
 * would look for the last one. PST:EE ships the classic PST CHU packs (640×480 windows, the
 * 91×73 portrait bars, GUIWORLD 1234/5678), so the profile is classic `pst`'s, adapted only
 * where PST:EE's own data proves a classic table wrong, the way r2275 composed `iwdee`.
 *
 * The one adaptation so far lives in the override set (game-sources.js `OVERRIDE_BY_TYPE.pstee`):
 * `pst/clastext.2da` mounted ABOVE PST:EE's own CLASTEXT.2da (see `PSTEE_OVERRIDE` below).
 *
 * @module data/unhardcoded/pstee
 */
import { UNHARDCODED_PST } from "./pst.js";

export const UNHARDCODED_PSTEE = Object.freeze({ ...UNHARDCODED_PST });

/**
 * PST:EE's override set. Upstream mounts `unhardcoded/<type>` AFTER the game data
 * (Interface.cpp:418–422), so PST:EE's own CLASTEXT.2da would replace pst/clastext.2da. That
 * file breaks the classic profile twice:
 * - its default is `-1`, so each pst/classes.2da row it lacks (BARD, PALADIN, FIGHTER_CLERIC,
 *   FIGHTER_MAGE_THIEF) reads CLASSID `0xFFFFFFFF` (`strtounsigned`, globals.h:194–205), and
 *   `InitActorTables` then indexes `levelStats[0xFFFFFFFE]` (Actor.cpp:1986–1995): out of bounds
 *   upstream, a boot crash here. `levelStats` is sized by classes.2da's row count and indexed by
 *   CLASSID-1 (Actor.cpp:1977), so dropping those rows is not an option;
 * - its LOWER and MIXED cells are swapped against GemRB's table (LOWER 19747 "FIGHTER" where
 *   pst/clastext.2da has 19748 "Fighter"), and the pst scripts print LOWER as the class title
 *   (GUIINV.py:191–195, GUIREC.py:205).
 * GemRB's own pst/clastext.2da, mounted above the game file, fixes both. The strrefs are the
 * same numbers in PST:EE's dialog.tlk.
 */
export const PSTEE_OVERRIDE = Object.freeze({ "clastext.2da": UNHARDCODED_PST["clastext.2da"] });
