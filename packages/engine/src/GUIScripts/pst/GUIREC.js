// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIREC.py — PST's record sheet (GUIREC 3).
//
// The whole file is ported: the module state, the records window's init and update, the nine help
// handlers and the two data builders (`GetCharacterHeader`, `GetStatOverview`) at
// `GUIREC.py:43–599`, the information page (`:600–707`), the biography (`:708–740`), the level-up
// accept and its specialisations (`:741–879`), `RedrawSkills` (`:881–888`), the level-up page
// itself (`:890–1183`) and the six helpers (`:1184–1297`: TNO's saves, the new-level test, the HP
// roll, the CON bonus, THAC0 and the proficiency points). The module is registered in the
// game-script overlay (`GAME_SCRIPT_MODULES.pst`), and `pst/FloatMenuWindow.js`'s records press
// opens it.
//
// `svc` seams: loadWindow, getView, getString, getOption, getVar, setVar, canLevelUp,
// getCombatDetails, loadSymbol, getPCStats, getPartySize, gameGetSelectedPCSingle, getImage,
// game, time, gs.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { signedStat } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import {
	buttonSetPicture,
	controlSetColor,
	GTV,
	PY_BINDINGS,
	setSprites,
	tableGetValue,
} from "../../plugins/GUIScript/GUIScript.js";
import { colorFromPy } from "../../plugins/GUIScript/PythonConversions.js";
import { getCommonTables } from "../CommonTables.js";
import { isPST } from "../GameCheck.js";
import { setCellText } from "../GUIClasses.js";
import {
	getActorClassTitle,
	getClassRowName,
	hasMultiClassBits,
	isMultiClassed,
	isNamelessOne,
	namelessOneClass,
	setCurrentDateTokens,
} from "../GUICommon.js";
import {
	createTopWinLoader,
	getActorPortrait,
	openWindowOnce,
	toggleWindow,
} from "../GUICommonWindows.js";
import { getAbilityBonuses, getBonusSpells, getValidSkill, typeSetStats } from "../GUIRECCommon.js";
import { getNewSpells, saveNewSpells } from "../LevelUp.js";
import { getLevelDiff, getNextLevels } from "../LUCommon.js";
import { LUSKILLS_TYPE_LEVELUP, setupSkillsWindow } from "../LUSkillsSelection.js";
import { openReformPartyWindow } from "../PartyReform.js";
import { checkKarachUpgrade } from "./Game.js";
import { openLUStatsWindow, pyFormat } from "./NewLife.js";

/** GUIREC.py:43–46 — the four window globals (only the first is set by this slice). */
let recordsWindow = null;
let levelUpWindow = null;
let informationWindow = null;
let biographyWindow = null;

/** GUIREC.py:50–55 — the level-up module state and the three level statistics. */
/** `Level`/`LevelDiff` are *per class* upstream (`LUCommon.GetNextLevels` answers a list). */
let levelDiff = [];
let level = [];
let classes = 0;
let numClasses = 0;
let newCharacteristicPts = 0;
const LEVEL_STATS = Object.freeze({
	FIGHTER: IE.IE_LEVEL,
	MAGE: IE.IE_LEVEL2,
	THIEF: IE.IE_LEVEL3,
});

/** GUIREC.py:61 — the `abcomm` table's stat description rows (the help handlers' source). */
let statTable = null;

/** GUIREC.py:111–114 — the help text and the header the overview prints. */
let statsOverview = null;
let factionHelp = "";
let alignmentHelp = "";
const avatarHeader = {
	PrimClass: "",
	SecoClass: "",
	PrimLevel: 0,
	SecoLevel: 0,
	XP: 0,
	PrimNextLevXP: 0,
	SecoNextLevXP: 0,
};

/** The record sheet's control ids (GUIREC.py:67–106 and :132–237). */
const CID = Object.freeze({
	HELP: 0,
	PORTRAIT: 2,
	ALIGNMENT: 5,
	FACTION: 6,
	INFO_BUTTON: 7,
	REFORM_BUTTON: 8,
	LEVELUP_BUTTON: 9,
	NAME: 0x1000000a,
	AC: 0x1000000b,
	HP: 0x1000000c,
	HP_MAX: 0x1000000d,
	FIRST_STAT: 0x1000000e, // six stat labels
	RACE: 0x10000014,
	SEX: 0x10000015,
	CLASS: 0x10000016,
	FIRST_STAT_BUTTON: 31, // six stat hotspots
	AC_BUTTON: 37,
	HP_BUTTON: 38,
});

/** The information page's controls (GUIREC.py:616–700) and the biography's (:729–736). */
const CID_INFO = Object.freeze({
	DONE: 0,
	BIOGRAPHY: 1,
	NAME: 0x10000001,
	KILL: 0x10000002,
	TIME: 0x10000003,
	SPELL: 0x10000004,
	WEAPON: 0x10000005,
	EXP_SHARE: 0x10000006,
	KILL_SHARE: 0x10000007,
	EXP: 0x10000008,
	KILLS: 0x10000009,
	CLASS: 0x1000000a,
	FIRST_WHITE: 0x1000000b,
	LAST_WHITE: 0x10000012,
});
const CID_BIO = Object.freeze({ TEXT: 0, DONE: 2 });
/** The level-up page's own state (GUIREC.py:891–897, :915–930). */
let savThrows = [0, 0, 0, 0, 0];
let hpGained = 0;
let conHPBon = 0;
let thac0Updated = false;
let thac0 = 0;
let weapProfType = -1;
let currWeapProf = 0;
let weapProfGained = 0;
let numOfPrimLevUp = 0;
let numOfSecoLevUp = 0;
/** The skill-window handle and the new-spell state the accept press commits (:773–780). */
let skills = null;
let spells = null;
/** The stat -> strref map BumpStat floats (GUIREC.py:823). */
const SPECIALIST_MESSAGES = Object.freeze({
	[IE.IE_STR]: 41274,
	[IE.IE_CON]: 41273,
	[IE.IE_DEX]: 41276,
	[IE.IE_INT]: 39440,
	[IE.IE_WIS]: 41271,
	[IE.IE_LUCK]: 41272,
	[IE.IE_LORE]: 39439,
	[IE.IE_HITPOINTS]: 39438,
});

/** The level-up page's controls this slice touches (GUIREC.py:893, :1157). */
/** GUIREC:4's controls (GUIREC.py:902–1180), by the ids the window script addresses. */
const CID_LEVELUP = Object.freeze({
	DONE: 0,
	TEXT: 3,
	NAME: 0x10000000,
	CLASS: 0x10000001,
	SAVE_DEATH: 0x10000019,
	SAVE_WAND: 0x1000001b,
	SAVE_POLY: 0x1000001d,
	SAVE_BREATH: 0x1000001f,
	SAVE_SPELL: 0x10000021,
	AC: 0x10000023,
	HP: 0x10000025,
	HP_MAX: 0x10000027,
});

/** GUIREC.py:899 — the level-up page is window 4 of the GUIREC pack. */
const WINDOW_LEVELUP = 4;

const WINDOW_ID = 3;
const WINDOW_INFO = 5; // GUIREC.py:613
const WINDOW_BIOGRAPHY = 12; // :720
const WINDOW_PACK = "GUIREC";

/** The Python body reaches the `GemRB` global; the ports pass the facade it became. */
function gsOf(svc) {
	return svc?.gs ?? svc;
}

/** `GemRB.GetPlayerStat` for the port's actors (GUIScript.cpp:6132–6136): a value
 * above INT32_MAX is reported in its signed form, so a stat an effect pushed below
 * zero prints "-2" and not "4294967294". */
function stat(pc, which, base = 0) {
	const value = (base ? pc?.getBase?.(which) : pc?.getStat?.(which)) ?? 0;
	return value > 0x80000000 ? signedStat(value) : Number(value);
}

/** A table cell as the string a label should show (numbers are TLK refs). */
function cellText(svc, view, value) {
	return setCellText(view, value, (ref) => svc.getString?.(ref) ?? "");
}

/**
 * InitRecordsWindow (GUIREC.py:59–108) — the page's static wiring: Information, Reform
 * Party and Level Up buttons, and the nine help hotspots over the sheet's labels.
 * @param {object} svc the GUI-script facade
 * @param {object} window GUIREC 3
 */
export function initRecordsWindow(svc, window) {
	recordsWindow = window; // :63
	statTable = gsOf(svc)?.gameData?.loadTable?.("abcomm") ?? null; // :64
	if (!statTable) Log(LogLevel.ERROR, "pst/GUIREC", "InitRecordsWindow: abcomm.2da is missing");

	const info = window.getControl(CID.INFO_BUTTON); // :67–69
	info?.setText(svc.getString(4245));
	info?.setAction(ControlAction.Click, () => openInformationWindow(svc));

	const reform = window.getControl(CID.REFORM_BUTTON); // :72–74
	reform?.setText(svc.getString(4244));
	reform?.setAction(ControlAction.Click, () => openReformPartyWindow(svc));

	const levelUp = window.getControl(CID.LEVELUP_BUTTON); // :77–79
	levelUp?.setText(svc.getString(4246));
	levelUp?.setAction(ControlAction.Click, () => openLevelUpWindow(svc));

	// :81–89 — the six stat hotspots only describe their stat.
	const statevents = [
		onRecordsHelpStrength,
		onRecordsHelpIntelligence,
		onRecordsHelpWisdom,
		onRecordsHelpDexterity,
		onRecordsHelpConstitution,
		onRecordsHelpCharisma,
	];
	for (let i = 0; i < 6; i++) {
		const button = window.getControl(CID.FIRST_STAT_BUTTON + i);
		if (!button) {
			Log(LogLevel.WARNING, "pst/GUIREC", "InitRecordsWindow: no stat button {}", i);
			continue;
		}
		button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		setSprites(gsOf(svc), button, "", 0, 0, 0, 0, 0); // Button.SetSprites — a binding, not a Button method (CHU-63)
		button.setState(ButtonState.LOCKED);
		button.setAction(ControlAction.HoverBegin, () => statevents[i](svc));
		button.setAction(ControlAction.HoverEnd, () => onRecordsButtonLeave(svc));
	}

	for (const [id, handler] of [
		[CID.AC_BUTTON, onRecordsHelpArmorClass], // :92–97
		[CID.HP_BUTTON, onRecordsHelpHitPoints], // :101–106
	]) {
		const button = window.getControl(id);
		if (!button) {
			Log(LogLevel.WARNING, "pst/GUIREC", "InitRecordsWindow: no help button {}", id);
			continue;
		}
		button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		setSprites(gsOf(svc), button, "", 0, 0, 0, 0, 0); // Button.SetSprites — a binding, not a Button method (CHU-63)
		button.setState(ButtonState.LOCKED);
		button.setAction(ControlAction.HoverBegin, () => handler(svc));
		button.setAction(ControlAction.HoverEnd, () => onRecordsButtonLeave(svc));
	}
}

