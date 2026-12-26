// Dual-classing a character (GUICommon.CanDualClass + DualClass.DCMainDonePress numeric core): the eligibility
// rules (race, alignment, ability minimums, level) and the class switch — old class deactivated and its abilities
// removed, the combined class row chosen, levels moved into the dual layout, XP reset, THAC0/saves reset to the new
// class's level 1 and new class abilities granted. The caller supplies the selection and equipment callbacks.
// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUICommon.py (CanDualClass) + GUIScripts/DualClass.py
// (DCMainDonePress) — the dual-class eligibility rules and the class switch.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { raceRowName, resolveClassAbilities } from "./CharGen.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "./Spellbook.js";

const LEVEL_STATS = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3];

const statOf = (col) => IE[`IE_${col.slice(4)}`]; // "MIN_STR"-style column → IE_STR

/**
 * CanDualClass (GUICommon.py:545–642).
 * @returns {{can: boolean, choices?: string[], reason?: string}} choices = the class names it may switch to
 */
export function canDualClass(actor, gameData, tables) {
	const raceName = raceRowName(gameData, actor.getBase(IE.IE_RACE));
	const raceData = gameData.loadTable("racedata", true);
	if (!raceName || raceData?.queryField(raceName, "CANDUAL") !== "1")
		return { can: false, reason: "race" };
	if (actor.isDualClassed?.()) return { can: false, reason: "already-dual" };
	const row = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	if (!row || row.includes("_")) return { can: false, reason: "not-single-class" };
	// GUICommon.py:560–565 — the dualclas row is looked up by the KIT title first
	// (GetKitRowName), falling back to the base class name when a kit is set.
	const kitList = gameData.loadTable("kitlist", true);
	const kit = actor.getStat(IE.IE_KIT) >>> 0;
	let kitIndex = (kit & 0xc000) === 0x4000 ? kit & 0xfff : 0;
	if (kitIndex === 0 && kit !== 0x4000 && kitList) {
		// the barbarian kit id clashes with the no-kit value (GUICommon.py:160)
		kitIndex = Math.max(0, kitList.findTableValue("UNUSABLE", kit) ?? -1);
	}
	const classTitle =
		kitIndex > 0 && kitList
			? (kitList.queryField(kitList.getRowName(kitIndex), "ROWNAME") ?? row)
			: row;
	const dual = gameData.loadTable("dualclas", true);
	let r = dual?.getRowIndex(classTitle) ?? -1;
	if (r < 0 && kitIndex > 0) r = dual?.getRowIndex(row) ?? -1; // wildmage-style fallback
	if (r < 0) return { can: false, reason: "starting-class" };
	const matches = [];
	let sum = 0; // GUICommon.py:574–581 — Sum of the whole row, not just the 1s
	for (let c = 0; c < dual.getColumnCount(); c++) {
		const value = dual.queryFieldSigned(r, c);
		sum += value;
		if (value === 1) matches.push(dual.getColumnName(c));
	}
	if (sum === 0) return { can: false, reason: "no-choices" }; // GUICommon.py:583–586
	// GUICommon.py:589–591 — the only choice being the base class is a refusal only for an
	// UNKITTED character: a kit's dual may legitimately target its own base class, so the
	// `KitIndex == 0` conjunct belongs to the test (r1648 W10-ITEM-4).
	if (sum === 1 && matches.includes(row) && kitIndex === 0)
		return { can: false, reason: "same-class" };
	// alignment must be allowed by at least one candidate class
	const aligns = gameData.loadTable("aligns", true);
	const alignTable = gameData.loadTable("alignmnt", true);
	const alignment = actor.getStat(IE.IE_ALIGNMENT);
	const ar = aligns ? findAlignRow(aligns, alignment) : -1;
	const colName = ar >= 0 ? aligns.queryField(ar, 4) : ""; // e.g. "N_N" — a column of alignmnt.2da
	if (!colName || colName === "-1") return { can: false, reason: "alignment" };
	const allowed = matches.filter((m) => alignTable?.queryFieldSigned(m, colName) > 0);
	if (!allowed.length) return { can: false, reason: "alignment" };
	// current class' minimums, then at least one candidate's minimums
	// GUICommon.py:604–608/616–622 — `GemRB.GetPlayerStat(actor, stat, 1)`, and the Base
	// argument is inverted at the binding (GUIScript.cpp:6132
	// `GetCreatureStat(actor, StatID, !BaseStat)`), so the minimums are compared against
	// the BASE stat: an equipped/effect-boosted or drained ability must not change
	// dual-class eligibility (r1648 W10-ITEM-3). The abdcscrq/abdcdsrq rows are the kit
	// title with the base-class fallback, same as the dualclas row above.
	const meets = (table, name) => {
		const i = table?.getRowIndex(name) ?? -1;
		if (i < 0) return true;
		for (let s = 0; s < 6; s++)
			if (actor.getBase(statOf(table.getColumnName(s))) < table.queryFieldSigned(i, s))
				return false;
		return true;
	};
	const currentStats = gameData.loadTable("abdcscrq", true);
	let curRow = currentStats?.getRowIndex(classTitle) ?? -1;
	if (curRow < 0 && kitIndex > 0) curRow = currentStats?.getRowIndex(row) ?? -1;
	if (!meets(currentStats, curRow >= 0 ? currentStats.getRowName(curRow) : row))
		return { can: false, reason: "current-stats" };
	const target = gameData.loadTable("abdcdsrq", true);
	const choices = allowed.filter((m) => meets(target, m));
	if (!choices.length) return { can: false, reason: "new-stats" };
	// GUICommon.py:635 — "must be at least level 2": the gate is == 1 (base stat)
	// GUICommon.py:638–641 — "must be at least level 2": `GemRB.GetPlayerStat(actor,
	// IE_LEVEL)` with NO base flag is the MODIFIED stat (GUIScript.cpp:6127–6132), not
	// the base one. r1687 W10-ITEM-11: the port read the base level.
	if (actor.getStat(IE.IE_LEVEL) === 1) return { can: false, reason: "level-1" };
	return { can: true, choices };
}

