// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/Game.py — BG2 campaign entry and expansion.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ProtagonistMode, SELECT_REPLACE } from "../core/Game.js";
import { IE_INV_ITEM } from "../core/Inventory.js";
import { SCR } from "../core/Scriptable/Scriptable.js";
import { IE_SPELL_TYPE_INNATE, LS_MEMO } from "../core/Spellbook.js";
import { gameProfile } from "../games/index.js";
import { getSlots, removeSpell } from "../plugins/GUIScript/GUIScript.js";
import { giveEquipment } from "./CharGenEnd.js";
import { getCommonTables } from "./CommonTables.js";
import {
	blackPitsStartArea,
	hasTOB,
	inBlackPits,
	isBG2OrEE,
	isBGEE,
	isBGT,
	maxPartySize,
} from "./GameCheck.js";
import {
	addClassAbilities,
	getClassRowName,
	getKitIndex,
	isDualClassedDetailed,
	isDualSwap,
	setSaveDir,
} from "./GUICommon.js";
import { getNextLevelExp } from "./LUCommon.js";
import { onLoad as onLoadMessageWindow } from "./MessageWindow.js";
import { hasSpell, learnSpellCopies } from "./Spellbook.js";

const DREAM_GLOBALS = [
	"INTOB",
	"HADELLESIMEDREAM1",
	"HADELLESIMEDREAM2",
	"HADIMOENDREAM1",
	"HADSLAYERDREAM",
	"HADJONDREAM1",
	"HADJONDREAM2",
];

const INNATES = [
	["SPIN101", "SPIN200"],
	["SPIN102", "SPIN201"],
	["SPIN104", "SPIN202"],
	["SPIN105", "SPIN203"],
];

/** EnterGame (Game.py:20–24) — party size, protagonist mode, then MessageWindow.OnLoad. */
export function enterGame(svc) {
	const profile = gameProfile(svc);
	// iwd/Game.py:13–19 (IWD:EE): protagonist mode 2 (Team — the game ends when the whole
	// party falls, not the hero alone), SetSaveDir before the message window, GamePause(0, 0).
	// The profile carries this as data; the shared code never asks for the game by name.
	if (profile.protagonistMode === "team") {
		svc.game.setPartySize(maxPartySize(svc));
		svc.game.setProtagonistMode(ProtagonistMode.Team);
		if (profile.enterGameSaveDir) setSaveDir(svc);
		if (profile.openingGlobals) setOpeningGlobals(profile.openingGlobals, svc);
		onLoadMessageWindow(svc);
		if (profile.enterGameUnpause) svc.gamePause?.(0, 0);
		return;
	}
	// BG:EE runs this bg2 script too (GUI_SCRIPT_GAME_DIR bgee → bg2); upstream has no guard.
	// The port refused BG:EE, so it entered the game with no message window (CHU-78). The
	// remaining refusal covers bg1/iwd/demo, whose own Game.py is not ported.
	if (!isBG2OrEE(svc) && !isBGEE(svc)) {
		Log(LogLevel.WARNING, "Game", "EnterGame: no Game module ported for {}", svc.gameType);
		return;
	}
	svc.game.setPartySize(maxPartySize(svc));
	// Port deviation (owner directive 2026-12-23, The Black Pits): Game.py:22 always sets 1 (the hero's
	// death ends the game). This campaign ends when the whole party is down: OHBDEF01.BCS tests all six
	// members and calls GameOver(103098), "The party has been killed." So it takes IWD's team rule
	// (iwd/Game.py:16), except in its opening area, whose brawl is meant to be lost: OH8000.BCS waits
	// for all six to fall and then has them carried off.
	const blackPits = inBlackPits(svc);
	svc.game.setProtagonistMode(blackPits ? ProtagonistMode.Team : ProtagonistMode.Yes);
	svc.game.scriptedDefeatArea = blackPits ? blackPitsStartArea(svc) : "";
	// Game.py:24 — the message pane must exist before the first MainLoop tick. The port's
	// OnLoad loads GUIW window 12 through the facade, or binds the pane the host mounted
	// (w9-GUISC-10; the CHU-GUI milestone still owns window construction there).
	onLoadMessageWindow(svc);
}

/**
 * iwd/PartyFormation.py:72–75 (EXPDOOR-1): variables the scripts of the game read and only the engine sets. Port
 * deviation: upstream sets them for a new party; here every game that is entered gets those it still lacks, so that
 * a save made without them is not shut out of the expansion.
 */
function setOpeningGlobals(rows, svc) {
	for (const { name, unless = name } of rows) {
		if (!svc.game.getGlobal(name, 0) && !svc.game.getGlobal(unless, 0))
			svc.gs.setGlobal(name, "GLOBAL", 1);
	}
}

/** FixInnates (Game.py:107–128). */
function fixInnates(pc, svc, tables) {
	const type = IE_SPELL_TYPE_INNATE;
	if (hasSpell(pc, type, 1, "SPIN822") === -1) pc.learnSpell("SPIN822", LS_MEMO);
	const align = tables?.Aligns?.findTableValue("VALUE", pc.getStat(IE.IE_ALIGNMENT)) ?? -1;
	addClassAbilities(pc, "abstart", 6, 6, align, svc);
	for (const [oldRef, newRef] of INNATES) {
		if (removeSpell(svc.gs, pc, oldRef)) learnSpellCopies(pc, newRef, type, 3, 2, LS_MEMO);
	}
}

