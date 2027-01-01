// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/DualClass.py
// Purpose: Dual-class window chain — main (GUIREC 5), class select (6),
// proficiency select (15), thief skill select (7), and the Done sequence.
// Readiness: ported (BG2/EE wizard and thief selection)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { SLOT } from "../core/Inventory.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "../core/Spellbook.js";
import { corrects } from "../games/index.js";
import {
	dragItem,
	dropDraggedItem,
	getPlayerPortrait,
	getSlotItem,
	getSlots,
	getSlotType,
	isDraggingItem,
	PY_BINDINGS,
} from "../plugins/GUIScript/GUIScript.js";
import { titleCase } from "./ChuMeasures.js";
import { usesBG2GUI } from "./GameCheck.js";
import { createWindowLabel } from "./GUIClasses.js";
import { getActorClassTitle, getKitRowName, shareFont } from "./GUICommon.js";
import { updateActorDescription } from "./GUIREC.js";
import { LUPROFS_TYPE_DUALCLASS, setupProfsWindow } from "./LUProfsSelection.js";
import { LUSKILLS_TYPE_DUALCLASS, setupSkillsWindow } from "./LUSkillsSelection.js";
import { openSpellsWindow } from "./LUSpellSelection.js";
import { setPortrait } from "./PortraitFrames.js";
import {
	getClassFlag,
	getPriestSpellTable,
	learnPriestSpells,
	removeKnownSpells,
} from "./Spellbook.js";

/** The title GUIREC:7 authors ("SKILLS"), and how both sister pages align theirs (flags 0x46). */
const TITLE_SKILLS = 11983;
const TITLE_ALIGN = IE_FONT_SINGLE_LINE | IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE;

/**
 * Port deviation (rule 25; DUALNAMES-1): in GUIREC:5 of BG2:EE the class stands 3 pixels lower than the
 * name, in another font. The Record page, which shows the same pair, has one font on one line.
 */
function alignNames(window) {
	const [name, klass] = [0x10000008, 0x10000009].map((id) => window.getControl(id));
	if (!name || !klass) return;
	shareFont(name, klass);
	const { x, y } = klass.frame;
	klass.setFrame(new Region(x, Math.min(y, name.frame.y), klass.frame.w, klass.frame.h));
}

/** DualClass.py module state (:26–38); one flow is live at a time (ShowModal
 * chain), so the module-level shape mirrors upstream's globals. */
let flow = null;

/**
 * CanDualInto (DualClass.py:402–434) — the three gates a target class must pass, in upstream
 * order: the `dualclas` matrix (old kit row × target class column), the `alignmnt` matrix
 * (target class × the extended alignment the CRE stores, resolved through `aligns`' third and
 * fifth columns), and the six `abdcdsrq` ability minimums (columns `MIN_*` → the matching
 * `IE_*` stat, via `SafeStatEval`).
 *
 * Port seam: upstream reads the `DCClasses`/`OldKitName`/`pc` globals; the port hands the same
 * state in, so the law is reachable from a test (`CanDualInto` itself is the flow wrapper).
 * — verified, unit-tested (r1901-dualclass-caninto.test.js).
 */
export function canDualIntoClass(index, { classes = [], kitName = 0, pc, gameData } = {}) {
	if (!gameData || index < 0 || index >= classes.length) return false;
	const dual = gameData.loadTable("dualclas", true);
	if (!dual?.queryFieldSigned(kitName, classes[index])) return false;

	// Alignment (DualClass.py:416–421): Aligns.FindValue(3, stat) — the hex VALUE column
	// parses to the extended alignment the CRE stores — then GetValue(row, 4) names the
	// alignmnt column.
	const aligns = gameData.loadTable("aligns", true);
	const alignmnt = gameData.loadTable("alignmnt", true);
	const alignment = pc.getStat(IE.IE_ALIGNMENT);
	let row = -1;
	if (aligns) {
		for (let i = 0; i < aligns.getRowCount(); i++) {
			if (Number(aligns.queryField(i, 3)) === alignment) {
				row = i;
				break;
			}
		}
	}
	const col = row >= 0 ? aligns.queryField(row, 4) : "";
	// Upstream calls alignmnt.GetValue(class, "-1" | "") and gets 0; the port says so directly.
	if (!col || col === "-1") return false;
	if (!alignmnt?.queryFieldSigned(classes[index], col)) return false;

	// Ability minimums (DualClass.py:424–433): abdcdsrq MIN_* columns.
	// SafeStatEval (GUICommon.py:760–767) is a name→IE lookup; "MIN_STR" → IE_STR.
	const statTable = gameData.loadTable("abdcdsrq", true);
	const r = statTable?.getRowIndex(classes[index]) ?? -1;
	if (r >= 0) {
		for (let s = 0; s < 6; s++) {
			const stat = IE[`IE_${statTable.getColumnName(s).slice(4)}`];
			if (pc.getStat(stat) < statTable.queryFieldSigned(r, s)) return false;
		}
	}
	return true;
}

