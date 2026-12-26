// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIJRNL.py — PST's journal, quests, bestiary and log windows.
//
// Four windows of the GUIJRNL pack: the menu page (window 0, buttons 0–3), the quests page
// (window 1), the bestiary page (window 2) and the log page (window 3). PST's is nothing
// like the shared journal: it has **no chapters, sections or user entries** — its quests and
// beasts are computed from `quests.ini`/`beasts.ini` on every open.
//
// The quest law (`:146–234`): `EvaluateAllQuests` walks `quests.ini`'s `init/questcount` and
// asks `EvaluateQuest` per tag, which first tries every `possibleEndings` letter suffix
// against its `completeChecks`/`cVar`/`cValue`/`cCondition` block and keeps the first one
// that holds (`(1, descCompleted)`), then the unsuffixed `assignedChecks`/`aVar`/… block
// (`(0, descAssigned)`), else nothing. The suffix is `chr(ord('A') + e)` for `e > 0`, so the
// first *suffixed* ending is `B`, not `A` (:185–188) — upstream's own off-by-one, kept. A
// quest whose completion checks are all absent therefore counts as *completed* with the
// default description (:189–199), which is why the two lists are rebuilt, never patched.
//
// The bestiary law (`:238–325`): `EvaluateAllBeasts` counts `beasts.ini`'s
// `init/beastcount`, skips anything `GameIsBeastKnown` has not seen, and files each beast
// under its own `class` cell (0 = PC-side, 1 = NPC-side), then sorts both lists.
//
// The log law (`:330–361`): the last **250** chapter-0 entries, each prefixed with
// `[color=FFFF00]` + strref 19310 + ` <day>` + `:[/color]` where day is
// `1 + int((STARTTIME + GameTime) / 86400)` from the `YEARS` table's `STARTTIME/VALUE` cell.
// Entries upstream never emits a header for missing indices — `GetJournalEntry` answers None
// and the loop skips it, which is what keeps a short journal from printing 250 headers.
//
// `svc` seams: loadWindow, getString, getVar, setVar, loadTable, GetINIQuestsKey,
// GetINIBeastsKey, GameIsBeastKnown, GetGameVar, GetJournalSize, GetJournalEntry, gs.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import {
	buttonSetPicture,
	controlSetVarAssoc,
	tableGetValue,
	textAreaSetOptions,
} from "../../plugins/GUIScript/GUIScript.js";
import { createButton } from "../GUIClasses.js";
import {
	closeTopWindow,
	createTopWinLoader,
	openWindowOnce,
	toggleWindow,
} from "../GUICommonWindows.js";

/** GUIJRNL.py:23–41 — the module globals, exactly like the Python ones. */
let quests = [[], []];
let selectedQuestClass = 0;
let beasts = [[], []];
let selectedBeastClass = 0;
let beastImage = null;
let startTime = 0;
/** GUIJRNL.py:87, :243 — the two list/description pairs, upstream's `global`s. */
let questsList = null;
let questDesc = null;
let beastsList = null;
let beastDesc = null;

/** GUIJRNL.py:11–14 — the four windows, and the strrefs of the menu page. */
const WINDOW_ID = 0;
const PACK = "GUIJRNL";
const STR_QUESTS = 20430;
const STR_BEASTS = 20634;
const STR_JOURNAL = 20635;
const STR_DONE = 20636;

/** GUIJRNL.py:53–57 — the `YEARS` cell the log's day numbering starts from. */
const YEARS_TABLE = "YEARS";
const START_TIME_ROW = "STARTTIME";
const START_TIME_COLUMN = "VALUE";
/** GUIJRNL.py:345–349 — the log's frame and header pieces. */
const LOG_FRAME = 250;
const SECONDS_PER_DAY = 86400;
const STR_DAY = 19310;
const LOG_HEADER_COLOR = "[color=FFFF00]";

/** A control the pack does not author: logged, then skipped (rule 12). */
function missingControl(id, where) {
	Log(LogLevel.WARNING, "pst/GUIJRNL", "{}: GUIJRNL has no control {}", where, id);
	return null;
}

function setTextRef(control, ref, svc) {
	if (!control) return;
	if (ref === null || ref === undefined) control.setText(null);
	else if (typeof ref === "string") control.setText(ref);
	else control.setText(svc.getString?.(ref) ?? String(ref));
}

