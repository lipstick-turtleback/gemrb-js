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
import { setupProfsSelection } from "./LUProfsSelection.js";
import { setupSkillsWindow } from "./LUSkillsSelection.js";
import { getClassFlag, getPriestSpellTable, learnPriestSpells } from "./Spellbook.js";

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

/** OpenLevelUpWindow (LevelUp.py:52–277) — first slice: apply the engine level-up
 * (atomic, maximum HP) and show the resulting news. Deviation: the proficiency /
 * skill / spell selection sub-windows are pending, so their buttons stay disabled
 * and Done is enabled immediately (the engine auto-assigns them); the level-up is
 * applied on open, mirroring the irreversible setup phase upstream. */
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

	// Proficiency allocation (LUProfsSelection.SetupProfsWindow BG2/EE branch,
	// :92–107: sum 36, buttons 1, stars 48, labels 24, press 112, 7 rows, text
	// area 110, scrollbar 108). Skill/spell sub-windows are pending.
	const className = result?.classes?.[0]?.name ?? "";
	const sel = setupProfsSelection(pc, gameData, className, result?.profPoints ?? 0);
	const NUM = 7;
	// Points still unspent in each sub-window; RedrawSkills gates Done on both (:311–316).
	let profPointsLeft = 0;
	let skills = null;
	/** RedrawSkills (LevelUp.py:294–316): Done unlocks only when every point is spent;
	 * the HLA button stays off until lunumab/HLA selection lands (:202–241, :304–309). */
	const redrawSkills = () => {
		window.getControl(126)?.setState(ButtonState.DISABLED);
		if (profPointsLeft === 0 && (skills?.pointsLeft ?? 0) === 0) {
			done?.setState(ButtonState.UNPRESSED);
		} else {
			done?.setState(ButtonState.DISABLED);
		}
	};
	const done = window.getControl(0);
	if (sel) {
		// cap points to what can actually be assigned (SetupProfsWindow:281–283)
		let assignable = 0;
		for (const r of sel.rows) if (r.valid) assignable += Math.max(0, r.max - r.current);
		profPointsLeft = Math.min(result?.profPoints ?? 0, assignable);
		let topIndex = 0;
		// ProfCount (:266–278): rows minus the visible buttons, minus invalid rows.
		const invalidCount = sel.rows.filter((r) => !r.valid).length;
		const profCount = sel.rows.length - NUM - invalidCount;
		// Star.SetSprites("GUIPFC", 0, 0, 0, 0, 0) (ProfsRedraw :365) — the same
		// frame for every state; GUIScript.cpp:2386–2414 loads the BAM frames.
		const starBam = services.getAnimationFactory?.("GUIPFC") ?? null;
		if (!starBam)
			Log(LogLevel.WARNING, "LevelUp", "GUIPFC star BAM not found; stars stay flag-only");
		const redraw = () => {
			window.getControl(0x10000000 + 36)?.setText(String(profPointsLeft));
			for (let i = 0; i < NUM; i++) {
				const r = sel.rows[topIndex + i];
				window.getControl(0x10000000 + 24 + i)?.setText(r?.valid ? getString(r.name) : "");
				const plus = window.getControl(i * 2 + 1);
				const minus = window.getControl(i * 2 + 2);
				if (!r || r.max === 0) {
					// ProfsRedraw :340–347: disabled + no image on an unusable row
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
				for (let j = 0; j < 5; j++) {
					const star = window.getControl(i * 5 + j + 48);
					if (star && starBam) {
						const frame = starBam.getFrame?.(0, 0) ?? null;
						star.setImage(ButtonImage.Unpressed, frame);
						star.setImage(ButtonImage.Pressed, frame);
						star.setImage(ButtonImage.Selected, frame);
						star.setImage(ButtonImage.Disabled, frame);
					}
					star?.setFlags(ButtonFlags.NO_IMAGE, r && r.current > j ? BitOp.NAND : BitOp.OR);
				}
			}
			services.repaint?.();
			return sel.scrollProjection(topIndex, NUM).scrollValue;
		};
		for (let i = 0; i < NUM; i++) {
			window.getControl(i * 2 + 1)?.setAction(ControlAction.Click, () => {
				if (profPointsLeft > 0 && sel.increment(topIndex + i)) {
					profPointsLeft--;
					redraw();
					redrawSkills();
				}
			});
			window.getControl(i * 2 + 2)?.setAction(ControlAction.Click, () => {
				if (sel.decrement(topIndex + i)) {
					profPointsLeft++;
					redraw();
					redrawSkills();
				}
			});
			window.getControl(112 + i)?.setAction(ControlAction.Click, () => {
				const r = sel.rows[topIndex + i];
				if (r?.valid) area?.setText(getString(r.desc));
			});
		}
		// proficiency scrollbar (:308–312): OnChange → ProfsRedraw, the proxy over
		// the press column, then SetVarAssoc("ProfsTopIndex", value, 0, ProfCount).
		const sb = window.getControl(108);
		if (sb?.setValueRange) {
			sb.setAction(ControlAction.ValueChange, () => {
				topIndex = Math.max(0, Math.min(profCount, sb.value));
				redraw();
			});
			if (window.getControl(112)) addScrollbarProxy(window, sb, window.getControl(112));
			const initialValue = redraw();
			sb.setValueRange(0, Math.max(0, profCount));
			sb.setValue(initialValue);
		} else {
			redraw();
		}
	}

	// Level1 = Level - LevelDiff (LevelUp.py:244–246); the engine level-up result
	// carries both per class.
	const classes = result?.classes ?? [{ name: "", level: 0, newLevel: 0 }];
	const level1 = classes.map((c) => c.level);
	const level2 = classes.map((c) => c.newLevel);

	// Autohide the skill rows first (LevelUp.py:254–257, HideSkills :279–293);
	// SetupSkillsWindow shows them for thieves / rangers / bards only.
	for (let i = 0; i < 4; i++) {
		window.getControl(0x10000000 + 32 + i)?.setText("");
		window.getControl(i * 2 + 17)?.setState(ButtonState.DISABLED);
		window.getControl(i * 2 + 17)?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		window.getControl(i * 2 + 18)?.setState(ButtonState.DISABLED);
		window.getControl(i * 2 + 18)?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		window.getControl(0x10000000 + 43 + i)?.setText("");
	}
	// SetupSkillsWindow (LUSkillsSelection.py:48–198, BG2/EE levelup branch :69–77):
	// press 120, +/- 17–24, sum 37, names 32, points 43, textarea 110, scrollbar 109.
	skills = setupSkillsWindow(pc, 1, window, redrawSkills, level1, level2, services);

	done?.setText(getString(11962));
	done?.setAction(ControlAction.Click, () => {
		// LevelUpDonePress (:458–477): profs then skills are committed on Done.
		sel?.save(pc);
		skills?.save();
		saveNewSpells(pc, spells, services);
		window.close();
	});
	// Spell selection awaits LUSpellSelection (sorcerer limb opens after Done,
	// LevelUp.py:271–277); HLA awaits lunumab — both stay off here.
	window.getControl(126)?.setState(ButtonState.DISABLED);
	redrawSkills();
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
	services.repaint?.();
}

