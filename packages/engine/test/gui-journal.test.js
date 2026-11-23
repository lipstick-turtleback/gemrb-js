// Pins for GUIJRNL.py (journal window) + the GemRB.GetJournalSize/GetJournalEntry/
// SetJournalEntry bindings (GUIScript.cpp:4985–5121).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { registerScriptableWindow, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { Window } from "../src/core/GUI/Window.js";
import { Journal } from "../src/core/Journal.js";
import { Region } from "../src/core/Region.js";
import {
	initJournalWindow,
	nextChapterPress,
	prevChapterPress,
	toggleOrderWindow,
} from "../src/GUIScripts/GUIJRNL.js";
import { ieVarsMap } from "../src/index.js";
import {
	getJournalEntry,
	getJournalSize,
	setJournalEntry,
} from "../src/plugins/GUIScript/GUIScript.js";

/** A minimal Game the journal bindings read: journal entries, GLOBAL vars, clock. */
function makeGame(strings) {
	const locals = new ieVarsMap();
	locals.set("CHAPTER", 2);
	const game = { gameTime: 0, locals };
	game.journal = new Journal(game);
	game.getJournalCount = () => game.journal.getJournalCount();
	game.getJournalEntry = (i) => game.journal.getJournalEntry(i);
	game.getGlobal = (key, fallback) => locals.find(key)?.value ?? fallback;
	for (const [ref, section, chapter, text, time] of [
		[100, 1, 2, "Zeta quest\nZeta body", 4500 * 30],
		[101, 1, 2, "Alpha quest\nAlpha body", 4500 * (24 * 50 + 6)],
		[102, 4, 2, "Journal title\nJournal body", 4500 * 40],
		[103, 1, 1, "Old quest\nOld body", 4500 * 20],
		[104, 0, 2, "User note\nUser body", 4500 * (24 * 10)],
		[105, 2, 2, "Solved quest\nSolved body", 4500 * 25],
	]) {
		locals.set("CHAPTER", chapter);
		game.gameTime = time;
		strings.set(ref, text);
		game.journal.addJournalEntry(ref, section, 0);
	}
	locals.set("CHAPTER", 2);
	return game;
}

function makeSvc({ game, strings, font, loadWindow }) {
	const dict = new Map();
	const tokens = new Map();
	setGuiDictionary(dict);
	const calls = [];
	const svc = {
		gameData: {
			loadTable: (ref) =>
				String(ref).toUpperCase() === "YEARS"
					? { queryFieldSigned: (row) => (row === "STARTYEAR" ? 1368 : 0) }
					: null,
		},
		getString: (ref) => {
			if (ref === 15980) {
				return `${tokens.get("GAMEDAYS")} days, hour ${tokens.get("HOUR")}, year ${tokens.get("YEAR")}`;
			}
			return strings.get(ref) ?? `(${ref})`;
		},
		getGameVar: (name) => game.getGlobal(String(name).toUpperCase(), 0),
		getGameTime: () => game.gameTime,
		setToken: (name, value) => tokens.set(name, value),
		getVar: (name) => dict.get(name) ?? null,
		setVar: (name, value) => dict.set(name, value),
		getJournalSize: (chapter, section) => getJournalSize(game, chapter, section),
		getJournalEntry: (chapter, index, section) => getJournalEntry(game, chapter, index, section),
		setJournalEntry: (text, section, chapter, feedback) => {
			calls.push({ text, section, chapter, feedback });
			setJournalEntry(game, text, section, chapter, feedback, (t) => {
				const ref = 500 + calls.length - 1;
				strings.set(ref, t);
				return ref;
			});
		},
		getFont: () => font,
		loadWindow: (id) => loadWindow?.(id) ?? null,
		getView: (group) => (group === "WIN_JRNL" ? svc.journalWindow : null),
		isTOB: true,
		dict,
		tokens,
		calls,
	};
	return svc;
}

function addControl(win, ctrl) {
	win.addSubview(ctrl);
	return ctrl;
}

function makeButton(win, id) {
	const button = new Button(new Region(0, 0, 10, 10));
	button.controlId = id;
	return addControl(win, button);
}

function makeLabel(win, id, font) {
	const label = new Label(new Region(0, 0, 10, 10), font, "");
	label.controlId = id;
	return addControl(win, label);
}

/** The CHU GUIJRNL:2 shaped window: chapter buttons 3/4, section radios 6–9,
 * action button 10, chapter label 5, list 1, sort label 0x1000000a. */
