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
//   saveConfig()           Interface::SaveConfig (Interface.cpp:2389–2430)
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

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { TextAreaFlags } from "../core/GUI/TextArea.js";
import { ModalShadow, WindowFlags } from "../core/GUI/Window.js";
import { corrects, gameProfile, hasBG2Pages } from "../games/index.js";
import { setSprites, viewSetBackground } from "../plugins/GUIScript/GUIScript.js";
import { placePage } from "./ChuMeasures.js";
import { showHint } from "./Descriptions.js";
import { isAnyEE, isBG1, isBG2, isBG2EE, isIWD1, isIWD2, isPST } from "./GameCheck.js";
import {
	createButton,
	createTextArea,
	deleteControl,
	reparentSubview,
	setPos,
} from "./GUIClasses.js";
import {
	greyOut,
	optBuddyLabel,
	optCheckbox,
	showOptionsDialog,
	UNUSED_COLOR,
} from "./GUIOPTControls.js";
import { GUI_ENHANCEMENTS } from "./InventoryCommon.js";

/** GUIDefines.py:315,319 — the two system variables this window reads. */
export const SV_GAMEPATH = 3;
export const SV_INICONF = 6;

/** ColorWhitish (GUIDefines.py:71), the editable value color. */
const ColorWhitish = new Color(215, 215, 215, 255);
/** TA_COLOR_NORMAL (GUIDefines.py:63) — TextArea color slot 0. */
const TA_COLOR_NORMAL = 0;

/** The id the extras button takes (GUIOPTExtra.py:59) — 50 in both branches. */
const EXTRA_BUTTON_ID = 50;

/** controlIDs (GUIOPTExtra.py:19–25) — the GUIOPT autopause window, reused. */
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

/** GUIOPTExtra.py:26–43 — PST reuses its own autopause window. */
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
	"1t": 9,
	"2t": 10,
	"3t": 11,
	"4t": 12,
	"5t": 13,
	"6t": 14,
	"7t": 15,
	// GUIOPTExtra.py:29–31 — the eighth row's two controls, which upstream creates on this window
	// (CreateButton at :326–331); they are not part of the shipped CHU.
	8: 18,
	"8t": 19,
});

const controlIds = (svc) => (isPST(svc) ? PST_CONTROL_IDS : CONTROL_IDS);

/** The 0x10000000 prefix GUIClasses.GWindow uses for label controls. */
const LABEL = 0x10000000;

/**
 * The GUIEnhancements rows (GUIOPTExtra.py:290–314): title, description and the
 * GUIDefines.py:323–331 bit each checkbox owns. An `always` row is on whatever the bit says, and gray
 * (DEADOPT-1).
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
		desc: "When the mouse leaves the GemRB window, stop any area scrolling that was triggered near the border.\n\nThis is always on here.",
		bit: GUI_ENHANCEMENTS.UNFOCUS_STOPS_SCROLLING,
		always: true, // EDGE-SCROLL-1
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
	{
		title: "Dim dialog replies already picked",
		desc: "Since the game was loaded, show the dialog replies you already picked in a dimmed color when the same dialog offers them again.",
		bit: GUI_ENHANCEMENTS.DIM_SPOKEN_CHOICES,
	},
]);

/** GUIOPTExtra.py:13 — the window text of the extras menu. */
const EXTRA_TEXT = "Small comforts over the original, and settings without their own page.";

/** The GetWindow helper's view lookup (GUIOPTExtra.py:174–176). */
function subWindow(svc) {
	return (
		svc.getView?.("SUB_WIN", 1) ??
		svc.getView?.("SUB_WIN", 0) ??
		svc.gs?.getView?.("SUB_WIN", 1) ??
		null
	);
}

/**
 * AddGemRBOptionsButton (GUIOPTExtra.py:67–89) — the extras entry the main
 * options window gains. The BG2:EE case reparents the new button into the
 * window's control 12 (GUIOSTCL's own placement, "can't do this in the caller")
 * and shows its caption in capitals.
 * @param {object} window the GUIOPT window 2 currently being initialised
 * @param {{x:number,y:number,w:number,h:number}} frame the source button's frame
 * @param {number} xOff  @param {number} yOff
 * @param {string} sprite  @param {number} [cycle]
 * @param {object} svc
 */