/**
 * UpdateRecordsWindow (GUIREC.py:116–243) — repaint the sheet for the selected PC. It runs
 * as the loader's selection handler, so it is also what refreshes the page when the party
 * selection changes (:245–246).
 * @param {object} svc the GUI-script facade
 * @param {object} window GUIREC 3
 */
export function updateRecordsWindow(svc, window) {
	const pc = svc.gameGetSelectedPCSingle?.() ?? null; // :119
	getCharacterHeader(svc, pc); // :122

	// :125–129 — Level Up is only live when LUCommon.CanLevelUp says so.
	const levelUpButton = window.getControl(CID.LEVELUP_BUTTON);
	// LUCommon.CanLevelUp(pc) is a bool (LUCommon.py:80).
	levelUpButton?.setState(svc.canLevelUp?.(pc) ? ButtonState.ENABLED : ButtonState.DISABLED);

	// :132–133 — the long name.
	cellText(svc, window.getControl(CID.NAME), pc?.getLongName?.() ?? pc?.getName?.() ?? "");

	// :136–139 — the STATS portrait.
	const portrait = window.getControl(CID.PORTRAIT);
	if (portrait) {
		portrait.setState(ButtonState.LOCKED);
		portrait.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		const resref = getActorPortrait(pc, "STATS", svc);
		buttonSetPicture(svc, portrait, resref); // :139 — Button_SetPicture (CHU-59)
	}

	// :142–154 — AC and the two HP labels, each with its strref tooltip.
	const ac = window.getControl(CID.AC);
	ac?.setText(String(stat(pc, IE.IE_ARMORCLASS)));
	ac?.setTooltip?.(svc.getString(4197));
	const hp = window.getControl(CID.HP);
	hp?.setText(String(stat(pc, IE.IE_HITPOINTS)));
	hp?.setTooltip?.(svc.getString(4198));
	const hpMax = window.getControl(CID.HP_MAX);
	hpMax?.setText(String(stat(pc, IE.IE_MAXHITPOINTS)));
	hpMax?.setTooltip?.(svc.getString(4199));

	// :157–174 — the six stats, red when the modified value differs from the base one.
	const statIdx = [IE.IE_STR, IE.IE_INT, IE.IE_WIS, IE.IE_DEX, IE.IE_CON, IE.IE_CHR];
	const stats = statIdx.map((which) => stat(pc, which));
	const basestats = statIdx.map((which) => stat(pc, which, 1));
	const sstrx = stat(pc, IE.IE_STREXTRA); // :161–162
	const bstrx = stat(pc, IE.IE_STREXTRA, 1);
	// :163–166 — 18/xx printing, `%02d` mod 100.
	if (sstrx > 0 && stats[0] === 18)
		stats[0] = `${stats[0]}/${String(sstrx % 100).padStart(2, "0")}`;
	if (bstrx > 0 && basestats[0] === 18)
		basestats[0] = `${basestats[0]}/${String(bstrx % 100).padStart(2, "0")}`;
	for (let i = 0; i < 6; i++) {
		const label = window.getControl(CID.FIRST_STAT + i);
		if (!label) continue;
		controlSetColor(
			svc.gs,
			label,
			stats[i] !== basestats[i]
				? colorFromPy({ r: 255, g: 0, b: 0 })
				: colorFromPy({ r: 255, g: 255, b: 255 }), // :171–173
		);
		label.setText(String(stats[i]));
	}

	// :176–191 — race: SPECIES - 1, with the two original-save workarounds (Vhailor, Morte).
	let race = stat(pc, IE.IE_SPECIES) - 1;
	if (race === -1) {
		const specific = stat(pc, IE.IE_SPECIFIC);
		if (specific === 3)
			race = 50; // Vhailor: GHOST -> RESTLESS_SPIRIT
		else if (specific === 9)
			race = 44; // Morte: HUMAN -> MORTE
		else race = stat(pc, IE.IE_RACE) - 1;
	}
	const tables = getCommonTables();
	// :193–195 — GetValue answers the NAME strref as an int, which SetText resolves; the raw
	// queryField text printed the digits (CHU-63).
	const raceName = tables?.Races?.getRowName?.(race) ?? null;
	cellText(
		svc,
		window.getControl(CID.RACE),
		tableGetValue(tables?.Races, raceName ?? "", "NAME") ?? "",
	);

	// :197–202 — sex from the GENDERS table.
	const genders = gsOf(svc)?.gameData?.loadTable?.("GENDERS") ?? null;
	cellText(
		svc,
		window.getControl(CID.SEX),
		tableGetValue(genders, stat(pc, IE.IE_SEX) - 1, 0, GTV.STR) ?? "", // :198 GTV_STR
	);

	// :205–209 — the class row's LOWER cell.
	const classLower = tableGetValue(tables?.ClassText, getClassRowName(pc, -1, tables), "LOWER"); // :205 — an int strref (CHU-63)
	cellText(svc, window.getControl(CID.CLASS), classLower ?? "");

	// :211–224 — the alignment sprite: STALIGN's frame is (3*align/16 + align%16) - 4 and
	// the help text is the ALIGNS row's DESC_REF.
	const align = stat(pc, IE.IE_ALIGNMENT);
	// :213–216 — LoadSymbol/Symbol.GetValue are the bindings (the svc has no `LoadSymbol`), and
	// GTV_REF answers the resolved string (CHU-63).
	const alignSymbol = PY_BINDINGS.LoadSymbol(svc, "ALIGN");
	const sym = alignSymbol ? PY_BINDINGS.Symbol_GetValue(svc, alignSymbol, align) : "";
	const aligns = gsOf(svc)?.gameData?.loadTable?.("ALIGNS") ?? null;
	alignmentHelp = tableGetValue(aligns, sym, "DESC_REF", GTV.REF, svc.getString) ?? "";
	const alignFrame = Math.trunc((3 * align) / 16) + (align % 16) - 4;
	const alignButton = window.getControl(CID.ALIGNMENT);
	if (alignButton) {
		alignButton.setState(ButtonState.LOCKED);
		setSprites(gsOf(svc), alignButton, "STALIGN", 0, alignFrame, 0, 0, 0); // :220 (CHU-63)
		alignButton.setAction(ControlAction.HoverBegin, () => onRecordsHelpAlignment(svc));
		alignButton.setAction(ControlAction.HoverEnd, () => onRecordsButtonLeave(svc));
	}

	// :227–237 — the faction sprite and its strref.
	const faction = stat(pc, IE.IE_FACTION);
	const factions = gsOf(svc)?.gameData?.loadTable?.("FACTIONS") ?? null;
	factionHelp = tableGetValue(factions, faction, 0, GTV.REF, svc.getString) ?? ""; // :229 GTV_REF
	const factionFrame = Number(tableGetValue(factions, faction, 1) ?? 0); // :230
	const factionButton = window.getControl(CID.FACTION);
	if (factionButton) {
		factionButton.setState(ButtonState.LOCKED);
		setSprites(gsOf(svc), factionButton, "STFCTION", 0, factionFrame, 0, 0, 0); // :234 (CHU-63)
		factionButton.setAction(ControlAction.HoverBegin, () => onRecordsHelpFaction(svc));
		factionButton.setAction(ControlAction.HoverEnd, () => onRecordsButtonLeave(svc));
	}

	// :239–243 — the overview text in the help area.
	statsOverview = getStatOverview(svc, pc);
	window.getControl(CID.HELP)?.setText(statsOverview);
	return raceName;
}

/**
 * ToggleRecordsWindow / OpenRecordsWindow (GUIREC.py:245–246) — the two top-window loaders.
 * `UpdateRecordsWindow` is upstream's *selection handler*, so it is passed as the sixth
 * argument; `pause=True` is the seventh.
 * @param {object} svc the GUI-script facade
 */
export function toggleRecordsWindow(svc, btn = null) {
	return createTopWinLoader(
		svc,
		WINDOW_ID,
		WINDOW_PACK,
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initRecordsWindow(svc, window),
		(window) => updateRecordsWindow(svc, window),
		true,
	)(btn);
}

export function openRecordsWindow(svc, btn = null) {
	return createTopWinLoader(
		svc,
		WINDOW_ID,
		WINDOW_PACK,
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initRecordsWindow(svc, window),
		(window) => updateRecordsWindow(svc, window),
		true,
	)(btn);
}

/**
 * The faction/alignment help is already the GTV_REF *string* (Table_GetValue resolves the
 * strref, GUIScript.cpp), so upstream's `GetString(20106) + "\n\n" + faction_help` is a plain
 * concatenation (GUIREC.py:254, :267).
 * @param {object} _svc the GUI-script facade
 * @param {string} text the help line
 * @returns {string}
 */
function helpText(_svc, text) {
	return String(text ?? "");
}

/**
 * OpenInformationWindow (GUIREC.py:600–650) — the kills page: the party shares, the
 * vanquished, the time spent and the favourites, plus its Biography button.
 * @param {object} svc the GUI-script facade
 */
