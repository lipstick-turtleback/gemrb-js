// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/LUSkillsSelection.py
// Purpose: Thief skill allocation sub-window (shared with LevelUp / chargen / dualclass).
// Readiness: partial
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp, validSignedNumber } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getGuiDictionary, registerScriptableControl } from "../core/GUI/GUIScriptInterface.js";
import { corrects, gameProfile } from "../games/index.js";
import { getPlayerStat } from "../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "./CommonTables.js";
import { addScrollbarProxy, alignPointRows } from "./CommonWindow.js";
import { showHint } from "./Descriptions.js";
import { isAnyEE, isBG2, isIWD2, isPST } from "./GameCheck.js";
import { createView, ViewType } from "./GUIClasses.js";
import {
	getClassRowName,
	getKitIndex,
	getKitRowName,
	isDualClassedDetailed,
	isMultiClassed,
	isNamelessOne,
} from "./GUICommon.js";

/** LUSkillsSelection.py:15–17 — selection type flags. */
export const LUSKILLS_TYPE_LEVELUP = 1;
export const LUSKILLS_TYPE_CHARGEN = 2;
export const LUSKILLS_TYPE_DUALCLASS = 4;
/** LUSKILLS_MAX (:18) — a skill caps at 250. */
export const LUSKILLS_MAX = 250;

/** SkillsNullify (LUSkillsSelection.py:426–433), before the chargen overview. */
export function nullifySkills(gameData, pc = null) {
	const table = gameData.loadTable("skills");
	if (!table) {
		Log(LogLevel.ERROR, "LUSkillsSelection", "SkillsNullify: skills table is unavailable");
		return;
	}
	const vars = getGuiDictionary();
	for (let i = 0; i < table.getRowCount(); i++) {
		vars.set(`Skill ${i}`, 0);
		vars.set(`SkillBase ${i}`, 0);
		if (pc) pc.setBase(table.queryFieldUnsigned(i, "ID"), 0);
	}
}

/** Untyped Table.GetValue returns numbers for numeric entries (GUIScript.cpp:658–669). */
function skillRule(table, row, column) {
	const text = table.queryField(row, column);
	const { ok, val } = validSignedNumber(text);
	return ok ? val : text;
}

// LUSkillsSelection.py:241–258 — manual skill allocation takes precedence.
function manualSkillIndex(classes, classSkills) {
	return classes.findIndex(({ name }) => {
		const ref = classSkills?.queryField?.(name, "THIEFSKILL");
		return ref && ref !== "*";
	});
}

// LUSkillsSelection.py:298–318 — ranger and bard skill values are
// absolute, keyed by each component's target level and the skill row name.
function automaticSkills(classes, services, skillsTable, classSkills) {
	const rows = [];
	for (const { name, newLevel } of classes) {
		for (const column of ["RANGERSKILL", "BARDSKILL"]) {
			const ref = classSkills?.queryField?.(name, column);
			if (!ref || ref === "*") continue;
			const special = services.gameData.loadTable(ref, true);
			if (!special) {
				Log(LogLevel.WARNING, "LUSkillsSelection", "special skills table {} missing", ref);
				break;
			}
			for (let c = 0; c < special.getColNamesCount(); c++) {
				const skill = special.getColumnName(c);
				const index = skillsTable.getRowIndex(skill);
				if (index >= 0) rows.push([index, special.queryFieldSigned(String(newLevel), skill)]);
			}
			break;
		}
	}
	return rows;
}

// LUSkillsSelection.py:417–424 — only positive values are committed.
function saveSkill(pc, table, index, value) {
	if (value > 0) pc.setBase(table.queryFieldUnsigned(table.getRowName(index), "ID"), value);
}

/** LevelUp.py:460, LUSkillsSelection.py:241–265,298–318. For advancement
 * without a window, preserve manual skills and apply only table grants. */
