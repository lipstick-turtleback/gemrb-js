// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/PortraitWindow.py — PST's portrait pane.
//
// PST's pane is GUIWORLD:1, a six-slot window whose `portrait` var association makes each slot's
// Button.Value its party index (:18/:47/:78). Besides the selection ring and the Rest button, each
// slot carries an HP bar — a FILLBAR picture the update clips to the HP ratio, or the "hp / max"
// text, switched per slot by a bit in `Health Bar Settings` — and a portrait animation picked from
// the character's state. The state cycles are the PST trick: there are two portraits per character,
// a still (`PPPANN`) and an animated partner (`WMPANN`), so the still is shown for a random
// 500–10000 ms and then, one time in thirty, the animated cycle replaces it.
//
// Deviations, both recorded in docs/engine/decisions.md:
//  - `random` (:5) is Python's; the port rolls through `GemRB.Roll` (`core->Roll`) instead, so the
//    engine owns the RNG and a headless run is reproducible. `randint(a, b)` is inclusive, hence
//    the `- 1` after every `roll(1, n + 1)`.
//  - upstream reads the portrait's resref out of `GetPlayerPortrait` and lets a missing one throw
//    (`:114`); the port logs the miss and returns (rule 12 — no silent failures).

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { ViewFlags } from "../../core/GUI/View.js";
import { WindowFlags, WindowPosition } from "../../core/GUI/Window.js";
import {
	controlSetColor,
	gameControlLocateActor,
	getPlayerPortrait,
	getSprite,
	setAnimation,
	setBAM,
	setViewTooltip,
} from "../../plugins/GUIScript/GUIScript.js";
import { colorFromPy } from "../../plugins/GUIScript/PythonConversions.js";
import {
	buttonDragDestHandler,
	buttonDragSourceHandler,
	getSelectionChangeHandler,
	openInventoryWindowClick,
	portraitButtonOnPress,
	portraitButtonOnShiftPress,
} from "../GUICommonWindows.js";
import { restPress } from "../MenuWindow.js";

/** PortraitWindow.py:30–31 — the two border colours. */
const GREEN = new Color(0, 255, 0, 255);
const YELLOW = new Color(255, 255, 0, 255);

/** GUIDefines.py:171 `A_ANI_PLAYONCE` — play the cycle once, then fire OnAnimEnd. */
const PLAY_ONCE = AnimationFlags.Once;

/**
 * GetPortraitButtons (PortraitWindow.py:14–20) — the six authored slots, each bound to the
 * `portrait` variable with the PC index as its value. The binding is what makes `Button.Value` the
 * party slot at every later call site (:47, :78).
 * @param {object} window the portrait window
 * @returns {object[]} the slots
 */
export function getPortraitButtons(window) {
	const portraitList = [];
	for (let i = 0; i < 6; i++) {
		const btn = window?.getControl?.(i) ?? null;
		if (!btn) {
			// Upstream would put a None in the list and crash later; name the miss instead.
			Log(LogLevel.WARNING, "pst/PortraitWindow", "GetPortraitButtons: control {} is missing", i);
			continue;
		}
		// Control::BindDictVariable (Control.cpp:179–200) mirrors the value into the dictionary.
		btn.bindDictVariable("portrait", i + 1);
		portraitList.push(btn);
	}
	return portraitList;
}

/**
 * PortraitButtonHPOnPress (PortraitWindow.py:22–27) — the bar's own slot bit flips in
 * `Health Bar Settings`, then the *portrait* control of that slot is repainted: the bar's control
 * id is `6 + slot`, so `ControlID - 6` is the slot (:23).
 * @param {object} svc the GUI-script facade
 * @param {object} btn the HP bar control
 */
export function portraitButtonHPOnPress(svc, btn) {
	if (!btn) {
		Log(LogLevel.WARNING, "pst/PortraitWindow", "PortraitButtonHPOnPress: no button");
		return;
	}
	const btnID = Number(btn.controlId) - 6; // :23
	const hbs = Number(svc.getVar?.("Health Bar Settings") ?? 0); // :24
	svc.setVar?.("Health Bar Settings", hbs ^ (1 << btnID)); // :25
	const portrait = btn.window?.getControl?.(btnID) ?? null; // :26
	if (!portrait) {
		Log(LogLevel.WARNING, "pst/PortraitWindow", "PortraitButtonHPOnPress: no slot {}", btnID);
		return;
	}
	updatePortraitButton(svc, portrait);
}

