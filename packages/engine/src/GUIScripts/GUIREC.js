// SPDX-License-Identifier: GPL-2.0-or-later

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { ColorBlack, ColorGreen, ColorWhite, ColorYellow } from "../core/RGBAColor.js";
import { IE_SPELL_TYPE_INNATE } from "../core/Spellbook.js";
import { IE } from "../includes/ie_stats.js";
import { getPlayerPortrait } from "../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "./CommonTables.js";
import { openDualClassWindow } from "./DualClass.js";
import { isBG1, isBG2OrEE, isIWD1, isIWD2 } from "./GameCheck.js";
import {
	displayAC,
	getActorClassTitle,
	getClassRowName,
	getKitIndex,
	isDualClassedDetailed,
	isDualSwap,
	isMultiClassed,
	setCurrentDateTokens,
} from "./GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";
import {
	getAbilityBonuses,
	getBonusSpells,
	getValidSkill,
	openBiographyWindow,
	openCustomizeWindow,
	openExportWindow,
	typeSetStats,
} from "./GUIRECCommon.js";
import { openLevelUpWindow } from "./LevelUp.js";
import { getNextLevelExp } from "./LUCommon.js";
import { openReformPartyWindow } from "./PartyReform.js";
import { hasSpell } from "./Spellbook.js";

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
	// DualClassWindow (GUIREC.py:39–41): the authored dual-class chain (GUIREC 5→6→15→7);
	// the host seam is retired (rule 13).
	button(
		0,
		7174,
		() => openDualClassWindow(actor, services),
		capability(services.canDualClass, actor),
	);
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

/** GetClassTitles (GUIREC.py:283–397): the class/level/XP header of the record
 * sheet, for multi-, dual- and single-classed characters. Tokens CLASS/LEVEL/
 * EXPERIENCE/NEXTLEVEL resolve through the TLK dictionary (:1114). */
