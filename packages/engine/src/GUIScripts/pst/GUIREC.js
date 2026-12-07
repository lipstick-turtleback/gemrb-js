// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIREC.py — PST's record sheet (GUIREC 3).
//
// Slice 1 of the file (GUIREC.py:43–599): the module state, the records window's init and
// update, the nine help handlers and the two data builders (`GetCharacterHeader` and the
// long `GetStatOverview` text). The information/biography windows (:600–740) and the whole
// level-up chain (:741–1300) are the next slice; until they land the module is deliberately
// **not** registered in the game-script overlay, so a press still reaches the logged
// refusal in `pst/FloatMenuWindow.js` rather than a half-bound window.
//
// `svc` seams: loadWindow, getView, getString, getOption, getVar, setVar, canLevelUp,
// getCombatDetails, loadSymbol, gameGetSelectedPCSingle, getImage, gs.

import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { BitOp } from "../../core/globals.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { Color } from "../../core/RGBAColor.js";
import { IE } from "../../includes/ie_stats.js";
import { controlSetColor } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { setCellText } from "../GUIClasses.js";
import { getClassRowName, hasMultiClassBits, isNamelessOne } from "../GUICommon.js";
import {
	createTopWinLoader,
	getActorPortrait,
	openWindowOnce,
	toggleWindow,
} from "../GUICommonWindows.js";
import { getAbilityBonuses, getBonusSpells, getValidSkill, typeSetStats } from "../GUIRECCommon.js";
import { openReformPartyWindow } from "../PartyReform.js";
import { pyFormat } from "./NewLife.js";

/** GUIREC.py:43–46 — the four window globals (only the first is set by this slice). */
let recordsWindow = null;
let levelUpWindow = null;
let informationWindow = null;
let biographyWindow = null;

/** GUIREC.py:50–55 — the level-up module state and the three level statistics. */
let levelDiff = 0;
let level = 0;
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

const WINDOW_ID = 3;
const WINDOW_PACK = "GUIREC";

/** The Python body reaches the `GemRB` global; the ports pass the facade it became. */
function gsOf(svc) {
	return svc?.gs ?? svc;
}