export function addGemRBOptionsButton(window, frame, xOff, yOff, sprite, cycle = 0, svc = {}) {
	// IWDOPT-1: use the matching wide button where the logo has no button slot (GUIOPTExtra.py:62–64).
	const own = sprite === "GUIOSTCL" ? gameProfile(svc).optionsSprite : null;
	const [art, row] = own ?? [sprite, cycle];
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
		if (art === "GUIOSTCL") {
			const anchor = window.getControl(12);
			// GUIOPTExtra.py:62–64 — the EE options window owns the slot; without
			// control 12 the button stays where it was created.
			extraOpts = anchor ? reparentSubview(window, extraOpts, anchor) : extraOpts;
		}
		extraOpts.setFlags(ButtonFlags.CAPS, BitOp.OR);
		extraOpts.setText("GemRB options"); // OPTBTN-1: upstream has three spaces
	} else if (hasBG2Pages(svc)) {
		extraOpts.setFlags(ButtonFlags.CAPS, BitOp.OR);
		extraOpts.setText("GemRB options");
	}

	// GUIOPTExtra.py:77–80 — IWD1/IWD2 swap the pressed and disabled frames.
	if (isIWD1(svc) || isIWD2(svc)) {
		setSprites(svc.gs ?? svc, extraOpts, art, row, 1, 2, 0, 3);
	} else {
		setSprites(svc.gs ?? svc, extraOpts, art, row, 0, 1, 2, 3);
	}

	extraOpts.setAction(ControlAction.Click, () => openGemRBOptionsWindow(svc));
	return extraOpts;
}

/**
 * OpenGemRBOptionsWindow (GUIOPTExtra.py:47–57) — the three-way menu on GUIOPT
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
		window.setFocused(enhancements); // GUIOPTExtra.py:51 MakeDefault
	}
	const hidden = window.getControl(1);
	if (hidden) {
		hidden.setAction(ControlAction.Click, () => openINIConfigWindow(svc));
		hidden.setText("Hidden Options");
	}
	const back = window.getControl(2);
	if (back) {
		back.setAction(ControlAction.Click, () => window.close());
		back.setText("Back");
	}
	placePage(window, svc, "extras");
	window.getControl(3)?.setText(EXTRA_TEXT);
	window.displayModal(ModalShadow.Gray);
	return window;
}

/** CloseConfigWindow (GUIOPTExtra.py:88–90). */
export function closeConfigWindow(svc = {}) {
	subWindow(svc)?.close();
	svc.saveConfig?.();
}

/**
 * PrepareBlankWindow (GUIOPTExtra.py:92–121) — reuse the autopause window as a
 * full-screen host: black 180-alpha background, borderless, aliased as
 * SUB_WIN:1, title label across the top, help/done/cancel wired, then every
 * unused control (1..39, both the plain and the 0x10000000-prefixed id) deleted.
 * `usedControls` / `usedPSTControls` name the ids the caller keeps.
 */
export function prepareBlankWindow(
	title,
	introText,
	usedControls,
	usedPSTControls,
	svc = {},
	onCancel = () => {},
) {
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
	viewSetBackground(window, new Color(0, 0, 0, 180)); // GUIOPTExtra.py:94 — a colour dict
	window.setFrame(new Region(0, 0, screenW, screenH));
	window.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(window, "SUB_WIN", 1, true);

	const titleControl = window.getControl(-1 + LABEL);
	if (titleControl) {
		// Port deviation (EXTRATITLE-1): keep the midline of GUIOPTExtra.py:99–101
		// and make room for a complete line of the title font.
		const height = isAnyEE(svc) ? Math.max(20, titleControl.font?.LineHeight ?? 0) : 20;
		titleControl.setFrame(new Region(0, Math.max(0, 20 - Math.floor(height / 2)), screenW, height));
		titleControl.setText(title);
	}

	// GUIOPTControls.OptHelpText (controlIDs.help, introText)
	const help = window.getControl(ids.help);
	if (help) {
		showHint(help, introText, svc);
		viewAddAlias(help, "OPTHELP", 0, true);
	}
	// GUIOPTExtra.py:103–104 — Done is CloseConfigWindow (close + SaveConfig), Cancel is
	// plain Window.Close, so tearing the window down must not write the config (r1702 H4).
	// The help text is already set above (OptHelpText, :102); upstream's OptDone/OptCancel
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
			onCancel,
		},
	);

	// GUIOPTExtra.py:101–114 — the unused-control sweep.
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
 * (GUIOPTExtra.py:123–127): `inline_comment_prefixes=(';')` strips a trailing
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

/**
 * The groups of the hidden options (owner request 2026-12-24, HIDDENOPT-1). Upstream lists
 * `inimeta.2da` and then every other key of the file under its bare name. The port keeps that list
 * (`prepareINIKeyList`) and sorts it into these groups. A row has the ini `key`, the `label` shown
 * and its `help`, which start from GUIOPTExtra.py:134–153. Optional: `min`, the smallest number that
 * is taken; `also`, a second key with the same meaning; `only`, the games that read the key; and
 * `onChange`, for a value the engine keeps somewhere else as well.
 */
