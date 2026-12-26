// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIOPT.py — the options pages (gameplay/graphics/sound).

import {
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getGuiDictionary, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction, WindowFlags } from "../core/GUI/Window.js";
import { AUTOPAUSE, applyTooltipDelay } from "../core/Interface.js";
import { GEMRB_VERSION } from "../core/InterfaceConfig.js";
import {
	controlSetVarAssoc,
	tableGetValue,
	textAreaSetOptions,
} from "../plugins/GUIScript/GUIScript.js";
import { closeContainerWindow } from "./Container.js";
import { isAnyEE, isBG1, isBG2, isBG2EE, isHOW, isIWD1, isIWD2 } from "./GameCheck.js";
import { createButton } from "./GUIClasses.js";
import {
	closeTopWindow,
	createTopWinLoader,
	openWindowOnce,
	returnToStart,
	toggleWindow,
} from "./GUICommonWindows.js";
import {
	optButton,
	optCheckbox,
	optHelpText,
	optRadio,
	optSlider,
	optUnused,
	PAUSE_PLACES,
	placeControls,
	showOptionsDialog,
} from "./GUIOPTControls.js";
import { addGemRBOptionsButton } from "./GUIOPTExtra.js";
import { openKeyOptions } from "./GUIOPTKeys.js";
import { openSaveWindow } from "./GUISAVE.js";

/** Dictionary variables used by the BG2 Gameplay and Autopause windows. */
export const gameplayOptionDefaults = Object.freeze({
	Tooltips: 50,
	// unhardcoded/shared/defaults.ini:367 — the shipped default is 15, not the 10 this
	// table used to carry (OPT-27-2, r2117).
	"Mouse Scroll Speed": 15,
	// Upstream's defaults.ini:54 says 64, past the end of the slider (KEYSCROLL-1; the vendored
	// table carries the same correction).
	"Keyboard Scroll Speed": 20,
	// Core Rules: the slider counts from 0. Upstream's defaults.ini:42 says 3, which is Hard
	// (DIFFSTART-2; the vendored table carries the same correction).
	"Difficulty Level": 2,
	"Always Dither": 0,
	Gore: 0,
	// The player turns it on; upstream's is on (INFRAOPT-1; the vendored table carries the same).
	Infravision: 0,
	Weather: 1,
	"Heal Party on Rest": 0,
	"Auto Pause State": 0,
	// unhardcoded/shared/defaults.ini:343 — centring is on by default.
	"Auto Pause Center": 1,
	"Effect Text Level": 126,
	"GUI Feedback Level": 5,
	"Locator Feedback Level": 2,
	"Volume Ambients": 100,
	"Volume SFX": 100,
	"Volume Voices": 100,
	"Volume Music": 100,
	"Volume Movie": 100,
	"Environmental Audio": 1,
	Subtitles: 0,
	"Attack Sounds": 1,
	Footsteps: 1,
	"Command Sounds Frequency": 2,
	"Selection Sounds Frequency": 2,
	"Brightness Correction": 0,
	"Gamma Correction": 0,
	BitsPerPixel: 16,
	"Full Screen": 0,
	"Translucent Shadows": 0,
	SoftMirrorBlt: 0,
	SoftSrcKeyBlt: 0,
	SoftBltFast: 0,
});

/** The seven rows every game binds (GUIOPT.py:392–398). The enemy/trap/spell/centre
 * rows differ per game family and are chosen in openAutopauseOptions below. */
const AUTO_PAUSE = [
	// button, buddy, name, help, AUTOPAUSE bit
	[1, 17, 17155, 18032, AUTOPAUSE.HIT],
	[2, 18, 17156, 18033, AUTOPAUSE.WOUNDED],
	[3, 19, 17157, 18034, AUTOPAUSE.DEAD],
	[4, 20, 17158, 18035, AUTOPAUSE.ATTACKED],
	[5, 21, 17159, 18036, AUTOPAUSE.UNUSABLE],
	[13, 22, 17160, 18037, AUTOPAUSE.NOTARGET],
	[25, 24, 10639, 10640, AUTOPAUSE.ENDROUND],
];

