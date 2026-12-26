// Level-up for single, multiclass and dual-class characters (LUCommon.py CanLevelUp/
// GetNextLevelFromExp + the LevelUp.py numeric core): XP check (split evenly between the
// class count the multiclass bitmask reports), new levels from XP, HP for the gained
// levels (hpclass tables, difficulty rules, divided by the class count), saves, THAC0,
// lore, class abilities (CLAB), proficiency points and caster spell slots. Dual-class
// state is modelled (`dualClassInfo`, `canLevelUp`'s dual arm) and the Nameless One's
// per-class XP pools and the IWD2 class-level-sum arm are ported behind injected game
// flags (boot passes them, like isAnyEE). Pure over gameData + actor so it is testable.
// (r1687 W10-ITEM-18: the header claimed dual-class was not modelled.)
// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/LUCommon.py (CanLevelUp/GetNextLevelFromExp) + GUIScripts/LevelUp.py
// — the level-up numeric core below the CHU pages.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";

const LEVEL_STATS = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3];

import {
	getLevelFromExp,
	getNextLevelExp,
	setupHP,
	setupLore,
	setupSavingThrows,
	setupSpellSlots,
	setupThaco,
} from "./CharGen.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "./Spellbook.js";

/**
 * GetNextLevelFromExp (LUCommon.py:250–260): the first level whose XP threshold the xp
 * has not reached.
 *
 * r1687 W10-ITEM-9: this was a second copy of `CharGen.getLevelFromExp`
 * (core/CharGen.js) — two homes for one law, and only the CharGen copy carried the
 * rule-12 report for an unknown class row. It now delegates: one implementation, one
 * log, one loop bound.
 */
export function getNextLevelFromExp(gameData, className, xp) {
	return getLevelFromExp(gameData, className, xp);
}

/**
 * Dual-class layout (GUICommon.IsDualClassedDetailed): the class row names both classes; the MC_WAS bit says
 * which one was the first (now inactive). The new class keeps its own level stat (IE_LEVEL, or IE_LEVEL2 when
 * it is second in the row name — "dual swap") and gains the full XP.
 * @returns {{oldName: string, newName: string, oldIdx: number, newIdx: number}|null}
 */
export function dualClassInfo(actor, gameData, tables) {
	if (!actor.isDualClassed?.()) return null;
	const row = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	if (!row) return null;
	const was = actor.getStat(IE.IE_MC_FLAGS) & IE.MC_WAS_ANY;
	const classes = gameData.loadTable("classes", true);
	const names = row.split("_");
	const oldName = names.find((n) => classes?.queryFieldUnsigned(n, "MC_WAS_ID") === was);
	if (!oldName || names.length !== 2) return null;
	const oldIdx = names.indexOf(oldName);
	const newIdx = 1 - oldIdx;
	return { oldName, newName: names[newIdx], oldIdx, newIdx };
}

/**
 * IsMultiClassed (GUICommon.py:471–523) — the class COUNT and the class ids come from the
 * `MULTI` bitmask of the active class row (HasMultiClassBits, :359–366), not from the
 * `_`-separated row name: the two disagree for a partially-filled row, and it is the count
 * that divides the XP. Classes are placed by their order in the row name, as upstream does.
 * Engine-side twin of `GUIScripts/GUICommon.js isMultiClassed` (core/ never imports
 * GUIScripts/).
 * @returns {number[]} [count, id0, id1, id2] — (0,-1,-1,-1) when not multiclassed
 */
function multiClassed(actor, gameData, tables) {
	const classes = gameData.loadTable("classes", true);
	const row = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	if (!classes || !row) return [0, -1, -1, -1];
	const raw = classes.queryField(row, "MULTI");
	// npc creature classes have no entries; treat them as single-classed (GUICommon.py:362–364)
	if (raw === "*" || raw === "" || raw === classes.queryDefault()) return [0, -1, -1, -1];
	const bits = Number.parseInt(raw, 10);
	if (!Number.isFinite(bits) || bits === 0) return [0, -1, -1, -1];
	// dual-class char's look like multi-class chars (GUICommon.py:477–479)
	if (actor.isDualClassed?.()) return [0, -1, -1, -1];
	const names = row.split("_");
	const ids = [0, 0, 0];
	let count = 0;
	let mask = 1;
	const rowCount = classes.getRowCount();
	for (let i = 1; i < rowCount; i++) {
		if ((bits & mask) === 0) {
			mask = 1 << i;
			continue;
		}
		const currentName = tables.id2ClassName[i]; // GetClassRowName(i, "class")
		if (!currentName) break; // read past the single-class range
		const j = names.indexOf(currentName);
		if (j >= 0) ids[j] = i;
		count++;
		mask = 1 << i;
	}
	if (count < 2) {
		// GUICommon.py:511–515 — a multi mask that resolves to fewer than two classes is
		// treated as single-classed, loudly (rule 12).
		Log(
			LogLevel.ERROR,
			"LevelUp",
			"could not figure out the individual classes of multiclass {} (MULTI {})",
			row,
			raw,
		);
		return [0, -1, -1, -1];
	}
	return [count, ids[0], ids[1], ids[2]];
}

