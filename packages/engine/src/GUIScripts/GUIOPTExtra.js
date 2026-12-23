// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIOPTExtra.py — the GemRB-only option windows the main
// options window links to: the extras entry button GUIOPT.py:90–101 adds, the
// window it opens (Enhancements / Hidden options / Back), the GUIEnhancements
// toggles and the gem-<ini> key editor.
//
// The engine already honours every GUIEnhancements bit this window toggles
// (GUIDefines.py:323–331): grey looted containers and item/portrait snap in
// Map.js/GUICommonWindows.js, transfer auto-identify, bag contents, scroll marks
// and persistent identification in InventoryCommon.js, unfocus scroll stop in the
// video driver. Until this module landed none of them had a UI.
//
// Seams (`svc`), all GemRB bindings the port injects:
//   loadWindow(id, pack)   GetView(group, id)   getString(ref)   getControl ids
//   loadTable(name, silent) GetSystemVariable(id)
//   getConfigText()        the settings as SaveConfig would write them
//   getIniText(name)       the gem-<INIConfig> text, when there is no getConfigText
//   saveConfig()           Interface::SaveConfig (Interface.cpp:2384–2425)
//   setVar(name, value)    the GUI dictionary
//   getEnhancements()/setEnhancements(v)?  — not used: the checkboxes own the
//                          `GUIEnhancements` dictionary variable, as upstream.
//
// Deviations, recorded here and in docs/engine/decisions.md (r1460):
//  - Upstream reads the ini with Python's configparser; the port parses the text
//    with `parseIniSections` below, mirroring the four things the window relies
//    on (`inline_comment_prefixes=(';')`, `optionxform = str`, section order and
//    key order).
//  - `Button.MakeDefault`/`MakeEscape` have no engine counterpart yet, so the
//    port uses the established engine convention (`setFocused` for the default
//    control, the ESCAPE hotkey for the cancel control), as GUIOPT.js and
//    GUILOAD.js already do.
//  - `print` becomes `Log` (rule 12), so an unimplemented inimeta control type
//    names itself instead of vanishing.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { TextAreaFlags } from "../core/GUI/TextArea.js";
import { ModalShadow, WindowFlags } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Point, Region } from "../core/Region.js";
import { Color } from "../core/RGBAColor.js";
import { setSprites, viewSetBackground } from "../plugins/GUIScript/GUIScript.js";
import { isBG1, isBG2, isBG2EE, isIWD1, isIWD2, isPST } from "./GameCheck.js";
import {
	createButton,
	createTextArea,
	deleteControl,
	reparentSubview,
	setPos,
} from "./GUIClasses.js";
import { optBuddyLabel, optCheckbox, showOptionsDialog } from "./GUIOPTControls.js";
import { GUI_ENHANCEMENTS } from "./InventoryCommon.js";

/** GUIDefines.py:315,319 — the two system variables this window reads. */
export const SV_GAMEPATH = 3;
export const SV_INICONF = 6;

/** ColorWhitish (GUIDefines.py:71), the editable value color. */
const ColorWhitish = new Color(215, 215, 215, 255);
/** TA_COLOR_NORMAL (GUIDefines.py:63) — TextArea color slot 0. */
const TA_COLOR_NORMAL = 0;

/** The id the extras button takes (GUIOPTExtra.py:45) — 50 in both branches. */
const EXTRA_BUTTON_ID = 50;

/** controlIDs (GUIOPTExtra.py:19–24) — the GUIOPT autopause window, reused. */
const CONTROL_IDS = Object.freeze({
	win: 10,
	help: 15,
	done: 11,
	cancel: 14,
	1: 1,
	2: 2,
	3: 3,
	4: 4,
	5: 5,
	6: 13,
	7: 25,
	8: 26,
	"1t": 17,
	"2t": 18,
	"3t": 19,
	"4t": 20,
	"5t": 21,
	"6t": 22,
	"7t": 24,
	"8t": 27,
});

