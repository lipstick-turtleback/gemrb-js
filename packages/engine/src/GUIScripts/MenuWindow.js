// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/MenuWindow.py — the left gameplay pane (menu sidebar).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { ColorRed } from "@gemrb-js/formats/core/RGBAColor.js";
import { Button, ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ModalShadow, WindowPosition } from "../core/GUI/Window.js";
import { corrects, textRef } from "../games/index.js";
import { setKeymapHotKey, setSprites, setViewTooltip } from "../plugins/GUIScript/GUIScript.js";
import { createClockButton, makeDialRefresher } from "./Clock.js";
import { isIWD2, isPST } from "./GameCheck.js";
import { cantUseSpellbookWindow, selectAllOnPress } from "./GUICommon.js";
import { closeTopWindow } from "./GUICommonWindows.js";
import { toggleHelpWindow } from "./GUIHELP.js";

// Game.h:68 GS_PARTYAI — the party-AI game flag (the port maps GS_* onto the
// game control-status bits, PortraitWindow.js:11).
const GS_PARTY_AI = 1;
// GUIDefines.py:188–189 SF_CENTERONACTOR / SF_ALWAYSCENTER (GameControlDefs.h:27–33
// ScreenFlags bit indices; GameControlSetScreenFlags takes the index).
const SF_CENTERONACTOR = 0;
const SF_ALWAYSCENTER = 1;

/** AITip (MenuWindow.py:28–30). */
const AITip = { Deactivate: 15918, Enable: 15917 };
const AITipPST = { Deactivate: 41631, Enable: 41646 };

/**
 * The per-game control-index and StrRef tables (MenuWindow.py:31–61). The engine
 * is game neutral: GameCheck.IsPST / IsIWD2 select the rows upstream switches on.
 */
export function optionTables(svc) {
	// GameCheck (GameCheck.py) selects the rows; the port never reads a raw svc
	// boolean, so an engine-side dispatch (RunFunction) with only `gameType`
	// works exactly like the host-bound one (r1632/w9-UI-2).
	const pst = isPST(svc);
	const iwd2 = isIWD2(svc);
	const mage = iwd2 ? "Spellbook" : pst ? "Mage_Spells" : "Wizard_Spells";
	const stats = iwd2 ? "Character_Record" : pst ? "Character_Stats" : "Character_Record";
	if (pst) {
		return {
			mage,
			stats,
			tip: {
				Inventory: 41601,
				Map: 41625,
				[mage]: 41624,
				Priest_Spells: 4709,
				[stats]: 4707,
				Journal: 41623,
				Options: 41626,
				Rest: 41628,
				Follow: 41647,
				Expand: 41660,
				Toggle_AI: 1,
				Return_To_Game: 1,
				Party: 1,
			},
			control: {
				Inventory: 1,
				Map: 2,
				[mage]: 3,
				Priest_Spells: 7,
				[stats]: 5,
				Journal: 6,
				Options: 8,
				Rest: 9,
				Follow: 0,
				Expand: 10,
				Toggle_AI: 4,
				Return_To_Game: 0,
				Party: 8,
				Time: 9, // not in pst
			},
			ai: AITipPST,
		};
	}
	if (iwd2) {
		return {
			mage,
			stats,
			tip: {
				Inventory: 16307,
				Map: 16310,
				[mage]: 16309,
				[stats]: 16306,
				Journal: 16308,
				Options: 16311,
				Rest: 11942,
				Follow: 41647,
				Expand: 41660,
				Toggle_AI: 1,
				Return_To_Game: 16313,
				Party: 16312,
				SelectAll: 10485,
			},
			control: {
				Inventory: 5,
				Map: 7,
				[stats]: 8,
				Journal: 6,
				Options: 9,
				Rest: 12,
				Follow: 0,
				Expand: 10,
				Toggle_AI: 14,
				Return_To_Game: 0,
				Party: 13,
				Time: 10, // not in pst
				[mage]: 4,
				SelectAll: 11,
			},
			ai: AITip,
		};
	}
	// Baldur's Gate, Icewind Dale (MenuWindow.py:52–61).
	return {
		mage,
		stats,
		tip: {
			Inventory: 16307,
			Map: 16310,
			[mage]: 16309,
			Priest_Spells: 14930,
			[stats]: 16306,
			Journal: 16308,
			Options: 16311,
			Rest: 11942,
			Follow: 41647,
			Expand: 41660,
			Toggle_AI: 1,
			Return_To_Game: 16313,
			Party: 16312,
		},
		control: {
			Inventory: 3,
			Map: 1,
			[mage]: 5,
			Priest_Spells: 6,
			[stats]: 4,
			Journal: 2,
			Options: 7,
			Rest: 9,
			Follow: 0,
			Expand: 10,
			Toggle_AI: 6,
			Return_To_Game: 0,
			Party: 8,
			Time: 9, // not in pst
		},
		ai: AITip,
	};
}

