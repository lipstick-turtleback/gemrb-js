// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/LUProfsSelection.py
// Purpose: Weapon-proficiency point allocation (level-up / chargen / dual-class).
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ButtonFlags, ButtonImage, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getGuiDictionary, getWindow } from "../core/GUI/GUIScriptInterface.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { IE } from "../includes/ie_stats.js";
import { applyNamedEffect, setSprites } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, setPlayerStat } from "./CharGenCommon.js";
import { addScrollbarProxy } from "./CommonWindow.js";
import { isAnyEE, isBG1, isBG2, isIWD1 } from "./GameCheck.js";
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

/** SetupProfsWindow's BG2/EE offset ladder (:83–163). The BG1/IWD1 branches are
 * pending (those games need profsmax/clasweap); a refusal logs (rule 12). */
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
	const column = profsColumnOf(pc, gameData, className, proftype, tables, table, svc);
	const twoWeaponIndex = table.getRowIndex("2WEAPON");
	const rows = [];
	for (let i = offset; i < table.getRowCount(); i++) {
		const name = table.queryFieldAsStrRef(i, 1);
		// SetupProfsWindow (:262–264) keeps invalid rows in their positions and
		// only subtracts them from ProfCount; the projection disables them.
		const valid = name > 0 && name <= 0x1000000;
		const profID = table.queryFieldUnsigned(i, 0);
		const max = Math.min(column >= 0 ? table.queryFieldUnsigned(i, column) || 0 : 0, 5);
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
			current,
			base: current,
			valid,
		});
	}
	return rows;
}

/**
 * ProfsColumn (LUProfsSelection.py:228–241): which weapprof column caps this PC's
 * proficiencies.
 *
 * `ClassWeaponsTable` is set by `SetupProfsWindow` itself, and only for IWD1/BG1
 * (`:167–173`). The port used to gate this branch on the *game data* carrying a `clasweap.2da`
 * instead, so a BG2/EE install that ships or mods one took the pre-IWD2 path and a kitted PC got
 * its base class's per-weapon ceiling and assignable budget instead of the kit's (wave-17 S6-13).
 * With the table, upstream's column is clasweap's **row ordinal** for the class — the two tables
 * are class-ordered, and the ordinal indexes weapprof (`:231–232`). Without it, a kitted,
 * single-classed, non-dual-class PC is capped by the kit's own column — kitlist.2da `PROFICIENCY`
 * (column 5 in the C++ reader's numbering), a column *index* into weapprof.
 */
