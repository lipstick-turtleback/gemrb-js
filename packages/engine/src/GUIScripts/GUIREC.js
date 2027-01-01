// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIREC.py — the character-record pages.

import { BitOp, strtosigned, validSignedNumber } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	Color,
	ColorBlack,
	ColorGreen,
	ColorWhite,
	ColorYellow,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction, ControlType } from "../core/GUI/Control.js";
import { LabelFlags, labelCase } from "../core/GUI/Label.js";
import { COLOR_TYPE } from "../core/GUI/TextArea.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { glyphState } from "../core/Scriptable/PCStatStruct.js";
import { SCR } from "../core/Scriptable/Scriptable.js";
import { IE_SPELL_TYPE_INNATE } from "../core/Spellbook.js";
import { corrects, gameProfile, hasBG2Pages, textRef } from "../games/index.js";
import { getPlayerPortrait, getPlayerStat } from "../plugins/GUIScript/GUIScript.js";
import { placePage } from "./ChuMeasures.js";
import { getCommonTables } from "./CommonTables.js";
import { openDualClassWindow } from "./DualClass.js";
import { isBG1, isBG2, isBG2Demo, isBG2OrEE, isIWD1, isIWD2, usesBG2GUI } from "./GameCheck.js";
import {
	canDualClass,
	displayAC,
	getActorClassTitle,
	getClassRowName,
	getKitIndex,
	getPlayerName,
	getRaceRowName,
	isDualClassedDetailed,
	isDualSwap,
	isMultiClassed,
	setCurrentDateTokens,
	shareFont,
	updateMageSchool,
} from "./GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";
import {
	getAbilityBonuses,
	getBonusSpells,
	getValidSkill,
	openBiographyWindow,
	openCustomizeWindow,
	openExportWindow,
	skillStatName,
	typeSetStats,
} from "./GUIRECCommon.js";
import { openLevelUpWindow } from "./LevelUp.js";
import { getNextLevelExp } from "./LUCommon.js";
import { openReformPartyWindow } from "./PartyReform.js";
import { setPortrait } from "./PortraitFrames.js";
import { hasSpell } from "./Spellbook.js";
import { levelLabels, RECORD_DETAILS, updateStatDetails } from "./StatDetails.js";

const LORE = 9459;
const SAVING_THROWS = 17379;
const RESISTANCES = 32204;
const SAVES = [
	[17380, IE.IE_SAVEVSDEATH],
	[17381, IE.IE_SAVEVSWANDS],
	[17382, IE.IE_SAVEVSPOLY],
	[17383, IE.IE_SAVEVSBREATH],
	[17384, IE.IE_SAVEVSSPELL],
];
/** UpdateActorDescription (GUIREC.py:82–86). */
export function updateActorDescription(window, actor, svc) {
	updateMageSchool(actor, svc);
	const area = window.getControl(45);
	if (!area?.setText) {
		Log(LogLevel.WARNING, "GUIREC", "Record description control 45 is missing");
		return;
	}
	area.setText(getStatOverview(actor, undefined, svc));
}

const PARTY_STATS = [
	["KillsChapterXP", 0x10000011, 0x1000000f],
	["KillsChapterCount", 0x10000012, 0x10000010],
	["KillsTotalXP", 0x10000015, 0x10000013],
	["KillsTotalCount", 0x10000016, 0x10000014],
];

/** GetPCStats (GUIScript.cpp:5739–5790) keeps the first entry on a tie. */
function favouriteResource(entries) {
	let favourite = entries[0];
	for (const entry of entries) {
		if (entry.second > favourite.second) favourite = entry;
	}
	return favourite.first;
}

/** Port addition (HEADLINE-1): each value of the Information page, and the caption it belongs to. */
const INFORMATION_ROWS = [
	...[1, 2, 3, 4].map((i) => [0x10000004 + i, 0x10000000 + i]),
	...[0, 1, 2, 3].map((i) => [0x1000000f + i, 0x10000009 + i]),
	...[0, 1, 2, 3].map((i) => [0x10000013 + i, 0x10000009 + i]),
];

/** OpenInformationWindow (GUIREC.py:666–769). */
function openInformationWindow(actor, services) {
	const { loadWindow, game, gameData, getString } = services;
	const stats = actor.PCStats;
	const time = services.time ?? game.time;
	if (!stats || !time) {
		Log(
			LogLevel.ERROR,
			"GUIREC",
			"OpenInformationWindow: missing party statistics or clock for {}",
			actor.getName(),
		);
		return;
	}
	const information = loadWindow(4, "GUIREC"); // GUIREC.py:669
	if (!information) {
		Log(LogLevel.ERROR, "GUIREC", "OpenInformationWindow: GUIREC:4 is unavailable");
		return;
	}
	const text = (ref) => (ref != null && (ref | 0) >= 0 ? getString(ref) : "");
	const set = (id, value) => information.getControl(id)?.setText(value);
	const done = information.getControl(24);
	done?.setText(text(11973));
	done?.setAction(ControlAction.Click, () => information.close());
	if (done) {
		done.makeEscape();
		information.setFocused(done);
	}
	const biography = information.getControl(26);
	biography?.setText(text(18003));
	biography?.setAction(ControlAction.Click, () => openBiographyWindow(actor, services));

	set(0x10000000, actor.getLongName());
	set(0x10000018, getActorClassTitle(actor, gameData, text));
	if (corrects(services, "NAMEFONT-1"))
		shareFont(information.getControl(0x10000000), information.getControl(0x10000018));
	set(0x10000005, text(stats.BestKilledName));
	set(0x10000006, setCurrentDateTokens(services, stats)); // GUIREC.py:700 SetCurrentDateTokens(stat)
	const spell = favouriteResource(stats.FavouriteSpells);
	const weapon = favouriteResource(stats.FavouriteWeapons);
	// GemRB_GetPCStats (GUIScript.cpp:5769–5784) frees what it reads for each favourite.
	const favSpell = spell ? gameData.getSpell(spell, true) : null;
	set(0x10000007, favSpell ? text(favSpell.SpellName) : "");
	if (favSpell) gameData.freeSpell(favSpell, spell, false);
	const favWeapon = weapon ? gameData.getItem(weapon, true) : null;
	set(0x10000008, favWeapon ? text(favWeapon.getItemName(true)) : "");
	if (favWeapon) gameData.freeItem(favWeapon, weapon, false);

	for (const [key, amount, percent] of PARTY_STATS) {
		let total = 0;
		for (let i = 0; i < game.getPartySize(); i++) total += game.getPC(i)?.PCStats?.[key] ?? 0;
		set(amount, String(stats[key]));
		set(percent, `${total ? Math.trunc((stats[key] * 100) / total) : 0}%`);
	}
	if (services.isEE) for (const row of INFORMATION_ROWS) levelLabels(information, ...row);
	information.displayModal(ModalShadow.Gray);
}

