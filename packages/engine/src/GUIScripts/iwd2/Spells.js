// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Spells.py — the spell step of the IWD2 level-up (GUISPL2 in chargen,
// window 60 of GUIREC on a level-up). It is a dispatcher, not a window: it nullifies the previous
// picks, hands the class its books through `IDLUCommon.LearnAnySpells`, and either opens the picker
// (`LUSpellSelection`, for classes that pick spells) or moves straight on.
//
// — verified, unit-tested (r1993-iwd2-spells.test.js).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { IE_IWD2_SPELL_DOMAIN } from "../../core/Spellbook.js";
import { actorOf, GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { getClassRowName } from "../GUICommon.js";
import { needsOnlyMemoStep, openSpellsWindow } from "../LUSpellSelection.js";
import { isSorcererBook, removeKnownSpells, unsetupSpellLevels } from "../Spellbook.js";
import { finishLevelUp } from "./GUIREC.js";
import { LEVELS, learnAnySpells } from "./IDLUCommon.js";

/** OnLoad (Spells.py:16–17) — the chargen hook. */
export function onLoad(svc) {
	setupSpellsWindow(svc, 1);
}

/**
 * SetupSpellsWindow (Spells.py:19–63) — the spell step in both modes.
 *
 * Chargen first clears what the charbase left behind: the memorisable domain slots (`:35–37`) and
 * every known spell of every book the class uses (`:40–45`), then re-learns through
 * `LearnAnySpells`. A class whose `MAGESPELL` is `"*"`, or a non-sorcerer book on a level-up, has
 * nothing to pick: chargen advances to `CharGen7` and a level-up runs `FinishLevelUp` directly
 * (`:53–57`). The effective caster level is the *existing* class level, not the actor's total, so a
 * paladin→sorcerer level-up does not treat the new book as already advanced (`:59–63`).
 */
export function setupSpellsWindow(svc, chargen = 0) {
	let myChar;
	let className;
	let level;
	let levelDiff;
	let kitValue;
	let classIndex = -1;
	const tables = getCommonTables();
	if (chargen) {
		myChar = svc.GetVar("Slot"); // :21 — a global id
		const cls = svc.GetPlayerStat(myChar, IE.IE_CLASS); // :22
		className = getClassRowName(cls, "class", tables); // :23
		level = 0; // :24
		levelDiff = 1; // :25
		kitValue = svc.GetPlayerStat(myChar, IE.IE_KIT); // :26
	} else {
		myChar = svc.GameGetSelectedPCSingle?.() ?? null; // :28
		classIndex = svc.GetVar("LUClass") || 0; // :29
		className = getClassRowName(classIndex, "index", tables); // :30
		levelDiff = svc.GetVar("LevelDiff") || 0; // :31
		level = svc.GetPlayerStat(myChar, IE.IE_CLASSLEVELSUM); // :32
		// :33–34 — "only used for detecting specialists": the kit's *id*, not the kit row
		kitValue = svc.GetVar("LUKit") || 0;
	}
	if (!className) {
		Log(
			LogLevel.ERROR,
			"iwd2/Spells",
			"SetupSpellsWindow: no class row for {}",
			chargen ? "slot" : classIndex,
		);
		return null;
	}

	const spellTableName = tableGetValue(tables?.ClassSkills, className, "MAGESPELL", GTV.STR); // :36
	// the ported Spellbook/IDLUCommon seams take the actor where the Python passed the global id
	const actor = actorOf(svc, myChar);
	if (!actor) {
		Log(LogLevel.ERROR, "iwd2/Spells", "SetupSpellsWindow: no actor for {}", myChar);
		return null;
	}

	// :36–38 — charbase reserves domain slots, so nuke them
	if (chargen) unsetupSpellLevels(actor, "MXSPLCLR", IE_IWD2_SPELL_DOMAIN, 1, svc);

	// :40–49 — nullify any previous spells, then learn this class's books
	if (chargen) {
		const classSkills = tables?.ClassSkills;
		for (let row = 0; row < (classSkills?.getRowCount?.() ?? 0); row++) {
			const rowName = classSkills.getRowName(row); // :44
			// :45 — upstream compares the *text* against "*" and only then uses it as a book type,
			// so a row without a spellbook is skipped instead of being read as book 0.
			const spellBookTypeText = tableGetValue(classSkills, rowName, "SPLTYPE", GTV.STR);
			if (spellBookTypeText !== "*") {
				removeKnownSpells(
					actor,
					tableGetValue(classSkills, rowName, "SPLTYPE", GTV.INT),
					1,
					9,
					0,
					0,
					svc,
				); // :46–47
			}
		}
		removeKnownSpells(actor, IE_IWD2_SPELL_DOMAIN, 1, 9, 0, 0, svc); // :48
	}
	learnAnySpells(svc, actor, className, chargen); // :49

	// :50–53 — a class without a spell table, or a non-sorcerer book on a level-up, has no picks
	const bookType = tableGetValue(tables?.ClassSkills, className, "BOOKTYPE", GTV.INT); // :52
	const canLearn = chargen || isSorcererBook(bookType);
	const spellBookType = tableGetValue(tables?.ClassSkills, className, "SPLTYPE", GTV.INT); // :62
	// clerics and druids learn nothing, but prepare their spells on the same page (PRIESTPREP-1)
	const prepares = needsOnlyMemoStep(svc, spellBookType, chargen);
	if ((spellTableName === "*" && !prepares) || !canLearn) {
		if (chargen)
			svc.SetNextScript("CharGen7"); // :53
		else finishLevelUp(svc); // :53–53
		return null;
	}

	// :55–63 — pass the effective caster level: the level this book already had
	let passedLevel = level;
	if (!chargen) {
		if (classIndex < 0 || !LEVELS[classIndex]) {
			Log(
				LogLevel.ERROR,
				"iwd2/Spells",
				"SetupSpellsWindow: no level stat for class {}",
				classIndex,
			);
			return null;
		}
		passedLevel = svc.GetPlayerStat(myChar, LEVELS[classIndex]); // :59 — the global id, as upstream
	}

	// :63 — OpenSpellsWindow (actor, table, level, diff, kit, chargen, recommend, booktype)
	return openSpellsWindow(
		actor,
		spellTableName,
		passedLevel + levelDiff,
		levelDiff,
		kitValue,
		svc,
		{ chargen: Boolean(chargen), recommend: true, bookType: spellBookType },
	);
}
