// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/CharGen6.py — prepare the skills overview.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "../core/Spellbook.js";
import { displayOverview, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { getClassRowName, isMultiClassed } from "./GUICommon.js";
import { nullifyProfs } from "./LUProfsSelection.js";
import { nullifySkills } from "./LUSkillsSelection.js";
import {
	getClassFlag,
	getPriestSpellTable,
	isSorcererKit,
	learnPriestSpells,
	removeKnownSpells,
	setupSpellLevels,
} from "./Spellbook.js";

/** OnLoad (CharGen6.py:16–97). `DisplayOverview` is the module function the port
 * already imports from CharGenCommon (upstream `CharGen6.py` imports it too), never
 * an `svc` member. */
export function openCharGenSkillsOverview(pc, svc) {
	const outcome = resetCharGenSkillPicks(pc, svc);
	if (outcome === null) return null;
	return displayOverview(6, svc);
}

/** CharGen6.py:21–95 — reset the skills/profs/spells and rebuild the arcane and divine
 * slots (the whole OnLoad body before its closing `DisplayOverview ()`). Split out so a
 * host that generates a character without walking the GUI can still run the engine's
 * picks law (`packages/scenarios/src/random-hero.js`) instead of suppressing the overview with a
 * stub (rule 13). */
export function resetCharGenSkillPicks(pc, svc) {
	const tables = getCommonTables();
	if (!pc?.spellbook || !svc?.gameData || !tables?.ClassSkills) {
		Log(
			LogLevel.ERROR,
			"CharGen6",
			"OnLoad requires an actor with a spellbook, game data and class skills",
		);
		return null;
	}
	const className = getClassRowName(pc, -1, tables);
	if (!className) {
		Log(LogLevel.ERROR, "CharGen6", "No class row for class {}", pc.getStat(IE.IE_CLASS));
		return null;
	}
	nullifySkills(svc.gameData, pc);
	nullifyProfs(svc.gameData);
	getGuiDictionary().set("HatedRace", 0);
	removeKnownSpells(pc, IE_SPELL_TYPE_WIZARD, 1, 9, true, 0, svc);
	removeKnownSpells(pc, IE_SPELL_TYPE_PRIEST, 1, 7, true, 0, svc);

	const classSkills = tables.ClassSkills;
	const [classCount, ...classes] = isMultiClassed(pc, 1, tables);
	const components = classes.slice(0, classCount).map((id) => getClassRowName(id, "class", tables));
	const levels = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3];
	const castingLevel = (columns) => {
		const index = components.findIndex((row) =>
			columns.some((column) => classSkills.queryField(row, column) !== "*"),
		);
		return pc.getStat(levels[Math.max(0, index)]);
	};

	// CharGen6.py:32–49 — arcane slots use the first arcane component's level.
	const mage = isSorcererKit(pc, svc) ? "MXSPLDD" : classSkills.queryField(className, "MAGESPELL");
	if (mage !== "*") {
		setupSpellLevels(pc, mage, IE_SPELL_TYPE_WIZARD, castingLevel(["MAGESPELL"]), svc);
	}

	// CharGen6.py:51–89 — combined cleric/druid access uses a zero spell mask.
	const cleric = classSkills.queryField(className, "CLERICSPELL");
	const druid = classSkills.queryField(className, "DRUIDSPELL");
	if (cleric !== "*" || druid !== "*") {
		const priest = cleric === "*" ? getPriestSpellTable(druid, svc) : cleric;
		const mask =
			cleric !== "*" && druid !== "*" ? 0 : getClassFlag(cleric === "*" ? druid : cleric);
		const type = IE_SPELL_TYPE_PRIEST;
		setupSpellLevels(pc, priest, type, castingLevel(["CLERICSPELL", "DRUIDSPELL"]), svc);
		// CharGen6.py:91–95 — learn through the last consecutive base slot level.
		for (let level = 0; level < 8; level++) {
			if (pc.spellbook.getMemorizableSpellsCount(type, level) > 0) continue;
			learnPriestSpells(pc, level, mask, svc);
			break;
		}
	}
	return true;
}

/** The CharGen6 OnLoad entry (CharGen6.py:16–19, :97). */
export function onLoad(svc) {
	const pc = slotActor(svc, "CharGen6");
	if (!pc) return null;
	return openCharGenSkillsOverview(pc, svc);
}
