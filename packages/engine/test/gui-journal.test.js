// Pins for GUIJRNL.py (journal window) + the GemRB.GetJournalSize/GetJournalEntry/
// SetJournalEntry bindings (GUIScript.cpp:5003–5139).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { registerScriptableWindow, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Window } from "../src/core/GUI/Window.js";
import { Journal } from "../src/core/Journal.js";
import {
	addUserEntry,
	deleteEntry,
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
	updateJournalNote,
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
		GetGameVar: (name) => game.getGlobal(String(name).toUpperCase(), 0),
		GetGameTime: () => Math.trunc(game.gameTime / 15), // seconds (GUIScript.cpp:4797)
		SetToken: (name, value) => tokens.set(name, value),
		getVar: (name) => dict.get(name) ?? null,
		setVar: (name, value) => dict.set(name, value),
		GetJournalSize: (chapter, section) => getJournalSize(game, chapter, section),
		GetJournalEntry: (chapter, index, section) => getJournalEntry(game, chapter, index, section),
		SetJournalEntry: (text, section, chapter, feedback) => {
			calls.push({ text, section, chapter, feedback });
			setJournalEntry(game, text, section, chapter, feedback, (t) => {
				const ref = 500 + calls.length - 1;
				strings.set(ref, t);
				return ref;
			});
		},
		// The port-only note edit (decisions 2026-12-06): the same engine law the facade's
		// `updateJournalNote` binding runs, over this fixture's string table.
		updateJournalNote: (ref, chapter, text) =>
			updateJournalNote(game, ref, chapter, text, (strRef, content) => {
				// A real override table updates the ref it owns and allocates for INVALID
				// (GUIScript.cpp:5122–5126); the fake keeps the same contract.
				const next =
					strRef >>> 0 !== ieStrRef.INVALID && strRef >>> 0 >= ieStrRef.OVERRIDE_START
						? strRef
						: 500 + calls.length + 1;
				strings.set(next, content);
				return next;
			}),
		getFont: () => font,
		loadWindow: (id) => loadWindow?.(id) ?? null,
		getView: (group) => (group === "WIN_JRNL" ? svc.journalWindow : null),
		hasResource: (ref) => ref === "worldm25",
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

	// Authored quest updates still use the live campaign chapter and the
	// supplied numeric quest group.
	setJournalEntry(game, 502, 1, 1, 0xffffffff, null);
	assert.equal(game.journal.findJournalEntry(502).chapter, 2);
	assert.equal(game.journal.findJournalEntry(502).group, 1);
	setJournalEntry(game, 503, 1, -1, 0xffffffff, null);
	assert.equal(game.journal.findJournalEntry(503).group, 2);
	// numeric INVALID clears the whole journal.
	setJournalEntry(game, -1, 0, 2, 0xffffffff, null);
	assert.equal(game.journal.getJournalCount(), 0);
});

test("the invalid journal StrRef cannot be edited or passed to the delete confirmation", () => {
	const game = makeGame(new Map());
	game.journal.appendLoadedEntry({ strRef: ieStrRef.INVALID, section: 0, chapter: 2 });
	const count = game.getJournalCount();
	deleteEntry(
		null,
		{ loadWindow: () => assert.fail("Delete opened for an invalid reference") },
		{
			Text: ieStrRef.INVALID,
			Chapter: 2,
		},
	);
	assert.equal(
		updateJournalNote(game, ieStrRef.INVALID, 2, "edit", () =>
			assert.fail("Wrote an invalid note"),
		),
		false,
	);
	assert.equal(game.getJournalCount(), count);
});

