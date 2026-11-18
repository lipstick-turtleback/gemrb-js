// Dual-classing a character (GUICommon.CanDualClass + DualClass.DCMainDonePress numeric core): the eligibility
// rules (race, alignment, ability minimums, level) and the class switch — old class deactivated and its abilities
// removed, the combined class row chosen, levels moved into the dual layout, XP reset, THAC0/saves reset to the new
// class's level 1 and new class abilities granted. The proficiency/spell/skill selection screens of the original
// GUI are not part of this port: the new class starts without picks, and kits are not considered.
// SPDX-License-Identifier: GPL-2.0-or-later

import { IE } from "../includes/ie_stats.js";
import { raceRowName } from "./CharGen.js";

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
	const dual = gameData.loadTable("dualclas", true);
	const r = dual?.getRowIndex(row) ?? -1;
	if (r < 0) return { can: false, reason: "starting-class" };
	const matches = [];
	for (let c = 0; c < dual.getColumnCount(); c++)
		if (dual.queryFieldSigned(r, c) === 1) matches.push(dual.getColumnName(c));
	if (!matches.length) return { can: false, reason: "no-choices" };
	if (matches.length === 1 && matches[0] === row) return { can: false, reason: "same-class" };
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
	const meets = (table, name) => {
		const i = table?.getRowIndex(name) ?? -1;
		if (i < 0) return true;
		for (let s = 0; s < 6; s++)
			if (actor.getBase(statOf(table.getColumnName(s))) < table.queryFieldSigned(i, s))
				return false;
		return true;
	};
	if (!meets(gameData.loadTable("abdcscrq", true), row))
		return { can: false, reason: "current-stats" };
	const target = gameData.loadTable("abdcdsrq", true);
	const choices = allowed.filter((m) => meets(target, m));
	if (!choices.length) return { can: false, reason: "new-stats" };
	if (actor.getBase(IE.IE_LEVEL) <= 1) return { can: false, reason: "level-1" };
	return { can: true, choices };
}

/** Aligns.FindValue(3, alignment): the row whose column 3 equals the alignment stat. */
function findAlignRow(aligns, alignment) {
	for (let i = 0; i < aligns.getRowCount(); i++)
		if (Number(aligns.queryField(i, 3)) === alignment) return i;
	return -1;
}

/**
 * DCMainDonePress's numeric core. The caller prefetches the new class's CLAB first.
 * @returns {{ok: boolean, reason?: string, classRow?: string}}
 */
export function dualClass(actor, gameData, tables, newClassName) {
	const check = canDualClass(actor, gameData, tables);
	if (!check.can) return { ok: false, reason: check.reason };
	if (!check.choices.includes(newClassName)) return { ok: false, reason: "bad-choice" };
	const oldName = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	const classes = gameData.loadTable("classes", true);
	const clskills = gameData.loadTable("clskills", true);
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
	// remove the old class abilities and casting
	const oldClab = clskills?.queryField(oldName, "ABILITIES");
	if (oldClab && oldClab !== "*" && gameData.loadTable(oldClab, true))
		actor.applyClab(oldClab, oldLevel, 1, oldLevel);
	if (actor.spellbook)
		for (let i = 0; i < 9; i++) actor.spellbook.setMemorizableSpellsCount(0, 1 /* wizard */, i);
	// mark the dual class, then move the levels into the dual layout (order matters, see DCMainDonePress)
	const was = classes.queryFieldSigned(oldName, "MC_WAS_ID");
	actor.setBase(IE.IE_MC_FLAGS, actor.getBase(IE.IE_MC_FLAGS) | was);
	const names = comboRow.split("_");
	const newIdx = names.indexOf(newClassName);
	const oldIdx = 1 - newIdx;
	actor.setBase(IE.IE_CLASS, comboId);
	actor.setBase(LEVEL_STATS[oldIdx], oldLevel);
	actor.setBase(LEVEL_STATS[newIdx], 1);
	actor.setBase(IE.IE_XP, 0);
	// new THAC0 and saves are the new class's level 1 values
	const thac0 = gameData.loadTable("thac0", true);
	actor.ToHit.SetBase(thac0.queryFieldSigned(newClassName, "1"));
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
	// new class abilities, then drop equipment the new class cannot use
	const newClab = clskills?.queryField(newClassName, "ABILITIES");
	if (newClab && newClab !== "*" && gameData.loadTable(newClab, true))
		actor.applyClab(newClab, 1, 0, 1);
	actor.inventory?.enforceUsability?.();
	return { ok: true, classRow: comboRow };
}
