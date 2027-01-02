// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: the Assign Keys page (Gameplay options, GUIOPT button 51).
//
// Port deviation (owner directive, rule 25; ASSIGNKEYS-1): upstream's OpenHotkeyOptionsWindow
// (GUIOPT.py:528–531) only prints a TODO, so the button did nothing. The game data still holds
// the page: GKEYMAP.MOS is its 864x710 picture (names on the left, keys on the right, six tabs
// down the side, a help box) and dialog.tlk its texts — 77522 "Assign Keys", 80749 "Click the
// gem to adjust the key binding", 80750 "Press a key (Esc to cancel)", 80751 "has been
// unassigned". No CHU window uses the picture, so the page borrows the autopause window (the
// same size and the same Done, Cancel and help controls), as GUIOPTExtra.py:92–119 does.
//
// The rows are keymap.2da's own (unhardcoded/shared/keymap.2da); what a key runs is still
// KeyMap's business. Hard_Pause is left out: upstream names a function for it but has none.
// Changes are kept with the other settings (KeyMap.js, `keySetting`).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { EventType, GEM_KEY } from "../core/GUI/EventMgr.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { WindowAction, WindowFlags } from "../core/GUI/Window.js";
import { textRef } from "../games/index.js";
import {
	refreshKeymapHotKeys,
	setSprites,
	viewSetBackground,
} from "../plugins/GUIScript/GUIScript.js";
import { showHint } from "./Descriptions.js";
import { createButton, deleteControl } from "./GUIClasses.js";
import { showOptionsDialog } from "./GUIOPTControls.js";

/** The tabs, at most six rows of sockets and twelve keys each (the room GKEYMAP has). */
export const KEY_TABS = Object.freeze([
	[
		"Return_To_Game",
		"Map",
		"Journal",
		"Inventory",
		"Character_Record",
		"Wizard_Spells",
		"Priest_Spells",
		"Options",
	],
	[
		"Quick_Save",
		"Quick_Load",
		"Rest",
		"Toggle_AI",
		"Toggle_Always_Run",
		"Center_Character",
		"Location",
		"Hide_Interface",
		"Left_Interface",
		"Right_Interface",
	],
	[
		"Guard_/_Protect",
		"Dialog",
		"Group_Attack",
		"Group_Stop",
		"Cast_Spell",
		"Use_Item",
		"Special_Abilities",
		"Turn_Undead",
		"Battle_Song",
		"Thieving",
		"Stealth",
		"Trap_Detection",
	],
	[
		"Equip_Melee_Weapon",
		"Equip_Range_Weapon",
		"Weapon_Slot_1",
		"Weapon_Slot_2",
		"Weapon_Slot_3",
		"Weapon_Slot_4",
		"Spell_Slot_1",
		"Spell_Slot_2",
		"Spell_Slot_3",
		"Item_Slot_1",
		"Item_Slot_2",
		"Item_Slot_3",
	],
]);
const TAB_NAMES = ["I", "II", "III", "IV"];
/** The side sockets of GKEYMAP.MOS: top and height. */
const TAB_SOCKETS = [
	[96, 56],
	[163, 57],
	[232, 58],
	[303, 60],
];
const OPEN_TAB = new Color(255, 200, 60, 255);
const CLOSED_TAB = new Color(170, 170, 170, 255);
const ROWS = 12;
const ROW_H = 34;
const ROW_TOP = 94;

/** GUIOPT window 10's controls the page keeps: title, Done, Cancel, help and its scrollbar. */
const KEEP = new Set([0x0fffffff, 11, 14, 15, 16]);
const TITLE = 0x0fffffff;
const HELP = 15;
const NAME_ID = 100;
const GEM_ID = 200;
const KEY_ID = 300;
const TAB_ID = 400;

const label = (row) => row.replaceAll("_", " ");
export const keyText = (code, none = "-") =>
	code ? String.fromCharCode(code).toUpperCase() : none;

/**
 * Whether a key can be bound. The view takes digits, '-' and '=' before it asks the keymap
 * (GameControl.cpp:766–804), and KeyMap.cpp:30 reserves the function keys, Tab and Space.
 */
export function isBindableKey(code) {
	if (code <= 0x20 || code >= 0x7f) return false;
	return !(code >= 0x30 && code <= 0x39) && code !== 0x2d && code !== 0x3d;
}

/**
 * Open the page. Done hands every changed row to `svc.bindKeys` and saves the settings; Cancel
 * and Escape leave the keys as they were.
 * @returns {object|null} the window
 */
