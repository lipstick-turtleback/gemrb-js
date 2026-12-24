// SPDX-License-Identifier: GPL-2.0-or-later
// Additional BG2:EE openers for tools/chu-live.mjs. Use the same GUI script
// entry points as the runtime. Only the test inputs and host effects live here.

import { ControlAction } from "../packages/engine/src/core/GUI/Control.js";
import { displayOverview } from "../packages/engine/src/GUIScripts/CharGenCommon.js";
import * as exportFile from "../packages/engine/src/GUIScripts/ExportFile.js";
import * as gender from "../packages/engine/src/GUIScripts/GUICG1.js";
import * as classPage from "../packages/engine/src/GUIScripts/GUICG2.js";
import * as alignment from "../packages/engine/src/GUIScripts/GUICG3.js";
import * as abilities from "../packages/engine/src/GUIScripts/GUICG4.js";
import * as namePage from "../packages/engine/src/GUIScripts/GUICG5.js";
import * as skills from "../packages/engine/src/GUIScripts/GUICG6.js";
import * as spells from "../packages/engine/src/GUIScripts/GUICG7.js";
import * as race from "../packages/engine/src/GUIScripts/GUICG8.js";
import * as profs from "../packages/engine/src/GUIScripts/GUICG9.js";
import * as multiClass from "../packages/engine/src/GUIScripts/GUICG10.js";
import { onLoad as colors } from "../packages/engine/src/GUIScripts/GUICG13.js";
import * as racialEnemy from "../packages/engine/src/GUIScripts/GUICG15.js";
import { onLoad as voice } from "../packages/engine/src/GUIScripts/GUICG19.js";
import * as kitPage from "../packages/engine/src/GUIScripts/GUICG22.js";
import * as biographyPage from "../packages/engine/src/GUIScripts/GUICG23.js";
import * as importPage from "../packages/engine/src/GUIScripts/GUICG24.js";
import { addUserEntry, openJournalWindow } from "../packages/engine/src/GUIScripts/GUIJRNL.js";
import { openLoadWindow } from "../packages/engine/src/GUIScripts/GUILOAD.js";
import {
	addNoteWindow,
	openMapWindow,
	openTravelMapWindow,
} from "../packages/engine/src/GUIScripts/GUIMA.js";
import * as wizard from "../packages/engine/src/GUIScripts/GUIMG.js";
import { onLoad as movies } from "../packages/engine/src/GUIScripts/GUIMOVIE.js";
import * as opt from "../packages/engine/src/GUIScripts/GUIOPT.js";
import * as extra from "../packages/engine/src/GUIScripts/GUIOPTExtra.js";
import {
	onLoad as face,
	openPortraitWindow,
} from "../packages/engine/src/GUIScripts/GUIPortraitCommon.js";
import * as priest from "../packages/engine/src/GUIScripts/GUIPR.js";
import { openKitInfoWindow, openRecordsWindow } from "../packages/engine/src/GUIScripts/GUIREC.js";
import * as detail from "../packages/engine/src/GUIScripts/GUIRECCommon.js";
import { openSaveWindow } from "../packages/engine/src/GUIScripts/GUISAVE.js";
import { DeathWindowEnd } from "../packages/engine/src/GUIScripts/GUIWORLD.js";
import * as importFile from "../packages/engine/src/GUIScripts/ImportFile.js";
import { readItemWindow } from "../packages/engine/src/GUIScripts/InventoryCommon.js";
import { openHLAWindow } from "../packages/engine/src/GUIScripts/LUHLASelection.js";
import { openPaperDollWindow } from "../packages/engine/src/GUIScripts/PaperDoll.js";
import { openReformPartyWindow } from "../packages/engine/src/GUIScripts/PartyReform.js";
import { runStartEE, onLoad as start } from "../packages/engine/src/GUIScripts/Start.js";
import { onLoad as menu } from "../packages/engine/src/GUIScripts/Start2.js";
import { onLoad as startOptions } from "../packages/engine/src/GUIScripts/StartOpt.js";
import { startTextScreen } from "../packages/engine/src/GUIScripts/TextScreen.js";
import { IE } from "../packages/engine/src/includes/ie_stats.js";