/** OpenKitInfoWindow (GUIREC.py:771–806): the kit or class description, with the
 * dual-class branches assembling the previous and current class/kit texts (:794–811). */
export function openKitInfoWindow(actor, services) {
	const { loadWindow, getString, gameData, gs } = services;
	// OpenKitInfoWindow (GUIREC.py:771–774): its own GUIREC pack, not the GUIW pack.
	const window = loadWindow(24, "GUIREC");
	if (!window) return;
	const done = window.getControl(2);
	done?.setText(getString(11973));
	done?.setAction(ControlAction.Click, () => window.close());
	const classText = gameData.loadTable("clastext", true);
	const classes = gameData.loadTable("classes", true);
	const kits = gameData.loadTable("kitlist", true);
	const classRow = classText?.findTableValue("CLASSID", actor.getStat(IE.IE_CLASS)) ?? -1;
	const className = classText?.getRowName(classRow) ?? "";
	const descCol = classText?.getColumnIndex("DESCSTR") ?? -1;
	const helpCol = kits?.getColumnIndex("HELP") ?? -1;
	const classDesc = (row) => {
		if (!classText || row < 0 || descCol < 0) return "";
		const ref = classText.queryFieldAsStrRef(row, descCol);
		return ref >= 0 ? getString(ref) : "";
	};
	const kitHelp = (row) => {
		if (!kits || row < 0 || helpCol < 0) return "";
		const ref = kits.queryFieldAsStrRef(row, helpCol);
		return ref >= 0 ? getString(ref) : "";
	};
	const multi = classes?.queryFieldUnsigned(className, "MULTI") ?? 0;
	// IsDualClassedDetailed (:779–799): status 1 = old kit, 2 = plain pair, 3 = new kit
	const dual = isDualClassedDetailed(actor, true, gs?.tables ?? null);
	// GUIREC.py:792 uses the shared lookup, including old saves' usability flags.
	const kitRow = getKitIndex(actor, { KitList: kits });
	let text = "";
	if (multi && dual[0] === 0) {
		text = classDesc(classRow); // true multi class
	} else if (dual[0]) {
		// first (previous) kit or class (:787–791)
		if (dual[0] === 1) {
			const prevKit = kits?.getRowIndex(String(dual[5])) ?? -1;
			text = kitHelp(prevKit);
		} else {
			text = classDesc(classText?.getRowIndex(dual[1]) ?? -1);
		}
		text += "\n\n";
		if (dual[0] === 3) {
			const newKit = kits?.getRowIndex(String(dual[5])) ?? -1;
			text += kitHelp(newKit);
		} else {
			text += classDesc(classText?.getRowIndex(dual[2]) ?? -1);
		}
	} else if (kitRow) {
		// GetValue(KitIndex, 3) — the HELP column by index (:809)
		text =
			kits?.queryFieldAsStrRef(kitRow, 3) >= 0 ? getString(kits.queryFieldAsStrRef(kitRow, 3)) : "";
	} else {
		text = classDesc(classRow);
	}
	window.getControl(0)?.setText(text);
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
}

/** Exportable (GUIREC.py:228–233): exportable flag, not polymorphed, not dead. */
function exportable(actor) {
	return (
		Boolean(actor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE) &&
		!actor.getStat(IE.IE_POLYMORPHED) &&
		!(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD)
	);
}

/** Information and Customize button setup for the BG2 Records window (GUIREC.py:31–74).
 * The level-up/export/dual-class/reform/kit buttons get their labels and enable states
 * (UpdateRecordsWindow, GUIREC.py:88–115); their flows cross thin host seams pending the
 * authored LevelUp/DualClass/Export windows. */
/** A capability seam: core ports return {can, reason}; hosts may pass a boolean. */
function capability(fn, actor) {
	const result = fn?.(actor);
	if (result === undefined || result === null) return false;
	return typeof result === "boolean" ? result : Boolean(result.can);
}

