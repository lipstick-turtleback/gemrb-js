// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/LevelUp.py
// Purpose: Level-up information window (GUIREC 3).
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ButtonFlags, ButtonImage, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "../core/Spellbook.js";
import { IE } from "../includes/ie_stats.js";
import { getCommonTables } from "./CommonTables.js";
import { addScrollbarProxy } from "./CommonWindow.js";
import { getActorClassTitle, getKitIndex } from "./GUICommon.js";
import { getStatOverview } from "./GUIREC.js";
import { LUPROFS_TYPE_LEVELUP, setupProfsWindow } from "./LUProfsSelection.js";
import { setupSkillsWindow } from "./LUSkillsSelection.js";
import { openSpellsWindow } from "./LUSpellSelection.js";
import {
	getClassFlag,
	getPriestSpellTable,
	hasSorcererBook,
	learnPriestSpells,
} from "./Spellbook.js";

/** GetLevelUpNews (LevelUp.py:319–440) — the stat improvements gained on level up.
 * The port covers HP, saving throws, THAC0 and lore; the spell-slot, proficiency,
 * skill, backstab and lay-on-hands limbs arrive with their selection sub-windows. */
export function getLevelUpNews(pc, old, getString, profPoints = 0, spells = null, services = null) {
	let news = `${getString(5259)}\n\n`;
	if (profPoints > 0) news += `${getString(5271)}: ${profPoints}\n\n`;
	const saveRefs = [5277, 5278, 5279, 5282, 5292];
	let changed = false;
	for (let i = 0; i < 5; i++) {
		const cur = pc.getStat(IE.IE_SAVEVSDEATH + i);
		if (cur < old.saves[i]) {
			news += `${getString(saveRefs[i])}: ${old.saves[i] - cur}\n`;
			changed = true;
		}
	}
	if (changed) news += "\n";
	const thaco = pc.getStat(IE.IE_TOHIT);
	if (thaco < old.thaco) news += `${getString(5305)}: ${old.thaco - thaco}\n\n`;
	const hp = pc.getStat(IE.IE_MAXHITPOINTS);
	if (hp !== old.hp) news += `${getString(5293)}: ${hp - old.hp}\n`;
	const lore = pc.getStat(IE.IE_LORE);
	if (lore > old.lore) news += `${getString(5377)}: ${lore - old.lore}\n\n`;
	// New spell slots (GetLevelUpNews :392–412): 5373 divine / 5374 wizard, then
	// "Level <LEVEL> Spells" (61269) per level with a new count.
	if (spells?.deltaD > 0) {
		news += `${getString(5373)}\n`;
		for (let i = 0; i < spells.newD.length; i++) {
			if (spells.newD[i] - spells.oldD[i] === 0) continue;
			services?.setToken?.("LEVEL", String(i + 1));
			news += `${getString(61269)}: ${spells.newD[i] - spells.oldD[i]}\n`;
		}
		news += "\n";
	}
	if (spells?.deltaW > 0) {
		news += `${getString(5374)}\n`;
		for (let i = 0; i < spells.newW.length; i++) {
			if (spells.newW[i] - spells.oldW[i] === 0) continue;
			services?.setToken?.("LEVEL", String(i + 1));
			news += `${getString(61269)}: ${spells.newW[i] - spells.oldW[i]}\n`;
		}
		news += "\n";
	}
	return news;
}

/** OpenLevelUpWindow (LevelUp.py:52–277) — applies the current engine level-up
 * operation, displays the news and offers the proficiency, skill and sorcerer picks.
 * Port deviation: engine level-stat writes happen on open, before Done (:471–478). */
