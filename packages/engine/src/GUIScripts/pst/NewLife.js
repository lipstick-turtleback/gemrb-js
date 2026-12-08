// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/NewLife.py — PST's character generation page (GUICG 0).
//
// PST creates the Nameless One from the `charbase` record and spends **21** points over the
// six stats, each clamped to 9…18 with the STR/STREXTRA ladder standing in for the 18/xx
// exception (:60–69, :86–114, :248–295, :345–376). The page also shows the AC and HP the current DEX
// and CON would give — 10 − (DEX − 14) and 20 + (CON − 9)·2 + (CON − 14) (:167–186) — and
// Accept writes `hpinit`'s HP cell into both hit-point stats, then `FillPlayerInfo` and
// `EnterGame` (:189–221).
//
// `OpenLUStatsWindow(Type = 1, LevelDiff = 0)` is both the chargen page and the level-up
// page: with `Type` set it only runs for TNO (`IE_SPECIFIC == 2`) and the level difference
// is the point pool, the limits are 25 instead of 18, the Cancel button is disabled and
// Accept cannot be pressed while any point is left (:46–51, :60–65, :146–147, :190–204).
//
// Python's `str.format` on the stat descriptions (:294, :300, :306, :314, :322, :328) has no C++ counterpart — the
// text comes from the game's own TLK — so the port carries the small `{}`/`{n}` formatter
// upstream's data relies on, marked as a port addition.
//
// `svc` seams: loadWindow, getString, getVar, setVar, createPlayer, fillPlayerInfo,
// enterGame, getPlayer, hasFeature, loadTable, getImage, gs.