/** GUIJRNL.py:50–75 — the menu page: Quests, Beasts, Journal, Done. */
export function initJournalWindow(journalWindow, svc) {
	// :53–55 — the log's day counter comes from the game's YEARS table.
	const table = svc.loadTable?.(YEARS_TABLE) ?? null;
	if (table) startTime = tableGetValue(table, START_TIME_ROW, START_TIME_COLUMN) ?? 0;
	else Log(LogLevel.ERROR, "pst/GUIJRNL", "InitJournalWindow: {} is missing", YEARS_TABLE);

	const pages = [
		[0, STR_QUESTS, () => openQuestsWindow(svc)],
		[1, STR_BEASTS, () => openBeastsWindow(svc)],
		[2, STR_JOURNAL, () => openLogWindow(svc)],
	];
	for (const [id, ref, action] of pages) {
		const button = journalWindow.getControl(id);
		if (!button) {
			missingControl(id, "InitJournalWindow");
			continue;
		}
		setTextRef(button, ref, svc);
		button.setAction(ControlAction.Click, action);
	}

	// :59–62 — Done closes the page and is the Escape route.
	const done = journalWindow.getControl(3);
	if (done) {
		setTextRef(done, STR_DONE, svc);
		done.setAction(ControlAction.Click, () => journalWindow.close());
		done.makeEscape();
	} else {
		missingControl(3, "InitJournalWindow");
	}
}

/** ToggleJournalWindow / OpenJournalWindow (pst/GUIJRNL.py:71) — top window 0. */
export function toggleJournalWindow(svc, btn = null) {
	return createTopWinLoader(
		svc,
		WINDOW_ID,
		PACK,
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initJournalWindow(window, svc),
		null,
	)(btn);
}

export function openJournalWindow(svc, btn = null) {
	return createTopWinLoader(
		svc,
		WINDOW_ID,
		PACK,
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initJournalWindow(window, svc),
		null,
	)(btn);
}

/** CloseAll (pst/GUIJRNL.py:73–75) — the sub-page closes and the top window goes with it. */
export function closeAll(win, svc) {
	win?.close();
	closeTopWindow(svc);
}

/* ------------------------------------------------------------------ quests --- */

/**
 * OpenQuestsWindow (pst/GUIJRNL.py:78–133) — window 1 with the Assigned/Completed filter, the
 * list and the description area.
 * @param {object} svc the GUI-script facade
 */
export function openQuestsWindow(svc) {
	const win = svc.loadWindow?.(1, PACK); // :89
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUIJRNL", "OpenQuestsWindow: GUIJRNL window 1 is unavailable");
		return null;
	}

	// :91–109 — the two filter buttons set the class, re-label the header and repopulate.
	const assigned = win.getControl(8);
	if (assigned) {
		setTextRef(assigned, 39433, svc);
		assigned.setAction(ControlAction.Click, () => {
			setTextRef(win.getControl(0x10000005), 38585, svc); // "Assigned Quests"
			selectedQuestClass = 0;
			populateQuestsList(svc);
		});
	} else {
		missingControl(8, "OpenQuestsWindow");
	}
	const completed = win.getControl(9);
	if (completed) {
		setTextRef(completed, 39434, svc);
		completed.setAction(ControlAction.Click, () => {
			setTextRef(win.getControl(0x10000005), 39527, svc); // "Completed Quests"
			selectedQuestClass = 1;
			populateQuestsList(svc);
		});
	} else {
		missingControl(9, "OpenQuestsWindow");
	}

	// :111–115 — Back closes this page; it takes the focus after the modal-free open.
	const back = win.getControl(5);
	if (back) {
		setTextRef(back, 46677, svc);
		back.setAction(ControlAction.Click, () => win.close());
		back.makeEscape();
		back.focus();
	} else {
		missingControl(5, "OpenQuestsWindow");
	}

	// :117–119 — Done closes the page *and* the journal behind it.
	const done = win.getControl(0);
	if (done) {
		setTextRef(done, STR_DONE, svc);
		done.setAction(ControlAction.Click, () => closeAll(win, svc));
	} else {
		missingControl(0, "OpenQuestsWindow");
	}

	// :121–125 — the list is the page's event proxy and holds the row in SelectedQuest.
	questsList = win.getControl(1);
	if (questsList) {
		controlSetVarAssoc(svc.gs ?? svc, questsList, "SelectedQuest", null);
		questsList.setAction(ControlAction.CustomAction, () => onJournalQuestSelect(svc));
	} else {
		missingControl(1, "OpenQuestsWindow");
	}
	questDesc = win.getControl(3);
	win.setEventProxy(questsList); // :125

	evaluateAllQuests(svc); // :127
	populateQuestsList(svc); // :128
	return win; // port: the caller (and the tests) can name the page
}

