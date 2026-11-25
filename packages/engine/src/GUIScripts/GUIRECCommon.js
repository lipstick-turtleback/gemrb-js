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
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "../core/Spellbook.js";
import { IE } from "../includes/ie_stats.js";
import { SClassID } from "../includes/SClassID.js";
import { textAreaListResources } from "../plugins/GUIScript/GUIScript.js";

import { getCommonTables } from "./CommonTables.js";
import { isBG1, isBG2OrEE, isPST } from "./GameCheck.js";
import { getClassRowName, getKitRowName, isWarrior } from "./GUICommon.js";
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
		// ExportDonePress (:459–465): save under the typed name, then close.
		gs?.writeCharacter?.(nameField?.queryText() ?? "", actor);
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

/** SkillStatNames (GUIRECCommon.py:481–485): the clskills column backing each skill
 * stat. BG2 renames MOVE_SILENTLY for IE_STEALTH (:484–485), resolved per call so
 * every game keeps its own mapping. */
function skillStatName(stat, svc) {
	const names = {
		[IE.IE_PICKPOCKET]: "PICK_POCKETS",
		[IE.IE_LOCKPICKING]: "OPEN_LOCKS",
		[IE.IE_TRAPS]: "FIND_TRAPS",
		[IE.IE_STEALTH]: isBG2OrEE(svc) ? "MOVE_SILENTLY" : "STEALTH",
		[IE.IE_HIDEINSHADOWS]: "HIDE_IN_SHADOWS",
		[IE.IE_DETECTILLUSIONS]: "DETECT_ILLUSION",
		[IE.IE_SETTRAPS]: "SET_TRAPS",
	};
	return names[stat] ?? "";
}

/** GetValidSkill (GUIRECCommon.py:486–500): a skill stat only counts when the class
 * or kit actually grants it (kits like dark moon monks exceed the base class). */
export function getValidSkill(pc, stat, svc, tables = null) {
	const val = pc.getStat(stat);
	if (val < 0) return 0;
	const resolved = tables ?? getCommonTables();
	const skillsTable = resolved?.ClassSkills;
	if (!skillsTable) {
		Log(
			LogLevel.WARNING,
			"GUIRECCommon",
			"GetValidSkill: clskills table missing for stat {}",
			stat,
		);
		return 0;
	}
	const column = skillStatName(stat, svc);
	const classSkill = skillsTable.queryFieldSigned(column, getClassRowName(pc, -1, resolved));
	const kitSkill = skillsTable.queryFieldSigned(column, getKitRowName(pc, true, -1, resolved));
	if (kitSkill + classSkill === 0) return 0;
	return val;
}

/** TypeSetStats (GUIRECCommon.py:594–690): the record-sheet formatter. Entries are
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
		? getString(61560)
		: isBG1(svc)
			? null
			: isPST(svc)
				? getString(41275)
				: getString(17093);
	const GB = (stat) => pc.getStat(stat, 1);
	const GS = (stat) => pc.getStat(stat);

	for (const s of stats) {
		try {
			if (!Array.isArray(s)) throw new TypeError("not a stat tuple");
			const [strref, val, stattype] = s;
			if (val === 0 && stattype !== "0") continue;
			const value = val === null || val === undefined ? strNone : val;
			if (stattype === "+") {
				res.push(`${getString(strref)} ${"+" * value}`);
			} else if (stattype === "d") {
				res.push(strref); // already resolved string
			} else if (stattype === "p") {
				const resolvedString = typeof strref === "number" ? getString(strref) : strref;
				res.push(value > 0 ? `${resolvedString}: +${value}` : `${resolvedString}: ${value}`);
			} else if (stattype === "s") {
				// base and modified, the delta shown only when they differ (:643–649)
				const base = GB(value);
				const stat = GS(value);
				const baseStr = `${getString(strref)}: ${stat}`;
				res.push(base === stat ? baseStr : `${baseStr} (${stat - base})`);
			} else if (stattype === "x") {
				res.push(`${getString(strref)}: x${value}`);
			} else if (stattype === "a") {
				// '%' is the separator glyph in the states font (:655–657)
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
		} catch {
			// the upstream except (:662–679): headings, blank lines, recolouring
			if (s === null || s === undefined) {
				if (!lines) res.push(strNone ?? "");
				res.push("");
			} else if (typeof s === "string") {
				if (s === "\n".repeat(s.length)) {
					// avoid "double" newlines (we join later) (:666–670)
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

	// effects only need a bump at the end, but pst doesn't show the icons (:682–689)
	if (isPST(svc)) noP = true;
	const body = res.join("\n");
	return noP ? `${body}\n[p] [/p]` : `[p]${body}[/p]`;
}

/** GetAbilityBonuses (GUIRECCommon.py:510–565): the strength/dexterity/con/int
 * bonus block of the record sheet. GA is Actor::GetAbilityBonus on the stat value. */
export function getAbilityBonuses(pc, svc, expand = true) {
	const isPst = isPST(svc);
	const names = isPst
		? [4228, 4229, 4230, 4231, 4232, 4233, 4234, 4235, 4236, 4237, 4240]
		: [10315, 10332, 10336, 10337, 10338, 10339, 10340, 10341, 10342, 10343, 10347];
	const stats = [];
	stats.push(names[0]); // Ability bonuses
	const ga = (stat, col) => pc.getAbilityBonus?.(stat, col, pc.getStat(stat)) ?? 0;
	const str = pc.getStat(IE.IE_STR);
	const ex = pc.getStat(IE.IE_STREXTRA);
	stats.push([names[1], pc.getAbilityBonus?.(IE.IE_STR, 0, str, ex) ?? 0, "p"]); // to hit
	stats.push([names[2], pc.getAbilityBonus?.(IE.IE_STR, 1, str, ex) ?? 0, "p"]); // damage
	stats.push([names[3], pc.getAbilityBonus?.(IE.IE_STR, 2, str, ex) ?? 0, "0"]); // open doors
	stats.push([names[4], pc.getAbilityBonus?.(IE.IE_STR, 3, str, ex) ?? 0, "0"]); // weight allowance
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
 * without level-1 priest slots. SPELLLEVEL tokens resolve via the TLK dictionary. */
export function getBonusSpells(pc, svc, expand = true) {
	const stats = [];
	if (pc.spellbook?.getMemorizableSpellsCount?.(IE_SPELL_TYPE_PRIEST, 0, 0) === 0) {
		return expand ? typeSetStats(stats, pc, svc) : [];
	}
	if (!isPST(svc)) stats.push(10344); // title always displayed in pst (:573–574)
	const tokens = svc.getTokenDictionary?.();
	for (let level = 0; level < 7; level++) {
		tokens?.set("SPELLLEVEL", String(level + 1));
		const base = pc.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, level, 0);
		const bonus = pc.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, level) - base;
		if (bonus)
			stats.push(isPST(svc) ? [4239, bonus, "p"] : [svc.getString?.(10345) ?? "", bonus, "p"]);
	}
	if (expand) {
		stats.push("\n");
		return typeSetStats(stats, pc, svc);
	}
	return stats;
}