/** GUIClasses.py:175–177 CreateButton — a runtime Button subview (the CHU has no
 * control with this id); frame from (x, y, w, h). */
export function createButton(win, id, x, y, w, h) {
	const button = new Button(new Region(x, y, w, h));
	button.controlId = id;
	win.addSubview(button);
	return button;
}

/** InitOptionButton (MenuWindow.py:65–79) — tooltip, keymap hotkey and the
 * OPT_BTN var association. SetHotKey(name, True) repoints OnPress at the keymap
 * function (GUIScript.cpp:2987–2997), so the click and the hotkey share one
 * handler exactly like upstream. */
export function initOptionButton(win, index, svc, hotKey = true) {
	const table = optionTables(svc);
	const button = win.getControl(table.control[index]);
	if (!button) {
		// MenuWindow.py:67–69 prints and returns.
		Log(LogLevel.WARNING, "MenuWindow", "InitOptionButton cannot find the button: {}", index);
		return null;
	}
	setViewTooltip(svc.gs, button, table.tip[index]);
	if (hotKey) setKeymapHotKey(svc.gs, button, index, true);
	// MenuWindow.py:77 Button.SetVarAssoc("OPT_BTN", OptionControl[Index]).
	button.bindDictVariable("OPT_BTN", table.control[index]);
	return button;
}

/** RestPress (MenuWindow.py:307–313): close the top window and run party
 * pre-rest scripts. Schedule normal rest only when no script handled it. */
export function restPress(svc) {
	closeTopWindow(svc); // GUICommonWindows.CloseTopWindow (:130–136)
	if (!svc.RunRestScripts?.()) {
		// MenuWindow.py:311–313 SetTimedEvent(RealRestPress, 2).
		svc.setTimedEvent?.(() => realRestPress(svc), 2);
	}
}

/** RealRestPress (MenuWindow.py:315–333): RestParty(15, dream, 1); a refusal
 * message goes to the message window (DisplayString, ColorRed). */
export function realRestPress(svc) {
	// BG2/EE: dream = 0 (area rest movies), hp check = 1.
	const bg2 = svc.isBG2OrEE ?? true;
	// MenuWindow.py:319 — GemRB.RestParty(15, dream, 1), positional.
	const info = svc.RestParty?.(15, bg2 ? 0 : 2, 1);
	if (!info?.Error) return;
	if (svc.isPST) {
		// MenuWindow.py:321–329 — PST opens window 25 of the window pack with the error
		// text. r1708: this called an `openRestError` seam nothing supplies.
		const win = svc.loadWindow?.(
			25,
			svc.getWindowPack?.() ?? "",
			WindowPosition.Bottom | WindowPosition.Hmid,
		);
		if (!win) {
			Log(LogLevel.ERROR, "MenuWindow", "RealRestPress: PST rest-error window 25 is unavailable");
			return;
		}
		win.getControl(0xfffffff)?.setText(info.ErrorMsg); // -1 in the CHU
		const button = win.getControl(1);
		button?.setText(svc.getString?.(1403) ?? "");
		button?.setAction(ControlAction.Click, () => win.close());
		win.displayModal(ModalShadow.Gray);
	} else {
		// MenuWindow.py:331 DisplayString(info["ErrorMsg"], ColorRed).
		svc.displayString?.(info.ErrorMsg, ColorRed);
	}
}