/** InitOptionsWindow (GUIOPT.py:32–101) — every game but PST (pst/GUIOPT.py). */
export function bindOptionsWindow(window, svc) {
	// GUIOPT.py:35 — `Container.CloseContainerWindow()` is the **first** statement, so a
	// loot window that is still up closes (chest window, MSGWIN/ACTWIN hidden, close
	// sound) before the options frame appears. The port skipped it, leaving the chest open
	// underneath the new page (GUIOPT-1). pst/GUIOPT.js:104 already had it.
	closeContainerWindow(svc);
	const returnButton = optButton(window, svc, 11, 10308, () => window.close());
	returnButton?.makeEscape?.(); // GUIOPT.py:41 — Button.MakeEscape()
	optButton(window, svc, 10, 13731, () => openQuitMsgWindow(svc));
	// LoadGamePress (GUIOPT.py:454–456) — hand the next GUI script over to GUILOAD;
	// Interface::SetNextScript (:4238–4242) raises QF_CHANGESCRIPT and the flag pump
	// loads+runs it (Interface.cpp:889–893). W10-GUISB-4.
	optButton(window, svc, 5, 13729, () => {
		// LoadGamePress (GUIOPT.py:454–456) is the bare hand-off — `GemRB.SetNextScript
		// ("GUILOAD")`. Interface::SetNextScript (:4238–4242) raises QF_CHANGESCRIPT and
		// the flag pump loads+runs the script (Interface.cpp:889–893), so the engine's
		// own GUILOAD window opens; an interim revision instead read an invented
		// `svc.openLoadWindow` host member (r2092).
		if (typeof svc.setNextScript !== "function") {
			Log(LogLevel.ERROR, "GUIOPT", "LoadGamePress: GemRB.SetNextScript is not available");
			return;
		}
		svc.setNextScript("GUILOAD");
	});
	// OpenSaveMsgWindow (GUIOPT.py:446–451) — a plain save: clear the quit-after arm,
	// then open the ported GUISAVE window itself.
	optButton(window, svc, 6, 13730, () => {
		svc.gs?.setVar?.("QuitAfterSave", 0);
		openSaveWindow(svc);
	});
	optButton(window, svc, 7, 17162, () => openVideoOptions(svc));
	optButton(window, svc, 8, 17164, () => openAudioOptions(svc));
	optButton(window, svc, 9, 17165, () => openGameplayOptions(svc));
	// GUIOPT.py:73–74 — the version label; `GemRB.Version` upstream (FA-45, VERNAME-1).
	window.getControl(0x1000000b)?.setText(GEMRB_VERSION);
	if (isBG2EE(svc)) placeControls(window, MENU_PLACES);
	// GUIOPT.py:76–86 — IWD2's in-game options add the keyboard and movies buttons. The port
	// skipped this branch, so both stayed authored but unbound (CHU-70).
	if (isIWD2(svc)) {
		optButton(window, svc, 13, 33468, () => openKeyOptions(svc));
		optButton(window, svc, 14, 15415, () => openMovieWindow(svc));
	}

	// GemRB extras (GUIOPT.py:88–101). The frame comes from the Return button, or
	// from IWD2's Movies button, and each game supplies its own sprite and cycle;
	// BG2:EE reparents the result inside AddGemRBOptionsButton itself (:48–50).
	let frame = window.getControl(11)?.frame ?? null;
	if (isIWD2(svc)) frame = window.getControl(14)?.frame ?? frame;
	if (!frame) {
		Log(
			LogLevel.WARNING,
			"GUIOPT",
			"InitOptionsWindow: no anchor frame for the GemRB options button",
		);
		return;
	}
	if (isIWD2(svc)) addGemRBOptionsButton(window, frame, 0, 110, "GBTNLRG2", 0, svc);
	else if (isBG2(svc)) addGemRBOptionsButton(window, frame, 0, -40, "GUBOTC", 1, svc);
	else if (isAnyEE(svc)) addGemRBOptionsButton(window, frame, 0, -50, "GUIOSTCL", 0, svc);
	else if (isBG1(svc)) addGemRBOptionsButton(window, frame, 0, 55, "BIGBUTT", 0, svc);
	else if (isIWD1(svc)) addGemRBOptionsButton(window, frame, 0, 50, "STONEOPT", 1, svc);
}

/** ToggleOptionsWindow (GUIOPT.py:104) — top window 2, pausing. The pressed
 * option button arrives through the keymap's RunFunction seam (GUIScript.cpp
 * passes it); GUIOPT.py declares none, but CreateTopWinLoader's closure takes it
 * for OPTBTN. */
export function toggleOptionsWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIOPT",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => bindOptionsWindow(window, svc),
		null,
		true,
	)(button);
}

/** OpenOptionsWindow (GUIOPT.py:105) — open once, pausing. */
export function openOptionsWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIOPT",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => bindOptionsWindow(window, svc),
		null,
		true,
	)(button);
}

/** GUIOPT.py:30 — the module-level `QuitMsgWindow` handle. Upstream returns early while
 * it is set (`:483–484`), so a second AskAndExit (Options → Quit Game, then the hotkey)
 * cannot stack a second dialog on the first (GUIOPT-2). */
let quitMsgWindow = null;

/** OpenQuitMsgWindow (GUIOPT.py:480–516, called via RunFunction from
 * Interface::AskAndExit, Interface.cpp:1102): Save / Quit / Cancel confirmation. */
