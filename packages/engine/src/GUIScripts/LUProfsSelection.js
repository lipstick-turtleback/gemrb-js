// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/LUProfsSelection.py
// Purpose: Weapon-proficiency point allocation (level-up / chargen / dual-class).
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getGuiDictionary, getWindow } from "../core/GUI/GUIScriptInterface.js";
import { profsPointsForGeneration, profsPointsFromLevels, profsRowValue } from "../core/LevelUp.js";
import { corrects, gameProfile, textRef } from "../games/index.js";
import { applyNamedEffect, setSprites } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, setPlayerStat } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { addScrollbarProxy, alignPointRows } from "./CommonWindow.js";
import { showHint } from "./Descriptions.js";
import { isAnyEE, isBG1, isBG2, isIWD1, usesBG2GUI } from "./GameCheck.js";
import {
	getClassRowName,
	getKitIndex,
	isDualClassedDetailed,
	isDualSwap,
	isMultiClassed,
} from "./GUICommon.js";

/** LUPROFS_TYPE_* (LUProfsSelection.py:20–22). */
export const LUPROFS_TYPE_LEVELUP = 1;
export const LUPROFS_TYPE_DUALCLASS = 2;
export const LUPROFS_TYPE_CHARGEN = 4;

const FIRST_RANK_TEXT = 32116; // BG2:EE dialog.tlk
const BG2_PROFS_TABLE_OFFSET = 8;
let profsTableOffset = 0; // LUProfsSelection.py:44,73

/** ProfsNullify (LUProfsSelection.py:453–459), before the chargen overview. */
export function nullifyProfs(gameData) {
	const table = gameData.loadTable("weapprof");
	if (!table) {
		Log(LogLevel.ERROR, "LUProfsSelection", "ProfsNullify: weapprof table is unavailable");
		return;
	}
	const vars = getGuiDictionary();
	for (let i = 0; i <= table.getRowCount() - profsTableOffset; i++) {
		vars.set(`Prof ${i}`, 0);
		vars.set(`ProfBase ${i}`, 0);
	}
}

/** LUProfsSelection.py:77–161 — shared control IDs and game-specific variants. */
const OFFSETS = {
	[LUPROFS_TYPE_LEVELUP]: {
		sum: 36,
		button1: 1,
		star: 48,
		label: 24,
		press: 112,
		num: 7,
		textarea: 110,
		scrollbar: 108,
	},
	[LUPROFS_TYPE_DUALCLASS]: {
		sum: 40,
		button1: 50,
		star: 0,
		label: 41,
		press: 66,
		num: 8,
		textarea: 74,
		scrollbar: 78,
	},
	[LUPROFS_TYPE_CHARGEN]: {
		sum: 9,
		button1: 11,
		star: 27,
		label: 1,
		press: 69,
		num: 8,
		textarea: 68,
		scrollbar: 78,
	},
};

/** The heading "Proficiency Slots" of the Enhanced Edition's pages. */
const TITLES = {
	[LUPROFS_TYPE_LEVELUP]: 38,
	[LUPROFS_TYPE_DUALCLASS]: 39,
	[LUPROFS_TYPE_CHARGEN]: 0,
};

function proficiencyControls(type, svc) {
	const base = OFFSETS[type];
	if (type === LUPROFS_TYPE_LEVELUP) {
		if (isBG1(svc)) return { ...base, press: 17, num: 8, textarea: 42 };
		if (isIWD1(svc))
			return {
				...base,
				press: -1,
				num: 15,
				textarea: 42,
				second: { button1: 150, star: 115, label: 108, step: 1 },
			};
	}
	if (type === LUPROFS_TYPE_DUALCLASS) {
		if (isBG1(svc)) return { ...base, press: -1, scrollbar: null };
		if (isIWD1(svc))
			return {
				...base,
				press: -1,
				num: 15,
				scrollbar: null,
				second: { button1: 78, star: 92, label: 126, step: 2 },
			};
	}
	return base;
}

// LUProfsSelection.py:284–304,335–369 — the same control IDs must be
// used when binding clicks and painting IWD's second column.
function rowControls(offsets, i) {
	const second = i >= 8 && offsets.second;
	const group = second || offsets;
	const row = second ? i - 8 : i;
	return {
		plus: group.button1 + row * 2,
		label: 0x10000000 + group.label + row * (group.step ?? 1),
		star: group.star + row * 5,
	};
}

