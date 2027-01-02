// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIRECCommon.py — the record pages' shared control handlers.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getScriptingView, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE, TextAreaFlags } from "../core/GUI/TextArea.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { RESOURCE_DIRECTORY } from "../core/Interface.js";
import { Verbal } from "../core/Scriptable/Actor.js";
import { SCR } from "../core/Scriptable/Scriptable.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "../core/Spellbook.js";
import { gameProfile, hasBG2Pages, textRef } from "../games/index.js";
import {
	GTV,
	getPlayerStat,
	tableGetValue,
	textAreaListResources,
} from "../plugins/GUIScript/GUIScript.js";

import { getCommonTables } from "./CommonTables.js";
import { isBG1, isBG2OrEE, isIWD1, isIWD2, isPST } from "./GameCheck.js";
import { createView, deleteControl, replaceSubview, ViewType } from "./GUIClasses.js";
import {
	addDefaultVoiceSet,
	getClassRowName,
	getKitIndex,
	getKitRowName,
	isWarrior,
	overrideDefaultVoiceSet,
} from "./GUICommon.js";
import { openPortraitWindow } from "./GUIPortraitCommon.js";
import { colorStatsFromPC, openPaperDollWindow, saveStats } from "./PaperDoll.js";

const DEFAULT_BIOGRAPHY = 33347;

/** The six playable races' biography strings (GUIRECCommon.py:421). */
const RACE_BIO_STRINGS = [15895, 15891, 15892, 15890, 15893, 15894];

/**
 * BioStrRefSlot (GUIRECCommon.py:26–28) — the CRE verbal slot the biography lives in: 74 on
 * BG2/BG2:EE/BG1 (the port's `Verbal.Bio`), **63** on the IWD family and PST, where the strings a
 * character may overwrite start at a different index. The port hard-coded 74, so an IWD-family
 * biography edit wrote the wrong slot.
 * @param {object} services the GUI-script facade (for the game family)
 * @returns {number} the verbal slot index
 */
export function bioStrRefSlot(services) {
	// A partial facade — a harness bag that never saw the boot — cannot name the game family.
	// Answer the BG2 slot (what every family but IWD/PST uses) and say so (rule 12), because an
	// empty biography page is the one outcome nobody could diagnose.
	if (!services?.gameType) {
		Log(LogLevel.WARNING, "GUIRECCommon", "BioStrRefSlot: the facade has no gameType; using 74");
		return Verbal.Bio;
	}
	// Port deviation (AGENTS.md rule 25, round 55 NAME55-3): BG1:EE is neither `IsBG2OrEE ()` nor
	// `IsBG1 ()` upstream (`GameCheck.py:29–40`), so `BioStrRefSlot` falls to 63 for it. A shipped
	// BG:EE character carries **-1** in slot 63 and its stock biography in slot 74 (measured on the
	// real install: 24415, "Your history is nearly as unknown as your future…"), so upstream's page
	// comes up empty where the data holds the text. BG:EE keeps 74; every other family takes the
	// oracle's value.
	if (gameProfile(services).bioInSpeechTable) return Verbal.Bio;
	return isBG2OrEE(services) || isBG1(services) ? Verbal.Bio : 63;
}

/** bg2/CharGenEnd.py:103–110 and GUIRECCommon.py:308–332,392–400
 * share a stock biography. BG:EE relocated it in dialog.tlk. */
export function defaultBiographyRef(services, actor = null) {
	const own = actor && gameProfile(services).classBiographies ? classBiographyRef(actor) : 0;
	return own || textRef(services, DEFAULT_BIOGRAPHY);
}

/** Give a new hero the stock biography, in the games that have one (bg2/CharGenEnd.py:103–110). */
export function setStockBiography(actor, services) {
	const { bioInSpeechTable } = gameProfile(services);
	if (bioInSpeechTable || isBG2OrEE(services))
		actor.StrRefs[bioStrRefSlot(services)] = defaultBiographyRef(services, actor);
}

/** The mark of a class without a kit in the column KITID of CLASTEXT.2DA. */
const NO_KIT = 0x4000;

/**
 * Port addition (rule 25; CLASSBIO-1): the story that CLASTEXT.2DA has for the class and kit, or 0. A kit is named by
 * its row in KITLIST.2DA, a school of magic and the barbarian by the value of their kit. Upstream has BG2's text here
 * for every game: the child of a god, in a game without one.
 */