/** Aligns.FindValue(3, alignment): the row whose column 3 equals the alignment stat. */
function findAlignRow(aligns, alignment) {
	for (let i = 0; i < aligns.getRowCount(); i++)
		if (Number(aligns.queryField(i, 3)) === alignment) return i;
	return -1;
}

/**
 * The old class's casting, removed (DualClass.py:167–172): every memorizable wizard count
 * zeroed unless the new class brought its own mage spells, then
 * `Spellbook.RemoveKnownSpells(pc, IE_SPELL_TYPE_PRIEST, 1, 7, 1)` — priest spells forgotten
 * and their slots zeroed, levels 1–7.
 *
 * r1689 W10-ITEM-7: this law lived only in the window flow, so a core-only caller produced a
 * dual-classed character that still cast its old class's spells.
 */
function removeOldClassCasting(actor, { newMageSpells = false } = {}) {
	const book = actor.spellbook;
	if (!book) {
		Log(
			LogLevel.ERROR,
			"DualClass",
			"cannot remove the old class's casting: the actor has no spellbook",
		);
		return;
	}
	if (!newMageSpells) {
		for (let level = 0; level < 9; level++)
			book.setMemorizableSpellsCount(0, IE_SPELL_TYPE_WIZARD, level);
	}
	// Spellbook.RemoveKnownSpells(pc, IE_SPELL_TYPE_PRIEST, 1, 7, 1): first/last are 1-based
	for (let level = 0; level < 7; level++) {
		for (
			let index = book.getKnownSpellsCount(IE_SPELL_TYPE_PRIEST, level) - 1;
			index >= 0;
			index--
		) {
			book.removeKnownSpell(book.getKnownSpell(IE_SPELL_TYPE_PRIEST, level, index));
		}
		book.setMemorizableSpellsCount(0, IE_SPELL_TYPE_PRIEST, level);
	}
}

/**
 * DCMainDonePress's numeric core.
 * @param {object} [opts]
 * @param {Function} [opts.saveProfs] save selected ranks after validation
 * @param {Function} [opts.grantSpells] grant casting before the class write
 * @param {Function} [opts.saveSkills] commit the new skills after casting
 * @param {Function} [opts.dumpItems] move unusable equipment after the switch
 * @param {boolean} [opts.newMageSpells] the dual flow's "new class casts mage spells" pick
 *   (DualClass.py `NewMageSpells`) — false strips the old wizard slots
 * @returns {{ok: boolean, reason?: string, classRow?: string}}
 */