function makeJournalWindow(pack, font) {
	const win = new Window(new Region(0, 0, 640, 480));
	registerScriptableWindow(win, pack, 2);
	for (const id of [3, 4, 6, 7, 8, 9, 10]) makeButton(win, id);
	makeLabel(win, 5, font);
	makeLabel(win, 0x1000000a, font);
	const list = new TextArea(new Region(0, 20, 300, 400), font);
	list.controlId = 1;
	addControl(win, list);
	return win;
}

/** The stripped editor (GUIJRNL:9) and delete-confirm (GUIJRNL:8) windows. */
function makeEditorWindow(pack, font) {
	const win = new Window(new Region(0, 0, 400, 300));
	registerScriptableWindow(win, pack, 9);
	const area = new TextArea(new Region(10, 10, 300, 200), font);
	area.controlId = 0;
	addControl(win, area);
	for (const id of [1, 2, 3, 4]) makeButton(win, id);
	makeLabel(win, 5, font);
	makeLabel(win, 0x10000005, font);
	return win;
}

function makeConfirmWindow(pack, font) {
	const win = new Window(new Region(0, 0, 300, 200));
	registerScriptableWindow(win, pack, 8);
	makeButton(win, 0);
	makeButton(win, 1);
	const text = new TextArea(new Region(0, 0, 200, 100), font);
	text.controlId = 3;
	addControl(win, text);
	return win;
}

test("journal bindings filter by chapter/section and add or delete entries", () => {
	const strings = new Map();
	const game = makeGame(strings);
	assert.equal(getJournalSize(game, 2, 1), 2);
	assert.equal(getJournalSize(game, 2), 5, "section -1 counts every section");
	assert.equal(getJournalSize(game, 1, 1), 1);
	const first = getJournalEntry(game, 2, 0, 1);
	assert.deepEqual(first, { Text: 100, GameTime: 4500 * 30, Section: 1, Chapter: 2 });
	assert.equal(getJournalEntry(game, 2, 1, 1).Text, 101);
	assert.equal(getJournalEntry(game, 2, 2, 1), null, "the local index is exhausted");

	const refs = [];
	setJournalEntry(game, "A new note", 0, 2, 61434, (text) => {
		refs.push(text);
		return 501;
	});
	assert.deepEqual(refs, ["A new note"]);
	const added = game.journal.findJournalEntry(501);
	assert.equal(added.section, 0);
	assert.equal(added.chapter, 2);
	assert.equal(getJournalSize(game, 2, 0), 2);

	// chapter -1 resolves the GLOBAL CHAPTER at add time.
	setJournalEntry(game, 502, 1, -1, 0xffffffff, null);
	assert.equal(game.journal.findJournalEntry(502).chapter, 2);
	// numeric INVALID clears the whole journal.
	setJournalEntry(game, -1, 0, 2, 0xffffffff, null);
	assert.equal(game.journal.getJournalCount(), 0);
});

test("InitJournalWindow binds the chapter radios, date order and name/date sorting", () => {
	const strings = new Map();
	const game = makeGame(strings);
	const font = new Font(null, 10, 8);
	const win = makeJournalWindow("GUIJRNLT1", font);
	const svc = makeSvc({ game, strings, font });
	svc.journalWindow = win;

	initJournalWindow(win, svc);
	assert.equal(svc.dict.get("Section"), 1, "the last bound radio writes its value");
	assert.equal(win.getControl(6).state, ButtonState.SELECTED, "Quests radio is pressed");
	assert.equal(svc.tokens.get("CurrentChapter"), "2");
	const text = win.getControl(1).text;
	assert.ok(text.includes("Alpha quest") && text.includes("Alpha body"));
	assert.ok(text.includes("Zeta quest"));
	assert.ok(!text.includes("Old quest"), "chapter 1 entries stay off the chapter-2 page");
	assert.ok(!text.includes("Solved quest"), "another section is not listed");
	assert.ok(
		text.indexOf("Zeta quest") < text.indexOf("Alpha quest"),
		"default order is the entry date",
	);
	assert.ok(text.includes("50 days, hour 6, year 1368"), "entry dates come from the YEARS seed");
	assert.equal(win.getControl(0x1000000a).text, "(45202)", "date-sort label");

	// Order toggle (button 10) flips to name order; UpdateLogWindow then resets
	// the button caption to "Order" (GUIJRNL.py:214–225 runs after the toggle).
	win.getControl(10).performAction(ControlAction.Click);
	const sorted = win.getControl(1).text;
	assert.ok(sorted.indexOf("Alpha quest") < sorted.indexOf("Zeta quest"));
	assert.equal(win.getControl(10).text, "(4627)");
	assert.equal(win.getControl(0x1000000a).text, "(45228)");
	toggleOrderWindow(svc);
	assert.equal(win.getControl(0x1000000a).text, "(45202)");

	// Section radio 8 = Journal (4): its own entries and sort label.
	svc.dict.set("Section", 4);
	win.getControl(8).setState(ButtonState.SELECTED);
	win.getControl(8).performAction(ControlAction.Click);
	assert.ok(win.getControl(1).text.includes("Journal title"));
	assert.ok(!win.getControl(1).text.includes("Alpha quest"));

	// Chapter paging: prev leaves chapter 2, next returns to it.
	prevChapterPress(svc);
	assert.equal(svc.tokens.get("CurrentChapter"), "1");
	assert.equal(win.getControl(1).text, "");
	nextChapterPress(svc);
	assert.equal(svc.tokens.get("CurrentChapter"), "2");
	assert.ok(win.getControl(1).text.includes("Journal title"));

	win.clearScriptingRefs();
});