const hasGameplaySwitches = (svc) => isBG2(svc) || isAnyEE(svc); // GUIOPT windows 8 and 12 have the row
const HIDDEN_GROUPS = Object.freeze([
	{
		title: "Game rules",
		rows: [
			{
				key: "Suppress Extra Difficulty Damage",
				label: "No extra enemy damage",
				help: "Above Core Rules enemies deal extra damage and give extra experience. Turn this on to play without both.",
			},
			{
				key: "Maximum HP",
				label: "Best hit points per level",
				help: "Get the most hit points the dice allow at every new level instead of rolling for them. Below Core Rules this is always so.",
			},
			{
				key: "Heal Party on Rest",
				label: "Rest until healed",
				help: "When resting outside, rest until everybody is healed. Healing spells are cast every 8 hours, but this can still take many days, and quests with a time limit can fail.",
				only: (svc) => !hasGameplaySwitches(svc),
			},
			{
				key: "3E Thief Sneak Attack",
				label: "Third edition backstab",
				help: "Use the sneak attack damage of the third edition instead of the backstab multiplier.",
			},
			{
				key: "Story Mode",
				label: "Story mode",
				help: "Give the party the protections of the story mode, for those who came for the story and not for the fights.",
			},
			{
				key: "DefaultCharGenPointsPool",
				label: "Points for a new character",
				help: "The starting points to distribute when creating characters.",
				only: isIWD2,
			},
		],
	},
	{
		title: "View",
		rows: [
			{
				key: "Zoom Lock",
				label: "Lock the zoom",
				help: "While this is off, the mouse wheel zooms in and out, and a click with the middle button goes back to the normal size. While it is on, the wheel moves the view.",
			},
			{
				key: "Infravision",
				label: "Infravision colors",
				help: "Color the creatures somebody sees with infravision.",
				only: (svc) => !hasGameplaySwitches(svc),
			},
			{
				key: "HP Over Head",
				label: "Hit points over heads",
				help: "Always show the hit points of the party over their heads, not just while Tab is held.",
			},
			{
				key: "Critical Hit Screen Shake",
				label: "Shake on critical hits",
				help: "Shake the screen when somebody lands a critical hit.",
			},
			{
				key: "Always Run",
				label: "Always run",
				help: "Run without being told to.",
				only: isIWD2,
			},
			{
				key: "Darkvision",
				label: "Darkvision",
				help: "Color the creatures somebody sees with darkvision.",
				only: isIWD2,
			},
			{
				key: "Old Portrait Health",
				label: "Blood on portraits",
				help: "Show wounds as blood rising over the portrait, as in the older games.",
				only: isIWD2,
			},
			{
				key: "Health Bar Settings",
				label: "Health bars",
				help: "One bit for each member of the party.",
				only: isPST,
			},
		],
	},
	{
		title: "Text",
		rows: [
			{
				key: "Display Movie Subtitles",
				also: "Display Subtitles",
				label: "Movie subtitles",
				help: "Show subtitles in movies. During a movie the S key turns them on and off.",
			},
			{
				key: "Subtitles",
				label: "Quotes as text",
				help: "Print what characters say in their own voice to the message window. This turns on the movie subtitles too.",
				only: (svc) => !hasGameplaySwitches(svc),
			},
			{
				key: "Duplicate Floating Text",
				label: "Floating text as messages",
				help: "Repeat the text over heads in the message window, where it can be read again.",
			},
			{
				key: "Hotkeys On Tooltips",
				label: "Hotkeys on tooltips",
				help: "Name the hotkey of a button in its tooltip.",
			},
			{
				key: "EnableRollFeedback",
				label: "Detailed rolls",
				help: "The optional detailed feedback on combat and action rolls.",
				only: isIWD2,
			},
		],
	},
	{
		title: "Sound",
		rows: [
			{
				key: "Bored Timeout",
				label: "Idle remarks after",
				help: "How long the party stands idle before somebody remarks on it, in thirtieths of a second: 3000 is 100 seconds. 0 means never. A new value counts from the next start.",
			},
			{
				key: "Environmental Audio",
				label: "Echo of the place",
				help: "Let halls and caves echo.",
			},
		],
	},
]);