test("InitJournalWindow binds the chapter radios, date order and name/date sorting", () => {
	const strings = new Map();
	const game = makeGame(strings);
	const font = new Font(null, 10, 8);
	const win = makeJournalWindow("GUIJRNLT1", font);
	const svc = makeSvc({ game, strings, font });
	svc.journalWindow = win;

	initJournalWindow(win, svc);
	assert.equal(svc.dict.get("Section"), 1, "Quests is the initial section");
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
	// GUIJRNL.py:257–267 asks on each press, even after the window opened.
	svc.dict.set("oldgame", 1);
	win.getControl(3).performAction(ControlAction.Click);
	assert.equal(svc.tokens.get("CurrentChapter"), "1");
	svc.dict.set("oldgame", 0);
	win.getControl(3).performAction(ControlAction.Click);
	assert.equal(svc.tokens.get("CurrentChapter"), "0");
	const own = svc.gameType;
	assert.equal(win.getControl(5).text, "(15873)");
	svc.gameType = "iwdee"; // its chapter 0 has a name (PROLOGUE-1)
	nextChapterPress(svc);
	prevChapterPress(svc);
	assert.equal(svc.tokens.get("CurrentChapter"), "0");
	assert.equal(win.getControl(5).text, "(16202)");
	svc.gameType = own;
	nextChapterPress(svc);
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
	// R20-TEST-05 / r2210 — the User page is TEXT, not an option list: GUIJRNL.py:233–236
	// prints each note under its date in the player-journal colour. The port's selector path
	// rendered the page empty, which is what this assertion now guards.
	const userPage = win.getControl(1).text;
	assert.ok(userPage.includes("User note"), "the note's text prints");
	assert.ok(userPage.includes("User body"), "the note's body prints");
	// The date is the note's title (GUIJRNL.py:233–235): it prints first, then the note body.
	assert.ok(
		userPage.startsWith("\n10 days, hour 0, year 1368"),
		`the date titles the note; text=${JSON.stringify(userPage.slice(0, 80))}`,
	);
	assert.ok(userPage.indexOf("User note") < userPage.indexOf("User body"));
	assert.equal(
		win.getControl(1).selectOptions?.spans?.length ?? 0,
		0,
		"no option list is installed on the user page",
	);

	game.gameTime = 4500 * 24 * 10; // the editor title prints the current date
	svc.gameType = "bg2ee";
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
	// NOTEDATE-1: it stands on the dark top bar, so it is light.
	assert.equal(editor.getControl(0x10000005).textColor.r, 206);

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
	assert.ok(win.getControl(1).text.includes("My note"), "the page refreshed after saving");

	// Re-selecting a saved note opens the editor on it (the port extension upstream's
	// own Python leaves as a TODO, GUIJRNL.py:220–222) and Done writes the new text
	// through updateJournalNote, then closes (r2096).
	const note = game.journal.findJournalEntry(500);
	// The editor takes GetJournalEntry's view of the note (GUIJRNL.py:201–204).
	addUserEntry(svc, { Text: 500, Chapter: 2, GameTime: 0 });
	// The replaced subview is the Text.Focus'ed area (GUIJRNL.py:150–154).
	const editArea = editor.focusedView();
	assert.equal(editArea.queryText(), "My note", "the editor seeds the saved text");
	assert.equal(editor.getControl(3).isDisabled(), false, "revert is live while editing");
	editArea.setText("My renamed note");
	editor.getControl(1).performAction(ControlAction.Click);
	assert.equal(editor.firstScriptingRef(), null, "Done closes the editor instead of refusing");
	assert.equal(strings.get(note.strRef), "My renamed note");
	assert.ok(win.getControl(1).text.includes("My renamed note"), "the page shows the edited note");

	// DeleteEntry opens the authored draft-discard confirmation.
	win.getControl(10).performAction(ControlAction.Click);
	assert.ok(editor, "a fresh editor for the delete flow");
	editor.getControl(4).performAction(ControlAction.Click);
	assert.ok(confirmWin, "GUIJRNL:8 loaded");
	assert.equal(confirmWin.getControl(0).text, "(11973)");
	assert.equal(confirmWin.getControl(1).text, "(13727)");
	assert.equal(confirmWin.getControl(3).text, "(57669)");
	confirmWin.getControl(0).performAction(ControlAction.Click);
	// The edit rewrote the note's text through a fresh override ref (SetJournalEntry's own
	// allocation), so the discard check follows the ref the journal now carries.
	assert.equal(
		game.journal.findJournalEntry(note.strRef),
		note,
		"discard leaves the saved note intact",
	);
	win.clearScriptingRefs();
});

