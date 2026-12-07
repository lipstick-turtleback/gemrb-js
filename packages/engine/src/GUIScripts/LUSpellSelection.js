// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/LUSpellSelection.py — the BG2/EE spell picker.

import { Button, ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getWindow, registerScriptableControl } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Region } from "../core/Region.js";
import { Color } from "../core/RGBAColor.js";
import {
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_WIZARD,
	LSR_KNOWN,
	LSR_OK,
} from "../core/Spellbook.js";
import { IE } from "../includes/ie_stats.js";
import { SClassID } from "../includes/SClassID.js";
import { setSpellIcon, setSprites, setViewFlags } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin } from "./CharGenCommon.js";
import { isBG1, isBG2EE, isIWD2 } from "./GameCheck.js";
import { createScrollbarTemplate } from "./GUIClasses.js";
import {
	getMageSpells,
	getSpellLearningTable,
	hasSorcererBook,
	hasSpell,
	removeKnownSpells,
} from "./Spellbook.js";

const BUTTON_COUNT = 25;
const GENERALIST_KIT = 0x4000;
const PROHIBITED = new Color(200, 0, 0, 100);
const SPECIALIST = new Color(0, 200, 0, 100);

/**
 * OpenSpellsWindow (LUSpellSelection.py:47–223), the BG2/EE picker.
 *
 * `bookType` is upstream's eighth parameter (`:47`): the IWD2 spellbook the picks go into. The IWD2
 * *layout* (thirty buttons, `listspll`'s pairs, `GUIREC:60`) is not ported yet, so on IWD2 this
 * reports the gap instead of drawing a BG2 window over an IWD2 spellbook (rule 12).
 */
