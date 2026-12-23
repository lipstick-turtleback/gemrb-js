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
import {
	GTV,
	setSpellIcon,
	setSprites,
	setViewFlags,
	tableGetValue,
} from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { isAnyEE, isBG1, isBG2, isBG2EE, isBG2OrEE, isIWD2 } from "./GameCheck.js";
import { createScrollbarTemplate } from "./GUIClasses.js";
import { finishLevelUp } from "./iwd2/GUIREC.js";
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
 * OpenSpellsWindow (LUSpellSelection.py:47–223) — the spell picker of every game family.
 *
 * One function with per-game branches, as upstream has it: the classic layout (`GUICG:7` in
 * chargen, `GUIREC:8` on a level-up, 25 spell buttons) and the IWD2 one (`:77–80` thirty buttons,
 * `:131–134` the record sheet's own control ids, `:158–165` the level-up class row the walk is
 * indexed by, `:145` `EnhanceGUI` off so no scrollbar is added). `bookType` is upstream's eighth
 * parameter (`:47`), the IWD2 spellbook the picks go into.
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
	const iwd2 = isIWD2(svc);
	// :77–80 — IWD2's level-up window is a six-wide grid of thirty buttons; the classic one is a
	// five-wide grid of 24 plus the sorcerer's 25th, added below with the scrollbar.
	const iwd2LevelUp = iwd2 && !chargen;
	const buttonCount = iwd2LevelUp ? 30 : BUTTON_COUNT;
	// RowIndex (:665–681) steps a page at a time: six in chargen and on IWD2, five elsewhere.
	const columnCount = chargen || iwd2LevelUp ? 6 : 5;
	// the window, once it exists — bg1's limb below closes it before its own next() runs
	let spellsWindow = null;
	/** :84–94 — chargen's next page when there is nothing to learn; a level-up just returns. */
	const nextCharGenStep = () => {
		if (!chargen) return;
		if (isBG2(svc) || isAnyEE(svc))
			svc.setNextScript("GUICG6"); // :85–86
		else if (isBG1(svc)) {
			// :87–89 — bg1 closes the picker itself, then hands over to its own
			// CharGenCommon.next(); that module is not ported (bg2/EE and IWD2 are what boot).
			spellsWindow?.close();
			Log(
				LogLevel.WARNING,
				"LUSpellSelection",
				"OpenSpellsWindow: bg1's CharGenCommon.next is not ported; the spells step stops here",
			);
		} else if (isIWD2(svc))
			svc.setNextScript("CharGen7"); // :90–91
		else svc.setNextScript("GUICG6");
	};
	const slots = svc.gameData.loadTable(table, true);
	if (!slots) {
		Log(LogLevel.WARNING, "LUSpellSelection", "Missing slot table {}", table);
		return null;
	}
	if (!slots.queryFieldSigned(String(level), "1")) {
		nextCharGenStep();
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
	// :158–165 — `Class` is the actor's CLASSID, except on an IWD2 level-up, where upstream reads
	// the level-up's own class row and its CLASSID (the row is an index into classes.2da).
	let classId = pc.getStat(IE.IE_CLASS);
	if (iwd2LevelUp) {
		const luClass = svc.getVar?.("LUClass") || 0;
		const classText = getCommonTables()?.ClassText ?? null;
		const luClassName = classText?.getRowName?.(luClass) ?? null;
		classId = tableGetValue(classText, luClassName, "CLASSID", GTV.INT);
		if (!(classId > 0)) {
			Log(
				LogLevel.ERROR,
				"LUSpellSelection",
				"OpenSpellsWindow: no CLASSID for the level-up class {}",
				luClass,
			);
			return null;
		}
	}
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
		const spells = getMageSpells(kitMask, pc.getStat(IE.IE_ALIGNMENT), i, svc, classId).filter(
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
		nextCharGenStep();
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
	spellsWindow = window;
	const ee = isBG2EE(svc);
	// :107–140 — the record sheet's own ids on IWD2 (done 33, text 30, points 0x10000022)
	const done = window.getControl(chargen ? 0 : iwd2 ? 33 : ee ? 42 : 28);
	const hint = window.getControl(ee ? 41 : chargen ? 27 : iwd2 ? 30 : 26);
	const remaining = window.getControl(chargen ? 0x1000001b : iwd2 ? 0x10000022 : 0x10000018);
	if (!done || !hint || !remaining) {
		Log(LogLevel.WARNING, "LUSpellSelection", "{} window {} lacks spell controls", pack, id);
		window.close();
		return null;
	}
	// Port addition (HLA-SPARE-1): only chargen has a "pick for me" button
	// (LUSpellSelection.py:123–128); BG2:EE's level-up window authors the same plate as 43, blank
	// and without an action.
	if (ee && !chargen) window.getControl(43)?.setVisible(false);
	const title = window.getControl(0x10000000);
	// :63–65 — EnhanceGUI is set for every classic non-EE build and never on IWD2, so the added
	// scrollbar and the sorcerer's 25th button do not exist there.
	const enhance = !ee && !iwd2;
	// :45/:136 — 1000 everywhere except BG2:EE's *level-up* limb, which reassigns 40. A
	// chargen therefore finds no scrollbar at all: upstream's `GetControl(1000)` is null and
	// `UpdateScrollBar` returns at :226–227, while the port used to take the authored GUICG:7
	// control 40 (a ScrollBar with range [0,279]) and scroll a grid upstream cannot (SPB-4).
	let scrollbar = window.getControl(ee && !chargen ? 40 : 1000);
	if (enhance) {
		// LUSpellSelection.py:143–149 adds the last icon and scrollbar in classic.
		const template = createScrollbarTemplate(
			(ref) => svc.gameData.getFactoryResource(ref, SClassID.IE_BAM_CLASS_ID, true),
			svc,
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
	const buttons = Array.from({ length: chargen ? 24 : buttonCount }, (_, i) =>
		window.getControl(i + (chargen ? 2 : 0)),
	);
	// LUSpellSelection.py:153 — the picker owns the GUI variable RowIndex (:665)
	// reads for the scroll offset; the port tracked it locally, leaving the shared
	// dictionary stale for every other script that looks at it (r1489).
	svc.setVar?.("SpellTopIndex", 0);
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
			// A memorisation page marks only what it offers: a never-learned button was
			// disabled by :343–349 before ShowSelectedSpells ran, so it keeps that state (SPB-2).
			if (page.memoizing && !page.learned?.has(spells[i + offset].ref)) continue;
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
			// :343–349 — the memorisation page only offers what the learn pass put in
			// `SpellBook`; every other button is disabled, imageless and unpressable, so a spell
			// that was never learned cannot spend the single memorisation point and then
			// memorise nothing on Done (`HasSpell(...) == -1`, :412) — SPB-2.
			if (page.memoizing && !page.learned?.has(entry.ref)) {
				button.setState(ButtonState.DISABLED);
				button.setTooltip("");
				button.setAction(ControlAction.Click, null);
				setViewFlags(button, ButtonFlags.NO_IMAGE);
				continue;
			}
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			button.setTooltip(svc.getString(entry.spell.SpellName));
			button.setAction(ControlAction.Click, () => choose(index));
			// :494–497 — BG2/EE use the unpressed/pressed pair 2/3, everything else 24/25
			if (isBG2(svc) || isAnyEE(svc)) setSprites(svc, button, "GUIBTBUT", 0, 0, 1, 2, 3);
			else setSprites(svc, button, "GUIBTBUT", 0, 0, 1, 24, 25);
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
		// LUSpellSelection.py:372,472 — the remaining-points token; the memorisation
		// pane and the picker share it through the TLK dictionary.
		svc.SetToken?.("number", String(page.points));
		// :373 (ShowKnownSpells) vs :473 (ShowSpells) — the two pages carry different hints.
		// Port deviation (LUHINT-1): LUSpellSelection.py:473 shows chargen's 17250 at a level-up
		// too, which speaks of "the beginning of the game" and a "Pick For Me" button this window
		// does not have. BG2:EE ships the sorcerer's sentence as 55488 ("the ability to cast") and
		// the new mage's as 55489 ("knowledge of"); a dual class starts at its first level (diff).
		const levelUpHint = diff < level ? 55488 : 55489;
		const learnHint = ee && !chargen ? levelUpHint : 17250;
		hint.setText(svc.getString(page.memoizing ? 17253 : learnHint));
		// :336–338 — ShowKnownSpells() owns the title during the memorisation pass
		// (17189); ShowSpells() only relabels it for a learn page.
		if (title && !page.memoizing) {
			svc.SetToken?.("SPELLLEVEL", String(page.level)); // LUSpellSelection.py:476
			title.setText(svc.getString(10345));
		}
	}

	function showPage() {
		offset = 0;
		const count = pages[pageIndex].spells.length;
		if (scrollbar) {
			scrollbar.setAction(ControlAction.ValueChange, null);
			// UpdateScrollBar (:225–244): `ButtonCount` is 24 in every game and
			// `ExtraSpellButtons()` (:683–689) adds one only outside chargen, so a chargen page
			// scrolls at 25 spells. The old code compared against the *drawn* count (25, IWD2's
			// 30), which left a 25-spell chargen page with `max == 0`: its last spell was
			// unreachable (SPB-1). `extraCount` is measured from `ButtonCount` (never from the
			// threshold), and the level-up step is the five-wide row even on IWD2's six-wide grid.
			const extra = count - 24;
			let max = 0;
			if (count > 24 + ((enhance || ee) && !chargen ? 1 : 0)) {
				max = chargen ? Math.ceil(extra / 6) + 1 : Math.ceil((extra - 1) / 5) + 1;
			}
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
		// :335 — the page keeps the full level-1 list; the picks you just made stay in
		// `SpellBook` and only feed the MemoBook values (`MemoBook[i] = HasSpell(...) + 1`,
		// :412), so a spell that was not learned simply memorises nothing (:253–256).
		// :331–336 — ShowKnownSpells refetches the list, and it passes the same `Class` the
		// learn page did (IWD2 has no other way to name the book's list)
		const spells = getMageSpells(kitMask, pc.getStat(IE.IE_ALIGNMENT), 1, svc, classId);
		// `SpellBook` (:331–336) is carried into the memorisation pass by ResRef, not by index:
		// the refetch returns the same spells, but the learn page had already filtered some out.
		const learned = new Set([...level1.selected].map((i) => level1.spells[i]?.ref).filter(Boolean));
		pages.length = 0;
		pages.push({
			level: 1,
			memo: new Map(),
			memoizing: true,
			points: 1 + level1.bonus,
			bonus: level1.bonus,
			spells,
			learned,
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

	/**
	 * CloseAndContinue (LUSpellSelection.py:307–325) — close the window and name the next step:
	 * the chargen page for BG2/EE (`GUICG6`), IWD2's `CharGen7`, and on a level-up the record
	 * sheet's own `FinishLevelUp` on IWD2 (the classic games simply drop back to the sheet).
	 */
	const closeAndContinue = () => {
		// :311 — the classic non-EE build leaves closing to the chargen limb
		if (!chargen || isBG2(svc) || isAnyEE(svc) || iwd2) window.close();
		if (chargen) nextCharGenStep();
		else if (iwd2) finishLevelUp(svc); // :62–66
	};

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
			closeAndContinue();
			return;
		}
		// :264–269 — learn the picks. Upstream hands GemRB.LearnSpell a *book type*
		// (`SpellBookType if IWD2 else -1`); the binding turns that into the book mask the actor
		// takes (GUIScript.cpp:6005–6030), so the shift happens here.
		const sbt = iwd2 ? 1 << spellBookType : -1;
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
		closeAndContinue();
	});
	if (chargen) {
		// :116–121 — the oracle reads classic Cancel **29** and has no game branch; a null
		// control is falsy, so on a BG2:EE chargen (which authors no 29) upstream enables no
		// cancel button and no Escape at all. The port's `ee ? 42` was an invention presented
		// as upstream's, and control 42 is a real authored button: pressing it wiped every
		// known spell and jumped to CharGen6 (SPB-5). Retired to the oracle's id.
		const cancel = window.getControl(29);
		cancel?.setDisabled(false);
		cancel?.setText(svc.getString(13727));
		cancel?.setHotKey(GEM_KEY.ESCAPE);
		// SpellsCancelPress (:567–591): forget every spell of *this* book, then go back the
		// way the game's chargen goes back — BG2/EE "CharGen6", BG1 CharGenCommon.back(),
		// IWD2 "Feats". The port used the wizard book and "CharGen6" for every game.
		cancel?.setAction(ControlAction.Click, () => {
			removeKnownSpells(pc, spellBookType, 1, 9, true, 0, svc);
			window.close();
			if (isBG2OrEE(svc)) svc.setNextScript("CharGen6");
			else if (isBG1(svc))
				Log(
					LogLevel.WARNING,
					"LUSpellSelection",
					"SpellsCancelPress: bg1's CharGenCommon.back is not ported; chargen stays here",
				);
			else if (iwd2) svc.setNextScript("Feats");
			else
				Log(LogLevel.WARNING, "LUSpellSelection", "Uh-oh in SpellsCancelPress in {}", svc.gameType);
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
