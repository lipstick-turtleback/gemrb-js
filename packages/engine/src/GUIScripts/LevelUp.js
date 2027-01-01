// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/LevelUp.py
// Purpose: Level-up information window (GUIREC 3).
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import {
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getScriptingView, registerScriptableControl } from "../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE } from "../core/GUI/TextArea.js";
import { ModalShadow } from "../core/GUI/Window.js";
import {
	levelUpPickerLevels,
	reactivateBaseClass as reactivateBaseClassCore,
} from "../core/LevelUp.js";
import {
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
} from "../core/Spellbook.js";
import { corrects, gameProfile, textRef } from "../games/index.js";
import { applyNamedEffect, getPlayerStat } from "../plugins/GUIScript/GUIScript.js";
import { coverArt } from "./ChuMeasures.js";
import { getCommonTables } from "./CommonTables.js";
import { isAnyEE, isBG1, isBG2, isIWD1, usesBG2GUI } from "./GameCheck.js";
import { createView, deleteControl, ViewType } from "./GUIClasses.js";
import { getActorClassTitle, getKitIndex, shareFont } from "./GUICommon.js";
import { getStatOverview, updateActorDescription } from "./GUIREC.js";
import { getHLACount, openHLAWindow } from "./LUHLASelection.js";
import { LUPROFS_TYPE_LEVELUP, setupProfsWindow } from "./LUProfsSelection.js";
import { saveAutomaticSkills, setupSkillsWindow } from "./LUSkillsSelection.js";
import { openSpellsWindow } from "./LUSpellSelection.js";
import {
	getClassFlag,
	getPriestSpellTable,
	hasSorcererBook,
	hasSpell,
	learnPriestSpells,
} from "./Spellbook.js";

// LevelUp.py:310–431 uses BG2 strrefs. BG:EE dialog.tlk stores the
// same result labels together at 24588–24603 (see AU-2316).
const refs = {
	header: 5259,
	reactivated: 5261,
	prof: 5271,
	saves: [5277, 5278, 5279, 5282, 5292],
	hp: 5293,
	thaco: 5305,
	divine: 5373,
	wizard: 5374,
	backstab: 5375,
	layHands: 5376,
	lore: 5377,
	skills: 5378,
	tier: 61269,
};
/**
 * GetLevelUpNews (LevelUp.py:310–431) — the "what you gained" text: the 5259 header (or
 * 5261 for a reactivated base class), proficiency/skill points, the five saving throws
 * (refs 5277/5278/5279 then **5282** for breath and **5292** for spell), THAC0, the two
 * spell blocks (5373/5374 with one 61269 line per level that gained a slot, the LEVEL
 * token set before each), backstab, lay on hands, hp and lore.
 *
 * Port note: upstream tests `Classes[i] == 4` on the class **id** it already holds; this
 * port carries row names, so the thief test round-trips through `clastext.CLASSID`. That
 * is equivalent only while CLASSID is unique per row — preferred future shape: hand the
 * class id in the entry.
 * — verified, unit-tested (r1894-levelup-news.test.js).
 */