/** FixProtagonist (Game.py:50–103). Familiar upgrades occur through the effect. */
function fixProtagonist(pc, svc, tables) {
	const imported = svc.getVar("ImportedChar");
	if (!(svc.getVar("oldgame") || imported)) {
		giveEquipment(pc, getKitIndex(pc, tables), svc);
		fixInnates(pc, svc, tables);
		return;
	}
	const cls = getClassRowName(pc, -1, tables);
	const dual = isDualClassedDetailed(pc, true, tables);
	let xp = pc.getStat(IE.IE_XP);
	let minimum = tables?.ClassSkills?.queryFieldSigned(cls, "STARTXP2");
	if (minimum === undefined) {
		Log(LogLevel.ERROR, "Game", "FixProtagonist: class skills table is unavailable");
		minimum = 0;
	}
	if (dual[0] > 0) {
		const oldLevel = pc.getStat(isDualSwap(pc) ? IE.IE_LEVEL2 : IE.IE_LEVEL);
		xp += getNextLevelExp(oldLevel, dual[1], tables);
	}
	const slots = getSlots(svc.gs, pc, -1, -1);
	const grant = (ref, row) => {
		if (row === undefined) {
			// GemRB's script indexes the slot tuple directly. A full inventory
			// uses CreateItem's ground fallback to avoid losing the reward.
			Log(LogLevel.WARNING, "Game", "FixProtagonist: no free inventory slot for {}", ref);
			svc.createItem(pc, ref);
			return;
		}
		svc.createItem(pc, ref, row, 1, 0, 0);
		pc.inventory.changeItemFlag(
			svc.game.slotTable.querySlot(row),
			IE_INV_ITEM.IDENTIFIED,
			BitOp.OR,
		);
	};
	grant("AMUL27", slots[0]);
	if (xp <= minimum) {
		svc.setPlayerStat(pc, IE.IE_XP, minimum);
		svc.game.locals.set("XPGIVEN", minimum - xp);
		grant(imported ? "BAG19A" : "BAG19", slots[1]);
	}
	fixInnates(pc, svc, tables);
}

/** GameExpansion (Game.py:128–184), dispatched by Interface's EF_EXPANSION. */
export function gameExpansion(svc) {
	const profile = gameProfile(svc);
	// Game.py:129–130 — BG:EE has nothing to upgrade.
	if (isBGEE(svc)) return;
	// iwd/Game.py:22–25 — IWD:EE upgrades straight to 3 (no ToB chain), as IWD2 does.
	if (profile.expansionLevel !== undefined) {
		svc.gameSetExpansion(profile.expansionLevel);
		return;
	}
	if (!isBG2OrEE(svc)) {
		Log(LogLevel.WARNING, "Game", "GameExpansion: no Game module ported for {}", svc.gameType);
		return;
	}
	const { game, gameData } = svc;
	const version = game.expansion;
	if (version < 3) game.setReputation(100);
	if (!hasTOB(svc)) return;
	if (version < 5 && (svc.getVar("PlayMode") === 0 || isBGT(svc, "soa")) && svc.getVar("oldgame")) {
		if (svc.gameSetExpansion(4)) svc.addNewArea("xnewarea");
		return;
	}
	if (!svc.gameSetExpansion(5)) return;

	svc.setMasterScript("BALDUR25", "WORLDM25");
	for (const key of DREAM_GLOBALS) game.locals.set(key, 1);
	const dialogs = gameData.loadTable("pdialog");
	if (!dialogs) Log(LogLevel.ERROR, "Game", "GameExpansion: pdialog is unavailable");
	const tables = getCommonTables();
	for (let slot = game.pcs.length; slot > 0; slot--) {
		const pc = game.findPC(slot);
		if (!pc) {
			Log(LogLevel.ERROR, "Game", "GameExpansion: missing party slot {}", slot);
			continue;
		}
		const name = pc.getScriptName().toUpperCase();
		if (name === "NONE") {
			fixProtagonist(pc, svc, tables);
			game.selectActor(pc, true, SELECT_REPLACE);
			continue;
		}
		if (dialogs) {
			pc.setScript(dialogs.queryField(name, "25OVERRIDE_SCRIPT_FILE"), SCR.OVERRIDE);
			pc.setDialog(dialogs.queryField(name, "25JOIN_DIALOG_FILE"));
		}
		switch (name) {
			case "YOSHIMO":
			case "IMOEN":
				svc.displayString(name === "YOSHIMO" ? 72046 : 72047, new Color(245, 245, 150, 255));
				// ExecuteString runs multiple commands in reverse order.
				svc.executeString('ApplySpellRES("destself",myself)', pc);
				svc.executeString("GivePartyAllEquipment()", pc);
				break;
			case "EDWIN":
				svc.ApplySpell(pc, "SPIN661"); // bg2/Game.py:40 — GemRB.ApplySpell (idx, resref)
				break;
			case "ANOMEN":
				if (pc.getStat(IE.IE_ALIGNMENT) === 0x12) svc.ApplySpell(pc, "SPIN678"); // :46
				break;
		}
	}
}