export function classBiographyRef(actor, tables = getCommonTables()) {
	const classText = tables?.ClassText;
	if (!classText) {
		Log(LogLevel.ERROR, "GUIRECCommon", "ClassBiography: CLASTEXT.2DA is missing");
		return 0;
	}
	const classId = actor.getStat(IE.IE_CLASS);
	const kits = [getKitIndex(actor, tables) || NO_KIT, actor.getStat(IE.IE_KIT) >>> 0];
	let ref = 0;
	for (let row = 0; row < classText.getRowCount(); row++) {
		if (classText.queryFieldSigned(row, "CLASSID") !== classId) continue;
		const kit = classText.queryFieldUnsigned(row, "KITID");
		if (!kits.includes(kit) && kit !== NO_KIT) continue;
		const text = classText.queryFieldSigned(row, "BIOGRAPHY");
		if (text <= 0 || classText.queryFieldSigned(row, "FALLEN") === 1) continue;
		if (kits.includes(kit)) return text;
		ref = text; // of the class, unless the kit has its own further down
	}
	if (!ref) Log(LogLevel.WARNING, "GUIRECCommon", "ClassBiography: none for class {}", classId);
	return ref;
}

// ScriptsTable (GUIRECCommon.py:20) — OpenCustomizeWindow loads it (:63) for the
// script sub-window's titles and descriptions (:229–254).
let ScriptsTable = null;

function bindButton(window, id, text, onPress) {
	const button = window.getControl(id);
	button?.setText(text);
	if (onPress) button?.setAction(ControlAction.Click, onPress);
	return button;
}

/** OpenCustomizeWindow (GUIRECCommon.py:54–113). Buttons enable only for an
 * exportable character and open the portrait, sound, colour and script
 * sub-windows (:115–128). */
export function openCustomizeWindow(actor, services) {
	const { loadWindow, getString, createString, isIWD2, isBG1, isPST } = services;
	const exportable = Boolean(actor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE);
	// :63 — GemRB.LoadTable("SCRPDESC"), the non-silent table load.
	ScriptsTable = services.gs?.gameData?.loadTable?.("SCRPDESC") ?? null;
	if (!ScriptsTable)
		Log(LogLevel.ERROR, "GUIRECCommon", "OpenCustomizeWindow: SCRPDESC table missing");
	const window = loadWindow(17, "GUIREC");
	if (!window) return;

	const portrait = bindButton(window, 0, getString(11961), () => openPortraitWindow(services));
	const sound = bindButton(window, 1, getString(10647), () => openSoundWindow(services));
	// The colour button exists only outside IWD2 (:77–83) and opens the PaperDoll window.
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
	done?.setState(ButtonState.UNPRESSED); // SetState(IE_GUI_BUTTON_ENABLED) (:101)
	// Port deviation (rule 25; CUSTOMIZE-CANCEL-1): upstream closes here and notes "FIXME: this
	// should revert changes I assume" (:111); each sub-page has already written to the character.
	const revertChanges = customizeSnapshot(actor, services);
	const cancel = bindButton(window, 8, getString(13727), () => {
		revertChanges();
		close();
	});
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape (:105)
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
	return window;
}

/** What the customise sub-pages can change on `actor`; the answer puts back whatever differs. */
function customizeSnapshot(actor, services) {
	const colors = Object.keys(colorStatsFromPC(actor)).map((stat) => [
		stat,
		actor.getBase?.(Number(stat)),
	]);
	const { LargePortrait, SmallPortrait } = actor;
	const voice = actor.getSoundFolder?.();
	const script = actor.getScript?.(SCR.CLASS, true);
	const bioSlot = bioStrRefSlot(services);
	const bioRef = actor.getVerbalConstant?.(bioSlot);
	// A character's own biography is edited in place, under the same reference.
	const bioText = bioRef === undefined ? "" : services.getString(bioRef);
	return () => {
		if (actor.LargePortrait !== LargePortrait) actor.setPortrait(LargePortrait, 1);
		if (actor.SmallPortrait !== SmallPortrait) actor.setPortrait(SmallPortrait, 2);
		const changed = colors.filter(([stat, color]) => actor.getBase?.(Number(stat)) !== color);
		if (changed.length)
			saveStats(Object.fromEntries(changed), actor, services.gs?.hasFeature ?? null);
		if (actor.getSoundFolder?.() !== voice) actor.setSoundFolder(voice);
		if (actor.getScript?.(SCR.CLASS, true) !== script)
			actor.setScript(script || "none", SCR.CLASS, true);
		if (bioRef === undefined) return;
		if (actor.getVerbalConstant(bioSlot) !== bioRef) actor.StrRefs[bioSlot] = bioRef;
		if (services.getString(bioRef) !== bioText) services.createString?.(bioRef, bioText);
	};
}

