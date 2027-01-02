// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py
// The songs of a bard and the shapes of a druid.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ACT } from "../../core/Scriptable/PCStatStruct.js";
import { IE_IWD2_SPELL_SONG, IE_SPELL_TYPE_SONG } from "../../core/Spellbook.js";
import { UAW } from "../../includes/ie_action.js";
import { applyNamedEffect, setupQuickSpell } from "../../plugins/GUIScript/GUIScript.js";
import { isIWD1 } from "../GameCheck.js";
import { getKnownSpells } from "../Spellbook.js";

/** @param {object} bar the action bar as `bindActionsWindow` has built it by then; what comes or changes later is read from it at each use */
export function createSongsAndShapes(bar) {
	const { refresh, setActionLevel, setTopIndex, vars, firstSelected, gs, svc } = bar;

	/** ActionQShapeRightPressed (ActionsWindow.py:656–660) — pick which shape goes in
	 * the quickspell slot being configured. No ActionLevel guard upstream. */
	function actionQShapeRightPressed(which) {
		vars.set("QSpell", which);
		setTopIndex(0);
		setActionLevel(UAW.QSHAPES);
		refresh();
	}

	/** ActionQSongRightPressed (ActionsWindow.py:666–675) — upstream re-picks a song
	 * only from *inside* the song row; anywhere else the press starts the bar
	 * configuration instead (so on BG2/BG1 this handler does nothing at all). */
	function actionQSongRightPressed(which) {
		if ((vars.get("ActionLevel") ?? UAW.STANDARD) !== UAW.QSONGS)
			return bar.startBarConfiguration(); // :667–669
		vars.set("QSpell", which);
		setTopIndex(0);
		setActionLevel(UAW.QSONGS);
		refresh();
		return true;
	}

	/** ActionShapeChangePressed (ActionsWindow.py:742–746) — the ShapeChange button
	 * opens the shape row (`ActionQShapePressed` is `ActionQSpellPressed`). */
	function actionShapeChangePressed() {
		setActionLevel(UAW.QSHAPES);
		setTopIndex(0);
		refresh();
	}

	/** SelectBardSong (ActionsWindow.py:748–765) — `which` is the button's encoded
	 * `SpellIndex` (`index + 1000 * (1 << BookType)`, Spellbook.py:59/88), so the
	 * modulo takes the index back out; the two song book indices differ per game
	 * (IWD2's own `IE_IWD2_SPELL_SONG` 9, IWD1's BG-style `IE_SPELL_TYPE_SONG` 3). */
	function selectBardSong(which) {
		const songType = isIWD1(svc) ? IE_SPELL_TYPE_SONG : IE_IWD2_SPELL_SONG; // :762–765
		const idx = which % ((1 << songType) * 100); // :768
		const pc = firstSelected();
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "SelectBardSong: no selected actor for {}", which);
			return false;
		}
		if (vars.get("SettingButtons")) {
			bar.saveActionButton(ACT.IWDQSONG + idx); // :770
			// :772 — `GemRB.SetupQuickSpell (pc, idx, idx, 1 << songType)`: also update
			// PCStats->QuickSpells, which SaveActionButton alone does not.
			setupQuickSpell(gs, pc, idx, idx, 1 << songType);
			return true;
		}
		const songs = getKnownSpells(pc, songType, svc); // :775
		const qsong = songs[idx]?.SpellResRef;
		if (!qsong) {
			Log(LogLevel.ERROR, "GUI", "SelectBardSong: song {} of {} not known", idx, songType);
			return false;
		}
		// :779 — `GemRB.ApplyEffect (pc, 'ChangeBardSong', 0, idx, qsong, "", "", "", 1)`:
		// FX_DURATION_INSTANT_PERMANENT (1) because "the effect needs to be set each tick"
		// (:777–778 are that comment).
		// applyNamedEffect is this port's ApplyEffect body (GUIScript.cpp:11810–11845) and
		// does not take the timing word yet, so it applies the binding's own default (9,
		// INSTANT_PERMANENT_AFTER_BONUSES, :11812); both are permanent and live, the
		// difference is which pass reads the effect. Recorded as a deviation for the
		// coordinator (GUIScript.js:332 needs the timing parameter).
		applyNamedEffect(pc, "ChangeBardSong", 0, idx, qsong);
		return true;
	}

	/** ActionBardSongRightPressed (ActionsWindow.py:768–780) — the row chooser: with
	 * the bar in configuration mode and more than one song known, show the song row;
	 * otherwise start the configuration. Python's `and` short-circuits, so the song
	 * list is only built in configuration mode. */
	function actionBardSongRightPressed() {
		const pc = firstSelected();
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "ActionBardSongRightPressed: no selected actor");
			return false;
		}
		if (vars.get("SettingButtons") && getKnownSpells(pc, IE_IWD2_SPELL_SONG, svc).length > 1) {
			setActionLevel(UAW.QSONGS); // :773–776
			setTopIndex(0);
			refresh();
			return true;
		}
		return bar.startBarConfiguration(); // :778
	}
	return {
		actionQShapeRightPressed,
		actionQSongRightPressed,
		actionShapeChangePressed,
		selectBardSong,
		actionBardSongRightPressed,
	};
}