/** GUIOPTExtra.py:25–29 — PST reuses its own autopause window. */
const PST_CONTROL_IDS = Object.freeze({
	win: 9,
	help: 1,
	done: 16,
	cancel: 17,
	1: 2,
	2: 3,
	3: 4,
	4: 5,
	5: 6,
	6: 7,
	7: 8,
	8: null,
	"1t": 9,
	"2t": 10,
	"3t": 11,
	"4t": 12,
	"5t": 13,
	"6t": 14,
	"7t": 15,
	"8t": null,
});

const controlIds = (svc) => (isPST(svc) ? PST_CONTROL_IDS : CONTROL_IDS);

/** The 0x10000000 prefix GUIClasses.GWindow uses for label controls. */
const LABEL = 0x10000000;

/**
 * The GUIEnhancements rows (GUIOPTExtra.py:276–300): title, description and the
 * GUIDefines.py:323–331 bit each checkbox owns.
 */
const ENHANCEMENTS = Object.freeze([
	{
		title: "New color for empty containers",
		desc: "Chests, stashes and other containers will be drawn in grey when highlighted instead of the default color. This makes it easy to distinguish those you have already fully looted.",
		bit: GUI_ENHANCEMENTS.CONTAINERS,
	},
	{
		title: "Autoidentify on item transfer",
		desc: "When moving items between pcs or containers, plus when opening an item description, try autoidentifying the item first to save a few clicks. It's still based on lore.",
		bit: GUI_ENHANCEMENTS.TRY_IDENTIFY_ON_TRANSFER,
	},
	{
		title: "Open bag contents directly",
		desc: "Skip displaying the bag/quiver/ammo belt description window and open their item list immediately instead.",
		bit: GUI_ENHANCEMENTS.ALWAYS_OPEN_CONTAINER_ITEMS,
	},
	{
		title: "Stop scrolling on focus loss",
		desc: "When the mouse leaves the GemRB window, stop any area scrolling that was triggered near the border.",
		bit: GUI_ENHANCEMENTS.UNFOCUS_STOPS_SCROLLING,
	},
	{
		title: "Outline learnable scrolls",
		desc: "Lightly outline inventory slots with spell scrolls that can still be learned from.",
		bit: GUI_ENHANCEMENTS.MARK_SCROLLS,
	},
	{
		title: "Remember already identified items",
		desc: "Within the same session, remember any items that were identified. This means that if another of its kind is found, it will be autoidentified. And if you already have several copies, only identifying one is needed.",
		bit: GUI_ENHANCEMENTS.PERSISTENT_IDENTIFICATION,
	},
	{
		title: "Snap portrait window to top window",
		desc: "When a top window like the inventory or store is opened, move the portrait window next to it for easier switching between party members.",
		bit: GUI_ENHANCEMENTS.SNAP_PORTWIN,
	},
]);

/** GUIOPTExtra.py:13 — the window text of the extras menu. */
const EXTRA_TEXT = "Extra configuration windows and GemRB-only option setting.";

/** The GetWindow helper's view lookup (GUIOPTExtra.py:160–162). */
function subWindow(svc) {
	return (
		svc.getView?.("SUB_WIN", 1) ??
		svc.getView?.("SUB_WIN", 0) ??
		svc.gs?.getView?.("SUB_WIN", 1) ??
		null
	);
}

/**
 * AddGemRBOptionsButton (GUIOPTExtra.py:53–75) — the extras entry the main
 * options window gains. The BG2:EE case reparents the new button into the
 * window's control 12 (GUIOSTCL's own placement, "can't do this in the caller")
 * and carries the wider "GemRB   options" caption.
 * @param {object} window the GUIOPT window 2 currently being initialised
 * @param {{x:number,y:number,w:number,h:number}} frame the source button's frame
 * @param {number} xOff  @param {number} yOff
 * @param {string} sprite  @param {number} [cycle]
 * @param {object} svc
 */