export function getLevelUpNews(
	pc,
	old,
	getString,
	profPoints = 0,
	spells = null,
	services = null,
	{ classes = [], reactivatedClass = null, skillPoints = 0 } = {},
) {
	// LevelUp.py:364–379,422–424 and GUIScript.cpp:6150–6154 — the same signed base values on
	// both sides of each improvement. Upstream passes `Base = 1` at every one of those reads; a
	// shape test (`pc.getBase ? 1 : 0`) silently answered "modified" for a duck-typed actor
	// (LVL34-7, r2128).
	const base = (stat) => getPlayerStat(pc, stat, 1);
	const label = (ref) => getString(textRef(services, ref));
	// LevelUp.py:383–403. Force tag expansion even when the TLK
	// entry lacks the tag flag. IWD:EE has its own spell template.
	function spellTier(level) {
		services?.SetToken?.("LEVEL", String(level));
		const ref = textRef(services, refs.tier);
		return services?.gs?.getString?.(ref, STRING_FLAGS.RESOLVE_TAGS) ?? getString(ref);
	}
	let news = `${label(reactivatedClass ? refs.reactivated : refs.header)}\n\n`;
	if (profPoints > 0) news += `${label(refs.prof)}: ${profPoints}\n\n`;

	let changed = false;
	for (let i = 0; i < 5; i++) {
		const cur = base(IE.IE_SAVEVSDEATH + i);
		if (cur < old.saves[i]) {
			news += `${label(refs.saves[i])}: ${old.saves[i] - cur}\n`;
			changed = true;
		}
	}
	if (changed) news += "\n";
	const thaco = base(IE.IE_TOHIT);
	if (thaco < old.thaco) news += `${label(refs.thaco)}: ${old.thaco - thaco}\n\n`;
	// New spell slots (GetLevelUpNews :383–403): 5373 divine / 5374 wizard, then
	// "Level <LEVEL> Spells" (61269) per level with a new count.
	if (spells?.deltaD > 0) {
		news += `${label(refs.divine)}\n`;
		for (let i = 0; i < spells.newD.length; i++) {
			if (spells.newD[i] - spells.oldD[i] === 0) continue;

			news += `${spellTier(i + 1)}: ${spells.newD[i] - spells.oldD[i]}\n`;
		}
		news += "\n";
	}
	if (spells?.deltaW > 0) {
		news += `${label(refs.wizard)}\n`;
		for (let i = 0; i < spells.newW.length; i++) {
			if (spells.newW[i] - spells.oldW[i] === 0) continue;

			news += `${spellTier(i + 1)}: ${spells.newW[i] - spells.oldW[i]}\n`;
		}
		news += "\n";
	}
	const tables = getCommonTables();
	const backstab = base(IE.IE_BACKSTABDAMAGEMULTIPLIER);
	let backstabGain = 0;
	let layHandsGain = 0;
	for (const cls of classes) {
		if (tables?.ClassText?.queryFieldSigned(cls.name, "CLASSID") === 4 && backstab > 1) {
			const table = services?.gameData?.loadTable("BACKSTAB", true);
			if (table) backstabGain = table.queryFieldSigned(0, cls.newLevel) - backstab;
			else Log(LogLevel.WARNING, "LevelUp", "GetLevelUpNews: BACKSTAB table missing");
		}
		const ref = tables?.ClassSkills?.queryField(cls.name, "LAYHANDS") ?? "*";
		if (ref !== "*" && hasSpell(pc, IE_SPELL_TYPE_INNATE, 0, "SPCL211") >= 0) {
			const table = services?.gameData?.loadTable(ref, true);
			if (table)
				layHandsGain =
					table.queryFieldSigned(0, cls.newLevel) - table.queryFieldSigned(0, cls.level);
			else Log(LogLevel.WARNING, "LevelUp", "GetLevelUpNews: {} table missing", ref);
		}
	}
	if (backstabGain > 0) news += `${label(refs.backstab)}: ${backstabGain}\n\n`;
	if (layHandsGain > 0) news += `${label(refs.layHands)}: ${layHandsGain}\n\n`;
	const hp = base(IE.IE_MAXHITPOINTS);
	if (hp !== old.hp) news += `${label(refs.hp)}: ${hp - old.hp}\n`;
	const lore = base(IE.IE_LORE);
	if (lore > old.lore) news += `${label(refs.lore)}: ${lore - old.lore}\n\n`;
	if (skillPoints > 0) news += `${label(refs.skills)}: ${skillPoints}\n`;
	return news;
}

/**
 * HideSkills (LevelUp.py:270–283) — blank row `i`'s label, disable and de-image both of its
 * +/- buttons, then blank its value label. Used for the thief-skill rows a class has no
 * points for.
 * — verified, unit-tested (r1898-levelup-skills.test.js).
 */
export function hideSkills(window, i) {
	window.getControl(0x10000000 + 32 + i)?.setText("");
	for (const id of [i * 2 + 17, i * 2 + 18]) {
		const button = window.getControl(id);
		if (!button) continue;
		button.setState(ButtonState.DISABLED);
		button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
	}
	window.getControl(0x10000000 + 43 + i)?.setText("");
}

/** An id the page's file does not use. */
const PROFS_TEXT = 201;

/**
 * Port addition (owner question, rule 25; LEVELROOM-1): a class without skills left the place of the skills
 * empty, under the heading "Skills" and beside a scrollbar, while a pressed weapon took the place of the
 * results. The weapons are described there now, and the results stay.
 */