/** SetupProfsWindow's weapprof.2da rows (:234–279) with the per-type "current
 * stars" law (:251–261): level-up reads the actor, chargen and dual-class start
 * at zero (a ranger always gets 2 points in two-weapon style), and sorcerer
 * borrows the mage column (:236–238). */
function buildRows(
	pc,
	gameData,
	className,
	proftype,
	tables = null,
	offset = BG2_PROFS_TABLE_OFFSET,
	svc = null,
) {
	const table = gameData.loadTable("weapprof");
	if (!table) return null;
	// LUProfsSelection.py:222–241,265–282,408–417. In classic games
	// clasweap controls eligibility and budget, profsmax limits each press.
	const classic = isBG1(svc) || isIWD1(svc);
	const classWeapons = classic ? gameData.loadTable("clasweap") : null;
	const maxima = classic ? gameData.loadTable("profsmax") : null;
	const classRow = className === "SORCERER" ? "MAGE" : className;
	const column = profsColumnOf(pc, gameData, classRow, proftype, tables, table, svc, classWeapons);
	const pressCap = maxima?.queryFieldSigned(
		classRow,
		proftype === LUPROFS_TYPE_CHARGEN ? "FIRST_LEVEL" : "OTHER_LEVELS",
	);
	const twoWeaponIndex = table.getRowIndex("2WEAPON");
	const rows = [];
	for (let i = offset; i < table.getRowCount(); i++) {
		const name = table.queryFieldAsStrRef(i, 1);
		// SetupProfsWindow (:262–264) keeps invalid rows in their positions and
		// only subtracts them from ProfCount; the projection disables them.
		const valid = name > 0 && name <= 0x1000000;
		// LUProfsSelection.py:249–258,433–437 — BG1 stores relative IDs.
		const profID =
			table.queryFieldUnsigned(i, 0) + (isBG1(svc) ? IE.IE_PROFICIENCYBASTARDSWORD : 0);
		const capacity = classWeapons
			? classWeapons.queryFieldSigned(column, table.getRowName(i - offset))
			: column >= 0
				? table.queryFieldUnsigned(i, column)
				: 0;
		const max = capacity > 0 && valid ? Math.min(pressCap ?? capacity, 5) : 0;
		const current =
			proftype === LUPROFS_TYPE_LEVELUP
				? pc.getStat(profID) & 0x07
				: i === twoWeaponIndex && className.split("_").includes("RANGER")
					? 2
					: 0;
		rows.push({
			profID,
			name,
			desc: table.queryFieldAsStrRef(i, 2),
			max,
			capacity,
			current,
			base: current,
			valid,
		});
	}
	return rows;
}

// DualClass.py:464–471, LUProfsSelection.py:429–448 — save the old
// ranks in bits 3–5. Without a picker only automatic starting ranks apply.
export function saveDualClassProfs(actor, className, svc, picks = null) {
	const offset = usesBG2GUI(svc) ? BG2_PROFS_TABLE_OFFSET : 0;
	const rows =
		picks ??
		buildRows(
			actor,
			svc.gameData,
			className,
			LUPROFS_TYPE_DUALCLASS,
			getCommonTables(),
			offset,
			svc,
		);
	if (!rows) {
		Log(LogLevel.WARNING, "LUProfsSelection", "Cannot store old ranks without weapprof.2da");
		return;
	}
	for (const { profID, current } of rows) {
		const old = actor.getStat(profID) & 7;
		setPlayerStat(svc, actor, profID, (old << 3) | current);
	}
}

/**
 * ProfsColumn (LUProfsSelection.py:228–241): which weapprof column caps this PC's
 * proficiencies.
 *
 * `ClassWeaponsTable` is set by `SetupProfsWindow` itself, and only for IWD1/BG1
 * (`:167–173`). The port used to gate this branch on the *game data* carrying a `clasweap.2da`
 * instead, so a BG2/EE install that ships or mods one took the pre-IWD2 path and a kitted PC got
 * its base class's per-weapon ceiling and assignable budget instead of the kit's (wave-17 S6-13).
 * With the table, upstream's column is clasweap's **row ordinal** for the class.
 * Each proficiency name selects a column in that row (`:268–272`). Without it, a kitted,
 * single-classed, non-dual-class PC is capped by the kit's own column — kitlist.2da `PROFICIENCY`
 * (column 5 in the C++ reader's numbering), a column *index* into weapprof.
 */