function getClassTitles(pc, levelDiff, svc, tables) {
	const getString = (ref) => svc.getString?.(ref) ?? "";
	const tokens = svc.getTokenDictionary?.();
	const stats = [];
	const classTitle = getActorClassTitle(pc, svc.gameData, getString, tables);
	tokens?.set("CLASS", classTitle);
	const cls = getClassRowName(pc, -1, tables);
	const dual = isDualClassedDetailed(pc, true, tables);
	const multi = isMultiClassed(pc, 1, tables);
	const xp = pc.getStat(IE.IE_XP);
	const levelDrain = pc.getStat(IE.IE_LEVELDRAIN);

	if (pc.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) {
		stats.push([11829, 1, "c"]); // DEAD
		stats.push("\n");
	}

	const levels = [pc.getStat(IE.IE_LEVEL), pc.getStat(IE.IE_LEVEL2), pc.getStat(IE.IE_LEVEL3)];
	const mixedOf = (classRow, kitIndex) => {
		// KitList/class text MIXED strrefs expand to strings (GTV_REF, :611).
		const kitClass =
			Number.parseInt(tables?.KitList?.queryField?.(String(kitIndex), "CLASS") ?? "0", 10) || 0;
		if (kitIndex && kitClass === classRow) {
			return getString(tables.KitList.queryFieldAsStrRef(String(kitIndex), "MIXED"));
		}
		return getString(tables?.ClassText?.queryFieldAsStrRef?.(classRow, "MIXED") ?? -1);
	};

	if (multi[0] > 1) {
		stats.push([19721, 1, "c"]); // Multiclassed
		for (let i = 0; i < multi[0]; i++) {
			const classRow = getClassRowName(multi[i + 1], "class", tables);
			const kit = getKitIndex(pc, tables);
			tokens?.set("CLASS", mixedOf(multi[i + 1], kit));
			tokens?.set(
				"LEVEL",
				String(levels[i] + (levelDiff[i] ?? 0) - Math.floor(levelDrain / multi[0])),
			);
			tokens?.set("EXPERIENCE", String(Math.floor(xp / multi[0])));
			if (levelDrain) {
				stats.push([getString(19720), 1, "d"]);
				stats.push([getString(57435), 1, "d"]); // LEVEL DRAINED
			} else {
				tokens?.set(
					"NEXTLEVEL",
					String(getNextLevelExp(levels[i] + (levelDiff[i] ?? 0), classRow, tables)),
				);
				stats.push([getString(16480), "", "d"]);
			}
			stats.push("\n");
		}
	} else if (dual[0] > 0) {
		stats.push([19722, 1, "c"]); // Dual classed
		// levels are stored in class order; the active class does not matter (:342–345)
		let dl = [levels[0], levels[1], levels[2]];
		if (isDualSwap(pc, null, tables)) dl = [dl[1], dl[0], dl[2]];
		dl[0] += levelDiff[0] ?? 0;
		tokens?.set("CLASS", mixedOf(dual[1], Number(dual[5]) || 0));
		tokens?.set("LEVEL", String(dl[0] - levelDrain));
		tokens?.set("EXPERIENCE", String(xp));
		if (levelDrain) {
			stats.push([getString(19720), 1, "d"]);
			stats.push([getString(57435), 1, "d"]);
		} else {
			tokens?.set("NEXTLEVEL", String(getNextLevelExp(dl[0], dual[1], tables)));
			stats.push([getString(16480), "", "d"]);
		}
		stats.push("\n");

		// the first (inactive) class, shown second (:362–378)
		const firstTitle =
			dual[0] === 1
				? getString(tables?.KitList?.queryFieldAsStrRef?.(String(dual[5]), "MIXED") ?? -1)
				: mixedOf(dual[1], 0);
		tokens?.set("CLASS", firstTitle);
		tokens?.set("LEVEL", String(dl[1]));
		// the XP table holds classes only; the first class' XP is its level minimum (:370–374)
		tokens?.set(
			"EXPERIENCE",
			String(tables?.NextLevel?.queryFieldSigned?.(dual[1], String(dl[1])) ?? 0),
		);
		stats.push([dl[0] <= dl[1] ? 19719 : 19720, 1, "c"]); // inactive / active
		stats.push("\n");
	} else {
		const level = pc.getStat(IE.IE_LEVEL) + (levelDiff[0] ?? 0);
		tokens?.set("LEVEL", String(level - levelDrain));
		tokens?.set("EXPERIENCE", String(xp));
		if (levelDrain) {
			stats.push([19720, 1, "c"]);
			stats.push([57435, 1, "c"]); // LEVEL DRAINED
		} else {
			tokens?.set("NEXTLEVEL", String(getNextLevelExp(level, cls, tables)));
			stats.push([16480, 1, "c"]);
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
			const cycle = ch.charCodeAt(0) - 66;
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
			stats.push([svc.getString?.(ref) ?? "", ch.charCodeAt(0), "a"]);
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
	if (isBG2OrEE(svc)) {
		stats.push([61932, tohit.Base, "0"]); // base THAC0
		if (pc.isDualWielding?.()) {
			stats.push([56911, tohit.Total, "0"]); // main hand
			const off = svc.combatDetails?.(pc, 1)?.ToHitStats ?? { Total: tohit.Total };
			stats.push([56910, off.Total, "0"]); // off-hand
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

function getLore(pc, svc) {
	return typeSetStats([[9459, Math.max(pc.getStat(IE.IE_LORE), 0), "0"]], pc, svc); // GUIREC.py:447–453
}

function getMagicResistance(pc, svc) {
	const stats = [];
	if (isBG1(svc) || isIWD1(svc)) stats.push([19224, pc.getStat(IE.IE_RESISTMAGIC), ""]); // :457–464
	return typeSetStats(stats, pc, svc);
}

function getPartyReputation(pc, svc) {
	const rep = svc.game?.reputation ?? 0;
	return typeSetStats([[9465, getReputation(Math.floor(rep / 10), svc), ""]], pc, svc); // :466–473
}

/** GetReputation (GUIREC.py:659–666): reptxt row + the numeric value. */
function getReputation(repvalue, svc) {
	const table = svc.gameData?.loadTable?.("reptxt");
	if (!table) {
		Log(LogLevel.WARNING, "GUIREC", "GetReputation: reptxt table missing");
		return `(${repvalue})`;
	}
	const clamped = Math.min(repvalue, 20);
	return `${svc.getString?.(table.queryFieldAsStrRef(clamped, 0)) ?? ""} (${repvalue})`;
}

/** GetSkills (GUIREC.py:475–504): thief skills gated by GetValidSkill, the BG2
 * additions, backstab/turn-undead and Layhands-in-band if the innate exists. */
function getSkills(pc, svc, tables) {
	const stats = [];
	stats.push([9460, getValidSkill(pc, IE.IE_LOCKPICKING, svc, tables), ""]);
	stats.push([9462, getValidSkill(pc, IE.IE_TRAPS, svc, tables), ""]);
	stats.push([9463, getValidSkill(pc, IE.IE_PICKPOCKET, svc, tables), ""]);
	stats.push([9461, getValidSkill(pc, IE.IE_STEALTH, svc, tables), ""]);
	const hated = pc.getStat(IE.IE_HATEDRACE);
	if (hated) {
		const hateTable = svc.gameData?.loadTable?.("haterace");
		const row = hateTable?.findTableValue?.(1, hated) ?? -1;
		if (row >= 0) {
			stats.push([15982, svc.getString?.(hateTable.queryFieldAsStrRef(row, 0)) ?? "", ""]);
		}
	}
	if (isBG2OrEE(svc) || isIWD1(svc)) {
		stats.push([34120, getValidSkill(pc, IE.IE_HIDEINSHADOWS, svc, tables), ""]);
		stats.push([34121, getValidSkill(pc, IE.IE_DETECTILLUSIONS, svc, tables), ""]);
		stats.push([34122, getValidSkill(pc, IE.IE_SETTRAPS, svc, tables), ""]);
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
	const stats = [[2078, pc.scriptName ?? "", ""]];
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
	const offset = isBG2OrEE(svc) ? 8 : 0;
	for (let i = offset; i < table.getRowCount(); i++) {
		const text = table.queryFieldSigned(i, 1); // strref of the weapon name
		let stat = Number.parseInt(table.queryField(i, 0), 10) || 0;
		if (isBG1(svc)) stat += IE.IE_PROFICIENCYBASTARDSWORD;
		stats.push([text, pc.getStat(stat) & 0x07, "+"]);
	}
	stats.push("\n");
	return typeSetStats(stats, pc, svc);
}

function getACBonuses(pc, svc) {
	const stats = [
		11766,
		[11770, pc.getStat(IE.IE_ACCRUSHINGMOD), "p"],
		[11767, pc.getStat(IE.IE_ACMISSILEMOD), "p"],
		[11769, pc.getStat(IE.IE_ACPIERCINGMOD), "p"],
		[11768, pc.getStat(IE.IE_ACSLASHINGMOD), "p"],
		"\n",
	]; // GUIREC.py:561–576
	return typeSetStats(stats, pc, svc);
}

/** GetResistances (GUIREC.py:578–637): BG2/EE shows the full block with its own
 * headings; other games use the smaller strref set. */
function getResistances(pc, svc) {
	const stats = [];
	if (isBG2OrEE(svc)) stats.push(RESISTANCES);
	else if (!isBG1(svc)) stats.push(15544);
	if (isBG2OrEE(svc)) {
		stats.push([32213, pc.getStat(IE.IE_RESISTFIRE), "%"]);
		stats.push([32222, pc.getStat(IE.IE_RESISTMAGICFIRE), "%"]);
		stats.push([32214, pc.getStat(IE.IE_RESISTCOLD), "%"]);
		stats.push([32223, pc.getStat(IE.IE_RESISTMAGICCOLD), "%"]);
	} else if (isBG1(svc)) {
		stats.push([14012, pc.getStat(IE.IE_RESISTFIRE), "%"]);
		stats.push([14077, pc.getStat(IE.IE_RESISTMAGICFIRE), "%"]);
		stats.push([14014, pc.getStat(IE.IE_RESISTCOLD), "%"]);
		stats.push([14078, pc.getStat(IE.IE_RESISTMAGICCOLD), "%"]);
	} else {
		stats.push([15545, pc.getStat(IE.IE_RESISTFIRE), "%"]);
		stats.push([15579, pc.getStat(IE.IE_RESISTMAGICFIRE), "%"]);
		stats.push([15546, pc.getStat(IE.IE_RESISTCOLD), "%"]);
		stats.push([15580, pc.getStat(IE.IE_RESISTMAGICCOLD), "%"]);
	}
	const elecRef = isBG1(svc) || isIWD1(svc) ? 14013 : 32220;
	const acidRef = isBG1(svc) || isIWD1(svc) ? 14015 : 32221;
	stats.push([elecRef, pc.getStat(IE.IE_RESISTELECTRICITY), "%"]);
	stats.push([acidRef, pc.getStat(IE.IE_RESISTACID), "%"]);
	if (isBG2OrEE(svc)) stats.push([62146, pc.getStat(IE.IE_RESISTMAGIC), "%"]);
	stats.push([isIWD2(svc) ? 40319 : 32233, pc.getStat(IE.IE_MAGICDAMAGERESISTANCE), "%"]);
	stats.push([11767, pc.getStat(IE.IE_RESISTMISSILE), "%"]);
	stats.push([11768, pc.getStat(IE.IE_RESISTSLASHING), "%"]);
	stats.push([11769, pc.getStat(IE.IE_RESISTPIERCING), "%"]);
	stats.push([11770, pc.getStat(IE.IE_RESISTCRUSHING), "%"]);
	stats.push([14017, pc.getStat(IE.IE_RESISTPOISON), "%"]);
	stats.push("\n");
	return typeSetStats(stats, pc, svc);
}

/** GetWeaponStyleBonuses (GUIREC.py:639–657): stylbonu rows "STYLE-profcount". */
function getWeaponStyleBonuses(pc, cdet, svc) {
	const stats = [];
	if (isBG2OrEE(svc)) {
		stats.push(32131); // Weapon Style bonuses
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
				THAC0_RIGHT: 56911,
				THAC0_LEFT: 56910,
				DAMAGE_RIGHT: 10336,
				DAMAGE_LEFT: 10336,
				CRITICALROLL: 32140,
				SPEED: 32141,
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
	const cdet = svc.combatDetails?.(pc, 0) ?? null;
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