/** GetNewSpells (LevelUp.py:603–657): per-class slot counts at the new level vs the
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
	for (const c of classes) {
		if (!c.name) break;
		const startLevel = c.level;
		const classSkills = tables?.ClassSkills;
		const clericTable = classSkills?.queryField?.(c.name, "CLERICSPELL") ?? "*";
		const druidTable = classSkills?.queryField?.(c.name, "DRUIDSPELL") ?? "*";
		const mageTable = classSkills?.queryField?.(c.name, "MAGESPELL") ?? "*";
		if (mageTable !== "*") {
			// Specialist kits grant one extra spell per level (:632–646)
			const kit = getKitIndex(pc, tables);
			const specialist = kit && tables?.KitList?.queryField?.(kit, 7) === 1 ? 1 : 0;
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
		} else if (clericTable !== "*") {
			const ct = services?.gameData?.loadTable?.(clericTable, true);
			if (!ct) {
				Log(LogLevel.WARNING, "LevelUp", "cleric spell table {} missing", clericTable);
				continue;
			}
			for (let j = 0; j < ct.getColumnCount(0); j++) {
				out.newD[j] = ct.queryFieldSigned(String(c.newLevel), String(j + 1));
				out.oldD[j] = ct.queryFieldSigned(String(startLevel), String(j + 1));
			}
			out.deltaD = out.newD.reduce((a, b) => a + b, 0) - out.oldD.reduce((a, b) => a + b, 0);
			out.casterFlags.push(getClassFlag(clericTable));
		} else if (druidTable !== "*") {
			// Clerics keep precedence in multis (:655–666)
			const resolved = getPriestSpellTable(druidTable, services);
			const dt = services?.gameData?.loadTable?.(resolved, true);
			if (!dt) {
				Log(LogLevel.WARNING, "LevelUp", "druid spell table {} missing", resolved);
				continue;
			}
			for (let j = 0; j < dt.getColumnCount(0); j++) {
				out.newD[j] = dt.queryFieldSigned(String(c.newLevel), String(j + 1));
				out.oldD[j] = dt.queryFieldSigned(String(startLevel), String(j + 1));
			}
			out.deltaD = out.newD.reduce((a, b) => a + b, 0) - out.oldD.reduce((a, b) => a + b, 0);
			out.casterFlags.push(getClassFlag(druidTable));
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
			if (flag === 0) continue;
			learnPriestSpells(pc, i + 1, flag, services);
		}
	}
}