export async function openLevelUpWindow(pc, services) {
	const { loadWindow, getString, gameData, levelUp } = services;
	// LevelUp.py:63 — LoadWindow(3, "GUIREC"): the pack argument is mandatory,
	// otherwise the alias lookup lands on the HUD's GUIW window with the same id.
	const window = loadWindow(3, "GUIREC");
	if (!window) return;
	// hide the "Character Generation" title (LevelUp.py:60–62, BG2/EE)
	window.getControl(0x1000007e)?.removeFromSuperview();
	const old = {
		hp: pc.getStat(IE.IE_MAXHITPOINTS),
		thaco: pc.getStat(IE.IE_TOHIT),
		lore: pc.getStat(IE.IE_LORE),
		saves: [0, 1, 2, 3, 4].map((i) => pc.getStat(IE.IE_SAVEVSDEATH + i)),
	};
	const result = await levelUp?.(pc);
	// GetNewSpells (LevelUp.py:603–657): slot counts at the new vs old level per class.
	const spells = getNewSpells(pc, result?.classes ?? [], services);
	const news = getLevelUpNews(pc, old, getString, result?.profPoints ?? 0, spells, services);

	// name and class title (LevelUp.py:73–82)
	window.getControl(0x10000000 + 90)?.setText(pc.getScriptName?.() ?? pc.name ?? "");
	window.getControl(0x10000000 + 106)?.setText(getActorClassTitle(pc, gameData, getString));

	const area = window.getControl(110);
	area?.setText(news);
	// Info button (125) alternates news / stat overview (LevelUpInfoPress :442–456);
	// GetStatOverview runs with LevelDiff so the post-level-up sheet is shown (:450).
	let infoCounter = 0;
	const levelDiff = [0, 1, 2].map(
		(i) => (result?.classes?.[i]?.newLevel ?? 0) - (result?.classes?.[i]?.level ?? 0),
	);
	const info = window.getControl(125);
	info?.setText(getString(13707));
	info?.setAction(ControlAction.Click, () => {
		area?.setText(infoCounter % 2 ? getStatOverview(pc, levelDiff, services) : news);
		infoCounter += 1;
	});

	// Level1 = Level - LevelDiff (LevelUp.py:244–246); the engine level-up result
	// carries both per class.
	const classes = result?.classes ?? [{ name: "", level: 0, newLevel: 0 }];
	const level1 = classes.map((c) => c.level);
	const level2 = classes.map((c) => c.newLevel);

	const done = window.getControl(0);
	let skills = null;
	/** RedrawSkills (LevelUp.py:294–316): Done unlocks only when every point is spent;
	 * the HLA button stays off until lunumab/HLA selection lands (:202–241, :304–309). */
	const redrawSkills = () => {
		window.getControl(126)?.setState(ButtonState.DISABLED);
		if ((sel?.pointsLeft ?? 0) === 0 && (skills?.pointsLeft ?? 0) === 0) {
			done?.setState(ButtonState.UNPRESSED);
		} else {
			done?.setState(ButtonState.DISABLED);
		}
	};

	// Proficiency allocation (LUProfsSelection.SetupProfsWindow BG2/EE levelup
	// branch :92–107: sum 36, buttons 1, stars 48, labels 24, press 112, 7 rows,
	// text area 110, scrollbar 108). Spell sub-windows are pending.
	const sel = setupProfsWindow(
		pc,
		LUPROFS_TYPE_LEVELUP,
		window,
		() => redrawSkills(),
		level1,
		level2,
		0,
		services,
	);

	skills = setupSkillsWindow(pc, 1, window, redrawSkills, level1, level2, services);

	done?.setText(getString(11962));
	done?.setAction(ControlAction.Click, () => {
		// LevelUpDonePress (:458–477): profs then skills are committed on Done.
		sel?.save(pc);
		skills?.save();
		saveNewSpells(pc, spells, services);
		window.close();
	});
	// HLA selection awaits lunumab (LevelUp.py:202–241).
	window.getControl(126)?.setState(ButtonState.DISABLED);
	redrawSkills();
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
	// LevelUp.py:269–277 — the sorcerer picker is modal over Level Up.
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
	services.repaint?.();
}

/** GetNewSpells (LevelUp.py:603–665): per-class slot counts at the new level vs the
 * start level, from the MXSPLxxx tables (mage adds +1 per level for specialists). */
function getNewSpells(pc, classes, services) {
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
		// SaveNewSpells (:689–701) learns from all divine classes even when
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
			// LevelUp.py:646–665 — a cleric can override a druid profile.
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

/** SaveNewSpells (LevelUp.py:648–700) on Done: set the new memorizable slot counts,
 * then — for divine casters whose level is castable — learn every priest spell the
 * character gained but does not know yet (LearnPriestSpells Spellbook.py:749–768). */
function saveNewSpells(pc, spells, services) {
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