/**
 * IsNamelessOne/NamelessOneClass (GUICommon.py:517–545) — PST's TNO keeps three separate
 * XP pools and can switch between them. Only reached with `opts.isPST` (a game-type check
 * upstream, injected here like isAnyEE).
 */
function namelessOneClass(actor, gameData, tables) {
	if (actor.isDualClassed?.()) return "";
	if (multiClassed(actor, gameData, tables)[0] > 0) return "";
	return tables.id2ClassName[actor.getStat(IE.IE_CLASS)] ?? "";
}

/**
 * CanLevelUp (LUCommon.py:80–145) for single, multiclass and dual-classed actors: XP is divided evenly between
 * the classes of a multiclass; a dual-classed character advances only its new class with the full XP. Level-drained
 * characters are refused.
 *
 * The IWD2 (`IE_CLASSLEVELSUM`) and PST (Nameless One per-class XP) arms need game-type
 * checks that live in GUIScripts/GameCheck.py — core/ must not import it, so boot injects
 * them the same way it injects `isAnyEE` (`opts.isIWD2`/`opts.isPST`, r1648 W10-ITEM-6).
 * @param {{isIWD2?: boolean, isPST?: boolean, isDemo?: boolean, ecl?: number,
 *   nextLevelExp?: (levelSum: number, ecl: number) => number}} [opts]
 * @returns {{can: boolean, classes?: object[], reason?: string, dual?: object}} classes = [{name, level, newLevel, idx}]
 */