export function bindRecordsWindow(window, actor, services) {
	const { getString } = services;
	// GUIREC.py:691 and the customization/level-up scripts resolve the PC when pressed.
	const selectedPC = () => services.GameGetSelectedPCSingle?.() ?? actor;
	const button = (id, label, onClick, enabled = true) => {
		const ctrl = window.getControl(id);
		if (!ctrl) return;
		ctrl.setText(getString(label));
		// `null` leaves the authored state: UpdateRecordsWindow decides it.
		if (enabled !== null) ctrl.setState(enabled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		if (onClick) ctrl.setAction(ControlAction.Click, onClick);
	};

	button(1, 11946, () => openInformationWindow(selectedPC(), services));
	button(50, 10645, () => openCustomizeWindow(selectedPC(), services));
	// level-up (GUIREC.py:43–46,106–111)
	button(
		37,
		7175,
		() => openLevelUpWindow(selectedPC(), services),
		capability(services.canLevelUp, actor),
	);
	// export (GUIREC.py:63–66,92–97)
	button(36, 13956, () => openExportWindow(selectedPC(), services), exportable(actor));
	// DualClassWindow (GUIREC.py:39–41): the authored dual-class chain (GUIREC 5→6→15→7);
	// the host seam is retired (rule 13).
	button(
		0,
		7174,
		() => openDualClassWindow(selectedPC(), services),
		// GUIREC.py:38–41 sets no state; UpdateRecordsWindow (:100–103) decides it with
		// GUICommon.CanDualClass. The host's `canDualClass` this read is gone (CHU-66).
		null,
	);
	// OpenRecReformPartyWindow (GUIREC.py:222–225): back to the game, then the reform page.
	button(51, 16559, () => {
		toggleRecordsWindow(services);
		openReformPartyWindow(services);
	});
	button(52, textRef(services, 61265), () => openKitInfoWindow(selectedPC(), services));
}

/** GetStatColor (GUIREC.py:234–241): modified vs base stat highlight. */
function getStatColor(actor, stat) {
	const a = actor.getStat(stat);
	const b = actor.getBase(stat);
	if (a === b) return ColorWhite;
	if (a < b) return ColorYellow;
	return ColorGreen;
}

// GUIREC.py:210–212 — LastPC holds the *actor*, not its party slot: two different
// characters can share a slot (a swap-out/swap-in), and the sheet must follow the actor.
let recordsLastPC = null;

/** UpdateRecordsWindow (GUIREC.py:88–215): button eligibility, portrait, labels,
 * stat colours, race/alignment/gender, and the description on PC change. */
export function updateRecordsWindow(window, svc) {
	const pc = svc.GameGetSelectedPCSingle?.();
	if (!pc) {
		// Upstream GetSelectedPCSingle returns 0 and the labels crash; rule 12 names it.
		Log(LogLevel.WARNING, "GUIScript", "Records window has no selected PC");
		return;
	}
	const enable = (id, on) =>
		window.getControl(id)?.setState(on ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	enable(36, exportable(pc));
	// GUIREC.py:101 — `GUICommon.CanDualClass (pc)`, a module call, so the rule is the module's
	// (the invented `svc.canDualClass` was never bound and the button stayed DISABLED, r2098).
	enable(
		0,
		capability((actor) => canDualClass(actor, svc.gameData), pc),
	);
	// GUIREC.py:108 — LUCommon.CanLevelUp(pc) is a bool.
	enable(37, svc.canLevelUp?.(pc) === true);

	// GUIREC.py:114–115 — `GemRB.GetPlayerName (pc, 0)` is the **short** name (REC-1, r2148).
	window.getControl(0x1000000e)?.setText(getPlayerName(pc, 0));

	// Portrait (GUIREC.py:112–121). GemRB_Button_SetPicture (GUIScript.cpp:3372–3402)
	// falls back to the default sprite when the portrait is missing, so the slot
	// always shows NOPORTMD/NOPORTLG — the control's own image stays hidden by
	// NO_IMAGE either way.
	const portrait = window.getControl(2);
	if (portrait) {
		portrait.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		portrait.setState(ButtonState.LOCKED);
		const info = getPlayerPortrait(svc.gs, pc.InParty, 0);
		// GUIREC.py:121–127 — `Button.SetPicture (pic, "NOPORTMD")` on BG2/EE (non-demo),
		// "NOPORTLG" otherwise: Button_SetPicture's SpriteFromPy fallback (CHU-49).
		const defPic = hasBG2Pages(svc) && !isBG2Demo(svc) ? "NOPORTMD" : "NOPORTLG";
		// :122 — `pic = portrait["Sprite"] if portrait else ""`: no PC → "" (the default is
		// tried); a PC without a portrait → None (cleared, CHU-51).
		setPortrait(svc, portrait, "record", info ?? "", defPic);
	}

	displayAC(pc, window, 0x10000028, svc);

	const hpNow = window.getControl(0x10000029);
	if (hpNow) {
		hpNow.setText(String(getPlayerStat(pc, IE.IE_HITPOINTS)));
		hpNow.setTooltip(svc.getString(17184));
	}
	const hpMax = window.getControl(0x1000002a);
	if (hpMax) {
		hpMax.setText(String(pc.getStat(IE.IE_MAXHITPOINTS)));
		hpMax.setTooltip(svc.getString(17378));
	}
	updateStatDetails(window, pc, svc, RECORD_DETAILS); // port addition (RECBOX-1, STATWHY-1)

	// the stats block (GUIREC.py:142–184): the 18/xx strength form (:146–147),
	// coloured by base delta.
	const str = pc.getStat(IE.IE_STR);
	const strExtra = pc.getStat(IE.IE_STREXTRA);
	const setStat = (id, text, stat) => {
		const label = window.getControl(id);
		if (!label) return;
		label.setText(String(text));
		// `Label.SetColor (cstr)` is `GemRB_Control_SetColor` (GUIScript.cpp:1234–1245): a
		// LABEL takes the colour pair **and** `Label::UseColor`, a TEXTAREA takes
		// `SetColor(color, type)`, a BUTTON `SetTextColor`. `Label::DrawSelf` only applies a
		// pair when UseColor is set (Label.cpp:28–32), so the old `setColors`-only port wrote
		// a colour nothing drew — the record sheet's drained/buffed stat colouring never
		// showed (char19-F1, P2, r2109). GUIJRNL's `setControlColor` is the same law.
		const color = getStatColor(pc, stat);
		if (label.ControlType === ControlType.LABEL) {
			label.setColors(color, ColorBlack);
			label.setFlags(LabelFlags.UseColor, BitOp.OR);
		} else if (label.ControlType === ControlType.TEXTAREA) {
			label.setColor(color, COLOR_TYPE.NORMAL);
		} else {
			label.setTextColor?.(color);
		}
	};
	setStat(
		0x1000002f,
		// "%d/%02d" (GUIREC.py:141–142): the two-digit strength form.
		strExtra > 0 && str === 18 ? `${str}/${String(strExtra % 100).padStart(2, "0")}` : str,
		IE.IE_STR,
	);
	setStat(0x10000009, pc.getStat(IE.IE_DEX), IE.IE_DEX);
	setStat(0x1000000a, pc.getStat(IE.IE_CON), IE.IE_CON);
	setStat(0x1000000b, pc.getStat(IE.IE_INT), IE.IE_INT);
	setStat(0x1000000c, pc.getStat(IE.IE_WIS), IE.IE_WIS);
	setStat(0x1000000d, pc.getStat(IE.IE_CHR), IE.IE_CHR);

	window.getControl(0x10000030)?.setText(getActorClassTitle(pc, svc.gameData, svc.getString));
	if (svc.isEE) levelLabels(window, 0x10000030, 0x1000000e); // port addition (HEADLINE-1)

	const tables = getCommonTables();
	// GUIREC.py:191–196 writes the race label on every actor update.
	const raceRow = getRaceRowName(pc, -1, tables);
	const raceName = raceRow == null ? -1 : tables.Races.queryFieldSigned(raceRow, "NAME");
	if (raceName < 0) {
		Log(LogLevel.DEBUG, "GUIREC", "Records window: no race label for party slot {}", pc.InParty);
	}
	// Port deviation (rule 25; PLAINLABEL-1): "dwarf" and "lawful good" stood in small capitals, which hid their small first
	// letters.
	const capital = gameProfile(svc).plainFonts ? labelCase : String;
	window.getControl(0x1000000f)?.setText(raceName < 0 ? "" : capital(svc.getString(raceName)));

	// the alignment block (GUIREC.py:197–200): Aligns column 3 holds the value.
	const aligns = tables?.Aligns;
	if (aligns) {
		let row = -1;
		for (let i = 0; i < aligns.getRowCount(); i++) {
			if (Number(aligns.queryField(i, 3)) === pc.getStat(IE.IE_ALIGNMENT)) {
				row = i;
				break;
			}
		}
		// GUIREC.py:197–201 passes the numeric table value to Label.SetText as a strref.
		const text = row < 0 ? "" : svc.getString(aligns.queryFieldAsStrRef(row, 0));
		window.getControl(0x10000010)?.setText(capital(text));
	} else {
		Log(LogLevel.WARNING, "GUIScript", "Records window: aligns table is not loaded");
	}

	// the gender block (GUIREC.py:203–208): 7198 male, 7199 female.
	window
		.getControl(0x10000011)
		?.setText(capital(svc.getString(pc.getStat(IE.IE_SEX) === 1 ? 7198 : 7199)));

	if (recordsLastPC !== pc) {
		recordsLastPC = pc;
		updateActorDescription(window, pc, svc);
	}
}

/** ToggleRecordsWindow (GUIREC.py:223) — top window 2, pausing; the pressed
 * menu button arrives through the keymap seam (GUIScript.cpp passes it). */
export function toggleRecordsWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIREC",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initRecordsWindow(window, svc),
		(window) => updateRecordsWindow(window, svc),
		true,
	)(button);
}