import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import { BitOp } from "../../core/globals.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { IE } from "../../includes/ie_stats.js";
import { getPlayerStat, setSprites, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { setPlayerStat } from "../CharGenCommon.js";
import { getCommonTables } from "../CommonTables.js";

/** The ie_stats constants the page reads, by their upstream names. */
const {
	IE_ARMORCLASS,
	IE_CHR,
	IE_CON,
	IE_DEX,
	IE_HITPOINTS,
	IE_INT,
	IE_MAXHITPOINTS,
	IE_SPECIFIC,
	IE_STR,
	IE_STREXTRA,
	IE_WIS,
} = IE;

/** NewLife.py:16–28 — the module globals, exactly like the Python ones. */
let newLifeWindow = null;
let textArea = null;
let totLabel = null;
let acLabel = null;
let hpLabel = null;
let statTable = null;
let statLabels = [null, null, null, null, null, null];
let statLimit = [18, 18, 18, 18, 18, 18];
let statLowerLimit = [9, 9, 9, 9, 9, 9];
let levelUp = 0;
let totPoints = 0;
let acPoints = 0;
let hpPoints = 0;

/** NewLife.py:24–25 — the order is the page's, so it is kept in every list. */
const STAT_IDS = [IE_STR, IE_INT, IE_WIS, IE_DEX, IE_CON, IE_CHR];

/** NewLife.py:55, :65, :69 — the pools and the level-up ceiling. */
const CHARGEN_POINTS = 21;
const LEVEL_UP_STAT_LIMIT = 25;
const TNO_SPECIFIC = 2;
/** NewLife.py:66–69 — the level-up point pool is the level difference itself. */
const WAIT_STAT_FLOOR = 9;

/** NewLife.py:85, :92, :99 — the three radio labels and their strrefs. */
const STR_AC = 5025;
const STR_HP = 5026;
const STR_POINTS = 5027;
/** NewLife.py:116–120 — the page's own captions. */
const STR_CHARGEN_TITLE = 1899;
const STR_LEVELUP_TITLE = 19356;
const STR_DESCRIPTION = 18495;
const STR_TOTAL_POINTS = 254;
/** NewLife.py:139, :144, :228 — Accept/Cancel and the two questions. */
const STR_ACCEPT = 4192;
const STR_CANCEL = 4196;
const STR_POINTS_LEFT = 46782;
const STR_POINTS_LEFT_OK = 46783;
const STR_CANCEL_QUESTION = 19406;
const STR_CANCEL_YES = 23787;
const STR_CANCEL_NO = 23789;
/** NewLife.py:297–343 — the per-stat description strrefs. */
const STR_STR_DESC = 18489;
const STR_INT_DESC = 18488;
const STR_WIS_DESC = 18490;
const STR_DEX_DESC = 18487;
const STR_CON_DESC = 18491;
const STR_CHA_DESC = 1903;
/** NewLife.py:333–343 — the three tooltip-only descriptions. */
const STR_POINTS_DESC = 18492;
const STR_AC_DESC = 18493;
const STR_HP_DESC = 18494;
/** NewLife.py:136 — the photo button's picture. */
const PHOTO_RESREF = "STPNOC";

/** GUISAVE-style tables this page reads (NewLife.py:55, :213, :310, :318). */
const STAT_TABLE = "abcomm";
const HP_INIT_TABLE = "hpinit";
const DEX_MOD_TABLE = "dexmod";
const HP_CON_TABLE = "hpconbon";

/**
 * Python's `str.format` with positional arguments — a port addition: the stat descriptions
 * are TLK strings with `{}`/`{n}` slots (`NewLife.py:294`, `:300`, `:322`, …) and the C++
 * engine has no formatter at all, so without this the numbers would never reach the text.
 * `{{`/`}}` are the literal braces Python treats them as.
 * @param {string|null|undefined} text the resolved string
 * @param {...(string|number)} args the values
 * @returns {string}
 */
export function pyFormat(text, ...args) {
	let auto = 0;
	return String(text ?? "").replace(/\{\{|\}\}|\{(\d*)\}/g, (match, index) => {
		if (match === "{{") return "{";
		if (match === "}}") return "}";
		const at = index === "" ? auto++ : Number(index);
		return String(args[at] ?? "");
	});
}

/**
 * GemRB.GetPlayerStat(slot, stat, 1) — the *base* value of the chargen actor. The page reads
 * every stat with the explicit base flag (`:65–67`, `:167–190`), which is why the point
 * spend shows up immediately and DEX/CON are read unmodified.
 */
function statOf(svc, statID) {
	const actor = svc.getPlayer?.(1) ?? null;
	if (!actor) {
		Log(LogLevel.ERROR, "pst/NewLife", "no chargen actor in slot 1");
		return 0;
	}
	return getPlayerStat(actor, statID, 1, svc.hasFeature ?? null);
}

/** GemRB.SetPlayerStat(slot, stat, value), the default pcf. */
function setStat(svc, statID, value) {
	const actor = svc.getPlayer?.(1) ?? null;
	if (!actor) {
		Log(LogLevel.ERROR, "pst/NewLife", "no chargen actor in slot 1");
		return;
	}
	setPlayerStat(svc, actor, statID, value);
}

function setTextRef(control, ref, svc) {
	if (!control) return;
	if (ref === null || ref === undefined) control.setText(null);
	else if (typeof ref === "string") control.setText(ref);
	else control.setText(svc.getString?.(ref) ?? String(ref));
}

/** A control the pack does not author: logged, then skipped (rule 12). */
function missingControl(id, where) {
	Log(LogLevel.WARNING, "pst/NewLife", "{}: GUICG has no control {}", where, id);
	return null;
}

/** OnLoad (NewLife.py:35–37) — the page is the level-up form of itself. */
export function onLoad(svc) {
	openLUStatsWindow(svc, 0);
}

/**
 * OpenLUStatsWindow (NewLife.py:39–152) — build GUICG 0 for chargen (`type` 0) or for a
 * TNO level-up (any other value, with `levelDiff` as the pool).
 * @param {object} svc the GUI-script facade
 * @param {number} [type] 0 = chargen, else level-up
 * @param {number} [levelDiff] the level-up point pool
 * @returns {object|null} the page, or null when it must not open
 */
export function openLUStatsWindow(svc, type = 1, levelDiff = 0) {
	levelUp = type;
	if (levelUp) {
		// :46–51 — only TNO gets the main stat boosts.
		const pc = svc.game?.getSelectedPCSingle?.() ?? null;
		const specific = pc ? getPlayerStat(pc, IE_SPECIFIC, 0, svc.hasFeature ?? null) : 0;
		if (specific !== TNO_SPECIFIC || levelDiff === 0) return null;
	} else {
		svc.createPlayer?.("charbase", 1); // :53
	}

	statTable = svc.loadTable?.(STAT_TABLE) ?? null; // :55
	if (!statTable)
		Log(LogLevel.ERROR, "pst/NewLife", "OpenLUStatsWindow: {} is missing", STAT_TABLE);

	newLifeWindow = svc.loadWindow?.(0, "GUICG"); // :58
	if (!newLifeWindow) {
		Log(LogLevel.ERROR, "pst/NewLife", "OpenLUStatsWindow: GUICG window 0 is unavailable");
		return null;
	}

	if (levelUp) {
		// :60–65 — the pool is the level difference and the stats may reach 25.
		statLowerLimit = STAT_IDS.map((stat) => statOf(svc, stat));
		totPoints = levelDiff;
		statLimit = [
			LEVEL_UP_STAT_LIMIT,
			LEVEL_UP_STAT_LIMIT,
			LEVEL_UP_STAT_LIMIT,
			LEVEL_UP_STAT_LIMIT,
			LEVEL_UP_STAT_LIMIT,
			LEVEL_UP_STAT_LIMIT,
		];
	} else {
		// :66–69 — every stat starts at the floor and the pool is 21.
		for (const stat of STAT_IDS) setStat(svc, stat, WAIT_STAT_FLOOR);
		totPoints = CHARGEN_POINTS;
	}

	for (let i = 0; i < 6; i++) statLabels[i] = newLifeWindow.getControl(0x10000018 + i); // :71–73

	// :75–79 — the six stat buttons only describe their stat on hover.
	for (let i = 0; i < 6; i++) {
		const button = newLifeWindow.getControl(i + 2);
		if (!button) {
			missingControl(i + 2, "OpenLUStatsWindow");
			continue;
		}
		button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		button.setAction(ControlAction.HoverBegin, () => statPress(svc, i));
	}

	// :81–100 — AC / HP / points are radio-style labels that also describe themselves.
	const radios = [
		[8, STR_AC, STR_AC_DESC],
		[9, STR_HP, STR_HP_DESC],
		[10, STR_POINTS, STR_POINTS_DESC],
	];
	for (const [id, label, desc] of radios) {
		const button = newLifeWindow.getControl(id);
		if (!button) {
			missingControl(id, "OpenLUStatsWindow");
			continue;
		}
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.SET);
		button.setState(ButtonState.LOCKED);
		setSprites(svc.gs ?? svc, button, "", 0, 0, 0, 0, 0);
		button.setText(svc.getString?.(label) ?? String(label));
		button.setAction(ControlAction.HoverBegin, () => setTextRef(textArea, desc, svc));
	}

	// :102–114 — six +/- pairs, each binding its row in the `Pressed` variable and
	// repeating while held (SetActionInterval(200)).
	for (let i = 0; i < STAT_IDS.length; i++) {
		const plus = newLifeWindow.getControl(11 + 2 * i);
		if (plus) {
			plus.setAction(ControlAction.Click, () => increasePress(svc));
			plus.setAction(ControlAction.HoverBegin, () => statPress(svc, i));
			plus.bindDictVariable("Pressed", i);
			plus.setActionInterval(200);
		} else {
			missingControl(11 + 2 * i, "OpenLUStatsWindow");
		}

		const minus = newLifeWindow.getControl(12 + 2 * i);
		if (minus) {
			minus.setAction(ControlAction.Click, () => decreasePress(svc));
			minus.setAction(ControlAction.HoverBegin, () => statPress(svc, i));
			minus.bindDictVariable("Pressed", i);
			minus.setActionInterval(200);
		} else {
			missingControl(12 + 2 * i, "OpenLUStatsWindow");
		}
	}

	// :116–120 — the page's own title.
	setTextRef(
		newLifeWindow.getControl(0x10000023),
		levelUp ? STR_LEVELUP_TITLE : STR_CHARGEN_TITLE,
		svc,
	);

	textArea = newLifeWindow.getControl(23); // :122–123
	setTextRef(textArea, STR_DESCRIPTION, svc);

	totLabel = newLifeWindow.getControl(0x10000020); // :125–127
	acLabel = newLifeWindow.getControl(0x1000001e);
	hpLabel = newLifeWindow.getControl(0x1000001f);

	setTextRef(newLifeWindow.getControl(0x10000021), STR_TOTAL_POINTS, svc); // :129–130

	// :132–136 — the photo is a locked picture button.
	const photo = newLifeWindow.getControl(35);
	if (photo) {
		photo.setState(ButtonState.LOCKED);
		photo.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		photo.setAction(ControlAction.HoverBegin, () => setTextRef(textArea, STR_DESCRIPTION, svc));
		photo.setPicture(resolvePhoto(svc));
	} else {
		missingControl(35, "OpenLUStatsWindow");
	}

	// :138–141 — Accept is the default action.
	const accept = newLifeWindow.getControl(0);
	if (accept) {
		setTextRef(accept, STR_ACCEPT, svc);
		accept.setAction(ControlAction.Click, () => acceptPress(svc));
		accept.makeDefault();
	} else {
		missingControl(0, "OpenLUStatsWindow");
	}

	// :143–147 — Cancel is the Escape route, disabled on the level-up page.
	const cancel = newLifeWindow.getControl(1);
	if (cancel) {
		setTextRef(cancel, STR_CANCEL, svc);
		cancel.setAction(ControlAction.Click, () => cancelPress(svc));
		if (levelUp) cancel.setState(ButtonState.DISABLED); // :146–147
	} else {
		missingControl(1, "OpenLUStatsWindow");
	}

	updateLabels(svc); // :149
	newLifeWindow.focus(); // :151
	return newLifeWindow;
}