/** OnLockViewPress (MenuWindow.py:256–275) — PST's follow button. */
export function onLockViewPress(svc) {
	const win = svc.getView?.("OPTWIN");
	const button = win?.getControl(0);
	svc.gameControlSetScreenFlags?.(SF_CENTERONACTOR, BitOp.XOR);
	svc.gameControlSetScreenFlags?.(SF_ALWAYSCENTER, BitOp.XOR);
	// MenuWindow.py:275 OnLockViewPress.counter = 1 — the module counter starts at 1.
	onLockViewPress.counter = onLockViewPress.counter ?? 1;
	if (onLockViewPress.counter % 2) {
		setViewTooltip(svc.gs, button, 41648);
		button?.setState(ButtonState.SELECTED); // "dont ask"
	} else {
		setViewTooltip(svc.gs, button, 41647);
		// MenuWindow.py:270 — SetState(IE_GUI_BUTTON_NORMAL); 0x4 is the LOCKED state
		button?.setState(ButtonState.LOCKED);
	}
	onLockViewPress.counter += 1;
}

/** AIPress (MenuWindow.py:277–305) — toggles party AI (toggle=1) or refreshes
 * the button (toggle=0). BG2 binds it on the portrait pane (control 6). */
export function aiPress(toggle, svc) {
	const table = optionTables(svc);
	const win = svc.getView?.(isPST(svc) || isIWD2(svc) ? "OPTWIN" : "PORTWIN");
	const button = win?.getControl(table.control.Toggle_AI);
	if (toggle) svc.setGUIFlags?.(GS_PARTY_AI, BitOp.XOR); // GameSetScreenFlags (GS_PARTYAI)
	const ai = (svc.getGUIFlags?.() ?? 0) & GS_PARTY_AI; // GetGUIFlags
	if (ai) {
		svc.setVar?.("AI", 0);
		setViewTooltip(svc.gs, button, table.ai.Deactivate);
		button?.setState(ButtonState.SELECTED);
	} else {
		svc.setVar?.("AI", GS_PARTY_AI);
		setViewTooltip(svc.gs, button, table.ai.Enable);
		button?.setState(ButtonState.UNPRESSED);
	}
	if (isPST(svc)) svc.SetGlobal?.("partyScriptsActive", "GLOBALS", ai);
	// MenuWindow.py:304 Button.SetVarAssoc("AI", GS_PARTYAI) — forces a redraw
	// when a hotkey triggered the toggle.
	button?.bindDictVariable("AI", GS_PARTY_AI);
	return ai;
}

/** UpdateMenuWindowControls (MenuWindow.py:232–254) — PST's shaded spellbook
 * states; a no-op for every other game (the function returns first upstream). */
export function updateMenuWindowControls(svc) {
	if (!svc.isPST) return;
	const win = svc.getView?.("OPTWIN");
	const table = optionTables(svc);
	// MenuWindow.py:237 — GameGetFirstSelectedPC, not the single-selection helper
	const pc = svc.gs?.getGame?.()?.getFirstSelectedPC(false) ?? null;
	const mage = win?.getControl(table.control[table.mage]);
	const priest = win?.getControl(table.control.Priest_Spells);
	const shade = (button, cant) => {
		if (!button) return;
		button.setState(cant ? ButtonState.FAKEDISABLED : ButtonState.UNPRESSED);
		button.setFlags(ButtonFlags.SHADE_BASE, cant ? BitOp.OR : BitOp.NAND);
	};
	// MenuWindow.py:240,248 — GUICommon.CantUseSpellbookWindow. r1708: this called a
	// `svc.cantUseSpellbook` seam nothing supplies, so the buttons were never shaded.
	if (!pc) {
		Log(LogLevel.WARNING, "MenuWindow", "UpdateMenuButtons: no selected PC to gate the spellbooks");
		return;
	}
	shade(mage, cantUseSpellbookWindow(pc, svc));
	shade(priest, cantUseSpellbookWindow(pc, svc, true));
}

/**
 * SetupMenuWindowControls (MenuWindow.py:81–229) — binds the authored menu
 * controls. The options buttons get their tooltips + keymap hotkeys from
 * InitOptionButton (the keymap function doubles as their OnPress); the special
 * buttons (Escape, Party, AI, Follow, Select All, rest, clock) are wired here.
 * DEVIATION: window-opening keymap functions run through the host's
 * guiHooks.runGUIFunction seam until those windows are engine-drawn.
 */
/**
 * SetupMenuWindowControls (MenuWindow.py:81–…) — `gears` is upstream's `Gears`
 * _parameter_ (the pause/clock block and the rest button's position); the port had
 * flattened it onto the facade as `svc.gears`, so every call site got the `?? true`
 * fallback instead of its own argument (PST, which passes nothing, grew the clock it
 * must not have) — r2099.
 * @param {boolean} [gears] upstream's `Gears`; only the two MessageWindow call sites pass it
 */
