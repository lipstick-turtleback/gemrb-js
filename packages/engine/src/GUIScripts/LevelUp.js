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
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import {
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
} from "../core/Spellbook.js";
import { IE } from "../includes/ie_stats.js";
import { applyNamedEffect } from "../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "./CommonTables.js";
import { addScrollbarProxy } from "./CommonWindow.js";
import { isBG1, isBG2OrEE } from "./GameCheck.js";
import { getActorClassTitle, getKitIndex } from "./GUICommon.js";
import { getStatOverview, updateActorDescription } from "./GUIREC.js";
import { getHLACount, openHLAWindow } from "./LUHLASelection.js";
import { LUPROFS_TYPE_LEVELUP, setupProfsWindow } from "./LUProfsSelection.js";
import { setupSkillsWindow } from "./LUSkillsSelection.js";
import { openSpellsWindow } from "./LUSpellSelection.js";
import {
	getClassFlag,
	getPriestSpellTable,
	hasSorcererBook,
	hasSpell,
	learnPriestSpells,
} from "./Spellbook.js";

/** GetLevelUpNews (LevelUp.py:319–440) — stat improvements gained on level up. */
export function getLevelUpNews(
	pc,
	old,
	getString,
	profPoints = 0,
	spells = null,
	services = null,
	{ classes = [], reactivatedClass = null, skillPoints = 0 } = {},
) {
	const base = (stat) => pc.getBase?.(stat) ?? pc.getStat(stat);
	let news = `${getString(reactivatedClass ? 5261 : 5259)}\n\n`;
	if (profPoints > 0) news += `${getString(5271)}: ${profPoints}\n\n`;
	const saveRefs = [5277, 5278, 5279, 5282, 5292];
	let changed = false;
	for (let i = 0; i < 5; i++) {
		const cur = base(IE.IE_SAVEVSDEATH + i);
		if (cur < old.saves[i]) {
			news += `${getString(saveRefs[i])}: ${old.saves[i] - cur}\n`;
			changed = true;
		}
	}
	if (changed) news += "\n";
	const thaco = base(IE.IE_TOHIT);
	if (thaco < old.thaco) news += `${getString(5305)}: ${old.thaco - thaco}\n\n`;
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
	if (backstabGain > 0) news += `${getString(5375)}: ${backstabGain}\n\n`;
	if (layHandsGain > 0) news += `${getString(5376)}: ${layHandsGain}\n\n`;
	const hp = base(IE.IE_MAXHITPOINTS);
	if (hp !== old.hp) news += `${getString(5293)}: ${hp - old.hp}\n`;
	const lore = base(IE.IE_LORE);
	if (lore > old.lore) news += `${getString(5377)}: ${lore - old.lore}\n\n`;
	if (skillPoints > 0) news += `${getString(5378)}: ${skillPoints}\n`;
	return news;
}

/** OpenLevelUpWindow (LevelUp.py:52–277) prepares the stat gains and picks.
 * The class levels are committed in LevelUpDonePress (:465–484). */