/** The flow wrapper for `canDualIntoClass` — `CanDualInto(index)` over the live globals. */
function canDualInto(index, pc, svc) {
	const { gameData } = svc ?? {};
	if (!flow || !gameData || index < 0 || index >= flow.classes.length) return false;
	return canDualIntoClass(index, {
		classes: flow.classes,
		kitName: flow.kitName,
		pc: pc ?? flow.pc,
		gameData,
	});
}

/**
 * DumpUnusableItems (DualClass.py:126–147) — after the switch, every equipped item the **new**
 * class cannot use is pushed into the inventory, or onto the ground when the inventory is full.
 * It mimics a drag: lift the slot, drop at `-3` (inventory only) and, when that fails
 * (`ASI_FAILED`, the "inventory was probably too full" case), drop at `-2` (the pile at the
 * actor's feet). Only the equipment slot types are visited — the carried inventory is not.
 *
 * Port notes: upstream passes `Item["ItemIcon"]` as `DragItem`'s third argument, which is the
 * **pickup sound** resref (`GUIScript.cpp:9370–9374`), and sound is a no-op seam here, so the
 * port's call carries no sound. The usability test is `GemRB.CanUseItemType(slottype, resref, pc)`
 * — the **resref** form (`GUIScript.cpp:3289–3311`), not the `item` form the drop path uses.
 * — verified, unit-tested (r1899-dualclass-dump.test.js). The two drop arms need a slot-type
 * fake that answers the *inventory* type for `-3` while answering 0 for the equipment slot the
 * dump is testing; a fake that answers 0 to both makes the drop refuse before it is reached.
 */
export function dumpUnusableItems(pc, svc) {
	const { gs } = svc;
	// DualClass.py:129 — the equipment slot types, in upstream's order.
	const slotTypes = [
		SLOT.ARMOUR,
		SLOT.SHIELD,
		SLOT.HELM,
		SLOT.RING,
		SLOT.CLOAK,
		SLOT.BOOT,
		SLOT.AMULET,
		SLOT.GLOVE,
		SLOT.BELT,
		SLOT.ITEM,
		SLOT.WEAPON,
		SLOT.QUIVER,
	];
	for (const slotType of slotTypes) {
		const slots = getSlots(gs, pc, slotType);
		if (!slots.length) continue; // nothing there
		for (const slot of slots) {
			const type = getSlotType(gs, slot, pc);
			const ci = getSlotItem(gs, pc, slot);
			if (!ci) {
				Log(LogLevel.DEBUG, "DualClass", "DumpUnusableItems: slot {} is empty after all", slot);
				continue;
			}
			// GemRB.CanUseItemType(slottype, resref, pc) (the resref form of the binding):
			// 0 means the new class cannot use it.
			// GUIScript.cpp:3289–3311 — a zero party index skips the actor
			// check. Direct callers may be switching a character before joining.
			if (PY_BINDINGS.CanUseItemType(gs, type.Type, ci.ItemResRef, pc.InParty || pc)) continue;
			// GUIScript.cpp:9370–9434 — DragItem refuses a second lift.
			// Never deposit a different item already held by the player.
			if (isDraggingItem(gs)) return;
			dragItem(gs, pc, slot, 0, 0);
			if (!dropDraggedItem(gs, pc, -3)) {
				Log(
					LogLevel.MESSAGE,
					"DualClass",
					"DumpUnusableItems: no free inventory slot for {}; dropping it to the ground",
					ci.ItemResRef,
				);
				dropDraggedItem(gs, pc, -2);
			}
		}
	}
}

/**
 * DualClassWindow (DualClass.py:46–125) — the chain's entry window: the five main buttons, the
 * portrait, the warning text and the two labels, then the gray modal. `DCMainStep` starts at 1 and
 * the three pick memories are zeroed (`:49–58`).
 * — verified, unit-tested (r1912-dualclass-mainwindow.test.js).
 */