export function setupMenuWindowControls(win, svc, gears = false) {
	const table = optionTables(svc);
	const bg1 = Boolean(svc.isBG1);
	const iwd1 = Boolean(svc.isIWD1);
	const bg2 = svc.isBG2OrEE ?? true;
	const iwd2 = Boolean(svc.isIWD2);
	const pst = Boolean(svc.isPST);

	// MenuWindow.py:92–94 — the Escape button closes the top window.
	const esc = createButton(win, 99, 0, 0, 0, 0);
	esc.setAction(ControlAction.Click, () => closeTopWindow(svc));
	esc.makeEscape(); // MakeEscape (GUIClasses.py:349–350)

	if (iwd2) {
		// IWD2 has one spellbook to rule them all (MenuWindow.py:96–106).
		initOptionButton(win, table.mage, svc);
		const ai = initOptionButton(win, "Toggle_AI", svc);
		ai?.setAction(ControlAction.Click, () => aiPress(1, svc));
		aiPress(0, svc); // initialises the state and tooltip
		const all = initOptionButton(win, "SelectAll", svc, false);
		// GUICommon.SelectAllOnPress (:92–94).
		all?.setAction(ControlAction.Click, () => selectAllOnPress(svc));
	} else if (pst) {
		// PST keeps these three on the options pane (MenuWindow.py:107–117).
		const follow = initOptionButton(win, "Follow", svc, false);
		follow?.setAction(ControlAction.Click, () => onLockViewPress(svc));
		const ai = initOptionButton(win, "Toggle_AI", svc);
		ai?.setAction(ControlAction.Click, () => aiPress(1, svc));
		aiPress(0, svc);
		initOptionButton(win, "Expand", svc, false);
	} else {
		// Return to Game (MenuWindow.py:118–127).
		const rtg = initOptionButton(win, "Return_To_Game", svc);
		if (bg1) setSprites(svc.gs, rtg, "GUILSOP", 0, 16, 17, 28, 16);
		else if (iwd1) setSprites(svc.gs, rtg, "GUILSOP", 0, 16, 17, 16, 16);
	}

	// Party management (MenuWindow.py:129–137) — distinct from PartyReform.
	if (!pst) {
		const party = win.getControl(table.control.Party);
		if (party) {
			party.setAction(ControlAction.Click, null); // TODO upstream: OpenPartyWindow
			if (bg1 || bg2) {
				party.setState(ButtonState.DISABLED);
				party.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			} else setViewTooltip(svc.gs, party, table.tip.Party);
		}
	}

	// Map, Journal, Inventory, Records, Mage, Priest, Options (MenuWindow.py:139–188).
	const map = initOptionButton(win, "Map", svc);
	if (bg1) setSprites(svc.gs, map, "GUILSOP", 0, 0, 1, 20, 0);
	else if (iwd1) setSprites(svc.gs, map, "GUILSOP", 0, 0, 1, 20, 20);
	const journal = initOptionButton(win, "Journal", svc);
	if (bg1) setSprites(svc.gs, journal, "GUILSOP", 0, 4, 5, 22, 4);
	else if (iwd1) setSprites(svc.gs, journal, "GUILSOP", 0, 4, 5, 22, 22);
	const inventory = initOptionButton(win, "Inventory", svc);
	if (bg1) setSprites(svc.gs, inventory, "GUILSOP", 0, 2, 3, 21, 2);
	else if (iwd1) setSprites(svc.gs, inventory, "GUILSOP", 0, 2, 3, 21, 21);
	const records = initOptionButton(win, table.stats, svc);
	if (bg1) setSprites(svc.gs, records, "GUILSOP", 0, 6, 7, 23, 6);
	else if (iwd1) setSprites(svc.gs, records, "GUILSOP", 0, 6, 7, 23, 23);
	if (!iwd2) {
		const mage = initOptionButton(win, table.mage, svc);
		if (bg1) setSprites(svc.gs, mage, "GUILSOP", 0, 8, 9, 24, 8);
		else if (iwd1) setSprites(svc.gs, mage, "GUILSOP", 0, 8, 9, 24, 24);
		const priest = initOptionButton(win, "Priest_Spells", svc);
		if (bg1) setSprites(svc.gs, priest, "GUILSOP", 0, 10, 11, 25, 10);
		else if (iwd1) setSprites(svc.gs, priest, "GUILSOP", 0, 10, 11, 25, 25);
	}
	const options = initOptionButton(win, "Options", svc);
	if (bg1) setSprites(svc.gs, options, "GUILSOP", 0, 12, 13, 26, 12);
	else if (iwd1) setSprites(svc.gs, options, "GUILSOP", 0, 12, 13, 26, 26);
	const optionsFrame = options?.frame;

	// The clock (MenuWindow.py:190–202) — the time button is the pause toggle.
	if (gears) {
		if (svc.hasHOW) {
			// HOW's clock is not in the authored position (MenuWindow.py:192–195).
			createButton(win, table.control.Time, 0, win.frame.h - 71, 64, 71);
		}
		createClockButton(win.getControl(table.control.Time), svc); // Clock.CreateClockButton
	}

	// BG1 has no rest button on the main window (MenuWindow.py:204–213): turn the
	// would-be multiplayer arbitration control (8) into the rest button.
	let rb = gears ? (iwd2 ? table.control.Rest : 11) : table.control.Rest;
	if (bg1) {
		const button = win.getControl(8);
		if (button) {
			setSprites(svc.gs, button, "GUIRSBUT", 0, 0, 1, 0, 0);
			button.setState(ButtonState.UNPRESSED); // SetStatus(IE_GUI_BUTTON_ENABLED)
			button.setFrameSize(new Size(55, 37));
			button.setFrameOrigin(new Point(4, 359)); // SetPos(4, 359)
			button.setFlags(ButtonFlags.PICTURE, BitOp.SET); // MenuWindow.py:208 — OP_SET, not OR (CHU-46)
			rb = 8;
		}
	}

	// Rest (MenuWindow.py:215–226).
	let rest = win.getControl(rb);
	if (rest) {
		setViewTooltip(svc.gs, rest, table.tip.Rest);
		rest.setAction(ControlAction.Click, () => restPress(svc));
	} else if (rb === 11 && bg2 && optionsFrame) {
		// The 15 gap came from the guiw8.chu that is the network button.
		const pos = optionsFrame.y + optionsFrame.h + 15;
		rest = createButton(win, rb, optionsFrame.x, pos, optionsFrame.w, optionsFrame.h);
		setSprites(svc.gs, rest, "GUIRSBUT", 0, 0, 1, 0, 0);
		setViewTooltip(svc.gs, rest, table.tip.Rest);
		rest.setAction(ControlAction.Click, () => restPress(svc));
	}

	if (corrects(svc, "LEFTPANEL-1")) bindEnhancedButtons(win, svc);

	updateMenuWindowControls(svc);
	return win;
}

