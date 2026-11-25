// SPDX-License-Identifier: GPL-2.0-or-later

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { ColorBlack, ColorGreen, ColorWhite, ColorYellow } from "../core/RGBAColor.js";
import { IE } from "../includes/ie_stats.js";
import { getPlayerPortrait } from "../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "./CommonTables.js";
import {
	displayAC,
	getActorClassTitle,
	isDualClassedDetailed,
	setCurrentDateTokens,
} from "./GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";
import { openBiographyWindow, openCustomizeWindow, openExportWindow } from "./GUIRECCommon.js";
import { openLevelUpWindow } from "./LevelUp.js";
import { openReformPartyWindow } from "./PartyReform.js";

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
const RESISTS = [
	[32213, IE.IE_RESISTFIRE],
	[32222, IE.IE_RESISTMAGICFIRE],
	[32214, IE.IE_RESISTCOLD],
	[32223, IE.IE_RESISTMAGICCOLD],
	[32220, IE.IE_RESISTELECTRICITY],
	[32221, IE.IE_RESISTACID],
	[62146, IE.IE_RESISTMAGIC],
	[32233, IE.IE_MAGICDAMAGERESISTANCE],
	[11767, IE.IE_RESISTMISSILE],
	[11768, IE.IE_RESISTSLASHING],
	[11769, IE.IE_RESISTPIERCING],
	[11770, IE.IE_RESISTCRUSHING],
	[14017, IE.IE_RESISTPOISON],
];

/** UpdateActorDescription (GUIScripts/GUIREC.py:81–86). The first stat-overview
 * slice ports lore, saving throws and BG2 resistances as plain paragraphs
 * (GUIREC.py:447–453,516–531,578–635; GUIRECCommon.py:614–655,676–681).
 */
export function updateActorDescription(window, actor, getString) {
	const area = window.getControl(45);
	if (!area?.setText) return;
	const lines = [`${getString(LORE)}: ${Math.max(0, actor.getStat(IE.IE_LORE))}`, ""];
	lines.push(getString(SAVING_THROWS));
	for (const [ref, stat] of SAVES) {
		const value = actor.getStat(stat);
		const delta = value - actor.getBase(stat);
		lines.push(`${getString(ref)}: ${value}${delta ? ` (${delta})` : ""}`);
	}
	lines.push("", getString(RESISTANCES));
	for (const [ref, stat] of RESISTS) {
		const value = actor.getStat(stat);
		if (!value) continue;
		const label = getString(ref);
		// The BG2 demo TLK omits the BG2 magic resistance label 62146.
		if (label) lines.push(`${label}: ${value}%`);
	}
	area.setText(lines.join("\n"));
}

const PARTY_STATS = [
	["KillsChapterXP", 0x10000011, 0x1000000f],
	["KillsChapterCount", 0x10000012, 0x10000010],
	["KillsTotalXP", 0x10000015, 0x10000013],
	["KillsTotalCount", 0x10000016, 0x10000014],
];

/** GetPCStats (GUIScript.cpp:5721–5772) keeps the first entry on a tie. */
function favouriteResource(entries) {
	let favourite = entries[0];
	for (const entry of entries) {
		if (entry.second > favourite.second) favourite = entry;
	}
	return favourite.first;
}

/** OpenInformationWindow (GUIREC.py:666–769). */
function openInformationWindow(actor, services) {
	const { loadWindow, game, gameData, time, getString } = services;
	const stats = actor.PCStats;
	if (!stats) return;
	const information = loadWindow(4);
	if (!information) return;
	const text = (ref) => (ref != null && (ref | 0) >= 0 ? getString(ref) : "");
	const set = (id, value) => information.getControl(id)?.setText(value);
	const done = information.getControl(24);
	done?.setText(text(11973));
	done?.setAction(ControlAction.Click, () => information.close());
	if (done) information.setFocused(done);
	const biography = information.getControl(26);
	biography?.setText(text(18003));
	biography?.setAction(ControlAction.Click, () => openBiographyWindow(actor, services));

	set(0x10000000, actor.getLongName());
	set(0x10000018, getActorClassTitle(actor, gameData, text));
	set(0x10000005, text(stats.BestKilledName));
	set(0x10000006, setCurrentDateTokens(stats, game, time, text));
	const spell = favouriteResource(stats.FavouriteSpells);
	const weapon = favouriteResource(stats.FavouriteWeapons);
	set(0x10000007, spell ? text(gameData.getSpell(spell, true)?.SpellName) : "");
	set(0x10000008, weapon ? text(gameData.getItem(weapon, true)?.getItemName(true)) : "");

	for (const [key, amount, percent] of PARTY_STATS) {
		let total = 0;
		for (let i = 0; i < game.getPartySize(); i++) total += game.getPC(i)?.PCStats?.[key] ?? 0;
		set(amount, String(stats[key]));
		set(percent, `${total ? Math.trunc((stats[key] * 100) / total) : 0}%`);
	}
	information.displayModal(ModalShadow.Gray);
}