/** OnJournalQuestSelect (pst/GUIJRNL.py:136–139) — print the selected quest's description. */
export function onJournalQuestSelect(svc) {
	const row = svc.getVar?.("SelectedQuest");
	const quest = quests[selectedQuestClass]?.[row ?? -1];
	if (!quest) {
		// Port addition (rule 12): upstream would IndexError on the cleared selection.
		Log(LogLevel.WARNING, "pst/GUIJRNL", "OnJournalQuestSelect: no quest in row {}", row);
		return;
	}
	setTextRef(questDesc, Number(quest[1]), svc); // :144 QuestDesc.SetText(int(q[1]))
}

/** PopulateQuestsList (pst/GUIJRNL.py:141–147) — clear the selection, then list the titles. */
export function populateQuestsList(svc) {
	svc.setVar?.("SelectedQuest", null); // :148
	questDesc?.setText(""); // :149 QuestDesc.Clear()

	const options = [];
	for (const quest of quests[selectedQuestClass] ?? []) {
		// :151–152 — "- " plus the INI title resolved through the TLK.
		const ref = Number(svc.GetINIQuestsKey?.(String(quest[0]), "title", "0") ?? 0);
		options.push(`- ${svc.getString?.(ref) ?? ""}`);
	}
	if (questsList) textAreaSetOptions(svc.gs ?? svc, questsList, options); // :153
}

/**
 * EvaluateCondition (pst/GUIJRNL.py:149–162) — the four comparisons `quests.ini` uses. Upstream
 * prints an unknown condition and returns None (falsy); the port logs it (rule 12).
 * @returns {boolean|null}
 */
export function evaluateCondition(svc, varName, value, condition) {
	const curValue = Number(svc.GetGameVar?.(varName) ?? 0);
	const other = Number(value);
	if (condition === "EQ") return curValue === other;
	if (condition === "NE") return curValue !== other;
	if (condition === "GT") return curValue > other;
	if (condition === "LT") return curValue < other;
	Log(LogLevel.WARNING, "pst/GUIJRNL", "EvaluateCondition: unknown condition {}", condition);
	return null;
}

/**
 * EvaluateQuest (GUIJRNL.py:175–219) — the first satisfied ending wins, then the assigned
 * block, else nothing.
 * @param {number} index the quests.ini tag
 * @returns {[number, string]|null} `[1, descCompleted]`, `[0, descAssigned]` or null
 */
export function evaluateQuest(svc, index) {
	const tag = String(index);
	const endings = Number(svc.GetINIQuestsKey?.(tag, "possibleEndings", "1") ?? 1);

	for (let e = 0; e < endings; e++) {
		const suffix = e === 0 ? "" : String.fromCharCode("A".charCodeAt(0) + e); // :184–187
		let completed = true;
		const checks = Number(svc.GetINIQuestsKey?.(tag, `completeChecks${suffix}`, "0") ?? 0);
		for (let i = 1; i <= checks; i++) {
			const name = svc.GetINIQuestsKey?.(tag, `cVar${suffix}${i}`, "");
			const value = svc.GetINIQuestsKey?.(tag, `cValue${suffix}${i}`, "0");
			const condition = svc.GetINIQuestsKey?.(tag, `cCondition${suffix}${i}`, "EQ");
			completed = completed && Boolean(evaluateCondition(svc, name, value, condition));
			if (!completed) break; // :194
		}
		if (completed) {
			return [1, svc.GetINIQuestsKey?.(tag, `descCompleted${suffix}`, "0")]; // :197–199
		}
	}

	let assigned = true;
	const checks = Number(svc.GetINIQuestsKey?.(tag, "assignedChecks", "0") ?? 0);
	for (let i = 1; i <= checks; i++) {
		const name = svc.GetINIQuestsKey?.(tag, `aVar${i}`, "");
		const value = svc.GetINIQuestsKey?.(tag, `aValue${i}`, "0");
		const condition = svc.GetINIQuestsKey?.(tag, `aCondition${i}`, "EQ");
		assigned = assigned && Boolean(evaluateCondition(svc, name, value, condition));
		if (!assigned) break; // :212
	}
	if (assigned) return [0, svc.GetINIQuestsKey?.(tag, "descAssigned", "0")]; // :215–218

	return null;
}

