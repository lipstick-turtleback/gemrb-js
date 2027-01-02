// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharGen9.py — the last character-generation page.
//
// Two jobs live here. `NextPress` finalises the half-built character: the class/race
// resistances, the racial state/AC/innate abilities, the saving throws, the feat hit
// points, the starting staff, reputation, gold, portraits, the class level and xp, and
// finally the biography — then hands over to `SPPartyFormation`. `BioPress` opens the
// GUICG 51 text window that edits that biography.
//
// The port's `NextPress` reads its stats through the GemRB facade exactly as the Python
// does (`GetVar("Slot")` stays a slot id: `GemRB.GetPlayerStat` and friends take a global
// id, GUIScript.cpp:1178–1198), because the sequence is one long chain of stat writes and
// any actor/slot mix-up in it would be a silently wrong character. The actor is resolved
// once for the two module calls that take an object (`IDLUCommon.LearnFeatInnates` and
// `LUCommon.SetupHP`).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import { IE_IWD2_SPELL_INNATE } from "../../core/Spellbook.js";
import { Feat } from "../../includes/ie_feats.js";
import { actorOf, GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { deleteControl } from "../GUIClasses.js";
import { getClassRowName, getRaceRowName } from "../GUICommon.js";
import { setupHP } from "../LUCommon.js";
import { learnSpellCopies } from "../Spellbook.js";
import {
	getCharGenWindow,
	getPersistButtons,
	positionCharGenWin,
	updateOverview,
} from "./CharOverview.js";
import {
	addResistances,
	LEVELS,
	learnExtraFeats,
	learnFeatInnates,
	setupSavingThrows,
} from "./IDLUCommon.js";

// CharGen9.py:16–20 — the module state the Bio window owns.
let bioWindow = null;
let bioData = "";
let bioStrRef = 0;
let editControl = null;

/** The Bio window (CharGen9.py:16), for teardown and tests. */
export function getBioWindow() {
	return bioWindow;
}
/** The bio text control (CharGen9.py:19). */
export function getEditControl() {
	return editControl;
}
/** The strref the bio started from (CharGen9.py:18) — SaveBio compares against it. */
export function getBioStrRef() {
	return bioStrRef;
}

/** OnLoad (CharGen9.py:22–27) — the overview at step 9, Next unpressed, the default bio. */
export function onLoad(svc) {
	updateOverview(svc, 9); // :23
	// :24–26 — the previous page left Next pressed; upstream clears it here
	if (getCharGenWindow()) getPersistButtons().get("Next")?.setState?.(ButtonState.UNPRESSED);
	revertPress(svc); // :26
}

/**
 * SetRaceAbilities (CharGen9.py:29–43) — the race's innate spells come from the table
 * the `racespab` row names; `*` means the race has none. Every entry is level 1 (:40).
 */
export function setRaceAbilities(svc, myChar, racetitle) {
	const racespab = svc.LoadTable("racespab");
	if (!racespab) {
		Log(LogLevel.ERROR, "iwd2/CharGen9", "SetRaceAbilities: racespab is missing");
		return;
	}
	const resource = tableGetValue(racespab, racetitle, "SPECIAL_ABILITIES_FILE", GTV.STR);
	if (resource === "*") return; // :32–33

	const ability = svc.LoadTable?.(resource);
	if (!ability) {
		Log(LogLevel.ERROR, "iwd2/CharGen9", "SetRaceAbilities: {} is missing", resource);
		return;
	}
	const actor = actorOf(svc, myChar);
	if (!actor) {
		Log(LogLevel.ERROR, "iwd2/CharGen9", "SetRaceAbilities: no actor for {}", myChar);
		return;
	}
	const rows = ability.getRowCount();
	for (let i = 0; i < rows; i++) {
		const spell = ability.queryField(i, 0); // :38
		const count = ability.queryField(i, 1); // :39
		// :40–42 — "luckily they're all level 1": LearnSpell(..., IE_IWD2_SPELL_INNATE, 0, count)
		learnSpellCopies(actor, String(spell), IE_IWD2_SPELL_INNATE, 0, Number(count) || 0);
	}
}

/**
 * SetRaceBonuses (CharGen9.py:45–56) — the `raceflag` row's STATE flag is OR-ed into the
 * actor's state (infravision, nondetection) and its AC added to the base armour class.
 */
export function setRaceBonuses(svc, myChar, racetitle) {
	const resistances = svc.LoadTable("raceflag");
	if (!resistances) {
		Log(LogLevel.ERROR, "iwd2/CharGen9", "SetRaceBonuses: raceflag is missing");
		return;
	}
	// :49–50
	const origState = svc.GetPlayerStat(myChar, IE.IE_STATE_ID, 0) ?? 0;
	const flag = tableGetValue(resistances, racetitle, "FLAG", GTV.INT) ?? 0;
	svc.SetPlayerStat(myChar, IE.IE_STATE_ID, (origState | flag) >>> 0, 0);

	// :52–54
	const origAC = svc.GetPlayerStat(myChar, IE.IE_ARMORCLASS, 0) ?? 0;
	const ac = tableGetValue(resistances, racetitle, "AC", GTV.INT) ?? 0;
	svc.SetPlayerStat(myChar, IE.IE_ARMORCLASS, origAC + ac, 0);
}

/** ClearPress (CharGen9.py:58–64) — the bio edit starts empty. */
export function clearPress(svc) {
	svc.SetToken("BIO", "");
	editControl?.setText?.(svc.GetToken("BIO") ?? ""); // :62
	editControl?.setFocus?.();
}

/** RevertPress (CharGen9.py:66–75) — the class's stock biography from `bios.2da`. */
export function revertPress(svc) {
	const bioTable = svc.LoadTable("bios");
	if (!bioTable) {
		Log(LogLevel.ERROR, "iwd2/CharGen9", "RevertPress: bios is missing");
		return;
	}
	const myChar = svc.GetVar("Slot");
	// :70 — GUICommon.GetClassRowName(actor) reads IE_CLASS off the actor, so the slot is
	// resolved here (the Python binding did the same through GetPlayerStat).
	const className = getClassRowName(actorOf(svc, myChar), -1, getCommonTables());
	bioStrRef = tableGetValue(bioTable, className, "BIO", GTV.INT) ?? 0; // :71
	svc.SetToken("BIO", svc.GetString(bioStrRef) ?? ""); // :72
	// :74–75 — "just some int": the edit control only exists once the Bio window opened
	if (editControl) editControl.setText(svc.GetToken("BIO") ?? "");
}

/** BioCancelPress (CharGen9.py:77–81) — throw the edit away, restore the token. */
export function bioCancelPress(svc) {
	svc.SetToken("BIO", bioData);
	if (bioWindow)
		bioWindow.close(); // Window.Close → Window::Close (Window.js:983)
	else Log(LogLevel.WARNING, "iwd2/CharGen9", "BioCancelPress: no bio window to close");
}

/** BioDonePress (CharGen9.py:83–87) — keep the edited text in the token. */
export function bioDonePress(svc) {
	svc.SetToken("BIO", editControl?.queryText?.() ?? "");
	if (bioWindow)
		bioWindow.close(); // Window.Close → Window::Close (Window.js:983)
	else Log(LogLevel.WARNING, "iwd2/CharGen9", "BioDonePress: no bio window to close");
}

/**
 * BioPress (CharGen9.py:89–120) — GUICG 51: Revert, Clear, Done, Cancel, one control
 * deleted and the text editor in its place; modal gray, cursor in the editor.
 */
export function bioPress(svc) {
	bioData = svc.GetToken("BIO") ?? ""; // :92
	const window = svc.loadWindow?.(51, "GUICG"); // :93
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/CharGen9", "BioPress: GUICG window 51 is unavailable");
		return;
	}
	bioWindow = window;
	positionCharGenWin(window);

	const revert = window.getControl(5); // :94–96
	revert?.setText?.(svc.getString?.(2240) ?? "");
	revert?.setAction?.(ControlAction.Click, () => revertPress(svc));

	const clear = window.getControl(6); // :98–100
	clear?.setText?.(svc.getString?.(18622) ?? "");
	clear?.setAction?.(ControlAction.Click, () => clearPress(svc));

	const done = window.getControl(1); // :102–104
	done?.setText?.(svc.getString?.(11962) ?? "");
	done?.setAction?.(ControlAction.Click, () => bioDonePress(svc));

	const cancel = window.getControl(2); // :106–108
	// Port deviation (rule 25; BIOPAGE-1): upstream writes "Start Over" (36788) on it, though it only leaves the page, and
	// shows the page in the middle of the screen, over the frame of the creation (:107, :118).
	cancel?.setText?.(svc.getString?.(13727) ?? "");
	cancel?.setAction?.(ControlAction.Click, () => bioCancelPress(svc));

	deleteControl(window, 3, "iwd2/CharGen9"); // :110

	editControl = window.getControl(4); // :112
	bioData = svc.GetToken("BIO") ?? ""; // :113
	if (bioData === "")
		revertPress(svc); // :114–116
	else editControl?.setText?.(bioData); // :117
	window.displayModal?.(ModalShadow.Gray); // :118 ShowModal(MODAL_SHADOW_GRAY)
	editControl?.setFocus?.(); // :119
}