/** OpenKitInfoWindow (GUIREC.py:771–806): the kit or class description, with the
 * dual-class branches assembling the previous and current class/kit texts. */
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
	const kit = actor.getStat(IE.IE_KIT) >>> 0;
	const kitRow = (kit & 0xc000) === 0x4000 ? kit & 0xfff : 0;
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
		// GetValue(KitIndex, 3) — the HELP column by index (:796)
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
	const button = (id, label, onClick, enabled = true) => {
		const ctrl = window.getControl(id);
		if (!ctrl) return;
		ctrl.setText(getString(label));
		ctrl.setState(enabled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		if (onClick) ctrl.setAction(ControlAction.Click, onClick);
	};

	button(1, 11946, () => openInformationWindow(actor, services));
	button(50, 10645, () => openCustomizeWindow(actor, services));
	// level-up (GUIREC.py:43–46,106–111)
	button(
		37,
		7175,
		() => openLevelUpWindow(actor, services),
		capability(services.canLevelUp, actor),
	);
	// export (GUIREC.py:63–66,92–97)
	button(36, 13956, () => openExportWindow(actor, services), exportable(actor));
	// dual-class label: the DualClassWindow flow is pending (LevelUp law).
	button(0, 7174, () => services.onDualClass?.(actor), capability(services.canDualClass, actor));
	// OpenRecReformPartyWindow (GUIREC.py:222–225): back to the game, then the reform page.
	button(51, 16559, () => {
		toggleRecordsWindow(services);
		openReformPartyWindow(services);
	});
	button(52, 61265, () => openKitInfoWindow(actor, services));
}

/** GetStatColor (GUIREC.py:234–241): modified vs base stat highlight. */
function getStatColor(actor, stat) {
	const a = actor.getStat(stat);
	const b = actor.getBase(stat);
	if (a === b) return ColorWhite;
	if (a < b) return ColorYellow;
	return ColorGreen;
}

let recordsLastPC = null;

/** UpdateRecordsWindow (GUIREC.py:88–215): button eligibility, portrait, labels,
 * stat colours, race/alignment/gender, and the description on PC change. */
export function updateRecordsWindow(window, svc) {
	const pc = svc.getPC?.();
	if (!pc) {
		// Upstream GetSelectedPCSingle returns 0 and the labels crash; rule 12 names it.
		Log(LogLevel.WARNING, "GUIScript", "Records window has no selected PC");
		return;
	}
	const enable = (id, on) =>
		window.getControl(id)?.setState(on ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	enable(36, exportable(pc));
	enable(0, capability(svc.canDualClass, pc));
	enable(37, capability(svc.canLevelUp, pc));

	window.getControl(0x1000000e)?.setText(pc.getName());

	// Portrait (GUIREC.py:112–121). The CHU control already carries its frame art;
	// upstream's NOPORTMD/NOPORTLG background sprite is not ported (Button.cpp:598
	// takes only the sprite), so the authored control background shows instead.
	const portrait = window.getControl(2);
	if (portrait) {
		portrait.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
		portrait.setState(ButtonState.LOCKED);
		const info = getPlayerPortrait(svc.gs, pc.InParty, 0);
		portrait.setPicture(info?.Sprite ?? null);
	}

	displayAC(pc, window, 0x10000028, svc);

	const hpNow = window.getControl(0x10000029);
	if (hpNow) {
		hpNow.setText(String(pc.getStat(IE.IE_HITPOINTS)));
		hpNow.setTooltip(svc.getString(17184));
	}
	const hpMax = window.getControl(0x1000002a);
	if (hpMax) {
		hpMax.setText(String(pc.getStat(IE.IE_MAXHITPOINTS)));
		hpMax.setTooltip(svc.getString(17378));
	}

	// Stats (GUIREC.py:139–171): the 18/xx strength form, coloured by base delta.
	const str = pc.getStat(IE.IE_STR);
	const strExtra = pc.getStat(IE.IE_STREXTRA);
	const setStat = (id, text, stat) => {
		const label = window.getControl(id);
		if (!label) return;
		label.setText(String(text));
		// Label.SetColors (Label.cpp:45) on CHU labels; Button.SetTextColor elsewhere.
		if (label.setColors) label.setColors(getStatColor(pc, stat), ColorBlack);
		else label.setTextColor?.(getStatColor(pc, stat));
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

	const tables = getCommonTables();
	// Race (GUIREC.py:178–181): racetext row ID == race stat, NAME column.
	if (tables?.Races) {
		const row = tables.Races.findTableValue("ID", String(pc.getStat(IE.IE_RACE)));
		if (row >= 0) {
			const name = tables.Races.queryField(row, "NAME");
			window.getControl(0x1000000f)?.setText(svc.getString(Number(name)));
		}
	} else {
		Log(LogLevel.WARNING, "GUIScript", "Records window: racetext table is not loaded");
	}

	// Alignment (GUIREC.py:184–187): aligns column 3 holds the alignment value.
	const aligns = tables?.Aligns;
	if (aligns) {
		let row = -1;
		for (let i = 0; i < aligns.getRowCount(); i++) {
			if (Number(aligns.queryField(i, 3)) === pc.getStat(IE.IE_ALIGNMENT)) {
				row = i;
				break;
			}
		}
		if (row >= 0) window.getControl(0x10000010)?.setText(aligns.queryField(row, 0));
	} else {
		Log(LogLevel.WARNING, "GUIScript", "Records window: aligns table is not loaded");
	}

	// Gender (GUIREC.py:189–193): 7198 male, 7199 female.
	window.getControl(0x10000011)?.setText(svc.getString(pc.getStat(IE.IE_SEX) === 1 ? 7198 : 7199));

	if (recordsLastPC !== pc.InParty) {
		recordsLastPC = pc.InParty;
		updateActorDescription(window, pc, svc.getString);
	}
}

/** ToggleRecordsWindow (GUIREC.py:218) — top window 2, pausing; the pressed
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
	const pc = svc.getPC?.();
	if (!pc) {
		Log(LogLevel.WARNING, "GUIScript", "Records window has no selected PC");
		return;
	}
	bindRecordsWindow(window, pc, svc);
	updateActorDescription(window, pc, svc.getString);
	recordsLastPC = pc.InParty;
}