/** `Button.SetPicture("STPNOC")` goes through SpriteFromPy — logged on a miss (rule 12). */
function resolvePhoto(svc) {
	const sprite = svc.getImage?.(PHOTO_RESREF) ?? null;
	if (!sprite) Log(LogLevel.ERROR, "pst/NewLife", "SetPicture: '{}' did not resolve", PHOTO_RESREF);
	return sprite;
}

/**
 * UpdateLabels (NewLife.py:154–187) — the six stat labels (with the 18/xx form), the point
 * pool, and the AC/HP the current DEX and CON would give.
 * @param {object} svc the GUI-script facade
 */
export function updateLabels(svc) {
	const str = statOf(svc, IE_STR);
	const strEx = statOf(svc, IE_STREXTRA);
	// :157–162 — only 18/xx prints the pair, and 18/100 prints as "00".
	if (str !== 18 || strEx === 0) setTextRef(statLabels[0], String(str), svc);
	else setTextRef(statLabels[0], `18/${strEx === 100 ? "00" : strEx}`, svc);
	for (let i = 1; i < 6; i++) setTextRef(statLabels[i], String(statOf(svc, STAT_IDS[i])), svc);

	setTextRef(totLabel, String(totPoints), svc); // :166

	if (levelUp) {
		acPoints = statOf(svc, IE_ARMORCLASS); // :168
	} else {
		// :169–173 — 10 − (DEX − 14) above 14.
		acPoints = 10;
		const dex = statOf(svc, IE_DEX);
		if (dex > 14) acPoints -= dex - 14;
	}

	if (levelUp) {
		hpPoints = statOf(svc, IE_HITPOINTS); // :176
	} else {
		// :177–183 — 20 + (CON − 9)·2, plus (CON − 14) above 14.
		hpPoints = 20;
		const con = statOf(svc, IE_CON);
		hpPoints += (con - 9) * 2;
		if (con > 14) hpPoints += con - 14;
	}

	setTextRef(acLabel, String(acPoints), svc); // :185–186
	setTextRef(hpLabel, String(hpPoints), svc);
}