export function addGemRBOptionsButton(window, frame, xOff, yOff, sprite, cycle = 0, svc = {}) {
	const at = new Region(frame.x + xOff, frame.y + yOff, frame.w, frame.h);
	let extraOpts = createButton(window, EXTRA_BUTTON_ID, at.x, at.y, at.w, at.h, svc);
	if (!extraOpts) {
		Log(
			LogLevel.ERROR,
			"GUIOPTExtra",
			"AddGemRBOptionsButton: the extra button could not be created",
		);
		return null;
	}

	if (isBG2EE(svc)) {
		if (sprite === "GUIOSTCL") {
			const anchor = window.getControl(12);
			// GUIOPTExtra.py:48–50 — the EE options window owns the slot; without
			// control 12 the button stays where it was created.
			extraOpts = anchor ? reparentSubview(window, extraOpts, anchor) : extraOpts;
		}
		extraOpts.setFlags(ButtonFlags.CAPS, BitOp.OR);
		extraOpts.setText("GemRB   options");
	} else if (isBG2(svc)) {
		extraOpts.setFlags(ButtonFlags.CAPS, BitOp.OR);
		extraOpts.setText("GemRB options");
	}

	// GUIOPTExtra.py:63–66 — IWD1/IWD2 swap the pressed and disabled frames.
	if (isIWD1(svc) || isIWD2(svc)) {
		setSprites(svc.gs ?? svc, extraOpts, sprite, cycle, 1, 2, 0, 3);
	} else {
		setSprites(svc.gs ?? svc, extraOpts, sprite, cycle, 0, 1, 2, 3);
	}

	extraOpts.setAction(ControlAction.Click, () => openGemRBOptionsWindow(svc));
	return extraOpts;
}

/**
 * OpenGemRBOptionsWindow (GUIOPTExtra.py:33–43) — the three-way menu on GUIOPT
 * window 5 (window 4 for PST).
 */
export function openGemRBOptionsWindow(svc = {}) {
	const window = svc.loadWindow(isPST(svc) ? 4 : 5, "GUIOPT");
	if (!window) {
		Log(
			LogLevel.ERROR,
			"GUIOPTExtra",
			"OpenGemRBOptionsWindow: GUIOPT window {} is unavailable",
			isPST(svc) ? 4 : 5,
		);
		return null;
	}
	const enhancements = window.getControl(0);
	if (enhancements) {
		enhancements.setAction(ControlAction.Click, () => openGUIEnhancementsWindow(svc));
		enhancements.setText("Enhancements");
		window.setFocused(enhancements); // GUIOPTExtra.py:37 MakeDefault
	}
	const hidden = window.getControl(1);
	if (hidden) {
		hidden.setAction(ControlAction.Click, () => openINIConfigWindow(svc));
		hidden.setText("Hidden options");
	}
	const back = window.getControl(2);
	if (back) {
		back.setAction(ControlAction.Click, () => window.close());
		back.setText("Back");
	}
	window.getControl(3)?.setText(EXTRA_TEXT);
	window.displayModal(ModalShadow.Gray);
	return window;
}

/** CloseConfigWindow (GUIOPTExtra.py:74–76). */
export function closeConfigWindow(svc = {}) {
	subWindow(svc)?.close();
	svc.saveConfig?.();
}

/**
 * PrepareBlankWindow (GUIOPTExtra.py:78–107) — reuse the autopause window as a
 * full-screen host: black 180-alpha background, borderless, aliased as
 * SUB_WIN:1, title label across the top, help/done/cancel wired, then every
 * unused control (1..39, both the plain and the 0x10000000-prefixed id) deleted.
 * `usedControls` / `usedPSTControls` name the ids the caller keeps.
 */