export function openKeyOptions(svc) {
	if (!svc.hasResource?.("GKEYMAP", SClassID.IE_MOS_CLASS_ID)) {
		// Classic BG2 has the button but not the picture; there it stays upstream's TODO. IWD2 has iwd2/GUIKEYS.js.
		Log(LogLevel.WARNING, "GUIOPT", "Assign Keys: this game has no GKEYMAP picture");
		return null;
	}
	const keyMap = svc.gs?.keyMap;
	if (!keyMap || typeof svc.bindKeys !== "function") {
		Log(LogLevel.ERROR, "GUIOPT", "Assign Keys: the key map is not available");
		return null;
	}
	const window = svc.loadWindow(10, "GUIOPT");
	if (!window) {
		Log(LogLevel.ERROR, "GUIOPT", "Assign Keys: GUIOPT window 10 is not available");
		return null;
	}
	const manager = window.manager;
	const events = manager?.events;
	viewAddAlias(window, "SUB_WIN", 1, true);
	window.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewSetBackground(window, "GKEYMAP", svc.gs);
	for (const control of [...window.controls])
		if (!KEEP.has(control.controlId)) deleteControl(window, control, "GUIOPT");
	window.getControl(TITLE)?.setText(svc.getString(textRef(svc, 77522)));
	const help = window.getControl(HELP);
	help?.setFrame(new Region(115, 524, 612, 88)); // GKEYMAP's box is lower than the borrowed page's
	window.getControl(16)?.setFrame(new Region(734, 524, 16, 88));
	const hint = svc.getString(textRef(svc, 80749)).trim();
	const say = (text) => showHint(help, text, svc);
	say(hint);

	const codes = new Map(); // row -> key code, as the page shows it
	for (const row of KEY_TABS.flat()) codes.set(row, keyMap.lookupFunction(row)?.key ?? 0);
	const changed = new Map();
	let tab = 0;

	const rows = Array.from({ length: ROWS }, (_, index) => {
		const y = ROW_TOP + index * ROW_H;
		const name = createButton(window, NAME_ID + index, 112, y, 312, 32, svc);
		name.setFlags(ButtonFlags.ALIGN_LEFT, BitOp.OR);
		const gem = createButton(window, GEM_ID + index, 452, y, 32, 32, svc);
		setSprites(svc.gs, gem, "ROUNDBUT", 0, 0, 1, 2, 3);
		const key = createButton(window, KEY_ID + index, 500, y, 230, 32, svc);
		key.setFlags(ButtonFlags.ALIGN_LEFT, BitOp.OR);
		// a button is in small capitals unless it is all in large ones (PLAINLABEL-1)
		for (const text of [name, key]) text.setFont?.(svc.getFont?.("LABEL") ?? text.font);
		return { name, gem, key };
	});
	const rowName = (index) => KEY_TABS[tab][index];
	const tabs = [];
	const showRows = () => {
		for (const [index, button] of tabs.entries())
			button.setTextColor(index === tab ? OPEN_TAB : CLOSED_TAB);
		for (const [index, { name, gem, key }] of rows.entries()) {
			const row = rowName(index);
			for (const control of [name, gem, key]) control.setVisible(Boolean(row));
			if (!row) continue;
			name.setText(label(row));
			key.setText(keyText(codes.get(row)));
			gem.setState(ButtonState.UNPRESSED);
		}
	};
	const stopListening = () => {
		if (events) events.keyCapture = null;
	};
	const assign = (row, code) => {
		const former = [...codes].find(([other, held]) => held === code && other !== row)?.[0];
		if (former) {
			codes.set(former, 0);
			changed.set(former, 0);
		}
		codes.set(row, code);
		changed.set(row, code);
		say(former ? `${label(former)} ${svc.getString(textRef(svc, 80751)).trim()}` : hint);
	};
	const listen = (index) => {
		const row = rowName(index);
		if (!events) {
			Log(LogLevel.ERROR, "GUIOPT", "Assign Keys: no event manager to read a key from");
			return;
		}
		showRows(); // an earlier row may still be waiting
		rows[index].key.setText("...");
		rows[index].gem.setState(ButtonState.SELECTED); // lit until the key comes
		say(`${label(row)}: ${svc.getString(textRef(svc, 80750)).trim()}`);
		events.keyCapture = (event) => {
			if (event.type !== EventType.KeyDown) return true;
			const code = event.keycode;
			if (code === GEM_KEY.ESCAPE) say(hint);
			else if (!isBindableKey(code)) {
				Log(LogLevel.MESSAGE, "GUIOPT", "Assign Keys: key 0x{} cannot be bound", code.toString(16));
				return true; // keep waiting for one that can
			} else assign(row, code);
			stopListening();
			showRows();
			return true;
		};
	};
	for (const [index, { gem }] of rows.entries())
		gem.setAction(ControlAction.Click, () => listen(index));
	for (const [index, text] of TAB_NAMES.entries()) {
		const [y, h] = TAB_SOCKETS[index];
		const button = createButton(window, TAB_ID + index, 764, y, 62, h, svc);
		tabs.push(button);
		button.setText(text);
		button.setAction(ControlAction.Click, () => {
			tab = index;
			stopListening();
			say(hint);
			showRows();
		});
	}
	showRows();
	window.setEventHandler(WindowAction.Closed, stopListening);
	showOptionsDialog(window, svc, {
		done: 11,
		cancel: 14,
		help: null,
		onClose: () => {
			if (!changed.size) return;
			svc.bindKeys(changed);
			for (const open of manager.windows) refreshKeymapHotKeys(svc.gs, open);
			svc.saveConfig?.();
		},
		onCancel: () => {},
	});
	return window;
}