/** OpenRecordsWindow (GUIREC.py:219) — open once, pausing. */
export function openRecordsWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIREC",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initRecordsWindow(window, svc),
		(window) => updateRecordsWindow(window, svc),
		true,
	)(button);
}

/** InitRecordsWindow (GUIREC.py:33–74): bind the buttons, then the description. */
function initRecordsWindow(window, svc) {
	const pc = svc.GameGetSelectedPCSingle?.();
	if (!pc) {
		Log(LogLevel.WARNING, "GUIScript", "Records window has no selected PC");
		return;
	}
	placePage(window, svc, "records");
	bindRecordsWindow(window, pc, svc);
	window.getControl(45)?.setColor?.(new Color(215, 215, 215, 255), COLOR_TYPE.INITIALS); // GUIREC.py:69–70
	updateActorDescription(window, pc, svc);
	recordsLastPC = pc;
}

/** GetClassTitles (GUIREC.py:283–397): the class/level/XP header of the record
 * sheet, for multi-, dual- and single-classed characters. The token writes are
 * upstream's `GemRB.SetToken` calls (`GUIREC.py:291,316–323,346–354,364–390`); the
 * strings that carry `<CLASS>`/`<LEVEL>` are fetched from the TLK afterwards, where
 * `Interface::GetString` substitutes from the same dictionary. */