/**
 * Port addition (LEFTPANEL-1): the two buttons only the Enhanced Edition's panel has, which
 * MenuWindow.py leaves without an action or a name. GUIHELP.CHU names the first icon, and the
 * manual describes both (Amn Survival Guide, page 47).
 */
function bindEnhancedButtons(win, svc) {
	const quickSave = win.getControl(12);
	if (quickSave) {
		setViewTooltip(svc.gs, quickSave, textRef(svc, 74261)); // "Quick Save"
		quickSave.setAction(ControlAction.Click, () => {
			closeTopWindow(svc); // as Rest does: the save's picture shows the game
			svc.gs.runKeymapFunction?.("GUISAVE", "QuickSavePressed", quickSave);
		});
	}
	const help = win.getControl(13);
	if (help) {
		setViewTooltip(svc.gs, help, textRef(svc, 74270)); // "Help"
		help.setAction(ControlAction.Click, () => toggleHelpWindow(svc, help));
	}
}

/**
 * The BG2 left-pane runtime: SetupMenuWindowControls plus the hour-face refresh
 * the host drives. The option button's pressed state belongs to the top-window
 * law (GUICommonWindows.CreateTopWinLoader/TopWindowClosed set OPTBTN and the
 * button states; SelectionChanged refreshes the rows), so nothing here polls it.
 */
export function bindMenuWindow(win, svc) {
	setupMenuWindowControls(win, svc, true); // MessageWindow.py:60 — Gears = 1
	const refreshDial = makeDialRefresher(svc);
	// Clock.UpdateClock runs when the game hour changes (Game.cpp:1448) and on
	// top-window open/close; the host repaint hook re-runs the dial check.
	function refresh() {
		return refreshDial();
	}
	return { refresh };
}