export function canLevelUp(actor, gameData, tables, opts = {}) {
	const row = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	if (!row) return { can: false, reason: "unknown-class" };
	// LUCommon.py:83–84 — the GemRB demo pack never levels up.
	if (opts.isDemo === true) return { can: false, reason: "gemrb-demo" };
	if (actor.getStat(IE.IE_LEVELDRAIN) > 0) return { can: false, reason: "level-drained" };

	// LUCommon.py:107–113 — IWD2: one 3e class-level sum against thac0.2da, ECL-adjusted,
	// never divided between classes.
	if (opts.isIWD2 === true) {
		const levelSum = actor.getStat(IE.IE_CLASSLEVELSUM);
		if (typeof opts.nextLevelExp !== "function") {
			// GUIREC.GetNextLevelExp(levelsum, GetECL(actor)) — GUIScripts, injected (rule 12).
			Log(
				LogLevel.ERROR,
				"LevelUp",
				"CanLevelUp: IWD2 needs the GUIREC GetNextLevelExp service; no level-up check possible for class {}",
				row,
			);
			return { can: false, reason: "no-next-level-service" };
		}
		const nextXP = opts.nextLevelExp(levelSum, opts.ecl ?? 0);
		if (nextXP > actor.getStat(IE.IE_XP)) return { can: false, reason: "not-enough-xp" };
		// The check is all upstream's CanLevelUp decides. The IWD2 *commit* path (which
		// class's level stats to write, GetAllClasses HP, LEVELSLOT_PER_CLASS) is not
		// ported, so the reported class is the actor's own row at the summed level.
		const cls = { name: row, level: levelSum, newLevel: levelSum + 1, idx: 0 };
		return { can: true, classes: [cls], dual: null };
	}

	// LUCommon.py:115–128 — TNO's three XP pools; the active class's own pool gates the level.
	if (opts.isPST === true) {
		const switcher = namelessOneClass(actor, gameData, tables);
		if (switcher) {
			const pools = {
				FIGHTER: [actor.getStat(IE.IE_XP), actor.getBase(IE.IE_LEVEL)],
				MAGE: [actor.getStat(IE.IE_XP_MAGE), actor.getBase(IE.IE_LEVEL2)],
				THIEF: [actor.getStat(IE.IE_XP_THIEF), actor.getBase(IE.IE_LEVEL3)],
			};
			const [switcherXP, switcherLevel] = pools[switcher] ?? [0, 0];
			const next = getNextLevelExp(gameData, switcher, switcherLevel);
			const can = (next !== 0 || switcherLevel === 0) && next <= switcherXP;
			if (!can) return { can: false, reason: "not-enough-xp" };
			// LUCommon.py takes the table's level verbatim; GetLevelDiff's
			// max(0, Level - current) is the only clamp (r1687 W10-ITEM-10).
			const newLevel = getNextLevelFromExp(gameData, switcher, switcherXP);
			return {
				can: true,
				classes: [{ name: switcher, level: switcherLevel, newLevel, idx: 0 }],
				dual: null,
			};
		}
	}

	const dual = dualClassInfo(actor, gameData, tables);
	if (actor.isDualClassed?.() && !dual) return { can: false, reason: "unsupported-class" };
	if (dual) {
		const share = Math.floor(actor.getStat(IE.IE_XP));
		const level = actor.getBase(LEVEL_STATS[dual.newIdx]);
		const next = getNextLevelExp(gameData, dual.newName, level);
		const can = (next !== 0 || level === 0) && next <= share;
		// no invented floor: the table's level is the level (W10-ITEM-10)
		const newLevel = can ? getNextLevelFromExp(gameData, dual.newName, share) : level;
		return can
			? {
					can: true,
					classes: [{ name: dual.newName, level, newLevel, idx: dual.newIdx }],
					dual,
				}
			: { can: false, reason: "not-enough-xp" };
	}

	// LUCommon.py:130–141 — multiclass: divide the XP by the class COUNT (the bitmask's,
	// not the row name's) and match class i against Levels[i] in row-name order.
	const multi = multiClassed(actor, gameData, tables);
	const levels = LEVEL_STATS.map((st) => actor.getBase(st));
	const classes = [];
	if (multi[0] > 1) {
		const share = Math.floor(actor.getStat(IE.IE_XP) / multi[0]);
		for (let i = 0; i < multi[0]; i++) {
			const name = tables.id2ClassName[multi[i + 1]];
			if (!name) continue;
			classes.push({ name, level: levels[i], idx: i, share });
		}
	} else {
		// single classed: Levels[0] against the actor's own class row
		classes.push({ name: row, level: levels[0], idx: 0, share: actor.getStat(IE.IE_XP) });
	}
	let any = false;
	const out = classes.map((c) => {
		const next = getNextLevelExp(gameData, c.name, c.level);
		const can = (next !== 0 || c.level === 0) && next <= c.share;
		const newLevel = can ? getNextLevelFromExp(gameData, c.name, c.share) : c.level;
		any ||= can;
		return { name: c.name, level: c.level, newLevel, idx: c.idx };
	});
	return any ? { can: true, classes: out, dual: null } : { can: false, reason: "not-enough-xp" };
}

/** LUCommon.py:30–78, LevelUp.py:244–256 — picker levels are in class
 * order. A dual's advancing class is first even when stored in IE_LEVEL2.
 * Its former class stays in the second entry on both sides of the gain. */
export function levelUpPickerLevels(actor, classes) {
	const level1 = [0, 0, 0];
	const level2 = [0, 0, 0];
	for (const [i, entry] of classes.entries()) {
		level1[i] = entry.level;
		level2[i] = entry.newLevel;
	}
	if (classes.length === 1 && actor.isDualClassed?.()) {
		const oldStat = classes[0].idx === 1 ? IE.IE_LEVEL : IE.IE_LEVEL2;
		level1[1] = level2[1] = actor.getStat(oldStat);
	}
	return { level1, level2 };
}

/** `ProfsTable.GetValue(row, "RATE"|"FIRST_LEVEL", GTV_INT)` (LUProfsSelection.py:187,191) —
 * the one signed reader for both homes (LVL34-3, r2128). A missing table, row or column is a
 * loud refusal, never a silent default: the old copies answered `|| 1` in the core and `?? 4`
 * in the page, two different guesses for the same missing cell. */
