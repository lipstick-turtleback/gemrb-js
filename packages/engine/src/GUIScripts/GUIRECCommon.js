// SPDX-License-Identifier: GPL-2.0-or-later

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import {
	getScriptingView,
	registerScriptableControl,
	viewAddAlias,
} from "../core/GUI/GUIScriptInterface.js";
import { TextArea } from "../core/GUI/TextArea.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { RESOURCE_DIRECTORY } from "../core/Interface.js";
import { ieStrRef } from "../core/ie_types.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Verbal } from "../core/Scriptable/Actor.js";
import { SCR } from "../core/Scriptable/Scriptable.js";
import { IE } from "../includes/ie_stats.js";
import { SClassID } from "../includes/SClassID.js";
import { textAreaListResources } from "../plugins/GUIScript/GUIScript.js";

import { openPortraitWindow } from "./GUIPortraitCommon.js";
import { colorStatsFromPC, openPaperDollWindow } from "./PaperDoll.js";

const DEFAULT_BIOGRAPHY = 33347;

function bindButton(window, id, text, onPress) {
	const button = window.getControl(id);
	button?.setText(text);
	if (onPress) button?.setAction(ControlAction.Click, onPress);
	return button;
}

/** OpenCustomizeWindow (GUIRECCommon.py:54–113). Buttons enable only for an
 * exportable character; the portrait/sound/script sub-windows (:115–128) are
 * pending, so their presses log instead of doing nothing. */
export function openCustomizeWindow(actor, services) {
	const { loadWindow, getString, createString, isIWD2, isBG1, isPST } = services;
	const exportable = Boolean(actor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE);
	// The SCRPDESC table rides the script sub-window (:63), pending with it.
	const window = loadWindow(17, "GUIREC");
	if (!window) return;

	const pending = (name) => () =>
		Log(LogLevel.WARNING, "GUIRECCommon", "{} is pending (GUIRECCommon.py:115–128)", name);

	const portrait = bindButton(window, 0, getString(11961), () => openPortraitWindow(services));
	const sound = bindButton(window, 1, getString(10647), () => openSoundWindow(services));
	// The colour button exists only outside IWD2 (:77–83); its PaperDoll window is pending.
	if (!isIWD2) {
		const color = bindButton(window, 2, getString(10646), () =>
			openPaperDollWindow(services, actor, "GUIREC", colorStatsFromPC(actor)),
		);
		if (!exportable) color?.setState(ButtonState.DISABLED);
	}
	const script = bindButton(window, 3, getString(17111), () => openScriptWindow(services));
	if (!exportable) {
		portrait?.setState(ButtonState.DISABLED);
		sound?.setState(ButtonState.DISABLED);
	}

	// Biography (:90–96): absent in BG1/PST.
	if (!isBG1 && !isPST) {
		const biography = bindButton(window, 9, getString(18003), () =>
			openBiographyEditWindow(actor, services),
		);
		if (!exportable || !createString) biography?.setState(ButtonState.DISABLED);
	}

	window.getControl(5)?.setText(getString(11327));
	const close = () => window.close();
	const done = bindButton(window, 7, getString(11973), close);
	done?.setState(ButtonState.UNPRESSED); // SetState(IE_GUI_BUTTON_ENABLED) (:102)
	const cancel = bindButton(window, 8, getString(13727), close);
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape (:105)
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
	return window;
}