export function openQuitMsgWindow(svc) {
	if (quitMsgWindow) return; // GUIOPT.py:483–484
	const window = svc.loadWindow(5, "GUIOPT"); // GUIOPT.py:486
	if (!window) return;
	quitMsgWindow = window;
	window.setFlags(WindowFlags.Borderless, BitOp.OR);
	// CloseQuitMsgWindow (GUIOPT.py:517–525) — AskAndExit resets whenever the
	// quit dialog closes, whatever the choice, and the handle is cleared so the next
	// request opens a fresh dialog.
	// A JS reference stays truthy after an external close (GUIOPT.py:483–484).
	const release = () => {
		if (quitMsgWindow !== window) return;
		quitMsgWindow = null;
		svc.gs?.setVar?.("AskAndExit", 0);
	};
	window.setEventHandler?.(WindowAction.Closed, release);
	const closeQuitMsg = () => {
		release();
		window.close();
	};
	optButton(window, svc, 0, 15589, () => {
		// SaveGamePress (GUIOPT.py:459–464): CloseQuitMsgWindow, arm the GUI variable,
		// then open GUISAVE itself. CloseSaveWindow (GUISAVE.py:311–318) consumes it.
		// The engine's own save window — not a host hook — is what makes
		// "Save and Quit" reach CloseSaveWindow at all (W10-GUISB-7).
		closeQuitMsg();
		svc.gs?.setVar?.("QuitAfterSave", 1);
		if (!openSaveWindow(svc)) svc.gs?.setVar?.("QuitAfterSave", 0);
	});
	/** QuitGamePress (GUIOPT.py:466–476) — with AskAndExit armed (a second ctrl-C /
	 * quit request, Interface.cpp:1988–2007) it leaves GemRB; otherwise it closes the
	 * dialog and the current top window, ends the session and returns to Start. */
	const quitGamePress = () => {
		if (Number(svc.getVar?.("AskAndExit") ?? 0) === 1) {
			svc.quit?.(); // GemRB.Quit → QF_EXITGAME (GUIScript.cpp:3796–3800)
			return;
		}
		closeQuitMsg();
		closeTopWindow(svc); // GUICommonWindows.CloseTopWindow
		returnToStart(svc);
	};
	optButton(window, svc, 1, 15417, quitGamePress).makeDefault();
	optButton(window, svc, 2, 13727, closeQuitMsg).makeEscape();
	// GUIOPT.py:492–495 — Save is enabled only while a game (GC view) exists.
	window
		.getControl(0)
		?.setState(svc.getView?.("GC") ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	window.getControl(3)?.setText(svc.getString(16456));
	window.displayModal(ModalShadow.Gray);
}

/**
 * ^OptHelpText per page — GUIOPT.py's first statement after LoadWindow (`:138`, `:214`,
 * `:248`, `:300`, `:349`, `:386`): it registers the OPTHELP alias on the page's own help
 * textarea and writes the page's default strref into it. The control helpers then read the
 * alias (`GemRB.GetView("OPTHELP")`, GUIOPTControls.py:36,88,159), which is how the
 * sub-pages find the textarea without being told a control id.
 * @param {object} svc the GUI-script facade
 * @param {object} window the page's loaded window
 * @param {number} textId the page's help textarea control id
 * @param {number} strref the page's default help strref
 * @returns {object} `svc`, for the helpers that still take the facade bag
 */
function optHelp(svc, window, textId, strref) {
	optHelpText(window, svc, textId, strref);
	return svc;
}

/** OpenGameplayOptionsWindow (GUIOPT.py:292–344). Changes take effect as controls move. */
export function openGameplayOptions(svc) {
	const window = svc.loadWindow(8, "GUIOPT"); // GUIOPT.py:296
	viewAddAlias(window, "SUB_WIN", 0); // GUIOPT.py:297
	window.setFlags(WindowFlags.Borderless, BitOp.OR); // GUIOPT.py:298
	// GUIOPT.py:300 — OptHelpText(40, 18042) registers the OPTHELP alias and seeds the text;
	// the helpers below read it back through GemRB.GetView, as upstream does (:138,:159).
	const controls = optHelp(svc, window, 40, 18042);
	// The sliders' OnChange actions (GUIOPTControls.py:40–45). DisplayHelpTooltipDelay
	// (GUIOPT.py:330–333) shows the help text and then calls
	// GemRB.UpdateTooltipDelay (GUIScript.cpp:11494–11499) →
	// Interface::ApplyTooltipDelay (Interface.cpp:4259–4276), so a moved slider
	// takes effect without closing the window.
	const sliderActions = {
		Tooltips: (show) => {
			show();
			applyTooltipDelay();
		},
		// DisplayHelpMouseScrollingSpeed (`GUIOPT.py:335–338`): the help text, then
		// `GemRB.SetMouseScrollSpeed(GemRB.GetVar("Mouse Scroll Speed"))` →
		// `Interface::SetMouseScrollSpeed` (`Interface.cpp:3541–3544`). The row had no action at all
		// and the live speed was delivered by a name-keyed branch in `setGameplayOption` instead
		// (round-53 OPT53-6).
		"Mouse Scroll Speed": (show) => {
			show();
			// `GemRB.SetMouseScrollSpeed` is a façade binding, like `SetGamma` above; a harness
			// that omits it says so instead of dropping the write (rule 12).
			if (typeof svc.SetMouseScrollSpeed !== "function") {
				Log(LogLevel.ERROR, "GUIOPT", "DisplayHelpMouseScrollingSpeed: no SetMouseScrollSpeed");
				return;
			}
			if (typeof svc.getVar !== "function") {
				Log(LogLevel.ERROR, "GUIOPT", "DisplayHelpMouseScrollingSpeed: no GemRB.GetVar");
				return;
			}
			svc.SetMouseScrollSpeed(Number(svc.getVar("Mouse Scroll Speed")) || 0);
		},
	};
	for (const [id, label, name, help, variable, factor] of [
		[1, 21, 17143, 18017, "Tooltips", 10],
		[2, 22, 17144, 18018, "Mouse Scroll Speed", 5],
		[3, 23, 17145, 18019, "Keyboard Scroll Speed", 5],
		[12, 24, 13911, 18020, "Difficulty Level", 1],
	]) {
		optSlider(window, controls, {
			id,
			label,
			name,
			help,
			variable,
			factor,
			// GUIOPT.py:310–313 — Nightmare Mode locks the difficulty slider.
			enabled: id !== 12 || svc.getVar?.("Nightmare Mode") !== 1,
			onChange: sliderActions[variable] ?? null,
		});
	}
	if (isBG2EE(svc)) placeControls(window, GAMEPLAY_PLACES);
	if (svc.isEE) {
		// Port addition (HEADLINE-1): GUIOPT.CHU hangs these four captions under their sliders.
		for (const id of [0x10000007, 0x10000008, 0x10000009, 0x1000000c])
			window.getControl(id)?.setAlignment(IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_MIDDLE);
	}
	optCheckbox(window, controls, {
		id: 14,
		label: 25,
		name: 13697,
		help: 18021,
		variable: "Always Dither",
	});
	optCheckbox(window, controls, {
		id: 19,
		label: 27,
		name: 17182,
		help: 18023,
		variable: "Gore",
	});
	optCheckbox(window, controls, {
		id: 42,
		label: 44,
		name: 11795,
		help: 11797,
		variable: "Infravision",
	});
	optCheckbox(window, controls, {
		id: 47,
		label: 46,
		name: 20618,
		help: 20619,
		variable: "Weather",
	});
	// GUIOPT.py:319–322 — BG2/EE rest heals the party, IWD1/IWD2 raises the maximum HP
	// instead (a different control buddy and strrefs).
	if (isBG2(svc) || isAnyEE(svc)) {
		optCheckbox(window, controls, {
			id: 50,
			label: 48,
			name: 2241,
			help: 2242,
			variable: "Heal Party on Rest",
		});
	} else if (isIWD1(svc) || isIWD2(svc)) {
		optCheckbox(window, controls, {
			id: 50,
			label: 49,
			name: 17378,
			help: 15136,
			variable: "Maximum HP",
		});
	}
	optButton(window, svc, 5, 17163, () => openFeedbackOptions(svc));
	// GUIOPT.py:326–327 — the Hotkey page only exists for BG2 and the EE installs. Its window is
	// upstream's TODO (:528–531); GUIOPTKeys.js has the port's.
	if (isBG2(svc) || isAnyEE(svc)) optButton(window, svc, 51, 816, () => openKeyOptions(svc));
	optButton(window, svc, 6, 17166, () => openAutopauseOptions(svc));
	window.setEventHandler(WindowAction.Closed, svc.saveConfig);
	showOptionsDialog(window, controls, { done: 7, cancel: 20, help: 18042 });
}

/** SetGfxCorrection (GUIOPT.py:194–200; ranges per the comment at :191–193) — the engine wants gamma 0–5 and brightness
 * 0–40; HoW and IWD2 author 10/11-tick contrast sliders, so their value is halved. */
export function setGfxCorrection(svc) {
	const brightness = svc.getOption("Brightness Correction") ?? 0;
	let gamma = svc.getOption("Gamma Correction") ?? 0;
	if (isHOW(svc) || isIWD2(svc)) gamma = Math.trunc(gamma / 2);
	if (typeof svc.SetGamma !== "function") {
		Log(LogLevel.ERROR, "GUIOPT", "SetGfxCorrection: GemRB.SetGamma is unavailable");
		return;
	}
	svc.SetGamma(brightness, gamma);
}

/**
 * Port deviation (owner request, rule 25; DEADOPT-1): settings of BG2:EE's Graphics page that mean nothing here, and
 * that upstream leaves dead. They are shown gray. Each row: control, caption, the button over it, the game's
 * own description, and why it is not used. Two rows have no such button in the file and get one.
 */
const VIDEO_UNUSED = [
	[3, 0x10000001, 35, 17203, "Not used here: set the brightness on your screen."],
	[22, 0x10000016, 36, 17204, "Not used here: texts keep the size their windows were made for."],
	[13, 12, 16, 93703, "Not used here: the game always draws its own cursor."],
	[14, 0x10000017, 17, null, "Not used here: the picture is fitted to the screen as a whole."],
];

function showUnusedVideoOptions(window, svc) {
	for (const [id, label, buddy, about, why] of VIDEO_UNUSED) {
		const caption = window.getControl(label);
		if (caption && !window.getControl(buddy)) {
			const { x, y, w, h } = caption.frame;
			createButton(window, buddy, x, y, w, h, svc);
		}
		const help = about === null ? why : `${svc.getString(about)}\n\n${why}`;
		optUnused(window, svc, { id, label, buddy, help });
	}
}

/** OpenVideoOptionsWindow (GUIOPT.py:131–174). EE wires only Full Screen; the
 * classic brightness/gamma/BPP/blit controls persist for a future video consumer. */
export function openVideoOptions(svc) {
	const window = svc.loadWindow(6, "GUIOPT"); // GUIOPT.py:134
	viewAddAlias(window, "SUB_WIN", 0); // GUIOPT.py:135
	window.setFlags(WindowFlags.Borderless, BitOp.OR); // GUIOPT.py:136
	const controls = optHelp(svc, window, 33, 18038); // GUIOPT.py:138
	if (!svc.isEE) {
		optSlider(window, controls, {
			id: 3,
			label: 35,
			name: 17129,
			help: 17203,
			variable: "Brightness Correction",
			factor: 4,
			// DisplayHelpBrightness (GUIOPT.py:183–185): help text, then SetGfxCorrection.
			onChange: (show) => {
				show();
				setGfxCorrection(svc);
			},
		});
		optSlider(window, controls, {
			id: 22,
			label: 36,
			name: 17128,
			help: 17204,
			variable: "Gamma Correction",
			// DisplayHelpContrast (GUIOPT.py:187–189).
			onChange: (show) => {
				show();
				setGfxCorrection(svc);
			},
		});
		for (const [id, value] of [
			[5, 16],
			[6, 24],
			[7, 32],
		]) {
			optRadio(window, controls, {
				id,
				label: 37,
				help: 17205,
				defaultHelp: 18038,
				variable: "BitsPerPixel",
				value,
				// GUIOPT.py:153–155,180–182 — DisplayHelpBPP and the buddy share 17205.
			});
		}
	}
	optCheckbox(window, controls, {
		id: 9,
		label: svc.isEE ? 15 : 38,
		name: 17131,
		help: 18000,
		variable: "Full Screen",
		// DisplayHelpFullScreen (GUIOPT.py:176–178): GemRB.SetFullScreen(GetVar("Full Screen"))
		// → Video::SetFullscreenMode (GUIScript.cpp:11518–11524).
		onPress: () => svc.setFullScreen?.(svc.getOption("Full Screen") & 1),
	});
	if (!svc.isEE) {
		optCheckbox(window, controls, {
			id: 51,
			label: 50,
			name: 20617,
			help: 20620,
			variable: "Translucent Shadows",
		});
		optCheckbox(window, controls, {
			id: 40,
			label: 44,
			name: 17134,
			help: 15135,
			variable: "SoftMirrorBlt",
		});
		optCheckbox(window, controls, {
			id: 41,
			label: 46,
			name: 17136,
			help: 18006,
			variable: "SoftSrcKeyBlt",
		});
		optCheckbox(window, controls, {
			id: 42,
			label: 48,
			name: 17135,
			help: 18007,
			variable: "SoftBltFast",
		});
	}
	// GUIOPT.py:165–168 — "maybe not present in original iwd, but definitely in how".
	if (isIWD1(svc) || isIWD2(svc)) {
		optCheckbox(window, controls, {
			id: 56,
			label: 52,
			name: 14447,
			help: 15141,
			variable: "TranslucentBlt",
		});
		optCheckbox(window, controls, {
			id: 57,
			label: 54,
			name: 14578,
			help: 18004,
			variable: "StaticAnims",
		});
	}
	// GUIOPT.py:127–141 — either button persists the live changes.
	if (isBG2EE(svc)) showUnusedVideoOptions(window, svc);
	showOptionsDialog(window, controls, {
		done: 21,
		cancel: 32,
		help: 18038,
		onClose: svc.saveConfig,
	});
}

const label = (id) => 0x10000000 + id;
/** The version stands between the title and the ring, not on the picture inside. */
const MENU_PLACES = [[label(11), null, 148]];
/** Four sliders at one distance; the right column's boxes as close to their names as the left ones. */
const GAMEPLAY_PLACES = [
	...[
		[1, 21, 7, 142],
		[3, 23, 9, 182],
		[2, 22, 8, 222],
		[12, 24, 12, 262],
	].flatMap(([slider, buddy, name, y]) => [
		[slider, null, y],
		[buddy, 58, y],
		[label(name), 58, y],
	]),
	[19, 648, null],
	[42, 648, null],
	[50, 648, 386],
];
const FEEDBACK_PLACES = [[9, 412, null]];
/** Both groups of buttons on one line, and everything in the middle of the box. */
const VOICE_PLACES = [
	...[5, 6, 7].map((id) => [id, null, 159]),
	...[20, 18, 19, label(14), label(15), label(16)].map((id) => [id, null, 153]),
	...[21, 57, label(54), label(55)].map((id) => [id, null, 258]),
	...[
		[8, 58, 48, 60, 312],
		[9, 59, 49, 61, 354],
		[10, 60, 50, 62, 396],
	].flatMap(([left, right, leftName, rightName, y]) => [
		[left, null, y],
		[right, null, y],
		[label(leftName), null, y - 1],
		[label(rightName), null, y - 1],
	]),
];

/**
 * Port deviation (owner request, rule 25; SOUNDPAGE-1): the Enhanced Edition's file puts the button "Character
 * Sounds" into the box of the description, right on its first line. The sliders move up a little, the button goes below them,
 * and the description gets the whole box, as on the other pages.
 */
export function arrangeSoundPage(window) {
	const rows = [1, 2, 3, 4, 22, 16, 17, 18, 19, 20];
	const labels = [0x1000000a, 0x1000000b, 0x1000000c, 0x1000000d, 0x10000016];
	const place = (id, change) => {
		const control = window.getControl(id);
		if (!control) return;
		const { x, y, w, h } = control.frame;
		const at = { x, y, w, h, ...change(control.frame) };
		control.setFrame(new Region(at.x, at.y, at.w, at.h));
	};
	for (const id of [...rows, ...labels]) place(id, ({ y }) => ({ y: y - 14 }));
	place(13, () => ({ y: 408 }));
	place(14, () => ({ x: 116, y: 487, w: 619, h: 124 }));
	place(15, () => ({ y: 485, h: 124 }));
}

/** OpenAudioOptionsWindow (GUIOPT.py:208–238): update the active ambient
 * sources and music stream when their slider values change. */
export function openAudioOptions(svc) {
	const window = svc.loadWindow(7, "GUIOPT"); // GUIOPT.py:211
	viewAddAlias(window, "SUB_WIN", 0); // GUIOPT.py:212
	window.setFlags(WindowFlags.Borderless, BitOp.OR); // GUIOPT.py:213
	if (isBG2EE(svc)) arrangeSoundPage(window);
	const controls = optHelp(svc, window, 14, 18040); // GUIOPT.py:214
	for (const [id, label, name, help, variable, liveVolume] of [
		[1, 16, 16514, 18008, "Volume Ambients", 2],
		[2, 17, 16515, 18009, "Volume SFX"],
		[3, 18, 16512, 18010, "Volume Voices"],
		[4, 19, 16511, 18011, "Volume Music", 1],
		[22, 20, 16546, 18012, "Volume Movie"],
	]) {
		optSlider(window, controls, {
			id,
			label,
			name,
			help,
			variable,
			factor: 10,
			onChange: liveVolume
				? (show) => {
						show(); // GUIOPT.py:232–238 — UpdateVolume follows the help update.
						if (svc.updateVolume) svc.updateVolume(liveVolume);
						else Log(LogLevel.WARNING, "GUIOPT", "{}: UpdateVolume is unavailable", variable);
					}
				: null,
		});
	}
	// Environmental Audio is classic-only (GUIOPT.py:227–228).
	if (window.getControl(26)) {
		optCheckbox(window, controls, {
			id: 26,
			label: 28,
			name: 20689,
			help: 18022,
			variable: "Environmental Audio",
		});
	}
	// Character Sounds (GUIOPT.py:218,242–282).
	optButton(window, svc, 13, 17778, () => openCharacterSoundsWindow(svc));
	showOptionsDialog(window, controls, {
		done: 24,
		cancel: 25,
		help: 18040,
		onClose: svc.saveConfig,
	});
}

/** OpenCharacterSoundsWindow (GUIOPT.py:242–282). */
export function openCharacterSoundsWindow(svc) {
	const window = svc.loadWindow(12, "GUIOPT"); // GUIOPT.py:245
	viewAddAlias(window, "SUB_WIN", 1); // GUIOPT.py:246
	window.setFlags(WindowFlags.Borderless, BitOp.OR); // GUIOPT.py:247
	if (isBG2EE(svc)) placeControls(window, VOICE_PLACES);
	const controls = optHelp(svc, window, 16, 18041); // GUIOPT.py:248
	for (const [id, label, name, help, variable] of [
		[5, 20, 17138, 18015, "Subtitles"],
		[6, 18, 17139, 18013, "Attack Sounds"],
		[7, 19, 17140, 18014, "Footsteps"],
	]) {
		optCheckbox(window, controls, { id, label, name, help, variable });
	}
	const showHelp = (help) => () => window.getControl(16).setText(svc.getString(help));
	for (const [id, value] of [
		[8, 3],
		[9, 2],
		[10, 1],
	]) {
		optRadio(window, controls, {
			id,
			label: 21,
			variable: "Command Sounds Frequency",
			value,
			action: showHelp(18016),
		});
	}
	for (const [id, value] of [
		[58, 3],
		[59, 2],
		[60, 1],
	]) {
		optRadio(window, controls, {
			id,
			label: 57,
			variable: "Selection Sounds Frequency",
			value,
			action: showHelp(11352),
		});
	}
	showOptionsDialog(window, controls, { done: 24, cancel: 25, help: 18041 });
}

/** OpenFeedbackOptionsWindow (GUIOPT.py:342–371): Effect Text Level bits + feedback sliders. */
export function openFeedbackOptions(svc) {
	const window = svc.loadWindow(9, "GUIOPT"); // GUIOPT.py:345
	viewAddAlias(window, "SUB_WIN", 1); // GUIOPT.py:346
	window.setFlags(WindowFlags.Borderless, BitOp.OR); // GUIOPT.py:347
	if (isBG2EE(svc)) placeControls(window, FEEDBACK_PLACES);
	const controls = optHelp(svc, window, 28, 18043); // GUIOPT.py:349
	// Circle Feedback displays GUI Feedback Level - 1 (GUIOPT.py:351,375).
	const circleFeedback = "Circle Feedback";
	getGuiDictionary().set(circleFeedback, (svc.getOption("GUI Feedback Level") ?? 1) - 1);
	optSlider(
		window,
		{ ...controls, getOption: () => getGuiDictionary().get(circleFeedback) },
		{
			id: 8,
			label: 30,
			name: 13688,
			help: 18024,
			variable: circleFeedback,
			onChange: (show) => {
				show();
				svc.setOption("GUI Feedback Level", getGuiDictionary().get(circleFeedback) + 1);
			},
		},
	);
	optSlider(window, controls, {
		id: 9,
		label: 31,
		name: 17769,
		help: 18025,
		variable: "Locator Feedback Level",
	});
	// to-hit, combat, actions, states, selection, misc (GUIOPT.py:360–366)
	for (const [id, label, name, help, bit] of [
		[10, 32, 17149, 18026, 1],
		[11, 33, 17150, 18027, 2],
		[12, 34, 17151, 18028, 4],
		[13, 35, 17152, 18029, 8],
		[14, 36, 17181, 18030, 16],
		[15, 37, 17153, 18031, 32],
	]) {
		optCheckbox(window, controls, { id, label, name, help, variable: "Effect Text Level", bit });
	}
	// GUIOPT.py:365–366 — PST's bit 64 is forced on ("let's just ensure it is set"): the
	// display code reads it as a capability gate, not a user choice.
	// Port addition (rule 25, DEADOPT-1): two switches of the Enhanced Edition that upstream leaves dead.
	if (isBG2EE(svc)) {
		optCheckbox(window, controls, {
			id: 38,
			label: 39,
			name: 77524,
			help: 77525,
			variable: "Colored Markers",
		});
		optCheckbox(window, controls, {
			id: 41,
			label: 40,
			name: 102476,
			help: 102477,
			variable: "Enable Confirmation",
		});
	}
	svc.setOption("Effect Text Level", (Number(svc.getOption("Effect Text Level") ?? 0) | 64) >>> 0);
	showOptionsDialog(window, controls, { done: 26, cancel: 27, help: 18043 });
}

/** OpenAutopauseOptionsWindow (GUIOPT.py:379–412) — reached from the gameplay page
 * (control 6) and through RunFunction, like the other option pages. */
export function openAutopauseOptions(svc) {
	const window = svc.loadWindow(10, "GUIOPT"); // GUIOPT.py:382
	viewAddAlias(window, "SUB_WIN", 1); // GUIOPT.py:383
	window.setFlags(WindowFlags.Borderless, BitOp.OR); // GUIOPT.py:384
	if (isBG2EE(svc)) placeControls(window, PAUSE_PLACES);
	const controls = optHelp(svc, window, 15, 18044); // GUIOPT.py:386
	const pauseRow = ([id, label, name, help, flag]) =>
		optCheckbox(window, controls, {
			id,
			label,
			name,
			help,
			variable: "Auto Pause State",
			bit: 1 << flag,
		});
	for (const row of AUTO_PAUSE) pauseRow(row);
	if (isIWD1(svc) || isIWD2(svc)) {
		// GUIOPT.py:399–403 — the IWD windows carry their own enemy/trap/spell ids and
		// a different centre checkbox (33/34).
		pauseRow([30, 31, 23516, 23514, AUTOPAUSE.ENEMY]);
		pauseRow([26, 28, 16519, 18560, AUTOPAUSE.TRAP]);
		pauseRow([36, 37, 26310, 26311, AUTOPAUSE.SPELLCAST]);
		optCheckbox(window, controls, {
			id: 33,
			label: 34,
			name: 10574,
			help: 24888,
			variable: "Auto Pause Center",
		});
	} else if (window.getControl(26)) {
		// GUIOPT.py:404–405 — the non-IWD windows that still have control 26.
		pauseRow([26, 27, 23516, 23514, AUTOPAUSE.ENEMY]);
	}
	if (isBG2(svc) || isAnyEE(svc)) {
		// GUIOPT.py:406–409.
		pauseRow([31, 33, 31875, 31872, AUTOPAUSE.SPELLCAST]);
		pauseRow([34, 30, 57354, 58171, AUTOPAUSE.TRAP]);
		optCheckbox(window, controls, {
			id: 37,
			label: 36,
			name: 10574,
			help: 10571,
			variable: "Auto Pause Center",
		});
	}
	showOptionsDialog(window, controls, { done: 11, cancel: 14, help: 18044 });
}

/** GUIOPT.py's module globals for the movies page (:423). */
let movieTextArea = null;
let moviesTable = null;

/** MoviePlayPress (GUIOPT.py:416–418) — upstream indexes the MOVIDESC rows with the list's
 * position directly, not by walking the enabled rows as GUIMOVIE.PlayPress does; kept. */
function moviePlayPress(svc) {
	if (!moviesTable) {
		Log(LogLevel.ERROR, "GUIOPT", "MoviePlayPress: no MOVIDESC table");
		return;
	}
	const movie = moviesTable.getRowName(Number(svc.getVar?.("MovieIndex") ?? 0));
	if (!movie) {
		Log(
			LogLevel.WARNING,
			"GUIOPT",
			"MoviePlayPress: no MOVIDESC row {}",
			svc.getVar?.("MovieIndex"),
		);
		return;
	}
	svc.playMovie?.(movie, 1);
}

/**
 * OpenMovieWindow (GUIOPT.py:422–443) — "for iwd2 only, the rest use GUIMOVIE" (:420). It is not a
 * copy of GUIMOVIE.OnLoad: window 2 rather than 0, a borderless SUB_WIN shown as a gray modal,
 * and its own play handler. The port used to call GUIMOVIE.onLoad, which opened the
 * start-screen window instead (CHU-70).
 */
export function openMovieWindow(svc) {
	const window = svc.loadWindow?.(2, "GUIMOVIE") ?? null; // :425
	if (!window) {
		Log(LogLevel.ERROR, "GUIOPT", "OpenMovieWindow: GUIMOVIE window 2 failed to load");
		return null;
	}
	viewAddAlias(window, "SUB_WIN", 0); // :426
	window.setFlags(WindowFlags.Borderless, BitOp.OR); // :427
	movieTextArea = window.getControl(0);
	const playButton = window.getControl(2);
	const creditsButton = window.getControl(3);
	const doneButton = window.getControl(4);
	moviesTable = svc.loadTable?.("MOVIDESC") ?? null; // :432
	if (!moviesTable) Log(LogLevel.ERROR, "GUIOPT", "OpenMovieWindow: MOVIDESC table missing");
	// :433–434 — the enabled movies, listed by their description strref.
	const opts = [];
	for (let i = 0; i < (moviesTable?.getRowCount() ?? 0); i++) {
		if (Number(svc.getVar?.(moviesTable.getRowName(i)) ?? 0) === 1)
			opts.push(tableGetValue(moviesTable, i, 0));
	}
	if (movieTextArea) {
		textAreaSetOptions(svc.gs ?? svc, movieTextArea, opts);
		controlSetVarAssoc(svc.gs ?? svc, movieTextArea, "MovieIndex", 0);
	} else {
		Log(LogLevel.ERROR, "GUIOPT", "OpenMovieWindow: GUIMOVIE 2 has no list (control 0)");
	}
	playButton?.setText(svc.getString(17318)); // :435
	creditsButton?.setText(svc.getString(15591)); // :436
	doneButton?.setText(svc.getString(11973)); // :437
	playButton?.setAction(ControlAction.Click, () => moviePlayPress(svc)); // :438
	creditsButton?.setAction(ControlAction.Click, () => svc.playMovie?.("CREDITS")); // :439
	doneButton?.setAction(ControlAction.Click, () => window.close()); // :440
	window.displayModal(ModalShadow.Gray); // :441
	return window;
}
