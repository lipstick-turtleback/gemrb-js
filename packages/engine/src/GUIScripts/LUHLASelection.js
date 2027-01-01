// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/LUHLASelection.py.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getGuiDictionary, registerScriptableControl } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import {
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	LS_MEMO,
} from "../core/Spellbook.js";
import { corrects, gameProfile, textRef } from "../games/index.js";
import {
	applyNamedEffect,
	setSpellIcon,
	setSprites,
	setViewFlags,
} from "../plugins/GUIScript/GUIScript.js";
import { showHint } from "./Descriptions.js";
import { hasTOB } from "./GameCheck.js";
import { addGridScrollBar } from "./GUIClasses.js";
import { getClassRowName, getKitRowName, isDualClassed } from "./GUICommon.js";
import { learnSpellCopies } from "./Spellbook.js";

const HLA = { name: "HLA", opcode: -1 };
const LOCKED_COLOR = new Color(200, 0, 0, 100);

/** LevelUp.py:192–225: count each class's levels at or beyond FIRST_LEVEL. */
export function getHLACount(pc, classes, svc) {
	if (!hasTOB(svc) || !classes.length) return 0;
	const table = svc.gameData.loadTable("lunumab", true);
	const className = classes.length === 1 ? classes[0].name : getClassRowName(pc);
	const rate = table?.queryFieldSigned(className, "RATE");
	if (!rate || rate < 0) {
		Log(LogLevel.WARNING, "LUHLASelection", "Invalid HLA rate for {}", className);
		return 0;
	}
	let count = 0;
	for (const cls of classes) {
		const row = classes.length > 1 ? `MULTI${classes.length}${cls.name}` : className;
		const first = table.queryFieldSigned(row, "FIRST_LEVEL");
		if (cls.newLevel < first) return 0;
		count += cls.level < first ? cls.newLevel - first + 1 : cls.newLevel - cls.level;
	}
	return Math.floor(count / rate);
}

/** GetHLAs (LUHLASelection.py:278–384). */
function getHLAs(pc, classes, svc) {
	const abbreviation = svc.gameData.loadTable("luabbr", true);
	if (!abbreviation) {
		Log(LogLevel.WARNING, "LUHLASelection", "luabbr table unavailable");
		return [];
	}
	const previous = (ref) =>
		ref === "*" ? 0 : pc.fxqueue.countEffects(HLA, 0xffffffff, 0xffffffff, ref.slice(3));
	const kitName = getKitRowName(pc, classes.length === 1 && !isDualClassed(pc));
	const alignment = pc.getStat(IE.IE_ALIGNMENT);
	const list = [];
	for (const cls of classes) {
		const tableRef = `lu${abbreviation.queryField(kitName || cls.name, "ABBREV")}`;
		const table = svc.gameData.loadTable(tableRef, true);
		if (!table) {
			Log(LogLevel.WARNING, "LUHLASelection", "Ability table {} unavailable", tableRef);
			continue;
		}
		for (let row = 0; row < table.getRowCount(); row++) {
			const ref = table.queryField(row, 0);
			if (ref === "*") break;
			const ability = {
				ref,
				eligible: false,
				count: previous(ref),
				prereq: table.queryField(row, 6),
				exclusion: table.queryField(row, 7),
				selected: false,
			};
			const inRange =
				table.queryFieldSigned(row, 3) <= cls.newLevel &&
				table.queryFieldSigned(row, 4) >= cls.newLevel;
			if (inRange) {
				const restriction = table.queryField(row, 8);
				if (
					(restriction === "ALL_EVIL" && alignment < 6) ||
					(restriction === "ALL_GOOD" && alignment > 2)
				)
					continue;
				ability.eligible =
					ability.count < table.queryFieldSigned(row, 5) &&
					!previous(ability.exclusion) &&
					(ability.prereq === "*" || previous(ability.prereq) > 0);
			}
			list.push(ability);
		}
	}
	return list;
}

/** HLARecheckPrereqs (LUHLASelection.py:387–425). */
function recheck(list, changed) {
	const known = (ref) => list.some((ability) => ability.ref === ref && ability.count > 0);
	const unlearned = (ref) => list.some((ability) => ability.ref === ref && ability.count <= 0);
	for (const ability of list) {
		if (ability === changed) continue;
		if (ability.exclusion === changed.ref) {
			if (changed.count > 0) ability.eligible = false;
			else if (ability.prereq === "*" || known(ability.prereq)) ability.eligible = true;
		}
		if (ability.prereq === changed.ref) {
			if (changed.count <= 0) ability.eligible = false;
			else if (ability.exclusion === "*" || unlearned(ability.exclusion)) ability.eligible = true;
		}
	}
}