/** What can spoil a game or make it hard to follow. It goes across both columns. */
const LEAVE_ALONE = Object.freeze({
	title: "Better left alone",
	wide: true,
	rows: [
		{
			key: "Maximum Frame Rate",
			label: "Game speed",
			min: 2, // half of it is the number of ticks a second, and with none the clock stands still
			help: "This is not drawing FPS! It sets how quickly the game ticks its own clock: 30 means 15 ticks per second. It speeds up or slows down walking, spells, scripts and everything else. A new value counts from the next start.",
		},
		{
			key: "Cheats",
			label: "Cheat keys and console",
			help: "The debug console on ctrl-space, and the cheats on ctrl and a letter.",
			onChange: (svc, value) => svc.EnableCheatKeys?.(value),
		},
		{
			key: "Strref On",
			label: "Numbers before texts",
			help: "For debugging: put the number of each text in dialog.tlk before it.",
		},
		{
			key: "Nightmare Mode",
			label: "Nightmare mode",
			help: "Turn the running game to the hardest enemies for good. It cannot be turned back, not even here.",
		},
	],
});

/** Settings with a page of their own in the options menu. */
const ON_PAGES = Object.freeze([
	"Tooltips",
	"Mouse Scroll Speed",
	"Keyboard Scroll Speed",
	"Difficulty Level",
	"Always Dither",
	"Gore",
	"Weather",
	"Full Screen",
	"Volume Ambients",
	"Volume Movie",
	"Volume Music",
	"Volume SFX",
	"Volume Voices",
	"Attack Sounds",
	"Footsteps",
	"Command Sounds Frequency",
	"Selection Sounds Frequency",
	"GUI Feedback Level",
	"Locator Feedback Level",
	"Effect Text Level",
	"Colored Markers",
	"Enable Confirmation",
	"Auto Pause State",
	"Auto Pause Center",
	"GUIEnhancements",
]);

/**
 * On the graphics and sound pages of the older games. Without effect in the Enhanced Editions, or, as
 * "Translucent Shadows", set anew at every start (`applyEnhancedEditionDefaults`).
 */
const ON_CLASSIC_PAGES = Object.freeze([
	"BitsPerPixel",
	"Brightness Correction",
	"Gamma Correction",
	"SoftBlt",
	"SoftMirrorBlt",
	"SoftSrcKeyBlt",
	"Translucent Shadows",
	"Music Processing",
	"Sound Processing",
]);

const LEFT_OVER = "Left over from the older games. It does nothing here, whatever it is set to.";
/**
 * The last group (owner request, DEADOPT-1): what nothing in the engine reads is shown gray and out of use. The keys
 * of `ON_CLASSIC_PAGES` join it in the Enhanced Editions, and Always Run everywhere but in IWD2.
 */
const NOT_USED = Object.freeze({
	title: "Not used here",
	wide: true,
	rows: Object.entries({
		"3D Acceleration": "3D acceleration",
		"Debug Mode": "Debug mode",
		"Always Run": "Always run",
		BitsPerPixel: "Color depth",
		"Brightness Correction": "Brightness",
		"Gamma Correction": "Contrast",
		SoftBlt: "Software drawing",
		SoftMirrorBlt: "Software drawing, mirrored",
		SoftSrcKeyBlt: "Software drawing, see-through",
		"Translucent Shadows": "See-through shadows",
		"Music Processing": "Music processing",
		"Sound Processing": "Sound processing",
	}).map(([key, label]) => ({
		key,
		label,
		idle: true,
		help:
			key === "Translucent Shadows"
				? "Shadows that let the ground through. The Enhanced Editions turn this on at every start."
				: LEFT_OVER,
	})),
});

/**
 * PrepareINIKeyList's rows in groups: the game's own rows of each group, whatever the file holds
 * beyond the known keys, what is better left alone, and last what is not used here. Keys with a page of
 * their own and keys only other games read are left out.
 * @param {Array<[string, string, string, string]>} iniKeys what `prepareINIKeyList` returned
 * @returns {Array<{title: string, rows: Array<object>}>} each row with its `value` and `control`
 */