function getClassTitles(pc, levelDiff, svc, tables) {
	const getString = (ref) => svc.getString?.(ref) ?? "";
	// GUIREC.py:316–390 — resolve each class before its tokens are
	// replaced, including TLK entries without the tag flag in the demo.
	const classText = (ref) => svc.gs?.getString?.(ref, STRING_FLAGS.RESOLVE_TAGS) ?? getString(ref);
	const stats = [];
	const classTitle = getActorClassTitle(pc, svc.gameData, classText, tables);
	svc.SetToken?.("CLASS", classTitle);
	const cls = getClassRowName(pc, -1, tables);
	const dual = isDualClassedDetailed(pc, true, tables);
	const multi = isMultiClassed(pc, 1, tables, isIWD2(svc));
	const xp = pc.getStat(IE.IE_XP);
	const levelDrain = pc.getStat(IE.IE_LEVELDRAIN);
	// GUIREC.py:321,352,388 — BG:EE and IWD:EE store the same
	// level-drain warning at different offsets in dialog.tlk.
	const drainedRef = textRef(svc, 57435);

	if (pc.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) {
		stats.push([11829, 1, "c"]); // DEAD
		stats.push("\n");
	}

	const levels = [pc.getStat(IE.IE_LEVEL), pc.getStat(IE.IE_LEVEL2), pc.getStat(IE.IE_LEVEL3)];
	const mixedTitle = (table, row) => classText(table?.queryFieldAsStrRef(row, "MIXED") ?? -1);

	if (multi[0] > 1) {
		stats.push([19721, 1, "c"]); // Multiclassed
		const kit = String(getKitIndex(pc, tables));
		const kitClass = tables?.KitList?.queryFieldSigned(kit, "CLASS") ?? 0;
		for (let i = 0; i < multi[0]; i++) {
			const classId = multi[i + 1];
			const classRow = getClassRowName(classId, "class", tables);
			const title =
				kit !== "0" && kitClass === classId
					? mixedTitle(tables?.KitList, kit)
					: mixedTitle(tables?.ClassText, classRow); // GUIREC.py:307–315
			svc.SetToken?.("CLASS", title);
			svc.SetToken?.(
				"LEVEL",
				String(levels[i] + (levelDiff[i] ?? 0) - Math.floor(levelDrain / multi[0])),
			);
			svc.SetToken?.("EXPERIENCE", String(Math.floor(xp / multi[0])));
			if (levelDrain) {
				stats.push([classText(19720), 1, "d"]);
				stats.push([getString(drainedRef), 1, "d"]); // LEVEL DRAINED
			} else {
				svc.SetToken?.(
					"NEXTLEVEL",
					String(getNextLevelExp(levels[i] + (levelDiff[i] ?? 0), classRow, tables)),
				);
				stats.push([classText(16480), "", "d"]);
			}
			stats.push("\n");
		}
	} else if (dual[0] > 0) {
		const [status, oldClass, newClass, , , kit] = dual;
		stats.push([19722, 1, "c"]); // Dual classed
		// GUIREC.py:332–339 — levels are stored in the combined class's order.
		const swapped = isDualSwap(pc, null, tables);
		const newLevel = levels[swapped ? 1 : 0] + (levelDiff[0] ?? 0);
		const oldLevel = levels[swapped ? 0 : 1];
		const newTitle =
			status === 3 ? mixedTitle(tables?.KitList, kit) : mixedTitle(tables?.ClassText, newClass);
		svc.SetToken?.("CLASS", newTitle);
		svc.SetToken?.("LEVEL", String(newLevel - levelDrain));
		svc.SetToken?.("EXPERIENCE", String(xp));
		if (levelDrain) {
			stats.push([classText(19720), 1, "d"]);
			stats.push([getString(drainedRef), 1, "d"]);
		} else {
			svc.SetToken?.("NEXTLEVEL", String(getNextLevelExp(newLevel, newClass, tables)));
			stats.push([classText(16480), "", "d"]);
		}
		stats.push("\n");

		// the original class, shown second (GUIREC.py:358–380)
		const oldTitle =
			status === 1 ? mixedTitle(tables?.KitList, kit) : mixedTitle(tables?.ClassText, oldClass);
		svc.SetToken?.("CLASS", oldTitle);
		svc.SetToken?.("LEVEL", String(oldLevel));
		// the XP table holds classes only; the first class' XP is its level minimum (:370–374)
		const xpEntry = tables?.NextLevel?.queryField(oldClass, String(oldLevel)) ?? "0";
		const { ok, val } = validSignedNumber(xpEntry, 54); // GetValue's automatic type, GUIScript.cpp:658–669
		svc.SetToken?.("EXPERIENCE", ok ? String(val) : xpEntry);
		stats.push([classText(newLevel <= oldLevel ? 19719 : 19720), 1, "d"]); // inactive / active
		stats.push("\n");
	} else {
		const level = pc.getStat(IE.IE_LEVEL) + (levelDiff[0] ?? 0);
		svc.SetToken?.("LEVEL", String(level - levelDrain));
		svc.SetToken?.("EXPERIENCE", String(xp));
		if (levelDrain) {
			stats.push([classText(19720), 1, "d"]);
			stats.push([drainedRef, 1, "c"]); // LEVEL DRAINED
		} else {
			svc.SetToken?.("NEXTLEVEL", String(getNextLevelExp(level, cls, tables)));
			stats.push([classText(16480), 1, "d"]);
		}
		stats.push("\n");
	}
	return typeSetStats(stats, pc, svc);
}

/** GetEffectIcons (GUIREC.py:398–413): the states.bam icon block; hidden during
 * the level-up preview (sum(LevelDiff) != 0). statdesc rows are cycle − 66. */