export function openInformationWindow(svc) {
	if (informationWindow) {
		// :604–611 — the second press closes; a biography on top closes first
		if (biographyWindow) openBiographyWindow(svc);
		informationWindow.close?.();
		informationWindow = null;
		return;
	}

	const window = svc.loadWindow?.(WINDOW_INFO, WINDOW_PACK) ?? null; // :613
	if (!window) {
		Log(LogLevel.ERROR, "pst/GUIREC", "OpenInformationWindow: GUIREC:5 is unavailable");
		return;
	}
	informationWindow = window;

	const biography = window.getControl(CID_INFO.BIOGRAPHY); // :616–618
	biography?.setText(svc.getString(4247));
	biography?.setAction(ControlAction.Click, () => openBiographyWindow(svc));

	const done = window.getControl(CID_INFO.DONE); // :621–624
	done?.setText(svc.getString(1403));
	done?.setAction(ControlAction.Click, () => openInformationWindow(svc));
	done?.makeEscape?.();

	// :626–631 — the party's kill totals, the denominator of the two share rows
	let totalPartyExp = 0;
	let totalPartyKills = 0;
	const partySize = svc.getPartySize?.() ?? 0;
	for (let i = 1; i <= partySize; i++) {
		const other = svc.getPCStats?.(i) ?? null;
		if (!other) {
			Log(LogLevel.WARNING, "pst/GUIREC", "OpenInformationWindow: no PCStats for party slot {}", i);
			continue;
		}
		totalPartyExp += other.KillsTotalXP ?? 0;
		totalPartyKills += other.KillsTotalCount ?? 0;
	}

	const pc = svc.gameGetSelectedPCSingle?.() ?? null; // :633–634
	const stats = pc ? (svc.getPCStats?.(pc) ?? null) : null;
	if (!stats) {
		Log(LogLevel.ERROR, "pst/GUIREC", "OpenInformationWindow: no PCStats for the record");
		return;
	}
	/** A strref cell; a negative one is "nothing recorded" (GetString would print -1). */
	const text = (ref) => (typeof ref === "number" && ref >= 0 ? svc.getString(ref) : "");
	const set = (id, value) => window.getControl(id)?.setText(value);

	set(CID_INFO.NAME, pc.getLongName?.() ?? pc.getName?.() ?? ""); // :636–637
	set(
		CID_INFO.CLASS,
		getActorClassTitle(pc, gsOf(svc)?.gameData, (r) => svc.getString(r)),
	); // :639–641

	// :643–646 — the strongest kill, 41275 ("none") when the PC never killed anything
	set(
		CID_INFO.KILL,
		stats.BestKilledName === -1 ? svc.getString(41275) : text(stats.BestKilledName),
	);

	// :648–650 — SetCurrentDateTokens(stat, True) only fills GAMEDAYS/HOUR; the label
	// then shows strref 41277 with those tokens substituted.
	if (svc.GetGameTime) setCurrentDateTokens(svc, stats, true);
	else Log(LogLevel.WARNING, "pst/GUIREC", "OpenInformationWindow: no clock for the time spent");
	set(CID_INFO.TIME, svc.getString(41277));

	set(CID_INFO.SPELL, text(stats.FavouriteSpell)); // :652–653
	set(CID_INFO.WEAPON, text(stats.FavouriteWeapon)); // :655–656

	// :658–669 — the two party shares, truncated like Python's `//`
	const expShare = totalPartyExp
		? Math.trunc(((stats.KillsTotalXP ?? 0) * 100) / totalPartyExp)
		: 0;
	set(CID_INFO.EXP_SHARE, `${expShare}%`);
	const killShare = totalPartyKills
		? Math.trunc(((stats.KillsTotalCount ?? 0) * 100) / totalPartyKills)
		: 0;
	set(CID_INFO.KILL_SHARE, `${killShare}%`);
	set(CID_INFO.EXP, String(stats.KillsTotalXP ?? 0)); // :671–672
	set(CID_INFO.KILLS, String(stats.KillsTotalCount ?? 0)); // :674–675

	// :677–700 — the eight value labels are repainted white every open
	const white = colorFromPy({ r: 255, g: 255, b: 255 });
	for (let id = CID_INFO.FIRST_WHITE; id <= CID_INFO.LAST_WHITE; id++) {
		const label = window.getControl(id);
		if (!label) {
			Log(LogLevel.WARNING, "pst/GUIREC", "OpenInformationWindow: no label {}", id);
			continue;
		}
		controlSetColor(gsOf(svc), label, white);
	}

	window.displayModal(ModalShadow.Gray); // :702
}

/**
 * OpenBiographyWindow (GUIREC.py:708–740) — the BIO cell of `bios.2da` for the PC's
 * SPECIFIC row. A second press closes it and puts the information page back on top.
 * @param {object} svc the GUI-script facade
 */
export function openBiographyWindow(svc) {
	if (biographyWindow) {
		// :712–718 — close, then re-show the information page's modal shadow
		biographyWindow.close?.();
		biographyWindow = null;
		if (informationWindow) informationWindow.displayModal(ModalShadow.Gray);
		else
			Log(
				LogLevel.WARNING,
				"pst/GUIREC",
				"OpenBiographyWindow: closing without an information window to restore",
			);
		return;
	}

	const window = svc.loadWindow?.(WINDOW_BIOGRAPHY, WINDOW_PACK) ?? null; // :720
	if (!window) {
		Log(LogLevel.ERROR, "pst/GUIREC", "OpenBiographyWindow: GUIREC:12 is unavailable");
		return;
	}
	biographyWindow = window;

	const pc = svc.gameGetSelectedPCSingle?.() ?? null; // :722–723
	const bios = gsOf(svc)?.gameData?.loadTable?.("bios") ?? null; // :725
	if (!bios) Log(LogLevel.ERROR, "pst/GUIREC", "OpenBiographyWindow: bios.2da is missing");
	const specific = stat(pc, IE.IE_SPECIFIC); // :726
	const row = bios?.getRowName?.(specific) ?? "";
	const cell = bios?.queryField?.(row, "BIO") ?? null;
	// `int(BioTable.GetValue(...))` upstream; a missing row is a logged refusal here.
	if (cell == null) {
		Log(
			LogLevel.WARNING,
			"pst/GUIREC",
			"OpenBiographyWindow: no bios row for SPECIFIC {}",
			specific,
		);
	} else {
		const bioText = Math.trunc(Number(cell)) || 0; // :727
		window.getControl(CID_BIO.TEXT)?.setText(svc.getString(bioText)); // :729–730
	}

	const done = window.getControl(CID_BIO.DONE); // :733–736
	done?.setText(svc.getString(1403));
	done?.setAction(ControlAction.Click, () => openBiographyWindow(svc));
	done?.makeEscape?.();

	window.displayModal(ModalShadow.Gray); // :738
}

/**
 * The levels an XP pool pays for: upstream's `while XP >= GetNextLevelExp(NextLevel, Class)`
 * (:999–1001, :1049–1052, :1076–1079) against the PST module's own GetNextLevelExp (:425–436),
 * which extrapolates past level 20 from `LVL21PLS`. That helper is what makes the Python loop
 * terminate — a table with a flat XPGAP would spin forever — so the port requires the threshold
 * to *rise* at every step and otherwise stops with a log (rule 21).
 * @param {object} svc the GUI-script facade
 * @param {number} xp the pool this class draws from
 * @param {number} startLevel the level the class is at
 * @param {string} className the class row name
 * @returns {number} how many levels the XP pays for
 */
function levelsGained(svc, xp, startLevel, className) {
	let next = startLevel;
	// bound: the XP threshold must rise; a flat table stops the walk with a warning (GetNextLevels).
	for (;;) {
		const threshold = getNextLevelExp(svc, next, className);
		if (xp < threshold) break;
		const after = getNextLevelExp(svc, next + 1, className);
		if (after <= threshold) {
			Log(
				LogLevel.WARNING,
				"pst/GUIREC",
				"the XP threshold for {} does not rise past level {} ({} xp left over); stopping there",
				className,
				next,
				xp,
			);
			break;
		}
		next += 1;
	}
	return next - startLevel;
}

/**
 * OpenLevelUpWindow (GUIREC.py:890–1183) — GUIREC:4: the Accept button, the avatar's name, class
 * and AC, the five saving throws, both HP pools and the overview text that lists what the level
 * hands out. Everything the page *decides* (the race of the level count, the HP roll, the CON
 * bonus, THAC0, the saves, the proficiency points) comes from the helpers above; this function
 * only lays it out and keeps the state AcceptLevelUp reads.
 * @param {object} svc the GUI-script facade
 */