export function openSpellsWindow(
	pc,
	table,
	level,
	diff,
	kit,
	svc,
	{ chargen = false, recommend = true, bookType = 0 } = {},
) {
	// :48–92 — everything below is the classic layout: `GUICG:7` in chargen, `GUIREC:8` on a
	// level-up, at most nine pages of `SpellsPickButton`s. On IWD2 upstream keeps the caller's
	// book, raises `ButtonCount` to 30 (`:77–80`) and reads the level-up window's own control ids
	// (`:131–134`), none of which is ported yet; report the gap instead of drawing the classic
	// window over an IWD2 spellbook (rule 12).
	if (isIWD2(svc)) {
		Log(
			LogLevel.WARNING,
			"LUSpellSelection",
			"OpenSpellsWindow: the IWD2 picker is not ported yet (book type {})",
			bookType,
		);
		return null;
	}
	const advance = () => {
		if (chargen) svc.setNextScript("GUICG6");
	};
	const slots = svc.gameData.loadTable(table, true);
	if (!slots) {
		Log(LogLevel.WARNING, "LUSpellSelection", "Missing slot table {}", table);
		return null;
	}
	if (!slots.queryFieldSigned(String(level), "1")) {
		advance();
		return null;
	}
	const learning = svc.gameData.loadTable(getSpellLearningTable(table), true);
	if (!learning) {
		Log(LogLevel.WARNING, "LUSpellSelection", "Missing learning table for {}", table);
		return null;
	}
	const kitMask = kit || GENERALIST_KIT;
	// :41, :77–79 — the book defaults to the mage book; on IWD2 it is the caller's spellbook (the
	// class that matches the table), whatever that is.
	let spellBookType = IE_SPELL_TYPE_WIZARD;
	if (isIWD2(svc)) spellBookType = bookType;
	// :181–185 — specialists get one extra pick per level in chargen (IWD2 counts it only
	// for a wizard spellbook). BonusPoints[] is what the memorisation pass later reads.
	const specialistBonus =
		chargen &&
		kitMask !== GENERALIST_KIT &&
		(!isIWD2(svc) || spellBookType === IE_IWD2_SPELL_WIZARD);
	const pages = [];
	for (let i = 1; i <= 9; i++) {
		const col = String(i);
		const points =
			learning.queryFieldSigned(String(level), col) -
			learning.queryFieldSigned(String(level - diff), col);
		if (points <= 0) continue;
		// :186–192 — every page lists the *learnable* spells: the level's mage spells minus
		// the ones already known. The memorisation pass is not a second list chosen up front;
		// it is entered after the picks are spent (:288–305) and calls ShowKnownSpells().
		const spells = getMageSpells(kitMask, pc.getStat(IE.IE_ALIGNMENT), i, svc).filter(
			({ ref }) => hasSpell(pc, spellBookType, i - 1, ref) < 0,
		);
		pages.push({
			level: i,
			// MemoBook (:386–420): spell-list index -> HasSpell(...) + 1 (0 = not known)
			memo: new Map(),
			// Memorization flag (:158, :300) — only the post-learn pass sets it
			memoizing: false,
			points: points + Number(specialistBonus),
			bonus: Number(specialistBonus),
			spells,
			selected: new Set(),
		});
	}
	if (!pages.length) {
		advance();
		return null;
	}
	const main = chargen ? getWindow(0, "GUICG") : null;
	if (chargen && !main) {
		Log(LogLevel.WARNING, "LUSpellSelection", "Main GUICG window unavailable");
		return null;
	}
	const pack = chargen ? "GUICG" : "GUIREC";
	const id = chargen ? 7 : 8;
	const window = svc.loadWindow(id, pack);
	if (!window) {
		Log(LogLevel.WARNING, "LUSpellSelection", "{} window {} unavailable", pack, id);
		return null;
	}
	if (main) positionCharGenWin(window, main);
	const ee = isBG2EE(svc);
	const done = window.getControl(chargen ? 0 : ee ? 42 : 28);
	const hint = window.getControl(ee ? 41 : chargen ? 27 : 26);
	const remaining = window.getControl(chargen ? 0x1000001b : 0x10000018);
	if (!done || !hint || !remaining) {
		Log(LogLevel.WARNING, "LUSpellSelection", "{} window {} lacks spell controls", pack, id);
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
			scrollbar.setFrame(chargen ? new Region(325, 42, 16, 252) : new Region(290, 142, 16, 252));
			window.addSubview(scrollbar);
			registerScriptableControl(scrollbar, 1000);
		} else {
			Log(
				LogLevel.WARNING,
				"LUSpellSelection",
				"{} window {} scrollbar sprites unavailable",
				pack,
				id,
			);
		}
		if (!chargen) {
			const button = new Button(new Region(231, 345, 42, 42));
			button.controlId = 24;
			window.addSubview(button);
			registerScriptableControl(button, 24);
		}
	}
	const buttons = Array.from({ length: chargen ? 24 : BUTTON_COUNT }, (_, i) =>
		window.getControl(i + (chargen ? 2 : 0)),
	);
	const columnCount = chargen ? 6 : 5;
	// LUSpellSelection.py:153 — the picker owns the GUI variable RowIndex (:665)
	// reads for the scroll offset; the port tracked it locally, leaving the shared
	// dictionary stale for every other script that looks at it (r1489).
	svc.setVar?.("SpellTopIndex", 0);
	const tokens = svc.getTokenDictionary?.();
	let pageIndex = 0;
	let offset = 0;
	// The recommend button exists only in chargen (`SpellsPickButton`, :168–170); the
	// memorisation pass disables it (:381–385).
	let pickButton = null;

	function mark() {
		const page = pages[pageIndex];
		const { spells, selected, memo, points } = page;
		for (let i = 0; i < buttons.length && i + offset < spells.length; i++) {
			const { type } = spells[i + offset];
			const picked = page.memoizing ? memo.has(i + offset) : selected.has(i + offset);
			const state = picked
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

	function canPickSchool(page, entry) {
		return (
			page.points !== 1 ||
			kitMask === GENERALIST_KIT ||
			entry.type === 2 ||
			!page.spells.some(({ type }) => type === 2) ||
			[...page.selected].some((i) => page.spells[i].type === 2)
		);
	}

	function choose(index) {
		const page = pages[pageIndex];
		const entry = page.spells[index];
		if (!entry) {
			// A stale click on a button whose page moved on (e.g. an empty level-1 list in the
			// memorisation pass) is dropped instead of throwing.
			Log(
				LogLevel.WARNING,
				"LUSpellSelection",
				"Spell button {} has no entry on page {}",
				index,
				pageIndex,
			);
			return;
		}
		hint.setText(svc.getString(entry.spell.SpellDesc));
		if (!entry.type) return;
		if (page.memoizing) {
			// MemorizePress (LUSpellSelection.py:386–420) — toggle the MemoBook entry,
			// storing HasSpell(...) + 1 so "not known" stays 0 and is skipped on Done.
			if (page.memo.delete(index)) {
				page.points++;
				done.setDisabled(true);
			} else {
				if (!page.points) return;
				page.points--;
				page.memo.set(index, hasSpell(pc, spellBookType, page.level - 1, entry.ref) + 1);
				if (page.points === 0) done.setDisabled(false);
			}
			mark();
			return;
		}
		if (page.selected.delete(index)) {
			page.points++;
		} else {
			if (!page.points) return;
			// LUSpellSelection.py:504–511,637–663 — reserve the last pick for the school.
			if (!canPickSchool(page, entry)) {
				hint.setText(svc.getString(33381));
				return;
			}
			page.selected.add(index);
			page.points--;
		}
		done.setDisabled(page.points !== 0);
		mark();
	}

	/** SpellsPickPress (LUSpellSelection.py:593–635). */
	function pickRecommended() {
		const page = pages[pageIndex];
		const ref = (hasSorcererBook(pc) & 3) === 3 ? "splautos" : "splautop";
		const recommendations = svc.gameData.loadTable(ref, true);
		if (!recommendations) {
			Log(LogLevel.WARNING, "LUSpellSelection", "Recommendation table {} missing", ref);
			return;
		}
		for (let i = 0; page.points > 0 && i < recommendations.getRowCount(); i++) {
			const spell = recommendations.queryField(i, page.level - 1).toUpperCase();
			const index = page.spells.findIndex(
				(entry, j) => entry.ref === spell && entry.type && !page.selected.has(j),
			);
			if (index < 0) continue;
			if (!canPickSchool(page, page.spells[index])) {
				hint.setText(svc.getString(33381));
				continue;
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
				button.setTooltip("");
				button.setAction(ControlAction.Click, null);
				setViewFlags(button, ButtonFlags.NO_IMAGE); // LUSpellSelection.py:347–349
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
		// :336–338 — ShowKnownSpells() owns the title during the memorisation pass
		// (17189); ShowSpells() only relabels it for a learn page.
		if (title && !page.memoizing) {
			tokens?.set("SPELLLEVEL", String(page.level));
			title.setText(svc.getString(10345));
		}
	}

	function showPage() {
		offset = 0;
		const count = pages[pageIndex].spells.length;
		if (scrollbar) {
			scrollbar.setAction(ControlAction.ValueChange, null);
			const max =
				count > buttons.length ? Math.ceil((count - buttons.length) / columnCount) + 1 : 0;
			scrollbar.setVisible(max > 0);
			scrollbar.setValueRange(0, max);
			// UpdateScrollBar (:225–244) associates the initial value with the upper range.
			scrollbar.setValue(max);
			offset = max * columnCount;
			scrollbar.setAction(ControlAction.ValueChange, (bar) => {
				offset = bar.getValue() * columnCount;
				showSpells();
			});
		}
		done.setDisabled(true);
		showSpells();
	}

	/**
	 * :288–305 — the memorisation pass. `SpellLevel = 0`,
	 * `SpellsSelectPointsLeft[0] = 1 + BonusPoints[0]`, `Memorization = 1`, then
	 * `ShowKnownSpells()` refreshes the page with ALL level-1 mage spells (:331–336 refetches
	 * without the known-spell deletions) and leaves usable only the spells that were picked
	 * to learn — what the learn pass still holds in `SpellBook` (:343–348).
	 */
	function startMemorization() {
		const level1 = pages.find((p) => p.level === 1) ?? {
			selected: new Set(),
			spells: [],
			bonus: 0,
		};
		// :333 — the page keeps the full level-1 list; the picks you just made stay in
		// `SpellBook` and only feed the MemoBook values (`MemoBook[i] = HasSpell(...) + 1`,
		// :412), so a spell that was not learned simply memorises nothing (:253–256).
		const spells = getMageSpells(kitMask, pc.getStat(IE.IE_ALIGNMENT), 1, svc);
		pages.length = 0;
		pages.push({
			level: 1,
			memo: new Map(),
			memoizing: true,
			points: 1 + level1.bonus,
			bonus: level1.bonus,
			spells,
			selected: new Set(),
		});
		pageIndex = 0;
		svc.setVar?.("SpellTopIndex", 0);
		// :336–338 — the title switches to the memorisation string.
		title?.setText(svc.getString(17189));
		// :381–385 — recommendations are a learn-phase affordance.
		pickButton?.setDisabled(true);
		showPage();
	}

	// SpellsDonePress (:246–305) learns the current page in spell order.
	done.setAction(ControlAction.Click, () => {
		const page = pages[pageIndex];
		if (page.points) return;
		// LUSpellSelection.py:253–258 — memorize the MemoBook picks first
		// (GemRB.MemorizeSpell(pc, SpellBookType, SpellLevel, MemoBook[i]-1, 1));
		// BG1/IWD2 chargen memo mode. MemoBook stores HasSpell(...)+1; 0 is skipped.
		if (page.memo.size) {
			const book = pc.spellbook ?? pc.Spellbook;
			for (const [index, knownPlus1] of page.memo) {
				if (!knownPlus1) continue; // spell not in the known book — upstream skips
				const known = book?.getKnownSpell?.(spellBookType, page.level - 1, knownPlus1 - 1);
				const spl = known ?? page.spells[index]?.spell;
				if (spl && !book?.memorizeSpell?.(spl, true)) {
					Log(
						LogLevel.WARNING,
						"LUSpellSelection",
						"MemorizeSpell {} failed",
						spl.SpellResRef ?? index,
					);
				}
			}
			page.memo.clear();
		}
		// :251–258 — a memorisation page only memorises; it never learns.
		if (page.memoizing) {
			window.close();
			advance();
			return;
		}
		// :264–269 — learn the picks (LearnSpell(pc, ref, 0, SpellBookType if IWD2 else -1))
		const sbt = spellBookType === IE_IWD2_SPELL_WIZARD ? spellBookType : -1;
		for (const [index, entry] of page.spells.entries()) {
			if (!page.selected.has(index)) continue;
			const result = pc.learnSpell(entry.ref, 0, sbt);
			if (result !== LSR_OK && result !== LSR_KNOWN) {
				Log(LogLevel.WARNING, "LUSpellSelection", "Learning {} returned {}", entry.ref, result);
			}
		}
		// :270–286 — move to the first later level that still has picks left.
		for (let i = pageIndex + 1; i < pages.length; i++) {
			if (pages[i].points <= 0) continue;
			pageIndex = i;
			// :278 resets SpellTopIndex with each new level
			svc.setVar?.("SpellTopIndex", 0);
			showPage();
			return;
		}
		// :288–305 — BG1 and IWD2 wizard chargen also memorise what they just learned.
		if (chargen && (isBG1(svc) || spellBookType === IE_IWD2_SPELL_WIZARD)) {
			startMemorization();
			return;
		}
		window.close();
		advance();
	});
	if (chargen) {
		// LUSpellSelection.py:113–126 uses classic Cancel 29. BG2:EE places it at 42.
		const cancel = window.getControl(ee ? 42 : 29);
		cancel?.setDisabled(false);
		cancel?.setText(svc.getString(13727));
		cancel?.setHotKey(GEM_KEY.ESCAPE);
		cancel?.setAction(ControlAction.Click, () => {
			removeKnownSpells(pc, IE_SPELL_TYPE_WIZARD, 1, 9, true);
			window.close();
			svc.setNextScript("CharGen6");
		});
		if (recommend) {
			pickButton = window.getControl(ee ? 43 : 30);
			pickButton?.setDisabled(false);
			pickButton?.setText(svc.getString(34210));
			pickButton?.setAction(ControlAction.Click, pickRecommended);
		}
	}
	done.setText(svc.getString(11973));
	done.setHotKey(GEM_KEY.RETURN);
	showPage();
	if (chargen && recommend) window.focus();
	else window.displayModal(ModalShadow.Gray);
	return window;
}