/** SetupButtonBorders (PortraitWindow.py:29–33) — the green selection ring (border 0) and the
 * yellow inner ring (border 1), each inset from the button's own frame. */
export function setupButtonBorders(button) {
	if (!button) return;
	// SetBorder(index, color, enabled, filled, rect) — upstream's two `0`s are False/False.
	button.setBorder(0, GREEN, false, false, button.getInsetFrame(1, 1, 2, 2)); // :32
	button.setBorder(1, YELLOW, false, false, button.getInsetFrame(3, 3, 4, 4)); // :33
}

/**
 * OpenPortraitWindow (PortraitWindow.py:35–67) — GUIWORLD:1 at `pos`, the Rest button, then for
 * each of the six slots: its seven actions, a placeholder BAM, the per-PC digit hotkey, the
 * animation-end re-arm and the two borders, plus one FILLBAR HP bar.
 * @param {object} svc the GUI-script facade
 * @param {number} [pos] the window position bits
 * @returns {object|null} the window
 */
export function openPortraitWindow(svc, pos = WindowPosition.Right | WindowPosition.Vmid) {
	const window = svc.loadWindow?.(1, "GUIWORLD", pos) ?? null; // :36
	if (!window) {
		Log(LogLevel.ERROR, "pst/PortraitWindow", "OpenPortraitWindow: GUIWORLD:1 did not load");
		return null;
	}
	viewAddAlias(window, "PORTWIN", 0); // :37 AddAlias("PORTWIN")
	// :38 — one flag word: Borderless (Window.h:59) and IgnoreEvents (View.h:64).
	window.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR);

	// :41–43 — Rest, at control 6.
	const rest = window.getControl(6);
	if (rest) {
		// :40 — SetTooltip (11942) is the binding, which resolves a strref; the view's own
		// setTooltip stores the digits (CHU-57).
		setViewTooltip(svc.gs, rest, 11942);
		rest.setAction(ControlAction.Click, () => restPress(svc));
	} else {
		Log(LogLevel.WARNING, "pst/PortraitWindow", "OpenPortraitWindow: no Rest button (control 6)");
	}

	// :45–64 — the slots and their HP bars.
	for (const button of getPortraitButtons(window)) {
		const pcID = Number(button.value); // :47
		button.setAction(ControlAction.RightClick, () => openInventoryWindowClick(button, svc)); // :49
		button.setAction(ControlAction.Click, () => portraitButtonOnPress(button, svc)); // :50
		// :51 SetAction(PortraitButtonOnShiftPress, IE_ACT_MOUSE_PRESS, GEM_MB_ACTION, GEM_MOD_CTRL, 1)
		// — a ctrl-click. ControlAction.ControlClick *is* that triple (Control.js's action codes).
		button.setAction(ControlAction.ControlClick, () => portraitButtonOnShiftPress(button, svc));
		button.setAction(ControlAction.DragDropSource, () => buttonDragSourceHandler(button)); // :52
		button.setAction(ControlAction.DragDropDest, () => buttonDragDestHandler(button, svc)); // :53
		button.setAction(ControlAction.HoverBegin, () => gameControlLocateActor(svc.gs, pcID)); // :54
		button.setAction(ControlAction.HoverEnd, () => gameControlLocateActor(svc.gs, -1)); // :55
		setBAM(svc.gs, button, "PPPANN", 0, 0, -1); // :56 the still — a dummy, never visible
		button.setHotKey(0x30 + pcID, 0, true); // :57 chr(ord('0') + pcID), global
		button.setAction(ControlAction.EndReached, () => updateButtonAnimation(svc, button)); // :58
		setupButtonBorders(button); // :59

		const hpBar = window.getControl(5 + pcID); // :61
		if (!hpBar) {
			Log(LogLevel.WARNING, "pst/PortraitWindow", "OpenPortraitWindow: no HP bar for pc {}", pcID);
			continue;
		}
		hpBar.setFlags(ButtonFlags.PICTURE, BitOp.SET); // :62
		setBAM(svc.gs, hpBar, "FILLBAR", 0, 0, -1); // :63
		hpBar.setAction(ControlAction.Click, () => portraitButtonHPOnPress(svc, hpBar)); // :64
	}

	updatePortraitWindow(svc);
	return window;
}

