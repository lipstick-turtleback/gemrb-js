// SPDX-License-Identifier: GPL-2.0-or-later
// What a DEBUG_PARTY member has learned by their level (host tooling, no GemRB counterpart):
// experience, weapon proficiencies, thief skills and spells. The amounts come from the game's own
// tables, as on the level-up pages, so a prepared party is one a player could have made.

import {
	applyNamedEffect,
	getClassFlag,
	getMageSpells,
	getNextLevelExp,
	IE,
	LOG_LEVEL,
	learnPriestSpells,
	mainLogger,
} from "@gemrb-js/engine";

const WIZARD = 1; // IE_SPELL_TYPE_WIZARD
const PRIEST = 0; // IE_SPELL_TYPE_PRIEST
const PRESET_LEVEL = 7; // the DEBUG_PARTY spell lists are the picks of this level
const SKILL_LIMIT = 80; // race and dexterity add to it (Actor::GetSkillBonus)
const CLASS_NAMES = { 1: "MAGE", 2: "FIGHTER", 3: "CLERIC", 4: "THIEF", 11: "DRUID" };

function warn(pc, reason) {
	mainLogger.event(
		LOG_LEVEL.WARNING,
		"DevEntry",
		{ pc: pc.getName() },
		"debug party: {} {}",
		pc.getName(),
		reason,
	);
}

/** Two at first, then one more at levels 3, 6 and 9 (profsmax.2da), never above the class's own. */
function proficiencyLimit(table, className, level) {
	if (level < 3) return table.queryFieldSigned(className, "FIRST_LEVEL");
	return Math.min(5, 2 + Math.floor(Math.min(level, 9) / 3));
}

function giveProficiencies(pc, wanted, className, level, gameData) {
	const profs = gameData.loadTable("profs", true);
	const limits = gameData.loadTable("profsmax", true);
	const weapons = gameData.loadTable("weapprof", true);
	if (!profs || !limits || !weapons) return warn(pc, "gets no proficiencies: a table is missing");
	const first = profs.queryFieldSigned(className, "FIRST_LEVEL");
	const points = first + Math.floor(level / profs.queryFieldSigned(className, "RATE"));
	const cap = proficiencyLimit(limits, className, level);
	const given = new Map();
	for (const stat of wanted) {
		if ([...given.values()].reduce((sum, n) => sum + n, 0) >= points) break;
		const row = weapons.findTableValue("ID", stat);
		const most = row < 0 ? 0 : Math.min(cap, weapons.queryFieldSigned(row, className));
		if ((given.get(stat) ?? 0) < most) given.set(stat, (given.get(stat) ?? 0) + 1);
	}
	for (const [stat, stars] of given) {
		// LUProfsSelection.py:429–451, ProfsSave: the stat and the lasting effect
		pc.setBase(stat, stars);
		applyNamedEffect(pc, "Proficiency", stars, stat);
	}
}

function giveThiefSkills(pc, wanted, className, level, gameData) {
	const table = gameData.loadTable("thiefskl", true);
	if (!table) return warn(pc, "gets no thief skills: thiefskl.2da is missing");
	// LUSkillsSelection.py:261–270
	let points = table.queryFieldSigned(className, "START_POINTS");
	points += (level - 1) * table.queryFieldSigned(className, "LEVEL_POINTS");
	for (const stat of wanted) {
		const share = Math.min(points, SKILL_LIMIT);
		pc.setBase(stat, share);
		points -= share;
	}
}

/** Above the preset level: every spell the class can learn, and no empty slot. */
function fillSpellbook(pc, className, level, svc) {
	const book = pc.spellbook;
	const type = className === "MAGE" ? WIZARD : PRIEST;
	const slots = (i) => book.getMemorizableSpellsCount(type, i, true);
	const levels = Array.from({ length: book.getSpellLevelCount(type) }, (_, i) => i);
	const open = levels.filter((i) => slots(i) > 0);
	if (type === WIZARD) {
		const kit = pc.getBase(IE.IE_KIT);
		for (const i of open)
			for (const { ref, type: usable } of getMageSpells(
				kit,
				pc.getBase(IE.IE_ALIGNMENT),
				i + 1,
				svc,
			))
				if (usable) pc.learnSpell(ref, 0);
	} else {
		learnPriestSpells(
			pc,
			open.length,
			getClassFlag(className === "DRUID" ? "MXSPLDRU" : "MXSPLPRS"),
			svc,
		);
	}
	for (const i of open) {
		const known = book.getKnownSpellsCount(type, i);
		// one of each, so that long lists are seen; the presets are first and stay prepared
		for (let n = 0; n < known && book.getMemorizedSpellsCount(type, i, false) < slots(i); n++) {
			const spell = book.getKnownSpell(type, i, n);
			if (!book.haveSpell(spell.SpellResRef, 0)) book.memorizeSpell(spell, true);
		}
		// fewer spells than slots: start again from the first, once per free slot
		const free = known ? slots(i) - book.getMemorizedSpellsCount(type, i, false) : 0;
		for (let n = 0; n < free; n++) book.memorizeSpell(book.getKnownSpell(type, i, n % known), true);
	}
}

/**
 * @param {object} eng boot result
 * @param {object} pc a member made by createPartyMember
 * @param {{ classId: number, proficiencies?: number[], skills?: number[] }} spec
 * @param {number} level
 */
export function trainMember(eng, pc, spec, level) {
	const className = CLASS_NAMES[spec.classId];
	if (!className) return warn(pc, `keeps the bare class: no training for class ${spec.classId}`);
	const { gameData } = eng;
	pc.setBase(IE.IE_XP, getNextLevelExp(level - 1, className));
	giveProficiencies(pc, spec.proficiencies ?? [], className, level, gameData);
	if (spec.skills) giveThiefSkills(pc, spec.skills, className, level, gameData);
	const caster = pc.spellbook.getMemorizableSpellsCount(className === "MAGE" ? WIZARD : PRIEST, 0);
	if (level > PRESET_LEVEL && caster) fillSpellbook(pc, className, level, eng.guiScriptSvc());
	pc.refreshEffectsNow();
}