export function groupINIKeys(iniKeys, svc = {}) {
	const found = new Map(
		iniKeys.filter(([, control]) => control !== "none").map((keyData) => [keyData[0], keyData]),
	);
	// Port deviation (DEADOPT-1): a switch on a game-specific page already owns this key.
	for (const rows of Object.values(gameProfile(svc).optionRows ?? {})) {
		for (const [, , , key] of rows) if (key) found.delete(key);
	}
	const rest = new Map(found);
	const take = ({ title, wide = false, rows }) => ({
		title,
		wide,
		rows: rows.flatMap((row) => {
			if (row.only && !row.only(svc)) return [];
			const keyData = found.get(row.key);
			if (!keyData) return [];
			return [{ ...row, value: keyData[2], control: guessControlType(keyData) }];
		}),
	});
	const groups = HIDDEN_GROUPS.map(take);
	const elsewhere = isAnyEE(svc) ? ON_PAGES : [...ON_PAGES, ...ON_CLASSIC_PAGES];
	const idle = NOT_USED.rows.filter(
		({ key }) => !elsewhere.includes(key) && !(key === "Always Run" && isIWD2(svc)),
	);
	const last = [take(LEAVE_ALONE), take({ ...NOT_USED, rows: idle })];

	const listed = [...HIDDEN_GROUPS, LEAVE_ALONE, NOT_USED].flatMap(({ rows }) => rows);
	for (const { key, also } of listed) {
		rest.delete(key);
		if (also) rest.delete(also);
	}
	for (const key of elsewhere) rest.delete(key);
	const other = [...rest.keys()].map((key) => ({
		key,
		label: key,
		idle: isAnyEE(svc),
		help: "This setting is not recognized here. Its stored value is preserved.",
	}));
	groups.push(take({ title: "Other settings in the file", rows: other }));
	return [...groups, ...last].filter(({ rows }) => rows.length > 0);
}

/**
 * PrepareINIKeyList (GUIOPTExtra.py:121–162): the inimeta.2da rows first, in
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
	// Upstream saves the config and reads the file back (:133–136), so the window shows the live
	// settings. The port takes that text without the round trip through a file: a host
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

	const helps = new Map(
		[...HIDDEN_GROUPS, LEAVE_ALONE, NOT_USED].flatMap(({ rows }) =>
			rows.map(({ key, help }) => [key, help]),
		),
	);
	for (const keyData of coolKeys) keyData[3] = helps.get(keyData[0]) ?? "";
	return coolKeys;
}

/** GuessControlType (GUIOPTExtra.py:183–195). */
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
		"Brightness Correction",
		"Gamma Correction",
	];
	if (special.includes(key) || key.includes("Volume") || key.includes("Level")) return "textedit";
	if (value === "0" || value === "1") return "checkbox";
	return "textedit";
}

/** The size of a row: the value control, then the name (HIDDENOPT-1). */
// The checkbox picture stands low in its frame, and a text area starts at the top of its own.
const ROW = Object.freeze({
	H: 34, // two pixels and more between the tips of two gems (owner request, GEMTIP-1)
	VALUE_W: 46,
	GAP: 4,
	LABEL_W: 250,
	CHECK_Y: -1,
	CHECK_H: 32,
	TEXT_X: 6,
	TEXT_Y: 10,
});
const ROW_W = ROW.VALUE_W + ROW.GAP + ROW.LABEL_W;
const COLUMN_GAP = 20;
const HEADING = new Color(255, 200, 80, 255);

/** A line of text of the hidden options: a button without a picture, as upstream uses. */
function addRowLabel(window, id, x, y, w, text, svc) {
	const label = createButton(window, id, x, y, w, ROW.H, svc);
	if (!label) {
		Log(LogLevel.ERROR, "GUIOPTExtra", "AddKeyControls: control {} could not be created", id);
		return null;
	}
	label.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
	label.setFlags(ButtonFlags.ALIGN_LEFT, BitOp.OR);
	label.setFont?.(svc.getFont?.("LABEL") ?? label.font); // no small capitals (PLAINLABEL-1)
	label.setText(text);
	return label;
}

/**
 * AddKeyControls (GUIOPTExtra.py:199–235) — one ini key's row: the value control (a checkbox, or a
 * text area standing in for a TextEdit) and the name. Port deviation (owner request, HIDDENOPT-1):
 * the value comes first, so the names line up on the left, and pointing at a row shows its help.
 */
