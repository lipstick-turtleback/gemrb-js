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
import { gameProfile } from "../../games/index.js";
import { UNHARDCODED_BG2EE } from "./bg2ee.js";
import { correctActions, correctMessages, correctModal, correctSchools } from "./bgee-texts.js";
import { addStances, correctArt } from "./ee-creatures.js";
import { UNHARDCODED_IWD } from "./iwd.js";
import { UNHARDCODED_IWDEE_PATCH } from "./iwdee-patch.js";
import { withEquipWeapon, withoutRows, withPointSequencer } from "./rows.js";
import { UNHARDCODED_SHARED } from "./shared.js";

const profile = gameProfile({ gameType: "iwdee" });

export const UNHARDCODED_IWDEE = Object.freeze({
	...UNHARDCODED_IWD,
	...UNHARDCODED_BG2EE,
	...UNHARDCODED_IWDEE_PATCH,
	// IWDCREATURE-1: BG2:EE's table drew 43 kinds of creatures as a rhinoceros beetle, Belhifet among them.
	...correctArt(UNHARDCODED_BG2EE, UNHARDCODED_SHARED["shadows.2da"], profile.creatures),
	"stances.2da": addStances(UNHARDCODED_BG2EE["stances.2da"], profile.creatureStances),
	// IWDMODAL-1: the shared actions have different messages here (Actor.cpp:1636).
	"modal.2da": correctModal(
		UNHARDCODED_BG2EE["modal.2da"],
		profile.modalMessages,
		"iwdee/modal.2da",
	),
	// IWDTEXT-1: so have the shaman's dance and the wild mage.
	"guibtact.2da": correctActions(
		UNHARDCODED_BG2EE["guibtact.2da"],
		profile.tableTexts.danceTip,
		"iwdee/guibtact.2da",
	),
	"magesch.2da": correctSchools(
		UNHARDCODED_BG2EE["magesch.2da"],
		profile.tableTexts.wildMage,
		"iwdee/magesch.2da",
	),
	// DMGTEXT-1: and the fire and cold of magic, which were "History of Halruaa" and "History of Luiren".
	"strings.2da": correctMessages(
		UNHARDCODED_IWDEE_PATCH["strings.2da"],
		profile.tableTexts.messages,
		"iwdee/strings.2da",
	),
	"effects.ids": withPointSequencer(UNHARDCODED_BG2EE["effects.ids"]),
	"gemact.ids": withEquipWeapon(UNHARDCODED_BG2EE["gemact.ids"]),
	// IWDPRO-1: GemRB's rows always win over the game's (ProjectileServer.cpp:50–55), and these six are BG2's while
	// IWD:EE has records of its own: CALLLIH, IDPRO40, WOMOON, IDPRO109, IDPRO206 and IDPRO207. Number 98 is the
	// wall of moonlight here, not a wall of fire, and the record without a size stopped every frame.
	"gemprjtl.ids": withoutRows(UNHARDCODED_BG2EE["gemprjtl.ids"], [22, 39, 98, 108, 205, 206]),
	// r2279 IRT-1: random treasure stays IWD's. GemRB's iwd and how profiles read
	// `RND RNDTRES` (unhardcoded/iwd/randitem.2da), the table IWD:EE's areas and
	// creatures are keyed to (RNDTRE01–89). bg2ee's file points at IWD:EE's
	// BG2-style RNDTREAS, whose rows start with a space, so upstream's 2DA parse
	// (2DAImporter.cpp:56–73) merges their last two cells, and it stops at row 86.
	"randitem.2da": UNHARDCODED_IWD["randitem.2da"],
	// r2301 IWE-6: the chargen portrait list stays IWD's. bg2ee's pictures.2da lists BG2's
	// NPC portraits (NCERND, NKELDOR, …), and IWD:EE ships none of them (1 of its 48 names
	// resolve), so GUIPortraitCommon.PortraitSetPicture (GUIPortraitCommon.py:420–424) showed
	// only the NOPORTLL placeholder. IWD's rows (DFF_, DMC_, …) + the "L" set suffix name
	// IWD:EE's own DFF_L.bmp etc. (20 of 20 resolve). Only GENDER is read for EE games:
	// paper-doll colours come from racecolr/clascolr (PaperDoll.py:23–24).
	"pictures.2da": UNHARDCODED_IWD["pictures.2da"],
	// IWDEE-LOAD-1 + GTRBPCAP-1: IWD:EE ships no area-load-screen window. Its own key holds
	// GUILOAD.CHU (the save/load list) but no GUILS.CHU, and the EE engine paints the loading
	// screen from LOADBAR/LOADCNTR/LOADHINT in `.menu` code, which no CHU engine can call.
	// Upstream ships nothing either — `unhardcoded/iwdee/` holds only gametime.2da — so
	// GemRB's LoadScreen.py finds no pack at all. The port therefore authors the window
	// (rule 25 port addition), using only art IWD:EE ships:
	//   · no background MOS: IWD:EE's `GUISRSVB` is the save/load LIST art (four slot rows),
	//     which BG1:EE's window put behind the bar — plainly the wrong screen.
	//   · control 0, the progressbar, draws IWD:EE's own `GTRBPBAR` (341×22) at 341,600,
	//     centred under a 1024×768 field. IWD:EE has no `GTRBPCAP` end cap (only BG1:EE does),
	//     so the bar is cap-less and `Progressbar::DrawSelf` warns once per control
	//     (`core/GUI/Progressbar.cpp:49` dereferences the cap; upstream would crash).
	//   · control 1 is the hint label (BG1:EE's font `STONEBIG`, both games ship it); the
	//     LoadScreen script replaces its text with a hint of the profile's table.
	//   · control 4 is an empty `GUICTRL` slot (CHUImporter.cpp:84–86): the profile's
	//     `loadScreenControls.picture` resolves and, with `staticLoadArt`, nothing is drawn —
	//     IWD:EE ships no GTRSK load picture.
	// The control ids stay 0/1/4, so `loadScreenControls` in the game profile is unchanged.
	"guils.chu": {
		b64: "Q0hVSVYxICABAAAAMAAAABQAAAAAAAAAAAAAAAAEAAMBAAMAAAAAAAAAAAAAAAAASAAAADIAAAB6AAAAJAAAAJ4AAAAgAAAAAAAAAFUBWAJVARYAAQAAAAAAAAAAAEdUUkJQQkFSAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAwAC8AoACHgAGAKAmAABTVE9ORUJJRwAAAAAAAAAAIAAEAAAA9wDtAAACQAEAAEdVSUNUUkwAAAAAAAAAAAAAAA==",
	},
});

/**
 * Port addition (r2303, IWE-2; owner decision 2026-12-12; decisions.md): GUI BAMs that
 * IWD:EE ships at a multiple of their CHU size. Its `GUISCRCW` and `GUISCRC` frames are
 * 64×88, where BG2:EE's (and the CHU controls they sit in) are 16×22: the art was redrawn
 * for IWD:EE's own scaled `.menu` UI. `ScrollBar::Init` widens a control to its widest frame
 * (ScrollBar.h:70–83), so on the CHU path every scrollbar drew 4× too large. The resource
 * cache scales these frames down once, by the integer ratio given here, through
 * `Video::SpriteScaleDown`.
 */
export const IWDEE_GUI_ART_SCALE = Object.freeze({
	GUISCRCW: 4,
	GUISCRC: 4,
	// r2303b: the options checkboxes (GUIOPT, 32×32 and 44×44 controls). IWD:EE's frames are
	// 128×128 (BG2:EE: 32×32), and a button clips its sprite to its own frame, so only
	// the art's blank top-left corner showed and every checkbox was invisible.
	ROUNDBUT: 4,
});