export function profsRowValue(profsTable, className, column) {
	const row = profsTable?.getRowIndex?.(className) ?? -1;
	const col = profsTable?.getColumnIndex?.(column) ?? -1;
	if (row < 0 || col < 0) {
		Log(
			LogLevel.ERROR,
			"LevelUp",
			"profs.2da has no {} for class {} (row {}, col {})",
			column,
			className,
			row,
			col,
		);
		return 0;
	}
	const value = profsTable.queryFieldSigned(row, col);
	return Number.isFinite(value) ? value : 0;
}

/** `sum(level2) // IsMulti[0] // ProfsRate` (LUProfsSelection.py:198) — Python `//` is
 * `Math.floor` (truncation diverges below zero, LVL34-2). A 0 rate is upstream's
 * `ZeroDivisionError`, which cannot be ported: refuse with a log and award nothing (rule 12). */
export function profsPointsForGeneration(level2, count, rate) {
	if (!(rate > 0) || !(count > 0)) {
		Log(LogLevel.ERROR, "LevelUp", "profs rate {} / class count {} cannot divide", rate, count);
		return 0;
	}
	return Math.floor(level2.reduce((a, b) => a + b, 0) / count / rate);
}

/** `level2[i] // RATE - level1[i] // RATE` (LUProfsSelection.py:211,218) — the same floor law. */
export function profsPointsFromLevels(level1, level2, rate, index) {
	if (!(rate > 0)) {
		Log(LogLevel.ERROR, "LevelUp", "profs rate {} cannot divide", rate);
		return 0;
	}
	return Math.floor(level2[index] / rate) - Math.floor(level1[index] / rate);
}

/** LevelUp.py:148–182 prepares gains on open. Levels and their CLAB callbacks
 * are written by Done (:471–478), after the proficiency and skill picks. */
export function prepareLevelUpActor(actor, gameData, tables, opts = {}) {
	// opts carries the injected game flags (isAnyEE/isIWD2/isPST) — hand them on, or the
	// level check and the HP law disagree about the game.
	const check = canLevelUp(actor, gameData, tables, opts);
	if (!check.can) return { ok: false, reason: check.reason };
	const classes = check.classes.map((c) => ({
		name: c.name,
		level: c.newLevel,
		diff: c.newLevel - c.level,
	}));
	const oldLevel = check.dual ? actor.getBase(LEVEL_STATS[check.dual.oldIdx]) : 0;
	const reactivatedClass =
		check.dual && check.classes[0].level <= oldLevel && classes[0].level > oldLevel
			? { name: check.dual.oldName, level: oldLevel }
			: null;
	// The picker's Level[] in class order — the oracle's `Level` global (LevelUp.py:149): the
	// proficiency budget and the Done write both read it.
	const picker = levelUpPickerLevels(actor, check.classes);
	// LevelUp.py:180–183 — saves, THAC0 and lore first, **HP last** ("we set up these labels so
	// late, so they can show the new HP"; LVL34-5, r2128).
	setupSavingThrows(actor, gameData, tables, classes);
	setupThaco(actor, gameData, tables, classes);
	setupLore(actor, gameData, tables, classes);
	// LUCommon.py:352–356 returns before either HP write. Even a zero
	// gain would otherwise copy temporary HP modifiers into the base stat.
	const hp =
		check.dual && classes[0].level <= oldLevel
			? 0
			: (setupHP(actor, gameData, tables, { ...opts, classes }) ?? 0);
	// Proficiency points gained — the full LUProfsSelection.py:184–218 law:
	// FIRST_LEVEL grant when chargen/dual start (sum(level1)==0), multiclass best-rate class
	// selection, and the dual IsDualSwap index. The arithmetic itself lives in
	// `profsPointsForGeneration`/`profsPointsFromLevels` below, which the page also calls — one
	// home, one operator (LVL34-2/3, r2128).
	let profPoints = 0;
	const profsTable = gameData.loadTable("profs");
	if (profsTable && check.classes.length) {
		// LUProfsSelection.py:176–188 uses the combined row for a multi
		// and the new class for a dual.
		const className =
			check.classes.length > 1
				? tables.id2ClassName[actor.getStat(IE.IE_CLASS)]
				: check.classes[0].name;
		const rate = profsRowValue(profsTable, className, "RATE");
		const { level1, level2 } = picker;
		const sum1 = level1.reduce((a, b) => a + b, 0);
		if (sum1 === 0) profPoints = profsRowValue(profsTable, className, "FIRST_LEVEL"); // :190–191
		if (check.classes.length > 1) {
			// multiclass (LUProfsSelection.py:193–210)
			if (sum1 === 0) {
				profPoints += profsPointsForGeneration(level2, check.classes.length, rate);
			} else {
				let bestRate = 100;
				let profIndex = 0;
				for (let i = 0; i < check.classes.length; i++) {
					const r = profsRowValue(profsTable, check.classes[i].name, "RATE");
					if (r > 0 && r < bestRate) {
						bestRate = r;
						profIndex = i;
					}
				}
				// :212 — the delta divides by the *combined* row's rate, not the best one
				profPoints += profsPointsFromLevels(level1, level2, rate, profIndex);
			}
		} else {
			// single class or dual: ProfIndex = 1 on a dual swap (new class in IE_LEVEL2)
			const profIndex = check.dual && check.dual.newIdx === 1 ? 1 : 0; // :212–218
			profPoints += profsPointsFromLevels(level1, level2, rate, profIndex);
		}
	}
	let committed = false;
	return {
		ok: true,
		classes: check.classes,
		hp,
		profPoints,
		reactivatedClass,
		from: check.classes[0].level,
		to: check.classes[0].newLevel,
		commit(withSpellSlots = false) {
			if (committed) return;
			committed = true;
			// LevelUp.py:471–478 — the picker's Level[] is written to all three level stats, `0`
			// for a class the actor does not have, and IE_LEVEL/IE_LEVEL2 swap on DualSwap (the
			// advancing class stored in IE_LEVEL2). LVL34-6, r2128.
			const swap = Boolean(check.dual && check.dual.newIdx === 1);
			const dest = swap ? [LEVEL_STATS[1], LEVEL_STATS[0], LEVEL_STATS[2]] : LEVEL_STATS;
			for (let i = 0; i < LEVEL_STATS.length; i++) actor.setBase(dest[i], picker.level2[i] ?? 0);
			// GUIScript.cpp:250–256,6171–6184 — SetPlayerStat rebuilds class
			// stats. Recompute once after the complete level layout is in place.
			actor.createDerivedStats?.();
			if (withSpellSlots) setupSpellSlots(actor, gameData, tables, classes);
		},
	};
}