function fillSkillRoom(window, profs, services) {
	const results = window.getControl(110);
	const bar = window.getControl(109);
	const place = window.getControl(120)?.frame;
	if (!results || !bar || !place) {
		Log(LogLevel.ERROR, "LevelUp", "the place of the skills lacks a control");
		return;
	}
	// IWD:EE's art has a frame around each skill, BG1:EE's a post before their buttons (SKILLROOM-1).
	const { skillRoom } = gameProfile(services);
	for (const cover of window.background ? (skillRoom?.covers ?? []) : [])
		window.setBackground(coverArt(window.background, cover));
	if (skillRoom?.bar) bar.setFrame(new Region(...skillRoom.bar));
	const frame = skillRoom?.text
		? new Region(...skillRoom.text)
		: new Region(place.x, bar.frame.y, bar.frame.x - place.x - 6, bar.frame.h);
	const area = createView(PROFS_TEXT, ViewType.TEXTAREA, frame, services, { font: results.font });
	for (let i = 0; i < 4; i++) deleteControl(window, 120 + i, "LevelUp");
	area.setColor(results.colors.normal, COLOR_TYPE.NORMAL);
	// The right margin of the results has the width of their bar in it, and this area gets its own below.
	const margins = results.getMargins();
	area.setMargins({ ...margins, right: margins.left });
	window.addSubview(area);
	registerScriptableControl(area, PROFS_TEXT);
	area.setScrollbar(bar);
	const heading = window.getControl(0x10000027);
	if (heading) {
		heading.setFrame(new Region(frame.x + 3, heading.frame.y, frame.w, heading.frame.h));
		heading.setAlignment(IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_MIDDLE);
		// "Weapon Proficiencies", in the letters of the heading beside it
		const text = services.getString(9466);
		heading.setText(gameProfile(services).smallCapitals ? text : text.toUpperCase());
	}
	profs.describeIn(area);
}

/**
 * RedrawSkills (LevelUp.py:285–307): the HLA button is disabled when no HLA picks are left,
 * and Done unlocks only when the proficiency, skill and HLA budgets are all spent.
 *
 * Port seam: upstream reads the three budgets back out of the GUI dictionary
 * (`GetVar("HLACount")`/`"ProfsPointsLeft"`/`"SkillPointsLeft"`), the pickers write them
 * there, and the globals are the only channel back. The port's pickers return their remaining
 * points, so they are handed in — same law, one less hidden channel.
 * — verified, unit-tested (r1898-levelup-skills.test.js).
 */
export function redrawSkillsWindow(
	window,
	{ hlaCount = 0, profPointsLeft = 0, skillPointsLeft = 0 } = {},
) {
	// :302–307 — the HLA button is only ever DISABLED here, never re-enabled. That asymmetry is
	// upstream's and it is the law: `LevelUpHLAPress` (:501–513) zeroes `HLACount`, calls this
	// redraw (which disables the button) and only then restores the count, so pressing HLA
	// retires the button for the rest of the level-up — the HLA window has no cancel, and a
	// second press would stack extra picks.
	if (hlaCount === 0) window.getControl(126)?.setState(ButtonState.DISABLED);
	const spent = profPointsLeft === 0 && skillPointsLeft === 0 && hlaCount === 0;
	window.getControl(0)?.setState(spent ? ButtonState.UNPRESSED : ButtonState.DISABLED);
}

/**
 * Which level-up controls this game family gets (LevelUp.py:65–70, 178–199, 262–267).
 *
 * Every branch in `OpenLevelUpWindow` keys off `IsBG2 () or IsAnyEE ()` — the same pair the profs
 * and skills setups use — and the BG1/IWD1 stat labels are the only *third* family. Keeping the
 * mapping in one function stops the next edit from wiring an EE-only control for every game, which
 * is how the port had already drifted twice (r1912's Back button, r1915's HLA button).
 * — verified, unit-tested (r1916-levelup-chrome.test.js).
 */