export function profsColumnOf(pc, gameData, className, proftype, tables, weapprof, svc = null) {
	const classColumn = weapprof.getColumnIndex(className === "SORCERER" ? "MAGE" : className);
	// :167–173, then :231–232 — the branch exists only on the two pre-IWD2 games, and its column
	// is the class's clasweap row.
	if (isIWD1(svc) || isBG1(svc)) {
		const classWeapons = gameData.loadTable("clasweap");
		if (classWeapons) return classWeapons.getRowIndex(className);
	}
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
 * SetupProfsWindow (LUProfsSelection.py:60–313) for BG2/EE. Builds the row set,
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
	const offsets = OFFSETS[proftype];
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
	if (proftype === LUPROFS_TYPE_CHARGEN) {
		const charGenWindow = getWindow(0, "GUICG");
		if (charGenWindow) positionCharGenWin(window, charGenWindow);
		else Log(LogLevel.WARNING, "LUProfsSelection", "chargen main GUICG window 0 is unavailable");
		window.getControl(offsets.textarea)?.setText(getString(9588));
	}
	// CommonTables.py:41–54 — the shared 2DA cache is the module's own globals; the helpers
	// resolve it themselves when the bag is omitted (r2090).
	const classTables = null;
	// Class name (:176–184): a dual-class window cannot read the class being
	// switched to, so the caller passes classid.
	const className = classid
		? getClassRowName(classid, "class", classTables)
		: getClassRowName(pc.getStat(IE.IE_CLASS), "class", classTables);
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
	const rate = profsTable?.queryFieldSigned(className, "RATE") ?? 4;

	// Point budget (:188–218): sum(level1)==0 means generation (chargen/dual),
	// FIRST_LEVEL points; multiclass splits among the classes, single classes
	// floor-divide the level difference by the class rate.
	const sum1 = level1.reduce((a, b) => a + b, 0);
	let pointsLeft = sum1 === 0 ? (profsTable?.queryFieldSigned(className, "FIRST_LEVEL") ?? 0) : 0;
	const isMulti = isMultiClassed(pc, 1, classTables);
	let profIndex = 0;
	if (isMulti[0] > 1) {
		if (sum1 === 0) {
			// exact formula unknown upstream (:196–198), mirrored verbatim
			pointsLeft += Math.trunc(level2.reduce((a, b) => a + b, 0) / isMulti[0] / rate);
		} else {
			let bestRate = 100;
			for (const cls of isMulti.slice(1)) {
				if (!cls) break;
				const clsName = getClassRowName(cls, "class", classTables);
				const clsRate = profsTable?.queryFieldSigned(clsName, "RATE") ?? 4;
				if (clsRate < bestRate) {
					bestRate = clsRate;
					profIndex = isMulti.slice(1).indexOf(cls);
				}
			}
			pointsLeft += Math.trunc(level2[profIndex] / rate) - Math.trunc(level1[profIndex] / rate);
		}
	} else {
		if (isDualSwap(pc, null, classTables)) profIndex = 1;
		pointsLeft += Math.trunc(level2[profIndex] / rate) - Math.trunc(level1[profIndex] / rate);
	}

	// Cap the budget to what is actually assignable (:272–283).
	let assignable = 0;
	for (const r of rows) if (r.valid) assignable += Math.max(0, r.max - r.current);
	if (pointsLeft > assignable) pointsLeft = assignable;
	svc.setVar?.("ProfsPointsLeft", pointsLeft);

	// ProfCount (:264–266): rows minus the visible buttons, minus invalid rows.
	const { num } = offsets;
	const invalidCount = rows.filter((r) => !r.valid).length;
	const profCount = rows.length - num - invalidCount;

	let topIndex = 0;
	const area = window.getControl(offsets.textarea);
	/** ProfsRedraw (:339–373): disable/no-image on unusable rows, labels, stars,
	 * the points sum label; returns the scrollbar's adjusted start value. */
	const redraw = () => {
		window.getControl(0x10000000 + offsets.sum)?.setText(String(pointsLeft));
		const skipProfs = [];
		for (let i = 0; i < num; i++) {
			const r = rows[topIndex + i];
			const plus = window.getControl(i * 2 + offsets.button1);
			const minus = window.getControl(i * 2 + offsets.button1 + 1);
			if (!r || r.max === 0) {
				plus?.setState(ButtonState.DISABLED);
				minus?.setState(ButtonState.DISABLED);
				plus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
				minus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
				if (i === 0 || skipProfs.includes(i - 1)) skipProfs.push(i);
			} else {
				plus?.setState(ButtonState.UNPRESSED);
				minus?.setState(ButtonState.UNPRESSED);
				plus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
				minus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			}
			window.getControl(0x10000000 + offsets.label + i)?.setText(r?.valid ? getString(r.name) : "");
			for (let j = 0; j < 5; j++) {
				const star = window.getControl(i * 5 + j + offsets.star);
				// Star.SetSprites("GUIPFC", 0,0,0,0,0) (:365) — one GUIPFC frame for every
				// button state, re-set on each redraw (GemRB.Button_SetSprites,
				// GUIScript.cpp:2386–2419; it logs its own missing-BAM error).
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
				if (r?.valid) area?.setText(getString(r.desc));
			});
		}
		const plus = window.getControl(i * 2 + offsets.button1);
		const minus = window.getControl(i * 2 + offsets.button1 + 1);
		plus?.setAction(ControlAction.Click, () => {
			// ProfsLeftPress (:399–427): description first, then spend.
			const r = rows[topIndex + i];
			if (r?.valid) area?.setText(getString(r.desc));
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
			if (r?.valid) area?.setText(getString(r.desc));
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
	const sb = scroll ? window.getControl(offsets.scrollbar) : null;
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
			const proficiencyEffect = isBG2(svc) || isAnyEE(svc);
			for (const r of rows) {
				let saveProf = r.current;
				if (proftype === LUPROFS_TYPE_CHARGEN && proficiencyEffect) {
					actor.fxqueue.removeAllEffectsWithParam("Proficiency", r.profID);
				} else if (proftype !== LUPROFS_TYPE_DUALCLASS) {
					saveProf = (actor.getStat(r.profID) & 0x38) | saveProf;
				} else {
					saveProf = ((actor.getStat(r.profID) & 0x07) << 3) | saveProf;
				}
				setPlayerStat(svc, actor, r.profID, saveProf);
				if (proficiencyEffect && proftype !== LUPROFS_TYPE_DUALCLASS && saveProf) {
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
		null,
		BG2_PROFS_TABLE_OFFSET,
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