/**
 * AcceptPress (NewLife.py:189–222) — a spent pool asks first, a level-up page just closes,
 * and the chargen page writes `hpinit`'s HP into both hit-point stats before handing over to
 * `FillPlayerInfo` and `EnterGame`.
 * @param {object} svc the GUI-script facade
 */
export function acceptPress(svc) {
	if (totPoints) {
		// :190–204 — "you still have points".
		const quitWindow = svc.loadWindow?.(1, "GUICG");
		if (!quitWindow) {
			Log(LogLevel.ERROR, "pst/NewLife", "AcceptPress: GUICG window 1 is unavailable");
			return;
		}
		setTextRef(quitWindow.getControl(0), STR_POINTS_LEFT, svc);
		const middle = quitWindow.getControl(1);
		if (middle) {
			middle.setText("");
			middle.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
			middle.setState(ButtonState.DISABLED);
		} else {
			missingControl(1, "AcceptPress");
		}
		const ok = quitWindow.getControl(2);
		if (ok) {
			setTextRef(ok, STR_POINTS_LEFT_OK, svc);
			ok.makeDefault();
			ok.setAction(ControlAction.Click, () => quitWindow.close());
		} else {
			missingControl(2, "AcceptPress");
		}
		quitWindow.displayModal(ModalShadow.Gray);
		return;
	}

	if (levelUp) {
		newLifeWindow?.close(); // :206–209 — back to the Records window
		return;
	}

	// :211–214 — the CON row of hpinit is the starting HP. The comment upstream keeps:
	// "don't add con bonus, it will be calculated by the game".
	const table = svc.loadTable?.(HP_INIT_TABLE) ?? null;
	const x = table ? (tableGetValue(table, String(statOf(svc, IE_CON)), "HP") ?? 0) : 0;
	if (!table) Log(LogLevel.ERROR, "pst/NewLife", "AcceptPress: {} is missing", HP_INIT_TABLE);

	setStat(svc, IE_MAXHITPOINTS, x); // :216
	setStat(svc, IE_HITPOINTS, x + 100); // :217 — starts at max even with CON > 14

	svc.fillPlayerInfo?.(1); // :219 — "does all the rest"
	svc.enterGame?.(); // :221
}