/** RevertBiography's strref (GUIRECCommon.py:308–321): IWD2 reads the class's stock
 * biography from bios.2da; the other games use their stock reference (CHU-75). */
export function revertBiographyRef(actor, services) {
	if (!isIWD2(services)) return defaultBiographyRef(services, actor);
	const bioTable = services.gs?.gameData?.loadTable?.("bios") ?? null;
	if (!bioTable) {
		// Upstream's GetValue on a missing table raises; rule 12 names it instead.
		Log(LogLevel.ERROR, "GUIRECCommon", "RevertBiography: bios table missing");
		return DEFAULT_BIOGRAPHY;
	}
	const className = getClassRowName(actor);
	const ref = tableGetValue(bioTable, className, "BIO", GTV.INT);
	if (ref == null) {
		Log(LogLevel.ERROR, "GUIRECCommon", "RevertBiography: bios has no BIO for {}", className);
		return DEFAULT_BIOGRAPHY;
	}
	return ref;
}

/** OpenBiographyEditWindow (GUIRECCommon.py:323–378). */
function openBiographyEditWindow(actor, services) {
	const { loadWindow, getString, createString } = services;
	// GUIRECCommon.py:334–341 — "23 and 24 were deleted and replaced in iwd": IWD1/IWD2
	// use window 51 without control 3; BG2/EE use 23 without control 6.
	const iwd = isIWD1(services) || isIWD2(services);
	const winID = iwd ? 51 : 23;
	const window = loadWindow(winID, "GUIREC");
	if (!window) {
		Log(LogLevel.ERROR, "GUIREC", "OpenBiographyEditWindow: GUIREC:{} did not load", winID);
		return;
	}
	if (iwd) deleteControl(window, 3);
	else if (hasBG2Pages(services)) deleteControl(window, 6);
	const area = replaceSubview(window, 4, (id, frame) => {
		const font = services.getFont?.("NORMAL") ?? window.getControl(id)?.font ?? null;
		return createView(id, ViewType.TEXTAREA, frame, services, { font });
	});
	if (!area) {
		window.close();
		return;
	}
	area.setFlags(TextAreaFlags.Editable, BitOp.OR); // GUIRECCommon.py:366–367
	area.setColor(new Color(215, 215, 215, 255), COLOR_TYPE.NORMAL); // GUIRECCommon.py:368
	const stock = defaultBiographyRef(services, actor);
	const bioSlot = bioStrRefSlot(services); // GUIRECCommon.py:26–28,398
	let ref = actor.getVerbalConstant(bioSlot);
	area.setText(getString(ref));

	// :353–356 — Revert is control 6 in IWD's window 51, 3 elsewhere.
	const revert = bindButton(window, iwd ? 6 : 3, getString(textRef(services, 2240)), () => {
		ref = revertBiographyRef(actor, services);
		area.setText(getString(ref));
		revert.setState(ButtonState.DISABLED);
	});
	if (ref === stock) revert?.setState(ButtonState.DISABLED);
	// GUIRECCommon.py:345–356 — BG:EE moved both Clear and Revert.
	bindButton(
		window,
		5,
		getString(
			gameProfile(services).bioInSpeechTable || isBG2OrEE(services)
				? textRef(services, 34881)
				: 18622,
		),
		() => {
			ref = ieStrRef.BIO_START + actor.InParty - 1;
			area.setText("");
			window.setFocused(area);
			revert?.setState(ButtonState.UNPRESSED);
		},
	);
	bindButton(window, 1, getString(11973), () => {
		// GUIScript.cpp:5543–5552,5571–5588. Use CreateString's returned reference
		// when an imported PC has a non-reserved reference that requires allocation.
		if (ref !== stock) {
			const savedRef = createString(ref, area.queryText());
			if (savedRef !== ieStrRef.INVALID) ref = savedRef;
		}
		actor.StrRefs[bioSlot] = ref;
		window.close();
	});
	bindButton(window, 2, getString(13727), () => window.close())?.setHotKey(
		GEM_KEY.ESCAPE,
		0,
		false,
	);
	window.displayModal(ModalShadow.Gray);
	window.setFocused(area);
}

