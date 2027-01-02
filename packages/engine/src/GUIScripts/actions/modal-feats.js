// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py
// The feats of Icewind Dale II that stay on, as Power Attack.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GUIBT_COUNT, ModalFeat } from "../../core/Scriptable/PCStatStruct.js";
import { UAW } from "../../includes/ie_action.js";
import {
	EXTRASETTINGS,
	GTV,
	getPlayerStat,
	setCreatureStat,
	setSpellIcon,
	tableGetValue,
} from "../../plugins/GUIScript/GUIScript.js";
import { setButtonAnchor } from "../GUICommon.js";

/** @param {object} bar the action bar as `bindActionsWindow` has built it by then; what comes or changes later is read from it at each use */
export function createModalFeats(bar) {
	const { buttons, gs, svc, vars, firstSelected, refresh, setActionLevel } = bar;

	/** SetupModalFeats (Spellbook.py:404–446) — the Expertise/Power-Attack level picker
	 * (UAW_MODALFEATS). One button to switch the feat off plus five levels, capped by the
	 * actor's base attack bonus because the stat cannot go below zero. */
	function setupModalFeats(pc) {
		// :408–412 — which feat are we dealing with? `ModalFeatStat` is EXTRASETTINGS + index.
		const featStat = vars.get("ModalFeatStat") ?? 0;
		// :411 — `GemRB.LoadTable("mdfeats", False, True)`; a missing table is fatal upstream
		const table = svc.LoadTable?.("mdfeats") ?? gs.gameData.loadTable("mdfeats", true);
		const spellName = tableGetValue(table, featStat - EXTRASETTINGS, 0, GTV.STR);
		const spell = gs.gameData.getSpell(spellName, true);
		if (!spell) {
			Log(
				LogLevel.ERROR,
				"GUI",
				"Action bar: modal feat {} (mdfeats {}) has no spell",
				featStat,
				spellName,
			);
			return false;
		}
		// :416–420 — the maximum level depends on the base attack bonus, read through
		// GemRB.GetCombatDetails (GUIScript.cpp:12109–12199), the name GUIREC also uses.
		// The binding is a facade member (as GUIREC reads it); the live `gs` has none, so the
		// port's `gs.GetCombatDetails?.()` capped every picker at level 0 (CHU-90).
		const dets = svc.GetCombatDetails?.(pc, 0);
		const maxLevel = dets?.ToHitStats ? Math.min(5, dets.ToHitStats.Base) : 0;
		for (let i = 0; i < GUIBT_COUNT; i++) {
			const btn = buttons[i];
			btn.setAction(ControlAction.RightClick, null); // :422
			btn.setAction(ControlAction.ShiftClick, null); // :423
			btn.setText("");
			// :424 — SetVarAssoc("ModalFeat", i): the port's closure carries the index.
			if (i > maxLevel) {
				btn.setState(ButtonState.DISABLED); // :428–429
				btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
				continue;
			}
			setSpellIcon(gs, btn, spellName, 1); // :432
			btn.setFlags(
				ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT,
				BitOp.SET,
			);
			// :433 — `GUICommon.SetButtonAnchor (Button)`: the ANCHOR flag plus the
			// per-game inset (GUICommon.py:813–817). Every other icon row of the port's
			// bar gets it; the feat buttons were the ones drawn without it (W19-S6-04).
			setButtonAnchor(svc, btn);
			// :435 — GetString(SpellName) + GetString(39831 + i)
			const suffix = gs.getString?.(39831 + i) ?? "";
			btn.setTooltip(`${gs.getString?.(spell.SpellName) ?? ""}${suffix}`);
			btn.setAction(ControlAction.Click, () => selectModalFeat(featStat, i));
			if (i > 0) btn.setText(String(i)); // :438
			// :439–441 — `GemRB.GetPlayerStat (actor, featStat)`: `featStat` is an
			// EXTRASETTINGS id, which GetPlayerStat reads out of PCStats->ExtraSettings
			// (GUIScript.cpp:201–221) — not out of the stat array.
			if (i > 0 && getPlayerStat(pc, featStat, 0, svc.hasFeature ?? null) === i)
				btn.setState(ButtonState.SELECTED);
			else btn.setState(ButtonState.UNPRESSED);
		}
		return true;
	}

	/** SelectModalFeat (Spellbook.py:448–461) — write the chosen level and go back to the
	 * standard row. The value is the button's index: 0 disables the feat. */
	function selectModalFeat(featStat, featLevel) {
		const pc = firstSelected();
		if (!pc) {
			Log(LogLevel.WARNING, "GUI", "Action bar: SelectModalFeat with no selected actor");
			return false;
		}
		// :455 — `GemRB.SetPlayerStat (actor, featStat, featLevel)`: same EXTRASETTINGS
		// arm (GUIScript.cpp:223–256), so the feat level lands in PCStats->ExtraSettings.
		setCreatureStat(pc, featStat, featLevel, true, svc.hasFeature ?? null);
		setActionLevel(UAW.STANDARD);
		refresh();
		return true;
	}

	/** HandleModalFeatButton (Spellbook.py:363–401) — the innates row's decoration for a
	 * feat that is a level picker. It replaces the button's press handler and, for
	 * Expertise/Power-Attack, publishes `ModalFeatStat` (the only writer of the variable
	 * SetupModalFeats reads) and points the press at the level row. `encoded` is the
	 * button's own `Spell` value — upstream's press handler is the module-level
	 * `ActionsWindow.SpellPressed ()`, which reads that script variable. */
	function handleModalFeatButton(btn, pc, modalFeat, spellRef, encoded) {
		btn.setText(""); // :364
		btn.setAction(ControlAction.RightClick, null); // :365 — OnRightPress (None)
		btn.setAction(ControlAction.ShiftClick, null); // :366 — OnShiftPress (None)

		const featStat = modalFeat | EXTRASETTINGS; // :368
		const readFeat = () => getPlayerStat(pc, featStat, 0, svc.hasFeature ?? null);
		// :369–377 — the toggle. A set feat goes back to 0; otherwise only the un-levelled
		// feats (`featStat not in [IE_EXPERTISE, IE_POWERATTACK]`, ie_stats.py:367–368)
		// switch on and cast themselves through SpellPressed — the other two are replaced
		// by onPress2 below.
		btn.setAction(ControlAction.Click, () => {
			if (readFeat()) {
				setCreatureStat(pc, featStat, 0, true, svc.hasFeature ?? null); // :367–368
			} else if (
				featStat !== EXTRASETTINGS + ModalFeat.EXPERTISE &&
				featStat !== EXTRASETTINGS + ModalFeat.POWERATTACK
			) {
				setCreatureStat(pc, featStat, 1, true, svc.hasFeature ?? null); // :369–370
			}
			// :372–373 — SpellPressed runs after either arm, switching off included; the
			// expertise/power-attack press is replaced by onPress2 below (:396–397).
			return bar.spellPressed(pc, encoded);
		});

		// :376–381 — a levelled feat shows as selected, plus its level as the text.
		const featLevel = readFeat();
		btn.setState(featLevel ? ButtonState.SELECTED : ButtonState.UNPRESSED);
		const spell = gs.gameData.getSpell(spellRef, true); // :382 — GemRB.GetSpell (spellRef, True)
		if (featLevel > 1) {
			btn.setText(String(featLevel));
			btn.setTooltip(
				`${gs.getString?.(spell?.SpellName) ?? ""}${gs.getString?.(39831 + featLevel) ?? ""}`,
			);
		} else {
			btn.setTooltip(gs.getString?.(spell?.SpellName) ?? "");
		}

		// :389–397 — expertise and power attack have levels (0 to disable, 1–5 for the
		// amount), so their press opens the picker instead of toggling the feat, and the
		// picker learns which stat it is configuring from `ModalFeatStat`.
		if (
			featStat === EXTRASETTINGS + ModalFeat.EXPERTISE ||
			featStat === EXTRASETTINGS + ModalFeat.POWERATTACK
		) {
			vars.set("ModalFeatStat", featStat);
			btn.setAction(ControlAction.Click, () => {
				setActionLevel(UAW.MODALFEATS); // :391–397 onPress2
				refresh();
			});
		}
	}
	return { setupModalFeats, handleModalFeatButton };
}