/**
 * ReactivateBaseClass (LevelUp.py:515–610) — once the new class overtakes the old one, the
 * base class's abilities come back: the profs stored in the hi-bits of each proficiency stat,
 * the better THAC0 and saves, and the old class's spell slots (plus its re-learnable priest
 * spells).
 * — verified, unit-tested (r1689-wave10-effects-tail.test.js, r1895-levelup-reactivate.test.js).
 *
 * r1689 W10-ITEM-8: this law existed only in the authored Level Up window
 * (`GUIScripts/LevelUp.js`), so `eng.levelUp` (`levelUpActor`) computed `reactivatedClass` and
 * then threw it away — a core-only caller never got the base class back.
 *
 * The GUIScripts-only helpers (GameCheck's game family, GUIScript's ApplyEffect, Spellbook's
 * `GetPriestSpellTable`/`GetClassFlag`/`LearnPriestSpells`) are injected, like every other
 * `core/` → `GUIScripts/` boundary (rule 14); a missing one is reported, never silent.
 * `isBG2OrEE` is read the same way: absent is neither true nor false — a caller that reports
 * `isBG1` has answered it, and otherwise the proficiency limb is refused with a log
 * (LevelUp.py:532–533 asks `GameCheck.IsBG2OrEE()` unconditionally; W18-S3-02).
 * @param {{name: string, level: number}} reactivated the class to restore
 * @param {{isBG2OrEE?: boolean, isBG1?: boolean, applyNamedEffect?: Function,
 *   getPriestSpellTable?: Function, getClassFlag?: Function, learnPriestSpells?: Function}} [opts]
 * @returns {{name: string, level: number}|null} the restored class, or null on a refusal
 */
