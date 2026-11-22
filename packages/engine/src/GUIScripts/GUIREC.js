// SPDX-License-Identifier: GPL-2.0-or-later

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { IE } from "../includes/ie_stats.js";
import { getActorClassTitle, setCurrentDateTokens } from "./GUICommon.js";
import { openBiographyWindow, openCustomizeWindow, openExportWindow } from "./GUIRECCommon.js";
import { openLevelUpWindow } from "./LevelUp.js";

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

/** OpenKitInfoWindow (GUIREC.py:172–210): the kit or class description. The
 * dual-class previous-kit branch is pending; single/multi-class use the current
 * class/kit description (clastext.DESCSTR / kitlist.HELP). */
export function openKitInfoWindow(actor, services) {
	const { loadWindow, getString, gameData } = services;
	const window = loadWindow(24);
	if (!window) return;
	const done = window.getControl(2);
	done?.setText(getString(11973));
	done?.setAction(ControlAction.Click, () => window.close());
	const classText = gameData.loadTable("clastext", true);
	const classes = gameData.loadTable("classes", true);
	const kits = gameData.loadTable("kitlist", true);
	const classRow = classText?.findTableValue("CLASSID", actor.getStat(IE.IE_CLASS)) ?? -1;
	const className = classText?.getRowName(classRow) ?? "";
	const multi = classes?.queryFieldUnsigned(className, "MULTI") ?? 0;
	const kit = actor.getStat(IE.IE_KIT) >>> 0;
	const kitRow = (kit & 0xc000) === 0x4000 ? kit & 0xfff : 0;
	let descRef = -1;
	if (multi) {
		descRef = classText?.queryFieldAsStrRef(classRow, classText.getColumnIndex("DESCSTR"));
	} else if (kitRow && kits) {
		descRef = kits.queryFieldAsStrRef(kitRow, kits.getColumnIndex("HELP"));
	} else {
		descRef = classText?.queryFieldAsStrRef(classRow, classText.getColumnIndex("DESCSTR"));
	}
	window.getControl(0)?.setText(descRef >= 0 ? getString(descRef) : "");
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
	button(37, 7175, () => openLevelUpWindow(actor, services), services.canLevelUp?.(actor) ?? false);
	// export (GUIREC.py:63–66,92–97)
	button(36, 13956, () => openExportWindow(actor, services), exportable(actor));
	// dual-class / reform party / kit info: labels set, flows pending
	button(0, 7174, () => services.onDualClass?.(actor), services.canDualClass?.(actor) ?? false);
	button(51, 16559, () => services.onReformParty?.(actor));
	button(52, 61265, () => openKitInfoWindow(actor, services));
}