export function saveAutomaticSkills(pc, classes, services) {
	const classSkills = services.gameData.loadTable("clskills", true);
	if (!classSkills) {
		Log(LogLevel.WARNING, "LUSkillsSelection", "clskills.2da missing during level-up");
		return;
	}
	if (manualSkillIndex(classes, classSkills) >= 0) return;
	const table = services.gameData.loadTable("skills", true);
	if (!table) {
		Log(LogLevel.WARNING, "LUSkillsSelection", "skills.2da missing during level-up");
		return;
	}
	for (const [index, value] of automaticSkills(classes, services, table, classSkills))
		saveSkill(pc, table, index, value);
}

/**
 * The controls of each row: counted from the first one, as upstream does, or listed one by one in the profile of a game that has
 * more rows than that. IWD:EE has seven, whose numbers follow no order (SKILLROW7-1).
 */
function skillRows(offsets, listed) {
	const rows = listed ?? {
		names: Array.from({ length: offsets.num }, (_, i) => offsets.name + i * offsets.labelIncrement),
	};
	return rows.names.map((name, i) => ({
		name: 0x10000000 + name,
		points: 0x10000000 + (listed?.points[i] ?? offsets.points + i * offsets.labelIncrement),
		press: listed?.press[i] ?? offsets.press + i,
		pair: (listed ?? offsets).pairs?.[i] ?? [offsets.button1 + i * 2, offsets.button1 + i * 2 + 1],
	}));
}

/**
 * SetupSkillsWindow (LUSkillsSelection.py:50–200). Mirrors the offset branches;
 * the window is NOT shown here. The dictionary copy of the budget is the module's public
 * output — upstream writes `GemRB.SetVar("SkillPointsLeft", …)` at the reset (`:66`), after the
 * cap (`:296`) and on both press handlers (`:389`, `:409–411`), and every caller reads it back
 * with `GetVar` (`DualClass.py:569,604`; `bg2/GUICG6.py:19,41`). The returned handle carries the
 * same number for the port's own use.
 *
 * Port deviation: upstream uses Window.AliasControls("PLUSBTN"/"MINUSBTN") so
 * other scripts can resolve the pairs by name; our scripting refs are numeric,
 * so this module keeps the button references locally (the aliases exist only
 * for cross-module access inside the same window, rule 12 log below).
 *
 * @returns {object | null} handle with redraw/save for the owning window script
 * — the `SkillPointsLeft` publication verified, unit-tested (gui-chargen-skills.test.js, r1909)
 */