export function openLevelUpWindow(svc) {
	const tables = getCommonTables();
	const window = svc.loadWindow?.(WINDOW_LEVELUP, WINDOW_PACK) ?? null; // :899
	if (!window) {
		Log(LogLevel.ERROR, "pst/GUIREC", "OpenLevelUpWindow: GUIREC:4 is unavailable");
		return;
	}
	levelUpWindow = window;

	// :901–905 — Accept (the page's zero control, "Done" in the later windows)
	const accept = window.getControl(CID_LEVELUP.DONE);
	if (accept) svc.Control_SetText(accept, 4192); // :904 — a strref (CHU-52)
	accept?.setAction(ControlAction.Click, () => acceptLevelUp(svc));
	accept?.makeDefault?.();

	const pc = svc.gameGetSelectedPCSingle?.() ?? null; // :907
	if (!pc) {
		Log(LogLevel.ERROR, "pst/GUIREC", "OpenLevelUpWindow: no selected PC");
		return;
	}

	// :909–912 — the bios row name stands in for the avatar (the weapprof column is keyed by it)
	const bios = gsOf(svc)?.gameData?.loadTable?.("bios", true) ?? null;
	if (!bios) Log(LogLevel.WARNING, "pst/GUIREC", "OpenLevelUpWindow: bios.2da is missing");
	const specific = pc.getStat?.(IE.IE_SPECIFIC) ?? 0;
	const avatarName = bios?.getRowName?.(specific) ?? "";

	// :914–921 — the five saving throws as they stand
	savThrows = [
		pc.getStat(IE.IE_SAVEVSDEATH),
		pc.getStat(IE.IE_SAVEVSWANDS),
		pc.getStat(IE.IE_SAVEVSPOLY),
		pc.getStat(IE.IE_SAVEVSBREATH),
		pc.getStat(IE.IE_SAVEVSSPELL),
	];
	hpGained = 0; // :923–930
	conHPBon = 0;
	thac0Updated = false;
	thac0 = 0;
	weapProfGained = 0;
	weapProfType = -1;
	currWeapProf = 0;

	// :932–947 — TNO counts his unassigned slots, companions their favoured weapon
	const tno = isNamelessOne(pc, isPST(svc));
	if (tno) {
		currWeapProf = pc.getStat(IE.IE_FREESLOTS);
	} else {
		for (let i = 0; i < 6; i++) {
			const name = tables?.WeapProfs?.getRowName?.(i) ?? "";
			const value = tables?.WeapProfs?.queryField?.(name, avatarName) ?? null;
			if (Number(value) === 1) {
				weapProfType = i;
				break;
			}
		}
	}
	for (let i = 0; i < 6; i++) currWeapProf += pc.getStat(IE.IE_PROFICIENCYBASTARDSWORD + i);

	// :949–962 — name, class and AC
	const classRow = getClassRowName(pc, -1, tables);
	cellText(svc, window.getControl(CID_LEVELUP.NAME), pc.getLongName?.() ?? "");
	cellText(
		svc,
		window.getControl(CID_LEVELUP.CLASS),
		tableGetValue(tables?.ClassText, classRow, "LOWER") ?? "", // :958 — an int strref (CHU-63)
	);
	window.getControl(CID_LEVELUP.AC)?.setText(String(stat(pc, IE.IE_ARMORCLASS))); // :962 — GetPlayerStat

	// :964–979 — the multiclass variables, overridden for TNO (fighter, mage, thief)
	const multi = isMultiClassed(pc, 1, tables, svc?.gameType === "iwd2");
	classes = [multi[1], multi[2], multi[3]];
	numClasses = multi[0];
	let isMulti = numClasses > 1;
	if (!isMulti) {
		numClasses = 1;
		classes = [pc.getStat(IE.IE_CLASS)];
	}
	if (tno) {
		isMulti = true;
		numClasses = 3;
		classes = [2, 1, 4];
	}

	// :981–982 — the levels the XP pays for and how many of them are new
	level = getNextLevels(pc, classes, svc);
	levelDiff = getLevelDiff(pc, level, svc);

	// :984–985 — LevelUp.GetNewSpells answers in module globals upstream; the port's version
	// takes the per-class (old, new) pair and answers the object acceptLevelUp saves.
	spells = getNewSpells(
		pc,
		level.map((newLevel, i) => ({
			name: getClassRowName(classes[i], "class", tables),
			level: newLevel - levelDiff[i],
			newLevel,
		})),
		svc,
	);

	// :987–992 — the thief-skill page, then the Done gate
	const level1 = level.map((l, i) => l - levelDiff[i]);
	skills = setupSkillsWindow(
		pc,
		LUSKILLS_TYPE_LEVELUP,
		levelUpWindow,
		() => redrawSkills(svc),
		level1,
		level,
		svc,
		{ classid: 0, scroll: false }, // :991 — upstream passes 0, False
	);
	redrawSkills(svc);

	let savThrUpdated = false; // :915
	if (avatarHeader.SecoLevel === 0) {
		// :994–1036 — single classed (or TNO's first class): one level count
		numOfPrimLevUp = levelsGained(svc, avatarHeader.XP, avatarHeader.PrimLevel, classRow);
		numOfSecoLevUp = 0;
		const nextLevel = avatarHeader.PrimLevel + numOfPrimLevUp;

		// :1003–1005 — the proficiency points each new level hands out
		for (let i = 0; i < numOfPrimLevUp; i++) {
			weapProfGained += gainedWeapProfs(
				svc,
				pc,
				currWeapProf + weapProfGained,
				avatarHeader.PrimLevel + i,
				avatarName,
			);
		}

		// :1007–1013 — hit points and the CON bonus
		hpGained += getSingleClassHP(svc, pc, classRow, avatarHeader.PrimLevel, numOfPrimLevUp);
		const conType = classRow === "FIGHTER" ? 0 : 1;
		conHPBon = getConHPBonus(svc, pc, numOfPrimLevUp, 0, conType);

		// :1015–1019 — THAC0, and whether it improved
		thac0 = getThac0(svc, classRow, nextLevel);
		if (thac0 < pc.getBase(IE.IE_TOHIT)) thac0Updated = true; // GetPlayerStat(pc, IE_TOHIT, 1)

		// :1021–1036 — saving throws
		if (tno) {
			savThrUpdated = getNewTNOSaves(svc, pc, classRow, savThrows, nextLevel);
		} else {
			const saveName = tables?.Classes?.queryField?.(classRow, "SAVE") ?? "";
			const saveTable = saveName ? (svc.loadTable?.(saveName) ?? null) : null;
			if (!saveTable) {
				Log(
					LogLevel.WARNING,
					"pst/GUIREC",
					"OpenLevelUpWindow: no saving-throw table for class {}",
					classRow,
				);
			} else if (nextLevel < 22) {
				for (let i = 0; i < 5; i++) {
					const thr = saveTable.queryFieldSigned?.(i, nextLevel - 1) ?? 0;
					if (thr < savThrows[i]) {
						savThrows[i] = thr;
						savThrUpdated = true;
					}
				}
			}
		}
	} else {
		// :1038–1097 — a fighter/X multiclass, "a bit hardcoded" upstream too
		numOfPrimLevUp = levelsGained(svc, avatarHeader.XP, avatarHeader.PrimLevel, "FIGHTER");
		const primNextLevel = avatarHeader.PrimLevel + numOfPrimLevUp;
		for (let i = 0; i < numOfPrimLevUp; i++) {
			weapProfGained += gainedWeapProfs(
				svc,
				pc,
				currWeapProf + weapProfGained,
				avatarHeader.PrimLevel + i,
				avatarName,
			);
		}
		// :1057–1064 — the primary class's saves
		const figSaves = svc.loadTable?.("SAVEWAR") ?? null;
		if (!figSaves) {
			Log(LogLevel.WARNING, "pst/GUIREC", "OpenLevelUpWindow: SAVEWAR is missing");
		} else if (primNextLevel < 22) {
			for (let i = 0; i < 5; i++) {
				const thr = figSaves.queryFieldSigned?.(i, primNextLevel - 1) ?? 0;
				if (thr < savThrows[i]) {
					savThrows[i] = thr;
					savThrUpdated = true;
				}
			}
		}
		// :1065–1073 — which multiclass this is: Fighter/Mage (Dak'kon) or Fighter/Thief (Annah)
		let secondClass;
		let saveName;
		if (pc.getStat(IE.IE_CLASS) === 7) {
			secondClass = "MAGE";
			saveName = "SAVEWIZ";
		} else {
			secondClass = "THIEF";
			saveName = "SAVEROG";
		}
		const saveTable = svc.loadTable?.(saveName) ?? null;
		if (!saveTable)
			Log(LogLevel.WARNING, "pst/GUIREC", "OpenLevelUpWindow: {} is missing", saveName);
		numOfSecoLevUp = levelsGained(svc, avatarHeader.XP, avatarHeader.SecoLevel, secondClass);
		const secoNextLevel = avatarHeader.SecoLevel + numOfSecoLevUp;
		if (saveTable && secoNextLevel < 22) {
			for (let i = 0; i < 5; i++) {
				const thr = saveTable.queryFieldSigned?.(i, secoNextLevel - 1) ?? 0;
				if (thr < savThrows[i]) {
					savThrows[i] = thr;
					savThrUpdated = true;
				}
			}
		}
		// :1087–1090 — halved HP per class, the CON bonus across both
		hpGained += Math.floor(
			getSingleClassHP(svc, pc, "FIGHTER", avatarHeader.PrimLevel, numOfPrimLevUp) / 2,
		);
		hpGained += Math.floor(
			getSingleClassHP(svc, pc, secondClass, avatarHeader.SecoLevel, numOfSecoLevUp) / 2,
		);
		conHPBon = getConHPBonus(svc, pc, numOfPrimLevUp, numOfSecoLevUp, 2);

		// :1092–1097 — the multiclass THAC0 uses the primary class's level
		thac0 = getThac0(svc, secondClass, primNextLevel);
		// :1096 — `GemRB.GetPlayerStat (pc, IE_TOHIT, 1)`: the BASE stat (UI-INT-4)
		if (thac0 < stat(pc, IE.IE_TOHIT, 1)) thac0Updated = true;
	}

	// :1100–1115 — the five saving throws
	window.getControl(CID_LEVELUP.SAVE_DEATH)?.setText(String(savThrows[0]));
	window.getControl(CID_LEVELUP.SAVE_WAND)?.setText(String(savThrows[1]));
	window.getControl(CID_LEVELUP.SAVE_POLY)?.setText(String(savThrows[2]));
	window.getControl(CID_LEVELUP.SAVE_BREATH)?.setText(String(savThrows[3]));
	window.getControl(CID_LEVELUP.SAVE_SPELL)?.setText(String(savThrows[4]));

	// :1117–1126 — both HP pools as they will stand after the level
	// :1117–1118 — `GemRB.GetPlayerStat`, so a downed member's -4 stays -4 instead
	// of printing 4294967292 (found-issues UI-INT-3)
	const finalCurHP = stat(pc, IE.IE_HITPOINTS) + hpGained;
	const finalMaxHP = stat(pc, IE.IE_MAXHITPOINTS) + hpGained;
	window.getControl(CID_LEVELUP.HP)?.setText(String(finalCurHP));
	window.getControl(CID_LEVELUP.HP_MAX)?.setText(String(finalMaxHP));

	// :1128–1177 — the overview text
	let overview = "";
	if (currWeapProf !== -1 && weapProfGained > 0) {
		// :1130–1136 — TNO gets the generic line, everyone else their chosen weapon's name
		let profRef = 38715;
		if (weapProfType !== -1) {
			const profName = tables?.WeapProfs?.getRowName?.(weapProfType) ?? "";
			const ref = tables?.WeapProfs?.queryField?.(profName, "NAME_REF");
			if (ref !== undefined && ref !== null) profRef = Number(ref);
		}
		overview += `+${weapProfGained} ${svc.getString(profRef)}\n`;
	}

	if (tno) {
		// :1140–1147 — characteristic points only on genuinely new ground, then the specialist text
		newCharacteristicPts = isNewMaxTNOLevel(numOfPrimLevUp); // :1141
		if (newCharacteristicPts) overview += `${newCharacteristicPts} ${svc.getString(38714)}\n`;
		const spec = handleSpecializationBonuses(
			svc,
			pc,
			classRow,
			avatarHeader.PrimLevel,
			avatarHeader.PrimLevel + numOfPrimLevUp,
		);
		overview += spec === "" ? "" : `${spec}\n`;
	} else {
		newCharacteristicPts = 0;
	}

	if (savThrUpdated) overview += `${svc.getString(38719)}\n`; // :1149–1150
	overview += `${hpGained} ${svc.getString(38713)}\n`; // :1152
	if (conHPBon) overview += `${conHPBon} ${svc.getString(38727)}\n`; // :1153–1154
	if (thac0Updated) {
		// :1156–1158 — the new THAC0 is written here, on open, not on Accept
		svc.setPlayerStat?.(pc, IE.IE_TOHIT, thac0);
		overview += `${svc.getString(38718)}\n`;
	}
	// :1160–1164 — the priest / wizard books grew
	if ((spells?.deltaD ?? 0) > 0) overview += `${svc.getString(38720)}\n`;
	if ((spells?.deltaW ?? 0) > 0) overview += `${svc.getString(38717)}\n`;
	// :1166–1168 — the thief-skill points still to spend
	if (classRow === "THIEF")
		overview += `${svc.getVar?.("SkillPointsLeft") ?? 0} ${svc.getString(38716)}\n`;
	// :1170–1173 — Dak'kon's lore: the specialist bonus the effect feedback never showed
	if (pc.getStat(IE.IE_SPECIFIC) === 6) {
		overview += `+${5 * numOfPrimLevUp} ${svc.getString(39439)}\n`;
		svc.setPlayerStat?.(pc, IE.IE_LORE, pc.getBase(IE.IE_LORE) + 5 * numOfPrimLevUp);
	}
	// :1175–1177 — Dak'kon's blade changes at its thresholds
	if (checkKarachUpgrade(svc, pc, 0, numOfPrimLevUp) === true) {
		overview += `${svc.getString(39437)}\n`;
	}

	window.getControl(CID_LEVELUP.TEXT)?.setText(overview); // :1179–1180

	window.displayModal(ModalShadow.Gray); // :1182
}