function getEffectIcons(pc, levelDiff, svc) {
	const stats = [];
	if ((levelDiff[0] ?? 0) + (levelDiff[1] ?? 0) + (levelDiff[2] ?? 0) === 0) {
		const effects = pc.PCStats?.getStateString?.() ?? "";
		const stateTable = svc.gameData?.loadTable?.("statdesc", true);
		if (!stateTable) {
			Log(LogLevel.WARNING, "GUIREC", "GetEffectIcons: statdesc table missing");
			return typeSetStats(stats, pc, svc);
		}
		for (const ch of effects) {
			const cycle = glyphState(ch.charCodeAt(0));
			const ref = stateTable.queryFieldAsStrRef?.(String(cycle), "DESCRIPTION");
			if (ref === undefined || ref < 0) {
				Log(
					LogLevel.WARNING,
					"GUIREC",
					"GetEffectIcons: no statdesc row {} for state {}",
					cycle,
					ch.charCodeAt(0),
				);
				continue;
			}
			stats.push([ref, ch.charCodeAt(0), "a"]); // GUIREC.py:408–410; TypeSetStats resolves it
		}
	}
	return typeSetStats(stats, pc, svc);
}

/** GetProficiencies (GUIREC.py:415–445): THAC0 breakdown and APR, with the
 * dual-wield off-hand row on BG2/EE. */
function getProficiencies(pc, cdet, svc) {
	const stats = [];
	const tohit = cdet.ToHitStats ?? { Base: 0, Total: 0 };
	stats.push([8442, 1, "c"]); // proficiencies
	// GUIREC.py:424–434 — on BG2/EE the oracle **always** appends the separate base row
	// (61932) and then either the two hands or the total under 9457; every other game gets the
	// combined "base (total)" string under 9457. The port used to branch on whether TLK 61932
	// resolved, which silently changed the sheet's shape on an install with an empty string
	// there (char19-F5, r2109).
	if (isBG2OrEE(svc) || corrects(svc, "RECORDROWS-1")) {
		stats.push([textRef(svc, 61932), tohit.Base, "0"]);
		if (pc.isDualWielding?.()) {
			stats.push([textRef(svc, 56911), tohit.Total, "0"]); // main hand
			// GemRB.GetCombatDetails(pc, hand) (GUIScript.cpp:12109–12199).
			const off = svc.GetCombatDetails?.(pc, 1)?.ToHitStats ?? { Total: tohit.Total };
			stats.push([textRef(svc, 56910), off.Total, "0"]); // off-hand
		} else {
			stats.push([9457, tohit.Total, "0"]);
		}
	} else {
		stats.push([9457, `${tohit.Base} (${tohit.Total})`, "0"]);
	}
	const apr = cdet.APR ?? 0;
	// the odd attack gets the "+1" icon (frame count +1, :437–441)
	const aprText = String(Math.floor(apr / 2)) + (apr & 1 ? "[+int=189]" : " ");
	stats.push([9458, aprText, ""]);
	return typeSetStats(stats, pc, svc);
}

// GUIScript.cpp:6150–6154 — read signed lore, AC modifiers and resistances.
function getLore(pc, svc) {
	return typeSetStats([[LORE, Math.max(getPlayerStat(pc, IE.IE_LORE), 0), "0"]], pc, svc); // GUIREC.py:447–453
}

function getMagicResistance(pc, svc) {
	const stats = [];
	if (isBG1(svc) || isIWD1(svc)) stats.push([19224, getPlayerStat(pc, IE.IE_RESISTMAGIC), ""]); // :457–464
	return typeSetStats(stats, pc, svc);
}

function getPartyReputation(pc, svc) {
	const rep = svc.game?.reputation ?? 0;
	return typeSetStats([[9465, getReputation(Math.floor(rep / 10), svc), ""]], pc, svc); // :466–473
}

/** GetReputation (GUIREC.py:659–666): reptxt row + the numeric value. */
function getReputation(repvalue, svc) {
	// GUIREC.py:660–665 — the value is clamped *before* both the row lookup and the printed
	// number, so a reputation of 21+ reads as "Heroic (20)", never "(21)".
	const clamped = Math.min(repvalue, 20);
	const table = svc.gameData?.loadTable?.("reptxt");
	if (!table) {
		Log(LogLevel.WARNING, "GUIREC", "GetReputation: reptxt table missing");
		return `(${clamped})`;
	}
	return `${svc.getString?.(table.queryFieldAsStrRef(clamped, 0)) ?? ""} (${clamped})`;
}

/** GetSkills (GUIREC.py:475–504): thief skills gated by GetValidSkill, the BG2
 * additions, backstab/turn-undead and Layhands-in-band if the innate exists. */