export function levelUpChrome(svc) {
	const ee = isBG2(svc) || isAnyEE(svc);
	return {
		ee,
		info: ee, // :65–70 — the 125 info button and its press
		hideCharGenTitle: ee, // :70 — DeleteControl (0x1000007e)
		textArea: ee ? 110 : 42, // :262–267 — news vs the stat overview
		statLabels: isBG1(svc) || isIWD1(svc), // :185–199 — AC / HP / HP max
	};
}

/** OpenLevelUpWindow (LevelUp.py:52–268) prepares the stat gains and picks.
 * The class levels are committed in LevelUpDonePress (:456–475). */
export function openLevelUpWindow(pc, services) {
	const { loadWindow, getString, gameData, prepareLevelUp } = services;
	// LevelUp.py:63 — LoadWindow(3, "GUIREC"): the pack argument is mandatory,
	// otherwise the alias lookup lands on the HUD's GUIW window with the same id.
	const window = loadWindow(3, "GUIREC");
	if (!window) {
		Log(LogLevel.WARNING, "LevelUp", "GUIREC:3 is unavailable");
		return;
	}
	const chrome = levelUpChrome(services);
	// hide the "Character Generation" title (LevelUp.py:65–70, BG2/EE only)
	// Only detaching it left its scripting ref behind: the next level-up of the session
	// found the dead label and drew the new one over "Level up" (LEVELUP-TITLE-1).
	if (chrome.hideCharGenTitle) deleteControl(window, 0x1000007e, "LevelUp");
	const old = {
		hp: getPlayerStat(pc, IE.IE_MAXHITPOINTS, 1),
		thaco: getPlayerStat(pc, IE.IE_TOHIT, 1),
		lore: getPlayerStat(pc, IE.IE_LORE, 1),
		saves: [0, 1, 2, 3, 4].map((i) => getPlayerStat(pc, IE.IE_SAVEVSDEATH + i, 1)),
	};
	// LevelUp.py:86–173 prepares the gains during the Records press, before
	// another input can start a second preparation.
	const result = prepareLevelUp?.(pc);
	if (!result?.ok) {
		Log(LogLevel.WARNING, "LevelUp", "Level-up refused ({})", result?.reason ?? "no preparation");
		window.close();
		return;
	}
	// GetNewSpells (LevelUp.py:594–648): slot counts at the new vs old level per class.
	const spells = getNewSpells(pc, result?.classes ?? [], services);

	// LevelUp.py:80–84 calls GetPlayerName with its default short-name argument
	// (GUIScript.cpp:5470–5485).
	window.getControl(0x10000000 + 90)?.setText(pc.getShortName());
	window.getControl(0x10000000 + 106)?.setText(getActorClassTitle(pc, gameData, getString));
	if (corrects(services, "NAMEFONT-1"))
		shareFont(window.getControl(0x10000000 + 90), window.getControl(0x10000000 + 106));

	// :185–199 — BG1/IWD1 only: the AC / current-HP / max-HP labels with their tooltips. BG2/EE
	// ships those numbers inside the stat overview, so the controls do not exist there.
	if (chrome.statLabels) {
		const ac = window.getControl(0x10000057);
		ac?.setText(String(getPlayerStat(pc, IE.IE_ARMORCLASS)));
		ac?.setTooltip?.(getString(17183)); // :189 SetTooltip (17183) — a strref (CHU-58)
		const hpNow = window.getControl(0x10000058);
		hpNow?.setText(String(getPlayerStat(pc, IE.IE_HITPOINTS)));
		hpNow?.setTooltip?.(getString(17184)); // :194 (CHU-58)
		const hpMax = window.getControl(0x10000059);
		hpMax?.setText(String(pc.getStat(IE.IE_MAXHITPOINTS)));
		hpMax?.setTooltip?.(getString(17378)); // :199 (CHU-58)
	}

	// Level1 = Level - LevelDiff (LevelUp.py:235–237); the engine level-up result
	// carries both per class.
	const classes = result?.classes ?? [{ name: "", level: 0, newLevel: 0 }];
	const { level1, level2 } = levelUpPickerLevels(pc, classes);

	const done = window.getControl(0);
	const hla = chrome.ee ? window.getControl(126) : null; // :215 — BG2/EE only
	let hlaCount = getHLACount(pc, classes, services);
	services.setVar?.("HLACount", hlaCount);
	let skills = null;
	const redrawSkills = () =>
		redrawSkillsWindow(window, {
			hlaCount,
			profPointsLeft: sel?.pointsLeft ?? 0,
			skillPointsLeft: skills?.pointsLeft ?? 0,
		});

	// Proficiency allocation (LUProfsSelection.SetupProfsWindow BG2/EE levelup
	// branch :92–107: sum 36, buttons 1, stars 48, labels 24, press 112, 7 rows,
	// text area 110, scrollbar 108).
	// LevelUp.py:238–241 — `IsBG2() or IsAnyEE()` gets the defaults; anything else passes
	// `0, False, 0` (no scrollbar, weapprof from row 0).
	const bg2OrEE = isBG2(services) || isAnyEE(services);
	const sel = setupProfsWindow(
		pc,
		LUPROFS_TYPE_LEVELUP,
		window,
		() => redrawSkills(),
		level1,
		level2,
		0,
		bg2OrEE,
		bg2OrEE ? 8 : 0,
		services,
	);

	// LevelUp.py:244–246 — "we autohide the skills and let SetupSkillsWindow show
	// them if needbe": the four thief-skill rows are blanked and their +/- pairs
	// disabled BEFORE the setup runs, because LUSkillsSelection's own redraw only
	// hides rows it knows about (a non-thief would otherwise show dead buttons).
	for (let i = 0; i < 4; i++) hideSkills(window, i);
	// LevelUp.py:247–250 — classic windows have no skill scrollbar.
	skills = setupSkillsWindow(pc, 1, window, redrawSkills, level1, level2, services, {
		scroll: bg2OrEE,
	});
	if (corrects(services, "LEVELROOM-1") && sel && skills && !skills.indices.length)
		fillSkillRoom(window, sel, services);
	const gains = {
		classes,
		reactivatedClass: result.reactivatedClass,
		skillPoints: skills?.pointsLeft ?? 0,
	};
	const profPoints = sel?.pointsLeft ?? 0; // LevelUp.py:238–255 reads the actual picker budget.
	const getNews = () => getLevelUpNews(pc, old, getString, profPoints, spells, services, gains);
	// :253–258 — the news area is 110 on BG2/EE and 42 elsewhere, where the text is the stat
	// overview instead of the level-up news.
	const levelDiff = classes.map((entry) => entry.newLevel - entry.level);
	const area = window.getControl(chrome.textArea);
	area?.setText(chrome.ee ? getNews() : getStatOverview(pc, levelDiff, services));
	// LevelUpInfoPress (:433–447) alternates the news and the post-level preview.
	let infoCounter = 1; // LevelUp.py:25 — the first press shows the preview.
	const info = chrome.info ? window.getControl(125) : null;
	info?.setText(getString(13707));
	info?.setAction(ControlAction.Click, () => {
		area?.setText(infoCounter % 2 ? getStatOverview(pc, levelDiff, services) : getNews());
		infoCounter += 1;
	});
	if (hla && hlaCount > 0) {
		hla.setText(getString(4954));
		hla.setAction(ControlAction.Click, () => {
			// LevelUp.py:492–503 redraws with zero pending picks before opening the child.
			const pending = hlaCount;
			hlaCount = 0;
			redrawSkills();
			hlaCount = pending;
			if (
				!openHLAWindow(pc, classes, pending, services, () => {
					hlaCount = 0;
					redrawSkills();
				})
			)
				redrawSkills();
		});
	} else if (hla) {
		// :219 — `HLAButton.SetFlags (IE_GUI_BUTTON_DISABLED, OP_OR)`: upstream ORs the
		// *state* constant 3 into the button's flags, which is NO_IMAGE|PICTURE
		// (GUIDefines.py:28–29, :119), so a level-up without HLA picks shows a blank HLA
		// button. An upstream quirk with a visible effect, kept verbatim (r1935, CHU-48).
		hla.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.OR);
	}

	done?.setText(getString(11962));
	done?.makeDefault(); // LevelUp.py:76 MakeDefault.
	// LevelUp.py:79–80 — `DoneButton.MakeEscape()`: "also disable closing by ESC, so we
	// don't stack upgrades". `Button::SetHotKey` (Button.cpp:690–716) starts with
	// `UnregisterHotKey()`, so ESC *replaces* the RETURN binding and the button keeps one
	// hotkey slot: ESC now runs Done (commit + close) instead of `Window::OnKeyPress`'s
	// `Close()` (Window.cpp:670–681). RETURN still activates the focused control
	// (Control.cpp:328–335), so Done stays keyboard-usable.
	done?.makeEscape?.();
	done?.setAction(ControlAction.Click, () => {
		// LevelUpDonePress (:458–477): profs then skills are committed on Done.
		sel?.save(pc);
		skills?.save();
		result.commit();
		saveNewSpells(pc, spells, services);
		if (result.reactivatedClass) reactivateBaseClass(pc, result.reactivatedClass, services);
		pc.refreshEffects?.();
		window.close();
		// LevelUp.py:486–489 — refresh the visible party and records after closing.
		services.updatePortraitWindow?.();
		const records = getScriptingView("WIN_TOP", 0);
		if (records) updateActorDescription(records, pc, services);
	});
	redrawSkills();
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
	// LevelUp.py:260–268 — the sorcerer picker is modal over Level Up.
	if (spells.deltaW > 0) {
		const tables = getCommonTables();
		for (const c of classes) {
			if (!c.name || !hasSorcererBook(pc, c.name, tables)) continue;
			const mageTable = tables?.ClassSkills?.queryField(c.name, "MAGESPELL");
			if (mageTable && mageTable !== "*") {
				openSpellsWindow(pc, mageTable, c.newLevel, c.newLevel - c.level, 0, services);
			}
		}
	}
}

