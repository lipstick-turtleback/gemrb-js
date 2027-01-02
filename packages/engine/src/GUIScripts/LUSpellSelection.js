// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/LUSpellSelection.py — the BG2/EE spell picker.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getWindow, registerScriptableControl } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import {
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_DRUID,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_WIZARD,
	LSR_KNOWN,
	LSR_OK,
} from "../core/Spellbook.js";
import { corrects, gameProfile, hasBG2Pages, textRef } from "../games/index.js";
import {
	GTV,
	setSpellIcon,
	setSprites,
	setViewFlags,
	tableGetValue,
} from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { showHint } from "./Descriptions.js";
import { isAnyEE, isBG1, isBG2, isIWD2 } from "./GameCheck.js";
import { addGridScrollBar } from "./GUIClasses.js";
import { getClassRowName } from "./GUICommon.js";
import { placeOverPage } from "./GUICommonWindows.js";
import { positionCharGenWin as positionCharGenWinIwd2 } from "./iwd2/CharOverview.js";
import { finishLevelUp } from "./iwd2/GUIREC.js";
import {
	getKnownSpellsLevel,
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
const PICKED = { ...SPECIALIST, r: 230, g: 190, b: 60, a: 255 };

/**
 * NeedsOnlyMemoStep (LUSpellSelection.py:280–301) — whether the class knows its spells already and only prepares some of them.
 * Icewind Dale II's rule; rangers and paladins have no spells at their first level.
 */
export function needsOnlyMemoStep(svc, bookType, chargen) {
	const priests = [IE_IWD2_SPELL_CLERIC, IE_IWD2_SPELL_DRUID, IE_IWD2_SPELL_DOMAIN];
	return Boolean(chargen) && isIWD2(svc) && priests.includes(bookType);
}

/** The title and the hint of a page that prepares spells. Port deviation (PRIESTPREP-1): upstream has one hint for all three. */
const MEMO_TEXTS = new Map([
	[IE_IWD2_SPELL_CLERIC, { title: 17224, hint: 17254 }],
	[IE_IWD2_SPELL_DRUID, { title: 17224, hint: 17254 }],
	[IE_IWD2_SPELL_DOMAIN, { title: 39848, hint: 39852 }],
]);
const ARCANE_MEMO_TEXTS = { title: 17189, hint: 17253 };

/**
 * OpenSpellsWindow (LUSpellSelection.py:51–301) — the spell picker of every game family.
 *
 * One function with per-game branches, as upstream has it: the classic layout (`GUICG:7` in
 * chargen, `GUIREC:8` on a level-up, 25 spell buttons) and the IWD2 one (`:82–85` thirty buttons,
 * `:141–144` the record sheet's own control ids, `:172–179` the level-up class row the walk is
 * indexed by, `:155` `EnhanceGUI` off so no scrollbar is added). `bookType` is upstream's eighth
 * parameter (`:51`), the IWD2 spellbook the picks go into.
 */
export function openSpellsWindow(
	pc,
	mageTable,
	level,
	diff,
	kit,
	svc,
	{ chargen = false, recommend = true, bookType = 0 } = {},
) {
	const iwd2 = isIWD2(svc);
	// :82–85 — IWD2's level-up window is a six-wide grid of thirty buttons; the classic one is a
	// five-wide grid of 24 plus the sorcerer's 25th, added below with the scrollbar.
	const iwd2LevelUp = iwd2 && !chargen;
	const buttonCount = iwd2LevelUp ? 30 : BUTTON_COUNT;
	// RowIndex (:754–770) steps a page at a time: six in chargen and on IWD2, five elsewhere.
	const columnCount = chargen || iwd2LevelUp ? 6 : 5;
	// the window, once it exists — bg1's limb below closes it before its own next() runs
	let spellsWindow = null;
	/** :102–104 — chargen's next page when there is nothing to learn; a level-up is over. */
	const nextCharGenStep = () => {
		if (!chargen) {
			// CloseAndContinue (:417–419): IWD2's chain ends in FinishLevelUp, also without a new spell.
			// Unported, a sorcerer's level without one was lost. Port deviation (rule 25; LUNOSPELL-1):
			// :102–104 returns for a level without slots (a new bard's), which loses that level upstream.
			if (iwd2) finishLevelUp(svc);
			return;
		}
		if (isBG2(svc) || isAnyEE(svc))
			svc.setNextScript("GUICG6"); // :103–103
		else if (isBG1(svc)) {
			// :103–103 — bg1 closes the picker itself, then hands over to its own
			// CharGenCommon.next(); that module is not ported (bg2/EE and IWD2 are what boot).
			spellsWindow?.close();
			Log(
				LogLevel.WARNING,
				"LUSpellSelection",
				"OpenSpellsWindow: bg1's CharGenCommon.next is not ported; the spells step stops here",
			);
		} else if (isIWD2(svc))
			svc.setNextScript("CharGen7"); // :103–103
		else svc.setNextScript("GUICG6");
	};
	// :90–95 — a priest's table is another one than the mage's the caller names
	const memoOnly = needsOnlyMemoStep(svc, bookType, chargen);
	const classSkills = getCommonTables()?.ClassSkills;
	const table = memoOnly
		? tableGetValue(classSkills, getClassRowName(pc), "CLERICSPELL", GTV.STR)
		: mageTable;
	const slots = svc.gameData.loadTable(table, true);
	if (!slots) {
		Log(LogLevel.WARNING, "LUSpellSelection", "Missing slot table {}", table);
		return null;
	}
	if (!slots.queryFieldSigned(String(level), "1")) {
		nextCharGenStep();
		return null;
	}
	const learning = memoOnly ? slots : svc.gameData.loadTable(getSpellLearningTable(table), true);
	if (!learning) {
		Log(LogLevel.WARNING, "LUSpellSelection", "Missing learning table for {}", table);
		return null;
	}
	const kitMask = kit || GENERALIST_KIT;
	// :41, :82–84 — the book defaults to the mage book; on IWD2 it is the caller's spellbook (the
	// class that matches the table), whatever that is.
	let spellBookType = IE_SPELL_TYPE_WIZARD;
	if (isIWD2(svc)) spellBookType = bookType;
	// :194–196 — specialists get one extra pick per level in chargen (IWD2 counts it only
	// for a wizard spellbook). BonusPoints[] is what the memorisation pass later reads.
	const specialistBonus =
		chargen &&
		kitMask !== GENERALIST_KIT &&
		(!isIWD2(svc) || spellBookType === IE_IWD2_SPELL_WIZARD);
	/** GetBonusSlots (:247–277) — the specialist's extra spell, and on IWD2 those of a high ability. */
	const bonusSlots = (spellLevel) => {
		const bonus = Number(specialistBonus);
		if (!iwd2 || !chargen) return bonus;
		const wizard = spellBookType === IE_IWD2_SPELL_WIZARD;
		if (!wizard && !memoOnly) return bonus;
		const bonusSpells = svc.gameData.loadTable("mxsplbon", true);
		if (!bonusSpells) {
			Log(
				LogLevel.WARNING,
				"LUSpellSelection",
				"Missing table mxsplbon: no spells for a high ability",
			);
			return bonus;
		}
		const ability = pc.getStat(wizard ? IE.IE_INT : IE.IE_WIS);
		return bonus + bonusSpells.queryFieldSigned(String(ability), String(spellLevel));
	};
	// :172–179 — `Class` is the actor's CLASSID, except on an IWD2 level-up, where upstream reads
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
	/** One page of ShowKnownSpells: the spells to choose from, and how many of them can be prepared. */
	const memoPage = (spells, learned, points, bonus = 0) => ({
		level: 1,
		memo: new Map(),
		memoizing: true,
		// Port addition (PRIESTPREP-1): never more than there are spells, or Done stays shut.
		points: Math.min(points, learned.size),
		bonus,
		spells,
		learned,
		selected: new Set(),
	});
	/** GetKnownPriestSpells (Spellbook.py:565–573) — what the book holds at its first level. */
	const knownPriestPage = (points) => {
		const spells = getKnownSpellsLevel(pc, spellBookType, 0, svc).map((spell) => ({
			ref: spell.SpellResRef,
			type: 1,
			spell,
		}));
		return memoPage(spells, new Set(spells.map(({ ref }) => ref)), points);
	};
	const pages = [];
	if (memoOnly) {
		const page = knownPriestPage(1 + bonusSlots(1)); // :203–210
		if (page.points > 0) pages.push(page);
		else
			Log(
				LogLevel.WARNING,
				"LUSpellSelection",
				"{} knows no spell to prepare",
				pc.getName?.() ?? "",
			);
	}
	for (let i = 1; i <= 9 && !memoOnly; i++) {
		const col = String(i);
		const points =
			learning.queryFieldSigned(String(level), col) -
			learning.queryFieldSigned(String(level - diff), col);
		if (points <= 0) continue;
		// :197–203 — every page lists the *learnable* spells: the level's mage spells minus
		// the ones already known. The memorisation pass is not a second list chosen up front;
		// it is entered after the picks are spent (:377–394) and calls ShowKnownSpells().
		const spells = getMageSpells(kitMask, pc.getStat(IE.IE_ALIGNMENT), i, svc, classId).filter(
			({ ref }) => hasSpell(pc, spellBookType, i - 1, ref) < 0,
		);
		pages.push({
			level: i,
			// MemoBook (:475–509): spell-list index -> HasSpell(...) + 1 (0 = not known)
			memo: new Map(),
			// Memorization flag (:172, :389) — only the post-learn pass sets it
			memoizing: false,
			points: points + bonusSlots(i),
			bonus: bonusSlots(i),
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
	// :110–115 — the page goes where the other pages of that game's creation go
	if (main && isIWD2(svc)) positionCharGenWinIwd2(window);
	else if (main) positionCharGenWin(window, main);
	else if (iwd2) placeOverPage(window, svc);
	spellsWindow = window;
	const ee = gameProfile(svc).extendedSpellControls; // the numbers of its controls
	const ownFrames = isBG2(svc) || isAnyEE(svc); // their pressed button is easy to tell
	const inGrid = corrects(svc, "GRIDBAR-1");
	// :117–150 — the record sheet's own ids on IWD2 (done 33, text 30, points 0x10000022)
	const done = window.getControl(chargen ? 0 : iwd2 ? 33 : ee ? 42 : 28);
	const hint = window.getControl(ee ? 41 : chargen ? 27 : iwd2 ? 30 : 26);
	const remaining = window.getControl(chargen ? 0x1000001b : iwd2 ? 0x10000022 : 0x10000018);
	if (!done || !hint || !remaining) {
		Log(LogLevel.WARNING, "LUSpellSelection", "{} window {} lacks spell controls", pack, id);
		window.close();
		return null;
	}
	// Port addition (HLA-SPARE-1): only chargen has a "pick for me" button
	// (LUSpellSelection.py:133–138); BG2:EE's level-up window authors the same plate as 43, blank
	// and without an action.
	if (corrects(svc, "HLA-SPARE-1") && !chargen) window.getControl(ee ? 43 : 29)?.setVisible(false);
	else if (iwd2 && !chargen) window.getControl(32)?.setVisible(false); // the same plate of IWD2
	const title = window.getControl(0x10000000);
	// :68–70 — EnhanceGUI is set for every classic non-EE build and never on IWD2, so the added
	// scrollbar and the sorcerer's 25th button do not exist there.
	const enhance = !inGrid && !iwd2;
	if (enhance && !chargen) {
		// LUSpellSelection.py:153–159 adds the last icon in classic.
		const button = new Button(new Region(231, 345, 42, 42));
		button.controlId = 24;
		window.addSubview(button);
		registerScriptableControl(button, 24);
	}
	const buttons = Array.from({ length: chargen ? 24 : buttonCount }, (_, i) =>
		window.getControl(i + (chargen ? 2 : 0)),
	);
	// :45/:111/:136–145. Port deviation (rule 25; GRIDBAR-1): in the Enhanced Editions upstream adds
	// no bar. A level-up scrolls the icons with the description's own bar (40), and character
	// creation with none, so there the spells after the 24th were out of reach.
	const classicBar = chargen ? new Region(325, 42, 16, 252) : new Region(290, 142, 16, 252);
	const scrollbar = iwd2 ? null : addGridScrollBar(window, buttons, classicBar, svc);
	// LUSpellSelection.py:163 — the picker owns the GUI variable RowIndex (:754)
	// reads for the scroll offset; the port tracked it locally, leaving the shared
	// dictionary stale for every other script that looks at it (r1489).
	svc.setVar?.("SpellTopIndex", 0);
	let pageIndex = 0;
	let offset = 0;
	// The recommend button exists only in chargen (`SpellsPickButton`, :182–184); the
	// memorisation pass disables it (:470–474).
	let pickButton = null;

	/** LUSpellSelection.py:541–556 — the frame of a spell: red and shaded, none, or green for the own school. */
	function frameSpell(button, type, picked = false) {
		const color = picked ? PICKED : type === 2 ? SPECIALIST : PROHIBITED;
		button?.setBorder?.(0, color, picked || type !== 1, !picked && type === 0);
	}

	function mark() {
		const page = pages[pageIndex];
		const { spells, selected, memo, points } = page;
		for (let i = 0; i < buttons.length && i + offset < spells.length; i++) {
			const { type } = spells[i + offset];
			// A memorisation page marks only what it offers: a never-learned button was
			// disabled by :432–438 before ShowSelectedSpells ran, so it keeps that state (SPB-2).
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
			// Port addition (PICKFRAME-1): the pressed picture of the classic button is a thin red frame, as on a forbidden
			// spell, and the green frame of the own school covers it. So a picked spell gets a golden one.
			if (!ownFrames) frameSpell(buttons[i], type, picked);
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
		showHint(hint, svc.getString(entry.spell.SpellDesc), svc);
		if (!entry.type) return;
		if (page.memoizing) {
			// MemorizePress (LUSpellSelection.py:475–509) — toggle the MemoBook entry,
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
			// LUSpellSelection.py:593–600,726–752 — reserve the last pick for the school.
			if (!canPickSchool(page, entry)) {
				showHint(hint, svc.getString(textRef(svc, 33381)), svc);
				return;
			}
			page.selected.add(index);
			page.points--;
		}
		done.setDisabled(page.points !== 0);
		mark();
	}

	/** SpellsPickPress (LUSpellSelection.py:682–724). */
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
				showHint(hint, svc.getString(textRef(svc, 33381)), svc);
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
				setViewFlags(button, ButtonFlags.NO_IMAGE); // LUSpellSelection.py:436–438
				continue;
			}
			// :432–438 — the memorisation page only offers what the learn pass put in
			// `SpellBook`; every other button is disabled, imageless and unpressable, so a spell
			// that was never learned cannot spend the single memorisation point and then
			// memorise nothing on Done (`HasSpell(...) == -1`, :501) — SPB-2.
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
			// :583–586 — BG2/EE use the unpressed/pressed pair 2/3, everything else 24/25
			if (ownFrames) setSprites(svc, button, "GUIBTBUT", 0, 0, 1, 2, 3);
			else setSprites(svc, button, "GUIBTBUT", 0, 0, 1, 24, 25);
			setSpellIcon(svc, button, entry.ref, 1);
			button.setFlags(ButtonFlags.PICTURE, BitOp.OR);
			frameSpell(button, entry.type);
		}
		mark();
		// LUSpellSelection.py:461,561 — the remaining-points token; the memorisation
		// pane and the picker share it through the TLK dictionary.
		svc.SetToken?.("number", String(page.points));
		// :462 (ShowKnownSpells) vs :562 (ShowSpells) — the two pages carry different hints.
		// Port deviation (LUHINT-1): LUSpellSelection.py:562 shows chargen's 17250 at a level-up
		// too, which speaks of "the beginning of the game" and a "Pick For Me" button this window
		// does not have. BG2:EE ships the sorcerer's sentence as 55488 ("the ability to cast") and
		// the new mage's as 55489 ("knowledge of"); a dual class starts at its first level (diff).
		const levelUpHint = diff < level ? textRef(svc, 55488) : 55489;
		const learnHint = ee && !chargen ? levelUpHint : 17250;
		const memoTexts = (memoOnly && MEMO_TEXTS.get(spellBookType)) || ARCANE_MEMO_TEXTS;
		showHint(hint, svc.getString(page.memoizing ? memoTexts.hint : learnHint), svc);
		if (page.memoizing) title?.setText(svc.getString(memoTexts.title));
		// :426–427 — ShowKnownSpells() owns the title during the memorisation pass
		// (17189); ShowSpells() only relabels it for a learn page.
		if (title && !page.memoizing) {
			svc.SetToken?.("SPELLLEVEL", String(page.level)); // LUSpellSelection.py:565
			title.setText(svc.getString(10345));
		}
	}

	function showPage() {
		offset = 0;
		const count = pages[pageIndex].spells.length;
		if (scrollbar) {
			scrollbar.setAction(ControlAction.ValueChange, null);
			// UpdateScrollBar (:303–322). Port deviation (rule 25; LISTTOP-1): upstream passes the
			// upper end as the first value, so the page opens at its last spells, and it counts one
			// row more than there is. The page opens at the top and ends with the last spell.
			const max = Math.max(0, Math.ceil((count - buttons.length) / columnCount));
			scrollbar.setVisible(max > 0);
			scrollbar.setValueRange(0, max);
			scrollbar.setValue(0);
			scrollbar.setAction(ControlAction.ValueChange, (bar) => {
				offset = bar.getValue() * columnCount;
				showSpells();
			});
		}
		done.setDisabled(true);
		showSpells();
	}

	/**
	 * :377–394 — the memorisation pass. `SpellLevel = 0`,
	 * `SpellsSelectPointsLeft[0] = 1 + BonusPoints[0]`, `Memorization = 1`, then
	 * `ShowKnownSpells()` refreshes the page with ALL level-1 mage spells (:422–426 refetches
	 * without the known-spell deletions) and leaves usable only the spells that were picked
	 * to learn — what the learn pass still holds in `SpellBook` (:432–437).
	 */
	function startMemorization() {
		const level1 = pages.find((p) => p.level === 1) ?? {
			selected: new Set(),
			spells: [],
			bonus: 0,
		};
		// :425 — the page keeps the full level-1 list; the picks you just made stay in
		// `SpellBook` and only feed the MemoBook values (`MemoBook[i] = HasSpell(...) + 1`,
		// :501), so a spell that was not learned simply memorises nothing (:332–335).
		// :422–426 — ShowKnownSpells refetches the list, and it passes the same `Class` the
		// learn page did (IWD2 has no other way to name the book's list)
		const spells = getMageSpells(kitMask, pc.getStat(IE.IE_ALIGNMENT), 1, svc, classId);
		// `SpellBook` (:422–426) is carried into the memorisation pass by ResRef, not by index:
		// the refetch returns the same spells, but the learn page had already filtered some out.
		const learned = new Set([...level1.selected].map((i) => level1.spells[i]?.ref).filter(Boolean));
		pages.length = 0;
		pages.push(memoPage(spells, learned, 1 + level1.bonus, level1.bonus));
		pageIndex = 0;
		svc.setVar?.("SpellTopIndex", 0);
		// :470–474 — recommendations are a learn-phase affordance.
		pickButton?.setDisabled(true);
		showPage();
	}

	/**
	 * CloseAndContinue (LUSpellSelection.py:396–416) — close the window and name the next step:
	 * the chargen page for BG2/EE (`GUICG6`), IWD2's `CharGen7`, and on a level-up the record
	 * sheet's own `FinishLevelUp` on IWD2 (the classic games simply drop back to the sheet).
	 */
	const closeAndContinue = () => {
		// :400 — the classic non-EE build leaves closing to the chargen limb
		if (!chargen || isBG2(svc) || isAnyEE(svc) || iwd2) window.close();
		if (chargen) nextCharGenStep();
		else if (iwd2) finishLevelUp(svc); // :67–71
	};

	// SpellsDonePress (:324–394) learns the current page in spell order.
	done.setAction(ControlAction.Click, () => {
		const page = pages[pageIndex];
		if (page.points) return;
		// LUSpellSelection.py:332–337 — memorize the MemoBook picks first
		// (GemRB.MemorizeSpell(pc, SpellBookType, SpellLevel, MemoBook[i]-1, 1));
		// BG1/IWD2 chargen memo mode. MemoBook stores HasSpell(...)+1; 0 is skipped.
		if (page.memo.size) {
			const book = pc.spellbook ?? pc.Spellbook;
			// Port addition (PRIESTPREP-1): the places a high ability adds come with the hero's next refresh, which is later
			// than this page; without them a spell that was just picked would be refused.
			const places = book?.getMemorizableSpellsCount?.(spellBookType, page.level - 1, true) ?? 0;
			if (iwd2 && places < page.memo.size)
				book.setMemorizableSpellsCount(
					page.memo.size - places,
					spellBookType,
					page.level - 1,
					true,
				);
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
		// :329–337 — a memorisation page only memorises; it never learns.
		if (page.memoizing) {
			// :341–351 — a cleric prepares one spell of the domain after that
			if (memoOnly && spellBookType === IE_IWD2_SPELL_CLERIC) {
				spellBookType = IE_IWD2_SPELL_DOMAIN;
				const domainPage = knownPriestPage(1);
				if (domainPage.points > 0) {
					pages[pageIndex] = domainPage;
					showPage();
					return;
				}
				Log(LogLevel.WARNING, "LUSpellSelection", "The domain has no spell to prepare");
			}
			closeAndContinue();
			return;
		}
		// :354–359 — learn the picks. Upstream hands GemRB.LearnSpell a *book type*
		// (`SpellBookType if IWD2 else -1`); the binding turns that into the book mask the actor
		// takes (GUIScript.cpp:6023–6048), so the shift happens here.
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
		// :116–121 reads the classic Cancel, 29. Port deviation (rule 25; CGSPELL-1): the Enhanced
		// Edition authors that button as 42, where every other page has Back. Upstream leaves it
		// blank and dead, and Escape with it.
		const cancel = window.getControl(ee ? 42 : 29);
		cancel?.setDisabled(false);
		cancel?.setText(svc.getString(inGrid ? 15416 : 13727));
		cancel?.setHotKey(GEM_KEY.ESCAPE);
		// SpellsCancelPress (:565–589): forget every spell of *this* book, then go back the
		// way the game's chargen goes back — BG2/EE "CharGen6", BG1 CharGenCommon.back(),
		// IWD2 "Feats". The port used the wizard book and "CharGen6" for every game.
		cancel?.setAction(ControlAction.Click, () => {
			removeKnownSpells(pc, spellBookType, 1, 9, true, 0, svc);
			window.close();
			if (hasBG2Pages(svc)) svc.setNextScript("CharGen6");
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
			pickButton?.setDisabled(memoOnly); // :469–473
			pickButton?.setText(svc.getString(textRef(svc, 34210)));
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
