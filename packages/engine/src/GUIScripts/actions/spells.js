// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py
// The row of spells to cast.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { SPL_FLAGS } from "@gemrb-js/formats/core/Spell.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SpecialSpell } from "../../core/GameData.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { TargetMode } from "../../core/GUI/GameControl.js";
import { ACT, GUIBT_COUNT } from "../../core/Scriptable/PCStatStruct.js";
import {
	IE_IWD2_SPELL_SONG,
	IE_SPELL_TYPE_SONG,
	IE_SPELL_TYPE_WIZARD,
} from "../../core/Spellbook.js";
import { UAW } from "../../includes/ie_action.js";
import {
	GTV,
	setActionIcon,
	setSpellIcon,
	setSprites,
	setupQuickSpell,
	setViewFlags,
	tableGetValue,
} from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { isIWD2 } from "../GameCheck.js";
import { getClassRowName } from "../GUICommon.js";
import { openMageSpellInfoWindow } from "../GUIMG.js";
import { openSpellBookSpellInfoWindow } from "../iwd2/GUISPL.js";
import { getKnownSpells, getUsableMemorizedSpells } from "../Spellbook.js";
import { shadeDisabledButton } from "./common.js";

/** @param {object} bar the action bar as `bindActionsWindow` has built it by then; what comes or changes later is read from it at each use */
export function createSpellRow(bar) {
	const { refresh, setActionLevel, setTopIndex, vars, gs, gc, handlers, svc, buttons, setTooltip } =
		bar;

	// TypeSpellPressed / TypeSpellRightPressed (:1034–1058), generated per book (:1060–1072).
	const typeSpellShow = (bookType) => {
		setTopIndex(0);
		vars.set("Type", 1 << bookType);
		setActionLevel(UAW.BOOK);
		refresh();
	};

	/** GetSpelldataIndex (GUIScript.cpp:8454–8467): the spell's index in the
	 * type-filtered spellinfo list, which getSpellInfo(type, index) reads back. */
	/** The canonical list's keys → the action bar's local shape. `GetUsableMemorizedSpells`
	 * (Spellbook.py:32–76) is the port's single implementation, in `Spellbook.js`; the Python
	 * dict is the same data under its own names, so the painter reads it through this map
	 * instead of keeping a second spell-list law (found-issues FM-1, closed r2122). */
	function toActionBarSpell(spell) {
		return {
			resref: spell.SpellResRef,
			name: spell.SpellName,
			memoCount: spell.MemoCount,
			// :310 — `SpellIndex` already carries `index + 1000 * (1 << BookType)`, which is
			// exactly the value `SpellPressed` decodes (`ActionsWindow.py:1143–1145`).
			encoded: spell.SpellIndex,
			type: Math.floor(spell.SpellIndex / 1000),
			index: spell.SpellIndex % 1000,
			spellType: spell.SpellType,
			// 0-based: `spellShiftPressed` asks for `spellLevel + 1` and the canonical
			// `SpellLevel` is the 1-based SPL header value (Spellbook.py:314 comment).
			spellLevel: spell.SpellLevel - 1,
			bookType: spell.BookType,
			nonHostile: spell.NonHostile,
			spellSchool: spell.SpellSchool,
			flags: spell.HeaderFlags,
		};
	}

	/** SortUsableSpells (Spellbook.py:172–188) via spldisp.2da. BG2's USE_ROW resolves
	 * to DEFAULT (keys 0), so the list stays in memorization order. */
	function sortUsableSpells(spells) {
		const tab = gs.gameData.loadTable("spldisp");
		if (!tab) return spells;
		const layout = tab.getRowName(tab.queryFieldUnsigned("USE_ROW", "ROWS"));
		const descending = tab.queryFieldUnsigned("DESCENDING", "ROWS");
		const keys = ["KEY1", "KEY2", "KEY3"]
			.map((k) => tab.queryField(layout, k))
			.filter((k) => k && k !== "0" && k !== "*");
		if (!keys.length) return spells;
		const field = (sp, k) =>
			({
				SpellType: sp.spellType,
				SpellLevel: sp.spellLevel,
				BookType: sp.bookType,
				NonHostile: sp.nonHostile,
				SpellSchool: sp.spellSchool,
			})[k] ?? 0;
		return [...spells].sort((a, b) => {
			for (const k of keys) {
				const d = field(a, k) - field(b, k);
				if (d) return descending ? -d : d;
			}
			return 0;
		});
	}

	/** SpellPressed (ActionsWindow.py:1129–1163) — the JS port binds each button's
	 * own (type, index) closure instead of the shared Spell/Type script vars. */
	function spellPressed(pc, encoded) {
		// ActionsWindow.py:1142–1144 — `Type = Spell // 1000` then `Spell = Spell % 1000`:
		// the GUI variable carries the book-type *bit* in the thousands, so a spellbook with
		// gaps cannot cast the wrong index (FM-1).
		const type = Math.floor(encoded / 1000);
		const index = encoded % 1000;
		// ActionsWindow.py:1137–1140 — a song is not a spell: the song arm runs **before**
		// any decoding and turns the button into SelectBardSong + the battlesong toggle.
		// Without it an IWD1/IWD2 song button reached SpellCast(pc, 512, i).
		if (type === 1 << IE_IWD2_SPELL_SONG || (type === 1 << IE_SPELL_TYPE_SONG && !isIWD2(svc))) {
			bar.selectBardSong(encoded);
			handlers.BardSongPressed(); // ActionBardSongPressed ()
			return true;
		}
		let target = null;
		if (bar.qSpellSlot !== null) {
			// assigning a quick spell (SetupQuickSpell); self/none targets don't cast
			target = setupQuickSpell(gs, pc, bar.qSpellSlot, index, type);
			bar.qSpellSlot = null;
		}
		if (target === 5 || target === 7) {
			gc.setTargetMode(TargetMode.None);
			svc.spellCast?.(pc, -1, 0);
		} else {
			gc.setTargetMode(TargetMode.Cast);
			svc.spellCast?.(pc, type, index);
			svc.spellCast?.(pc, -1, 0); // reinit the spell list (SpellCast(pc,-1,0))
		}
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** SpellRightPressed (ActionsWindow.py:1177–1203) — the spell row's right-click
	 * opens the memorized spell's description. Upstream walks GetUsableMemorizedSpells
	 * for the pressed entry; the port's row is already built from exactly that list,
	 * so the closure carries the spell. IWD2 shows the book's own info page (:1193–1199)
	 * with a faked `ActionBar` button carrying the resref. */
	function spellRightPressed(spell) {
		if (isIWD2(svc)) {
			// :1192–1196 — `btn = lambda: None; btn.VarName = "ActionBar"; btn.SpellRef = spellRef`
			openSpellBookSpellInfoWindow(svc, {
				varName: "ActionBar",
				spellRef: spell?.resref ?? null,
			});
			return true;
		}
		const spellData = gs.gameData.getSpell(spell.resref, true) ?? null;
		if (!spellData) {
			Log(LogLevel.WARNING, "GUI", "Action bar: spell {} does not resolve", spell.resref);
			return false;
		}
		openMageSpellInfoWindow(spellData, "Memorized", svc); // GUIMG.py:283–312
		return true;
	}

	/** SpellShiftPressed (ActionsWindow.py:1074–1127) — spontaneous casting turns a
	 * memorized spell into its cure/harm counterpart: look up the class's SPONCAST
	 * table (clskills), pick the column by alignment (evil = 1, else 0), take the
	 * replacement for the spell's level, and let PrepareSpontaneousCast deplete the
	 * memorized copy and return the replacement's spellinfo index
	 * (GUIScript.cpp:11167–11188) before casting it. */
	function spellShiftPressed(pc, spell) {
		const tables = getCommonTables();
		const classRow = getClassRowName(pc, -1, tables);
		const sponCastName = tables?.ClassSkills?.queryField(classRow, "SPONCAST");
		if (!sponCastName || sponCastName === "*") {
			// :1088–1092 — no spontaneous casting for this class: as if nothing happened
			return spellPressed(pc, spell.encoded);
		}
		const sponCast = gs.gameData.loadTable(sponCastName, true);
		if (!sponCast) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"SpellShiftPressed: skipping, non-existent spontaneous casting table used! ResRef: {}",
				sponCastName,
			);
			return spellPressed(pc, spell.encoded);
		}
		// :1093–1097 — the alignment's column: evil is the harm one
		const cureOrHarm = pc.getStat(IE.IE_ALIGNMENT) % 16 === 3 ? 1 : 0;
		const level = spell.spellLevel + 1; // Spell['SpellLevel'] is 1-based in the spellinfo row
		const replacement = String(sponCast.queryField(level - 1, cureOrHarm) ?? "").toUpperCase();
		if (replacement && replacement !== spell.resref.toUpperCase()) {
			// `PrepareSpontaneousCast` takes the book-type *index* and shifts it itself
			// (GUIScript.cpp:11167–11191: `1 << type`); Python passed `Spell['BookType']`, which
			// ActionsWindow.py:1670–1671 set from UnshiftBookType(Type). The row's `type` is
			// already the mask for spellPressed, so hand this call the index (wave-14 S6-01).
			const index = svc.PrepareSpontaneousCast?.(
				pc,
				spell.resref,
				spell.bookType,
				level,
				replacement,
			);
			if (index >= 0) {
				// :1119–1120 — IWD2 announces the swap: DisplayString(39742, ColorWhite, pc),
				// "Spontaneous Casting". The port dropped the branch (CHU-72).
				if (isIWD2(svc)) svc.DisplayString?.(39742, ColorWhite, pc);
				return spellPressed(pc, spell.type * 1000 + index);
			}
			Log(
				LogLevel.ERROR,
				"GUI",
				"SpellShiftPressed: {} did not resolve to a {} spellinfo row",
				replacement,
				spell.resref,
			);
		}
		return spellPressed(pc, spell.encoded);
	}

	/** SetupSpellIcons (Spellbook.py:195–363) — the spell/organic row painter the action bar
	 * shares with the spellbook windows. The IWD2 modal-feat decorations and the cleric/thief
	 * extra turning button are still pending. */
	function setupSpellIcons(pc, bookType, start) {
		// :200–208 — "prepare for iwd2 modal feats like expertise": the mdfeats rows
		// that name a spell, by upper-cased resref. Built only for the innate row of an
		// IWD2 game, so the later `spellRef in modalFeats` test needs no game check.
		let modalFeats = null;
		if (isIWD2(svc) && (vars.get("ActionLevel") ?? UAW.STANDARD) === UAW.INNATES) {
			const table = svc.LoadTable?.("mdfeats") ?? gs.gameData.loadTable("mdfeats", true);
			if (!table) {
				Log(LogLevel.ERROR, "GUI", "SetupSpellIcons: mdfeats is missing for the innates row");
			} else {
				modalFeats = new Map();
				for (let idx = 0; idx < table.getRowCount(); idx++) {
					const spellName = tableGetValue(table, table.getRowName(idx), "SPELL", GTV.STR);
					if (spellName && spellName !== "*") modalFeats.set(String(spellName).toUpperCase(), idx);
				}
			}
		}
		let spells;
		if (bookType === -1) {
			// :224–226 — `BookType == -1` is Nahal's Reckless Dweomer: every **known** wizard
			// spell (GetKnownSpells), not the memorized list, and no SortUsableSpells (:241).
			// :313–316 — the row encodes `SpellIndex + spellIdx` because a known-spell
			// `SpellIndex` is only the book base `1000 * (1 << BookType)` (:91).
			spells = getKnownSpells(pc, IE_SPELL_TYPE_WIZARD, svc).map((spell, i) => ({
				...toActionBarSpell(spell),
				encoded: spell.SpellIndex + i,
			}));
			// :239–242 — "reset Type, so we can choose the surge spell instead of just getting a
			// redraw of the action bar": 3 is the priest+wizard mask the spell arm publishes
			// (:476), i.e. the row the chosen spell is cast from.
			vars.set("Type", 3);
		} else {
			// SetupSpellIcons:225–228 aggregates usable spells across the book-type mask.
			const allSpells = [];
			for (let t = 0; t < 16; t++) {
				if (bookType & (1 << t)) {
					allSpells.push(...getUsableMemorizedSpells(gs, pc, t).map(toActionBarSpell));
				}
			}
			spells = sortUsableSpells(allSpells);
			// :232–237 — the bail-out sits **inside** the mask arm only; an empty known-spell
			// row draws twelve disabled buttons instead (the `if not len(allSpells)` indent).
			if (!spells.length) {
				Log(
					LogLevel.DEBUG,
					"GUI",
					"Action bar: {} has no usable spells for book mask {}",
					pc.getName(),
					bookType,
				);
				return false;
			}
		}
		const more = spells.length > 12 || start > 0;
		const buttonCount = GUIBT_COUNT - (more ? 2 : 0);
		if (more) {
			const btn = buttons[0];
			btn.setText("");
			if (start) {
				setActionIcon(gs, btn, ACT.LEFT, 0, handlers); // Spellbook.py:258 index 0
				btn.setState(ButtonState.UNPRESSED);
				btn.setHotKey(GEM_KEY.LEFT, 0, true); // :260 SetHotKey(GEM_LEFT, 0, True)
			} else {
				btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
				btn.setState(ButtonState.DISABLED);
			}
		}
		// IE_CASTING order: item, cleric, mage, innate, class, song (Spellbook.py:265–269)
		const disabledCasting = pc.getStat(IE.IE_CASTING);
		const spellSections = [1, 4, 2, 1, 8, 1];
		for (let i = 0; i < buttonCount; i++) {
			const btn = buttons[i + (more ? 1 : 0)];
			btn.setAction(ControlAction.RightClick, null);
			const spellIdx = i + start;
			if (spellIdx >= spells.length) {
				btn.setState(ButtonState.DISABLED);
				setViewFlags(btn, ButtonFlags.NO_IMAGE); // Spellbook.py:297–301
				btn.setText("");
				btn.setTooltip("");
				btn.setPicture(null);
				btn.enableBorder(1, false);
				continue;
			}
			const spell = spells[spellIdx];
			const section = spell.spellType > 4 ? 1 : spellSections[spell.spellType];
			// Spellbook.py:264–269,315–333 uses the SPL header type (not the book
			// index), blocks Identify here, and leaves only HLAs under the EE class bit.
			// :315 — `(specialSpell & SP_IDENTIFY) or ((specialSpell & SP_SURGE) and
			// actionLevel == UAW_ALLMAGE)`: the surge spell itself cannot feed the surge menu.
			const specialSpell = gs.gameData.checkSpecialSpell(spell.resref.toUpperCase(), pc);
			const blocked =
				specialSpell & SpecialSpell.Identify ||
				(specialSpell & SpecialSpell.Surge &&
					(vars.get("ActionLevel") ?? UAW.STANDARD) === UAW.ALLMAGE);
			const disabled =
				blocked ||
				(disabledCasting === 16 ? !(spell.flags & SPL_FLAGS.HLA) : disabledCasting & section);
			if (disabled) {
				btn.setState(ButtonState.DISABLED);
			} else {
				btn.setState(ButtonState.UNPRESSED);
				btn.setAction(ControlAction.Click, () => spellPressed(pc, spell.encoded));
				// Spellbook.py:329–330 binds OnRightPress(SpellRightPressed) and
				// OnShiftPress(SpellShiftPressed) on the same button.
				btn.setAction(ControlAction.RightClick, () => spellRightPressed(spell));
				btn.setAction(ControlAction.ShiftClick, () => spellShiftPressed(pc, spell));
			}
			// Spellbook.py:334–335 — `if not GameCheck.IsIWD2 (): # who else doesn't need
			// it?` guards the sprite set: on IWD2 the buttons keep the CHU's own frames.
			// (The enclosing `if Spell['SpellResRef']:` is the row's own resref, which every
			// entry of getUsableMemorizedSpells/getKnownSpells carries.)
			if (!isIWD2(svc)) setSprites(gs, btn, "guibtbut", 0, 0, 1, 2, 3);
			if (disabled) shadeDisabledButton(svc, btn);
			setSpellIcon(gs, btn, spell.resref, 1);
			// Spellbook.py:335–339 keeps restricted spells disabled.
			setViewFlags(btn, ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT);
			setTooltip(btn, spell.name);
			btn.setText(spell.memoCount > 0 ? String(spell.memoCount) : "");
			// :346–349 — "handle iwd2 modal feats, presented as spells": the resref is
			// compared upper-cased, and the decoration replaces the button's OnPress.
			const spellRef = String(spell.resref ?? "").toUpperCase();
			if ((vars.get("ActionLevel") ?? UAW.STANDARD) === UAW.INNATES && modalFeats?.has(spellRef)) {
				bar.handleModalFeatButton(btn, pc, modalFeats.get(spellRef), spellRef, spell.encoded);
			}
		}
		if (more) {
			const btn = buttons[buttonCount + 1];
			setActionIcon(gs, btn, ACT.RIGHT, buttonCount, handlers); // Spellbook.py:354 index = buttonCount
			btn.setHotKey(GEM_KEY.RIGHT, 0, true); // :356 SetHotKey(GEM_RIGHT, 0, True)
			btn.setText("");
			if (spells.length - start > 10) {
				btn.setState(ButtonState.UNPRESSED);
			} else {
				btn.setState(ButtonState.DISABLED);
				setViewFlags(btn, ButtonFlags.NO_IMAGE); // Spellbook.py:352–362
			}
		}
	}
	return { spellPressed, setupSpellIcons, typeSpellShow };
}