/** OpenBiographyEditWindow (GUIRECCommon.py:308–399), BG2 and BG2:EE path. */
function openBiographyEditWindow(actor, { loadWindow, getString, createString }) {
	const window = loadWindow(23);
	if (!window) return;
	const original = window.getControl(4);
	if (!original) {
		window.close();
		return;
	}
	// GUIRECCommon.py:338 DeleteControl(6): the view dies, so its scripting
	// refs are unregistered (View::~View → ClearScriptingRefs, View.cpp:35–37).
	const dropped = window.getControl(6);
	dropped?.clearScriptingRefs();
	dropped?.removeFromSuperview();
	const area = new TextArea(original.frame, original.font);
	area.controlId = original.controlId;
	area.editable = true;
	area.textColor = { r: 215, g: 215, b: 215 }; // GUIDefines.py:71
	const parent = original.superView;
	parent.addSubviewInFrontOfView(area, original);
	original.removeFromSuperview();
	// GUIRECCommon.py:366 ReplaceSubview: CreateSubview (GUIClasses.py:156–161)
	// deletes the old control (clearing its refs) and aliases the new one under
	// the same window id, so window.GetControl(id) resolves the replacement.
	original.clearScriptingRefs();
	registerScriptableControl(area, area.controlId);
	let ref = actor.getVerbalConstant(Verbal.Bio);
	area.setText(getString(ref));

	const revert = bindButton(window, 3, getString(2240), () => {
		ref = DEFAULT_BIOGRAPHY;
		area.setText(getString(ref));
		revert.setState(ButtonState.DISABLED);
	});
	if (ref === DEFAULT_BIOGRAPHY) revert?.setState(ButtonState.DISABLED);
	bindButton(window, 5, getString(34881), () => {
		ref = ieStrRef.BIO_START + actor.InParty - 1;
		area.setText("");
		window.setFocused(area);
		revert?.setState(ButtonState.UNPRESSED);
	});
	bindButton(window, 1, getString(11973), () => {
		// GUIScript.cpp:5525–5534,5553–5570. Use CreateString's returned reference
		// when an imported PC has a non-reserved reference that requires allocation.
		if (ref !== DEFAULT_BIOGRAPHY) {
			const savedRef = createString(ref, area.queryText());
			if (savedRef !== ieStrRef.INVALID) ref = savedRef;
		}
		actor.StrRefs[Verbal.Bio] = ref;
		window.close();
	});
	bindButton(window, 2, getString(13727), () => window.close());
	window.displayModal(ModalShadow.Gray);
	window.setFocused(area);
}

/** OpenExportWindow (GUIRECCommon.py:116–145): name a character and write a .chr.
 * The existing-export list (ListResources CHR_EXPORTS) shows as plain text; selecting
 * a list entry to fill the name field awaits the TextArea listbox port. */