/** ReactivateBaseClass (LevelUp.py:506–592) restores the former class after Done.
 * The law lives in the engine core (`core/LevelUp.js reactivateBaseClass`, r1689
 * W10-ITEM-8); this wrapper supplies the GUIScripts-only seams it needs. */
function reactivateBaseClass(pc, reactivated, svc) {
	return reactivateBaseClassCore(
		pc,
		svc.gameData,
		getCommonTables(),
		reactivated,
		levelUpServices(svc),
	);
}

/** LevelUp.py:161,449–489 — engine advancement uses the same slot calculation,
 * spell grants and reactivation services as the Level Up window. */
export function levelUpServices(svc) {
	return {
		saveAutomaticSkills: (actor, classes) => saveAutomaticSkills(actor, classes, svc),
		prepareSpellChanges: (actor, classes) => {
			const spells = getNewSpells(actor, classes, svc);
			return () => saveNewSpells(actor, spells, svc);
		},
		// LevelUp.py:523–539 — use the same proficiency rows as the picker.
		isBG2OrEE: usesBG2GUI(svc),
		isBG1: isBG1(svc),
		applyNamedEffect,
		getPriestSpellTable: (table) => getPriestSpellTable(table, svc),
		getClassFlag,
		learnPriestSpells: (actor, level, mask) => learnPriestSpells(actor, level, mask, svc),
	};
}