/**
 * CancelPress (NewLife.py:224–246) — ask before throwing the character away; the Yes button
 * closes both windows and the No button only the question.
 * @param {object} svc the GUI-script facade
 */
export function cancelPress(svc) {
	const quitWindow = svc.loadWindow?.(1, "GUICG");
	if (!quitWindow) {
		Log(LogLevel.ERROR, "pst/NewLife", "CancelPress: GUICG window 1 is unavailable");
		return;
	}
	setTextRef(quitWindow.getControl(0), STR_CANCEL_QUESTION, svc); // :228

	const yes = quitWindow.getControl(1); // :234–238
	if (yes) {
		setTextRef(yes, STR_CANCEL_YES, svc);
		yes.makeDefault();
		yes.setState(ButtonState.ENABLED);
		yes.setAction(ControlAction.Click, () => {
			quitWindow.close();
			newLifeWindow?.close();
		});
	} else {
		missingControl(1, "CancelPress");
	}

	const no = quitWindow.getControl(2); // :240–243
	if (no) {
		setTextRef(no, STR_CANCEL_NO, svc);
		no.makeDefault();
		no.setAction(ControlAction.Click, () => quitWindow.close());
	} else {
		missingControl(2, "CancelPress");
	}

	quitWindow.displayModal(ModalShadow.Gray); // :245
}

/**
 * StrPress (NewLife.py:248–295) — the STR half of the ladder: 18/xx is walked through
 * (0, 30, 60, 90, 99, 100) by the same +/- presses, and the description prints the THAC0
 * and damage bonuses `strmod`/`strmodex` give.
 * @param {object} svc the GUI-script facade
 * @param {number} [delta] -1 / 0 / +1
 */