/** OpenExportWindow (GUIRECCommon.py:431–457): name a character and write a .chr.
 * The existing exports come from TextArea::ListResources(CHR_EXPORTS); Done is
 * disabled until a name is typed (ExportEditChanged, :474–480). */
export function openExportWindow(actor, services) {
	const { loadWindow, getString, gs } = services;
	const window = loadWindow(13, "GUIREC");
	if (!window) return;
	window.getControl(2)?.setText(getString(10962));
	const list = window.getControl(0);
	if (list && gs?.getResourceDirectory)
		textAreaListResources(gs, list, RESOURCE_DIRECTORY.CHR_EXPORTS);
	const nameField = window.getControl(6);
	const done = bindButton(window, 4, getString(11973), () => {
		// ExportDonePress (:459–465): GemRB.SaveCharacter under the typed name, then close.
		const name = nameField?.queryText() ?? "";
		if (typeof gs?.writeCharacter !== "function")
			Log(
				LogLevel.ERROR,
				"GUIRECCommon",
				"ExportDonePress: no SaveCharacter seam; '{}' not written",
				name,
			);
		else gs.writeCharacter(name, actor);
		window.close();
	});
	done?.setState(ButtonState.DISABLED);
	const cancel = bindButton(window, 5, getString(13727), () => window.close());
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	nameField?.setAction(ControlAction.ValueChange, () => {
		done?.setState(nameField.queryText() ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	});
	window.displayModal(ModalShadow.Gray);
	if (nameField) window.setFocused(nameField);
}

/**
 * GetProtagonistBiography (GUIRECCommon.py:420–429) — BG1's own biography: the `bios.2da` row for
 * the actor's class, column `BIO` read as a strref (`GTV_REF`), then the race line for the six
 * playable races.
 *
 * Two details are upstream's, not ours: the class row is `GUICommon.GetClassRowName (pc)` (the
 * `clastext` name, not the CRE's), and the `race <= 6` test indexes with a **negative** Python
 * index when race is 0 — `racestrings[-1]` is the last entry, 15894.
 * @param {object} actor the selected PC
 * @param {object} services `{ loadTable, getString }` (the GUI-script facade serves both)
 * @returns {string} the biography text
 */
export function getProtagonistBiography(actor, { loadTable, getString, tables = null } = {}) {
	const bioTable = loadTable?.("bios") ?? null;
	if (!bioTable) {
		Log(LogLevel.ERROR, "GUIRECCommon", "GetProtagonistBiography: bios.2da is unavailable");
		return "";
	}
	const rowName = getClassRowName(actor, -1, tables); // GUICommon.py:263 GetClassRowName
	const ref = bioTable.queryFieldAsStrRef(rowName, "BIO"); // GTV_REF (:424)
	let bio = ref > 0 ? (getString?.(ref) ?? "") : "";
	const race = Number(actor.getStat(IE.IE_RACE));
	if (race <= 6) {
		// Python's negative index: race 0 reads the last entry, not an error.
		const at = (((race - 1) % 6) + 6) % 6;
		bio += `\n\n${getString?.(RACE_BIO_STRINGS[at]) ?? ""}`;
	}
	return bio;
}

/** OpenBiographyWindow (GUIRECCommon.py:402–417) — the CRE's own biography, or BG1's
 * `bios.2da` text for a protagonist whose scripting name is `none`. */
export function openBiographyWindow(actor, services) {
	const { loadWindow, getString } = services;
	const window = loadWindow(12, "GUIREC"); // GUIRECCommon.py:403
	if (!window) return;
	const area = window.getControl(0);
	// GUIRECCommon.py:407–408 — the BG1 arm, keyed on `GetPlayerName (pc, 2)` (the scripting
	// name) being `none`: a BG1 protagonist authored no CRE biography, so the page shows the
	// class+race text instead.
	if (isBG1(services) && actor.getScriptName?.() === "none") {
		area?.setText(getProtagonistBiography(actor, services));
		// GUIRECCommon.py:409–410 — every other game reads the CRE's verbal slot.
	} else {
		// GUIScript.cpp:6108–6123 reads the CRE verbal string slot by index.
		const ref = actor.getVerbalConstant(bioStrRefSlot(services));
		if (area) area.setText(ref > 0 && ref !== 0xffffffff ? getString(ref) : "");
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

/** NextSound (GUIRECCommon.py:204–210). */
function nextSound(sequence) {
	soundIndex++;
	if (soundIndex >= sequence.length) soundIndex = 0;
}

/** ie_sounds.py:34/58 — `CHAN_GUI = "GUI"` (the sndchann.2da row
 * `AudioSettings::GetChannelByName` resolves, AudioSettings.cpp:39–47) and
 * `SND_SPEECH = 4` (Audio/Playback.h:16 `GEM_SND_SPEECH`). One home for both:
 * the two GUIScript call sites that need them — the voice preview below and
 * TextScreen's stop-the-chapter-speech calls — import from here, so neither can
 * grow a private copy of the flag and drop it again (W19-S6-02). */
export const CHAN_GUI = "GUI";
export const SND_SPEECH = 4;

/** GemRB.PlaySound (GUIScript.cpp:3739–3779) — the five arguments, always all
 * five. The port's facade is `playSound(ref, channel = null, x = 0, y = 0,
 * flags = 0)` (boot.js:6347), so a call site that stops after the channel
 * silently passes `flags = 0`; upstream's binding tests
 * `pyref == Py_None && (flags & GEM_SND_SPEECH)` (:3774) before
 * `StopSpeech()`, which is the entire point of the 4 the two callers pass.
 * @returns {boolean} whether the seam existed
 */
export function playSound(svc, ref, channel = null, x = 0, y = 0, flags = 0) {
	if (!svc?.playSound) {
		Log(LogLevel.WARNING, "GUIRECCommon", "PlaySound is unavailable for {}", ref ?? "(stop)");
		return false;
	}
	svc.playSound(ref, channel, x, y, flags);
	return true;
}

/** OpenSoundWindow (GUIRECCommon.py:120–156): GUIREC window 20, the voice list,
 * the preselected current set, play/done/cancel. */
export function openSoundWindow(svc) {
	const pc = svc.GameGetSelectedPCSingle?.();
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
	// GUIRECCommon.py:137–141 — preselect the current voice, folding resource
	// names because saves and the loose WAV filenames can use different case.
	const index = voices.findIndex((voice) => voice.toLowerCase() === oldVoiceSet.toLowerCase());
	const idx = index < 0 ? 0 : index + Number(defaultAdded);
	voiceList.bindDictVariable("Selected", idx);

	window.getControl(8)?.setText(svc.getString(textRef(svc, 11315)));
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
		// PlaySoundPressed (GUIRECCommon.py:193–201), literally (CHU-17):
		//   tmp = SoundIndex
		//   while not HasResource(VoiceSet + SoundSeq[SoundIndex]): NextSound(); if back at tmp: break
		//   else: NextSound()
		//   PlaySound(VoiceSet + SoundSeq[SoundIndex], …)
		// so the press plays the sample *after* the first present one, and a full fruitless
		// cycle still plays the start index. NextSound wraps at the game's SoundSequence
		// (:204–209), not at the list in use.
		const sample = () => {
			if (soundIndex >= seqUsed.length) {
				// Python raises IndexError here ("default" uses the 13-entry SoundSequence2
				// while NextSound wraps at 31); the handler aborts — logged, not silent.
				Log(
					LogLevel.ERROR,
					"GUIRECCommon",
					"PlaySoundPressed: IndexError, sound index {} past the {}-entry sequence",
					soundIndex,
					seqUsed.length,
				);
				return null;
			}
			return voiceSet + seqUsed[soundIndex];
		};
		const tmp = soundIndex;
		let exhausted = false;
		// bound: each pass calls nextSound, which steps the index through the finite seq ring, so
		// the loop meets tmp again after at most seq.length passes (upstream's own break, :196–197).
		for (;;) {
			const ref = sample();
			if (ref === null) return;
			if (svc.hasResource?.(ref, SClassID.IE_WAV_CLASS_ID)) break;
			nextSound(seq);
			if (soundIndex === tmp) {
				exhausted = true;
				break;
			}
		}
		if (!exhausted) nextSound(seq); // the while's else arm
		const ref = sample();
		if (ref === null) return;
		// :201 — `GemRB.PlaySound (VoiceSet + SoundSeq[SoundIndex], "CHARACT" + str(pc - 1),
		// 0, 0, SND_SPEECH)`; `pc.InParty - 1` is upstream's `pc - 1` (Actor.js:1637).
		playSound(svc, ref, `CHARACT${pc.InParty - 1}`, 0, 0, SND_SPEECH);
	});

	window.displayModal(ModalShadow.Gray);
	return window;
}

/** OpenScriptWindow (GUIRECCommon.py:220–296): GUIREC window 11 — the script list
 * built from SCRPDESC rows (with the manual "none" entry first, to keep the display
 * order), the selected-script preview, and Done applying SetPlayerScript. */
export function openScriptWindow(svc) {
	const pc = svc.GameGetSelectedPCSingle?.();
	if (!pc) {
		Log(LogLevel.WARNING, "GUIRECCommon", "OpenScriptWindow: no selected PC");
		return null;
	}
	// :229 reads the ScriptsTable global OpenCustomizeWindow loaded (:63); without
	// it upstream would raise on None, so log and list the bare script names.
	const scriptsTable = ScriptsTable;
	if (!scriptsTable) {
		Log(
			LogLevel.ERROR,
			"GUIRECCommon",
			"OpenScriptWindow: SCRPDESC was not loaded by OpenCustomizeWindow",
		);
	}
	const window = svc.loadWindow(11, "GUIREC");
	if (!window) {
		Log(LogLevel.ERROR, "GUIRECCommon", "OpenScriptWindow: window 11 failed");
		return null;
	}
	viewAddAlias(window, "SUB_WIN", 0);

	const scriptArea = window.getControl(2);
	const scripts = textAreaListResources(svc.gs, scriptArea, RESOURCE_DIRECTORY.CHR_SCRIPTS);

	// GUIRECCommon.py:229–263 — one row per resref in display order, with None first.
	const options = new Map([["none", { filename: "none", text: "None\n" }]]);
	for (const script of scripts) {
		const key = script.toLowerCase();
		if (options.has(key)) continue;
		const row = scriptsTable?.getRowIndex(script) ?? -1;
		svc.SetToken?.("script", row >= 0 ? scriptsTable.getRowName(row) : script);
		if (row < 0) {
			options.set(key, { filename: script, text: `${svc.getString(17167)}\n` });
			continue;
		}
		const title = svc.getString(scriptsTable.queryFieldAsStrRef(row, 0)).trim(); // some bring empty lines of their own
		if (!title) continue;
		const desc = svc.getString(scriptsTable.queryFieldAsStrRef(row, 1)).trimEnd();
		options.set(key, { filename: script, text: `${title}${desc ? ` ${desc}` : ""}\n` });
	}
	const optionList = [...options.values()];
	scriptArea.setSelectOptions(
		optionList.map(({ text }, i) => ({ value: i, text })),
		false,
	);
	const selectedArea = window.getControl(4);
	const showSelection = (index) => selectedArea?.setText(optionList[index]?.text ?? "");
	scriptArea.setAction?.(ControlAction.CustomAction, (ta) => {
		showSelection(ta.getValue());
	});

	// GUIRECCommon.py:265–284 — resource names can differ in case from saved scripts.
	const currentScript = pc.getScript(SCR.CLASS, true).toLowerCase();
	const scriptIndex = Math.max(
		0,
		optionList.findIndex(({ filename }) => filename.toLowerCase() === currentScript),
	);
	scriptArea.bindDictVariable("Selected", scriptIndex);
	showSelection(scriptIndex);

	const done = bindButton(window, 5, svc.getString(11973), () => {
		// DoneScriptWindow (:299–304)
		const entry = optionList[scriptArea.getValue()];
		if (!entry) {
			Log(LogLevel.WARNING, "GUIRECCommon", "DoneScriptWindow: no selected AI script");
			return;
		}
		pc.setScript(entry.filename, SCR.CLASS, true);
		(getScriptingView("SUB_WIN", 0) ?? window).close();
	});
	done?.setHotKey?.(GEM_KEY.RETURN, 0, false); // MakeDefault
	const cancel = bindButton(window, 6, svc.getString(13727), () => window.close());
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape

	window.displayModal(ModalShadow.Gray);
	return window;
}

/** SkillStatNames (GUIRECCommon.py:481–485): the thiefscl row backing each skill
 * stat. BG2 renames MOVE_SILENTLY for IE_STEALTH (:484–485), resolved per call so
 * every game keeps its own mapping. */
export function skillStatName(stat, svc) {
	const names = {
		[IE.IE_PICKPOCKET]: "PICK_POCKETS",
		[IE.IE_LOCKPICKING]: "OPEN_LOCKS",
		[IE.IE_TRAPS]: "FIND_TRAPS",
		// Port addition: BG:EE and IWD:EE also use the split skills table.
		[IE.IE_STEALTH]: isBG2OrEE(svc) || gameProfile(svc).splitStealth ? "MOVE_SILENTLY" : "STEALTH",
		[IE.IE_HIDEINSHADOWS]: "HIDE_IN_SHADOWS",
		[IE.IE_DETECTILLUSIONS]: "DETECT_ILLUSION",
		[IE.IE_SETTRAPS]: "SET_TRAPS",
	};
	return names[stat] ?? "";
}

/** GetValidSkill (GUIRECCommon.py:486–500): a skill stat only counts when the class
 * or kit actually grants it (kits like dark moon monks exceed the base class). */
export function getValidSkill(pc, stat, svc, skillsTable, tables) {
	const val = getPlayerStat(pc, stat, 0, svc.hasFeature); // GUIScript.cpp:6150–6154
	if (val < 0 || !skillsTable) return 0;
	const row = skillStatName(stat, svc);
	const classSkill = skillsTable.queryFieldSigned(row, getClassRowName(pc, -1, tables));
	const kitSkill = skillsTable.queryFieldSigned(row, getKitRowName(pc, true, -1, tables));
	if (kitSkill + classSkill === 0) return 0;
	return val;
}

/** TypeSetStats (GUIRECCommon.py:594–682): the record-sheet formatter. Entries are
 * [strref, value, type] tuples; a bare string/number is a heading line, and the
 * whole block is wrapped in the [p]…[/p] paragraph markup unless effects already
 * opened one. The upstream try/except around the tuple unpack maps to the same
 * heading fallback here. */
export function typeSetStats(stats, pc, svc, recolor = false) {
	const res = [];
	let lines = 0;
	let noP = false;
	const getString = (ref) => svc.getString?.(ref) ?? "";
	// "everyone but bg1 has it somewhere" (:601–609)
	const strNone = isBG2OrEE(svc)
		? getString(textRef(svc, 61560))
		: isBG1(svc)
			? -1 // GUIRECCommon.py:605 — str_None = -1 (the fake -1 string)
			: isPST(svc)
				? getString(41275)
				: getString(17093);
	const GB = (stat) => getPlayerStat(pc, stat, 1); // GUIRECCommon.py:611, GUIScript.cpp:6150–6154
	const GS = (stat) => getPlayerStat(pc, stat, 0, svc.hasFeature);

	for (const s of stats) {
		try {
			if (!Array.isArray(s)) throw new TypeError("not a stat tuple");
			const [strref, val, stattype] = s;
			if (val === 0 && stattype !== "0") continue;
			const value = val === null || val === undefined ? strNone : val;
			if (stattype === "+") {
				res.push(`${getString(strref)} ${"+".repeat(Math.max(0, value))}`);
			} else if (stattype === "d") {
				res.push(strref); // already resolved string
			} else if (stattype === "p") {
				const resolvedString = typeof strref === "number" ? getString(strref) : strref;
				res.push(value > 0 ? `${resolvedString}: +${value}` : `${resolvedString}: ${value}`);
			} else if (stattype === "s") {
				// base and modified, the delta shown only when they differ (:641–647)
				const base = GB(value);
				const stat = GS(value);
				const baseStr = `${getString(strref)}: ${stat}`;
				res.push(base === stat ? baseStr : `${baseStr} (${stat - base})`);
			} else if (stattype === "x") {
				res.push(`${getString(strref)}: x${value}`);
			} else if (stattype === "a") {
				// '%' is the separator glyph in the states font (:653–655)
				res.push(`[cap][int=${value}]%[/cap][p]${getString(strref)}[/p]`);
				noP = true;
			} else if (stattype === "b") {
				res.push(`${strref}: ${value}`);
			} else if (stattype === "c") {
				res.push(getString(strref));
			} else if (stattype === "0") {
				res.push(`${getString(strref)}: ${value}`);
			} else {
				res.push(`${getString(strref)}: ${value}${stattype}`);
			}
			lines = 1;
		} catch (err) {
			// the upstream except (:660–677): headings, blank lines, recolouring.
			// rule-12 marked port addition: upstream is silent, so log at DEBUG
			Log(
				LogLevel.DEBUG,
				"GUIRECCommon",
				"record line formatting fell back to plain text: {}",
				err?.message ?? err,
			);
			if (s === null || s === undefined) {
				if (!lines) res.push(strNone ?? "");
				res.push("");
			} else if (typeof s === "string") {
				if (s === "\n".repeat(s.length)) {
					// avoid "double" newlines (we join later) (:664–668)
					if (res.length) res[res.length - 1] += s;
				} else {
					res.push(s);
				}
			} else if (recolor) {
				res.push(`[color=FFFFFF]${getString(s)}[/color]`);
			} else {
				res.push(getString(s));
			}
			lines = 0;
		}
	}

	// effects only need a bump at the end, but pst doesn't show the icons (:680–687)
	if (isPST(svc)) noP = true;
	const body = res.join("\n");
	return noP ? `${body}[p] [/p]` : `[p]${body}[/p]`; // GUIRECCommon.py:676–682
}

/** GetAbilityBonuses (GUIRECCommon.py:510–565): the strength/dexterity/con/int
 * bonus block of the record sheet. GA (GUIRECCommon.py:507–508) reads an ability table column via GemRB.GetAbilityBonus. */
export function getAbilityBonuses(pc, svc, expand = true) {
	const isPst = isPST(svc);
	const names = isPst
		? [4228, 4229, 4230, 4231, 4232, 4233, 4234, 4235, 4236, 4237, 4240]
		: [10315, 10332, 10336, 10337, 10338, 10339, 10340, 10341, 10342, 10343, 10347];
	const stats = [];
	stats.push(names[0]); // Ability bonuses
	if (!svc.GetAbilityBonus) {
		Log(LogLevel.WARNING, "GUIRECCommon", "GetAbilityBonuses: missing GetAbilityBonus binding");
		return expand ? "" : [];
	}
	const ga = (stat, col) => svc.GetAbilityBonus(stat, col, pc.getStat(stat));
	const str = pc.getStat(IE.IE_STR);
	const ex = pc.getStat(IE.IE_STREXTRA);
	const strength = (col) => svc.GetAbilityBonus(IE.IE_STR, col, str, ex);
	stats.push([names[1], strength(0), "p"]); // to hit
	stats.push([names[2], strength(1), "p"]); // damage
	stats.push([names[3], strength(2), "0"]); // open doors
	stats.push([names[4], strength(3), "0"]); // weight allowance
	stats.push([names[5], ga(IE.IE_DEX, 2), "0"]); // AC
	stats.push([names[6], ga(IE.IE_DEX, 1), "p"]); // missile adjustment
	if (!isPst) stats.push([names[7], ga(IE.IE_DEX, 0), "p"]); // reaction
	// dual-classed chars get no CON bonus while the primary class is inactive
	stats.push([names[8], ga(IE.IE_CON, isWarrior(pc, svc) ? 1 : 0), "p"]);
	if (!isPst) {
		// chance to learn a spell only matters once wizard slots exist (:550–552)
		if (pc.spellbook?.getMemorizableSpellsCount?.(IE_SPELL_TYPE_WIZARD, 0, 0) > 0) {
			stats.push([names[9], ga(IE.IE_INT, 0), "%"]);
		}
	}
	stats.push([names[10], ga(IE.IE_REPUTATION, 0), isPst ? "p" : "0"]); // reaction to rep
	if (expand) {
		stats.push("\n");
		return typeSetStats(stats, pc, svc);
	}
	return stats;
}

/** GetBonusSpells (GUIRECCommon.py:567–589): the priest bonus-slot block; nothing
 * without level-1 priest slots. `GemRB.SetToken("SPELLLEVEL", …)` is upstream's
 * own call (`GUIRECCommon.py:577`); the TLK string substitutes it back. */
export function getBonusSpells(pc, svc, expand = true) {
	const stats = [];
	if (!pc.spellbook?.getMemorizableSpellsCount?.(IE_SPELL_TYPE_PRIEST, 0, 0)) {
		return expand ? typeSetStats(stats, pc, svc) : [];
	}
	if (!isPST(svc)) stats.push(10344); // title always displayed in pst (:573–574)
	for (let level = 0; level < 7; level++) {
		svc.SetToken?.("SPELLLEVEL", String(level + 1));
		const base = pc.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, level, 0);
		// GUIScript.cpp:8112–8120 defaults Bonus to 1. The core method defaults to false.
		const bonus = pc.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, level, true) - base;
		if (!bonus) continue;
		// GUIRECCommon.py:577–585. Port addition: request tag resolution for the
		// untagged level label even when a stripped demo lacks the font markers
		// that enable it globally (Start.py:37–40, TLKImporter.cpp:400).
		const label = isPST(svc) ? 4239 : svc.gs.getString(10345, STRING_FLAGS.RESOLVE_TAGS);
		stats.push([label, bonus, "p"]);
	}
	if (expand) {
		stats.push("\n");
		return typeSetStats(stats, pc, svc);
	}
	return stats;
}