export function addKeyControls(window, row, position, offset, introText, svc = {}) {
	const { key, also, value, control, min = 0, onChange } = row;
	const firstID = offset.c * 1000 + offset.r;
	const secondID = offset.c * 10000 + offset.r;
	const desc = row.help || introText;
	const labelX = position.x + ROW.VALUE_W + ROW.GAP;
	const label = addRowLabel(window, firstID, labelX, position.y, ROW.LABEL_W, row.label, svc);
	if (!label) return null;
	optBuddyLabel(window, svc, firstID, null, desc, introText);
	label.setFlags(ButtonFlags.ALIGN_LEFT, BitOp.OR); // the buddy call sets the flags anew
	const help = svc.GetView?.("OPTHELP") ?? svc.getView?.("OPTHELP") ?? null;
	const showHelp = () => help?.setText(desc);
	label.setAction(ControlAction.HoverBegin, showHelp);

	let valueCtrl;
	if (control === "checkbox") {
		const y = position.y + ROW.CHECK_Y;
		if (!createButton(window, secondID, position.x, y, 40, ROW.CHECK_H, svc)) {
			Log(LogLevel.ERROR, "GUIOPTExtra", "AddKeyControls: checkbox {} is missing", secondID);
			return label;
		}
		// two keys that mean the same: on when either is on, and one click moves both
		if (also && svc.getVar?.(also) === 1) svc.setVar?.(key, 1);
		// GUIOPTControls.OptCheckbox (desc, secondID, None, None, key) — the key owns
		// the dictionary variable and the generic value 1.
		valueCtrl = optCheckbox(window, svc, {
			id: secondID,
			label: null,
			name: null,
			help: desc,
			variable: key,
			onPress: () => {
				const now = svc.getVar?.(key) ?? 0;
				if (also) svc.setVar?.(also, now);
				onChange?.(svc, now);
			},
		});
	} else if (control === "textedit") {
		// fake a TextEdit; replace with a GUIOPTControls method if it ever gets added
		const font = svc.getFont?.("NORMAL") ?? null;
		const [x, y] = [position.x + ROW.TEXT_X, position.y + ROW.TEXT_Y];
		const w = ROW.VALUE_W - ROW.TEXT_X;
		valueCtrl = createTextArea(window, secondID, x, y, w, ROW.H - ROW.TEXT_Y, font, svc);
		if (!valueCtrl) {
			Log(LogLevel.ERROR, "GUIOPTExtra", "AddKeyControls: text area {} is missing", secondID);
			return label;
		}
		if (!row.idle) valueCtrl.setFlags(TextAreaFlags.Editable, BitOp.OR); // IE_GUI_TEXTAREA_EDITABLE
		valueCtrl.setColor(row.idle ? UNUSED_COLOR : ColorWhitish, TA_COLOR_NORMAL);
		valueCtrl.setText(value ?? "");
		// OnChange (GUIOPTExtra.py:230): the text becomes the ini value. Port deviation
		// (rule 25, HIDDENOPT-2): upstream stores 0 while the field is empty, and a game speed of 0
		// stops the clock at the next start. A text that is no usable number leaves the value alone.
		if (!row.idle)
			valueCtrl.setAction(ControlAction.ValueChange, () => {
				const text = valueCtrl.queryText().trim();
				const number = Number(text);
				if (text !== "" && Number.isInteger(number) && number >= min) svc.setVar?.(key, number);
				else Log(LogLevel.DEBUG, "GUIOPTExtra", "{}: '{}' is not taken as a value", key, text);
			});
	} else {
		// GUIOPTExtra.py:216–218 — upstream prints; the port logs (rule 12).
		Log(
			LogLevel.WARNING,
			"GUIOPTExtra",
			"AddKeyControls: unhandled inimeta.2da control type: {}",
			control,
		);
		return label;
	}
	if (row.idle) {
		label.setTextColor(UNUSED_COLOR);
		greyOut(valueCtrl);
		return valueCtrl;
	}
	valueCtrl.setAction(ControlAction.HoverBegin, showHelp);
	if (control === "checkbox")
		label.setAction(ControlAction.Click, () => {
			valueCtrl.doToggle();
			valueCtrl.performAction();
		});
	return valueCtrl;
}

/** GUIOPTExtra.py:242–248 in the port's words, since its list is no longer the bare file. */
const HIDDEN_INTRO =
	"These settings have no page of their own. Point at one to see what it does.\nSome count only from the next start.";

/**
 * OpenINIConfigWindow (GUIOPTExtra.py:238–298) — the "Hidden options" window, built out of the
 * reused autopause window with the help area moved to the top. Port deviation (owner request,
 * HIDDENOPT-1): the keys stand in groups with headings, side by side, and then the groups
 * that go across all columns.
 */
