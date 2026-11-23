// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/PortraitWindow.py — the right BG2 gameplay pane.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { BitOp } from "../core/globals.js";
import { Color } from "../core/RGBAColor.js";
import { IE } from "../includes/ie_stats.js";
import { setSprites, setViewTooltip } from "../plugins/GUIScript/GUIScript.js";

const CS_PARTY_AI = 1; // Game.h:68

/** SetupPortraitButton, SetupDamageInfo and UpdatePortraitWindow
 * (PortraitWindow.py:27–81,183–219,316–397). */
export function bindPortraitWindow(win, svc) {
	const { game, gs, isEE, getFont, getTarget, getSingleSelection, pick, openInventory } = svc;
	const buttons = Array.from({ length: 6 }, (_, i) => {
		const button = win.getControl(i);
		button.value = i + 1;
		button.font = getFont("STATES2");
		button.setFlags(
			ButtonFlags.PICTURE |
				ButtonFlags.HORIZONTAL |
				ButtonFlags.ALIGN_LEFT |
				ButtonFlags.ALIGN_BOTTOM,
			BitOp.SET,
		);
		button.setState(ButtonState.LOCKED);
		// SetupButtonBorders (PortraitWindow.py:249–250): green selection, yellow target.
		button.setBorder(0, new Color(0, 255, 0, 255), false, false, button.getInsetFrame(4, 3, 4, 3));
		button.setBorder(
			1,
			new Color(255, 255, 0, 255),
			false,
			false,
			button.getInsetFrame(2, 2, 3, 3),
		);
		button.setAction(ControlAction.Click, () => pick(game.findPC(button.value), false));
		button.setAction(ControlAction.ShiftClick, () => pick(game.findPC(button.value), true));
		button.setAction(ControlAction.ControlClick, () => pick(game.findPC(button.value), true));
		button.setAction(ControlAction.DragDropDest, () => pick(game.findPC(button.value), false));
		button.setAction(ControlAction.RightClick, () => openInventory(game.findPC(button.value)));
		return button;
	});

	// OpenPortraitWindow (PortraitWindow.py:287–301) and AIPress (MenuWindow.py:277–304).
	const ai = win.getControl(6);
	if (!isEE) setSprites(gs, ai, "GUIBTACT", 0, 46, 47, 48, 49);
	ai.setFlags(ButtonFlags.CHECKBOX, BitOp.OR);
	ai.setAction(ControlAction.Click, () => game.setControlStatus(CS_PARTY_AI, BitOp.XOR));
	const all = win.getControl(7);
	setViewTooltip(gs, all, 10485);
	all.setAction(ControlAction.Click, () => svc.selectAll());
	for (const id of [8, 9, 10]) win.getControl(id)?.setState(ButtonState.DISABLED);

	let previousAI;
	function refresh() {
		let changed = false;
		const single = getSingleSelection();
		const aiEnabled = Boolean(game.controlStatus & CS_PARTY_AI);
		if (aiEnabled !== previousAI) {
			previousAI = aiEnabled;
			setViewTooltip(gs, ai, aiEnabled ? 15918 : 15917);
			ai.setState(aiEnabled ? ButtonState.SELECTED : ButtonState.UNPRESSED);
			changed = true;
		}
		for (const button of buttons) {
			const actor = game.findPC(button.value);
			if (button.isVisible() !== Boolean(actor)) {
				button.setVisible(Boolean(actor));
				changed = true;
			}
			if (!actor) {
				button.portrait = null;
				continue;
			}
			const portrait = actor.SmallPortrait;
			const hp = actor.getStat(IE.IE_HITPOINTS);
			const maxHP = actor.getStat(IE.IE_MAXHITPOINTS);
			const dead = hp < 1 || Boolean(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
			const selected = single ? single === actor : game.selected.includes(actor);
			const target = getTarget() === actor;
			const states = actor.PCStats?.getStateString() ?? "";
			const name = actor.getName();
			const old = button.portrait;
			if (old?.actor !== actor || old.ref !== portrait) {
				button.setPicture(
					actor.copyPortrait(1) ?? gs.gameData.getAnySprite("NOPORTSM", 0, 0, true),
				);
			}
			if (
				old?.actor === actor &&
				old.ref === portrait &&
				old.hp === hp &&
				old.maxHP === maxHP &&
				old.dead === dead &&
				old.selected === selected &&
				old.target === target &&
				old.states === states &&
				old.name === name
			)
				continue;

			const columns = isEE ? 4 : 3;
			const icons = [];
			const extra = states.length % columns;
			if (extra) icons.push(states.slice(0, extra));
			for (let i = extra; i < states.length; i += columns) icons.push(states.slice(i, i + columns));
			button.portrait = {
				actor,
				ref: portrait,
				hp,
				maxHP,
				dead,
				selected,
				target,
				states,
				name,
				icons,
			};
			button.setTooltip(`${name}\n${hp}/${maxHP}`);
			button.enableBorder(0, selected);
			button.enableBorder(1, target);
			changed = true;
		}
		return changed;
	}
	// OpenPortraitWindow ends with UpdatePortraitWindow() and AIPress(0)
	// (PortraitWindow.py:300, MenuWindow.py:277–304): initialize on bind.
	refresh();
	return { refresh };
}