/** `GemRB.GetPlayerStat` for the port's actors. */
function stat(pc, which, base = 0) {
	return (base ? pc?.getBase?.(which) : pc?.getStat?.(which)) ?? 0;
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
		button.setSprites?.("");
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
		button.setSprites?.("");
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
	levelUpButton?.setState(svc.canLevelUp?.(pc)?.can ? ButtonState.ENABLED : ButtonState.DISABLED);

	// :132–133 — the long name.
	cellText(svc, window.getControl(CID.NAME), pc?.getLongName?.() ?? pc?.getName?.() ?? "");

	// :136–139 — the STATS portrait.
	const portrait = window.getControl(CID.PORTRAIT);
	if (portrait) {
		portrait.setState(ButtonState.LOCKED);
		portrait.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		const resref = getActorPortrait(pc, "STATS", svc);
		// `SetPicture(resref)` resolves through SpriteFromPy; a missing picture logs.
		const sprite = resref ? (svc.getImage?.(resref) ?? null) : null;
		if (resref && !sprite)
			Log(LogLevel.WARNING, "pst/GUIREC", "UpdateRecordsWindow: portrait {} did not load", resref);
		portrait.setPicture?.(sprite);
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
			stats[i] !== basestats[i] ? new Color(255, 0, 0) : new Color(255, 255, 255), // :171–173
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
	const raceName = tables?.Races?.getRowName?.(race) ?? null;
	cellText(svc, window.getControl(CID.RACE), tables?.Races?.queryField?.(race, "NAME") ?? "");

	// :197–202 — sex from the GENDERS table.
	const genders = gsOf(svc)?.gameData?.loadTable?.("GENDERS") ?? null;
	cellText(
		svc,
		window.getControl(CID.SEX),
		genders?.queryField?.(stat(pc, IE.IE_SEX) - 1, 0) ?? "",
	);

	// :205–209 — the class row's LOWER cell.
	const classLower = tables?.ClassText?.queryField?.(
		tables.ClassText.getRowIndex?.(getClassRowName(pc, -1, tables)) ?? -1,
		tables.ClassText.getColumnIndex?.("LOWER") ?? -1,
	);
	cellText(svc, window.getControl(CID.CLASS), classLower ?? "");

	// :211–224 — the alignment sprite: STALIGN's frame is (3*align/16 + align%16) - 4 and
	// the help text is the ALIGNS row's DESC_REF.
	const align = stat(pc, IE.IE_ALIGNMENT);
	const alignSymbol = svc.loadSymbol?.("ALIGN") ?? null;
	const sym = alignSymbol?.getValue?.(align) ?? null;
	const aligns = gsOf(svc)?.gameData?.loadTable?.("ALIGNS") ?? null;
	alignmentHelp = aligns?.queryField?.(sym, "DESC_REF") ?? "";
	const alignFrame = Math.trunc((3 * align) / 16) + (align % 16) - 4;
	const alignButton = window.getControl(CID.ALIGNMENT);
	if (alignButton) {
		alignButton.setState(ButtonState.LOCKED);
		alignButton.setSprites?.("STALIGN", 0, alignFrame, 0, 0, 0);
		alignButton.setAction(ControlAction.HoverBegin, () => onRecordsHelpAlignment(svc));
		alignButton.setAction(ControlAction.HoverEnd, () => onRecordsButtonLeave(svc));
	}

	// :227–237 — the faction sprite and its strref.
	const faction = stat(pc, IE.IE_FACTION);
	const factions = gsOf(svc)?.gameData?.loadTable?.("FACTIONS") ?? null;
	factionHelp = factions?.queryField?.(faction, 0) ?? "";
	const factionFrame = factions?.queryField?.(faction, 1) ?? 0;
	const factionButton = window.getControl(CID.FACTION);
	if (factionButton) {
		factionButton.setState(ButtonState.LOCKED);
		factionButton.setSprites?.("STFCTION", 0, factionFrame, 0, 0, 0);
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
export function toggleRecordsWindow(svc) {
	return createTopWinLoader(
		svc,
		WINDOW_ID,
		WINDOW_PACK,
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initRecordsWindow(svc, window),
		(window) => updateRecordsWindow(svc, window),
		true,
	);
}

export function openRecordsWindow(svc) {
	return createTopWinLoader(
		svc,
		WINDOW_ID,
		WINDOW_PACK,
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initRecordsWindow(svc, window),
		(window) => updateRecordsWindow(svc, window),
		true,
	);
}

/**
 * A GTV_REF table cell is a strref; the port resolves it before the help text is built.
 * Upstream concatenates the raw int (`GemRB.GetString(20106) + "\n\n" + faction_help`,
 * GUIREC.py:254), which is a TypeError in Python, so this is a marked port addition.
 * @param {object} svc the GUI-script facade
 * @param {number|string} ref the table cell
 * @returns {string} the help line
 */
function helpText(svc, ref) {
	return typeof ref === "number" ? (svc.getString?.(ref) ?? "") : String(ref ?? "");
}

/**
 * OpenInformationWindow (GUIREC.py:600–707) — the kills/weapons page, slice 2 of this port.
 * Until it lands the press is a named refusal (rule 12), never a silent no-op.
 * @param {object} _svc the GUI-script facade
 */
export function openInformationWindow(_svc) {
	Log(LogLevel.WARNING, "pst/GUIREC", "OpenInformationWindow: not ported yet (slice 2)");
}

/**
 * OpenLevelUpWindow (GUIREC.py:890–1183) — the level-up chain, slice 2 of this port; the
 * press is a named refusal until then (rule 12).
 * @param {object} _svc the GUI-script facade
 */
export function openLevelUpWindow(_svc) {
	Log(LogLevel.WARNING, "pst/GUIREC", "OpenLevelUpWindow: not ported yet (slice 2)");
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

	if (isNamelessOne(pc, svc?.gameType === "pst")) {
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
			avatarHeader.SecoClass =
				classText?.queryField?.(
					classText.getRowIndex?.(avatarHeader.SecoClass) ?? -1,
					classText.getColumnIndex?.("LOWER") ?? -1,
				) ?? avatarHeader.SecoClass;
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
	const lower =
		classText?.queryField?.(
			classText.getRowIndex?.(avatarHeader.PrimClass) ?? -1,
			classText.getColumnIndex?.("LOWER") ?? -1,
		) ?? null;
	if (lower != null) avatarHeader.PrimClass = lower;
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
	const stateRef = states?.queryField?.(String(stateId), "NAME_REF") ?? "";
	// Port addition (rule 12): upstream pushes the raw 2DA cell into a "d" row (:471), so the
	// sheet printed the bare strref digits; the row is the resolved state name here.
	const stateName =
		typeof stateRef === "number" ? (svc.getString?.(stateRef) ?? "") : String(stateRef);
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
	let apr = svc.getCombatDetails?.(pc, 0)?.APR ?? 2; // :518–522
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
	if (isNamelessOne(pc, svc?.gameType === "pst")) stats.push([55011, GS(IE.IE_FREESLOTS), "0"]);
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
	};
}
export function setLevelUpState({
	levelDiff: diff,
	level: lvl,
	classes: cls,
	numClasses: num,
	newCharacteristicPts: pts,
} = {}) {
	if (diff !== undefined) levelDiff = diff;
	if (lvl !== undefined) level = lvl;
	if (cls !== undefined) classes = cls;
	if (num !== undefined) numClasses = num;
	if (pts !== undefined) newCharacteristicPts = pts;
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
	levelDiff = 0;
	level = 0;
	classes = 0;
	numClasses = 0;
	newCharacteristicPts = 0;
}