export function profsColumnOf(
	pc,
	gameData,
	className,
	proftype,
	tables,
	weapprof,
	svc = null,
	classWeapons = isIWD1(svc) || isBG1(svc) ? gameData.loadTable("clasweap") : null,
) {
	const classColumn = weapprof.getColumnIndex(className === "SORCERER" ? "MAGE" : className);
	// :167–173, then :231–232 — the branch exists only on the two pre-IWD2 games, and its column
	// is the class's clasweap row.
	if (classWeapons) return classWeapons.getRowIndex(className);
	const kit = getKitIndex(pc, tables);
	if (!kit) return classColumn;
	const multi = isMultiClassed(pc, 1, tables);
	const dual = isDualClassedDetailed(pc, true, tables);
	// "don't want to worry about kitted multis", and dualclass keeps the old kit
	if (proftype === LUPROFS_TYPE_DUALCLASS || multi[0] >= 2 || (dual[0] !== 0 && dual[0] !== 3))
		return classColumn;
	const kitColumn = tables?.KitList?.queryFieldSigned(kit, "PROFICIENCY") ?? -1;
	if (kitColumn < 0 || kitColumn >= weapprof.getColumnCount()) {
		Log(
			LogLevel.WARNING,
			"LUProfsSelection",
			"ProfsColumn: kit {} has no usable PROFICIENCY column ({}), using the class column",
			kit,
			kitColumn,
		);
		return classColumn;
	}
	return kitColumn;
}

/**
 * SetupProfsWindow (LUProfsSelection.py:51–313) for BG1, IWD and BG2/EE. Builds the row set,
 * computes the point budget (:189–283), binds the +/-/press/star/label controls
 * (:284–303) and the scrollbar (:306–312), and returns the selection state the
 * caller redraws and saves through ProfsSave (:429–451).
 * @param {number[]} level1 current levels, @param {number[]} level2 target levels
 * @param {number} classid dual-class target class id (0 = the actor's own class)
 * @param {boolean} scroll wire the scrollbar (:86,109,122,137,149,160); non-EE callers pass false
 * @param {number} profTableOffset first weapprof row (:73); 8 for BG2/EE, 0 for the rest
 * @returns selection state or null (logged refusal, rule 12)
 * — the `scroll`/`profTableOffset` parameters verified, unit-tested (r1908-profs-offset.test.js)
 */
