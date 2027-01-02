// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/IDLUCommon.py — the IWD2 feat-innate half.
//
// This file carries the part of IDLUCommon the party-creation flow needs
// (`SPParty2.py:27` calls `LearnFeatInnates(j, j, True)` so a pre-made character gets
// the feat spells its CRE predates). The rest of upstream's IDLUCommon — saving throws,
// resistances, spell levels, level-up — lands with the level-up flow, in this same home.
//
// Faithful quirks kept on purpose: the `FeatSPLs` cache is module state (IDLUCommon.py:18,
// :206–210) and only fills when the cast is not `setup`; `setup == True` returns *after*
// the fixed SPIN list but before the payload scan (:202–203).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_DRUID,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_SHAPE,
	LS_MEMO,
} from "../../core/Spellbook.js";
import { FEAT, Feat } from "../../includes/ie_feats.js";
import { actorOf, GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { getAbilityBonus, getClassRowName } from "../GUICommon.js";
import { RES } from "../ieRestype.js";
import { learnPriestSpells, learnSpellCopies, setupSpellLevels } from "../Spellbook.js";

/** MAX_FEATS (IDLUCommon.py:207, 225) — the feat-spell scan bound: 3 × 32 bitfield words. */
const MAX_FEATS = 96;

/** IDLUCommon.py:18 — the feat-payload cache, filled once per session. */
let featSPLs = null;

/** IDLUCommon.py:186–195 — the nine fixed feat spells, in file order. */
const FIXED_FEAT_SPELLS = Object.freeze([
	["SPIN111", Feat.WildshapeBoar],
	["SPIN197", Feat.MaximizedAttacks],
	["SPIN231", Feat.EnvenomWeapon],
	["SPIN245", Feat.WildshapePanther],
	["SPIN246", Feat.WildshapeShambler],
	["SPIN275", Feat.PowerAttack],
	["SPIN276", Feat.Expertise],
	["SPIN277", Feat.ArterialStrike],
	["SPIN278", Feat.Hamstring],
	["SPIN279", Feat.RapidShot],
]);

/** LISTSHAP.2DA has these three: a saved creature names a shape by its row there. */
const SHAPE_SPELLS = new Set(["SPIN111", "SPIN245", "SPIN246"]);

/** `FEAT{:02x}` — the payload spell's resref (IDLUCommon.py:208, :219). */
function featSpellName(i) {
	return `FEAT${i.toString(16).padStart(2, "0").toUpperCase()}`;
}

/**
 * MakeSpellCount (IDLUCommon.py:147–154) — top the innate's count up to `count`, never
 * down: the spell is learned in the innate book at level 0 with `LS_MEMO`.
 */
export function makeSpellCount(svc, pc, spell, count) {
	const have = svc.CountSpells?.(pc, spell, -1, 1) ?? 0; // :162
	if (count <= have) return;
	const actor = actorOf(svc.gs ?? svc, pc); // Spellbook.LearnSpell gets the actor
	if (!actor) {
		Log(LogLevel.ERROR, "iwd2/IDLUCommon", "MakeSpellCount: no actor for {}", pc);
		return;
	}
	// Port deviation (rule 25; SHAPEBOOK-1): upstream puts the shapes of feats in the innate book too, which no row of
	// LISTINNT names, so every save lost them. The original engine keeps them with the other shapes.
	const book = SHAPE_SPELLS.has(spell) ? IE_IWD2_SPELL_SHAPE : IE_IWD2_SPELL_INNATE;
	// only used for innates, which are all level 1 (:164)
	learnSpellCopies(actor, spell, book, 0, count - have, LS_MEMO); // :164
}

/**
 * SetSpell (IDLUCommon.py:140–145) — a feat with a payload spell gets it, a feat without
 * loses it. The removal is the half that makes the call idempotent after a respec.
 */
export function setSpell(svc, pc, spellName, feat) {
	if (svc.HasFeat?.(pc, feat)) makeSpellCount(svc, pc, spellName, 1);
	else svc.RemoveSpell?.(pc, spellName);
}

/**
 * LearnExtraFeats (IDLUCommon.py:227–266) — the counted class innates: rage (the GREATER
 * copy above level 15), smiting, turning and stunning fist. Each branch removes the spell
 * when the class is absent, so a level-up that loses the class cleans up.
 */
export function learnExtraFeats(svc, myChar) {
	// extra rage (:228–241)
	const barbarian = svc.GetPlayerStat?.(myChar, IE.IE_LEVELBARBARIAN) ?? 0;
	if (barbarian > 0) {
		const spell = barbarian >= 15 ? "SPIN260" : "SPIN236";
		svc.RemoveSpell?.(myChar, barbarian >= 15 ? "SPIN236" : "SPIN260");
		const count =
			(svc.GetPlayerStat?.(myChar, IE.IE_FEAT_EXTRA_RAGE) ?? 0) + Math.trunc((barbarian + 3) / 4); // integer division upstream
		makeSpellCount(svc, myChar, spell, count);
	} else {
		svc.RemoveSpell?.(myChar, "SPIN236");
		svc.RemoveSpell?.(myChar, "SPIN260");
	}

	// extra smiting (:243–249)
	const paladin = svc.GetPlayerStat?.(myChar, IE.IE_LEVELPALADIN) ?? 0;
	if (paladin > 1) {
		const count = (svc.GetPlayerStat?.(myChar, IE.IE_FEAT_EXTRA_SMITING) ?? 0) + 1;
		makeSpellCount(svc, myChar, "SPIN152", count);
	} else {
		svc.RemoveSpell?.(myChar, "SPIN152");
	}

	// extra turning (:251–259)
	const turnLevel = svc.GetPlayerStat?.(myChar, IE.IE_TURNUNDEADLEVEL) ?? 0;
	if (turnLevel > 0) {
		let count = getAbilityBonus(svc, myChar, IE.IE_CHR) + 3;
		if (count < 1) count = 1; // :255
		count += svc.GetPlayerStat?.(myChar, IE.IE_FEAT_EXTRA_TURNING) ?? 0;
		// Port deviation (rule 25; TURNCOUNT-1): the class table of a cleric hands out three uses whatever the Charisma, and
		// upstream only ever adds, so a clumsy talker had five of them instead of two.
		if ((svc.CountSpells?.(myChar, "SPIN970", -1, 1) ?? 0) > count)
			svc.RemoveSpell?.(myChar, "SPIN970");
		makeSpellCount(svc, myChar, "SPIN970", count);
	} else {
		svc.RemoveSpell?.(myChar, "SPIN970");
	}

	// stunning fist (:261–266)
	if (svc.HasFeat?.(myChar, Feat.StunningFist)) {
		const count = Math.trunc((svc.GetPlayerStat?.(myChar, IE.IE_CLASSLEVELSUM) ?? 0) / 4);
		makeSpellCount(svc, myChar, "SPIN232", count);
	} else {
		svc.RemoveSpell?.(myChar, "SPIN232");
	}
}

/**
 * SetSpellFocus (IDLUCommon.py:155–178) — the `splfocus` table maps a feat stat to the
 * column holding its bonus; the effect is cumulative, so it is only re-applied when the
 * same row/bonus is not already on the actor, and an upgraded focus (greater spell focus)
 * replaces the weaker one first.
 */
export function setSpellFocus(svc, pc) {
	const table = svc.LoadTable?.("splfocus");
	if (!table) {
		Log(LogLevel.ERROR, "iwd2/IDLUCommon", "splfocus table is missing");
		return;
	}
	for (let i = 0; i < table.getRowCount(); i++) {
		const row = table.getRowName(i); // :171
		// :159 GetValue(Row, "STAT", GTV_STAT) — the cell is a stat *name* (FEAT_ENCHANTMENT, …) and
		// GTV_STAT translates it. CHU-42: the raw cell went through Number() and became NaN, so no
		// spell focus ever applied.
		const stat = tableGetValue(table, row, "STAT", GTV.STAT, null, svc);
		if (!stat) continue;
		const column = svc.GetPlayerStat?.(pc, stat) ?? 0; // :162
		if (!column) continue;
		const bonus = tableGetValue(table, i, column); // :165 — GetValue answers the number
		if (!bonus) continue;
		// :180–185 — never duplicate the effect, it is cumulative
		if (svc.CountEffects?.(pc, "SpellFocus", bonus, i)) continue;
		if (svc.CountEffects?.(pc, "SpellFocus", -1, i)) {
			svc.DispelEffect?.(pc, "SpellFocus", i);
		}
		svc.ApplyEffect?.(pc, "SpellFocus", bonus, i, "", "", "", "SPLFOCUS", 1);
	}
}

/**
 * LearnFeatInnates (IDLUCommon.py:180–224) — give a character the feat spells its CRE
 * does not carry. NPCs are missing them (`00solbas` has no power attack); party members
 * are handled during chargen and level-up.
 *
 * @param {object} svc the GUI-script facade
 * @param {number} pc the actor global id
 * @param {number|boolean} party whether the actor is a party member
 * @param {boolean|number} setup `True` for chargen (fixed spells only), `2` during level-up
 */
export function learnFeatInnates(svc, pc, party, setup) {
	// :185–199 — "npcs don't have these feat spells yet"
	if (setup || !party) {
		for (const [spell, feat] of FIXED_FEAT_SPELLS) setSpell(svc, pc, spell, feat);
		learnExtraFeats(svc, pc);
		setSpellFocus(svc, pc); // :199 — "recheck if we need to do anything"
	}

	// :202–203 — everything else waits for area entry
	if (setup === true) return;

	// :206–210 — the payload cache, filled once
	if (!featSPLs) {
		featSPLs = [];
		for (let i = 0; i < MAX_FEATS; i++) {
			const featSPL = featSpellName(i);
			if (svc.HasResource?.(featSPL, RES.RES_SPL, 1)) featSPLs.push(featSPL);
		}
	}

	// :215–223 — the spells have non-permanent timing and do not survive saves, so they
	// are re-applied on everyone who has the feat
	for (let i = 0; i < MAX_FEATS; i++) {
		if (!svc.HasFeat?.(pc, i)) continue;
		const featSPL = featSpellName(i);
		if (!featSPLs.includes(featSPL)) continue;
		// :222 — "make sure it's not applied already if called from level up"
		if (setup !== 2 || !svc.CountEffects?.(pc, "", -1, -1, "", featSPL)) {
			svc.ApplySpell?.(pc, featSPL, pc);
		}
	}
}

/** The payload cache (IDLUCommon.py:18), for tests and a host restart. */
export function featSpellCache() {
	return featSPLs;
}

/** Reset the module cache — a test seam, never called by engine code. */
export function resetFeatSpellCache() {
	featSPLs = null;
}

/** IDLUCommon.py:22–24 — the per-class level stats, "same order as in classes.2da". */
export const LEVELS = Object.freeze([
	IE.IE_LEVELBARBARIAN,
	IE.IE_LEVELBARD,
	IE.IE_LEVELCLERIC,
	IE.IE_LEVELDRUID,
	IE.IE_LEVEL,
	IE.IE_LEVELMONK,
	IE.IE_LEVELPALADIN,
	IE.IE_LEVELRANGER,
	IE.IE_LEVEL3,
	IE.IE_LEVELSORCERER,
	IE.IE_LEVEL2,
]);

/** IDLUCommon.py:29–32 — the resistance stat each dmginfo column names. */
const RESIST_STATS = Object.freeze({
	FIRE: IE.IE_RESISTFIRE,
	COLD: IE.IE_RESISTCOLD,
	ELEC: IE.IE_RESISTELECTRICITY,
	ACID: IE.IE_RESISTACID,
	SPELL: IE.IE_RESISTMAGIC,
	MAGIC_FIRE: IE.IE_RESISTMAGICFIRE,
	MAGIC_COLD: IE.IE_RESISTMAGICCOLD,
	SLASHING: IE.IE_RESISTSLASHING,
	BLUDGEONING: IE.IE_RESISTCRUSHING,
	PIERCING: IE.IE_RESISTPIERCING,
	MISSILE: IE.IE_RESISTMISSILE,
});

/**
 * AddResistances (IDLUCommon.py:26–38) — add one `clssrsmd`/`racersmd` row's eleven
 * resistances to the actor's *base* values (GetPlayerStat's second argument is 1, the
 * unmodified stat), so calling it twice adds twice — as upstream.
 */
export function addResistances(svc, myChar, rowname, table) {
	const resistances = svc.LoadTable?.(table);
	if (!resistances) {
		Log(LogLevel.ERROR, "iwd2/IDLUCommon", "AddResistances: table {} is missing", table);
		return;
	}
	for (const [column, stat] of Object.entries(RESIST_STATS)) {
		const base = svc.GetPlayerStat?.(myChar, stat, 1) ?? 0; // :35
		// :36 — Table.GetValue with no type answers a *number* when the cell parses (the 2DA
		// plugin's default), so the cell must be read as a number here: `queryField` is text and
		// `base + "5"` would store `"05"` (found-issues FA-4).
		const extra = resistances.queryFieldSigned
			? resistances.queryFieldSigned(rowname, column)
			: Number(resistances.queryField?.(rowname, column) ?? 0);
		svc.SetPlayerStat?.(myChar, stat, base + extra); // :37
	}
}

/** GetRace (IDLUCommon.py:41–46) — the race row, with the subrace packed into the id. */
export function getRace(svc, pc, tables) {
	// GemRB.GetPlayerStat (GUIScript.cpp:6140–6169). The facade spells it camelCase, and
	// only the Python-side binder ever saw the capitalised name, so read both (r2016 —
	// without the fallback the IWD2 race lookup answered 0 for every character on a real
	// boot, and the paperdoll fell back to the elven doll).
	const getStat = svc.GetPlayerStat ?? svc.getPlayerStat;
	let race = getStat?.(pc, IE.IE_RACE) ?? 0;
	const subrace = getStat?.(pc, IE.IE_SUBRACE) ?? 0;
	if (subrace) race = ((race << 16) | subrace) >>> 0; // :45
	// IDLUCommon.py:42–46 reads the CommonTables.Races _module global_, so the caller's
	// table set is optional and the globals are the default; the invented `svc.tables`
	// member was never bound (r2100).
	const table = tables ?? getCommonTables() ?? null;
	// Table::FindValue (TableMgr.h) — the port's table is `findTableValue`, which answers the
	// row index or -1. (`findValue` never existed on it, so the IWD2 race row used to come
	// back null for every character — found-issues FA-1.)
	const index = table?.Races?.findTableValue?.("ID", race) ?? -1;
	return index < 0 ? null : index;
}

/**
 * LearnAnySpells (IDLUCommon.py:88–138) — give a class its spell book: memorisable counts, the
 * priest spells it should already know, the healer's `sppr103` hack, the druid's shapes and a
 * cleric's domain list.
 *
 * The loop walks `(MageTable, ClericTable)` in that order and skips the priest half by *comparing
 * the table name to the mage table* (`:101–110`), so a class whose two columns name the same table
 * never learns its priest spells — upstream behaviour, kept. `Level` is the caster level to reach:
 * 1 in chargen, otherwise `LevelDiff` plus the class's existing level in that book (`:92–98`).
 */
export function learnAnySpells(svc, pc, baseClassName, chargen = 1) {
	const tables = getCommonTables();
	const mageTable = tableGetValue(tables?.ClassSkills, baseClassName, "MAGESPELL", GTV.STR); // :89
	const clericTable = tableGetValue(tables?.ClassSkills, baseClassName, "CLERICSPELL", GTV.STR); // :90

	let level = 1; // :93
	if (!chargen) {
		// :95–98 — LevelDiff plus whatever caster level of this type the actor had
		level = svc.GetVar("LevelDiff") || 0;
		const classIndex = tables?.Classes?.getRowIndex?.(baseClassName) ?? -1;
		if (classIndex < 0 || !LEVELS[classIndex]) {
			Log(LogLevel.ERROR, "iwd2/IDLUCommon", "LearnAnySpells: no class row for {}", baseClassName);
			return;
		}
		level += svc.GetPlayerStat(pc, LEVELS[classIndex], 1);
	}

	const bonus = 0; // :100 — ignore the high-stat bonus slots here
	for (const table of [mageTable, clericTable]) {
		if (table === "*") continue; // :102–103
		const booktype = tableGetValue(tables?.ClassSkills, baseClassName, "SPLTYPE", GTV.INT); // :105
		setupSpellLevels(pc, table, booktype, level, svc); // :107
		if (table === mageTable) continue; // :109–110

		// :112–117 — learn the priest spells up to the first level without a slot
		for (let slevel = 0; slevel < 9; slevel++) {
			if (svc.GetMemorizableSpellsCount(pc, booktype, slevel, bonus) <= 0) {
				learnPriestSpells(pc, slevel, booktype, svc, baseClassName);
				break;
			}
		}

		// :119–125 — druid shapes
		if (!chargen && booktype === IE_IWD2_SPELL_DRUID) {
			const shapeTable = svc.LoadTable("mxdrdshp");
			if (!shapeTable) {
				Log(LogLevel.ERROR, "iwd2/IDLUCommon", "LearnAnySpells: mxdrdshp is missing");
			} else {
				const newUses = tableGetValue(shapeTable, String(level), "USES_PER_DAY", GTV.INT); // :122
				const extras = svc.HasFeat(pc, FEAT.FEAT_EXTRA_SHAPESHIFTING); // :124
				svc.SetMemorizableSpellsCount(pc, newUses + extras, IE_IWD2_SPELL_SHAPE, 0); // :125
			}
		}

		if (booktype !== IE_IWD2_SPELL_CLERIC) return; // :127–128

		// :130–138 — every cleric gets its domain book as well
		setupSpellLevels(pc, table, IE_IWD2_SPELL_DOMAIN, level, svc);
		for (let slevel = 0; slevel < 9; slevel++) {
			if (svc.GetMemorizableSpellsCount(pc, IE_IWD2_SPELL_DOMAIN, slevel, bonus) <= 0) {
				learnPriestSpells(pc, slevel, IE_IWD2_SPELL_DOMAIN, svc, baseClassName);
				break;
			}
		}
	}
}

/**
 * SetupSavingThrows (IDLUCommon.py:48–92) — the save progression: during chargen the three
 * racial bonuses from `SAVERACE` are written first, then the class table's absolute values
 * are applied as a *difference* against the previous row, because permanent effects sit on
 * top of the base save and must survive (`:89`).
 * @param {object} svc the GUI-script facade
 * @param {number} pc the actor
 * @param {number} cls the 1-based class row (index into LEVELS)
 * @param {boolean} chargen also apply the racial bonuses
 */
export function setupSavingThrows(svc, pc, cls, chargen = false) {
	const tables = getCommonTables();
	// :56–63 — racial bonuses, constant in IWD2 regardless of level
	if (chargen) {
		const raceSaveTable = svc.LoadTable?.("SAVERACE");
		const raceName = tables?.Races?.getRowName?.(getRace(svc, pc, tables));
		if (!raceSaveTable) {
			Log(LogLevel.ERROR, "iwd2/IDLUCommon", "SetupSavingThrows: SAVERACE is missing");
		} else {
			const raceRow = raceSaveTable.getRowIndex?.(raceName);
			for (let i = 0; i < 3; i++) {
				// :62 — a number, like every other Table.GetValue cell (FA-4)
				const racialBonus = raceSaveTable.queryFieldSigned
					? raceSaveTable.queryFieldSigned(raceRow, i)
					: Number(raceSaveTable.queryField?.(raceRow, i) ?? 0);
				svc.SetPlayerStat?.(pc, IE.IE_SAVEFORTITUDE + i, racialBonus); // :63
			}
		}
	}

	// :66–70 — the class's own level, adjusted only during a level-up
	const levelDiff = svc.getVar?.("LevelDiff") || 0;
	let level = (svc.GetPlayerStat?.(pc, LEVELS[cls - 1]) ?? 0) + levelDiff;
	level -= 1; // "we'll use it as row index only"

	// :71–76 — the class save table, named by the `SAVE` column
	const tables2 = tables;
	const rowName = getClassRowName?.(cls, "class", tables2) ?? "";
	const saveName = tables2?.Classes?.queryField?.(rowName, "SAVE", GTV.STR) ?? "";
	const classSaveTable = svc.LoadTable?.(saveName);
	if (!classSaveTable) {
		Log(LogLevel.ERROR, "iwd2/IDLUCommon", "SetupSavingThrows: save table {} is missing", saveName);
		return;
	}
	if (level + 1 > classSaveTable.getRowCount()) {
		// :74–76 — upstream prints and gives up
		Log(LogLevel.WARNING, "iwd2/IDLUCommon", "SetupSavingThrows: too high level, ignoring");
		return;
	}

	// :82–92 — the absolute value becomes a difference against the row of the old level.
	// Port deviation (rule 25; SAVEROW-1): upstream takes the row before it (:84), which gives the last
	// gain a second time at every level. A new hero has no old level.
	const oldLevel = chargen ? -1 : level - levelDiff;
	for (let i = 0; i < 3; i++) {
		const base = svc.GetPlayerStat?.(pc, IE.IE_SAVEFORTITUDE + i, 1) ?? 0;
		// :84–85 — GetValue answers ints; queryField's text made `base + classBonus` concatenate
		// ("5" + "2" → "52") (CHU-65). An underflowed row reads the default, 0.
		const oldClassBonus = Number(tableGetValue(classSaveTable, oldLevel, i) ?? 0) || 0;
		const classBonus = Number(tableGetValue(classSaveTable, level, i) ?? 0) || 0;
		svc.SetPlayerStat?.(pc, IE.IE_SAVEFORTITUDE + i, base + classBonus - oldClassBonus);
	}
}
