// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/LUSpellSelection.py — the BG2/EE non-chargen spell picker.

import { Button, ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { registerScriptableControl } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Region } from "../core/Region.js";
import { Color } from "../core/RGBAColor.js";
import { IE_SPELL_TYPE_WIZARD, LSR_KNOWN, LSR_OK } from "../core/Spellbook.js";
import { IE } from "../includes/ie_stats.js";
import { SClassID } from "../includes/SClassID.js";
import { setSpellIcon, setSprites } from "../plugins/GUIScript/GUIScript.js";
import { isBG2EE } from "./GameCheck.js";
import { createScrollbarTemplate } from "./GUIClasses.js";
import { getMageSpells, getSpellLearningTable, hasSpell } from "./Spellbook.js";

const BUTTON_COUNT = 25;
const GENERALIST_KIT = 0x4000;
const PROHIBITED = new Color(200, 0, 0, 100);
const SPECIALIST = new Color(0, 200, 0, 100);

/** OpenSpellsWindow (LUSpellSelection.py:47–223), the GUIREC:8 branch. */
export function openSpellsWindow(pc, table, level, diff, kit, svc) {
	const slots = svc.gameData.loadTable(table, true);
	if (!slots) {
		Log(LogLevel.WARNING, "LUSpellSelection", "Missing slot table {}", table);
		return null;
	}
	if (!slots.queryFieldSigned(String(level), "1")) return null;
	const learning = svc.gameData.loadTable(getSpellLearningTable(table), true);
	if (!learning) {
		Log(LogLevel.WARNING, "LUSpellSelection", "Missing learning table for {}", table);
		return null;
	}
	const kitMask = kit || GENERALIST_KIT;
	const pages = [];
	for (let i = 1; i <= 9; i++) {
		const col = String(i);
		const points =
			learning.queryFieldSigned(String(level), col) -
			learning.queryFieldSigned(String(level - diff), col);
		if (points <= 0) continue;
		const spells = getMageSpells(kitMask, pc.getStat(IE.IE_ALIGNMENT), i, svc).filter(
			({ ref }) => hasSpell(pc, IE_SPELL_TYPE_WIZARD, i - 1, ref) < 0,
		);
		pages.push({ level: i, points, spells, selected: new Set() });
	}
	if (!pages.length) return null;
	const window = svc.loadWindow(8, "GUIREC");
	if (!window) {
		Log(LogLevel.WARNING, "LUSpellSelection", "GUIREC:8 is unavailable");
		return null;
	}
	const ee = isBG2EE(svc);
	const done = window.getControl(ee ? 42 : 28);
	const hint = window.getControl(ee ? 41 : 26);
	const remaining = window.getControl(0x10000018);
	if (!done || !hint || !remaining) {
		Log(LogLevel.WARNING, "LUSpellSelection", "GUIREC:8 is missing required controls");
		window.close();
		return null;
	}
	const title = window.getControl(0x10000000);
	let scrollbar = window.getControl(ee ? 40 : 1000);
	if (!ee) {
		// LUSpellSelection.py:143–149 adds the last icon and scrollbar in classic.
		const template = createScrollbarTemplate((ref) =>
			svc.gameData.getFactoryResource(ref, SClassID.IE_BAM_CLASS_ID, true),
		);
		if (template) {
			scrollbar = template;
			scrollbar.controlId = 1000;
			scrollbar.setFrame(new Region(290, 142, 16, 252));
			window.addSubview(scrollbar);
			registerScriptableControl(scrollbar, 1000);
		} else {
			Log(LogLevel.WARNING, "LUSpellSelection", "GUIREC:8 scrollbar sprites are unavailable");
		}
		const button = new Button(new Region(231, 345, 42, 42));
		button.controlId = 24;
		window.addSubview(button);
		registerScriptableControl(button, 24);
	}
	const buttons = Array.from({ length: BUTTON_COUNT }, (_, i) => window.getControl(i));
	const tokens = svc.getTokenDictionary?.();
	let pageIndex = 0;
	let offset = 0;

	function mark() {
		const { spells, selected, points } = pages[pageIndex];
		for (let i = 0; i < buttons.length && i + offset < spells.length; i++) {
			const { type } = spells[i + offset];
			const state = selected.has(i + offset)
				? ButtonState.SELECTED
				: type === 2
					? ButtonState.FAKEDISABLED
					: type === 1
						? ButtonState.UNPRESSED
						: ButtonState.LOCKED;
			buttons[i]?.setState(state);
		}
		remaining.setText(String(points));
	}

	function choose(index) {
		const page = pages[pageIndex];
		const entry = page.spells[index];
		hint.setText(svc.getString(entry.spell.SpellDesc));
		if (!entry.type) return;
		if (page.selected.delete(index)) {
			page.points++;
		} else {
			if (!page.points) return;
			// LUSpellSelection.py:504–511,637–663 — reserve the last pick for the school.
			if (
				page.points === 1 &&
				kitMask !== GENERALIST_KIT &&
				entry.type !== 2 &&
				page.spells.some(({ type }) => type === 2) &&
				![...page.selected].some((i) => page.spells[i].type === 2)
			) {
				hint.setText(svc.getString(33381));
				return;
			}
			page.selected.add(index);
			page.points--;
		}
		done.setDisabled(page.points !== 0);
		mark();
	}

	function showSpells() {
		const page = pages[pageIndex];
		for (let i = 0; i < buttons.length; i++) {
			const button = buttons[i];
			if (!button) continue;
			const index = offset + i;
			const entry = page.spells[index];
			if (!entry) {
				button.setState(ButtonState.DISABLED);
				button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
				continue;
			}
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			button.setTooltip(svc.getString(entry.spell.SpellName));
			button.setAction(ControlAction.Click, () => choose(index));
			setSprites(svc, button, "GUIBTBUT", 0, 0, 1, 2, 3);
			setSpellIcon(svc, button, entry.ref, 1);
			button.setFlags(ButtonFlags.PICTURE, BitOp.OR);
			button.setBorder(
				0,
				entry.type === 2 ? SPECIALIST : PROHIBITED,
				entry.type !== 1,
				entry.type === 0,
			);
		}
		mark();
		tokens?.set("number", String(page.points));
		hint.setText(svc.getString(17250));
		if (title) {
			tokens?.set("SPELLLEVEL", String(page.level));
			title.setText(svc.getString(10345));
		}
	}

	function showPage() {
		offset = 0;
		const count = pages[pageIndex].spells.length;
		if (scrollbar) {
			scrollbar.setAction(ControlAction.ValueChange, null);
			const max = count > BUTTON_COUNT ? Math.ceil((count - BUTTON_COUNT) / 5) + 1 : 0;
			scrollbar.setVisible(max > 0);
			scrollbar.setValueRange(0, max);
			// UpdateScrollBar (:225–244) associates the initial value with the upper range.
			scrollbar.setValue(max);
			offset = max * 5;
			scrollbar.setAction(ControlAction.ValueChange, (bar) => {
				offset = bar.getValue() * 5;
				showSpells();
			});
		}
		done.setDisabled(true);
		showSpells();
	}

	// SpellsDonePress (:246–305) learns the current page in spell order.
	done.setAction(ControlAction.Click, () => {
		const page = pages[pageIndex];
		if (page.points) return;
		for (const [index, entry] of page.spells.entries()) {
			if (!page.selected.has(index)) continue;
			const result = pc.learnSpell(entry.ref, 0, -1);
			if (result !== LSR_OK && result !== LSR_KNOWN) {
				Log(LogLevel.WARNING, "LUSpellSelection", "Learning {} returned {}", entry.ref, result);
			}
		}
		pageIndex++;
		if (pageIndex < pages.length) showPage();
		else window.close();
	});
	done.setText(svc.getString(11973));
	done.setHotKey(GEM_KEY.RETURN);
	showPage();
	window.displayModal(ModalShadow.Gray);
	return window;
}