/** OnRecordsButtonLeave (GUIREC.py:249–251) — restore the overview text. */
export function onRecordsButtonLeave(svc) {
	onRecordsHelpStat(svc, -1, 0, statsOverview);
}

/** OnRecordsHelpFaction (GUIREC.py:253–256) — strref 20106 above the faction's text. */
export function onRecordsHelpFaction(svc) {
	const help = `${svc.getString(20106)}\n\n${helpText(svc, factionHelp)}`;
	onRecordsHelpStat(svc, -1, 0, help);
}

/** OnRecordsHelpArmorClass (GUIREC.py:258–260) — the AC description row. */
export function onRecordsHelpArmorClass(svc) {
	onRecordsHelpStat(svc, -1, 0, 18493);
}

/** OnRecordsHelpHitPoints (GUIREC.py:262–264) — the HP description row. */
export function onRecordsHelpHitPoints(svc) {
	onRecordsHelpStat(svc, -1, 0, 18494);
}

/** OnRecordsHelpAlignment (GUIREC.py:266–269) — strref 20105 above the alignment's text. */
export function onRecordsHelpAlignment(svc) {
	const help = `${svc.getString(20105)}\n\n${helpText(svc, alignmentHelp)}`;
	onRecordsHelpStat(svc, -1, 0, help);
}

/**
 * OnRecordsHelpStat (GUIREC.py:281–286) — put `strref` in the help area and, when a stat row
 * is named, append that `abcomm` row with its two bonuses formatted in.
 * @param {object} svc the GUI-script facade
 * @param {number|string} row the abcomm row (a stat value) or -1 for plain text
 * @param {number|string} col the abcomm column (e.g. "STR")
 * @param {number|string} strref the help text or strref
 * @param {number} [bon1] @param {number} [bon2] the two `{}` slots
 */
export function onRecordsHelpStat(svc, row, col, strref, bon1 = 0, bon2 = 0) {
	const textArea = recordsWindow?.getControl(CID.HELP); // :282
	textArea?.setText(typeof strref === "number" ? (svc.getString?.(strref) ?? "") : String(strref));
	if (row !== -1 && statTable && textArea) {
		const ref = statTable.queryField?.(String(row), col); // :285
		const help = svc.getString?.(Number(ref)) ?? "";
		// STRING_FLAGS_RESOLVE_TAGS keeps the markup; `.format(bon1, bon2)` fills the slots.
		textArea.appendText?.(`\n\n${pyFormat(help, bon1, bon2)}`);
	}
}

/** OnRecordsHelpStrength (GUIREC.py:288–305) — strmod + strmodex, the 19 row above 60. */
export function onRecordsHelpStrength(svc) {
	const pc = svc.gameGetSelectedPCSingle?.();
	let s = stat(pc, IE.IE_STR);
	const e = stat(pc, IE.IE_STREXTRA);
	const tables = getCommonTables();
	const strMod = (row, col) => tables?.StrMod?.queryField?.(row, col) ?? 0;
	const strModEx = (row, col) => tables?.StrModEx?.queryField?.(row, col) ?? 0;
	let x = Number(strMod(s, 0)) + Number(strModEx(e, 0));
	let y = Number(strMod(s, 1)) + Number(strModEx(e, 1));
	if (x === 0) {
		// :298–300 — the STR 16 case prints one number
		x = y;
		y = 0;
	}
	if (e > 60) s = 19; // :301–302
	onRecordsHelpStat(svc, s, "STR", 18489, x, y);
}

/** OnRecordsHelpDexterity (GUIREC.py:307–321) — the negated `dexmod` AC cell. */
export function onRecordsHelpDexterity(svc) {
	const dexMod = gsOf(svc)?.gameData?.loadTable?.("dexmod") ?? null;
	const dex = stat(svc.gameGetSelectedPCSingle?.(), IE.IE_DEX);
	const x = -Number(dexMod?.queryField?.(dex, 2) ?? 0);
	onRecordsHelpStat(svc, dex, "DEX", 18487, x);
}

/** OnRecordsHelpIntelligence (GUIREC.py:323–330). */
export function onRecordsHelpIntelligence(svc) {
	const int = stat(svc.gameGetSelectedPCSingle?.(), IE.IE_INT);
	onRecordsHelpStat(svc, int, "INT", 18488);
}

/** OnRecordsHelpWisdom (GUIREC.py:332–339). */
export function onRecordsHelpWisdom(svc) {
	const wis = stat(svc.gameGetSelectedPCSingle?.(), IE.IE_WIS);
	onRecordsHelpStat(svc, wis, "WIS", 18490);
}

/** OnRecordsHelpConstitution (GUIREC.py:341–355) — `hpconbon` is read one row up. */
export function onRecordsHelpConstitution(svc) {
	const conBonus = gsOf(svc)?.gameData?.loadTable?.("hpconbon") ?? null;
	const con = stat(svc.gameGetSelectedPCSingle?.(), IE.IE_CON);
	const x = Number(conBonus?.queryField?.(con - 1, 1) ?? 0);
	onRecordsHelpStat(svc, con, "CON", 18491, x);
}

/** OnRecordsHelpCharisma (GUIREC.py:357–364) — CHR's description is strref 1903. */
export function onRecordsHelpCharisma(svc) {
	const cha = stat(svc.gameGetSelectedPCSingle?.(), IE.IE_CHR);
	onRecordsHelpStat(svc, cha, "CHR", 1903);
}

/**
 * GetCharacterHeader (GUIREC.py:366–422) — fill the module's header dictionary: TNO reads
 * the stat that belongs to his *current* class (XP/level pairs per class), a multiclassed
 * character halves the XP and shows a second class, everyone else is single-classed.
 * @param {object} svc the GUI-script facade
 * @param {object} pc the selected PC
 */
