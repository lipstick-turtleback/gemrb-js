// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: (rule 25; PARTYSTART-1) the party screen of Icewind Dale: Enhanced Edition. The flow is
// iwd/PartyFormation.py's — six slots, each leads to character creation, Done enters the game — in the window this game
// has for it (GUIPARTY.CHU), which opens with the party of IWDPARTY.2DA or HOWPARTY.2DA already in place. Its own text
// says so (40689): "Press on a portrait to see that character's statistics. Feel free to remove a character and create
// your own."

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import { CREVersion } from "../../core/versions.js";
import { setReputation } from "../BGCommon.js";
import { setPlayerStat } from "../CharGenCommon.js";
import { rollStartingGold } from "../CharGenEnd.js";
import { getCommonTables, loadCommonTables } from "../CommonTables.js";
import { getActorClassTitle, getPlayerName } from "../GUICommon.js";
import { getStatOverview } from "../GUIREC.js";
import { partyPortrait } from "../PortraitWindow.js";
import { hasSorcererBook } from "../Spellbook.js";

const PACK = "GUIPARTY";
const SLOTS = 6;
/** GUIPARTY window 0: for each slot a button with the name, a portrait and a line under the name. */
const [NAME, PORTRAIT, CLASS_LINE] = [0, 7, 13];
const [DONE, BACK, TITLE, HELP] = [6, 19, 20, 21];
/** Room between the two columns of a character's page. */
const COLUMN_GAP = 20;
/** Width of the painted frame of GUIRSP10 around a portrait. */
const FRAME_WIDTH = 4;

let partyWindow = null;

/** Whether New Game came by this screen, so that a finished character returns to it. */
export const FORMING = "FormingParty";

/** OnLoad — fill the slots the first time, then show who stands in them. */
export function onLoad(svc) {
	if (!svc.getVar(FORMING)) {
		fillParty(svc);
		svc.setVar(FORMING, 1);
	}
	partyWindow = svc.loadWindow(0, PACK);
	if (!partyWindow) {
		Log(LogLevel.ERROR, "PartyFormation", "{} window 0 is missing", PACK);
		return null;
	}
	partyWindow.getControl(TITLE)?.setText(svc.getString(37867));
	partyWindow.getControl(HELP)?.setText(svc.getString(40689));
	button(partyWindow, BACK, svc.getString(15416), () => leave(svc))?.makeEscape();
	button(partyWindow, DONE, svc.getString(11973), () => enterGame(svc))?.makeDefault();
	updateSlots(svc);
	partyWindow.focus();
	return partyWindow;
}

function button(window, id, text, action) {
	const control = window.getControl(id);
	if (!control) {
		Log(
			LogLevel.ERROR,
			"PartyFormation",
			"{} window {} has no control {}",
			PACK,
			window.windowId,
			id,
		);
		return null;
	}
	if (text !== null) control.setText(text);
	control.setAction(ControlAction.Click, action);
	return control;
}

/** The party the game comes with: a creature for each slot. */
function fillParty(svc) {
	tablesOf(svc);
	const name = svc.getVar("ExpansionGame") ? "howparty" : "iwdparty";
	const table = svc.loadTable(name);
	if (!table) {
		Log(LogLevel.ERROR, "PartyFormation", "the party table {} is missing", name);
		return;
	}
	const rows = Math.min(table.getRowCount(), SLOTS);
	for (let row = 0; row < rows; row++) {
		const ref = table.queryField(row, "CHAR");
		if (svc.createPlayer(ref, (row + 1) | 0x8000, 0, CREVersion.V1_1) < 0) {
			Log(LogLevel.ERROR, "PartyFormation", "{} of {} could not join the party", ref, name);
			continue;
		}
		const pc = svc.getPlayer(row + 1);
		pc.setMCFlag(IE.MC_EXPORTABLE, BitOp.OR);
		// A created character has gold by class (CharGenEnd.py:63–74); those of the table have none, and no weapons either.
		if (!pc.getStat(IE.IE_GOLD)) rollStartingGold(pc, svc);
		pc.refreshEffects?.();
	}
}