export function prepareBlankWindow(title, introText, usedControls, usedPSTControls, svc = {}) {
	const ids = controlIds(svc);
	const screenW = svc.getSystemVariable?.(1) ?? 0; // SV_WIDTH
	const screenH = svc.getSystemVariable?.(2) ?? 0; // SV_HEIGHT
	const window = svc.loadWindow(ids.win, "GUIOPT");
	if (!window) {
		Log(
			LogLevel.ERROR,
			"GUIOPTExtra",
			"PrepareBlankWindow: GUIOPT window {} is unavailable",
			ids.win,
		);
		return null;
	}
	viewSetBackground(window, new Color(0, 0, 0, 180)); // GUIOPTExtra.py:80 — a colour dict
	window.setFrame(new Region(0, 0, screenW, screenH));
	window.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(window, "SUB_WIN", 1, true);

	const titleControl = window.getControl(-1 + LABEL);
	if (titleControl) {
		titleControl.setFrame(new Region(0, 10, screenW, 20));
		titleControl.setText(title);
	}

	// GUIOPTControls.OptHelpText (controlIDs.help, introText)
	const help = window.getControl(ids.help);
	if (help) {
		help.setText(introText);
		viewAddAlias(help, "OPTHELP", 0, true);
	}
	// GUIOPTExtra.py:76–79 — Done is CloseConfigWindow (close + SaveConfig), Cancel is
	// plain Window.Close, so tearing the window down must not write the config (r1702 H4).
	// The help text is already set above (OptHelpText, :88); upstream's OptDone/OptCancel
	// never touch it, so no help is passed. `helpControl` names the OPTHELP textarea the
	// shared GUIOPTControls helpers write to (GemRB.GetView("OPTHELP")).
	showOptionsDialog(
		window,
		{ ...svc, helpControl: ids.help },
		{
			done: ids.done,
			cancel: ids.cancel,
			help: null,
			onClose: () => closeConfigWindow(svc),
			onCancel: () => {},
		},
	);

	// GUIOPTExtra.py:87–100 — the unused-control sweep.
	for (let cid = 1; cid < 40; cid++) {
		const used = isPST(svc) ? usedPSTControls?.includes(cid) : usedControls?.includes(cid);
		if (used) {
			if (window.getControl(cid + LABEL)) deleteControl(window, cid + LABEL, "GUIOPTExtra");
			continue;
		}
		if (window.getControl(cid + LABEL)) deleteControl(window, cid + LABEL, "GUIOPTExtra");
		if (window.getControl(cid)) deleteControl(window, cid, "GUIOPTExtra");
	}

	return window;
}

/**
 * configparser.read + section/key iteration, as PrepareINIKeyList uses it
 * (GUIOPTExtra.py:109–113): `inline_comment_prefixes=(';')` strips a trailing
 * `;` comment, `optionxform = str` keeps key case, `[section]` opens a section
 * and `key = value` / `key: value` sets one. Values keep their inner spacing and
 * lose the surrounding whitespace, exactly like configparser's stripped values.
 * @returns {{sections: string[], values: Map<string, Map<string, string>>}}
 */
export function parseIniSections(text) {
	const sections = [];
	const values = new Map();
	let current = null;
	for (const rawLine of String(text ?? "").split(/\r\n?|\n/u)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#") || line.startsWith(";")) continue;
		if (line.startsWith("[")) {
			const end = line.indexOf("]");
			const name = end === -1 ? line.slice(1) : line.slice(1, end);
			current = values.get(name) ?? new Map();
			if (!values.has(name)) {
				values.set(name, current);
				sections.push(name);
			}
			continue;
		}
		if (!current) continue; // configparser ignores keys before the first section
		const sep = line.search(/[=:]/u);
		if (sep === -1) continue;
		const key = line.slice(0, sep).trim();
		if (!key) continue;
		const semicolon = line.indexOf(";");
		const value = (semicolon === -1 ? line.slice(sep + 1) : line.slice(sep + 1, semicolon)).trim();
		current.set(key, value);
	}
	return { sections, values };
}