export function getCharacterHeader(svc, pc) {
	let classId = stat(pc, IE.IE_CLASS) - 1; // :369
	const multi = hasMultiClassBits(pc, getCommonTables()); // :370
	const classes = getCommonTables()?.Classes ?? null;

	if (isNamelessOne(pc, isPST(svc))) {
		// :373–390 — TNO: PrimClass is his current one, no second class.
		avatarHeader.PrimClass = classes?.getRowName?.(classId) ?? "";
		avatarHeader.SecoClass = "*";
		avatarHeader.SecoLevel = 0;
		if (avatarHeader.PrimClass === "FIGHTER") {
			avatarHeader.PrimLevel = stat(pc, IE.IE_LEVEL);
			avatarHeader.XP = stat(pc, IE.IE_XP);
		} else if (avatarHeader.PrimClass === "MAGE") {
			avatarHeader.PrimLevel = stat(pc, IE.IE_LEVEL2);
			avatarHeader.XP = stat(pc, IE.IE_XP_MAGE);
		} else {
			avatarHeader.PrimLevel = stat(pc, IE.IE_LEVEL3);
			avatarHeader.XP = stat(pc, IE.IE_XP_THIEF);
		}
		avatarHeader.PrimNextLevXP = getNextLevelExp(
			svc,
			avatarHeader.PrimLevel,
			avatarHeader.PrimClass,
		);
		avatarHeader.SecoNextLevXP = 0;
	} else {
		// :391–418 — everyone else: single class, or a multiclass pair.
		avatarHeader.PrimLevel = stat(pc, IE.IE_LEVEL);
		avatarHeader.XP = stat(pc, IE.IE_XP);
		if (multi) {
			avatarHeader.XP = Math.floor(avatarHeader.XP / 2);
			avatarHeader.SecoLevel = stat(pc, IE.IE_LEVEL2);
			avatarHeader.PrimClass = "FIGHTER";
			// :400–405 — 3 is fighter/mage, everything else here is fighter/thief.
			classId = multi === 3 ? 0 : 3;
			avatarHeader.SecoClass = classes?.getRowName?.(classId) ?? "";
			avatarHeader.PrimNextLevXP = getNextLevelExp(
				svc,
				avatarHeader.PrimLevel,
				avatarHeader.PrimClass,
			);
			avatarHeader.SecoNextLevXP = getNextLevelExp(
				svc,
				avatarHeader.SecoLevel,
				avatarHeader.SecoClass,
			);
			// :411–412 — the second class is displayed lowercased.
			const classText = getCommonTables()?.ClassText;
			// :412 — GTV_REF: the resolved lowercase name, not the strref digits (CHU-63).
			avatarHeader.SecoClass = tableGetValue(
				classText,
				avatarHeader.SecoClass,
				"LOWER",
				GTV.REF,
				svc.getString,
			);
		} else {
			avatarHeader.SecoLevel = 0;
			avatarHeader.PrimClass = classes?.getRowName?.(classId) ?? "";
			avatarHeader.SecoClass = "*";
			avatarHeader.PrimNextLevXP = getNextLevelExp(
				svc,
				avatarHeader.PrimLevel,
				avatarHeader.PrimClass,
			);
			avatarHeader.SecoNextLevXP = 0;
		}
	}

	// :420–421 — the primary class is displayed lowercased too.
	const classText = getCommonTables()?.ClassText;
	// :421 — GTV_REF, as above (CHU-63).
	avatarHeader.PrimClass = tableGetValue(
		classText,
		avatarHeader.PrimClass,
		"LOWER",
		GTV.REF,
		svc.getString,
	);
	return avatarHeader;
}

/**
 * GetNextLevelExp (GUIREC.py:425–435) — PST's own variant of LUCommon's: past level 20 the
 * threshold is extrapolated from `LVL21PLS`'s XPGAP column (LUCommon's helper stops at the
 * last NextLevel column and answers 0).
 * @param {object} svc the GUI-script facade
 * @param {number} level the current level
 * @param {string} className the class row
 */
export function getNextLevelExp(svc, level, className) {
	const nextLevel = getCommonTables()?.NextLevel ?? null;
	if (level < 20) {
		// :427 — GetValue(Class, str(Level + 1))
		return Number(nextLevel?.queryField?.(className, String(level + 1)) ?? 0);
	}
	const after21 = gsOf(svc)?.gameData?.loadTable?.("LVL21PLS") ?? null;
	const expGap = Number(after21?.queryField?.(className, "XPGAP") ?? 0); // :430
	const levDiff = level - 19; // :431
	const lev20Exp = Number(nextLevel?.queryField?.(className, "20") ?? 0); // :432
	return lev20Exp + levDiff * expGap; // :433
}

/**
 * GetStatOverview (GUIREC.py:438–598) — the sheet's big help text: class/level/XP per class,
 * the state row, AC bonuses, resistances, proficiencies, saving throws, weapon proficiency
 * rows, the ability bonuses, and the bonus spells for a cleric.
 * @param {object} svc the GUI-script facade
 * @param {object} pc the selected PC
 * @returns {string} the `[p]`-wrapped stat description
 */
export function getStatOverview(svc, pc) {
	const won = "[color=FFFFFF]"; // :439–440
	const woff = "[/color]";
	const GS = (which) => stat(pc, which); // :442
	const stats = [];
	const tables = getCommonTables();
	const className = getClassRowName(pc, -1, tables); // used at :547 and :591
	// GUIRECCommon.GetValidSkill reads the shared clskills table (GUIRECCommon.py:486–500).
	const skill = (which) => getValidSkill(pc, which, svc, tables?.ClassSkills ?? null, tables);

	// :446–463 — the class block: one row for a single class, a pair for TNO's dual display.
	if (avatarHeader.SecoLevel === 0) {
		stats.push([avatarHeader.PrimClass, "", "d"]);
		stats.push([48156, avatarHeader.PrimLevel, ""]);
		stats.push([19673, avatarHeader.XP, ""]);
		stats.push([19674, avatarHeader.PrimNextLevXP, ""]);
	} else {
		stats.push([19414, "", ""]);
		stats.push(null);
		stats.push([avatarHeader.PrimClass, "", "d"]);
		stats.push([48156, avatarHeader.PrimLevel, ""]);
		stats.push([19673, avatarHeader.XP, ""]);
		stats.push([19674, avatarHeader.PrimNextLevXP, ""]);
		stats.push(null);
		stats.push([avatarHeader.SecoClass, "", "d"]);
		stats.push([48156, avatarHeader.SecoLevel, ""]);
		stats.push([19673, avatarHeader.XP, ""]);
		stats.push([19674, avatarHeader.SecoNextLevXP, ""]);
	}

	// :465–472 — the current state's name.
	stats.push(null);
	const states = gsOf(svc)?.gameData?.loadTable?.("states") ?? null;
	const stateId = GS(IE.IE_STATE_ID);
	// :469 — GetValue(…, GTV_REF) answers the resolved state name (CHU-63); the raw cell
	// was the strref's digits.
	const stateName = String(
		tableGetValue(states, String(stateId), "NAME_REF", GTV.REF, svc.getString) ?? "",
	);
	stats.push([`${won}${svc.getString(59856)}${woff}`, "", "d"]);
	stats.push([stateName, "", "d"]);
	stats.push(null);

	// :474–484 — AC bonuses, each shown negated and positive-signed.
	stats.push(67049);
	stats.push([67204, -1 * GS(IE.IE_ACSLASHINGMOD), "p"]);
	stats.push([67205, -1 * GS(IE.IE_ACPIERCINGMOD), "p"]);
	stats.push([67206, -1 * GS(IE.IE_ACCRUSHINGMOD), "p"]);
	stats.push([67207, -1 * GS(IE.IE_ACMISSILEMOD), "p"]);
	stats.push(null);

	// :487–511 — resistances, all percentages.
	stats.push(67208);
	for (const [ref, which] of [
		[67209, IE.IE_RESISTFIRE],
		[67210, IE.IE_RESISTMAGICFIRE],
		[67211, IE.IE_RESISTCOLD],
		[67212, IE.IE_RESISTMAGICCOLD],
		[67213, IE.IE_RESISTELECTRICITY],
		[67214, IE.IE_RESISTACID],
		[67215, IE.IE_RESISTMAGIC],
		[67216, IE.IE_RESISTSLASHING],
		[67217, IE.IE_RESISTPIERCING],
		[67218, IE.IE_RESISTCRUSHING],
		[67219, IE.IE_RESISTMISSILE],
	]) {
		stats.push([ref, GS(which), "%"]);
	}
	stats.push(null);

	// :513–550 — proficiencies: THAC0 (a stat pair row), APR halves, skills.
	stats.push(4220);
	stats.push([4208, IE.IE_TOHIT, "s"]);
	let apr = svc.GetCombatDetails?.(pc, 0)?.APR ?? 2; // :518–522
	apr = apr || 2;
	// :524–527 — an odd APR prints a half, "½" is chr(189).
	const aprText = apr & 1 ? `${Math.floor(apr / 2)}\u00bd` : String(Math.floor(apr / 2));
	stats.push([4209, aprText, ""]);
	stats.push([4210, GS(IE.IE_LORE), ""]);
	stats.push([4211, skill(IE.IE_LOCKPICKING), "%"]);
	stats.push([4212, skill(IE.IE_STEALTH), "%"]);
	stats.push([4213, skill(IE.IE_TRAPS), "%"]);
	stats.push([4214, skill(IE.IE_PICKPOCKET), "%"]);
	stats.push([4215, GS(IE.IE_TRACKING), ""]);
	stats.push([4218, GS(IE.IE_LAYONHANDSAMOUNT), ""]);
	// :548–549 — backstab only for a currently-thief TNO.
	if (className.includes("THIEF")) stats.push([4219, GS(IE.IE_BACKSTABDAMAGEMULTIPLIER), "x"]);
	stats.push(null);

	// :552–564 — the five saving throws (stat pairs).
	stats.push(4221);
	stats.push([4222, IE.IE_SAVEVSDEATH, "s"]);
	stats.push([4223, IE.IE_SAVEVSWANDS, "s"]);
	stats.push([4224, IE.IE_SAVEVSPOLY, "s"]);
	stats.push([4225, IE.IE_SAVEVSBREATH, "s"]);
	stats.push([4226, IE.IE_SAVEVSSPELL, "s"]);
	stats.push(null);

	// :566–583 — weapon proficiencies, with the free-slot row only for TNO.
	stats.push(4227);
	if (isNamelessOne(pc, isPST(svc))) stats.push([55011, GS(IE.IE_FREESLOTS), "0"]);
	stats.push([33642, GS(IE.IE_PROFICIENCYBASTARDSWORD), "+"]);
	stats.push([33649, GS(IE.IE_PROFICIENCYLONGSWORD), "+"]);
	stats.push([33651, GS(IE.IE_PROFICIENCYSHORTSWORD), "+"]);
	stats.push([44990, GS(IE.IE_PROFICIENCYAXE), "+"]);
	stats.push([33653, GS(IE.IE_PROFICIENCYTWOHANDEDSWORD), "+"]);
	stats.push([33655, GS(IE.IE_PROFICIENCYKATANA), "+"]);
	stats.push(null);

	// :585–588 — the ability bonus block.
	stats.push(...getAbilityBonuses(pc, svc, false));
	stats.push(null);

	// :590–595 — a cleric also gets the bonus-spell matrix.
	if (className.includes("CLERIC")) {
		stats.push(4238);
		stats.push(...getBonusSpells(pc, svc, false));
		stats.push(null);
	}

	return typeSetStats(stats, pc, svc, true); // :597
}