export function strPress(svc, delta = 0) {
	setTextRef(textArea, STR_STR_DESC, svc);

	let s = statOf(svc, IE_STR);
	let strEx = statOf(svc, IE_STREXTRA);
	const extras = [30, 60, 90, 99, 100];
	if (delta === -1 && (s < 18 || s > 19)) {
		s -= 1;
	} else if (delta === -1 && s === 19) {
		s -= 1;
		strEx = 100;
	} else if (delta === -1 && s === 18) {
		if (strEx === 0) s -= 1;
		else if (strEx === 30) strEx = 0;
		else strEx = extras[extras.indexOf(strEx) - 1];
	} else if (delta === 1 && (s < 18 || s >= 19)) {
		s += 1;
	} else if (delta === 1 && s === 18) {
		if (strEx === 100) {
			s += 1;
			strEx = 0;
		} else if (strEx === 0) {
			strEx = extras[0];
		} else {
			strEx = extras[extras.indexOf(strEx) + 1];
		}
	}
	if (delta !== 0) {
		setStat(svc, IE_STR, s);
		setStat(svc, IE_STREXTRA, strEx);
	}

	// :282–290 — the bonuses, with the STR 16 case printing only one number.
	const tables = getCommonTables();
	let toHit = Number(tables?.StrMod ? tableGetValue(tables.StrMod, s, 0) : 0) || 0;
	let damage = Number(tables?.StrMod ? tableGetValue(tables.StrMod, s, 1) : 0) || 0;
	if (toHit === 0) {
		toHit = damage;
		damage = 0;
	} else if (s === 18 && strEx) {
		toHit += Number(tableGetValue(tables?.StrModEx, strEx, 0) ?? 0) || 0;
		damage += Number(tableGetValue(tables?.StrModEx, strEx, 1) ?? 0) || 0;
	}

	if (s === 18 && strEx > 60) s = 19; // :292–293 — the description row, not the stat
	const ref = statTable ? tableGetValue(statTable, s, 0) : null;
	const text = pyFormat(svc.getString?.(ref) ?? "", toHit, damage);
	textArea?.appendText?.(`\n\n${text}`); // :294
}

/** IntPress (NewLife.py:297–301) — the description only. */
export function intPress(svc) {
	setTextRef(textArea, STR_INT_DESC, svc);
	const intl = statOf(svc, IE_INT);
	const ref = statTable ? tableGetValue(statTable, intl, 1) : null;
	textArea?.appendText?.(`\n\n${pyFormat(svc.getString?.(ref) ?? "", 0, 0)}`);
}

/** WisPress (NewLife.py:303–307). */
export function wisPress(svc) {
	setTextRef(textArea, STR_WIS_DESC, svc);
	const wis = statOf(svc, IE_WIS);
	const ref = statTable ? tableGetValue(statTable, wis, 2) : null;
	textArea?.appendText?.(`\n\n${pyFormat(svc.getString?.(ref) ?? "", 0, 0)}`);
}

/** DexPress (NewLife.py:309–315) — the AC bonus is the negated `dexmod` cell. */
export function dexPress(svc) {
	const table = svc.loadTable?.(DEX_MOD_TABLE) ?? null;
	const dex = statOf(svc, IE_DEX);
	const x = -(Number(table ? tableGetValue(table, dex, 2) : 0) || 0);
	setTextRef(textArea, STR_DEX_DESC, svc);
	const ref = statTable ? tableGetValue(statTable, dex, 3) : null;
	textArea?.appendText?.(`\n\n${pyFormat(svc.getString?.(ref) ?? "", x, 0)}`);
}