/**
 * GetNewSpells (LevelUp.py:594–656): per-class slot counts at the new level vs the start
 * level, read from the MXSPLxxx tables by the wizard/priest branch order — **mage first**
 * (`if MageTable != "*"`), then cleric, then druid *only while no cleric has been seen*
 * (`HaveCleric`, :637–640), so a ranger/cleric multi keeps the cleric profile. Specialist
 * mages add one slot per level, but only on levels that already grant one (:628–636), and
 * a divine class always contributes its class flag for the later re-learn pass (:680–692).
 * — verified, unit-tested (r1896-levelup-newspells.test.js).
 */
export function getNewSpells(pc, classes, services) {
	const out = {
		deltaW: 0,
		deltaD: 0,
		newW: new Array(9).fill(0),
		newD: new Array(7).fill(0),
		oldW: new Array(9).fill(0),
		oldD: new Array(7).fill(0),
		casterFlags: [],
	};
	const tables = getCommonTables();
	let haveCleric = false;
	for (const c of classes) {
		if (!c.name) break;
		const startLevel = c.level;
		const classSkills = tables?.ClassSkills;
		const clericTable = classSkills?.queryField?.(c.name, "CLERICSPELL") ?? "*";
		const druidTable = classSkills?.queryField?.(c.name, "DRUIDSPELL") ?? "*";
		const mageTable = classSkills?.queryField?.(c.name, "MAGESPELL") ?? "*";
		const divineTable = clericTable !== "*" ? clericTable : druidTable;
		// SaveNewSpells (:680–692) learns from all divine classes even when
		// one of them did not determine this book's slot counts.
		if (divineTable !== "*") out.casterFlags.push(getClassFlag(divineTable));
		if (mageTable !== "*") {
			// Specialist kits grant one extra spell per level (:632–646)
			const kit = getKitIndex(pc, tables);
			const specialist = kit && tables?.KitList?.queryFieldSigned(kit, 7) === 1 ? 1 : 0;
			const mt = services?.gameData?.loadTable?.(mageTable, true);
			if (!mt) {
				Log(LogLevel.WARNING, "LevelUp", "mage spell table {} missing", mageTable);
				continue;
			}
			for (let j = 0; j < mt.getColumnCount(0); j++) {
				out.newW[j] = mt.queryFieldSigned(String(c.newLevel), String(j + 1));
				out.oldW[j] = mt.queryFieldSigned(String(startLevel), String(j + 1));
				if (out.newW[j] > 0) out.newW[j] += specialist;
				if (out.oldW[j] > 0) out.oldW[j] += specialist;
			}
			out.deltaW = out.newW.reduce((a, b) => a + b, 0) - out.oldW.reduce((a, b) => a + b, 0);
		} else if (clericTable !== "*" || (druidTable !== "*" && !haveCleric)) {
			// LevelUp.py:637–656 — a cleric can override a druid profile.
			haveCleric ||= clericTable !== "*";
			const ref = clericTable !== "*" ? clericTable : getPriestSpellTable(druidTable, services);
			const table = services.gameData?.loadTable?.(ref, true);
			if (!table) {
				Log(LogLevel.WARNING, "LevelUp", "priest spell table {} missing", ref);
				continue;
			}
			for (let j = 0; j < table.getColumnCount(0); j++) {
				out.newD[j] = table.queryFieldSigned(String(c.newLevel), String(j + 1));
				out.oldD[j] = table.queryFieldSigned(String(startLevel), String(j + 1));
			}
			out.deltaD = out.newD.reduce((a, b) => a + b, 0) - out.oldD.reduce((a, b) => a + b, 0);
		}
	}
	return out;
}