export function openDualClassWindow(pc, svc) {
	const { loadWindow, getString, gameData } = svc;
	const window = loadWindow(5, "GUIREC");
	if (!window) {
		Log(LogLevel.WARNING, "DualClass", "DualClassWindow: GUIREC window 5 is unavailable");
		return null;
	}
	const dual = gameData?.loadTable("dualclas", true);
	if (!dual) {
		Log(LogLevel.WARNING, "DualClass", "DualClassWindow: dualclas.2da is missing");
		window.close();
		return null;
	}
	flow = {
		pc,
		svc,
		window,
		step: 1,
		classes: Array.from({ length: dual.getColumnCount() }, (_, c) => dual.getColumnName(c)),
		// CommonTables.py:41–54 — the tables are the module's own globals, loaded once by
		// CommonTables.Load(); GUICommon's helpers fall back to them when given no bag (r2090).
		kitName: getKitRowName(pc, true, -1),
		className: "",
		classIndex: -1,
		newClassId: 0,
		newMageSpells: 0,
		newPriestMask: 0,
		profsSel: null,
		skillsSel: null,
		classWindow: null,
		profsWindow: null,
		skillsWindow: null,
	};

	const button = (id, label, onPress, enabled, extra = null) => {
		const ctrl = window.getControl(id);
		if (!ctrl) return;
		if (label) ctrl.setText(getString(label));
		ctrl.setState(enabled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		if (onPress) ctrl.setAction(ControlAction.Click, onPress);
		extra?.(ctrl);
	};

	// DualClass.py:64–95 — default/escape and BG2's Back control.
	button(2, 11973, () => dcMainDonePress(), false);
	button(
		1,
		13727,
		() => dcMainCancelPress(),
		true,
		(ctrl) => ctrl.makeEscape(),
	);
	button(
		3,
		11959,
		() => dcMainClassPress(),
		true,
		(ctrl) => ctrl.makeDefault(),
	);
	button(4, 17372, () => dcMainSkillsPress(), false);
	// :90–95 — only the **text** is BG2-layout specific; `OnPress` and `SetState (ENABLED)` sit
	// outside the `if`, so every game gets a working Back button.
	button(5, usesBG2GUI(svc) ? 15416 : null, () => dcMainBackPress(), true);

	// DualClass.py:97–101, GUIScript.cpp:3386–3398 — portrait with NOPORTMD fallback.
	const picture = window.getControl(6);
	picture?.setState(ButtonState.LOCKED);
	picture?.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);
	const portrait = getPlayerPortrait(svc.gs, pc.InParty, 0);
	// :101 — `SetPicture (sprite, "NOPORTMD")` is Button_SetPicture: the fallback goes through
	// SpriteFromPy's ImageMgr lookup, never a BAM, and a miss is logged there (CHU-49).
	if (picture)
		setPortrait(svc, picture, "dualClass", portrait ?? { ResRef: "", Sprite: null }, "NOPORTMD");

	window.getControl(7)?.setText(getString(10811));
	window.getControl(0x10000008)?.setText(pc.getShortName()); // DualClass.py:107–109
	window.getControl(0x10000009)?.setText(getActorClassTitle(pc, gameData, getString));
	if (corrects(svc, "DUALNAMES-1")) alignNames(window);

	window.displayModal(ModalShadow.Gray);
	return flow;
}

/**
 * DCMainClassPress (DualClass.py:292–349) — builds the class-selection window (GUIREC 6).
 *
 * Six buttons (controls 1–6), one per column of `dualclas`: each gets its class's `LOWER`
 * string and is enabled **only** when `CanDualInto` says the actor may switch into it, which is
 * the only place the six-way gate becomes visible to the player. Done (8) starts `DISABLED`
 * with the default (Return) hotkey, Back (7) is enabled with Escape, the text area (9) starts on
 * the authored hint string 10949, and `DCClass` resets to -1 so no stale pick survives a trip
 * back to this window.
 *
 * Port seam: upstream stores the pick in the `DCClass` GUI variable (`SetVarAssoc`) and reads it
 * back in `DCClassSelect`; the port binds each button's click to its index. The gate is injected
 * so the six-way law is testable without a live actor.
 * — verified, unit-tested (r1906-dualclass-classwindow.test.js).
 */