function updateSlots(svc) {
	let filled = 0;
	for (let i = 0; i < SLOTS; i++) {
		const slot = i + 1;
		const pc = svc.getPlayer(slot);
		const portrait = button(partyWindow, PORTRAIT + i, null, () =>
			pc ? showCharacter(slot, svc) : createCharacter(slot, svc),
		);
		portrait?.setFlags(ButtonFlags.PICTURE, BitOp.OR);
		const line = partyWindow.getControl(CLASS_LINE + i);
		const name = partyWindow.getControl(NAME + i)?.frame;
		// The lines are wider than the names over them, and one is 4 px higher than the others.
		if (line && name) line.setFrame(new Region(name.x, name.y + name.h + 4, name.w, line.frame.h));
		if (pc) {
			filled++;
			portrait?.setPicture(partyPortrait(pc, insideFrame(portrait.frame), svc));
			button(partyWindow, NAME + i, getPlayerName(pc, 0), () => askToRemove(slot, svc));
			line?.setText(getActorClassTitle(pc, svc.gameData, svc.getString, tablesOf(svc)));
		} else {
			portrait?.setPicture(null);
			button(partyWindow, NAME + i, svc.getString(10264), () => createCharacter(slot, svc));
			line?.setText("");
		}
	}
	partyWindow.getControl(DONE)?.setState(filled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
}

/** The place inside the frame that the button itself draws. */
const insideFrame = ({ w, h }) => ({ w: w - 2 * FRAME_WIDTH, h: h - 2 * FRAME_WIDTH });

const tablesOf = (svc) => getCommonTables() ?? loadCommonTables(svc);

function createCharacter(slot, svc) {
	svc.setVar("Slot", slot);
	closeParty();
	svc.setNextScript("CharGen");
}

/** GUIPARTY window 1: the life story of a character on the left, the statistics on the right. */
function showCharacter(slot, svc) {
	const window = svc.loadWindow(1, PACK);
	if (!window) {
		Log(LogLevel.ERROR, "PartyFormation", "{} window 1 is missing", PACK);
		return;
	}
	const pc = svc.getPlayer(slot);
	window.getControl(0)?.setText(getPlayerName(pc, 0));
	const done = button(window, 1, svc.getString(11973), () => window.close());
	done?.makeDefault();
	done?.makeEscape();
	tablesOf(svc);
	const story = window.getControl(2);
	story?.setMargins({ top: 0, right: COLUMN_GAP, bottom: 0, left: 0 }); // the columns stand 3 px from each other
	story?.setText(svc.getString(pc.StrRefs[74]));
	window.getControl(3)?.setText(getStatOverview(pc, undefined, svc));
	window.displayModal(ModalShadow.Gray);
}

/** The box of START.CHU with two buttons: a name pressed by mistake costs nobody. */
function askToRemove(slot, svc) {
	const window = svc.loadWindow(3, "START");
	if (!window) {
		Log(LogLevel.ERROR, "PartyFormation", "START window 3 is missing");
		return;
	}
	window.getControl(0)?.setText(svc.getString(17518));
	button(window, 1, svc.getString(13957), () => {
		window.close();
		svc.createPlayer("", slot | 0x8000);
		updateSlots(svc);
	})?.makeDefault();
	button(window, 2, svc.getString(13727), () => window.close())?.makeEscape();
	window.displayModal(ModalShadow.Gray);
}

function closeParty() {
	partyWindow?.close();
	partyWindow = null;
}

function leave(svc) {
	closeParty();
	svc.setVar(FORMING, 0);
	for (let slot = 1; slot <= SLOTS; slot++)
		if (svc.getPlayer(slot)) svc.createPlayer("", slot | 0x8000);
	svc.setNextScript("Start2");
}

/** EnterGamePress (iwd/PartyFormation.py:141–145), with what CharGenEnd does for one hero done for each. */
function enterGame(svc) {
	const party = [];
	for (let slot = 1; slot <= SLOTS; slot++) if (svc.getPlayer(slot)) party.push(slot);
	if (!party.length) {
		Log(LogLevel.ERROR, "PartyFormation", "nobody is in the party");
		return;
	}
	// The party's name is that of its leader, who may stand in any slot until the game closes the ranks.
	svc.setVar("Slot", party[0]);
	setReputation(svc);
	svc.game.setReputation(svc.getPlayer(party[0]).getStat(IE.IE_REPUTATION) >>> 0);
	for (const slot of party) setPlayerStat(svc, svc.getPlayer(slot), IE.IE_EA, 2);
	if (svc.getVar("ExpansionGame")) svc.gs.setGlobal("CHAPTER", "GLOBAL", 1); // PartyFormation.py:78
	const members = party.map((slot) => svc.getPlayer(slot));
	closeParty();
	svc.setVar(FORMING, 0);
	svc.hardEndPL?.();
	svc.enterGame();
	// After the first refresh, which readies the spell books (CharGenEnd.py:141–148).
	svc.setTimedEvent(() => {
		for (const pc of members) {
			svc.executeString("EquipWeapon()", pc);
			if (hasSorcererBook(pc)) svc.chargeSpells(pc);
		}
	}, 1);
}