/** The descriptions PrepareINIKeyList attaches (GUIOPTExtra.py:120–139). */
const INI_DESCS = Object.freeze({
	"Maximum Frame Rate":
		"Important: this is not drawing FPS! This setting determines how quickly the game ticks its own clock. The default of 30 means 15 ticks per second. This influences effect application, script action execution, walking and in general speeds up or slows down the gameplay.",
	"Zoom Lock":
		"Set to 0 to enable zooming in and out with the mouse wheel. Middle button click resets the zoom level.",
	Cheats: "Toggle the availability of the debug console accessible with ctrl-space and cheat keys.",
	"Suppress Extra Difficulty Damage": "Scale up enemy damage at higher difficulty levels?",
	"Maximum HP": "Roll HP on level up or use the maximum the dice allow?",
	"Heal Party on Rest":
		"When resting outside, do you want to rest until fully healed? Healing spells will be cast every 8 hours, but this can still make you sleep for hundreds of days. You can fail quests that rely on timers.",
	Infravision: "Color actors detected by infravision differently?",
	"3E Thief Sneak Attack":
		"Use sneak attack damage calculations instead of the backstab multiplier?",
	"Display Movie Subtitles": "Display subtitles in movies? Same as Display Subtitles.",
	"Display Subtitles": "Same as Display Movie Subtitles.",
	"Duplicate Floating Text": "Duplicate any floating text to the message window?",
	Subtitles:
		"Print character quotes (from their voice set) to the message window? Otherwise only the audio will play. Can also be used to override the two movie subtitle settings if they are disabled.",
	"Bored Timeout": "How often do pcs get bored and comment on it or area specifics.",
	"Hotkeys On Tooltips": "Should button tooltips show their associated hotkey?",
	"HP Over Head": "Always display PC hitpoints over their heads, not just when pressing TAB?",
	EnableRollFeedback: "IWD2: the optional detailed feedback on combat and action rolls.",
	"Strref On": "Debug option to prefix every string with its string reference from dialog.tlk.",
	DefaultCharGenPointsPool: "IWD2: the starting points to distribute when creating characters.",
});

/**
 * PrepareINIKeyList (GUIOPTExtra.py:107–148): the inimeta.2da rows first, in
 * table order, then every other key the ini carries (section order), skipping the
 * ignored sections. Each row is `[cleanKey, controlType, value, desc]`.
 * @returns {Array<[string, string, string, string]>}
 */
export function prepareINIKeyList(svc = {}) {
	const iniMeta = svc.loadTable?.("inimeta", false);
	const coolKeys = [];
	if (iniMeta) {
		for (let ri = 0; ri < iniMeta.getRowCount(); ri++) {
			const key = iniMeta.getRowName(ri);
			const controlType = iniMeta.queryField?.(key, "CONTROL") ?? "";
			coolKeys.push([String(key).replace(/_/gu, " "), controlType, null, ""]);
		}
	} else {
		Log(LogLevel.WARNING, "GUIOPTExtra", "PrepareINIKeyList: inimeta.2da is unavailable");
	}

	const iniFile = svc.getSystemVariable?.(SV_INICONF) ?? "";
	// Upstream saves the config and reads the file back (:119–122), so the window shows the live
	// settings. The port takes that text without the round trip through a file: a browser host
	// has none, and the values stayed blank (CONFLIST-1).
	const text = svc.getConfigText?.() ?? svc.getIniText?.(`gem-${iniFile}`) ?? null;
	if (text == null) {
		// Without the text the window still lists the table rows.
		Log(
			LogLevel.WARNING,
			"GUIOPTExtra",
			"PrepareINIKeyList: gem-{} is unreadable; only the inimeta.2da rows are listed",
			iniFile,
		);
	} else {
		const { sections, values } = parseIniSections(text);
		const ignored = new Set(["Movies", "Multiplayer", "Keys"]);
		const names = coolKeys.map(([cleanKey]) => cleanKey);
		for (const section of sections) {
			if (ignored.has(section)) continue;
			for (const [key, value] of values.get(section)) {
				const at = names.indexOf(key);
				if (at !== -1) coolKeys[at][2] = value;
				else coolKeys.push([key, "", value, ""]);
			}
		}
	}

	const names = coolKeys.map(([cleanKey]) => cleanKey);
	for (const [desc, text_] of Object.entries(INI_DESCS)) {
		const at = names.indexOf(desc);
		if (at !== -1) coolKeys[at][3] = text_;
	}
	return coolKeys;
}

