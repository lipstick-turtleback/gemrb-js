// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/CharOverview.py — the character-generation frame.
//
// Every iwd2 chargen window calls into this file: `PositionCharGenWin` puts it beside the
// GUICG frame, and `UpdateOverview` rebuilds the step buttons, the persistent buttons and
// the running description. Fifteen of the unported windows import it, which is why it is
// ported before them (r1975).
//
// Two structural notes, both recorded in decisions.md: the description half of
// `UpdateOverview` lives in `appendOverviewDetails` (same function, split so the button law
// and the text law can be pinned separately), and the Bio button's handler plus the last
// step's Next live in `iwd2/CharGen9.js`, wired the way upstream's function-local
// `import CharGen9` does (`:92`, `:259`).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import {
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_DRUID,
	IE_IWD2_SPELL_PALADIN,
	IE_IWD2_SPELL_RANGER,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
} from "../../core/Spellbook.js";
import { buttonSetPicture, GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { slotActor } from "../CharGenCommon.js";
import { getCommonTables } from "../CommonTables.js";
import { getClassRowName, getRaceRowName } from "../GUICommon.js";
import { getKnownSpells } from "../Spellbook.js";
// CharOverview.py:92 / :258 do `import CharGen9` inside the function; a static import here
// is the same cycle the lazy one avoids, and is safe because both files only touch the
// binding inside a function body.
import { bioPress as charGen9BioPress, nextPress as charGen9NextPress } from "./CharGen9.js";

/** CharOverview.py:22–28 — the module state every chargen window shares. */
let charGenWindow = null;
let textAreaControl = null;
let portraitButton = null;
const stepButtons = new Map();
const persistButtons = new Map();
/** CharOverview.py:27 — the step order, which is also the script order. */
export const STEPS = Object.freeze([
	"Gender",
	"Race",
	"Class",
	"Alignment",
	"Abilities",
	"Enemy",
	"Appearance",
	"Name",
]);
let globalStep = 0;
/** The script svc UpdateOverview ran with — `AddText` reaches `TextArea.Append` through it. */
let overviewSvc = null;

/** CharOverview.py:62 — the eight step-button labels, in order. */
const STEP_TEXT = [11956, 11957, 11959, 11958, 11960, 11983, 11961, 11963];
/** CharOverview.py:76–82 — the persistent buttons: [control, text, state index, handler]. */
const PERSIST_LOOKUP = Object.freeze({
	Bio: [16, 18003, 0, null],
	Import: [13, 13955, 0, null],
	Back: [11, 15416, 1, "back"],
	Next: [8, 28210, 0, null],
	Start: [15, 36788, 1, "startOver"],
});
/** CharOverview.py:83 — states[0] disabled, states[1] enabled. */
const STATES = [ButtonState.DISABLED, ButtonState.ENABLED];

/** AddText (CharOverview.py:31–33) — append a strref, then `newlines` newlines. */
export function addText(text, newlines = 0) {
	// TextArea.Append is the TextArea_Append binding (GUIClasses.py:290; GUIScript.cpp:1379–1395),
	// which resolves a strref. CHU-34: the engine TextArea has no `append`, so the optional call
	// dropped every line of the overview without a log.
	if (!overviewSvc) {
		Log(LogLevel.ERROR, "iwd2/CharOverview", "AddText before UpdateOverview: '{}' dropped", text);
		return;
	}
	overviewSvc.TextArea_Append(textAreaControl, text);
	overviewSvc.TextArea_Append(textAreaControl, "\n".repeat(newlines)); // :33 — even "" upstream
}

/**
 * PositionCharGenWin (CharOverview.py:36–42) — pin `window` to the frame's lower right:
 * `x = CG.x + CG.w - w - 18`, `y = offset + CG.y + (CG.h - h - 24)`.
 */
export function positionCharGenWin(window, offset = 0) {
	if (!window || !charGenWindow) {
		Log(LogLevel.ERROR, "iwd2/CharOverview", "PositionCharGenWin before the frame exists");
		return;
	}
	// GetFrame is View_GetFrame (`Frame()`); SetPos is GUIClasses.py:118–122, a SetFrame that keeps
	// the size. CHU-35: neither `getFrame` nor `setPos` exists on a View, so every page threw here.
	const cg = charGenWindow.Frame();
	const wf = window.Frame();
	window.setFrame(
		new Region(cg.x + cg.w - wf.w - 18, offset + cg.y + (cg.h - wf.h - 24), wf.w, wf.h),
	);
}

/**
 * The description half of UpdateOverview (CharOverview.py:130–252).
 * @param {object} svc the GUI-script facade
 * @param {number} currentStep 1-based step number
 */
function appendOverviewDetails(svc, currentStep) {
	const tables = getCommonTables();
	const myChar = svc.getVar("Slot");

	if (currentStep === 1) {
		svc.Control_SetText(textAreaControl, ""); // :133 — TextArea.Clear is SetText("") (GUIClasses.py:297)
		portraitButton?.setPicture(null); // :134 — SetPicture(None)
	}
	if (currentStep > 1) {
		const name = svc.GetToken?.("CHARNAME"); // :137
		if (name) {
			svc.Control_SetText(textAreaControl, 1047); // :139 — a strref, resolved by the binding
			addText(`: ${name}`, 1); // :140
		} else svc.Control_SetText(textAreaControl, ""); // :142 Clear()
		addText(12135); // :143 — "Sex"
		addText(": ");
		addText(1049 + (svc.GetPlayerStat?.(myChar, IE.IE_SEX) ?? 0), 1); // :145–146
	}

	const raceName = getRaceRowName?.(myChar, undefined, tables, true, svc) ?? ""; // :148
	if (currentStep > 2 && tables?.Races) {
		addText(1048); // :150 — "Race"
		addText(": ");
		// :152 — GetValue(raceName, "UPPERCASE", GTV_INT) is a strref, which AddText resolves. CHU-37:
		// no fallback to the row name, which upstream never prints.
		addText(tableGetValue(tables.Races, raceName, "UPPERCASE", GTV.INT), 1);
	}

	// :154–165 — the kit names the class row while the class step is still open
	const kit = svc.GetPlayerStat?.(myChar, IE.IE_KIT) ?? 0;
	let classRowName = "";
	if (kit && tables?.ClassText) {
		// Table::FindValue(column, value, start) — the port's name, and -1 for "no row"
		const row = tables.ClassText.findTableValue?.("CLASSID", kit, 10) ?? -1;
		classRowName = row < 0 ? "" : (tables.ClassText.getRowName(row) ?? "");
	}
	if (classRowName === "" && currentStep > 3)
		// :160 — GetClassRowName(MyChar) reads the actor's IE_CLASS (GUICommon.py:346–347). CHU-37:
		// the port passed the slot id as if it were the class id.
		classRowName = getClassRowName(svc.GetPlayerStat(myChar, IE.IE_CLASS), "class", tables) ?? "";
	const className = tableGetValue(tables?.ClassText, classRowName, "LOWER", GTV.STR) ?? "*";
	if (className !== "*") {
		// :161–165 — the strref comes from the cell itself (`AddText(int(ClassName))`)
		const ref = Number(className);
		if (Number.isFinite(ref)) {
			addText(11959); // "Class"
			addText(": ");
			addText(ref, 1);
		}
	}

	const alignValue = svc.GetPlayerStat?.(myChar, IE.IE_ALIGNMENT) ?? 0;
	if (tables?.Aligns) {
		// :167 — FindValue answers the row index (the old `findValue` name never existed)
		const alignRow = tables.Aligns.findTableValue?.("VALUE", alignValue) ?? -1;
		// :168 `if AlignName:` — FindValue answers None on a miss and 0 for the first row, and both
		// are false, so row 0 is skipped. Upstream's quirk, kept on purpose (CHU-37; r1935 precedent).
		if (alignRow > 0) {
			const row = tables.Aligns.getRowName(alignRow);
			const ref = tableGetValue(tables.Aligns, row, "NAME_REF", GTV.INT); // :169
			if (ref !== null && ref !== undefined && ref !== 0) {
				addText(11958); // "Alignment"
				addText(": ");
				addText(ref, 1);
			}
		}
	}

	if (currentStep > 5) appendAbilities(svc, myChar, tables); // :174–182
	if (currentStep > 6) appendSkillsAndFeats(svc, myChar, tables, raceName, classRowName); // :185–248

	charGenWindow?.focus?.(); // :251
}

/** CharOverview.py:174–182 — the six abilities with their modifiers. */
function appendAbilities(svc, myChar, tables) {
	addText(`\n[color=FFFF00]${svc.GetString?.(17088)}[/color]`, 1);
	for (let i = 0; i < 6; i++) {
		const statName = tables?.Ability?.getRowName?.(i);
		const stat = tableGetValue(tables?.Ability, statName, "STAT_ID", GTV.INT); // :178
		const abl = svc.GetPlayerStat?.(myChar, Number(stat)) ?? 0;
		const ref = tableGetValue(tables?.Ability, statName, "CAP_REF", GTV.INT); // :180
		addText(ref);
		// :182 — `'%+d' % (abl / 2 - 5)`: Python 3 divides as a float and `%d` truncates toward zero,
		// so 9 reads "+0" and 7 reads "-1"; the sign belongs to the modifier (CHU-37).
		const mod = Math.trunc(abl / 2 - 5) || 0;
		addText(`: ${abl} (${mod >= 0 ? "+" : ""}${mod})`, 1);
	}
}

/**
 * CharOverview.py:185–248 — skills, feats and the spell books, including the cleric-kit
 * column hack that upstream documents at length.
 */
function appendSkillsAndFeats(svc, myChar, tables, raceName, classRowName) {
	// CharOverview.py:126–128 — the four tables this step loads for itself
	const skills = svc.loadTable?.("skillsta");
	const values = svc.loadTable?.("skills");
	const feats = svc.loadTable?.("featreq");
	const featText = svc.loadTable?.("feats");
	if (!skills || !values) {
		Log(LogLevel.ERROR, "iwd2/CharOverview", "the skills tables are missing from the overview");
		return;
	}

	addText(`\n[color=FFFF00]${svc.GetString?.(11983)}[/color]`, 1); // :186
	let classColumn = tableGetValue(tables?.Classes, classRowName, "CLASS", GTV.INT) ?? 0; // :188
	if (classColumn < 1) classColumn = (svc.GetPlayerStat?.(myChar, IE.IE_CLASS) ?? 1) - 1;
	else classColumn -= 1; // "the CLASS column in classes.2da is out by 1 for some reason"
	classColumn += 4; // "There are 4 columns before the classes in skills.2da"
	let clericKitOffset = 0;
	if (String(classRowName).slice(0, 7) === "CLERIC_") {
		clericKitOffset =
			(tables?.Classes?.getRowIndex?.(classRowName) ?? 0) -
			(tables?.Classes?.getRowIndex?.("CLERIC_ILMATER") ?? 0); // :197–199
		classColumn = 15 + clericKitOffset;
	}

	const skillColumn = (tableGetValue(tables?.RaceData, raceName, "SKILL_COLUMN", GTV.INT) ?? 0) + 1; // :201
	for (let i = 0; i < skills.getRowCount(); i++) {
		const skill = tableGetValue(skills, i, 0, GTV.STAT, null, svc); // :203
		const ability = tableGetValue(skills, i, 1, GTV.STAT, null, svc); // :204
		const ranks = svc.GetPlayerStat?.(myChar, Number(skill), 1) ?? 0;
		let value = ranks;
		value += Math.trunc((svc.GetPlayerStat?.(myChar, Number(ability)) ?? 0) / 2) - 5;
		value += tableGetValue(values, i, skillColumn, GTV.INT) ?? 0; // :208
		value += tableGetValue(values, i, classColumn, GTV.INT) ?? 0; // :209
		const untrained = tableGetValue(values, i, 3, GTV.INT) ?? 0; // :211
		if (!untrained && ranks < 1) value = 0; // :211–213

		if (value) {
			addText(tableGetValue(values, i, 1)); // :216 — a number, so a strref
			let line = `: ${value}`;
			if (value !== ranks) line += ` (${ranks})`; // :219
			addText(line, 1);
		}
	}

	// :222–232 — the feats, with their level where the feat is a multi-rank one
	addText(`\n[color=FFFF00]${svc.GetString?.(36310)}[/color]`, 1);
	if (feats && featText) {
		for (let i = 0; i < feats.getRowCount(); i++) {
			const value = svc.HasFeat?.(myChar, i) ?? 0;
			if (!value) continue;
			addText(tableGetValue(featText, i, 1)); // :227
			const multiple = tableGetValue(feats, i, 0) ?? 0; // :229
			if (multiple !== 0) addText(`: ${value}`);
			addText("\n");
		}
	}

	// :234–248 — one block per spell book, the domain book naming the cleric kit
	addText("\n");
	// GUIDefines.py:242–249 — the book ids live in core/Spellbook.js; the port read them off
	// `IE`, which has none, and `?? 0` made all eight the bard book (CHU-84).
	const bookTypes = [
		[IE_IWD2_SPELL_BARD, 39341],
		[IE_IWD2_SPELL_CLERIC, 11028],
		[IE_IWD2_SPELL_DRUID, 39342],
		[IE_IWD2_SPELL_PALADIN, 39343],
		[IE_IWD2_SPELL_RANGER, 39344],
		[IE_IWD2_SPELL_SORCERER, 39345],
		[IE_IWD2_SPELL_WIZARD, 11027],
		[IE_IWD2_SPELL_DOMAIN, 0],
	];
	// GemRB.GetKnownSpell* resolve the slot to its actor inside the binding (Game::FindPC); the
	// port's Spellbook helper takes the actor, so resolve it once through the chargen seam. The
	// port passed the slot number, so this block never printed (CHU-84).
	const charActor = slotActor(svc, "iwd2/CharOverview");
	for (const [bookType, bookRef] of bookTypes) {
		// Spellbook.GetKnownSpells (Spellbook.py:78–94) — a module call, as
		// CharOverview.py:235–238 imports the module; never an `svc` member.
		const known = charActor ? getKnownSpells(charActor, bookType, svc) : [];
		if (!known.length) continue;
		let nameRef = bookRef;
		if (nameRef === 0) nameRef = 39346 + clericKitOffset; // :244–245
		addText(`\n[color=FFFF00]${svc.GetString?.(nameRef)}[/color]\n`);
		for (const spell of known) addText(`${svc.GetString?.(spell.SpellName)}\n`);
	}
}

/**
 * UpdateOverview (CharOverview.py:44–252) — the frame, the eight step buttons, the five
 * persistent buttons and the running description. Called by every chargen window's OnLoad
 * with its own step number.
 * @param {object} svc the GUI-script facade
 * @param {number} currentStep 1-based step
 * @returns {object|null} the GUICG 0 frame
 */
export function updateOverview(svc, currentStep) {
	globalStep = currentStep; // :48
	overviewSvc = svc;
	charGenWindow = svc.loadWindow?.(0, "GUICG"); // :50
	if (!charGenWindow) {
		Log(LogLevel.ERROR, "iwd2/CharOverview", "GUICG window 0 is unavailable");
		return null;
	}

	portraitButton = charGenWindow.getControl(12); // :52
	portraitButton?.setFlags?.(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);

	// :56–60 — the token carries the large portrait chosen earlier
	const portraitName = svc.GetToken?.("LargePortrait");
	if (currentStep > 1 && portraitButton) {
		// Button.SetPicture(resref, default) — the shared binding (CHU-36: Button.setPicture takes
		// a sprite, and the resref string was stored as the picture)
		buttonSetPicture(svc, portraitButton, portraitName, "NOPORTLG"); // :58
		portraitButton.setState(ButtonState.DISABLED); // :59
	}

	// :63–72 — the step buttons: only the step just completed is live and default
	for (let i = 0; i < STEPS.length; i++) {
		const step = STEPS[i];
		const button = charGenWindow.getControl(i);
		stepButtons.set(step, button);
		button?.setText?.(svc.getString?.(STEP_TEXT[i]) ?? "");
		let state = ButtonState.DISABLED;
		if (currentStep - 1 === i) {
			state = ButtonState.ENABLED;
			button?.makeDefault(); // :69 MakeDefault (GUIClasses.py:346–347)
			button?.setAction?.(ControlAction.Click, () => nextPress(svc)); // OnPress(NextPress)
		}
		button?.setState?.(state);
	}

	// :76–120 — the persistent buttons, with the per-step exceptions
	for (const [key, [controlId, text, stateIndex, handler]] of Object.entries(PERSIST_LOOKUP)) {
		const button = charGenWindow.getControl(controlId);
		persistButtons.set(key, button);
		let textRef = text;
		let state = STATES[stateIndex];
		let action = handler;
		let makeKey = null;
		if (action === "back") action = () => backPress(svc);
		else if (action === "startOver") action = () => startOver(svc);

		if (key === "Bio" && currentStep === 9) {
			state = STATES[1];
			action = () => bioPress(svc); // :92 CharGen9.BioPress
		}
		if (key === "Import" && currentStep === 1) {
			state = STATES[1];
			action = () => importPress(svc); // :97
		}
		if (key === "Back") {
			if (currentStep === 1) {
				state = STATES[0];
				action = null;
			} else makeKey = "escape"; // :104 MakeEscape
		}
		if (key === "Next" && currentStep === 9) {
			// :107 `State = 1` — a literal, not States[1]: IE_GUI_BUTTON_PRESSED (GUIDefines.py:117)
			state = ButtonState.PRESSED;
			action = () => nextPress(svc);
			makeKey = "default"; // :109 MakeDefault
		}
		if (key === "Start" && currentStep === 1) {
			textRef = 13727; // :114
			action = () => cancelPress(svc);
			makeKey = "escape"; // :114 MakeEscape
		}

		button?.setText?.(svc.getString?.(textRef) ?? "");
		button?.setState?.(state);
		if (action) button?.setAction?.(ControlAction.Click, action);
		// upstream calls MakeEscape/MakeDefault inside the checks (:104, :109, :114), before SetText
		if (makeKey === "escape") button?.makeEscape();
		else if (makeKey === "default") button?.makeDefault();
	}

	// :122–124 — the description pane is also the window's event proxy
	textAreaControl = charGenWindow.getControl(9);
	charGenWindow.setEventProxy?.(textAreaControl);

	appendOverviewDetails(svc, currentStep);
	return charGenWindow;
}

/** CharOverview.py:254–260 — the step just completed, or the last one starting the game. */
export function nextPress(svc) {
	if (STEPS.length > globalStep - 1) svc.setNextScript?.(STEPS[globalStep - 1]);
	// :258–260 — the last step is CharGen9's: it finalises the character and hands over
	// to SPPartyFormation.
	else charGen9NextPress(svc);
}

/** CharOverview.py:262–269 — drop the half-built character and return to the party. */
export function cancelPress(svc) {
	const slot = svc.getVar("Slot") ?? 0;
	svc.createPlayer?.("", slot | 0x8000); // :265 — the high bit removes the slot
	charGenWindow?.close?.();
	svc.setNextScript?.("SPPartyFormation");
}

/** CharOverview.py:292–295 — start over goes through the import file picker. */
export function importPress(svc) {
	svc.SetToken?.("NextScript", "CharGen");
	svc.setNextScript?.("ImportFile");
}

/**
 * StartOver (CharOverview.py:271–290) — the confirmation dialog (GUICG 53) whose Yes
 * restarts character generation from the first page.
 */
export function startOver(svc) {
	const window = svc.loadWindow?.(53, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/CharOverview", "GUICG window 53 (start over) is unavailable");
		return null;
	}
	const restartGen = () => {
		window.close?.();
		charGenWindow?.close?.();
		svc.setNextScript?.("CharGen");
	};
	const yes = window.getControl(0); // :280–282
	yes?.setText?.(svc.getString?.(13912) ?? "");
	yes?.setAction?.(ControlAction.Click, restartGen);
	const no = window.getControl(1); // :284–286
	no?.setText?.(svc.getString?.(13913) ?? "");
	no?.setAction?.(ControlAction.Click, () => window.close?.());
	window.getControl(2)?.setText?.(svc.getString?.(40275) ?? ""); // :288–289
	return window;
}

/**
 * BackPress (CharOverview.py:297–315) — clear the variable that belongs to the step being
 * left, then go to the previous page (Gender's predecessor is CharGen itself).
 */
export function backPress(svc) {
	if (globalStep === 2) {
		svc.setVar?.("Gender", 0); // :300
		const myChar = svc.getVar("Slot");
		svc.SetPlayerStat?.(myChar, IE.IE_SEX, 0);
	} else if (globalStep === 3) svc.setVar?.("Race", 0);
	else if (globalStep === 4) svc.setVar?.("Class", 0);
	else if (globalStep === 5) svc.setVar?.("Alignment", 0);
	else if (globalStep === 6) {
		for (let i = 0; i < 7; i++) svc.setVar?.(`Ability ${i}`, 0); // :307–308
	} else if (globalStep === 9) svc.SetToken?.("CHARNAME", "");

	let scriptName = `CharGen${globalStep - 1}`;
	if (globalStep === 2) scriptName = "CharGen"; // :312
	svc.setNextScript?.(scriptName);
}

/**
 * The Bio button's handler, which lives in iwd2/CharGen9.py (`:92`). Kept as a named
 * export because UpdateOverview wires the button through it (`:92`).
 */
export function bioPress(svc) {
	return charGen9BioPress(svc);
}

/** The shared frame window (CharOverview.py:22), for the chargen windows and tests. */
export function getCharGenWindow() {
	return charGenWindow;
}
/** The description pane (CharOverview.py:23). */
export function getTextAreaControl() {
	return textAreaControl;
}
/** The persistent buttons (CharOverview.py:26), keyed `Bio`, `Back`, `Next`, … — CharGen9's
 * OnLoad unpresses the Next button through this map (`iwd2/CharGen9.py:24–26`). */
export function getPersistButtons() {
	return persistButtons;
}
/** The current step (CharOverview.py:28). */
export function getGlobalStep() {
	return globalStep;
}