/**
 * SaveBio (CharGen9.py:122–130) — the biography is stored as a strref: the stock one when
 * the text is unchanged, otherwise a fresh `62015 + slot` string.
 */
export function saveBio(svc) {
	const myChar = svc.GetVar("Slot");
	// :124 — a function local: SaveBio has no `global BioData`, so the module
	// copy BioCancelPress restores from stays untouched.
	const text = svc.GetToken("BIO") ?? "";
	let newRef;
	if (text === (svc.GetString(bioStrRef) ?? null))
		newRef = bioStrRef; // :125–126
	else newRef = svc.CreateString(62015 + myChar, text); // :127–128
	svc.SetPlayerString(myChar, 63, newRef); // :129 — IWD2's bio slot
}

/**
 * NextPress (CharGen9.py:134–230) — the character is finished here. The imported-character
 * branch is a short one (`:138–147`); the rest is the real creation sequence, in upstream's
 * order, because several steps read what an earlier one wrote (the class level before the
 * xp row, the reputation before the alignment-driven table).
 */
export function nextPress(svc) {
	const myChar = svc.GetVar("Slot"); // :133

	if (svc.GetVar("ImportedChar")) {
		// :135–145
		saveBio(svc);
		svc.SetPlayerName(myChar, svc.GetToken("CHARNAME"), 0);
		const large = svc.GetToken("LargePortrait");
		const small = svc.GetToken("SmallPortrait");
		svc.FillPlayerInfo(myChar, large, small, 1);
		svc.SetNextScript("SPPartyFormation");
		svc.SetVar("ImportedChar", 0);
		svc.ChargeSpells(myChar);
		return;
	}

	const tables = getCommonTables();
	// :146–148 — base class
	const cls = svc.GetVar("BaseClass");
	const baseClassName = tables?.Classes?.getRowName(cls - 1) ?? "";
	// :149–158 — the kit row; a zero CLASS column means the row *is* the base class
	const kitRow = svc.GetVar("Class") - 1;
	const kitName = tables?.Classes?.getRowName(kitRow) ?? "";
	const isBaseClass = (tableGetValue(tables?.Classes, kitName, "CLASS", GTV.INT) ?? 0) === 0;
	const clssname = isBaseClass ? baseClassName : (tables?.Classes?.getRowName(kitRow) ?? "");
	addResistances(svc, myChar, clssname, "clssrsmd"); // :158

	const racename = getRaceRowName(actorOf(svc, myChar), -1, tables, true, svc); // :160
	if (!racename) Log(LogLevel.ERROR, "iwd2/CharGen9", "NextPress: no race row for {}", myChar);
	addResistances(svc, myChar, racename, "racersmd"); // :161
	setRaceBonuses(svc, myChar, racename); // :162
	setRaceAbilities(svc, myChar, racename); // :163

	// :165–166 — saving throws
	setupSavingThrows(svc, myChar, cls, true);

	// :168–171 — hit points start at the toughness feats only, then SetupHP layers on top
	const toughness = (svc.HasFeat(myChar, Feat.Toughness) ?? 0) * 3;
	svc.SetPlayerStat(myChar, IE.IE_MAXHITPOINTS, toughness, 0);
	svc.SetPlayerStat(myChar, IE.IE_HITPOINTS, toughness, 0);
	const actor = actorOf(svc, myChar);
	if (actor) setupHP(actor, svc);
	else Log(LogLevel.ERROR, "iwd2/CharGen9", "NextPress: SetupHP has no actor for {}", myChar);

	// :173–177 — the starting staff in slot 10 ("see slottype.2da row 10"), then the quick
	// slot, which is what initialises the actor so the class pcfs run (SetStat checks
	// IF_INITIALIZED)
	svc.CreateItem(myChar, "00staf01", 10, 1, 0, 0);
	svc.SetEquippedQuickSlot(myChar, 0);

	// :180–182 — reputation from the alignment row (repstart is 0-based), times ten
	const repstart = svc.LoadTable("repstart");
	const reputation = (tableGetValue(repstart, svc.GetVar("Alignment") - 1, 0, GTV.INT) ?? 0) * 10;
	svc.SetPlayerStat(myChar, IE.IE_REPUTATION, reputation);

	// :184–196 — starting gold: Roll(dice, size, add) * multiplier + level-rate * (levels - 1)
	const strtgold = svc.LoadTable("strtgold");
	const dice = tableGetValue(strtgold, cls, 1, GTV.INT) ?? 0; // :185
	const size = tableGetValue(strtgold, cls, 0, GTV.INT) ?? 0; // :186
	const adjust = tableGetValue(strtgold, cls, 2, GTV.INT) ?? 0; // :187
	const multiplier = tableGetValue(strtgold, cls, 3, GTV.INT) ?? 0; // :188
	let rate = tableGetValue(strtgold, cls, 4, GTV.INT) ?? 0; // :189
	const levels = svc.GetPlayerStat(myChar, IE.IE_CLASSLEVELSUM) ?? 0; // :190
	rate = levels > 1 ? rate * (levels - 1) : 0; // :191–194
	const gold = svc.Roll(dice, size, adjust) * multiplier + rate; // :195
	svc.SetPlayerStat(myChar, IE.IE_GOLD, gold);
	// :197 — `GetVar("HatedRace") or 0`: an unset Python None is the 0 here
	svc.SetPlayerStat(myChar, IE.IE_HATEDRACE, svc.GetVar("HatedRace") || 0);
	svc.SetPlayerStat(myChar, IE.IE_EA, 2); // :198
	svc.SetPlayerName(myChar, svc.GetToken("CHARNAME"), 0); // :199

	// :201–202 — "feats are set already in the Feats step, but not all their consequences,
	// since users could backpedal"
	if (actor) learnFeatInnates(svc, myChar, myChar, true);
	else Log(LogLevel.ERROR, "iwd2/CharGen9", "NextPress: LearnFeatInnates has no actor");

	// :205–208 — portraits and the hand-off to the party formation page
	svc.FillPlayerInfo(myChar, svc.GetToken("LargePortrait"), svc.GetToken("SmallPortrait"), 1);
	svc.SetNextScript("SPPartyFormation");

	// :211–215 — reset the class level so the class pcfs apply their abilities (this is why
	// GUICommon.ResolveClassAbilities needs no port: core does it): base to 0 first, then
	// the derived value
	svc.SetPlayerStat(myChar, LEVELS[cls - 1], 0, 0);
	svc.SetPlayerStat(myChar, LEVELS[cls - 1], 1);
	learnExtraFeats(svc, myChar); // TURNCOUNT-1: the abilities the class just gave, counted again

	// :217–220 — starting xp, race dependent
	const strtxp = svc.LoadTable("strtxp");
	const xp = tableGetValue(strtxp, racename, "VALUE", GTV.INT) ?? 0;
	svc.SetPlayerStat(myChar, IE.IE_XP, xp);

	saveBio(svc); // :222
	svc.SetVar("ImportedChar", 0); // :223

	// :225–226 — memorised spells are non-depleted, ready to use
	svc.ChargeSpells(myChar);
}