test("BG2:EE stock GUIJRNL opens from the authored menu button and restores the HUD", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const {
		bootEngine,
		CHUImporter,
		createWindowFromChu,
		EventMgr,
		extToType,
		getScriptingView,
		parseChu,
		selectionChanged,
		SV_HEIGHT,
		SV_WIDTH,
		toggleJournalWindow,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
	} = await import("../src/index.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => eng.getButtonFont?.() ?? null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
			hasFeature: eng.gameData.services.hasFeature,
			getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
		}),
	);

	const pack = "GUIW10";
	const bytes = eng.scheduler.getBytesSync(pack, extToType("chu"));
	assert.ok(bytes, "stock BG2:EE GUIW10 is mounted");
	const chu = parseChu(bytes, pack);
	const createHudWindow = (id) =>
		createWindowFromChu(
			chu,
			chu.windows.findIndex((w) => w.windowId === id),
			{
				windowManager: manager,
				getString: (ref) => eng.getString(ref),
				getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
				getButtonFont: () => eng.getButtonFont?.() ?? null,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
				scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
				hasFeature: eng.gameData.services.hasFeature,
			},
		);
	const menu = createHudWindow(0);
	const actions = createHudWindow(3);
	const messages = createHudWindow(12);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	actions.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	messages.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	actions.setFlags(WindowFlags.Borderless, BitOp.OR);
	messages.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);
	viewAddAlias(actions, "ACTWIN", 0, true);
	viewAddAlias(messages, "MSGWIN", 0, true);
	const views = { OPTWIN: menu, ACTWIN: actions, MSGWIN: messages, GAMEWIN: manager.gameWin };

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	assert.equal(eng.game.selectPCSingle(fighter.InParty), true);

	const gamePause = (mode = 0, flags = 0) => {
		if (mode === 3) return eng.isPaused() ? 1 : 0;
		const on = mode === 2 ? !eng.isPaused() : mode === 1;
		eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
		return eng.isPaused() ? 1 : 0;
	};
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		hasResource: (ref, type) => eng.gameData.exists(ref, type, true),
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		GetGameVar: (name) => eng.guiScript.getGameVar(name),
		GetGameTime: () => Math.trunc(eng.game.gameTime / 15),
		getString: (ref) => eng.getString(ref),
		getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => views[name] ?? null,
		loadWindow: (id, packName, pos) => manager.loadWindow(id, packName, pos),
		GetJournalSize: (chapter, section) => eng.guiScript.getJournalSize(chapter, section),
		GetJournalEntry: (chapter, index, section) =>
			eng.guiScript.getJournalEntry(chapter, index, section),
		SetJournalEntry: (refOrText, section, chapter, feedback) =>
			eng.guiScript.setJournalEntry(refOrText, section, chapter, feedback),
		gamePause,
		gameControl: eng.control,
		updatePortraitWindow: () => false,
		closeContainerWindow: () => false,
		playSound: () => false,
	};
	eng.guiHooks.selectionChanged = () => selectionChanged(svc);

	const journalButton = menu.getControl(2); // optionTables Journal control
	toggleJournalWindow(svc, journalButton);
	const page = getScriptingView("WIN_TOP", 0);
	assert.equal(page.windowId, 2, "authored journal page");
	assert.equal(getScriptingView("WIN_JRNL", 0), page, "InitJournalWindow aliased WIN_JRNL");
	assert.equal(eng.isPaused(), true, "the top-window law pauses");
	assert.equal(manager.gameWin.isDisabled(), true);
	assert.equal(actions.isVisible(), false);
	assert.equal(messages.isVisible(), false);
	assert.equal(journalButton.state, ButtonState.SELECTED);
	assert.equal(eng.guiScript.getVar("OPTBTN"), 2);

	// the authored page carries the chapter label and the entry list
	assert.ok(page.getControl(5).text.length > 0, "chapter name label");
	assert.equal(page.getControl(1).controlId, 1, "the journal TextArea");

	// toggling again closes it and restores the HUD
	toggleJournalWindow(svc, journalButton);
	assert.equal(getScriptingView("WIN_TOP", 0), null);
	assert.equal(eng.isPaused(), false);
	assert.equal(manager.gameWin.isDisabled(), false);
	assert.equal(actions.isVisible(), true);
	assert.equal(messages.isVisible(), true);
	assert.equal(journalButton.state, ButtonState.UNPRESSED);
});