export function openINIConfigWindow(svc = {}) {
	const groups = groupINIKeys(prepareINIKeyList(svc), svc);
	const ids = controlIds(svc);
	const screenW = svc.getSystemVariable?.(1) ?? 0;
	// A click counts at once, as on every options page. Port deviation (rule 25, HIDDENOPT-3): upstream's
	// Cancel (GUIOPTExtra.py:104) only closes the window, so what was clicked stayed until the next
	// start. Here it puts the values back.
	const shown = groups.flatMap(({ rows }) => rows).filter((row) => !row.idle);
	const before = new Map(
		shown
			.flatMap(({ key, also }) => (also ? [key, also] : [key]))
			.map((key) => [key, svc.getVar?.(key) ?? 0]),
	);
	const putBack = () => {
		for (const [key, value] of before) svc.setVar?.(key, value);
		for (const { key, onChange } of shown) onChange?.(svc, before.get(key));
	};
	// keep the done and cancel buttons, title label, textarea and associated scrollbar
	const window = prepareBlankWindow(
		"Hidden Options",
		HIDDEN_INTRO,
		[11, 14, 15, 16],
		[1, 16, 17],
		svc,
		putBack,
	);
	if (!window) return null;

	viewSetBackground(window, new Color(0, 0, 0, 235)); // the menu below must not show through the rows
	const middle = Math.trunc(screenW / 2);
	// GUIOPTExtra.py:260–266 — up to two columns on wide screens. Port deviation (rule 25, HIDDENCOL-1): three where they
	// fit, so that Done and Cancel of the longest list stand on a screen of 768 lines.
	const count = Math.min(3, Math.max(1, Math.trunc((screenW - 40) / (ROW_W + COLUMN_GAP))));
	const first = middle - Math.trunc((count * (ROW_W + COLUMN_GAP) - COLUMN_GAP) / 2);
	const columns = Array.from({ length: count }, (_, i) => first + i * (ROW_W + COLUMN_GAP));
	const helpTA = svc.getView?.("OPTHELP") ?? window.getControl(ids.help);
	if (helpTA) {
		const left = columns.length > 1 ? columns[0] : 10;
		helpTA.setFrame(new Region(left, 50, screenW - 2 * left, 58));
		helpTA.scrollTo(new Point(0, 0));
	}
	const rowsUsed = columns.map(() => 0); // names the controls of a column
	const addHeading = (column, y, title) => {
		const id = (column + 1) * 1000 + rowsUsed[column]++;
		const heading = addRowLabel(window, id, columns[column], y, ROW_W, title, svc);
		heading?.setTextColor(HEADING);
		heading?.setState(ButtonState.LOCKED);
	};
	const addRow = (column, y, row) => {
		const offset = { c: column + 1, r: rowsUsed[column]++ };
		addKeyControls(window, row, { x: columns[column], y }, offset, HIDDEN_INTRO, svc);
	};
	let y = 112; // title + help + gaps
	const narrow = groups.filter(({ wide }) => !wide);
	for (let i = 0; i < narrow.length; i += columns.length) {
		const band = narrow.slice(i, i + columns.length);
		for (const [column, { title, rows }] of band.entries()) {
			addHeading(column, y, title);
			for (const [index, row] of rows.entries()) addRow(column, y + (index + 1) * ROW.H, row);
		}
		y += (Math.max(...band.map(({ rows }) => rows.length)) + 1) * ROW.H + 10;
	}
	for (const { title, rows } of groups.filter(({ wide }) => wide)) {
		addHeading(0, y, title);
		const perColumn = Math.ceil(rows.length / columns.length);
		for (const [index, row] of rows.entries())
			addRow(Math.trunc(index / perColumn), y + ((index % perColumn) + 1) * ROW.H, row);
		y += (perColumn + 1) * ROW.H + 10;
	}

	// GUIOPTExtra.py:272–283 — the buttons rejoin at the bottom centre; a throwaway
	// control below them forces the scrollview to resize (a move alone does not).
	const yDone = y + 4;
	const done = window.getControl(isPST(svc) ? 16 : 11);
	const btnFrame = done?.frame ?? { w: 0, h: 0 };
	// Port deviation (rule 25, HIDDENBTN-1): Done is left of Cancel, as on every other page and as their
	// pictures are drawn, with the round corners outside. Upstream has them the other way round.
	if (done) setPos(done, middle - btnFrame.w - 10, yDone);
	const cancel = window.getControl(isPST(svc) ? 17 : 14);
	if (cancel) setPos(cancel, middle + 10, yDone);
	createButton(window, 123, 0, yDone + btnFrame.h + 5, 5, 5, svc);

	window.displayModal(ModalShadow.Gray);
	return window;
}