/** ConPress (NewLife.py:317–323) — `hpconbon` is read one row up (`con - 1`). */
export function conPress(svc) {
	const table = svc.loadTable?.(HP_CON_TABLE) ?? null;
	const con = statOf(svc, IE_CON);
	const x = Number(table ? tableGetValue(table, con - 1, 1) : 0) || 0;
	setTextRef(textArea, STR_CON_DESC, svc);
	const ref = statTable ? tableGetValue(statTable, con, 4) : null;
	textArea?.appendText?.(`\n\n${pyFormat(svc.getString?.(ref) ?? "", x, 0)}`);
}

/** ChaPress (NewLife.py:325–329). */
export function chaPress(svc) {
	setTextRef(textArea, STR_CHA_DESC, svc);
	const cha = statOf(svc, IE_CHR);
	const ref = statTable ? tableGetValue(statTable, cha, 5) : null;
	textArea?.appendText?.(`\n\n${pyFormat(svc.getString?.(ref) ?? "", 0, 0)}`);
}

/** PointPress / AcPress / HpPress (NewLife.py:333–343) — descriptions only. */
export function pointPress(svc) {
	setTextRef(textArea, STR_POINTS_DESC, svc);
}
export function acPress(svc) {
	setTextRef(textArea, STR_AC_DESC, svc);
}
export function hpPress(svc) {
	setTextRef(textArea, STR_HP_DESC, svc);
}

/** The `StatPress` list (NewLife.py:331). */
const STAT_PRESS = [strPress, intPress, wisPress, dexPress, conPress, chaPress];

/** Run the description press for row `index` (NewLife.py:75–79). */
function statPress(svc, index) {
	STAT_PRESS[index]?.(svc, 0);
}

/**
 * DecreasePress (NewLife.py:345–358) — refund a point, but never below the row's floor.
 * @param {object} svc the GUI-script facade
 */
export function decreasePress(svc) {
	const pressed = svc.getVar?.("Pressed") ?? 0;
	const sum = statOf(svc, STAT_IDS[pressed]);
	if (sum <= statLowerLimit[pressed]) return; // :350–351
	totPoints += 1;
	if (STAT_IDS[pressed] !== IE_STR) setStat(svc, STAT_IDS[pressed], sum - 1);
	STAT_PRESS[pressed]?.(svc, -1);
	updateLabels(svc);
}

/**
 * IncreasePress (NewLife.py:360–376) — spend a point, up to the row's limit; STR only stops
 * at 18/100.
 * @param {object} svc the GUI-script facade
 */
export function increasePress(svc) {
	if (totPoints <= 0) return; // :363–364
	const pressed = svc.getVar?.("Pressed") ?? 0;
	const sum = statOf(svc, STAT_IDS[pressed]);
	if (
		sum >= statLimit[pressed] &&
		(STAT_IDS[pressed] !== IE_STR || statOf(svc, IE_STREXTRA) === 100)
	)
		return; // :367–368

	totPoints -= 1;
	if (STAT_IDS[pressed] !== IE_STR) setStat(svc, STAT_IDS[pressed], sum + 1);
	STAT_PRESS[pressed]?.(svc, 1);
	updateLabels(svc);
}

/** The module state (NewLife.py:16–28), for tests. */
export function getNewLifeWindow() {
	return newLifeWindow;
}
export function getTextArea() {
	return textArea;
}
export function getStatLabels() {
	return statLabels;
}
export function getStatLimit() {
	return statLimit;
}
export function getStatLowerLimit() {
	return statLowerLimit;
}
export function getTotPoints() {
	return totPoints;
}
export function getAcPoints() {
	return acPoints;
}
export function getHpPoints() {
	return hpPoints;
}
export function getLevelUp() {
	return levelUp;
}
/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstNewLife() {
	newLifeWindow = null;
	textArea = null;
	totLabel = null;
	acLabel = null;
	hpLabel = null;
	statTable = null;
	statLabels = [null, null, null, null, null, null];
	statLimit = [18, 18, 18, 18, 18, 18];
	statLowerLimit = [9, 9, 9, 9, 9, 9];
	levelUp = 0;
	totPoints = 0;
	acPoints = 0;
	hpPoints = 0;
}