export function setupSkillsWindow(
	pc,
	skilltype,
	window,
	callback,
	level1,
	level2,
	services,
	opts = {},
) {
	const { classid = 0, scroll = true } = opts;
	if (
		!window ||
		!callback ||
		!services?.getString ||
		!services?.gameData ||
		level1.length !== level2.length
	) {
		Log(
			LogLevel.WARNING,
			"LUSkillsSelection",
			"setup refused: window/callback/services missing or unequal level arrays",
		);
		return null;
	}

	// :65–66 — the dictionary copy is the module's public output: every caller reads
	// `GetVar("SkillPointsLeft")`, never the returned object (`:48` says so explicitly).
	services.setVar?.("SkillPointsLeft", 0);

	// Offset branches and aliases (LUSkillsSelection.py:74–147).
	const ee = isAnyEE(services);
	const pst = isPST(services);
	let offsets;
	if (skilltype === LUSKILLS_TYPE_LEVELUP && (isBG2(services) || ee)) {
		offsets = {
			press: 120,
			button1: 17,
			sum: 37,
			name: 32,
			points: 43,
			num: 4,
			labelIncrement: 1,
			increaseIsLeft: true,
			textarea: window.getControl(110),
			scrollbar: window.getControl(109),
		};
	} else if (skilltype === LUSKILLS_TYPE_LEVELUP && pst) {
		// PST (:84–97): interleaved label/amount and reversed +/- order.
		const textarea = createView(45, ViewType.TEXTAREA, new Region(1, 1, 1, 1), services, {
			font: services.getFont?.("FONTDLG"),
		});
		window.addSubview(textarea);
		registerScriptableControl(textarea, 45);
		offsets = {
			press: -1,
			button1: 16,
			sum: 6,
			name: 7,
			points: 8,
			num: 4,
			labelIncrement: 2,
			increaseIsLeft: false,
			textarea,
			scrollbar: null,
		};
	} else if (skilltype === LUSKILLS_TYPE_LEVELUP) {
		// Classic levelup (:123–133): press column absent, text area 42.
		offsets = {
			press: -1,
			button1: 17,
			sum: 37,
			name: 32,
			points: 43,
			num: 4,
			labelIncrement: 1,
			increaseIsLeft: true,
			textarea: window.getControl(42),
			scrollbar: scroll ? window.getControl(109) : null,
		};
	} else if (skilltype === LUSKILLS_TYPE_DUALCLASS) {
		// Dualclass (:108–119,135–140): EE remaps the first button pair.
		offsets = {
			press: 5,
			button1: 14,
			sum: 8,
			name: 0,
			points: 9,
			num: 4,
			labelIncrement: 1,
			increaseIsLeft: true,
			textarea: window.getControl(22),
			scrollbar: scroll ? window.getControl(26) : null,
			pairs: ee
				? [
						[9, 10],
						[16, 17],
						[18, 19],
						[20, 21],
					]
				: null,
		};
	} else if (skilltype === LUSKILLS_TYPE_CHARGEN) {
		// Chargen (:120–131,141–147): EE adds two rows and moves the labels.
		offsets = {
			press: 21,
			button1: 11,
			sum: ee ? 7 : 5,
			name: ee ? 8 : 6,
			points: 1,
			num: ee ? 6 : 4,
			labelIncrement: 1,
			increaseIsLeft: true,
			textarea: window.getControl(19),
			// Port deviation (rule 25; SKILLBAR-1): :131 asks for 26 in every game, a button of the Enhanced Editions' page.
			scrollbar: scroll ? window.getControl(ee ? 32 : 26) : null,
			pairs: ee
				? [
						[11, 12],
						[13, 14],
						[15, 16],
						[17, 18],
						[27, 28],
						[29, 30],
					]
				: null,
		};
	} else {
		Log(LogLevel.WARNING, "LUSkillsSelection", "unsupported skilltype {}", skilltype);
		return null;
	}
	const rows = skillRows(offsets, gameProfile(services).skillRows?.[skilltype]);
	if (skilltype !== LUSKILLS_TYPE_LEVELUP) {
		showHint(offsets.textarea, services.getString(17248), services);
		if (scroll) window.setEventProxy(offsets.scrollbar);
	}
	if (offsets.scrollbar) {
		offsets.scrollbar.setAction(ControlAction.ValueChange, null);
		offsets.scrollbar.bindDictVariable("SkillsTopIndex", 0, [0, 0]); // :149–150
	}

	if (corrects(services, "POINTROWS-1")) {
		const aligned = rows.map(({ pair: [plus, minus], name, press, points }) => ({
			plus,
			minus,
			name: [name, press],
			others: [points],
		}));
		alignPointRows(window, aligned, {
			title: { [LUSKILLS_TYPE_LEVELUP]: 0x10000027, [LUSKILLS_TYPE_CHARGEN]: 0x10000000 }[
				skilltype
			],
			sum: 0x10000000 + offsets.sum,
			barMiddle:
				{
					[LUSKILLS_TYPE_LEVELUP]: gameProfile(services).barMiddles?.levelUp,
					[LUSKILLS_TYPE_CHARGEN]: gameProfile(services).barMiddles?.creation,
				}[skilltype] ?? null,
		});
	}

	const skillsTable = services.gameData.loadTable?.("skills", true) ?? null;
	const skillMapTable = services.gameData.loadTable?.("thiefscl", true) ?? null;
	if (!skillsTable) {
		Log(LogLevel.WARNING, "LUSkillsSelection", "skills.2da missing; skill window not built");
		return null;
	}

	const skillValues = new Array(skillsTable.getRowCount()).fill(0);
	const skillBase = new Array(skillsTable.getRowCount()).fill(0);
	const skillDisplayMod = new Array(skillsTable.getRowCount()).fill(0);
	let topIndex = 0;
	let pointsLeft = 0;
	let assignable = 0;
	const indices = [];

	// SkillsNullify (:425–433) — upstream zeroes the vars; a pc argument would also
	// zero the stats (chargen reset), which SetupSkillsWindow does not pass (:67).
	for (let i = 0; i < skillValues.length; i++) {
		skillValues[i] = 0;
		skillBase[i] = 0;
	}

	// Nameless One (IWD2, :152–155) collapses to the third class slot.
	const l1 = isNamelessOne(pc, pst) ? [level1[2] ?? 0] : level1;
	const l2 = isNamelessOne(pc, pst) ? [level2[2] ?? 1] : level2;

	const tables = getCommonTables();
	// GetAvailableSkillPoints (:200–232): class row name, kit column.
	const dual = isDualClassedDetailed(pc, true, tables);
	const multi = isMultiClassed(pc, 1, tables, isIWD2(services));
	let className;
	if (classid) {
		className = getClassRowName(classid, "class", tables);
	} else if (dual[0]) {
		className = dual[2];
	} else {
		className = getClassRowName(pc.getStat(IE.IE_CLASS), "class", tables);
	}
	const numClasses = multi[0] > 1 ? multi[0] : 1;
	if (numClasses > l2.length) {
		Log(LogLevel.WARNING, "LUSkillsSelection", "level arrays shorter than {} classes", numClasses);
		return null;
	}
	// Kit name (:224–229): kits apply only to single-class, non-dual characters.
	const kit = getKitIndex(pc, tables);
	const kitName =
		kit && skilltype !== LUSKILLS_TYPE_DUALCLASS && ![1, 2].includes(dual[0]) && multi[0] <= 1
			? getKitRowName(pc, true, kit, tables) || className
			: className;
	// Unlisted kit columns fall back to the class column (:233–239).
	const cols = [];
	if (skillMapTable) {
		for (let i = 0; i < skillMapTable.getColNamesCount(); i++) {
			cols.push(skillMapTable.getColumnName(i));
		}
	}
	const mapKitName = kit && !cols.includes(kitName) ? className : kitName;

	const classes = Array.from({ length: numClasses }, (_, i) => ({
		name: numClasses > 1 ? getClassRowName(multi[i + 1], "class", tables) : className,
		newLevel: l2[i],
	}));
	const thiefIndex = manualSkillIndex(classes, tables?.ClassSkills);
	if (thiefIndex >= 0 && skillMapTable) {
		assignable = 1;
		for (let i = 0; i < skillsTable.getRowCount(); i++) {
			if (skillRule(skillMapTable, skillsTable.getRowName(i), mapKitName) !== 0) indices.push(i);
		}
		const levelDiff = l2.map((v, i) => v - (l1[i] ?? 0));
		// thiefskl points (LoadTable("thiefskl", False, True), :261–270).
		const pts = services.gameData.loadTable?.("thiefskl", true) ?? null;
		if (!pts) {
			Log(LogLevel.WARNING, "LUSkillsSelection", "thiefskl.2da missing; no skill points");
		} else {
			if (l1[thiefIndex] === 0) {
				pointsLeft = pts.queryFieldSigned(mapKitName, "START_POINTS");
				levelDiff[thiefIndex] -= 1;
			}
			pointsLeft += levelDiff[thiefIndex] * pts.queryFieldSigned(mapKitName, "LEVEL_POINTS");
		}
		let totalAssignable = 0;
		if (pointsLeft < 0) pointsLeft = 0;
		else {
			// Read the current skills; the display shows value incl. mods (:277–289).
			for (let i = 0; i < skillsTable.getRowCount(); i++) {
				const skillID = skillsTable.queryFieldUnsigned(skillsTable.getRowName(i), "ID");
				// GUIScript.cpp:201–221,6150–6154 — convert penalties before
				// calculating capacity or a single negative skill consumes the budget.
				const value = getPlayerStat(pc, skillID, 0, services.hasFeature);
				const base = getPlayerStat(pc, skillID, 1);
				skillValues[i] = value;
				skillBase[i] = base;
				skillDisplayMod[i] = value - base;
				totalAssignable += LUSKILLS_MAX - value;
			}
		}
		// Cap against what can actually be assigned (:291–294).
		if (pointsLeft > totalAssignable) pointsLeft = totalAssignable;
		// :296 — publish the capped budget.
		services.setVar?.("SkillPointsLeft", pointsLeft);
		// Port deviation (rule 25; SKILLNUM-1): the text of :116/:128 says "<NUMBER> extra percentage
		// points", and nothing upstream sets that token.
		if (skilltype !== LUSKILLS_TYPE_LEVELUP) {
			services.SetToken?.("number", String(pointsLeft));
			showHint(offsets.textarea, services.getString(17248), services);
		}
	} else {
		for (const [index, value] of automaticSkills(
			classes,
			services,
			skillsTable,
			tables?.ClassSkills,
		)) {
			skillValues[index] = value;
			indices.push(index);
		}
	}

	const sumLabel = window.getControl(0x10000000 + offsets.sum);
	// Nothing to assign → blank sum label and no window content (:163–168).
	if (!indices.length || (pointsLeft === 0 && skilltype !== LUSKILLS_TYPE_LEVELUP)) {
		sumLabel?.setText("");
		return {
			assignable: 0,
			get pointsLeft() {
				return pointsLeft;
			},
			indices,
			redraw: () => {},
			save: () => {},
		};
	}

	// LUSkillsSelection.py:167–196,321–347,360–412. Port correction:
	// use the filtered rows for both scrolling and clicks, just as redraw
	// does. A kit can omit skills anywhere in the table (e.g. Shadowdancer).
	const visibleSkill = (row) => indices[topIndex + row];
	// Scrollbar (:170–179): OnChange → SkillsRedraw, range over the hidden rows,
	// proxy over the press column when the window has one.
	if (indices.length > rows.length) {
		const sb = offsets.scrollbar;
		if (sb?.bindDictVariable) {
			sb.setAction(ControlAction.ValueChange, () => {
				topIndex = getGuiDictionary().get("SkillsTopIndex") ?? 0;
				redraw();
			});
			sb.bindDictVariable("SkillsTopIndex", 0, [0, indices.length - rows.length]);
			const press = window.getControl(rows[0].press);
			if (press) {
				addScrollbarProxy(window, sb, press);
			} else {
				// Upstream proxies GetControl(-1); our port guards it and names it.
				Log(
					LogLevel.WARNING,
					"LUSkillsSelection",
					"no press column (control {}) to proxy scrollbar",
					offsets.press,
				);
			}
		}
	} else {
		getGuiDictionary().set("SkillsTopIndex", 0); // :174–175
	}

	// Visible buttons (:181–196): press column shows the hint, +/- pairs repeat at
	// 20ms (SetActionInterval).
	const buttons = rows.map(({ pair: [plusId, minusId] }) => [
		window.getControl(offsets.increaseIsLeft ? plusId : minusId),
		window.getControl(offsets.increaseIsLeft ? minusId : plusId),
	]);
	for (let i = 0; i < Math.min(indices.length, rows.length); i++) {
		if (offsets.press !== -1) {
			const press = window.getControl(rows[i].press);
			press?.setAction(ControlAction.Click, () => {
				justPress(visibleSkill(i));
			});
		}
		const [plus, minus] = buttons[i];
		plus?.setActionInterval(20);
		minus?.setActionInterval(20);
		plus?.setAction(ControlAction.Click, () => increase(visibleSkill(i)));
		minus?.setAction(ControlAction.Click, () => decrease(visibleSkill(i)));
	}

	// Upstream's double-speed counting (:352–357): repeated presses in the same
	// direction bump the click counter; the speed-up limb is not wired yet.
	let oldDirection = 0;
	let clickCount = 0;

	/** SkillsRedraw (:318–350). */
	function redraw(direction = 0) {
		sumLabel?.setText(String(pointsLeft));
		for (let i = 0; i < rows.length; i++) {
			if (indices.length <= i) {
				hideSkill(i);
				continue;
			}
			const pos = visibleSkill(i);
			const rowName = skillsTable.getRowName(pos);
			window
				.getControl(rows[i].name)
				?.setText(services.getString(skillsTable.queryFieldUnsigned(rowName, "CAP_REF")));
			const ok = skillRule(skillsTable, rowName, mapKitName) && assignable;
			const [plus, minus] = buttons[i];
			if (!ok) {
				plus?.setState(ButtonState.DISABLED);
				minus?.setState(ButtonState.DISABLED);
				plus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
				minus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			} else {
				plus?.setState(ButtonState.UNPRESSED);
				minus?.setState(ButtonState.UNPRESSED);
				plus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
				minus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			}
			window.getControl(rows[i].points)?.setText(String(skillValues[pos] ?? 0));
		}
		if (oldDirection === direction) {
			clickCount++;
			return;
		}
		oldDirection = direction;
		clickCount = 0;
	}

	/** SkillsHide (LUSkillsSelection.py:435–445 — the file's last function). */
	function hideSkill(i) {
		window.getControl(rows[i].name)?.setText("");
		const [plus, minus] = buttons[i];
		plus?.setState(ButtonState.DISABLED);
		plus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		minus?.setState(ButtonState.DISABLED);
		minus?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		window.getControl(rows[i].points)?.setText("");
	}

	/** SkillJustPress (:360–364): hint text for the pressed skill column. */
	function justPress(pos) {
		const desc = skillsTable.queryFieldSigned(skillsTable.getRowName(pos), "DESC_REF");
		showHint(offsets.textarea, desc === -1 ? "" : services.getString(desc), services);
	}

	/** SkillIncreasePress (:392–408). */
	function increase(pos) {
		const rowName = skillsTable.getRowName(pos);
		const desc = skillsTable.queryFieldSigned(rowName, "DESC_REF");
		if (desc !== -1) showHint(offsets.textarea, services.getString(desc), services);
		if (pointsLeft === 0) return;
		if ((skillValues[pos] ?? 0) >= LUSKILLS_MAX) return;
		skillValues[pos]++;
		pointsLeft--;
		services.setVar?.("SkillPointsLeft", pointsLeft); // :409–411
		redraw(1);
		callback();
	}

	/** SkillDecreasePress (:370–390): refund down to the actor's own stat. */
	function decrease(pos) {
		const rowName = skillsTable.getRowName(pos);
		const desc = skillsTable.queryFieldSigned(rowName, "DESC_REF");
		showHint(offsets.textarea, desc === -1 ? "" : services.getString(desc), services);
		const act = skillValues[pos] ?? 0;
		if (act <= 0 || act <= skillBase[pos]) return;
		skillValues[pos]--;
		pointsLeft++;
		services.setVar?.("SkillPointsLeft", pointsLeft); // :389
		redraw(2);
		callback();
	}

	/** SkillsSave (:420–423): write the allocated value minus the display mods. */
	function save() {
		for (let i = 0; i < skillsTable.getRowCount(); i++) {
			const value = (skillValues[i] ?? 0) - (skillDisplayMod[i] ?? 0);
			saveSkill(pc, skillsTable, i, value);
		}
	}

	redraw();
	const pointsInitial = pointsLeft;
	return {
		assignable,
		get pointsLeft() {
			return pointsLeft;
		},
		indices,
		redraw,
		save,
		/** SkillsNullify (LUSkillsSelection.py:426–433): zero every pick (and the
		 * actor's skill stats when a PC is passed); the budget returns to setup. */
		nullify(actor = null) {
			for (let i = 0; i < skillsTable.getRowCount(); i++) {
				skillValues[i] = 0;
				skillBase[i] = 0;
				if (actor) {
					const skillID = skillsTable.queryFieldUnsigned(skillsTable.getRowName(i), "ID");
					actor.setBase(skillID, 0);
				}
			}
			pointsLeft = pointsInitial;
			redraw(2);
		},
	};
}