test("AddUserEntry swaps in an editable area and SaveEntry writes a user note", () => {
	const strings = new Map();
	const game = makeGame(strings);
	const font = new Font(null, 10, 8);
	const win = makeJournalWindow("GUIJRNLT2", font);
	let editor = null;
	let confirmWin = null;
	const svc = makeSvc({
		game,
		strings,
		font,
		loadWindow: (id) => {
			if (id === 9) {
				editor = makeEditorWindow("GUIJRNLT2E", font);
				return editor;
			}
			if (id === 8) {
				confirmWin = makeConfirmWindow("GUIJRNLT2C", font);
				return confirmWin;
			}
			return null;
		},
	});
	svc.journalWindow = win;
	initJournalWindow(win, svc);

	// User section (radio 9): the action button becomes "Add".
	svc.dict.set("Section", 0);
	win.getControl(9).setState(ButtonState.SELECTED);
	win.getControl(9).performAction(ControlAction.Click);
	assert.equal(win.getControl(10).text, "(45488)");
	assert.equal(win.getControl(0x1000000a).text, "");
	assert.ok(win.getControl(1).text.includes("User note"));

	game.gameTime = 4500 * 24 * 10; // the editor title prints the current date
	win.getControl(10).performAction(ControlAction.Click);
	assert.ok(editor, "GUIJRNL:9 loaded");
	assert.equal(editor.getControl(5), null, "the unused control 5 is deleted");
	const area = editor.getControl(0);
	assert.equal(area.isEditable(), true);
	assert.equal(editor.focusedView(), area, "Text.Focus");
	assert.ok(area.colors.normal.r === 33 && area.colors.background.b === 0x80);
	assert.equal(editor.getControl(3).isDisabled(), true, "revert starts disabled");
	// title = the current game date
	assert.equal(editor.getControl(0x10000005).text, "10 days, hour 0, year 1368");

	area.setText("My note");
	editor.getControl(1).performAction(ControlAction.Click);
	assert.deepEqual(svc.calls.at(-1), {
		text: "My note",
		section: 0,
		chapter: 2,
		feedback: 61434,
	});
	const added = game.journal.findJournalEntry(500);
	assert.equal(added.section, 0);
	assert.equal(added.chapter, 2);
	assert.equal(strings.get(500), "My note");
	assert.ok(win.getControl(1).text.includes("My note"), "the list refreshed after saving");

	// DeleteEntry opens the confirm dialog (upstream's deletion is a TODO).
	win.getControl(10).performAction(ControlAction.Click);
	assert.ok(editor, "a fresh editor for the delete flow");
	editor.getControl(4).performAction(ControlAction.Click);
	assert.ok(confirmWin, "GUIJRNL:8 loaded");
	assert.equal(confirmWin.getControl(0).text, "(11973)");
	assert.equal(confirmWin.getControl(1).text, "(13727)");
	assert.equal(confirmWin.getControl(3).text, "(57669)");
	confirmWin.getControl(0).performAction(ControlAction.Click);
	win.clearScriptingRefs();
});