/** GuessControlType (GUIOPTExtra.py:169–181). */
export function guessControlType(keyData) {
	const [key, controlType, value] = keyData;
	if (controlType !== "") return controlType;
	// special cases, since the value could get set to 0
	const special = [
		"Bored Timeout",
		"GUIEnhancements",
		"Mouse Scroll Speed",
		"Keyboard Scroll Speed",
		"Command Sound Frequency",
		"Selection Sound Frequency",
		"Auto Pause State",
		"Gamma Correction",
	];
	if (special.includes(key) || key.includes("Volume") || key.includes("Level")) return "textedit";
	if (value === "0" || value === "1") return "checkbox";
	return "textedit";
}

/**
 * AddKeyControls (GUIOPTExtra.py:185–221) — one ini key's row: a right-aligned
 * label button that shows the key and its help on click, plus the value control
 * (checkbox, or a text area standing in for a TextEdit).
 */
export function addKeyControls(window, keyData, position, offset, introText, svc = {}) {
	const [key, , value, desc_] = keyData;
	const controlType = guessControlType(keyData);
	const firstID = offset.c * 1000 + offset.r;
	const secondID = offset.c * 10000 + offset.r;

	const desc = desc_ === "" ? introText : desc_;
	const labelW = offset.c === 2 ? 200 : 250;
	const labelBtn = createButton(window, firstID, position.x, position.y, labelW, 20, svc);
	if (!labelBtn) {
		Log(LogLevel.ERROR, "GUIOPTExtra", "AddKeyControls: control {} could not be created", firstID);
		return null;
	}
	// GUIOPTExtra.py:195–197 — the checkbox must not rebind this aligned label.
	optBuddyLabel(window, svc, firstID, null, desc, introText);
	labelBtn.setFlags(ButtonFlags.ALIGN_RIGHT, BitOp.OR);
	labelBtn.setText(key);
	const btnFrame = labelBtn.frame;

	if (controlType === "none") {
		// just a spacer, a label is enough
		if (key === "Spacer") labelBtn.setText(null);
		labelBtn.setState(ButtonState.DISABLED); // tooltip fix
		return labelBtn;
	}
	if (controlType === "checkbox") {
		const secondCtrl = createButton(
			window,
			secondID,
			btnFrame.x + btnFrame.w + 10,
			position.y,
			40,
			25,
			svc,
		);
		if (!secondCtrl) {
			Log(
				LogLevel.ERROR,
				"GUIOPTExtra",
				"AddKeyControls: checkbox {} could not be created",
				secondID,
			);
			return labelBtn;
		}
		// GUIOPTControls.OptCheckbox (desc, secondID, None, None, key) — the key owns
		// the dictionary variable and the generic value 1.
		return optCheckbox(window, svc, {
			id: secondID,
			label: null,
			name: null,
			help: desc,
			variable: key,
		});
	}
	if (controlType === "textedit") {
		// fake a TextEdit; replace with a GUIOPTControls method if it ever gets added
		const secondCtrl = createTextArea(
			window,
			secondID,
			btnFrame.x + btnFrame.w + 10,
			position.y + 5,
			50,
			20,
			svc.getFont?.("NORMAL") ?? null,
			svc,
		);
		if (!secondCtrl) {
			Log(
				LogLevel.ERROR,
				"GUIOPTExtra",
				"AddKeyControls: text area {} could not be created",
				secondID,
			);
			return labelBtn;
		}
		secondCtrl.setFlags(TextAreaFlags.Editable, BitOp.OR); // IE_GUI_TEXTAREA_EDITABLE
		secondCtrl.setColor(ColorWhitish, TA_COLOR_NORMAL);
		secondCtrl.setText(value ?? "");
		// OnChange (GUIOPTExtra.py:216–216): the text becomes the ini value
		secondCtrl.setAction(ControlAction.ValueChange, () => {
			svc.setVar?.(key, Math.trunc(Number(secondCtrl.queryText()) || 0));
		});
		return secondCtrl;
	}
	// GUIOPTExtra.py:202–204 — upstream prints; the port logs (rule 12).
	Log(
		LogLevel.WARNING,
		"GUIOPTExtra",
		"AddKeyControls: unhandled inimeta.2da control type: {}",
		controlType,
	);
	return labelBtn;
}