function getSkills(pc, svc, tables) {
	const stats = [];
	const skillTable = svc.gameData?.loadTable?.("thiefscl", true); // GUIRECCommon.py:23
	if (!skillTable) Log(LogLevel.WARNING, "GUIREC", "GetSkills: thiefscl table missing");
	const skill = (stat) => getValidSkill(pc, stat, svc, skillTable, tables);
	stats.push([9460, skill(IE.IE_LOCKPICKING), ""]);
	stats.push([9462, skill(IE.IE_TRAPS), ""]);
	stats.push([9463, skill(IE.IE_PICKPOCKET), ""]);
	// GUIREC.py:486–490 — the three "new in bg2" skill rows are gated on
	// `IsBG2OrEE() or IsIWD1()`, and upstream's `IsBG2OrEE` is **bg2 | bg2ee only**
	// (GameCheck.py:39–40). The port's extra `|| splitEE` arm emitted them on BG:EE and IWD:EE
	// as well (char19-F4, r2109). `splitEE` still selects the skills.2da captions below.
	const splitEE = gameProfile(svc).skillCaptions;
	const captions = splitEE ? svc.gameData?.loadTable?.("skills") : null;
	const appendSkill = (stat, ref) => {
		const label = captions?.queryFieldAsStrRef(skillStatName(stat, svc), "CAP_REF") ?? ref;
		stats.push([label, skill(stat), ""]);
	};
	appendSkill(IE.IE_STEALTH, 9461);
	const hated = pc.getStat(IE.IE_HATEDRACE);
	if (hated) {
		const hateTable = svc.gameData?.loadTable?.("haterace");
		const row = hateTable?.findTableValue?.(1, hated) ?? -1;
		if (row >= 0) {
			stats.push([15982, svc.getString?.(hateTable.queryFieldAsStrRef(row, 0)) ?? "", ""]);
		}
	}
	if (isBG2OrEE(svc) || isIWD1(svc) || corrects(svc, "RECORDROWS-1")) {
		appendSkill(IE.IE_HIDEINSHADOWS, textRef(svc, 34120));
		appendSkill(IE.IE_DETECTILLUSIONS, textRef(svc, 34121));
		appendSkill(IE.IE_SETTRAPS, textRef(svc, 34122));
	}
	stats.push([12128, pc.getStat(IE.IE_BACKSTABDAMAGEMULTIPLIER), "x"]);
	stats.push([12126, pc.getStat(IE.IE_TURNUNDEADLEVEL), ""]);
	if (hasSpell(pc, IE_SPELL_TYPE_INNATE, 0, "SPCL211") >= 0) {
		stats.push([12127, pc.getStat(IE.IE_LAYONHANDSAMOUNT), ""]); // :500–503
	}
	return typeSetStats(stats, pc, svc);
}

/** GetActiveAIscript (GUIREC.py:506–514): the script the character runs. */
function getActiveAIscript(pc, svc) {
	const stats = [[2078, pc.getScript?.(SCR.CLASS) || null, ""]]; // GUIScript.cpp:6221–6233
	stats.push("\n");
	return typeSetStats(stats, pc, svc);
}

function getSavingThrows(pc, svc) {
	const stats = [SAVING_THROWS, ...SAVES.map(([ref, stat]) => [ref, stat, "s"])];
	stats.push("\n\n"); // GUIREC.py:516–531
	return typeSetStats(stats, pc, svc);
}

/** GetWeaponProficiencies (GUIREC.py:535–559): the first 7 rows are BG1 style;
 * BG2/EE starts at row 8. */
function getWeaponProficiencies(pc, svc) {
	const stats = [9466];
	const table = svc.gameData?.loadTable?.("weapprof");
	if (!table) {
		Log(LogLevel.WARNING, "GUIREC", "GetWeaponProficiencies: weapprof table missing");
		stats.push("\n");
		return typeSetStats(stats, pc, svc);
	}
	const offset = usesBG2GUI(svc) ? 8 : 0;
	for (let i = offset; i < table.getRowCount(); i++) {
		const text = table.queryFieldSigned(i, isIWD1(svc) ? 3 : 1); // GUIREC.py:546–551
		// GemRB.GetValue -> valid_signednumber -> strtol **base 0** (GUIScript.cpp:653–669,
		// globals.h:187–192): a hex cell is a stat, not the number 0 (LUREC-2, r2103).
		let stat = strtosigned(table.queryField(i, 0), 32, 0).val || 0;
		if (isBG1(svc)) stat += IE.IE_PROFICIENCYBASTARDSWORD;
		stats.push([text, pc.getStat(stat) & 0x07, "+"]);
	}
	stats.push("\n");
	return typeSetStats(stats, pc, svc);
}

function getACBonuses(pc, svc) {
	const stats = [
		11766,
		[11770, getPlayerStat(pc, IE.IE_ACCRUSHINGMOD), "p"],
		[11767, getPlayerStat(pc, IE.IE_ACMISSILEMOD), "p"],
		[11769, getPlayerStat(pc, IE.IE_ACPIERCINGMOD), "p"],
		[11768, getPlayerStat(pc, IE.IE_ACSLASHINGMOD), "p"],
		"\n",
	]; // GUIREC.py:561–576
	return typeSetStats(stats, pc, svc);
}

// bg2/Autodetect.py:18–29 identifies demos by two loose fonts.
// A stripped demo can lack both. Scope the alternate captions to the
// classic TLK that has the spell template but neither late record label.
function usesDemoRecordLabels(svc) {
	return (
		isBG2Demo(svc) ||
		(isBG2(svc) && !!svc.getString?.(61269) && !svc.getString(61932) && !svc.getString(62146))
	);
}

/** GetResistances (GUIREC.py:578–637): BG2/EE shows the full block with its own
 * headings; other games use the smaller strref set. */