/**
 * SaveNewSpells (LevelUp.py:658–692) on Done: commit the new memorizable slot counts
 * (wizard first, and only when that delta is positive), then — for each priest level the
 * book can actually memorize (`GetMemorizableSpellsCount(…, 0)`, i.e. **bonus spells do not
 * unlock a level**, :675–678) — learn what the character gained but does not know yet
 * (`LearnPriestSpells`).
 *
 * Port shape: upstream re-walks `Classes` here to recompute each divine class flag; the port
 * uses the `casterFlags` `getNewSpells` already collected for exactly those classes (same
 * list, same order — `LevelUp.py:680–692`), so the two cannot drift.
 * — verified, unit-tested (r1897-levelup-savespells.test.js).
 */
export function saveNewSpells(pc, spells, services) {
	if (!spells) return;
	const book = pc.spellbook;
	if (!book) {
		Log(LogLevel.WARNING, "LevelUp", "no spellbook on actor; spell save skipped");
		return;
	}
	if (spells.deltaW > 0) {
		for (let i = 0; i < spells.newW.length; i++) {
			if (spells.newW[i] > 0)
				book.setMemorizableSpellsCount(spells.newW[i], IE_SPELL_TYPE_WIZARD, i);
		}
	}
	if (spells.deltaD <= 0) {
		if (spells.deltaW <= 0) Log(LogLevel.DEBUG, "LevelUp", "no new spell slots to save");
		return; // druids and clerics count (:676)
	}
	for (let i = 0; i < spells.newD.length; i++) {
		if (spells.newD[i] > 0) book.setMemorizableSpellsCount(spells.newD[i], IE_SPELL_TYPE_PRIEST, i);
		// Bonus spells don't unlock the level (:684–687).
		if (book.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, i, 0) <= 0) continue;
		for (const flag of spells.casterFlags) {
			learnPriestSpells(pc, i + 1, flag, services);
		}
	}
}