export function setupProfsWindow(
	pc,
	proftype,
	window,
	callback,
	level1 = [0, 0, 0],
	level2 = [1, 1, 1],
	classid = 0,
	scroll = true,
	profTableOffset = BG2_PROFS_TABLE_OFFSET,
	svc = {},
) {
	const { gameData, getString } = svc;
	svc.setVar?.("ProfsPointsLeft", 0);
	const offsets = proficiencyControls(proftype, svc);
	if (!offsets || !window || !gameData) {
		Log(
			LogLevel.WARNING,
			"LUProfsSelection",
			"SetupProfsWindow: type {} is not ported for this game or the window is missing",
			proftype,
		);
		return null;
	}
	// :73 — every row lookup below (and ProfsNullify) starts at this offset.
	profsTableOffset = profTableOffset;
	if (proftype === LUPROFS_TYPE_CHARGEN && !isBG1(svc)) {
		const charGenWindow = getWindow(0, "GUICG");
		if (charGenWindow) positionCharGenWin(window, charGenWindow);
		else Log(LogLevel.WARNING, "LUProfsSelection", "chargen main GUICG window 0 is unavailable");
	}
	// Port deviation (owner directive, rule 25; DOTS-1): 9588 and every weapon description of
	// BG2:EE end in <DOTS1>…<DOTS5>, one line per rank. GemRB sets none of them, so the lines
	// were blank; the texts lie together at 32116–32120, "Proficient (1 slot)" to "Grand
	// Master (5 slots)", and agree with the shipped wspecial.2da.
	if (corrects(svc, "DOTS-1")) {
		for (let slots = 1; slots <= 5; slots++)
			svc.SetToken?.(`DOTS${slots}`, getString(textRef(svc, FIRST_RANK_TEXT + slots - 1)));
	}
	if (corrects(svc, "POINTROWS-1")) {
		const rows = Array.from({ length: offsets.num }, (_, i) => {
			const { plus, label, star } = rowControls(offsets, i);
			const others = [0, 1, 2, 3, 4].map((j) => star + j);
			return { plus, minus: plus + 1, name: [label, offsets.press + i], others };
		});
		alignPointRows(window, rows, {
			title: 0x10000000 + TITLES[proftype],
			sum: 0x10000000 + offsets.sum,
			scrollbar: offsets.scrollbar,
			shift:
				{
					[LUPROFS_TYPE_LEVELUP]: gameProfile(svc).levelUpShift,
					[LUPROFS_TYPE_DUALCLASS]: gameProfile(svc).dualClassShift,
					[LUPROFS_TYPE_CHARGEN]: gameProfile(svc).creationShift,
				}[proftype] ?? null,
			barMiddle:
				{
					[LUPROFS_TYPE_LEVELUP]: gameProfile(svc).barMiddles?.levelUp,
					[LUPROFS_TYPE_CHARGEN]: gameProfile(svc).barMiddles?.creation,
				}[proftype] ?? null,
		});
	}
	// Every chargen and dual-class arm opens with 9588 (LUProfsSelection.py:125–161); the port
	// gave it to the classic dual-class pages only, so BG2's had an empty text box (DUALHINT-1).
	if (proftype === LUPROFS_TYPE_CHARGEN || proftype === LUPROFS_TYPE_DUALCLASS) {
		showHint(window.getControl(offsets.textarea), getString(textRef(svc, 9588)), svc);
	}
	// LUProfsSelection.py:176–188,228–241 — a pending class switch
	// supplies classid. Once switched, use the active class for rate and caps.
	const classTables = getCommonTables();
	const dual = isDualClassedDetailed(pc, true, classTables);
	const className = classid
		? getClassRowName(classid, "class", classTables)
		: dual[0]
			? dual[2]
			: getClassRowName(pc, -1, classTables);
	if (!className) {
		Log(LogLevel.WARNING, "LUProfsSelection", "SetupProfsWindow: no class row for the actor");
		return null;
	}
	const rows = buildRows(pc, gameData, className, proftype, classTables, profTableOffset, svc);
	if (!rows) {
		Log(LogLevel.WARNING, "LUProfsSelection", "SetupProfsWindow: weapprof.2da is missing");
		return null;
	}
	const profsTable = gameData.loadTable("profs");
	// ProfsTable.GetValue(ClassName, "RATE", GTV_INT) (:187) — the shared signed reader and the
	// shared floor arithmetic (core/LevelUp.js): one home for both the record page and the
	// engine's own level-up, so the two cannot drift again (LVL34-2/3, r2128).
	const rate = profsRowValue(profsTable, className, "RATE");

	// Point budget (:188–218): sum(level1)==0 means generation (chargen/dual),
	// FIRST_LEVEL points; multiclass splits among the classes, single classes
	// floor-divide the level difference by the class rate.
	const sum1 = level1.reduce((a, b) => a + b, 0);
	let pointsLeft = sum1 === 0 ? profsRowValue(profsTable, className, "FIRST_LEVEL") : 0;
	const isMulti = isMultiClassed(pc, 1, classTables);
	let profIndex = 0;
	if (isMulti[0] > 1) {
		if (sum1 === 0) {
			// :198 — "don't give too many points; exact formula unknown, but this works"
			pointsLeft += profsPointsForGeneration(level2, isMulti[0], rate);
		} else {
			let bestRate = 100;
			for (const cls of isMulti.slice(1)) {
				if (!cls) break;
				const clsName = getClassRowName(cls, "class", classTables);
				const clsRate = profsRowValue(profsTable, clsName, "RATE");
				if (clsRate > 0 && clsRate < bestRate) {
					bestRate = clsRate;
					profIndex = isMulti.slice(1).indexOf(cls);
				}
			}
			pointsLeft += profsPointsFromLevels(level1, level2, rate, profIndex);
		}
	} else {
		if (isDualSwap(pc, null, classTables)) profIndex = 1;
		pointsLeft += profsPointsFromLevels(level1, level2, rate, profIndex);
	}

	// Cap the budget to what is actually assignable (:272–283).
	let assignable = 0;
	for (const r of rows) if (r.valid) assignable += Math.max(0, r.capacity - r.current);
	if (pointsLeft > assignable) pointsLeft = assignable;
	svc.setVar?.("ProfsPointsLeft", pointsLeft);

	// ProfCount (:264–266): rows minus the visible buttons, minus invalid rows.
	const { num } = offsets;
	const invalidCount = rows.filter((r) => !r.valid).length;
	const profCount = rows.length - num - invalidCount;

	let topIndex = 0;
	let area = window.getControl(offsets.textarea);
	/** ProfsRedraw (:339–373): disable/no-image on unusable rows, labels, stars,
	 * the points sum label; returns the scrollbar's adjusted start value. */
	const redraw = () => {
		window.getControl(0x10000000 + offsets.sum)?.setText(String(pointsLeft));
		const skipProfs = [];
		for (let i = 0; i < num; i++) {
			const r = rows[topIndex + i];
			const controls = rowControls(offsets, i);
			const plus = window.getControl(controls.plus);
			const minus = window.getControl(controls.plus + 1);
			if (!r || r.max === 0) {
				plus?.setState(ButtonState.DISABLED);
				minus?.setState(ButtonState.DISABLED);
				plus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
				minus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
				if ((isBG2(svc) || isAnyEE(svc)) && (i === 0 || skipProfs.includes(i - 1)))
					skipProfs.push(i);
			} else {
				plus?.setState(ButtonState.UNPRESSED);
				minus?.setState(ButtonState.UNPRESSED);
				plus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
				minus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			}
			window.getControl(controls.label)?.setText(r?.valid ? getString(r.name) : "");
			for (let j = 0; j < 5; j++) {
				const star = window.getControl(controls.star + j);
				// Star.SetSprites("GUIPFC", 0,0,0,0,0) (:365) — one GUIPFC frame for every
				// button state, re-set on each redraw (GemRB.Button_SetSprites,
				// GUIScript.cpp:2387–2420; it logs its own missing-BAM error).
				setSprites(svc, star, "GUIPFC", 0, 0, 0, 0, 0);
				star?.setFlags(ButtonFlags.NO_IMAGE, r && r.current > j ? BitOp.NAND : BitOp.OR);
			}
		}
		return skipProfs.length ? topIndex + skipProfs[skipProfs.length - 1] + 1 : topIndex;
	};

	// Control bindings (:284–303): press column → description (ProfsJustPress
	// :375–380), +/- pairs (:381–427) with the callback after each change.
	for (let i = 0; i < num; i++) {
		if (offsets.press !== -1) {
			window.getControl(offsets.press + i)?.setAction(ControlAction.Click, () => {
				const r = rows[topIndex + i];
				if (r?.valid) showHint(area, getString(r.desc), svc);
			});
		}
		const controls = rowControls(offsets, i);
		const plus = window.getControl(controls.plus);
		const minus = window.getControl(controls.plus + 1);
		plus?.setAction(ControlAction.Click, () => {
			// ProfsLeftPress (:399–427): description first, then spend.
			const r = rows[topIndex + i];
			if (r?.valid) showHint(area, getString(r.desc), svc);
			if (pointsLeft === 0) return;
			if (!r || !r.valid || r.current >= r.max) return;
			r.current++;
			pointsLeft--;
			svc.setVar?.("ProfsPointsLeft", pointsLeft);
			redraw();
			callback?.();
		});
		minus?.setAction(ControlAction.Click, () => {
			// ProfsRightPress (:381–397): description first, then refund to base.
			const r = rows[topIndex + i];
			if (r?.valid) showHint(area, getString(r.desc), svc);
			if (!r || r.current <= 0 || r.current <= r.base) return;
			r.current--;
			pointsLeft++;
			svc.setVar?.("ProfsPointsLeft", pointsLeft);
			redraw();
			callback?.();
		});
		// LUProfsSelection.py:296–304 — holding either adjustment repeats.
		plus?.setActionInterval(200);
		minus?.setActionInterval(200);
	}

	// Scrollbar (:306–312): OnChange → ProfsRedraw, the proxy over the press
	// column, then the top-index range.
	// :86–160 — the `if (scroll)` guards only decide whether ProfsScrollBar exists; without it
	// the press column still works and only the bar is skipped.
	const sb = scroll && offsets.scrollbar !== null ? window.getControl(offsets.scrollbar) : null;
	if (sb?.bindDictVariable) {
		sb.setAction(ControlAction.ValueChange, () => {
			topIndex = Math.max(0, Math.min(profCount, sb.value));
			redraw();
		});
		if (offsets.press !== -1 && window.getControl(offsets.press)) {
			addScrollbarProxy(window, sb, window.getControl(offsets.press));
		}
		const initialValue = redraw();
		sb.bindDictVariable("ProfsTopIndex", initialValue, [0, Math.max(0, profCount)]);
	} else {
		redraw();
	}

	return {
		rows,
		className,
		get pointsLeft() {
			return pointsLeft;
		},
		/** ProfsSave (:429–451): BG2/EE dispel/reapply, dual-class back bits, SetPlayerStat. */
		save(actor) {
			if (proftype === LUPROFS_TYPE_DUALCLASS)
				return saveDualClassProfs(actor, className, svc, rows);
			const proficiencyEffect = isBG2(svc) || isAnyEE(svc);
			for (const r of rows) {
				let saveProf = r.current;
				if (proftype === LUPROFS_TYPE_CHARGEN && proficiencyEffect) {
					actor.fxqueue.removeAllEffectsWithParam("Proficiency", r.profID);
				} else {
					saveProf = (actor.getStat(r.profID) & 0x38) | saveProf;
				}
				setPlayerStat(svc, actor, r.profID, saveProf);
				if (proficiencyEffect && saveProf) {
					applyNamedEffect(actor, "Proficiency", saveProf, r.profID);
				}
			}
		},
		/** ProfsNullify (:453–459): reset every row to its base stars. */
		nullify() {
			let spent = 0;
			for (const r of rows) {
				spent += r.current - r.base;
				r.current = r.base;
			}
			pointsLeft += spent;
			svc.setVar?.("ProfsPointsLeft", pointsLeft);
			redraw();
		},
		redraw,
		/** Port addition (LEVELROOM-1): the weapons are described in `other`, which opens with the first one. */
		describeIn(other) {
			area = other;
			const start = rows.slice(topIndex).find((r) => r.valid && r.max > 0);
			if (start) showHint(area, getString(start.desc), svc);
		},
	};
}