export function dualClass(actor, gameData, tables, newClassName, opts = {}) {
	const check = canDualClass(actor, gameData, tables);
	if (!check.can) return { ok: false, reason: check.reason };
	if (!check.choices.includes(newClassName)) return { ok: false, reason: "bad-choice" };
	const oldName = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	const classes = gameData.loadTable("classes", true);
	const oldClassId = actor.getStat(IE.IE_CLASS);
	const newClassId = tables.className2ID[newClassName];
	const oldLevel = actor.getBase(IE.IE_LEVEL);
	// the combined class row: the multiclass row whose MULTI mask is exactly {old, new}
	const mask = (1 << (newClassId - 1)) | (1 << (oldClassId - 1));
	let comboRow = null;
	for (let i = 0; i < classes.getRowCount(); i++)
		if (classes.queryFieldUnsigned(i, classes.getColumnIndex("MULTI")) === mask)
			comboRow = classes.getRowName(i);
	const comboId = comboRow && tables.className2ID[comboRow];
	if (!comboId) return { ok: false, reason: "no-combo" };
	// DualClass.py:156–157 — save ranks before removing the old abilities.
	opts.saveProfs?.(actor);
	// remove the old class abilities
	actor.applyKit(true);
	// DualClass.py:167–172 — and the old class's casting (r1689 W10-ITEM-7)
	removeOldClassCasting(actor, opts);
	// DualClass.py:180–185 — apply the NEW class's abilities: up to 10/'ap'/'GA_' rows of
	// `ClassSkills[ClassName].ABILITIES` (clskills.2da), column 0 only (AddClassAbilities'
	// default level = levelDiff = 1, GUICommon.py:159–185). Nothing else grants them: the
	// PCF that fires on the class write applies the multiclass combo row's CLAB, not this
	// class's (r1648 W10-ITEM-5). The core twin is CharGen.resolveClassAbilities (core/ may
	// not import GUIScripts/, so GUICommon.AddClassAbilities cannot be called here).
	resolveClassAbilities(actor, gameData, tables, [{ name: newClassName, level: 1, diff: 1 }]);
	// DualClass.py:178–182 — after old casting is cleared, before the class write.
	opts.grantSpells?.(actor, newClassName);
	opts.saveSkills?.(actor); // DualClass.py:184–185
	// mark the dual class, then move the levels into the dual layout (order matters, see DCMainDonePress)
	const was = classes.queryFieldSigned(oldName, "MC_WAS_ID");
	actor.setBase(IE.IE_MC_FLAGS, actor.getBase(IE.IE_MC_FLAGS) | was);
	const names = comboRow.split("_");
	const newIdx = names.indexOf(newClassName);
	const oldIdx = 1 - newIdx;
	// DualClass.py:187–223: stage the old and new levels without PCFs before the class write.
	// Let the final new level invoke ApplyKit so the new abilities are granted once.
	actor.setBaseNoPCF(LEVEL_STATS[newIdx], 0);
	if (oldIdx === 1) actor.setBaseNoPCF(IE.IE_LEVEL2, oldLevel - 1);
	actor.setBase(IE.IE_CLASS, comboId);
	if (oldIdx === 1) actor.setBaseNoPCF(IE.IE_LEVEL2, oldLevel);
	actor.setBase(LEVEL_STATS[newIdx], 1);
	// GUIScript.cpp:250–256,6171–6184 — SetPlayerStat rebuilds class
	// stats. Recompute once after the complete level layout is in place.
	actor.createDerivedStats?.();
	actor.setBase(IE.IE_XP, 0);
	// DualClass.py:228–229 — `ThacoTable.GetValue(NewClassId - 1, 0, GTV_INT)`: the row is the
	// *zero-based* class id (ClassText's CLASSID is 1-based) and the column is 0. The port
	// looked the row up by class NAME and read column "1", so every dual-classed character kept
	// the old class's THAC0 (or read an unrelated cell of a table whose rows are numbers).
	const thac0 = gameData.loadTable("thac0", true);
	actor.ToHit.SetBase(thac0.queryFieldSigned(newClassId - 1, 0));
	const saveName = classes.queryField(newClassName, "SAVE");
	const saves = saveName ? gameData.loadTable(saveName, true) : null;
	const stats = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	if (saves)
		stats.forEach((s, i) => {
			actor.setBase(s, saves.queryFieldSigned(i, 0));
		});
	// DualClass.py:236–238 — DumpUnusableItems needs the occupied equipment
	// slots to drag overflow to the ground. Only bare core callers lack it.
	if (opts.dumpItems) opts.dumpItems(actor);
	else actor.inventory?.enforceUsability?.();
	return { ok: true, classRow: comboRow };
}
