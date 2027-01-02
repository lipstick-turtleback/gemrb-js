// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py
// Rows to choose from: what a button shall do, which skill, which book.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ACT, GUIBT_COUNT } from "../../core/Scriptable/PCStatStruct.js";
import {
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_SONG,
} from "../../core/Spellbook.js";
import { UAW } from "../../includes/ie_action.js";
import { setActionIcon, setupQuickSlot } from "../../plugins/GUIScript/GUIScript.js";
import { isIWD2 } from "../GameCheck.js";
import { getUsableMemorizedSpells } from "../Spellbook.js";

/** @param {object} bar the action bar as `bindActionsWindow` has built it by then; what comes or changes later is read from it at each use */
export function createChoices(bar) {
	const { firstSelected, gs, refresh, setActionLevel, vars, svc, buttons, handlers } = bar;

	/** SaveActionButton (ActionsWindow.py:376–382) — configure-bar mode: assign the
	 * pressed action to the quick-slot button being set up, then leave the row. */
	function saveActionButton(actionIdx) {
		const pc = firstSelected();
		if (pc) setupQuickSlot(gs, pc, vars.get("QuickSlotButton") ?? 0, actionIdx);
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** StartBarConfiguration (ActionsWindow.py:911–917) — every right-press that has
	 * nothing of its own to configure falls through to here, and here refuses
	 * everywhere but IWD2 (`if not GameCheck.IsIWD2(): return # oops`). */
	function startBarConfiguration() {
		if (!isIWD2(svc)) return false; // :912–913 — the "oops"
		setActionLevel(UAW.CONFIGUREBAR);
		refresh();
		return true;
	}

	// customizationBar (ActionsWindow.py:367–369) — the UAW_CONFIGUREBAR row.
	const customizationBar = [
		ACT.SKILLS,
		ACT.CAST,
		ACT.USE,
		ACT.IWDQITEM,
		ACT.IWDQITEM + 1,
		ACT.IWDQITEM + 2,
		ACT.INNATE,
		ACT.BARDSONG,
		ACT.NONE,
		ACT.NONE,
		ACT.CLEAR,
		ACT.RESTORE,
	];

	/** SetupButtonChoices (ActionsWindow.py:370–376) — the UAW_CONFIGUREBAR row. */
	function setupButtonChoices(pc) {
		vars.set("SettingButtons", 1);
		bar.setupControls(pc, false, customizationBar);
	}

	// skillbar (ActionsWindow.py:359) — the IWD2 skills row's fixed buttons.
	const skillbar = [
		ACT.STEALTH,
		ACT.SEARCH,
		ACT.THIEVING,
		ACT.WILDERNESS,
		ACT.TAMING,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
		ACT.NONE,
	];

	/** SetupSkillSelection (ActionsWindow.py:360–372) — UAW_SKILLS is SetupControls over the
	 * fixed `skillbar`, so stealth/search/thieving/taming keep their own handlers. */
	function setupSkillSelection(pc) {
		bar.setupControls(pc, false, skillbar);
	}

	/** SetupBookSelection (ActionsWindow.py:266–300) — the IWD2 UAW_SPELLS row: one button per
	 * book that still has a memorized spell, or straight to the spell list when there is no
	 * choice to make. Returns "direct" when it switched the level itself.
	 *
	 * Upstream's `SetActionIcon (globals(), ACT_BARD + usableBooks[i])` passes no function, and
	 * ActionsWindow.py defines no `Action*SpellPressed` for those books at all — the book
	 * buttons are inert in GemRB today. The port draws the same icons and names the gap once
	 * (rule 12) instead of inventing a handler upstream does not have. */
	function setupBookSelection(pc) {
		const usableBooks = [];
		// :272 — `for i in range (IE_IWD2_SPELL_SONG)`: songs (9) and shapes (10) are not books
		for (let i = 0; i < IE_IWD2_SPELL_SONG; i++) {
			// :273–275 — the innate book's memorized spells live under the shape stat (8 vs 10)
			const bookClass = i === IE_IWD2_SPELL_INNATE ? IE_IWD2_SPELL_SHAPE : i;
			let enabled = false;
			// :278–280 — "booktypes up to and including domain + shapes"
			if (i <= IE_IWD2_SPELL_DOMAIN + 1) {
				enabled = getUsableMemorizedSpells(gs, pc, bookClass).length > 0;
			}
			if (enabled) usableBooks.push(i);
		}
		// :286–289 — one book, or only cleric+domain: skip the chooser
		if (
			usableBooks.length === 1 ||
			(usableBooks.length === 2 && usableBooks.includes(IE_IWD2_SPELL_CLERIC))
		) {
			setActionLevel(UAW.SPELLS_DIRECT);
			return "direct";
		}
		for (let i = 0; i < GUIBT_COUNT; i++) {
			if (i >= usableBooks.length) {
				setActionIcon(gs, buttons[i], -1, 0, handlers); // :295–297
				continue;
			}
			setActionIcon(gs, buttons[i], ACT.BARD + usableBooks[i], 0, handlers); // :296
		}
		Log(
			LogLevel.DEBUG,
			"GUI",
			"Action bar: IWD2 spell books {} drawn without press handlers (ActionsWindow.py:296 has none)",
			usableBooks,
		);
		return true;
	}
	return {
		setupButtonChoices,
		setupSkillSelection,
		setupBookSelection,
		saveActionButton,
		startBarConfiguration,
	};
}