/**
 * GetNewTNOSaves (GUIREC.py:1184–1217) — TNO takes the best saving throw of *every* class he
 * has reached, each table read at that class's (possibly just raised) level. `savThrows` is
 * updated in place, like upstream's out-parameter, and the answer says whether any row moved.
 * @param {object} svc the GUI-script facade
 * @param {object} pc the levelling PC
 * @param {string} className the class being levelled ("FIGHTER" | "MAGE" | anything = thief)
 * @param {number[]} savThrows the five saves, mutated
 * @param {number} nextLevel the class level being reached
 * @returns {boolean} true when at least one save improved
 */
export function getNewTNOSaves(svc, pc, className, savThrows, nextLevel) {
	const figSaves = svc.loadTable?.("SAVEWAR") ?? null; // :1186–1188
	const magSaves = svc.loadTable?.("SAVEWIZ") ?? null;
	const thiSaves = svc.loadTable?.("SAVEROG") ?? null;
	if (!figSaves || !magSaves || !thiSaves)
		Log(LogLevel.ERROR, "pst/GUIREC", "GetNewTNOSaves: a SAVE table is missing");

	// :1190–1200 — the three class levels, minus one because the tables are 0-based; the class
	// being levelled is the one that moves.
	let fighterLevel = stat(pc, IE.IE_LEVEL) - 1;
	let mageLevel = stat(pc, IE.IE_LEVEL2) - 1;
	let thiefLevel = stat(pc, IE.IE_LEVEL3) - 1;
	if (className === "FIGHTER") fighterLevel = nextLevel - 1;
	else if (className === "MAGE") mageLevel = nextLevel - 1;
	else thiefLevel = nextLevel - 1;

	// :1202–1216 — the table runs out at level 21, after which the save stays put
	let updated = false;
	for (const [table, level] of [
		[figSaves, fighterLevel],
		[magSaves, mageLevel],
		[thiSaves, thiefLevel],
	]) {
		if (level >= 21) continue;
		for (let i = 0; i < 5; i++) {
			const value = Number(table?.queryField?.(i, level) ?? 0);
			if (value < savThrows[i]) {
				savThrows[i] = value;
				updated = true;
			}
		}
	}
	return updated;
}

/**
 * IsNewMaxTNOLevel (GUIREC.py:1220–1224) — how many of the levels gained are levels TNO has
 * never reached in *any* class (`max(Level - LevelDiff)` is his previous best).
 * @param {number} levelDiff the levels gained this time
 * @returns {number} the part of `levelDiff` that is genuinely new ground
 */
export function isNewMaxTNOLevel(gained) {
	// :1221 — max(map(lambda x, y: x - y, Level, LevelDiff)), i.e. the *module* arrays
	const oldLevels = level.map((lvl, i) => lvl - (levelDiff[i] ?? 0));
	const maxOldLevel = Math.max(...(oldLevels.length ? oldLevels : [0])); // :1221
	const newLevel = avatarHeader.PrimLevel + gained; // :1222
	return Math.max(0, newLevel - maxOldLevel); // :1223
}

/**
 * GetSingleClassHP (GUIREC.py:1226–1251) — the HP roll for `levelDiff` levels of one class.
 * TNO only rolls for genuinely new levels and gets a flat 1 HP for the repeats.
 * @param {object} svc the GUI-script facade
 * @param {object} pc the levelling PC
 * @param {string} className the class row
 * @param {number} level the level he is at
 * @param {number} levelDiff the levels gained
 * @returns {number} the HP gained
 */
export function getSingleClassHP(svc, pc, className, level, levelDiff) {
	let total = 0;
	let diff = levelDiff;
	if (isNamelessOne(pc, isPST(svc))) {
		// :1229–1234
		const newHighPrimLevels = isNewMaxTNOLevel(levelDiff);
		if (newHighPrimLevels === 0) return levelDiff;
		total = levelDiff - newHighPrimLevels;
		diff = newHighPrimLevels;
	}

	const hpClassTable = svc.loadTable?.("hpclass") ?? null; // :1236–1237
	const tableName = hpClassTable?.queryField?.(className, "TABLE") ?? null;
	const hpTable = tableName ? (svc.loadTable?.(String(tableName)) ?? null) : null;
	if (!hpTable) {
		Log(LogLevel.ERROR, "pst/GUIREC", "GetSingleClassHP: no hpclass table for {}", className);
		return total;
	}

	for (let i = 0; i < diff; i++) {
		// :1239–1244 — the table stops at level 20, the formula does not
		const row = String(Math.min(level + i, 20));
		const sides = Number(hpTable?.queryField?.(row, "SIDES") ?? 0);
		const rolls = Number(hpTable?.queryField?.(row, "ROLLS") ?? 0);
		const modifier = Number(hpTable?.queryField?.(row, "MODIFIER") ?? 0);
		total += svc.roll?.(rolls, sides, modifier) ?? 0; // :1250
	}
	return total;
}

/**
 * GetConHPBonus (GUIREC.py:1253–1269) — the CON bonus per level, from the half-rate row for a
 * multi-class pair. `levelUpType` is 0 for a pure fighter, 1 for mage/priest/thief and 2 for a
 * multiclass pair (warrior half + other half).
 * @param {object} svc the GUI-script facade
 * @param {object} pc the levelling PC
 * @param {number} numPrimLevels primary levels gained
 * @param {number} numSecoLevels secondary levels gained
 * @param {number} levelUpType 0 fighter, 1 other, 2 multiclass
 * @returns {number} the bonus HP
 */
export function getConHPBonus(svc, pc, numPrimLevels, numSecoLevels, levelUpType) {
	let prim = numPrimLevels;
	if (isNamelessOne(pc, isPST(svc))) {
		// :1255–1258 — only genuinely new levels carry a CON bonus
		prim = isNewMaxTNOLevel(prim);
		if (prim === 0) return 0;
	}
	const table = svc.loadTable?.("HPCONBON") ?? null; // :1260
	if (!table) {
		Log(LogLevel.ERROR, "pst/GUIREC", "GetConHPBonus: HPCONBON is missing");
		return 0;
	}
	const con = String(stat(pc, IE.IE_CON)); // :1262
	if (levelUpType === 0) return Number(table.queryField?.(con, "WARRIOR") ?? 0) * prim;
	if (levelUpType === 1) return Number(table.queryField?.(con, "OTHER") ?? 0) * prim;
	// :1269 — the pair's two halves are floored separately
	return (
		Math.trunc((Number(table.queryField?.(con, "WARRIOR") ?? 0) * prim) / 2) +
		Math.trunc((Number(table.queryField?.(con, "OTHER") ?? 0) * numSecoLevels) / 2)
	);
}

/**
 * GetThac0 (GUIREC.py:1271–1279) — the THAC0 table's cell for a class at a level, clamped at 60
 * because the table runs out there.
 * @param {object} svc the GUI-script facade
 * @param {string} className the class row
 * @param {number} level the level to read
 * @returns {number} the THAC0
 */
export function getThac0(svc, className, level) {
	const table = svc.loadTable?.("THAC0") ?? null; // :1273
	if (!table) {
		Log(LogLevel.ERROR, "pst/GUIREC", "GetThac0: the THAC0 table is missing");
		return 0;
	}
	const row = Math.min(level, 60); // :1275–1277
	return Number(table.queryField?.(className, String(row)) ?? 0);
}

/**
 * GainedWeapProfs (GUIREC.py:1281–1297) — the proficiency points a level hands out. TNO only
 * gains them while he is a fighter (and after level 20 at one point per three levels);
 * everyone else follows `charprof.2da`'s per-level row.
 * @param {object} svc the GUI-script facade
 * @param {object} pc the levelling PC
 * @param {number} currProf the points already held
 * @param {number} currLevel the current class level
 * @param {string} avatarName the `bios` row name (upstream's TNO test)
 * @returns {number} the points gained
 */
export function gainedWeapProfs(svc, pc, currProf, currLevel, avatarName) {
	// :1282–1283 — upstream compares the *lowercased* PrimClass with "FIGHTER", so this arm is
	// always taken for TNO, i.e. GemRB never grants him proficiency points. Mirrored on purpose
	// (parity is the law); see GR-2 in found-issues.md.
	if (avatarName === "NAMELESS" && avatarHeader.PrimClass !== "FIGHTER") return 0;
	const nextLevel = currLevel + 1; // :1286
	if (nextLevel < 21) {
		// :1288–1290 — the table stops at level 20
		const charProfs = getCommonTables()?.CharProfs ?? svc.loadTable?.("charprof") ?? null;
		const maxProf = Number(charProfs?.queryField?.(String(nextLevel), avatarName) ?? 0);
		return maxProf - currProf;
	}
	// :1294–1296 — TNO keeps gaining one point every three levels
	if (isNamelessOne(pc, isPST(svc)) && currProf - 3 <= Math.trunc(nextLevel / 3)) return 1;
	return 0;
}

/**
 * RedrawSkills (GUIREC.py:881–888) — Done only unlocks once the thief-skill pool is empty.
 * @param {object} svc the GUI-script facade
 */
export function redrawSkills(svc) {
	const done = levelUpWindow?.getControl(CID_LEVELUP.DONE) ?? null; // :882
	if (!done) {
		Log(LogLevel.WARNING, "pst/GUIREC", "RedrawSkills: no level-up window to redraw");
		return;
	}
	const left = svc.getVar?.("SkillPointsLeft"); // :884 — GetVar answers None when unset
	done.setState(left === 0 ? ButtonState.ENABLED : ButtonState.DISABLED);
}

/**
 * AcceptLevelUp (GUIREC.py:741–783) — the Done press: write the five saving throws, the HP the
 * window rolled, the proficiency point (the chosen weapon for a companion, the "unused slots"
 * dummy for TNO), the class level(s) — TNO's in the stat belonging to his *current* class — then
 * commit the thief skills and the new spell slots, close the page and hand over to NewLife.
 * @param {object} svc the GUI-script facade
 */