export function reactivateBaseClass(actor, gameData, tables, reactivated, opts = {}) {
	if (!reactivated?.name) return null;
	const { name, level } = reactivated;
	// LevelUp.py:532–533, :545–548 — upstream asks `GameCheck.IsBG2OrEE()` (bg2 | bg2ee,
	// GameCheck.py:39–40) itself. core/ cannot import GUIScripts/GameCheck.js (rule 14), so
	// the module's answer arrives as `opts.isBG2OrEE`; GameCheck's families are disjoint
	// (`IsBG1` is exactly "bg1", :30–31), so a caller that reports BG1 has answered this too.
	// Silence is *not* an answer: `=== true` used to turn an absent flag into "BG1", which
	// walked the eight bg1-only weapprof rows and wrote them with setBase instead of
	// ApplyEffect on BG2 — the wrong law, by the wrong mechanism, with no trace
	// (wave-18 W18-S3-02). `null` means "the game type is unknown" and refuses the limb below.
	let isBG2OrEE = typeof opts.isBG2OrEE === "boolean" ? opts.isBG2OrEE : null;
	if (isBG2OrEE === null && opts.isBG1 === true) isBG2OrEE = false;
	// LevelUp.py:524–527 — force the fact PCF to run, so the action bar rebuilds
	const classId = actor.getStat(IE.IE_CLASS);
	actor.setBaseNoPCF(IE.IE_CLASS, 0);
	actor.setBase(IE.IE_CLASS, classId);

	// LevelUp.py:529–550 — the stored proficiencies live in the hi three bits (level/2 picks)
	const profs = gameData.loadTable("weapprof", true);
	if (!profs) Log(LogLevel.ERROR, "LevelUp", "ReactivateBaseClass: weapprof is unavailable.");
	const offset = isBG2OrEE ? 8 : 0; // LevelUp.py:532–533 — skip bg1 weapprof.2da rows
	// Neither upstream limb may run on a guess: with no game-family answer the rows stay
	// stored (the same observable outcome as the ApplyEffect seam's absence below) and the
	// refusal is logged, where the silent BG1 arm used to be (rule 12, W18-S3-02).
	if (isBG2OrEE === null)
		Log(
			LogLevel.ERROR,
			"LevelUp",
			"ReactivateBaseClass: no GameCheck.IsBG2OrEE answer for {} (isBG1 is not true either); the base class's proficiencies stay stored only",
			name,
		);
	const rowCount = isBG2OrEE === null ? 0 : (profs?.getRowCount() ?? 0);
	for (let row = offset; row < rowCount; row++) {
		const stat =
			profs.queryFieldSigned(row, 0) + (opts.isBG1 === true ? IE.IE_PROFICIENCYBASTARDSWORD : 0);
		const value = actor.getStat(stat);
		const former = (value & 0x38) >> 3;
		if (former <= (value & 7)) continue;
		const restored = (former << 3) | former;
		if (!isBG2OrEE) {
			actor.setBase(stat, restored);
			continue;
		}
		if (typeof opts.applyNamedEffect !== "function") {
			Log(
				LogLevel.ERROR,
				"LevelUp",
				"ReactivateBaseClass: no ApplyEffect seam for proficiency {}; the base class's rank stays stored only",
				stat,
			);
			continue;
		}
		opts.applyNamedEffect(actor, "Proficiency", restored, stat); // GUIScript.cpp ApplyEffect
	}

	// LevelUp.py:552–557 — keep the better (lower) THAC0 of the two classes.
	// The read is `ThacoTable.GetValue(Classes[1]-1, Level[1]-1, GTV_INT)`: a **row index** of
	// the old class's CLASSID minus one, not a row name (LevelUp.py:131–132 fills `Classes` with
	// clastext CLASSIDs, and the two namespaces disagree — a DRUID reads the FIGHTER_THIEF row).
	// Ported verbatim (LVL34-1, r2128); an unresolvable row is a loud refusal (rule 12).
	const thac0 = gameData.loadTable("thac0", true);
	if (!thac0) Log(LogLevel.ERROR, "LevelUp", "ReactivateBaseClass: thac0 is unavailable.");
	const oldClassId = tables?.className2ID?.[name] ?? 0;
	const thac0Row = oldClassId - 1;
	if (!thac0) {
		// already reported above
	} else if (thac0Row < 0 || level < 1 || thac0Row >= (thac0.getRowCount?.() ?? 0))
		Log(
			LogLevel.WARNING,
			"LevelUp",
			"ReactivateBaseClass: no thac0 row {} for {} (class id {}, level {})",
			thac0Row,
			name,
			oldClassId,
			level,
		);
	else {
		const tmpThac0 = thac0.queryFieldSigned(thac0Row, level - 1);
		if (tmpThac0 < actor.getBase(IE.IE_TOHIT)) actor.ToHit.SetBase(tmpThac0);
	}

	// LevelUp.py:559–567 — and the better of each saving throw
	const saveRef = gameData.loadTable("classes", true)?.queryField(name, "SAVE");
	const saves = saveRef && saveRef !== "*" ? gameData.loadTable(saveRef, true) : null;
	if (!saves)
		Log(
			LogLevel.ERROR,
			"LevelUp",
			"ReactivateBaseClass: no saving-throw table for {} (SAVE {})",
			name,
			saveRef ?? "*",
		);
	for (let row = 0; saves && row < 5; row++) {
		const stat = IE.IE_SAVEVSDEATH + row;
		const value = saves.queryFieldSigned(row, level - 1);
		if (value < actor.getBase(stat)) actor.setBase(stat, value);
	}

	// LevelUp.py:569–601 — the old class's spell slots (and its re-learnable priest spells)
	const classSkills = gameData.loadTable("clskills", true);
	if (!classSkills) {
		Log(LogLevel.ERROR, "LevelUp", "ReactivateBaseClass: clskills is unavailable.");
		return reactivated;
	}
	const mage = classSkills.queryField(name, "MAGESPELL") ?? "*";
	const cleric = classSkills.queryField(name, "CLERICSPELL") ?? "*";
	const druid = classSkills.queryField(name, "DRUIDSPELL") ?? "*";
	if (mage === "*" && cleric === "*" && druid === "*") return reactivated;
	const wizard = mage !== "*";
	let table = mage;
	if (!wizard) {
		const divine = cleric !== "*" ? cleric : druid;
		if (typeof opts.getPriestSpellTable !== "function") {
			Log(
				LogLevel.ERROR,
				"LevelUp",
				"ReactivateBaseClass: no GetPriestSpellTable seam for {}; priest slots stay as they are",
				divine,
			);
			return reactivated;
		}
		table = opts.getPriestSpellTable(divine);
	}
	const slots = table ? gameData.loadTable(table, true) : null;
	if (!slots) {
		Log(LogLevel.ERROR, "LevelUp", "ReactivateBaseClass: spell table {} is unavailable.", table);
		return reactivated;
	}
	const book = actor.spellbook;
	if (!book) {
		Log(LogLevel.ERROR, "LevelUp", "ReactivateBaseClass: the actor has no spellbook.");
		return reactivated;
	}
	const type = wizard ? IE_SPELL_TYPE_WIZARD : IE_SPELL_TYPE_PRIEST;
	for (let i = 0; i < (wizard ? 9 : 7); i++) {
		const count = wizard
			? slots.queryFieldSigned(level - 1, i)
			: slots.queryFieldSigned(String(level), String(i + 1));
		if (count <= 0) continue;
		if (count > book.getMemorizableSpellsCount(type, i, true))
			book.setMemorizableSpellsCount(count, type, i);
		if (wizard) continue;
		// LevelUp.py:590–601 — re-learn what this class could cast at that level
		if (typeof opts.learnPriestSpells !== "function" || typeof opts.getClassFlag !== "function") {
			Log(
				LogLevel.ERROR,
				"LevelUp",
				"ReactivateBaseClass: no LearnPriestSpells/GetClassFlag seam; {} keeps its known priest spells only",
				name,
			);
			continue;
		}
		opts.learnPriestSpells(actor, i + 1, opts.getClassFlag(cleric !== "*" ? cleric : druid));
	}
	return reactivated;
}

/**
 * Atomic entry point for callers without the authored Level Up window.
 * `opts` carries the reactivation seams (see `reactivateBaseClass`) plus the game flags.
 */
export function levelUpActor(actor, gameData, tables, opts = {}) {
	const { commit, reactivatedClass, ...result } = prepareLevelUpActor(
		actor,
		gameData,
		tables,
		opts,
	);
	// LevelUp.py:161,472–483 — read both class progressions before writing
	// levels. Only bare core callers without GUI services use the slot helper.
	const saveSpells = commit && opts.prepareSpellChanges?.(actor, result.classes);
	// LevelUp.py:468–478 — SkillsSave precedes the level writes.
	if (commit) opts.saveAutomaticSkills?.(actor, result.classes);
	commit?.(!saveSpells);
	saveSpells?.();
	// LevelUp.py:485–491 — after the level write, the new class may have overtaken the old one
	result.reactivated = reactivatedClass
		? reactivateBaseClass(actor, gameData, tables, reactivatedClass, opts)
		: null;
	return result;
}