/**
 * OpenINIConfigWindow (GUIOPTExtra.py:224–284) — the "Hidden options" window: a
 * full-screen two-column list of ini keys built out of the reused autopause
 * window, with the help area moved to the top.
 */
export function openINIConfigWindow(svc = {}) {
	const iniKeys = prepareINIKeyList(svc);
	const ids = controlIds(svc);
	const screenW = svc.getSystemVariable?.(1) ?? 0;
	const iniFile = svc.getSystemVariable?.(SV_INICONF) ?? "";
	const title = `Detailed configuration from gem-${iniFile}`;
	const introText = `Here you can change various settings that may otherwise not be exposed in the options window. It's the same as editing the [color=0xff0000]gem-${iniFile}[/color] file directly.\n\nFirst some of the more interesting options are listed, then every other that appears in the file, except for the list of already seen movies. Some may require a restart to truly take effect.`;
	// keep the done and cancel buttons, title label, textarea and associated scrollbar
	const window = prepareBlankWindow(title, introText, [11, 14, 15, 16], [1, 16, 17], svc);
	if (!window) return null;

	const helpTA = svc.getView?.("OPTHELP") ?? window.getControl(ids.help);
	if (helpTA) {
		if (screenW > 800) helpTA.setFrame(new Region(Math.trunc((screenW - 800) / 2), 50, 800, 80));
		else helpTA.setFrame(new Region(10, 50, screenW - 20, 80));
		helpTA.scrollTo(new Point(0, 0));
	}

	const newRowH = 25;
	const newRowW = 250 + 10 + 50;
	const topStart = 150; // title + help + gaps
	const xSingleRowOffset =
		screenW >= 800
			? Math.trunc(screenW / 2) - newRowW - 30
			: Math.trunc(screenW / 2) - Math.trunc((2 * newRowW) / 3);
	let i = 0;
	const keyCount = iniKeys.length;
	let deepestPosition = 0;
	for (const keyData of iniKeys) {
		let offset;
		let position;
		// GUIOPTExtra.py:246–252 — up to two columns on wide screens
		if (i > Math.trunc(keyCount / 2) && screenW >= 800) {
			offset = { c: 2, r: i - Math.trunc(keyCount / 2) };
			position = { x: Math.trunc(screenW / 2), y: topStart + newRowH * offset.r };
		} else {
			offset = { c: 1, r: i };
			position = { x: xSingleRowOffset, y: topStart + newRowH * offset.r };
		}
		if (position.y > deepestPosition) deepestPosition = position.y;
		addKeyControls(window, keyData, position, offset, introText, svc);
		i += 1;
	}

	// GUIOPTExtra.py:258–269 — the buttons rejoin at the bottom centre; a throwaway
	// control below them forces the scrollview to resize (a move alone does not).
	const yDone = deepestPosition + newRowH + 30;
	const done = window.getControl(isPST(svc) ? 16 : 11);
	const btnFrame = done?.frame ?? { w: 0, h: 0 };
	if (done) setPos(done, Math.trunc(screenW / 2) + 10, yDone);
	const cancel = window.getControl(isPST(svc) ? 17 : 14);
	if (cancel) setPos(cancel, Math.trunc(screenW / 2) - btnFrame.w - 10, yDone);
	createButton(window, 123, 0, yDone + btnFrame.h + 30, 5, 5, svc);

	window.displayModal(ModalShadow.Gray);
	return window;
}