export function extendedPanels({ pc, mage, cleric, sorcerer, thief, ranger }, select) {
	const press = (win, id) => {
		const button = win.getControl(id);
		if (!button) throw new Error(`Missing setup button ${win.windowId}/${id}`);
		button.performAction(ControlAction.Click);
	};
	const chargen = (open) => (svc) => {
		svc.setVar("Slot", pc.InParty);
		return open(svc);
	};
	// CharGen.py — every step page opens over the overview window of that step.
	const step = (number, page, actor) => (svc) => {
		svc.setVar("Slot", actor.InParty);
		const overview = displayOverview(number, svc);
		return page ? page.onLoad(svc) : overview;
	};
	// GUICG22.py:33 — until the character is finished its hit points hold the row of its class.
	const kits = (row) => (svc) => {
		thief.setBase(IE.IE_HITPOINTS, row);
		return step(3, kitPage, thief)(svc);
	};
	// GUIREC.py:39–41,108 — Level Up and Dual-Class open from the record sheet's own buttons.
	const fromRecords = (id, actor, xp) => (svc) => {
		if (xp) actor.setBase(IE.IE_XP, xp);
		press(openRecordsWindow(svc), id);
	};
	const chapter = (table) => (svc) => startTextScreen({ ...svc, getGameString: () => table });
	const sequencer = (target) => (svc) => {
		// FXOpcodes.cpp:6737–6740,7187–7190 — party slot, max level, target and spell count.
		svc.setVar("P0", mage.InParty);
		svc.setVar("P1", 4);
		svc.setVar("P2", (target << 16) | 2);
		wizard.openSequencerWindow(svc);
	};
	const rows = (actor, openers) =>
		Object.entries(openers).map(([name, open]) => ({ name, open, select: () => select(actor) }));
	return [
		...rows(pc, {
			campaign: runStartEE,
			// Start.py:145–165. Explicit compatibility check of the unused classic layout.
			classicCampaign: (s) => start({ ...s, gameType: "bg2" }),
			tutorial: (s) => {
				s.setVar("oldgame", 1);
				const win = menu(s);
				press(win, 0);
				press(win, 2);
			},
			customPortrait: chargen((s) => press(face(s), 6)),
			charVoice: chargen(voice),
			charColors: chargen(colors),
			charPicker: chargen((s) => press(colors(s), 2)),
			recordColors: (s) => openPaperDollWindow(s, pc),
			recordPicker: (s) => press(openPaperDollWindow(s, pc), 3),
			deleteSave: (s) => {
				const slot = {
					getName: () => "Test save",
					getGameDate: () => "Day 1",
					getDate: () => "Day 1",
					getPreview: () => null,
					getPortrait: () => null,
				};
				press(openSaveWindow({ ...s, getSaveGames: () => [slot] }), 30);
			},
			menu,
			startOptions,
			movies,
			load: openLoadWindow,
			save: openSaveWindow,
			video: opt.openVideoOptions,
			audio: opt.openAudioOptions,
			sounds: opt.openCharacterSoundsWindow,
			gameplay: opt.openGameplayOptions,
			feedback: opt.openFeedbackOptions,
			autopause: opt.openAutopauseOptions,
			extras: extra.openGemRBOptionsWindow,
			enhancements: extra.openGUIEnhancementsWindow,
			hidden: extra.openINIConfigWindow,
			quit: opt.openQuitMsgWindow,
			customize: (s) => detail.openCustomizeWindow(pc, s),
			biography: (s) => detail.openBiographyWindow(pc, s),
			kit: (s) => openKitInfoWindow(pc, s),
			export: (s) => detail.openExportWindow(pc, s),
			scripts: detail.openScriptWindow,
			voices: detail.openSoundWindow,
			portrait: openPortraitWindow,
			party: openReformPartyWindow,
			death: DeathWindowEnd,
			worldMap: openTravelMapWindow,
			note: (s) => {
				openJournalWindow(s);
				addUserEntry(s);
			},
			mapNote: (s) => {
				openMapWindow(s);
				return addNoteWindow(s);
			},
			cgStart: step(1, null, pc),
			cgFinish: step(9, null, pc),
			cgGender: step(1, gender, pc),
			cgRace: step(2, race, pc),
			cgClass: step(3, classPage, pc),
			cgMulti: step(3, multiClass, pc),
			cgAlignment: step(4, alignment, pc),
			cgAbilities: step(5, abilities, pc),
			cgProfs: step(6, profs, pc),
			cgName: step(8, namePage, pc),
			cgBiography: step(9, biographyPage, pc),
			cgImport: step(1, importPage, pc),
			cgImportFile: step(1, importFile, pc),
			cgExportFile: step(9, exportFile, pc),
			levelUp: fromRecords(37, pc, 3000000),
			chapter: chapter("CHPTXT1"),
			epilogue: chapter("JAHEIND1"),
		}),
		...rows(thief, {
			cgKit: kits(3),
			cgMageKit: kits(0),
			cgSkills: step(6, skills, thief),
			levelUpSkills: fromRecords(37, thief, 400000),
		}),
		...rows(ranger, {
			cgEnemy: step(6, racialEnemy, ranger),
			dualClass: fromRecords(0, ranger),
			hla: (s) =>
				openHLAWindow(ranger, [{ name: "RANGER", level: 20, newLevel: 21 }], 3, s, () => {}),
		}),
		...rows(cleric, {
			scrollError: (s) => readItemWindow(s, cleric, { ItemResRef: "SCRL1F" }, -1, "SPWI112"),
			priestInfo: (s) => priest.openPriestSpellInfoWindow(s.getSpell("SPPR101"), s),
			priestRemove: priest.openPriestSpellRemoveWindow,
		}),
		...rows(sorcerer, {
			sorcerer: (s) => wizard.toggleSpellWindow(null, s),
			levelUpSpells: fromRecords(37, sorcerer, 1000000),
		}),
		...rows(mage, {
			cgSpells: step(6, spells, mage),
			mageInfo: (s) => wizard.openMageSpellInfoWindow(s.getSpell("SPWI112"), "Known", s),
			contingencies: wizard.openContingenciesWindow,
			sequencer: sequencer(2),
			condition: sequencer(0),
		}),
	];
}