/** OpenHLAWindow and HLA selection (LUHLASelection.py:29–276). */
export function openHLAWindow(pc, classes, count, svc, onDone) {
	const window = svc.loadWindow(8, "GUIREC");
	if (!window) {
		Log(LogLevel.WARNING, "LUHLASelection", "GUIREC:8 unavailable");
		return null;
	}
	const ee = gameProfile(svc).extendedSpellControls;
	const done = window.getControl(ee ? 42 : 28);
	const hint = window.getControl(ee ? 41 : 26);
	const remaining = window.getControl(0x10000018);
	if (!done || !hint || !remaining) {
		Log(LogLevel.WARNING, "LUHLASelection", "GUIREC:8 lacks HLA controls");
		window.close();
		return null;
	}
	const list = getHLAs(pc, classes, svc);
	let points = Math.min(count, list.filter(({ eligible }) => eligible).length);
	svc.setVar?.("HLACount", points);
	window.getControl(0x10000017)?.setText(svc.getString(textRef(svc, 63818)));
	if (list.length >= 25 && !window.getControl(24)) {
		const button = new Button(new Region(231, 345, 42, 42));
		button.controlId = 24;
		window.addSubview(button);
		registerScriptableControl(button, 24);
	}
	const buttons = Array.from({ length: list.length < 25 ? 24 : 25 }, (_, i) =>
		window.getControl(i),
	);
	// Port addition (HLA-SPARE-1): BG2:EE authors the 25th slot and a second plate button (43)
	// in GUIREC:8. LUHLASelection.py:141–144 skips the slot for a list under 25 and nothing ever
	// names the button, so an empty frame and a blank button that does nothing stayed on screen.
	if (list.length < 25) window.getControl(24)?.setVisible(false);
	if (corrects(svc, "HLA-SPARE-1")) window.getControl(ee ? 43 : 29)?.setVisible(false);
	const vars = getGuiDictionary();
	// LUHLASelection.py:27 initializes the offset. Reset it on each open so
	// a previous long list cannot offset the next character's short list.
	vars.set("HLATopIndex", 0);
	if (list.length > 25) {
		const scrollbar = addGridScrollBar(window, buttons, new Region(290, 142, 16, 252), svc);
		if (scrollbar) {
			// LISTTOP-1: upstream (:83) opens at the end of the list, one empty row too far
			scrollbar.bindDictVariable("HLATopIndex", 0, [0, Math.ceil((list.length - 25) / 5)]);
			scrollbar.setAction(ControlAction.ValueChange, draw);
			window.setEventProxy(scrollbar);
		} else {
			Log(LogLevel.WARNING, "LUHLASelection", "GUIREC:8 scrollbar unavailable");
		}
	}
	function draw() {
		const offset = (vars.get("HLATopIndex") ?? 0) * 5;
		for (const [i, button] of buttons.entries()) {
			if (!button) continue;
			const ability = list[offset + i];
			const ref = ability?.ref.slice(3);
			const spell = ref && svc.gameData.getSpell(ref, true);
			button.setDisabled(!spell);
			if (!spell) {
				button.setTooltip("");
				button.setAction(ControlAction.Click, null);
				setViewFlags(button, ButtonFlags.NO_IMAGE); // LUHLASelection.py:143–148
				continue;
			}
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			button.setTooltip(svc.getString(spell.SpellName));
			button.setAction(ControlAction.Click, () => choose(ability, spell));
			setSprites(svc, button, "GUIBTBUT", 0, 0, 1, 2, 3);
			setSpellIcon(svc, button, ref, 1);
			button.setFlags(ButtonFlags.PICTURE, BitOp.OR);
			button.setBorder(0, LOCKED_COLOR, !ability.eligible, !ability.eligible);
			button.setState(
				ability.selected
					? ButtonState.SELECTED
					: ability.eligible
						? ButtonState.UNPRESSED
						: ButtonState.LOCKED,
			);
		}
		// bg2/LUHLASelection.py:181–182 — the points token, then the hint strref that
		// carries `<number>` is refetched from the TLK so the substitution lands.
		svc.SetToken?.("number", String(points));
		showHint(hint, svc.getString(textRef(svc, 63817)), svc);
		remaining.setText(String(points));
		done.setDisabled(points !== 0);
	}
	function choose(ability, spell) {
		if (
			ability.eligible &&
			ability.selected &&
			!list.some((pick) => pick.selected && pick.prereq === ability.ref)
		) {
			ability.selected = false;
			ability.count--;
			points++;
			recheck(list, ability);
			draw();
		} else if (ability.eligible && !ability.selected && points > 0) {
			ability.selected = true;
			ability.count++;
			points--;
			recheck(list, ability);
			draw();
		}
		showHint(hint, svc.getString(spell.SpellDesc), svc);
	}
	done.makeDefault(); // :45 MakeDefault
	done.setText(svc.getString(11973));
	done.setAction(ControlAction.Click, () => {
		if (points !== 0) return;
		for (const { ref, selected, count: taken } of list) {
			if (!selected) continue;
			const resref = ref.slice(3);
			if (ref.startsWith("AP_")) {
				if (svc.ApplySpell) svc.ApplySpell(pc, resref, pc);
				else Log(LogLevel.WARNING, "LUHLASelection", "ApplySpell unavailable for {}", resref);
			} else if (ref.startsWith("GA_")) {
				const book = ref.slice(5, 7);
				const type =
					book === "PR"
						? IE_SPELL_TYPE_PRIEST
						: book === "WI"
							? IE_SPELL_TYPE_WIZARD
							: IE_SPELL_TYPE_INNATE;
				learnSpellCopies(
					pc,
					resref,
					type,
					type === IE_SPELL_TYPE_INNATE ? 0 : Number(ref[7]) - 1,
					1,
					LS_MEMO,
				);
			}
			applyNamedEffect(pc, "HLA", taken, 0, resref);
		}
		window.close();
		svc.setVar?.("HLACount", 0);
		onDone();
	});
	draw();
	window.displayModal(ModalShadow.Gray);
	return window;
}