export async function openLevelUpWindow(pc, services) {
	const { loadWindow, getString, gameData, prepareLevelUp } = services;
	// LevelUp.py:63 — LoadWindow(3, "GUIREC"): the pack argument is mandatory,
	// otherwise the alias lookup lands on the HUD's GUIW window with the same id.
	const window = loadWindow(3, "GUIREC");
	if (!window) {
		Log(LogLevel.WARNING, "LevelUp", "GUIREC:3 is unavailable");
		return;
	}
	// hide the "Character Generation" title (LevelUp.py:60–62, BG2/EE)
	window.getControl(0x1000007e)?.removeFromSuperview();
	const old = {
		hp: pc.getBase(IE.IE_MAXHITPOINTS),
		thaco: pc.getBase(IE.IE_TOHIT),
		lore: pc.getBase(IE.IE_LORE),
		saves: [0, 1, 2, 3, 4].map((i) => pc.getBase(IE.IE_SAVEVSDEATH + i)),
	};
	const result = await prepareLevelUp?.(pc);
	if (!result?.ok) {
		Log(LogLevel.WARNING, "LevelUp", "Level-up refused ({})", result?.reason ?? "no preparation");
		window.close();
		return;
	}
	// GetNewSpells (LevelUp.py:603–657): slot counts at the new vs old level per class.
	const spells = getNewSpells(pc, result?.classes ?? [], services);

	// name and class title (LevelUp.py:73–82)
	window.getControl(0x10000000 + 90)?.setText(pc.getScriptName?.() ?? pc.name ?? "");
	window.getControl(0x10000000 + 106)?.setText(getActorClassTitle(pc, gameData, getString));

	// Level1 = Level - LevelDiff (LevelUp.py:244–246); the engine level-up result
	// carries both per class.
	const classes = result?.classes ?? [{ name: "", level: 0, newLevel: 0 }];
	const level1 = classes.map((c) => c.level);
	const level2 = classes.map((c) => c.newLevel);

	const done = window.getControl(0);
	const hla = window.getControl(126);
	let hlaCount = getHLACount(pc, classes, services);
	services.setVar?.("HLACount", hlaCount);
	let skills = null;
	/** HideSkills (LevelUp.py:279–292) — blank the label, disable and de-image both
	 * +/- buttons of thief-skill row `i`, then blank its value label. */
	function hideSkills(window, i) {
		window.getControl(0x10000000 + 32 + i)?.setText("");
		for (const id of [i * 2 + 17, i * 2 + 18]) {
			const button = window.getControl(id);
			if (!button) continue;
			button.setState(ButtonState.DISABLED);
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		}
		window.getControl(0x10000000 + 43 + i)?.setText("");
	}

	/** RedrawSkills (LevelUp.py:294–316): Done unlocks when every pick is spent. */
	const redrawSkills = () => {
		hla?.setState(hlaCount > 0 ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		if ((sel?.pointsLeft ?? 0) === 0 && (skills?.pointsLeft ?? 0) === 0 && hlaCount === 0) {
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

	// LevelUp.py:253–255 — "we autohide the skills and let SetupSkillsWindow show
	// them if needbe": the four thief-skill rows are blanked and their +/- pairs
	// disabled BEFORE the setup runs, because LUSkillsSelection's own redraw only
	// hides rows it knows about (a non-thief would otherwise show dead buttons).
	for (let i = 0; i < 4; i++) hideSkills(window, i);
	skills = setupSkillsWindow(pc, 1, window, redrawSkills, level1, level2, services);
	const gains = {
		classes,
		reactivatedClass: result.reactivatedClass,
		skillPoints: skills?.pointsLeft ?? 0,
	};
	const profPoints = sel?.pointsLeft ?? 0; // LevelUp.py:247–264 reads the actual picker budget.
	const getNews = () => getLevelUpNews(pc, old, getString, profPoints, spells, services, gains);
	const area = window.getControl(110);
	area?.setText(getNews());
	// LevelUpInfoPress (:442–456) alternates the news and the post-level preview.
	let infoCounter = 0;
	const levelDiff = classes.map((entry) => entry.newLevel - entry.level);
	const info = window.getControl(125);
	info?.setText(getString(13707));
	info?.setAction(ControlAction.Click, () => {
		area?.setText(infoCounter % 2 ? getStatOverview(pc, levelDiff, services) : getNews());
		infoCounter += 1;
	});
	if (hla && hlaCount > 0) {
		hla.setText(getString(4954));
		hla.setAction(ControlAction.Click, () => {
			// LevelUp.py:501–512 redraws with zero pending picks before opening the child.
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
	}

	done?.setText(getString(11962));
	done?.setHotKey(GEM_KEY.RETURN); // LevelUp.py:76 MakeDefault.
	done?.setAction(ControlAction.Click, () => {
		// LevelUpDonePress (:458–477): profs then skills are committed on Done.
		sel?.save(pc);
		skills?.save();
		result.commit();
		saveNewSpells(pc, spells, services);
		if (result.reactivatedClass) reactivateBaseClass(pc, result.reactivatedClass, services);
		pc.refreshEffects?.();
		window.close();
		// LevelUp.py:495–498 — refresh the visible party and records after closing.
		services.updatePortraitWindow?.();
		const records = getScriptingView("WIN_TOP", 0);
		if (records) updateActorDescription(records, pc, services);
	});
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

/** ReactivateBaseClass (LevelUp.py:515–601) restores the former class after Done. */
function reactivateBaseClass(pc, { name, level }, svc) {
	const { gameData } = svc;
	const tables = getCommonTables();
	const classId = pc.getStat(IE.IE_CLASS);
	pc.setBaseNoPCF(IE.IE_CLASS, 0);
	pc.setBase(IE.IE_CLASS, classId); // :524–527 refreshes the action bar.

	const bg2 = isBG2OrEE(svc);
	const profs = gameData.loadTable("weapprof", true);
	if (!profs) Log(LogLevel.WARNING, "LevelUp", "ReactivateBaseClass: weapprof table missing");
	for (let row = bg2 ? 8 : 0; row < (profs?.getRowCount() ?? 0); row++) {
		const stat = profs.queryFieldSigned(row, 0) + (isBG1(svc) ? IE.IE_PROFICIENCYBASTARDSWORD : 0);
		const value = pc.getStat(stat);
		const former = (value & 0x38) >> 3;
		if (former <= (value & 7)) continue;
		const restored = (former << 3) | former;
		if (!bg2) {
			pc.setBase(stat, restored);
			continue;
		}
		applyNamedEffect(pc, "Proficiency", restored, stat);
	}

	const classRow = tables?.ClassText?.queryFieldSigned(name, "CLASSID") ?? 0;
	const thac0 = gameData.loadTable("thac0", true);
	if (thac0 && classRow) {
		const oldThac0 = thac0.queryFieldSigned(classRow - 1, level - 1);
		if (oldThac0 < pc.getBase(IE.IE_TOHIT)) pc.ToHit.SetBase(oldThac0); // GUIScript.cpp:229–231
	}
	const saveRef = tables?.Classes?.queryField(name, "SAVE") ?? "*";
	const saves = saveRef !== "*" ? gameData.loadTable(saveRef, true) : null;
	for (let row = 0; saves && row < 5; row++) {
		const stat = IE.IE_SAVEVSDEATH + row;
		const value = saves.queryFieldSigned(row, level - 1);
		if (value < pc.getBase(stat)) pc.setBase(stat, value);
	}

	const classSkills = tables?.ClassSkills;
	const mage = classSkills?.queryField(name, "MAGESPELL") ?? "*";
	const cleric = classSkills?.queryField(name, "CLERICSPELL") ?? "*";
	const druid = classSkills?.queryField(name, "DRUIDSPELL") ?? "*";
	if (mage === "*" && cleric === "*" && druid === "*") return;
	const divine = cleric !== "*" ? cleric : druid;
	const ref = mage !== "*" ? mage : getPriestSpellTable(divine, svc);
	const slots = gameData.loadTable(ref, true);
	if (!slots) {
		Log(LogLevel.WARNING, "LevelUp", "ReactivateBaseClass: spell table {} missing", ref);
		return;
	}
	const book = pc.spellbook;
	const wizard = mage !== "*";
	const type = wizard ? IE_SPELL_TYPE_WIZARD : IE_SPELL_TYPE_PRIEST;
	for (let i = 0; i < (wizard ? 9 : 7); i++) {
		const count = wizard
			? slots.queryFieldSigned(level - 1, i)
			: slots.queryFieldSigned(String(level), String(i + 1));
		if (count <= 0) continue;
		if (count > book.getMemorizableSpellsCount(type, i, true)) {
			book.setMemorizableSpellsCount(count, type, i);
		}
		if (!wizard) learnPriestSpells(pc, i + 1, getClassFlag(divine), svc);
	}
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