/**
 * OpenGUIEnhancementsWindow (GUIOPTExtra.py:286–350) — the seven GUIEnhancements
 * toggles, each owning one GUIDefines.py:323–331 bit of the `GUIEnhancements`
 * dictionary variable.
 */
export function openGUIEnhancementsWindow(svc = {}) {
	const ids = controlIds(svc);
	const window = svc.loadWindow(ids.win, "GUIOPT");
	if (!window) {
		Log(
			LogLevel.ERROR,
			"GUIOPTExtra",
			"OpenGUIEnhancementsWindow: GUIOPT window {} is unavailable",
			ids.win,
		);
		return null;
	}
	viewAddAlias(window, "SUB_WIN", 1, true);
	window.setFlags(WindowFlags.Borderless, BitOp.OR);

	const titleControl = window.getControl(-1 + LABEL);
	if (titleControl) {
		// GUIOPTExtra.py:305–309 — PST and BG1 uppercase the caption
		titleControl.setText(
			isPST(svc) || isBG1(svc) ? "GEMRB GUI ENHANCEMENTS" : "GemRB GUI enhancements",
		);
	}

	const intro = "Here you can toggle various little improvements over the originals.";
	const help = window.getControl(ids.help);
	if (help) {
		help.setText(intro); // Literal default is passed directly to each buddy.
		viewAddAlias(help, "OPTHELP", 0, true);
	}
	// The intro is already set above (OptHelpText); OptDone/OptCancel never touch it.
	// The option helpers write their help to the OPTHELP textarea (GemRB.GetView("OPTHELP")).
	const page = { ...svc, helpControl: ids.help };
	showOptionsDialog(window, page, {
		done: ids.done,
		cancel: ids.cancel,
		help: null,
		onClose: () => closeConfigWindow(svc),
		onCancel: () => {}, // GUIOPTExtra.py:76–79 — Cancel never saves the config
	});

	const rows = ["1", "2", "3", "4", "5", "6", "7"];
	for (const [index, row] of rows.entries()) {
		optCheckbox(window, page, {
			id: ids[row],
			label: ids[`${row}t`],
			name: ENHANCEMENTS[index].title,
			defaultHelp: intro,
			help: ENHANCEMENTS[index].desc,
			variable: "GUIEnhancements",
			bit: ENHANCEMENTS[index].bit,
		});
	}

	// GUIOPTExtra.py:335–340 — the authored labels, then PST sets the button text.
	if (!isPST(svc)) {
		const labelIds = [5, 6, 7, 8, 9, 11, 22, 27, 28, 31];
		for (const [index, cid] of labelIds.entries()) {
			const label = window.getControl(cid + LABEL);
			if (label && index < 7) label.setText(ENHANCEMENTS[index].title);
		}
	}

	// GUIOPTExtra.py:342–347 — drop the other entries (shift the ranges for new rows).
	for (let cid = 26; cid < 40; cid++) {
		if (window.getControl(cid)) deleteControl(window, cid, "GUIOPTExtra");
		if (window.getControl(cid + LABEL)) deleteControl(window, cid + LABEL, "GUIOPTExtra");
	}

	window.displayModal(ModalShadow.Gray);
	return window;
}
