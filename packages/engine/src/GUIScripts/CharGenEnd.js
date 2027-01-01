// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGenEnd.py
// Purpose: BG2 character-generation finish: stats, abilities, gold, identity, game entry.
// Readiness: partial
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata
//
// GemRB module calls arrive as `svc` seams (see CharGenCommon.js). Those this
// file adds: roll, displayString(strref, color), game,
// fillPlayerInfo(pc, large, small), createString(strref, text), createItem,
// setupQuickItemSlot, setEquippedQuickSlot, gameSetExpansion(n), saveCharacter(pc, name),
// enterGame(), executeString(text, pc), chargeSpells(pc), setTimedEvent(fn, ticks).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { roll } from "../core/Interface.js";
import { IE_INV_ITEM, SLOT } from "../core/Inventory.js";
import { Verbal } from "../core/Scriptable/Actor.js";
import { ACT } from "../core/Scriptable/PCStatStruct.js";
import { CREVersion } from "../core/versions.js";
import { textRef } from "../games/index.js";
import {
	GTV,
	getItemDict,
	getSlots,
	getSlotType,
	PY_BINDINGS,
	tableGetValue,
} from "../plugins/GUIScript/GUIScript.js";
import { setReputation } from "./BGCommon.js";
import { getCharGenWindow, setPlayerStat, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { setGameGUIHidden } from "./CommonWindow.js";
import { hasTOB, isBG2OrEE, isBGEE, isBGT, isBlackPits, isTOB } from "./GameCheck.js";
import {
	addClassAbilities,
	getClassRowName,
	getKitIndex,
	getKitRowName,
	resolveClassAbilities,
} from "./GUICommon.js";
import { defaultBiographyRef } from "./GUIRECCommon.js";
import { setupHP, setupLore, setupSavingThrows, setupThaco } from "./LUCommon.js";
import { hasSorcererBook } from "./Spellbook.js";

/** A missing GemRB binding is a logged refusal (rule 12). */
function call(svc, name, ...args) {
	const fn = svc?.[name];
	if (typeof fn !== "function") {
		Log(LogLevel.ERROR, "CharGenEnd", "GemRB.{} is not available", name);
		return undefined;
	}
	return fn(...args);
}

/** OnLoad (CharGenEnd.py:18–98). Lay on hands, turn undead and the backstab
 * multiplier are set by the core. */
export function onLoad(svc) {
	const myChar = slotActor(svc, "CharGenEnd");
	const tables = getCommonTables();
	if (!myChar || !tables) {
		Log(LogLevel.ERROR, "CharGenEnd", "OnLoad: actor or common tables are missing");
		return null;
	}
	// reputation
	setReputation(svc);

	// don't reset most stats of imported chars
	if (svc.getVar("ImportedChar")) {
		customizeChar(myChar, svc);
		runGame(myChar, svc);
		return myChar;
	}
	const className = getClassRowName(myChar, -1, tables);

	// weapon proficiencies: set the base number of attacks; effects will add the
	// proficiency bonus. 2 means 1 attack, because this is the number of attacks in 2 rounds
	setPlayerStat(svc, myChar, IE.IE_NUMBEROFATTACKS, 2);

	// lore, thac0, hp, and saves
	setPlayerStat(svc, myChar, IE.IE_MAXHITPOINTS, 0);
	setPlayerStat(svc, myChar, IE.IE_HITPOINTS, 0);
	setupSavingThrows(myChar, svc);
	setupThaco(myChar, svc);
	setupLore(myChar, svc);
	setupHP(myChar, svc);

	// apply class/kit abilities
	resolveClassAbilities(myChar, className, svc);

	// alignment based bhaal powers are added in FixInnates later unless we're starting with SoA
	// (port addition: The Black Pits' gladiator is no Bhaalspawn)
	if (svc.getVar("oldgame") === 1 && isBG2OrEE(svc) && !isBlackPits(svc)) {
		const alignmentAbbrev = tables.Aligns.findTableValue("VALUE", myChar.getStat(IE.IE_ALIGNMENT));
		addClassAbilities(myChar, "abstart", 6, 6, alignmentAbbrev, svc);
	}

	rollStartingGold(myChar, svc);

	// bgee added stweapon.2da to disable monks getting the plain staff
	if (isBGEE(svc)) {
		const table = svc.loadTable?.("stweapon") ?? svc.gameData?.loadTable?.("stweapon", true);
		if (table) {
			// 10 is a weapon slot (see slottype.2da row 10)
			const defVal = tableGetValue(table, -1, -1);
			const cell = tableGetValue(table, className, "WEAPON");
			// but it has invalid format ...
			let found = false;
			for (let row = 0; row < table.getRowCount(); row++) {
				if (table.getRowName(row) === className) {
					found = true;
					break;
				}
			}
			if (cell !== "*" && (!found || cell !== defVal)) {
				call(svc, "createItem", myChar, cell, 10, 1, 0, 0);
				// Port deviation (rule 25; BGEE-EQUIP-1): the first weapon button still names the fist, so upstream readies
				// that. EquipWeapon() below comes only after the first auto-save, which then kept the bare hands.
				call(svc, "setupQuickItemSlot", myChar, ACT.WEAPON1, 10);
				call(svc, "setEquippedQuickSlot", myChar, 0);
			}
		}
	}

	// Port addition (CAMPAIGN-1): a campaign for a grown hero has a table of equipment, as Throne of Bhaal.
	if (svc.getCampaign?.()) {
		giveEquipment(myChar, getKitIndex(myChar, tables), svc);
		call(svc, "setupQuickItemSlot", myChar, ACT.WEAPON1, 10);
		call(svc, "setEquippedQuickSlot", myChar, 0);
	}

	setPlayerStat(svc, myChar, IE.IE_EA, 2);
	customizeChar(myChar, svc);
	startUnhurt(myChar, svc);
	runGame(myChar, svc);
	return myChar;
}

/** The starting gold, a roll dictated by the class (CharGenEnd.py:63–74). */
export function rollStartingGold(myChar, svc) {
	const className = getClassRowName(myChar, -1, getCommonTables());
	const goldTable = svc.loadTable?.("strtgold") ?? svc.gameData?.loadTable?.("strtgold", true);
	if (goldTable) {
		let closestClassName = className;
		let multiplier = tableGetValue(goldTable, className, "MULTIPLIER", GTV.INT);
		if (multiplier === 0) {
			// bg2 is missing entries
			if (className === "MONK") closestClassName = "FIGHTER";
			else if (className === "SORCERER") closestClassName = "MAGE";
			multiplier = tableGetValue(goldTable, closestClassName, "MULTIPLIER", GTV.INT);
		}
		const rolls = tableGetValue(goldTable, closestClassName, "ROLLS", GTV.INT);
		const sides = tableGetValue(goldTable, closestClassName, "SIDES", GTV.INT);
		const bonus = tableGetValue(goldTable, closestClassName, "MODIFIER", GTV.INT);
		setPlayerStat(svc, myChar, IE.IE_GOLD, roll(rolls, sides, bonus) * multiplier);
	} else {
		Log(LogLevel.ERROR, "CharGenEnd", "OnLoad: strtgold is missing");
	}
}

/**
 * Port deviation (rule 25; NEWHP-1): the bonus of the constitution goes to the maximum of a new hero only, since
 * RefreshHP takes the first refresh for that of a loaded game (Actor.cpp:3002–3006). So every hero with a constitution
 * above 14 began the story wounded.
 */
function startUnhurt(pc, svc) {
	pc.refreshEffects?.();
	setPlayerStat(svc, pc, IE.IE_HITPOINTS, pc.getStat(IE.IE_MAXHITPOINTS));
}

/** CustomizeChar (CharGenEnd.py:95–111) — name, portraits and biography. */
export function customizeChar(myChar, svc) {
	// save the name and starting xp (can level right away in game) — GemRB.SetPlayerName
	// (GUIScript.cpp:5515–5528)
	myChar.setName(svc.GetToken?.("CHARNAME") ?? "", 0);
	myChar.setMCFlag(IE.MC_EXPORTABLE, BitOp.OR);

	// does all the rest
	const largePortrait = svc.GetToken?.("LargePortrait") ?? null;
	const smallPortrait = svc.GetToken?.("SmallPortrait") ?? null;
	call(svc, "fillPlayerInfo", myChar, largePortrait, smallPortrait);

	// biography
	const bio = svc.GetToken?.("BIO");
	let bioStrRef = defaultBiographyRef(svc, myChar);
	if (bio) {
		bioStrRef = textRef(svc, 62016);
		call(svc, "createString", bioStrRef, bio);
	}
	// GemRB.SetPlayerString (GUIScript.cpp:5570–5590): StrRefs[74]
	myChar.StrRefs[Verbal.Bio] = bioStrRef;
}

/**
 * Port addition: TBPPARTY.2DA is The Black Pits' default party, one creature per slot. The player's
 * own character holds slot 1, so its row is skipped and the rest join at their authored slots.
 */
export function joinBlackPitsParty(svc) {
	const table = svc.loadTable?.("tbpparty") ?? svc.gameData?.loadTable?.("tbpparty", true);
	if (!table) {
		Log(LogLevel.ERROR, "CharGenEnd", "The Black Pits: the tbpparty table is missing");
		return;
	}
	for (let row = 1; row < table.getRowCount(); row++) {
		const ref = table.queryField(row, "CHAR");
		if (!ref || ref === "*") continue;
		if (svc.createPlayer(ref, (row + 1) | 0x8000, 0, CREVersion.V1_1) < 0)
			Log(LogLevel.ERROR, "CharGenEnd", "The Black Pits: {} could not join the party", ref);
	}
}

/** RunGame (CharGenEnd.py:112–148). */
export function runGame(myChar, svc) {
	// will also add the starting inventory for tob
	if (isTOB(svc)) call(svc, "gameSetExpansion", 4);

	const playmode = svc.getVar("PlayMode");
	if (playmode !== null && playmode !== undefined) {
		call(svc, "saveCharacter", myChar, "gembak");
		if (isBlackPits(svc)) joinBlackPitsParty(svc);
		// LETS PLAY!!
		getCharGenWindow()?.close();
		// iwd/PartyFormation.py: a game that begins with a party has more characters to make first.
		if (svc.getVar("FormingParty")) {
			svc.setNextScript("PartyFormation");
			return;
		}
		// avoid briefly showing the GUI before the bg2 intro cutscene starts; BGT/TUTU
		// users starting bg1 through the same code must keep it
		if (isBG2OrEE(svc) && !isBGT(svc, "bg1")) {
			if (svc.game) setGameGUIHidden(svc.game, true);
			else Log(LogLevel.ERROR, "CharGenEnd", "RunGame: no game to hide the GUI of");
		}
		call(svc, "enterGame");
		if (svc.getVar("ImportedChar")) return;

		// delay equip and sorcerer memo (class pcf needs to run first to set up their spellbook)
		const postSetup = () => {
			call(svc, "executeString", "EquipWeapon()", myChar);
			if (hasSorcererBook(myChar) && (isTOB(svc) || isBGEE(svc))) call(svc, "chargeSpells", myChar);
		};
		call(svc, "setTimedEvent", postSetup, 1);
	} else {
		// when export is done, go to start
		svc.SetToken?.("NextScript", hasTOB(svc) ? "Start2" : "Start");
		svc.setNextScript("ExportFile"); // export
	}
}

const TOB_EQUIPMENT_SLOTS = [
	SLOT.ARMOUR,
	SLOT.SHIELD,
	SLOT.HELM,
	-1,
	SLOT.RING,
	SLOT.RING,
	SLOT.CLOAK,
	SLOT.BOOT,
	SLOT.AMULET,
	SLOT.GLOVE,
	SLOT.BELT,
	SLOT.QUIVER,
	SLOT.QUIVER,
	SLOT.QUIVER,
	SLOT.ITEM,
	SLOT.ITEM,
	SLOT.ITEM,
	SLOT.WEAPON,
	SLOT.WEAPON,
	SLOT.WEAPON,
];

/** GiveEquipment (CharGenEnd.py:149–229), called for a new ToB protagonist. */
export function giveEquipment(pc, kitIndex, svc) {
	const { gameData } = svc;
	const table = gameData.loadTable("25stweap");
	if (!table) {
		Log(LogLevel.ERROR, "CharGenEnd", "GiveEquipment: no 25stweap table");
		return;
	}
	const name = getKitRowName(pc, true, kitIndex);
	const column = name === "SORCERER" ? "MAGE" : name;
	const state = { exclusion: 0 };
	for (let row = 0; row < table.getRowCount(); row++) {
		const cell = table.queryField(row, column);
		if (cell === "*") continue;
		const type = TOB_EQUIPMENT_SLOTS[row];
		if (type === undefined) {
			Log(LogLevel.ERROR, "CharGenEnd", "GiveEquipment: no slot type for row {}", row);
			continue;
		}
		giveStartingItem(pc, type, cell, svc, state);
	}
}

/**
 * One GiveEquipment row (CharGenEnd.py:170–227): the free slots of `type` (SLOT_*,
 * or -1 for the inventory), the item's usability per slot, then CreateItem and the
 * identified flag. `cell` is a 25stweap value ("RESREF" or "RESREF,stack"); `state`
 * carries the running exclusion mask across rows. Split out so other starting-gear
 * callers place items by the same law.
 */
export function giveStartingItem(pc, type, cell, svc, state = { exclusion: 0 }) {
	const { gs, gameData } = svc;
	const inventorySlots = () => getSlots(gs, pc, -1, -1);
	const inventory = pc.inventory;
	const slotTable = gs.getGame().slotTable;
	let choices = getSlots(gs, pc, type, -1);
	if (type === SLOT.WEAPON) {
		// Exclude the offhand (CharGenEnd.py:182–184). Port deviation (rule 25; STARTWEAP-1):
		// - by its slot, not as the first free one, which with a shield worn is a weapon slot;
		// - a class with two weapon slots (numwslot.2da) got its third weapon in a slot the
		//   inventory does not show (GetSlotType gives it no ResRef, GUIScript.cpp:5705–5708),
		//   out of the player's reach. Such a slot is no choice either.
		const offhand = inventory.getShieldSlot();
		choices = choices.filter(
			(slot) => slotTable.querySlot(slot) !== offhand && getSlotType(gs, slot, pc).ResRef !== "",
		);
	}
	if (!choices.length) choices = inventorySlots();
	const [resref, stack = "0"] = cell.split(",");
	const ref = resref === "LEATH14" ? "LEAT14" : resref;
	if (inventory.findItem(ref, IE_INV_ITEM.UNDROPPABLE) !== -1) return false;
	const item = getItemDict(gs, ref); // CharGenEnd.py:208 GemRB.GetItem
	if (!item) {
		Log(
			LogLevel.ERROR,
			"CharGenEnd",
			"GiveEquipment: 25stweap references unavailable item {}",
			ref,
		);
		return false;
	}
	// GemRB tries each matching slot through item usability. The final slot
	// is kept as fallback when no candidate passes (CharGenEnd.py:205–224).
	const conflicts = state.exclusion & item.Exclusion;
	let target = conflicts ? inventorySlots()[0] : choices.at(-1);
	if (!conflicts) {
		target =
			choices.find((slot) =>
				// CharGenEnd.py:219 — GemRB.CanUseItemType(SlotType, item_resref, MyChar)
				PY_BINDINGS.CanUseItemType(gs, getSlotType(gs, slot, pc).Type, ref, pc),
			) ?? target;
	}
	if (target === undefined) {
		Log(LogLevel.WARNING, "CharGenEnd", "GiveEquipment: no free slot for {}", ref);
		return false;
	}
	svc.createItem(pc, ref, target, Number(stack), 0, 0);
	inventory.changeItemFlag(slotTable.querySlot(target), IE_INV_ITEM.IDENTIFIED, BitOp.OR);
	state.exclusion |= item.Exclusion;
	return true;
}