export function openExportWindow(actor, services) {
	const { loadWindow, getString, saveCharacter, listCharacters } = services;
	const window = loadWindow(13);
	if (!window) return;
	window.getControl(2)?.setText(getString(10962));
	const list = window.getControl(0);
	if (list?.setText && listCharacters) list.setText(listCharacters().join("\n"));
	const nameField = window.getControl(6);
	const done = bindButton(window, 4, getString(11973), () => {
		const name = nameField?.queryText()?.trim();
		if (!name) return;
		saveCharacter?.(actor, name);
		window.close();
	});
	done?.setState(ButtonState.DISABLED);
	bindButton(window, 5, getString(13727), () => window.close());
	// ExportEditChanged (GUIRECCommon.py:152–159): enable Done once a name is typed.
	nameField?.setAction(ControlAction.ValueChange, () => {
		const name = nameField.queryText()?.trim();
		done?.setState(name ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	});
	window.displayModal(ModalShadow.Gray);
	if (nameField) window.setFocused(nameField);
}

/** OpenBiographyWindow (GUIRECCommon.py:402–417), BG2 and BG2:EE path. */
export function openBiographyWindow(actor, { loadWindow, getString }) {
	const window = loadWindow(12);
	if (!window) return;
	const area = window.getControl(0);
	// GUIScript.cpp:6090–6105 reads the CRE verbal string slot by index.
	const ref = actor.getVerbalConstant(Verbal.Bio);
	if (area) {
		area.setText(ref > 0 && ref !== 0xffffffff ? getString(ref) : "");
		// Put the host's keyboard focus on the scrollable biography at open.
		if (area.text) window.setFocused(area);
	}
	const done = window.getControl(2);
	done?.setText(getString(11973));
	done?.setAction(ControlAction.Click, () => window.close());
	window.displayModal(ModalShadow.Gray);
}

// The available sounds (GUIRECCommon.py:40–48): iwd uses numeric suffixes, other
// games the letter set; SoundSequence2 is the "default" voice set.
const SOUND_SEQUENCE_IWD = Array.from({ length: 31 }, (_unused, i) =>
	String(i + 1).padStart(2, "0"),
);
const SOUND_SEQUENCE = [
	"a",
	"b",
	"c",
	"d",
	"e",
	"f",
	"g",
	"h",
	"i",
	"j",
	"k",
	"l",
	"m",
	"s",
	"t",
	"u",
	"v",
	"_",
	"x",
	"y",
	"z",
	"0",
	"1",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
];
const SOUND_SEQUENCE2 = [
	"03",
	"08",
	"09",
	"10",
	"11",
	"17",
	"18",
	"19",
	"20",
	"21",
	"22",
	"38",
	"39",
];
let soundIndex = 0;

/** NextSound (GUIRECCommon.py:214–218). */
function nextSound(sequence) {
	soundIndex++;
	if (soundIndex >= sequence.length) soundIndex = 0;
}

/** AddDefaultVoiceSet (GUICommon.py:792–799): BG1/BG2-EE prepend "default". */
function addDefaultVoiceSet(voiceList, voices, svc) {
	if (svc.isBG1 || svc.isBG2OrEE) {
		voiceList.setSelectOptions(
			["default", ...voices].map((text, i) => ({ value: i, text })),
			false,
		);
		return true;
	}
	return false;
}

/** OverrideDefaultVoiceSet (GUICommon.py:801–810): a gendered stand-in for the
 * missing "defaulta" wav. */
function overrideDefaultVoiceSet(svc, gender, charSound) {
	let sound = charSound;
	if (sound === "default" && !svc.hasResource?.("defaulta", SClassID.IE_WAV_CLASS_ID)) {
		if (svc.isBG1) sound = ["", "mainm", "mainf"][gender] ?? "";
		else if (svc.isBG2OrEE) sound = ["", "male005", "female4"][gender] ?? "";
	}
	return sound;
}

/** OpenSoundWindow (GUIRECCommon.py:120–156): GUIREC window 20, the voice list,
 * the preselected current set, play/done/cancel. */
export function openSoundWindow(svc) {
	const pc = svc.getPC?.();
	if (!pc) {
		Log(LogLevel.WARNING, "GUIRECCommon", "OpenSoundWindow: no selected PC");
		return null;
	}
	const oldVoiceSet = pc.getSoundFolder();
	const window = svc.loadWindow(20, "GUIREC");
	if (!window) {
		Log(LogLevel.ERROR, "GUIRECCommon", "OpenSoundWindow: window 20 failed");
		return null;
	}
	viewAddAlias(window, "SUB_WIN", 0);

	const voiceList = window.getControl(5);
	const voices = textAreaListResources(svc.gs, voiceList, RESOURCE_DIRECTORY.CHR_SOUNDS);
	const defaultAdded = addDefaultVoiceSet(voiceList, voices, svc);
	// preselect the current voice (:137–141), else "default"
	const idx = voices.includes(oldVoiceSet) ? voices.indexOf(oldVoiceSet) + Number(defaultAdded) : 0;
	voiceList.bindDictVariable("Selected", idx);

	window.getControl(8)?.setText(svc.getString(11315));
	const done = bindButton(window, 10, svc.getString(11973), () => {
		const charSound = overrideDefaultVoiceSet(svc, pc.getStat(IE.IE_SEX), voiceList.queryText());
		pc.setSoundFolder(charSound);
		(getScriptingView("SUB_WIN", 0) ?? window).close();
	});
	done?.setHotKey?.(GEM_KEY.RETURN, 0, false); // MakeDefault
	const cancel = bindButton(window, 11, svc.getString(13727), () => {
		// CloseSoundWindow (:158–162): restore the previous voice set
		pc.setSoundFolder(oldVoiceSet);
		(getScriptingView("SUB_WIN", 0) ?? window).close();
	});
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);

	bindButton(window, 7, svc.getString(17318), () => {
		// PlaySoundPressed (:164–199)
		const seq = svc.isIWD1 || svc.isIWD2 ? SOUND_SEQUENCE_IWD : SOUND_SEQUENCE;
		let charSound = voiceList.queryText();
		if (charSound === "default") {
			charSound = overrideDefaultVoiceSet(svc, pc.getStat(IE.IE_SEX), charSound);
		}
		const seqUsed = voiceList.queryText() === "default" ? SOUND_SEQUENCE2 : seq;
		let voiceSet = charSound;
		if (svc.isIWD1 || svc.isIWD2) {
			pc.setSoundFolder(charSound);
			voiceSet = pc.getSoundFolder(1);
		}
		const tmp = soundIndex;
		let exhausted = false;
		while (!svc.hasResource?.(voiceSet + seqUsed[soundIndex], SClassID.IE_WAV_CLASS_ID)) {
			nextSound(seqUsed);
			if (soundIndex === tmp) {
				exhausted = true;
				break;
			}
		}
		if (!exhausted) nextSound(seqUsed);
		// PlaySound (GUIScript.cpp:3738–3751): resref + CHARACT channel
		svc.playSound?.(voiceSet + seqUsed[soundIndex], `CHARACT${pc.InParty - 1}`);
	});

	window.displayModal(ModalShadow.Gray);
	return window;
}