/** Allocation state for a caller that wires its own controls (kept for the
 * LevelUp window until it moves onto setupProfsWindow). `svc` is optional and only names the game
 * (the clasweap branch is IWD1/BG1-only). */
export function setupProfsSelection(pc, gameData, className, profPoints, svc = null) {
	const rows = buildRows(
		pc,
		gameData,
		className,
		LUPROFS_TYPE_LEVELUP,
		getCommonTables(),
		isBG1(svc) || isIWD1(svc) ? 0 : BG2_PROFS_TABLE_OFFSET,
		svc,
	);
	if (!rows) return null;
	let pointsLeft = profPoints;
	return {
		rows,
		get pointsLeft() {
			return pointsLeft;
		},
		increment(idx) {
			const r = rows[idx];
			if (!r || !r.valid || r.max <= 0 || pointsLeft <= 0 || r.current >= r.max) return false;
			r.current++;
			pointsLeft--;
			return true;
		},
		decrement(idx) {
			const r = rows[idx];
			if (!r || !r.valid || r.current <= 0 || r.current <= r.base) return false;
			r.current--;
			pointsLeft++;
			return true;
		},
		save(actor) {
			for (const r of rows) {
				const old = actor.getStat(r.profID) & 0x38;
				actor.setBase(r.profID, old | r.current);
			}
		},
	};
}
