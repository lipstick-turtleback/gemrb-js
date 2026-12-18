// SPDX-License-Identifier: GPL-2.0-or-later
// Additional BG2:EE openers for tools/chu-live.mjs. Use the same GUI script
// entry points as the runtime. Only the test inputs and host effects live here.

import { ControlAction } from "../packages/engine/src/core/GUI/Control.js";
import { onLoad as colors } from "../packages/engine/src/GUIScripts/GUICG13.js";
import { onLoad as voice } from "../packages/engine/src/GUIScripts/GUICG19.js";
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
import { openKitInfoWindow } from "../packages/engine/src/GUIScripts/GUIREC.js";
import * as detail from "../packages/engine/src/GUIScripts/GUIRECCommon.js";
import { openSaveWindow } from "../packages/engine/src/GUIScripts/GUISAVE.js";
import { DeathWindowEnd } from "../packages/engine/src/GUIScripts/GUIWORLD.js";
import { readItemWindow } from "../packages/engine/src/GUIScripts/InventoryCommon.js";
import { openPaperDollWindow } from "../packages/engine/src/GUIScripts/PaperDoll.js";
import { openReformPartyWindow } from "../packages/engine/src/GUIScripts/PartyReform.js";
import { runStartEE, onLoad as start } from "../packages/engine/src/GUIScripts/Start.js";
import { onLoad as menu } from "../packages/engine/src/GUIScripts/Start2.js";
import { onLoad as startOptions } from "../packages/engine/src/GUIScripts/StartOpt.js";
import { startTextScreen } from "../packages/engine/src/GUIScripts/TextScreen.js";

export function extendedPanels(pc, mage, cleric, sorcerer, select) {
	const press = (win, id) => {
		const button = win.getControl(id);
		if (!button) throw new Error(`Missing setup button ${win.windowId}/${id}`);
		button.performAction(ControlAction.Click);
	};
	const chargen = (open) => (svc) => {
		svc.setVar("Slot", pc.InParty);
		return open(svc);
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
			chapter: chapter("CHPTXT1"),
			epilogue: chapter("JAHEIND1"),
		}),
		...rows(cleric, {
			scrollError: (s) => readItemWindow(s, cleric, { ItemResRef: "SCRL1F" }, -1, "SPWI112"),
			priestInfo: (s) => priest.openPriestSpellInfoWindow(s.getSpell("SPPR101"), s),
			priestRemove: priest.openPriestSpellRemoveWindow,
		}),
		...rows(sorcerer, { sorcerer: (s) => wizard.openSorcererWindow(null, s) }),
		...rows(mage, {
			mageInfo: (s) => wizard.openMageSpellInfoWindow(s.getSpell("SPWI112"), "Known", s),
			contingencies: wizard.openContingenciesWindow,
			sequencer: sequencer(2),
			condition: sequencer(0),
		}),
	];
}