/**
 * OpenGUIEnhancementsWindow (GUIOPTExtra.py:300–387) — the seven GUIEnhancements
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
		// GUIOPTExtra.py:319–323 — PST and BG1 uppercase the caption
		titleControl.setText(
			isPST(svc) || isBG1(svc) ? "GEMRB GUI ENHANCEMENTS" : "GemRB GUI enhancements",
		);
	}

	const intro = "Here you can toggle various little improvements over the originals.";
	const help = window.getControl(ids.help);
	if (help) {
		showHint(help, intro, svc); // Literal default is passed directly to each buddy.
		viewAddAlias(help, "OPTHELP", 0, true);
	}
	// The intro is already set above (OptHelpText); OptDone/OptCancel never touch it.
	// The option helpers write their help to the OPTHELP textarea (GemRB.GetView("OPTHELP")).
	// Port deviation (ENHCANCEL-1): restore the live bit mask on Cancel, as the hidden options do.
	const editable = corrects(svc, "ENHCANCEL-1");
	const before = editable ? (svc.getOption("GUIEnhancements") ?? 0) : null;
	const page = { ...svc, helpControl: ids.help };
	showOptionsDialog(window, page, {
		done: ids.done,
		cancel: ids.cancel,
		help: null,
		onClose: () => closeConfigWindow(svc),
		onCancel: () => {
			if (editable) svc.setOption("GUIEnhancements", before);
		}, // GUIOPTExtra.py:348–349
	});

	// GUIOPTExtra.py:323–331 — PST's window ships only seven rows, so upstream creates the eighth
	// (checkbox + caption) in the second column before wiring them.
	if (isPST(svc)) {
		if (!createButton(window, ids["8"], 330, 319, 32, 32, svc))
			Log(
				LogLevel.ERROR,
				"GUIOPTExtra",
				"OpenGUIEnhancementsWindow: PST checkbox {} is missing",
				ids["8"],
			);
		if (!createButton(window, ids["8t"], 365, 319, 198, 32, svc))
			Log(
				LogLevel.ERROR,
				"GUIOPTExtra",
				"OpenGUIEnhancementsWindow: PST caption {} is missing",
				ids["8t"],
			);
	}

	const labelIds = [5, 6, 7, 8, 9, 11, 22, 27, 28, 31];
	const rows = ["1", "2", "3", "4", "5", "6", "7", "8"];
	for (const [index, row] of rows.entries()) {
		// GUICommonWindows.py:275–286: the portrait bar stays put at these widths.
		const disabled =
			ENHANCEMENTS[index].bit === GUI_ENHANCEMENTS.SNAP_PORTWIN &&
			editable &&
			(svc.getSystemVariable?.(1) ?? 0) <= 800;
		if (ids[row] == null || ids[`${row}t`] == null) {
			// rule 12: no control to hang the row on. Upstream would throw on the null.
			Log(
				LogLevel.ERROR,
				"GUIOPTExtra",
				"OpenGUIEnhancementsWindow: row {} has no control in this window",
				row,
			);
			continue;
		}
		const box = optCheckbox(window, page, {
			id: ids[row],
			label: ids[`${row}t`],
			name: ENHANCEMENTS[index].title,
			defaultHelp: intro,
			help: disabled
				? "Portrait snapping needs a view wider than 800 pixels."
				: ENHANCEMENTS[index].desc,
			variable: "GUIEnhancements",
			bit: ENHANCEMENTS[index].bit,
		});
		// Port deviation (ENHCANCEL-1): the name toggles the same bit as the gem,
		// like the Hidden options rows. The fixed row still explains itself.
		if (disabled) greyOut(box, window.getControl(labelIds[index] + LABEL));
		else if (editable && !ENHANCEMENTS[index].always)
			window.getControl(ids[`${row}t`])?.setAction(ControlAction.Click, () => {
				box.doToggle();
				box.performAction(ControlAction.Click);
			});
	}
	placePage(window, svc, "enhancements");

	// GUIOPTExtra.py:359–368 — the authored labels, then PST sets the button text.

	if (!isPST(svc)) {
		for (const [index, cid] of labelIds.entries()) {
			const label = window.getControl(cid + LABEL);
			const row = ENHANCEMENTS[index];
			if (label && row) label.setText(row.title);
		}
	}

	for (const [index, { always }] of ENHANCEMENTS.entries()) {
		const box = always ? window.getControl(ids[rows[index]]) : null;
		if (!box) continue;
		if (editable) box.bindDictVariable(null, box.getValue()); // Keep the fixed row lit on dictionary redraw.
		box.setState(ButtonState.SELECTED, false); // shown as on, and the stored bit stays as it is
		greyOut(box, isPST(svc) ? null : window.getControl(labelIds[index] + LABEL));
	}

	// GUIOPTExtra.py:370–387 — drop the entries the page does not use. IWD's window has
	// non-consecutive ids (three named controls), everything else drops the tail from 28, which is
	// where the unused controls begin now that row 8 owns 26/27 (DeleteControlsFrom at :392–398).
	if (isIWD1(svc) || isIWD2(svc)) {
		for (const cid of [26, 33, 36]) {
			if (window.getControl(cid)) deleteControl(window, cid, "GUIOPTExtra");
		}
	} else {
		for (let cid = 28; cid < 40; cid++) {
			if (window.getControl(cid)) deleteControl(window, cid, "GUIOPTExtra");
			if (window.getControl(cid + LABEL)) deleteControl(window, cid + LABEL, "GUIOPTExtra");
		}
	}

	window.displayModal(ModalShadow.Gray);
	return window;
}