/** EvaluateAllQuests (pst/GUIJRNL.py:209–217) — rebuild both lists from `init/questcount`. */
export function evaluateAllQuests(svc) {
	quests[0].length = 0; // :222–223 del quests[0][:], del quests[1][:]
	quests[1].length = 0;

	const count = Number(svc.GetINIQuestsKey?.("init", "questcount", "0") ?? 0); // :225
	for (let i = 0; i < count; i++) {
		const result = evaluateQuest(svc, i); // :227
		if (result) quests[result[0]].push([i, result[1]]); // :229
	}
}

/* ----------------------------------------------------------------- bestiary --- */

/**
 * OpenBeastsWindow (pst/GUIJRNL.py:222–262) — window 2 with the PC/NPC filter, the list, the
 * runtime beast picture and the description area.
 * @param {object} svc the GUI-script facade
 */
export function openBeastsWindow(svc) {
	const win = svc.loadWindow?.(2, PACK); // :241
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUIJRNL", "OpenBeastsWindow: GUIJRNL window 2 is unavailable");
		return null;
	}

	const pc = win.getControl(5); // :243–245
	if (pc) {
		setTextRef(pc, 20637, svc);
		pc.setAction(ControlAction.Click, () => {
			selectedBeastClass = 0;
			populateBeastsList(svc);
		});
	} else {
		missingControl(5, "OpenBeastsWindow");
	}
	const npc = win.getControl(6); // :247–249
	if (npc) {
		setTextRef(npc, 20638, svc);
		npc.setAction(ControlAction.Click, () => {
			selectedBeastClass = 1;
			populateBeastsList(svc);
		});
	} else {
		missingControl(6, "OpenBeastsWindow");
	}

	const back = win.getControl(7); // :251–255
	if (back) {
		setTextRef(back, 46677, svc);
		back.setAction(ControlAction.Click, () => win.close());
		back.makeEscape();
		back.focus();
	} else {
		missingControl(7, "OpenBeastsWindow");
	}

	const done = win.getControl(4); // :257–259
	if (done) {
		setTextRef(done, STR_DONE, svc);
		done.setAction(ControlAction.Click, () => closeAll(win, svc));
	} else {
		missingControl(4, "OpenBeastsWindow");
	}

	beastsList = win.getControl(0); // :261–264
	if (beastsList) {
		win.setEventProxy(beastsList);
		controlSetVarAssoc(svc.gs ?? svc, beastsList, "SelectedBeast", null);
		beastsList.setAction(ControlAction.CustomAction, () => onJournalBeastSelect(svc));
	} else {
		missingControl(0, "OpenBeastsWindow");
	}

	// :266–267 — the picture is not authored in the CHU: CreateButton(8, 19, 19, 281, 441).
	beastImage = createButton(win, 8, 19, 19, 281, 441, svc.gs ?? svc);
	beastImage.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
	beastDesc = win.getControl(2); // :269

	evaluateAllBeasts(svc); // :271
	populateBeastsList(svc); // :272
	return win; // port: the caller (and the tests) can name the page
}

/** OnJournalBeastSelect (pst/GUIJRNL.py:264–272) — the beast's description and picture. */
export function onJournalBeastSelect(svc) {
	const row = svc.getVar?.("SelectedBeast");
	const beast = beasts[selectedBeastClass]?.[row ?? -1];
	if (beast === undefined) {
		Log(LogLevel.WARNING, "pst/GUIJRNL", "OnJournalBeastSelect: no beast in row {}", row);
		return;
	}
	const desc = svc.GetINIBeastsKey?.(String(beast), "desc0", "0"); // :268
	setTextRef(beastDesc, Number(desc), svc);
	const image = svc.GetINIBeastsKey?.(String(beast), "imageKnown", ""); // :271
	// :280 — BeastImage.SetPicture (image): an empty imageKnown is the string "", not None,
	// so it fails to load and Button_SetPicture logs (GUIScript.cpp:3391–3395) (CHU-60).
	setBeastPicture(svc, image ?? "");
}

/** OnJournalNPCPress (pst/GUIJRNL.py:280–284), OnJournalPCPress (:274) — the class switch. */
export function onJournalPCPress(svc) {
	selectedBeastClass = 0;
	populateBeastsList(svc);
}

export function onJournalNPCPress(svc) {
	selectedBeastClass = 1;
	populateBeastsList(svc);
}

/**
 * `SetPicture` on a control goes through SpriteFromPy upstream (GUIScript.cpp:3371–3399), so
 * the resref is resolved here and a miss is logged (rule 12).
 */
function setBeastPicture(svc, ref) {
	if (!beastImage) {
		Log(LogLevel.ERROR, "pst/GUIJRNL", "SetPicture('{}'): no beast image button", ref);
		return;
	}
	buttonSetPicture(svc, beastImage, ref); // the one Button_SetPicture law (CHU-59)
}

