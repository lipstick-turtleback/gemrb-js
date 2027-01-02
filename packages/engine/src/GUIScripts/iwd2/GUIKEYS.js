// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: the Keyboard page of Icewind Dale II (Options, button 13).
//
// Port deviation (owner directive, rule 25; KEYPAGE-1): upstream's OpenHotkeyOptionsWindow (GUIOPT.py:528–531) only
// prints a TODO. The game has the page as GUIKEYS.CHU: window 0 with three columns of twenty rows, each a label for
// the command and one for its key, and window 1, which asks before a key is taken from another command. The names of
// the commands and of their groups are texts of the game.
//
// Only commands the port runs are listed, so none of these rows is dead. What a key runs is KeyMap's business, and
// changed keys are kept as GUIOPTKeys.js keeps them.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { EventType, GEM_KEY } from "../../core/GUI/EventMgr.js";
import { viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction, WindowFlags } from "../../core/GUI/Window.js";
import { refreshKeymapHotKeys } from "../../plugins/GUIScript/GUIScript.js";
import { createButton, deleteControl } from "../GUIClasses.js";
import { optButton, showOptionsDialog } from "../GUIOPTControls.js";
import { isBindableKey, keyText } from "../GUIOPTKeys.js";

const ROWS = 20; // of each of the three columns
const NAME = 0x10000041;
const KEY = 0x10000005;
const HINT = 0x10000001;
const HOT_ID = 100;
const ARROWS = [0, 1]; // to other pages; there is one
const DEFAULT = 3;

/** The groups: place of the first row, text of the heading, then each command with the text of its name. */
export const KEY_GROUPS = Object.freeze([
	[
		0,
		33478, // Main
		[
			["Inventory", 16307],
			["Character_Record", 16306],
			["Journal", 16308],
			["Map", 33505],
			["Spellbook", 17384],
			["Options", 13696],
			["Return_To_Game", 16313],
		],
	],
	[
		9,
		33500, // Miscellaneous
		[
			["Location", 33506],
			["Quick_Save", 33507],
			["Quick_Load", 33508],
			["Hide_Interface", 32050],
			["Toggle_AI", 33509],
			["Rest", 11942],
		],
	],
	[
		ROWS,
		33501, // Actions
		[
			["Guard_/_Protect", 15925],
			["Battle_Song", 4918],
			["Cast_Spell", 4688],
			["Use_Item", 4978],
			["Thieving", 4971],
			["Stealth", 4968],
			["Trap_Detection", 4927],
			["Group_Stop", 15924],
			["Group_Attack", 4666],
			["Special_Abilities", 4954],
			["Equip_Melee_Weapon", 30289],
			["Equip_Range_Weapon", 30290],
		],
	],
	[
		2 * ROWS,
		40257, // Quick Buttons
		[
			["Weapon_Slot_1", 40258],
			["Weapon_Slot_2", 40259],
			["Weapon_Slot_3", 40260],
			["Weapon_Slot_4", 40261],
			["Spell_Slot_1", 40262],
			["Spell_Slot_2", 40263],
			["Spell_Slot_3", 40264],
			["Item_Slot_1", 40265],
			["Item_Slot_2", 40266],
			["Item_Slot_3", 40267],
		],
	],
]);

const PLAIN = new Color(210, 210, 210, 255);
const HEADING = new Color(255, 200, 60, 255);
const LIT = new Color(255, 240, 0, 255);
const CLEAR = new Color(0, 0, 0, 0);

/** The question before a key changes hands: GUIKEYS window 1, a text, 1 Yes and 2 No. */
function askToReassign(svc, key, operation, yes) {
	svc.SetToken("KEY", key);
	svc.SetToken("OPERATION", operation);
	const box = svc.loadWindow(1, "GUIKEYS");
	if (!box) {
		Log(LogLevel.ERROR, "GUIKEYS", "Keyboard: window 1 is not available, {} is reassigned", key);
		yes();
		return;
	}
	box.setFlags(WindowFlags.Borderless, BitOp.OR);
	box.getControl(0)?.setText(svc.getString(33480));
	const agree = optButton(box, svc, 1, 33481, () => {
		box.close();
		yes();
	});
	agree?.setHotKey(GEM_KEY.RETURN, 0, false);
	optButton(box, svc, 2, 33482, () => box.close())?.setHotKey(GEM_KEY.ESCAPE, 0, false);
	box.displayModal(ModalShadow.Gray);
}