function getResistances(pc, svc) {
	const stats = [];
	// GUIREC.py:578–621. BG:EE groups the resistance rows at 24445–53.
	// The BG2 demo uses BG1's labels, without a section title (AU-2317c).
	const demo = usesDemoRecordLabels(svc);
	const bg1 = isBG1(svc) || demo;
	const full = !demo && (isBG2OrEE(svc) || gameProfile(svc).fullResistances);
	if (!bg1) stats.push(full ? textRef(svc, RESISTANCES) : 15544);
	const [fire, magicFire, cold, magicCold] = full
		? [32213, 32222, 32214, 32223].map((ref) => textRef(svc, ref))
		: bg1
			? [14012, 14077, 14014, 14078]
			: [15545, 15579, 15546, 15580];
	stats.push([fire, getPlayerStat(pc, IE.IE_RESISTFIRE), "%"]);
	stats.push([magicFire, getPlayerStat(pc, IE.IE_RESISTMAGICFIRE), "%"]);
	stats.push([cold, getPlayerStat(pc, IE.IE_RESISTCOLD), "%"]);
	stats.push([magicCold, getPlayerStat(pc, IE.IE_RESISTMAGICCOLD), "%"]);
	const classic = bg1 || isIWD1(svc);
	stats.push([
		classic ? 14013 : textRef(svc, 32220),
		getPlayerStat(pc, IE.IE_RESISTELECTRICITY),
		"%",
	]);
	stats.push([classic ? 14015 : textRef(svc, 32221), getPlayerStat(pc, IE.IE_RESISTACID), "%"]);
	if (full || demo) {
		const magic = demo ? 19224 : textRef(svc, 62146);
		stats.push([magic, getPlayerStat(pc, IE.IE_RESISTMAGIC), "%"]);
	}
	const damage = getPlayerStat(pc, IE.IE_MAGICDAMAGERESISTANCE);
	if (demo) {
		if (damage) stats.push([`${svc.getString(14011)} ${svc.getString(10336)}`, `${damage}%`, "b"]);
	} else stats.push([isIWD2(svc) ? 40319 : textRef(svc, 32233), damage, "%"]);
	stats.push([11767, getPlayerStat(pc, IE.IE_RESISTMISSILE), "%"]);
	stats.push([11768, getPlayerStat(pc, IE.IE_RESISTSLASHING), "%"]);
	stats.push([11769, getPlayerStat(pc, IE.IE_RESISTPIERCING), "%"]);
	stats.push([11770, getPlayerStat(pc, IE.IE_RESISTCRUSHING), "%"]);
	stats.push([14017, getPlayerStat(pc, IE.IE_RESISTPOISON), "%"]);
	stats.push("\n");
	return typeSetStats(stats, pc, svc);
}

/** GetWeaponStyleBonuses (GUIREC.py:639–657): stylbonu rows "STYLE-profcount". */
function getWeaponStyleBonuses(pc, cdet, svc) {
	const stats = [];
	if (isBG2OrEE(svc) || corrects(svc, "RECORDROWS-1")) {
		const demo = usesDemoRecordLabels(svc);
		if (!demo) stats.push(textRef(svc, 32131)); // Weapon Style bonuses
		const style = cdet.Style ?? 0;
		const profCount = Math.floor(style / 1000);
		if (profCount) {
			const styles = {
				[IE.IE_PROFICIENCY2WEAPON]: "TWOWEAPON",
				[IE.IE_PROFICIENCY2HANDED]: "TWOHANDED",
				[IE.IE_PROFICIENCYSINGLEWEAPON]: "SINGLEWEAPON",
				[IE.IE_PROFICIENCYSWORDANDSHIELD]: "SWORDANDSHIELD",
			};
			const bonusRefs = {
				THAC0_RIGHT: textRef(svc, 56911),
				THAC0_LEFT: textRef(svc, 56910),
				DAMAGE_RIGHT: 10336,
				DAMAGE_LEFT: 10336,
				CRITICALROLL: demo ? 16462 : textRef(svc, 32140),
				SPEED: demo ? 13976 : textRef(svc, 32141),
				AC_BASE: 10339,
				AC_MISSILE: 10340,
			};
			const table = svc.gameData?.loadTable?.("stylbonu", true);
			if (!table) {
				Log(LogLevel.WARNING, "GUIREC", "GetWeaponStyleBonuses: stylbonu table missing");
			} else {
				const stat = style % 1000;
				const row = `${styles[stat] ?? ""}-${profCount}`;
				const cols = table.getColNamesCount();
				for (let col = 0; col < cols; col++) {
					const colName = table.getColumnName(col);
					stats.push([bonusRefs[colName] ?? -1, table.queryFieldSigned(row, colName), ""]);
				}
			}
		}
		stats.push("\n");
	}
	return typeSetStats(stats, pc, svc);
}

/** GetStatOverview (GUIREC.py:256–282): the full record-sheet text for the
 * information window and the LevelUp INFORMATION toggle. `levelDiff` shows the
 * post-level-up preview (LevelUpInfoPress :449–451). */
export function getStatOverview(pc, levelDiff = [0, 0, 0], svc) {
	const tables = getCommonTables();
	const cdet = svc.GetCombatDetails?.(pc, 0) ?? null; // GemRB.GetCombatDetails (GUIScript.cpp:12109)
	let text = getClassTitles(pc, levelDiff, svc, tables);
	text += getEffectIcons(pc, levelDiff, svc);
	if (cdet && Object.keys(cdet).length) text += getProficiencies(pc, cdet, svc);
	text += getLore(pc, svc);
	text += getMagicResistance(pc, svc);
	text += getPartyReputation(pc, svc);
	text += getSkills(pc, svc, tables);
	text += getActiveAIscript(pc, svc);
	text += getSavingThrows(pc, svc);
	text += getWeaponProficiencies(pc, svc);
	text += getACBonuses(pc, svc);
	text += getAbilityBonuses(pc, svc);
	text += getBonusSpells(pc, svc);
	text += getResistances(pc, svc);
	if (cdet && Object.keys(cdet).length) text += getWeaponStyleBonuses(pc, cdet, svc);
	return text;
}