export function acceptLevelUp(svc) {
	const pc = svc.gameGetSelectedPCSingle?.() ?? null; // :743
	if (!pc) {
		Log(LogLevel.ERROR, "pst/GUIREC", "AcceptLevelUp: no selected PC");
		return;
	}
	const set = (statID, value) => svc.setPlayerStat?.(pc, statID, value);
	const get = (statID, base = 0) => svc.getPlayerStat?.(pc, statID, base) ?? 0;

	// :744–748 — the saving throws the window computed
	set(IE.IE_SAVEVSDEATH, savThrows[0]);
	set(IE.IE_SAVEVSWANDS, savThrows[1]);
	set(IE.IE_SAVEVSPOLY, savThrows[2]);
	set(IE.IE_SAVEVSBREATH, savThrows[3]);
	set(IE.IE_SAVEVSSPELL, savThrows[4]);

	// :749–752 — both HP pools grow by the roll (the base value, not the modified one)
	set(IE.IE_MAXHITPOINTS, get(IE.IE_MAXHITPOINTS, 1) + hpGained);
	set(IE.IE_HITPOINTS, get(IE.IE_HITPOINTS, 1) + hpGained);

	// :754–761 — a companion's point goes into the chosen weapon, TNO's into the free slots
	if (weapProfType !== -1)
		set(IE.IE_PROFICIENCYBASTARDSWORD + weapProfType, currWeapProf + weapProfGained);
	else set(IE.IE_FREESLOTS, get(IE.IE_FREESLOTS) + weapProfGained);

	// :763–771 — TNO stores the level in the stat of the class he is currently in
	const switcherClass = namelessOneClass(pc, isPST(svc), getCommonTables());
	if (switcherClass) {
		const newLevel = avatarHeader.PrimLevel + numOfPrimLevUp;
		set(LEVEL_STATS[switcherClass] ?? IE.IE_LEVEL, newLevel);
	} else {
		set(IE.IE_LEVEL, get(IE.IE_LEVEL) + numOfPrimLevUp);
		if (avatarHeader.SecoLevel !== 0) set(IE.IE_LEVEL2, get(IE.IE_LEVEL2) + numOfSecoLevUp);
	}

	// :773 — the thief-skill picks the page was editing
	if (skills) skills.save();
	else Log(LogLevel.WARNING, "pst/GUIREC", "AcceptLevelUp: no skill window to save");

	// :775–780 — upstream overrides LevelUp's module globals here; the port hands the same
	// state straight to the spell saver.
	if (spells) saveNewSpells(pc, spells, svc);
	else Log(LogLevel.WARNING, "pst/GUIREC", "AcceptLevelUp: no new-spell state to save");

	levelUpWindow?.close?.(); // :782
	openLUStatsWindow(svc, true, newCharacteristicPts); // :783
}

/**
 * HandleSpecializationBonuses (GUIREC.py:785–879) — TNO's class specialisations: the first one at
 * level 7 (STR for a fighter, DEX for a thief, INT otherwise, recorded as GLOBAL "Specialist" 1–3),
 * the upgrade at level 12 (4–6) or, when another class got there first, that class's first bonus
 * with a 6 offset (7–9). `bumpStat` also queues the floating message the original got from its
 * applied effect, and the returned text is what the window appends to its overview.
 * @param {object} svc the GUI-script facade
 * @param {object} pc the levelling PC
 * @param {string} className the class being levelled
 * @param {number} _oldLevel the level he was at (unused upstream too)
 * @param {number} newLevel the level he reaches
 * @returns {string} the feedback text
 */
export function handleSpecializationBonuses(svc, pc, className, _oldLevel, newLevel) {
	const specialist = Number(svc.GetGameVar?.("Specialist") ?? 0); // :810
	if (specialist >= 4) return ""; // :811–813 — every upgrade is already spent

	let feedback = "";
	/**
	 * BumpStat (:818–833) — raise the stat by `diff` on top of its base and mirror the original's
	 * floating message; the ones the original forgot are in the map below.
	 */
	const bumpStat = (statID, diff) => {
		const base = svc.getPlayerStat?.(pc, statID, 1) ?? 0;
		svc.setPlayerStat?.(pc, statID, base + diff);
		const ref = SPECIALIST_MESSAGES[statID];
		if (ref === undefined) return;
		// Upstream formats the *party id* into the action; a script opcode needs a global id.
		const action = `FloatMessage(${pc.getGlobalID?.() ?? 0}, ${ref + 1000000})`;
		svc.executeString?.(action, pc);
		feedback += `${svc.getString(ref)} `;
	};
	/** GrantFirstBonus (:835–849) — the level-7 grant, `specBase` moves it into the 7–9 band. */
	const grantFirstBonus = (specBase = 0) => {
		let specVal;
		if (className === "FIGHTER") {
			bumpStat(IE.IE_STR, 1);
			specVal = 1;
		} else if (className === "THIEF") {
			bumpStat(IE.IE_DEX, 1);
			specVal = 2;
		} else {
			bumpStat(IE.IE_INT, 1);
			specVal = 3;
		}
		svc.SetGlobal?.("Specialist", "GLOBAL", specBase + specVal);
	};

	if (specialist === 0) {
		if (newLevel < 7) return feedback; // :851–853
		grantFirstBonus(); // :855–857
		return feedback;
	}

	// :860–862 — from here the specialist is 1, 2 or 3, i.e. the level-7 grant is already spent
	if (newLevel < 12) return feedback;

	// :864–877 — the level-12 upgrade, or another class's first grant with the 6 offset
	if (className === "FIGHTER") {
		if (specialist === 1) {
			bumpStat(IE.IE_STR, 1);
			bumpStat(IE.IE_CON, 1);
			bumpStat(IE.IE_MAXHITPOINTS, 3);
			bumpStat(IE.IE_HITPOINTS, 3); // the original never drew this one
			svc.SetGlobal?.("Specialist", "GLOBAL", 4);
		} else grantFirstBonus(6);
	} else if (className === "THIEF") {
		if (specialist === 2) {
			bumpStat(IE.IE_DEX, 2);
			bumpStat(IE.IE_LUCK, 1);
			svc.SetGlobal?.("Specialist", "GLOBAL", 5);
		} else grantFirstBonus(6);
	} else if (specialist === 3) {
		bumpStat(IE.IE_INT, 2);
		bumpStat(IE.IE_WIS, 1);
		bumpStat(IE.IE_LORE, 5);
		svc.SetGlobal?.("Specialist", "GLOBAL", 6);
	} else grantFirstBonus(6);
	return feedback;
}

/** The module state, for the next slice and the tests (GUIREC.py:43–55, :111–114). */
export function getRecordsWindow() {
	return recordsWindow;
}
export function getStatTable() {
	return statTable;
}
export function getStatsOverview() {
	return statsOverview;
}
export function getAvatarHeader() {
	return avatarHeader;
}
export function getLevelUpWindow() {
	return levelUpWindow;
}
/** Install the level-up window (GUIREC.py:899) — slice 3's own state, shared with its pins. */
export function setLevelUpWindow(window) {
	levelUpWindow = window;
}
/** The level-up module state (:50–55), so the next slice shares one truth. */
export function getLevelUpState() {
	return {
		levelDiff,
		level,
		classes,
		numClasses,
		newCharacteristicPts,
		levelUpWindow,
		informationWindow,
		biographyWindow,
		savThrows,
		hpGained,
		conHPBon,
		thac0Updated,
		thac0,
		weapProfType,
		currWeapProf,
		weapProfGained,
		numOfPrimLevUp,
		numOfSecoLevUp,
		skills,
		spells,
	};
}
export function setLevelUpState({
	levelDiff: diff,
	level: lvl,
	classes: cls,
	numClasses: num,
	newCharacteristicPts: pts,
	savThrows: saves,
	hpGained: hp,
	conHPBon: conBon,
	thac0Updated: thac0Moved,
	thac0: thac0Value,
	weapProfType: profType,
	currWeapProf: currProf,
	weapProfGained: profGained,
	numOfPrimLevUp: primUps,
	numOfSecoLevUp: secoUps,
	skills: skillWindow,
	spells: spellState,
} = {}) {
	if (diff !== undefined) levelDiff = diff;
	if (lvl !== undefined) level = lvl;
	if (cls !== undefined) classes = cls;
	if (num !== undefined) numClasses = num;
	if (pts !== undefined) newCharacteristicPts = pts;
	if (saves !== undefined) savThrows = saves;
	if (hp !== undefined) hpGained = hp;
	if (conBon !== undefined) conHPBon = conBon;
	if (thac0Moved !== undefined) thac0Updated = thac0Moved;
	if (thac0Value !== undefined) thac0 = thac0Value;
	if (profType !== undefined) weapProfType = profType;
	if (currProf !== undefined) currWeapProf = currProf;
	if (profGained !== undefined) weapProfGained = profGained;
	if (primUps !== undefined) numOfPrimLevUp = primUps;
	if (secoUps !== undefined) numOfSecoLevUp = secoUps;
	if (skillWindow !== undefined) skills = skillWindow;
	if (spellState !== undefined) spells = spellState;
}
/** Drop every module global (a new game / a test fixture). */
export function resetRecordsWindow() {
	recordsWindow = null;
	levelUpWindow = null;
	informationWindow = null;
	biographyWindow = null;
	statTable = null;
	statsOverview = null;
	factionHelp = "";
	alignmentHelp = "";
	Object.assign(avatarHeader, {
		PrimClass: "",
		SecoClass: "",
		PrimLevel: 0,
		SecoLevel: 0,
		XP: 0,
		PrimNextLevXP: 0,
		SecoNextLevXP: 0,
	});
	levelDiff = [];
	level = [];
	savThrows = [0, 0, 0, 0, 0];
	hpGained = 0;
	conHPBon = 0;
	thac0Updated = false;
	thac0 = 0;
	weapProfType = -1;
	currWeapProf = 0;
	weapProfGained = 0;
	numOfPrimLevUp = 0;
	numOfSecoLevUp = 0;
	skills = null;
	spells = null;
	classes = 0;
	numClasses = 0;
	newCharacteristicPts = 0;
}