/** PopulateBeastsList (pst/GUIJRNL.py:287–294) — clear the pane, then list the names. */
export function populateBeastsList(svc) {
	svc.setVar?.("SelectedBeast", null); // :288
	beastDesc?.setText(""); // :289 BeastDesc.Clear()
	setBeastPicture(svc, "default"); // :290

	const options = [];
	for (const beast of beasts[selectedBeastClass] ?? []) {
		const ref = Number(svc.GetINIBeastsKey?.(String(beast), "name", "0") ?? 0);
		options.push(ref); // :292 — a strref list, unlike the quests' "- " strings
	}
	if (beastsList) textAreaSetOptions(svc.gs ?? svc, beastsList, options); // :294
}

/** EvaluateAllBeasts (pst/GUIJRNL.py:296–310) — known beasts by class, then sorted. */
export function evaluateAllBeasts(svc) {
	beasts[0].length = 0; // :297–298
	beasts[1].length = 0;

	const count = Number(svc.GetINIBeastsKey?.("init", "beastcount", "0") ?? 0); // :300
	for (let i = 0; i < count; i++) {
		if (!svc.GameIsBeastKnown?.(i)) continue; // :303–304
		const klass = Number(svc.GetINIBeastsKey?.(String(i), "class", "0") ?? 0); // :306
		if (beasts[klass]) beasts[klass].push(i);
	}
	// :309–310 — Python's list.sort() on ints; a class outside the two lists would be lost
	// upstream too, so the guard above is the port's only addition.
	beasts[0].sort((a, b) => a - b);
	beasts[1].sort((a, b) => a - b);
}

/* --------------------------------------------------------------------- log --- */

/** OpenLogWindow (pst/GUIJRNL.py:315–358) — the last 250 chapter-0 entries, day-numbered. */
export function openLogWindow(svc) {
	const win = svc.loadWindow?.(3, PACK); // :331
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUIJRNL", "OpenLogWindow: GUIJRNL window 3 is unavailable");
		return null;
	}

	const back = win.getControl(1); // :333–337
	if (back) {
		setTextRef(back, 46677, svc);
		back.setAction(ControlAction.Click, () => win.close());
		back.makeEscape();
		back.focus();
	} else {
		missingControl(1, "OpenLogWindow");
	}

	const done = win.getControl(0); // :339–341
	if (done) {
		setTextRef(done, STR_DONE, svc);
		done.setAction(ControlAction.Click, () => closeAll(win, svc));
	} else {
		missingControl(0, "OpenLogWindow");
	}

	const text = win.getControl(2); // :344–345
	win.setEventProxy(text);

	// :347–359 — the frame is fixed: the walk starts 250 entries back even when the journal
	// is shorter, and `GetJournalEntry` answers None for those, so nothing is printed.
	const size = Number(svc.GetJournalSize?.(0) ?? 0);
	let journalText = "";
	for (let i = size - LOG_FRAME; i < size; i++) {
		const entry = svc.GetJournalEntry?.(0, i); // :339
		if (entry === null || entry === undefined) continue; // :341–342

		// :349–351 — the day count starts at the YEARS table's STARTTIME.
		const gameTime = startTime + Number(entry.GameTime ?? 0);
		const day = Math.trunc(gameTime / SECONDS_PER_DAY);
		const date = String(1 + day);
		journalText += `${LOG_HEADER_COLOR}${svc.getString?.(STR_DAY) ?? ""} ${date}:[/color]`;
		journalText += ` ${svc.getString?.(entry.Text) ?? ""}\n\n`;
	}
	text?.setText(journalText); // :361
	win.focus();
	return win; // port: the caller (and the tests) can name the page
}

/** The module state (GUIJRNL.py:23–41), for tests. */
export function getQuests() {
	return quests;
}
export function getSelectedQuestClass() {
	return selectedQuestClass;
}
export function getBeasts() {
	return beasts;
}
export function getSelectedBeastClass() {
	return selectedBeastClass;
}
export function getBeastImage() {
	return beastImage;
}
export function getStartTime() {
	return startTime;
}
export function getQuestsList() {
	return questsList;
}
export function getBeastsList() {
	return beastsList;
}
/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstJournal() {
	quests = [[], []];
	selectedQuestClass = 0;
	beasts = [[], []];
	selectedBeastClass = 0;
	beastImage = null;
	startTime = 0;
	questsList = null;
	questDesc = null;
	beastsList = null;
	beastDesc = null;
}