export function dcMainClassPressIn(
	state,
	{ canDual = (index) => canDualInto(index, state?.pc, state?.svc) } = {},
) {
	if (!state) return;
	const window = state.svc?.loadWindow(6, "GUIREC");
	if (!window) {
		Log(LogLevel.WARNING, "DualClass", "DCMainClassPress: GUIREC window 6 is unavailable");
		return;
	}
	state.classWindow = window;
	state.classIndex = -1;
	const classText = state.svc?.gameData?.loadTable("clastext", true);
	for (let i = 0; i < 6; i++) {
		const ctrl = window.getControl(i + 1);
		if (!ctrl) continue;
		const ref = classText?.queryFieldSigned(state.classes?.[i] ?? "", "LOWER") ?? 0;
		ctrl.setText(state.svc.getString(ref));
		ctrl.setAction(ControlAction.Click, () => dcClassSelectIn(state, i));
		// :317–321 — only a class CanDualInto approves gets an enabled button.
		ctrl.setState(canDual(i) ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	}
	const done = window.getControl(8);
	done?.setText(state.svc.getString(11973));
	done?.setState(ButtonState.DISABLED);
	done?.setAction(ControlAction.Click, () => dcClassDonePressIn(state));
	done?.makeDefault();
	const back = window.getControl(7);
	back?.setText(state.svc.getString(15416));
	back?.setState(ButtonState.UNPRESSED);
	back?.setAction(ControlAction.Click, () => dcClassBackPressIn(state));
	back?.makeEscape();
	window.getControl(9)?.setText(state.svc.getString(10949));
	window.displayModal(ModalShadow.Gray);
}

/** The flow wrapper for `dcMainClassPressIn` — `DCMainClassPress()` over the live globals. */
function dcMainClassPress() {
	dcMainClassPressIn(flow);
}

/**
 * DCClassSelect (DualClass.py:344–378) — one click on a class button.
 *
 * Two branches: a *new* class un-selects the old button (`ENABLED`), selects the clicked one
 * (`SELECTED`), enables Done and writes that class's `DESCSTR` into the text area; clicking the
 * class that is already selected toggles it off — the button goes back to `ENABLED`, Done goes
 * back to `DISABLED`, `DCClass` becomes -1, and the text area is deliberately left alone
 * (`:366–367`: "don't need to worry about setting a new text area, as it would be the same").
 *
 * Port seam: upstream stores the pick in the `DCClass` *GUI variable* through `SetVarAssoc`;
 * the port binds the button's click to its index instead, which is the same law without a
 * script-variable round trip. — verified, unit-tested (r1905-dualclass-class.test.js).
 */
export function dcClassSelectIn(state, index) {
	const window = state?.classWindow;
	if (!window) return;
	if (state.classIndex >= 0)
		window.getControl(state.classIndex + 1)?.setState(ButtonState.UNPRESSED);
	if (state.classIndex === index) {
		window.getControl(8)?.setState(ButtonState.DISABLED);
		state.classIndex = -1;
		return;
	}
	state.classIndex = index;
	window.getControl(index + 1)?.setState(ButtonState.SELECTED);
	window.getControl(8)?.setState(ButtonState.UNPRESSED);
	const classText = state.svc?.gameData?.loadTable("clastext", true);
	const ref = classText?.queryFieldSigned(state.classes?.[index] ?? "", "DESCSTR") ?? 0;
	window.getControl(9)?.setText(state.svc?.getString(ref));
}

/** The flow wrapper for `dcClassSelectIn` — `DCClassSelect()` over the live globals. */
function dcClassSelect(index) {
	dcClassSelectIn(flow, index);
}

/**
 * DCClassDonePress (DualClass.py:385–399) — store the pick, go back to the main window.
 *
 * Upstream's order is close → main modal → class button off → skills button on → save
 * `ClassName`/`NewClassId` → `DCMainStep = 2`. The port keeps that order and adds one
 * **documented deviation** up front: it refuses (and logs, rule 12) when no class is selected.
 * Upstream has no such guard, but its `DCClasses[DCClass]` with `DCClass == -1` indexes the
 * *last* class — a Python negative-index accident that the UI cannot reach, because Done is
 * disabled until a pick exists. Half-applying the window changes before discovering that would
 * leave the main window with class off and skills on but the step still 1, so the guard runs
 * first. — verified, unit-tested (r1905-dualclass-class.test.js).
 */
export function dcClassDonePressIn(state) {
	if (!state) return;
	const className = state.classes?.[state.classIndex];
	if (!className) {
		Log(
			LogLevel.WARNING,
			"DualClass",
			"DCClassDonePress: no class is selected, ignoring the press",
		);
		return;
	}
	state.classWindow?.close();
	state.classWindow = null;
	state.window?.displayModal(ModalShadow.Gray);
	state.window?.getControl(3)?.setState(ButtonState.DISABLED);
	state.window?.getControl(4)?.setState(ButtonState.UNPRESSED);
	state.className = className;
	const classText = state.svc?.gameData?.loadTable("clastext", true);
	state.newClassId = classText?.queryFieldSigned(className, "CLASSID") ?? 0;
	state.step = 2;
}

/** The flow wrapper for `dcClassDonePressIn` — `DCClassDonePress()` over the live globals. */
function dcClassDonePress() {
	dcClassDonePressIn(flow);
}

/**
 * DCClassBackPress (DualClass.py:435–442) — close the class window, nothing else. The pick
 * (`DCClass`) and the main step are left as they are; `DCMainClassPress` resets the pick the
 * next time the window is opened.
 * — verified, unit-tested (r1906-dualclass-classwindow.test.js).
 */
export function dcClassBackPressIn(state) {
	state?.classWindow?.close();
	if (state) state.classWindow = null;
	state?.window?.displayModal(ModalShadow.Gray);
}

/** The flow wrapper for `dcClassBackPressIn` — `DCClassBackPress()` over the live globals. */
function dcClassBackPress() {
	dcClassBackPressIn(flow);
}

/**
 * DCOpenProfsWindow (DualClass.py:458–493) — the proficiency window (GUIREC 15).
 *
 * `DCMainSkillsPress` has already turned the main skills button off and set `DCMainStep = 3`,
 * so a missing window still leaves the chain on step 3 (upstream's order). The window itself:
 * `NewClassId` is re-read from `clastext` by `ClassName` (`:464`) rather than trusted from the
 * caller; the selection grid comes from `SetupProfsWindow` with the dual-class type and the
 * default level vectors; Done (76) starts `DISABLED` on 11973 with the Return default, Cancel
 * (77) is on with 13727/Escape; then the window takes the gray modal shadow and `DCProfsRedraw`
 * runs once so Done reflects the starting budget.
 * — verified, unit-tested (r1907-dualclass-profswindow.test.js).
 */
export function dcOpenProfsWindowIn(state, { setup = setupProfsWindow } = {}) {
	if (!state) return;
	const window = state.svc?.loadWindow(15, "GUIREC");
	if (!window) {
		Log(LogLevel.WARNING, "DualClass", "DCOpenProfsWindow: GUIREC window 15 is unavailable");
		return;
	}
	state.profsWindow = window;
	// Port addition (DUALTITLE-1): BG2:EE authors the title plate of GUIREC:15 without the label
	// its sisters 6 and 7 have (0x0fffffff at 73,13), so the page had no title.
	if (corrects(state.svc, "DUALTITLE-1")) {
		const title = titleCase(state.svc.getString(TITLE_SKILLS), state.svc);
		createWindowLabel(window, 0x0fffffff, 73, 13, 719, 41, "REALMS", title, TITLE_ALIGN);
	}
	// :464 — the class id is looked up again here, not carried over from DCClassDonePress.
	const classText = state.svc?.gameData?.loadTable("clastext", true);
	const classId = classText?.queryFieldSigned(state.className, "CLASSID");
	if (classId !== undefined) state.newClassId = classId;
	const redraw = () => dcProfsRedrawWindow(window, state.profsSel?.pointsLeft ?? -1);
	// :462–471 — the EE call passes only `classid`, i.e. the defaults (scroll on, offset 8);
	// every other game passes the level vectors explicitly and then `False, 0`.
	// BG:EE and IWD:EE share BG2's layout. Rows 0–7 are relative
	// BG1 IDs and would otherwise overwrite HP, AC and THAC0.
	const bg2OrEE = usesBG2GUI(state.svc);
	state.profsSel = setup(
		state.pc,
		LUPROFS_TYPE_DUALCLASS,
		window,
		redraw,
		[0, 0, 0],
		[1, 1, 1],
		state.newClassId,
		bg2OrEE,
		bg2OrEE ? 8 : 0,
		state.svc,
	);
	const done = window.getControl(76);
	done?.setText(state.svc.getString(11973));
	done?.setState(ButtonState.DISABLED);
	done?.setAction(ControlAction.Click, () => dcProfsDonePress());
	done?.makeDefault();
	const cancel = window.getControl(77);
	cancel?.setText(state.svc.getString(13727));
	cancel?.setState(ButtonState.UNPRESSED);
	cancel?.setAction(ControlAction.Click, () => dcProfsCancelPress());
	cancel?.makeEscape();
	window.displayModal(ModalShadow.Gray);
	state.profsSel?.redraw?.();
}

/**
 * DCMainSkillsPress (DualClass.py:443–456) — leave the class step behind and open the
 * proficiency window. The button is disabled and the step moved **before** the open, so a
 * window that cannot be loaded does not rewind the chain.
 * — verified, unit-tested (r1907-dualclass-profswindow.test.js).
 */
export function dcMainSkillsPressIn(state, deps = {}) {
	if (!state) return;
	state.window?.getControl(4)?.setState(ButtonState.DISABLED);
	state.step = 3;
	dcOpenProfsWindowIn(state, deps);
}

/** The flow wrapper for `dcMainSkillsPressIn` — `DCMainSkillsPress()` over the live globals. */
function dcMainSkillsPress() {
	dcMainSkillsPressIn(flow);
}

/**
 * DCProfsRedraw (DualClass.py:491–503) — Done unlocks when the proficiency budget is **exactly**
 * zero (`== 0`), so an over-spend keeps it locked.
 * — verified, unit-tested (r1902-dualclass-redraw.test.js).
 */
export function dcProfsRedrawWindow(window, pointsLeft) {
	window?.getControl(76)?.setState(pointsLeft === 0 ? ButtonState.UNPRESSED : ButtonState.DISABLED);
}

/** The flow wrapper: `DCProfsRedraw()` over the live proficiency window. */
function dcProfsRedraw() {
	dcProfsRedrawWindow(flow.profsWindow, flow.profsSel?.pointsLeft ?? -1);
}

/**
 * DCProfsDonePress's spell limb (DualClass.py:511–534) — which spell tables a dual-classed
 * caster learns, and the two globals (`NewMageSpells`, `NewPriestMask`) that remember the pick
 * for `DCMainDonePress`.
 *
 * Two separate laws live here. A **mage** table that is not `"*"` opens the picker (level 1,
 * difficulty 1, kit 0) and grants the row-0 memorisable count for the wizard book. A **priest**
 * table is the *first* of (cleric, druid) that is not `"*"` — the `break` is upstream's and it
 * is what makes a paladin/ranger's later divine casting wait: if that first table's row 0 is not
 * the string `"1"`, the mask stays 0 and the second table is never even looked at. The druid
 * table alone is resolved through `GetPriestSpellTable` (`Spellbook.py:640–646`), because EE
 * ships no `MXSPLDRU`.
 *
 * Port seam: upstream reads the `pc`/`ClassName` globals; the port hands the same state in, and
 * returns the writes instead of performing them, so both laws are reachable from a test.
 * — verified, unit-tested (r1903-dualclass-spells.test.js).
 */
export function dualClassSpellPicks({
	className,
	clskills,
	pc,
	svc,
	openSpells = openSpellsWindow,
} = {}) {
	const picks = { newMageSpells: 0, newPriestMask: 0 };
	const mageTable = clskills?.queryField(className, "MAGESPELL") ?? "*";
	if (mageTable !== "*") {
		// :515–519 — the picker opens *before* the wizard slots are set.
		openSpells?.(pc, mageTable, 1, 1, 0, svc);
		const table = svc?.gameData?.loadTable(mageTable, true);
		pc?.spellbook?.setMemorizableSpellsCount(
			table?.queryFieldSigned(0, 0) ?? 0,
			IE_SPELL_TYPE_WIZARD,
			0,
		);
		picks.newMageSpells = 1;
	}

	const clericTable = clskills?.queryField(className, "CLERICSPELL") ?? "*";
	const druidTable = clskills?.queryField(className, "DRUIDSPELL") ?? "*";
	for (const tableName of [clericTable, druidTable]) {
		if (tableName === "*") continue;
		const flag = getClassFlag(tableName);
		const resolved = tableName === druidTable ? getPriestSpellTable(tableName, svc) : tableName;
		const table = svc?.gameData?.loadTable(resolved, true);
		// :529–532 — "make sure we can cast spells at this level (paladins, rangers)".
		if (table?.getRowName(0) === "1") picks.newPriestMask = flag;
		break;
	}
	return picks;
}

// DualClass.py:178–182 — the first priest tier is automatic.
function grantPriestSpells(pc, mask, svc, learnPriest = learnPriestSpells) {
	if (!mask) return;
	learnPriest(pc, 1, mask, svc);
	pc.spellbook?.setMemorizableSpellsCount(1, IE_SPELL_TYPE_PRIEST, 0);
}

/** DualClass.py:511–534,178–182 — direct advancement has no picker.
 * Grant wizard capacity without choosing spells on the player's behalf. */
export function grantDualClassSpells(pc, className, svc) {
	const clskills = svc.gameData.loadTable("clskills", true);
	if (!clskills) {
		Log(LogLevel.WARNING, "DualClass", "Cannot grant spells without clskills.2da");
		return;
	}
	const { newPriestMask } = dualClassSpellPicks({ pc, className, svc, clskills, openSpells: null });
	grantPriestSpells(pc, newPriestMask, svc);
}

/**
 * DCProfsDonePress (DualClass.py:507–541) — confirm the proficiencies and move on: run the spell
 * limb (`:511–534`), open the skill window (`:537`), enable the main Done now that both gates are
 * behind the player (`:540`) and close the profs window *without assigning* — the picks are saved
 * later by `DCMainDonePress` (`:548`'s "don't assign yet!" is the reason).
 * — verified, unit-tested (r1914-dualclass-skillswindow.test.js).
 */
export function dcProfsDonePressIn(
	state,
	{ picks = dualClassSpellPicks, openSkills = openSkillsWindowIn } = {},
) {
	if (!state) return;
	const { pc, svc } = state;
	const clskills = svc?.gameData?.loadTable("clskills", true);
	const result = picks({ className: state.className, clskills, pc, svc });
	// The limb's only two writes; step 1 of the chain zeroed both (DualClass.py:57–58), so
	// writing a 0 back is the same as not writing it.
	state.newMageSpells = result.newMageSpells;
	state.newPriestMask = result.newPriestMask;
	openSkills(state);
	state.window?.getControl(2)?.setState(ButtonState.UNPRESSED);
	state.profsWindow?.close();
	state.profsWindow = null;
}

/** The flow wrapper for `dcProfsDonePressIn`. */
function dcProfsDonePress() {
	dcProfsDonePressIn(flow);
}

/**
 * DCProfsCancelPress (DualClass.py:545–554) — plain cancel: close the profs window, hand the
 * modal back to the main window, then one step back. Nothing is assigned (`:540` is the Done
 * path's "don't assign yet!" remark), so there are no picks to nullify here.
 * — verified, unit-tested (r1911-dualclass-subs.test.js).
 */
export function dcProfsCancelPressIn(state, { back = dcMainBackPressIn } = {}) {
	if (!state) return;
	state.profsWindow?.close();
	state.profsWindow = null;
	state.window?.displayModal(ModalShadow.Gray);
	back(state);
}

/** The flow wrapper for `dcProfsCancelPressIn`. */
function dcProfsCancelPress() {
	dcProfsCancelPressIn(flow);
}

/**
 * OpenSkillsWindow (DualClass.py:556–596) — the skill window (GUIREC 7).
 *
 * The setup call is the same two-shape call as the profs window: `classid` always, `scroll` only
 * for the BG2 layout (`:565–572`). Then the gate that matters: when the dictionary says there is nothing
 * to assign the window is closed and the handler **returns** (`:574–577`) — no buttons wired, no
 * modal, no redraw — which is why `LUSkillsSelection` publishing `SkillPointsLeft` is load-bearing
 * (r1909). Otherwise Back 24 (15416/Escape), Done 25 (11973, `DISABLED`, Return), the authored
 * hint text 22 (17248), the gray modal and one redraw.
 * — verified, unit-tested (r1914-dualclass-skillswindow.test.js).
 */
export function openSkillsWindowIn(state, { setup = setupSkillsWindow } = {}) {
	if (!state) return;
	const window = state.svc?.loadWindow(7, "GUIREC");
	if (!window) {
		Log(LogLevel.WARNING, "DualClass", "OpenSkillsWindow: GUIREC window 7 is unavailable");
		return;
	}
	state.skillsWindow = window;
	state.skillsSel = setup(
		state.pc,
		LUSKILLS_TYPE_DUALCLASS,
		window,
		() => dcSkillsRedrawWindow(window, state.svc?.getVar?.("SkillPointsLeft") ?? 0),
		[0, 0, 0],
		[1, 1, 1],
		state.svc,
		{ classid: state.newClassId, scroll: usesBG2GUI(state.svc) },
	);
	if (!state.svc?.getVar?.("SkillPointsLeft")) {
		// :574–577 — "just go back if we can't assign skills".
		window.close();
		state.skillsWindow = null;
		return;
	}
	const back = window.getControl(24);
	back?.setText(state.svc.getString(15416));
	back?.setAction(ControlAction.Click, () => dcSkillsBackPress());
	back?.makeEscape();
	const done = window.getControl(25);
	done?.setText(state.svc.getString(11973));
	done?.setState(ButtonState.DISABLED);
	done?.setAction(ControlAction.Click, () => dcSkillsDonePress());
	done?.makeDefault();
	window.getControl(22)?.setText(state.svc.getString(17248));
	window.displayModal(ModalShadow.Gray);
	state.skillsSel?.redraw?.();
}

/** The flow wrapper for `openSkillsWindowIn`. */
function openSkillsWindow() {
	openSkillsWindowIn(flow);
}

/**
 * DCSkillsRedraw (DualClass.py:598–608) — Done unlocks when the skill budget reaches zero **or
 * below** (`<= 0`). The asymmetry with DCProfsRedraw's `== 0` is upstream's, and it is the law:
 * an over-spent skill budget still lets the player leave the window, an over-spent proficiency
 * budget does not.
 * — verified, unit-tested (r1902-dualclass-redraw.test.js).
 */
export function dcSkillsRedrawWindow(window, pointsLeft) {
	window?.getControl(25)?.setState(pointsLeft <= 0 ? ButtonState.UNPRESSED : ButtonState.DISABLED);
}

/** The flow wrapper: `DCSkillsRedraw()` over the live skill window. */
function dcSkillsRedraw() {
	// :604 — `DCSkillsLeft = GemRB.GetVar ("SkillPointsLeft")`, i.e. the dictionary, and a
	// missing var reads as 0 (GemRB's GetVar default), which unlocks Done.
	dcSkillsRedrawWindow(flow.skillsWindow, flow.svc?.getVar?.("SkillPointsLeft") ?? 0);
}

/**
 * DCSkillsBackPress (DualClass.py:610–618) — close the skills window, hand the modal back,
 * throw the picks away (`SkillsNullify`, `:616`) and step back. The order is the law: nullify
 * happens **before** the back press, so the step-3 branch's own `SkillsNullify` call is the
 * second one and the picks are gone either way.
 * — verified, unit-tested (r1911-dualclass-subs.test.js).
 */
export function dcSkillsBackPressIn(state, { back = dcMainBackPressIn } = {}) {
	if (!state) return;
	state.skillsWindow?.close();
	state.skillsWindow = null;
	state.window?.displayModal(ModalShadow.Gray);
	state.skillsSel?.nullify?.();
	back(state);
}

/** The flow wrapper for `dcSkillsBackPressIn`. */
function dcSkillsBackPress() {
	dcSkillsBackPressIn(flow);
}

/**
 * DCSkillsDonePress (DualClass.py:620–625) — the smallest handler in the chain: close the skills
 * window and nothing else. No modal hand-back and no step change, because the main window was
 * never un-modalled in the first place and `DCMainDonePress` (still on step 3) is what finishes
 * the dual class.
 * — verified, unit-tested (r1911-dualclass-subs.test.js).
 */
export function dcSkillsDonePressIn(state) {
	if (!state) return;
	state.skillsWindow?.close();
	state.skillsWindow = null;
}

/** The flow wrapper for `dcSkillsDonePressIn`. */
function dcSkillsDonePress() {
	dcSkillsDonePressIn(flow);
}

/**
 * DCMainBackPress (DualClass.py:261–287) — one step back down the chain.
 *
 * Step 2 → 1 only flips the two step buttons (skills off, class on); the class itself is
 * reset later, when the class button is pressed again (`:271–273`). Step 3 → 2 re-enables the
 * skills button, un-learns the wizard picks **only** when the picker ran (`if NewMageSpells`),
 * nullifies the thief picks and zeroes both memories.
 *
 * Done (control 2) is *not* touched at either step: upstream enables it when the proficiency
 * window confirms (`DCProfsDonePress`, `:537–538`) and never disables it again, so a player who
 * backs out of the skill window can still finish. r1904 verified this against the oracle and
 * removed a port-only `SetState (DISABLED)` that had stood in for upstream's behaviour — see
 * `docs/engine/found-issues.md` (row 78 in the archive was the wrong law).
 *
 * Port seam: upstream reads the `DCMainStep`/`DCMainWindow` globals; the port takes the live
 * flow, so every step boundary is reachable from a test.
 * — verified, unit-tested (r1904-dualclass-back.test.js).
 */
export function dcMainBackPressIn(state, { removeSpells = removeKnownSpells } = {}) {
	if (!state) return;
	if (state.step === 2) {
		// :263–270 — skills off, class on; the class reset waits for the class button.
		state.window?.getControl(4)?.setState(ButtonState.DISABLED);
		state.window?.getControl(3)?.setState(ButtonState.UNPRESSED);
		state.step = 1;
	} else if (state.step === 3) {
		// :274–287 — skills back on, then the picks are un-learned and both memories cleared.
		state.window?.getControl(4)?.setState(ButtonState.UNPRESSED);
		if (state.newMageSpells) removeSpells(state.pc, IE_SPELL_TYPE_WIZARD, 1, 1, true);
		state.skillsSel?.nullify?.();
		state.newPriestMask = 0;
		state.newMageSpells = 0;
		state.step = 2;
	}
}

/** The flow wrapper for `dcMainBackPressIn` — `DCMainBackPress()` over the live globals. */
function dcMainBackPress() {
	dcMainBackPressIn(flow);
}

/**
 * DCMainCancelPress (DualClass.py:247–255) — "simulate pressing the back button until we get
 * back to DCMainStep = 1, to unset all things from the new class", then close the window.
 *
 * The loop is upstream's `while DCMainStep > 1: DCMainBackPress()`. Its progress argument is the
 * step arithmetic itself: `DCMainStep` only ever holds 1–3 and every `DCMainBackPress` strictly
 * lowers it, so at most two iterations can run. The port keeps that bound *explicitly* (rule 21)
 * because `back` is injected here — a back that fails to advance the step would otherwise spin
 * forever instead of raising the IndexError Python would — and it logs (rule 12) when the bound
 * is what stopped it.
 * — verified, unit-tested (r1910-dualclass-cancel.test.js).
 */
export function dcMainCancelPressIn(state, { back = dcMainBackPressIn } = {}) {
	if (!state) return;
	let remaining = 2; // steps 3 → 2 → 1; nothing below 1 is reachable
	while (state.step > 1 && remaining-- > 0) back(state);
	if (state.step > 1) {
		Log(
			LogLevel.WARNING,
			"DualClass",
			"DCMainCancelPress: the back step did not advance, closing anyway (step {})",
			state.step,
		);
	}
	state.window?.close();
}

/** The flow wrapper: `DCMainCancelPress()` over the live globals, then the module reset. */
function dcMainCancelPress() {
	dcMainCancelPressIn(flow);
	flow = null;
}

/**
 * DCMainDonePress (DualClass.py:148–249) — finish the dual class.
 *
 * The numeric class switch runs through the engine core (`core/DualClass.js::dualClass`): MC
 * flags, combo row, dual level layout, XP, THAC0/saves and the old/new class abilities and
 * casting are its laws, and the GUI reports the `NewMageSpells` pick through the seam so the
 * core can honour it. The core runs the window's callbacks after validation,
 * in DualClass.py:156–185 order. Once the switch succeeds, dump unusable
 * equipment, refresh the record sheet and close (:238–245).
 *
 * r1913: the record refresh was missing entirely, so a dual-classed character kept its old
 * class description on the sheet until something else happened to redraw it.
 * — verified, unit-tested (r1913-dualclass-done.test.js).
 */
export async function dcMainDonePressIn(
	state,
	{
		dualClass = (pc, name, opts) => state?.svc?.dualClass?.(pc, name, opts),
		learnPriest = learnPriestSpells,
		dumpItems = dumpUnusableItems,
		updateRecord = updateActorDescription,
		topWindow = () => getScriptingView("WIN_TOP", 0) ?? state?.svc?.getView?.("WIN_TOP", 0) ?? null,
	} = {},
) {
	if (!state) return false;
	const { pc, svc } = state;
	if (!state.className) {
		Log(LogLevel.WARNING, "DualClass", "DCMainDonePress: no class was selected");
		return false;
	}
	const result = await dualClass(pc, state.className, {
		newMageSpells: Boolean(state.newMageSpells),
		saveProfs: (actor) => state.profsSel?.save(actor),
		// DualClass.py:178–182 — the book must exist when the refresh
		// applies Wisdom bonuses (Actor.cpp:2724–2741,2883).
		grantSpells: (actor) => grantPriestSpells(actor, state.newPriestMask, svc, learnPriest),
		saveSkills: (actor) => state.skillsSel?.save?.(actor),
		dumpItems: (actor) => dumpItems(actor, svc), // DualClass.py:236–238
	});
	if (!result?.ok) {
		Log(
			LogLevel.WARNING,
			"DualClass",
			"DCMainDonePress: the class switch refused ({})",
			result?.reason ?? "no dualClass seam",
		);
		return false;
	}
	// DualClass.py:240 — `GUIREC.UpdateActorDescription (GemRB.GetView ("WIN_TOP"))`; the
	// record sheet has to show the new class before the window goes away.
	const records = topWindow();
	if (records) updateRecord(records, pc, svc);
	else
		Log(
			LogLevel.WARNING,
			"DualClass",
			"DCMainDonePress: WIN_TOP is unavailable; the record sheet is stale",
		);
	state.window?.close();
	return true;
}

/** The flow wrapper: `DCMainDonePress()` over the live globals, then the module reset — but
 * only on success: a refused switch leaves the window open and the flow alive so the player can
 * change the pick or cancel. */
async function dcMainDonePress() {
	if (await dcMainDonePressIn(flow)) flow = null;
}