/**
 * UpdatePortraitWindow (PortraitWindow.py:69–86) — repaint every slot, then its selection ring:
 * with a selection-change handler installed the ring follows the *single* selected PC (:81–82),
 * otherwise each PC's own selected flag (:83–84).
 * @param {object} svc the GUI-script facade
 */
export function updatePortraitWindow(svc) {
	const window = getScriptingView("PORTWIN") ?? svc.getView?.("PORTWIN") ?? null; // :72
	if (!window) {
		Log(LogLevel.WARNING, "pst/PortraitWindow", "UpdatePortraitWindow: no PORTWIN");
		return;
	}
	const pc = svc.gameGetSelectedPCSingle?.() ?? null; // :74
	for (const button of getPortraitButtons(window)) {
		const pcID = Number(button.value); // :78
		updatePortraitButton(svc, button);
		const selected = getSelectionChangeHandler()
			? (pc?.InParty ?? 0) === pcID // :82 — GameGetSelectedPCSingle is the slot; the seam hands the actor (CHU-57)
			: Boolean(svc.gameIsPCSelected?.(pcID)); // :84
		button.enableBorder(0, selected);
	}
}

/**
 * UpdateButtonAnimation (PortraitWindow.py:88–130) — the cycle follows the character's state, most
 * severe first. Cycles 0/2/4 are the *still* portraits (alive/poisoned/hurt), 1/3/5 their animated
 * partners, and 6–9 (panic/petrified/helpless/dead) are single non-animated cycles.
 * @param {object} svc the GUI-script facade
 * @param {object} button the portrait slot
 */
export function updateButtonAnimation(svc, button) {
	if (!button) return;
	const pcID = Number(button.controlId) + 1; // :92

	const state = Number(svc.GetPlayerStat(pcID, IE.IE_STATE_ID) ?? 0); // :94
	const hp = Number(svc.GetPlayerStat(pcID, IE.IE_HITPOINTS) ?? 0); // :95
	const hpMax = Number(svc.GetPlayerStat(pcID, IE.IE_MAXHITPOINTS) ?? 0); // :96

	let cycle;
	if (state & IE.STATE_DEAD)
		cycle = 9; // :98–99
	else if (state & IE.STATE_HELPLESS)
		cycle = 8; // :100–101
	else if (state & IE.STATE_PETRIFIED)
		cycle = 7; // :102–103
	else if (state & IE.STATE_PANIC)
		cycle = 6; // :104–105
	else if (state & IE.STATE_POISONED)
		cycle = 2; // :106–107 (2 and 3)
	else if (hp < hpMax / 2)
		cycle = 4; // :108–109 (4 and 5)
	else cycle = 0; // :110–111 (0 and 1)

	const portrait = getPlayerPortrait(svc.gs, pcID, 0); // :113
	const pic = portrait?.ResRef ?? null; // :114
	if (!pic) {
		// Upstream throws here; the port names the miss and leaves the slot as it is.
		Log(
			LogLevel.WARNING,
			"pst/PortraitWindow",
			"UpdateButtonAnimation: pc {} has no portrait",
			pcID,
		);
		return;
	}

	if (cycle < 6) {
		// :116–126 — the still, then (on its end) the random choice of the animated partner.
		const phase2 = (btn) => {
			// :118 random.randint(0, 29) == 0 → one chance in thirty shows the animated cycle.
			const roll = Number(svc.roll?.(1, 30, 0) ?? 1) - 1;
			const switched = roll === 0 ? 1 : 0;
			setAnimation(svc.gs, btn ?? button, pic, cycle + switched, PLAY_ONCE); // :119
			(btn ?? button).setAction(ControlAction.EndReached, () => updateButtonAnimation(svc, button)); // :120
		};
		// :124 duration = 500 + 500 * random.randint(0, 19) — twenty steps, 500 ms … 10000 ms.
		const duration = 500 + 500 * (Number(svc.roll?.(1, 20, 0) ?? 1) - 1);
		const sprite = getSprite(svc.gs, pic, -1, cycle, 0); // :125 the one still frame
		if (!sprite) {
			Log(LogLevel.WARNING, "pst/PortraitWindow", "UpdateButtonAnimation: {} cycle {}", pic, cycle);
			return;
		}
		// The *list* form: one sprite whose frame time is `duration` (GUIScript.cpp:3610–3619).
		setAnimation(svc.gs, button, [sprite], duration, PLAY_ONCE); // :125
		button.setAction(ControlAction.EndReached, phase2); // :126
	} else {
		// :127–129 — the state cycles are not animated: play once and break the chain.
		setAnimation(svc.gs, button, pic, cycle, PLAY_ONCE);
		button.setAction(ControlAction.EndReached, null);
	}
}