/** OpenScriptWindow (GUIRECCommon.py:220–296): GUIREC window 11 — the script list
 * built from SCRPDESC rows (with the manual "none" entry first, to keep the display
 * order), the selected-script preview, and Done applying SetPlayerScript. */
export function openScriptWindow(svc) {
	const pc = svc.getPC?.();
	if (!pc) {
		Log(LogLevel.WARNING, "GUIRECCommon", "OpenScriptWindow: no selected PC");
		return null;
	}
	const scriptsTable = svc.gs.gameData?.loadTable?.("scrdesc", true);
	if (!scriptsTable) {
		Log(LogLevel.WARNING, "GUIRECCommon", "OpenScriptWindow: SCRPDESC table missing");
	}
	const window = svc.loadWindow(11, "GUIREC");
	if (!window) {
		Log(LogLevel.ERROR, "GUIRECCommon", "OpenScriptWindow: window 11 failed");
		return null;
	}
	viewAddAlias(window, "SUB_WIN", 0);

	const scriptArea = window.getControl(2);
	const scripts = textAreaListResources(svc.gs, scriptArea, RESOURCE_DIRECTORY.CHR_SCRIPTS);

	// (filename, idx) → display text; the "none" entry is prepended manually (:229–232)
	const options = new Map([["none", { idx: 0, text: "None\n" }]]);
	const defaultCount = scriptsTable?.getRowCount?.() ?? 0;
	let idx = 0;
	for (const script of scripts) {
		idx += 1;
		let scriptIndex = -1;
		// case-insensitive match; FindValue cannot lowercase resrefs (:236–241)
		for (let i = 0; i < defaultCount; i++) {
			const name = scriptsTable.getRowName(i);
			if (name?.toLowerCase() === script.toLowerCase()) {
				scriptIndex = i;
				break;
			}
		}
		if (scriptIndex === -1) {
			svc.setToken?.("script", script);
			options.set(script, { idx, text: `${svc.getString(17167)}\n` });
		} else {
			const title = scriptsTable.queryFieldAsStrRef(scriptIndex, 0);
			if (title >= 0) {
				const desc = scriptsTable.queryFieldAsStrRef(scriptIndex, 1);
				let txt = svc.getString(title);
				if (desc >= 0) txt += ` ${svc.getString(desc).trimEnd()}`;
				options.set(script, { idx, text: `${txt}\n\n` });
			} else {
				// an empty SCRPDESC row means "none": drop the entry (:252–253)
				idx -= 1;
			}
		}
	}
	scriptArea.setSelectOptions(
		[...options.values()].map((o, i) => ({ value: i, text: o.text })),
		false,
	);
	const optionList = [...options.entries()].map(([filename, o]) => ({ filename, idx: o.idx }));
	const findScriptFile = (selected) =>
		optionList.find((entry) => entry.idx === selected)?.filename ?? "";

	const selectedArea = window.getControl(4);
	scriptArea.setAction?.(ControlAction.CustomAction, (ta) => {
		const name = findScriptFile(ta.getValue());
		const entry = options.get(name);
		if (entry) selectedArea?.setText(entry.text);
	});

	// GetPlayerScript (:261–266): the class slot, None when empty
	let script = pc.getScript(SCR.CLASS, true);
	if (!script) script = "None";
	const scriptIndex = optionList.find((entry) => entry.filename === script)?.idx ?? 0;
	scriptArea.bindDictVariable("Selected", scriptIndex);

	const done = bindButton(window, 5, svc.getString(11973), () => {
		// DoneScriptWindow (:299–304)
		pc.setScript(findScriptFile(svc.gs.getVar("Selected") ?? 0), SCR.CLASS, true);
		(getScriptingView("SUB_WIN", 0) ?? window).close();
	});
	done?.setHotKey?.(GEM_KEY.RETURN, 0, false); // MakeDefault
	const cancel = bindButton(window, 6, svc.getString(13727), () => window.close());
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape

	window.displayModal(ModalShadow.Gray);
	return window;
}