/**
 * Open the page. A click on a row waits for its key; Delete and Backspace take the key away, Escape gives up. Done
 * binds and saves the changes, Cancel leaves the keys as they were.
 * @returns {object|null} the window
 */
export function openKeyboardPage(svc) {
	const keyMap = svc.gs?.keyMap;
	if (!keyMap || typeof svc.bindKeys !== "function") {
		Log(LogLevel.ERROR, "GUIKEYS", "Keyboard: the key map is not available");
		return null;
	}
	const window = svc.loadWindow(0, "GUIKEYS");
	if (!window) {
		Log(LogLevel.ERROR, "GUIKEYS", "Keyboard: GUIKEYS window 0 is not available");
		return null;
	}
	const manager = window.manager;
	const events = manager?.events;
	viewAddAlias(window, "SUB_WIN", 0);
	window.setFlags(WindowFlags.Borderless, BitOp.OR);
	for (const id of ARROWS) {
		const arrow = window.getControl(id);
		if (arrow) deleteControl(window, arrow, "GUIKEYS");
	}
	const say = (text) => window.getControl(HINT)?.setText(text);

	const rows = []; // { row, text, name, key }
	const codes = new Map(); // row -> key code, as the page shows it
	const changed = new Map();
	let waiting = null;
	const paint = (one, color) => {
		one.name?.setColors(color, CLEAR);
		one.key?.setColors(color, CLEAR);
	};
	const show = () => {
		for (const one of rows) {
			one.key?.setText(one === waiting ? "_" : keyText(codes.get(one.row), ""));
			paint(one, one === waiting ? LIT : PLAIN);
		}
		say(waiting ? "Press a key" : "Choose a command");
	};
	const stop = () => {
		waiting = null;
		if (events) events.keyCapture = null;
	};
	const assign = (row, code) => {
		for (const [other, held] of codes) {
			if (!code || held !== code || other === row) continue;
			codes.set(other, 0);
			changed.set(other, 0);
		}
		codes.set(row, code);
		changed.set(row, code);
		show();
	};
	const listen = (one) => {
		if (!events) {
			Log(LogLevel.ERROR, "GUIKEYS", "Keyboard: no event manager to read a key from");
			return;
		}
		waiting = one;
		show();
		events.keyCapture = (event) => {
			if (event.type !== EventType.KeyDown) return true;
			const code = event.keycode;
			const clears = code === GEM_KEY.DELETE || code === GEM_KEY.BACKSPACE;
			if (code !== GEM_KEY.ESCAPE && !clears && !isBindableKey(code)) {
				Log(LogLevel.MESSAGE, "GUIKEYS", "Keyboard: key 0x{} cannot be bound", code.toString(16));
				return true; // keep waiting for one that can
			}
			stop();
			show();
			if (clears) assign(one.row, 0);
			else if (code !== GEM_KEY.ESCAPE) {
				const holder = rows.find((other) => other !== one && codes.get(other.row) === code);
				if (holder) askToReassign(svc, keyText(code), holder.text, () => assign(one.row, code));
				else assign(one.row, code);
			}
			return true;
		};
	};

	for (const [first, heading, commands] of KEY_GROUPS) {
		const title = window.getControl(NAME + first);
		title?.setText(svc.getString(heading));
		title?.setColors(HEADING, CLEAR);
		for (const [index, [row, ref]] of commands.entries()) {
			const at = first + 1 + index;
			const one = {
				row,
				text: svc.getString(ref).trim(),
				name: window.getControl(NAME + at),
				key: window.getControl(KEY + at),
			};
			rows.push(one);
			codes.set(row, keyMap.lookupFunction(row)?.key ?? 0);
			if (!one.name || !one.key) {
				Log(LogLevel.ERROR, "GUIKEYS", "Keyboard: the labels of row {} are missing", at);
				continue;
			}
			one.name.setText(one.text);
			const { x, y, h } = one.name.frame;
			const right = one.key.frame.x + one.key.frame.w;
			const hot = createButton(window, HOT_ID + at, x, y, right - x, h, svc);
			hot.setAction(ControlAction.Click, () => listen(one));
			hot.setAction(ControlAction.HoverBegin, () => paint(one, LIT));
			hot.setAction(ControlAction.HoverEnd, () => paint(one, one === waiting ? LIT : PLAIN));
		}
	}
	optButton(window, svc, DEFAULT, 33479, () => {
		stop();
		for (const { row } of rows) assign(row, keyMap.defaultKey(row));
	});
	show();
	window.setEventHandler(WindowAction.Closed, stop);
	showOptionsDialog(window, svc, {
		done: 4,
		cancel: 5,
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