/**
 * UpdatePortraitButton (PortraitWindow.py:132–171) — an empty slot is hidden outright (animation
 * and bar included); a filled one shows the HP bar: red→green by ratio and the clipped FILLBAR
 * picture when that slot's `Health Bar Settings` bit is set, the "hp / max" text when it is not.
 * @param {object} svc the GUI-script facade
 * @param {object} button the portrait slot
 */
export function updatePortraitButton(svc, button) {
	if (!button) return;
	const pcID = Number(button.controlId) + 1; // :133
	const portrait = getPlayerPortrait(svc.gs, pcID, 0); // :134
	if (!portrait) {
		// :135–140 — the slot is empty.
		button.setVisible(false);
		button.setAnimation(null);
		const emptyBar = button.window?.getControl?.(6 + Number(button.controlId)) ?? null; // :138
		emptyBar?.setVisible(false); // :139
		return;
	}

	button.setVisible(true); // :142

	const hp = Number(svc.GetPlayerStat(pcID, IE.IE_HITPOINTS) ?? 0); // :144
	const hpMax = Number(svc.GetPlayerStat(pcID, IE.IE_MAXHITPOINTS) ?? 0); // :145

	// :147–151 — no maximum (or the "?" a detached actor answers upstream) is an empty bar.
	let ratio = 0.0;
	if (hpMax >= 1) {
		ratio = hp / hpMax;
		if (ratio > 1.0) ratio = 1.0;
	}

	const r = Math.trunc(255 * (1.0 - ratio)); // :153
	const g = Math.trunc(255 * ratio); // :154

	const hpBar = button.window?.getControl?.(6 + Number(button.controlId)) ?? null; // :156
	if (!hpBar) {
		Log(LogLevel.WARNING, "pst/PortraitWindow", "UpdatePortraitButton: no HP bar for pc {}", pcID);
		updateButtonAnimation(svc, button); // :170 still repaints the portrait
		return;
	}
	hpBar.setVisible(true); // :157
	controlSetColor(svc.gs, hpBar, colorFromPy({ r: r, g: g, b: 0 })); // :158 SetColor({r, g, b})
	hpBar.setPictureClipping(ratio); // :159

	if (Number(svc.getVar?.("Health Bar Settings") ?? 0) & (1 << Number(button.controlId))) {
		hpBar.setFlags(ButtonFlags.PICTURE, BitOp.OR); // :162
		hpBar.setText(""); // :163
	} else {
		hpBar.setFlags(ButtonFlags.PICTURE, BitOp.NAND); // :165
		hpBar.setText(`${hp} / ${hpMax}`); // :166 `"{} / {}"`.format(hp, hp_max)
	}

	updateButtonAnimation(svc, button); // :170
}

/** The module's public names as the Python module spells them (the dispatcher resolves by name). */
export const GetPortraitButtons = getPortraitButtons;
export const PortraitButtonHPOnPress = portraitButtonHPOnPress;
export const SetupButtonBorders = setupButtonBorders;
export const OpenPortraitWindow = openPortraitWindow;
export const UpdatePortraitWindow = updatePortraitWindow;
export const UpdateButtonAnimation = updateButtonAnimation;
export const UpdatePortraitButton = updatePortraitButton;
