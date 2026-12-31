// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { registerScriptableWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { COLOR_TYPE, TextArea, TextAreaFlags } from "../src/core/GUI/TextArea.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import {
	endTextScreen,
	findTextRow,
	reactivateGame,
	replayTextScreen,
	startTextScreen,
	textScreenState,
	toggleAmbients,
} from "../src/GUIScripts/TextScreen.js";
import { textAreaSetChapterText } from "../src/plugins/GUIScript/GUIScript.js";

function resetScripting() {
	const refs = [];
	for (const defs of ScriptEngine.GUIDict.values()) refs.push(...defs.values());
	for (const ref of refs) ref.getObject?.()?.clearScriptingRefs?.();
	ScriptEngine.GUIDict.clear();
}

function addControl(win, control, id) {
	control.controlId = id;
	win.addSubview(control);
	return control;
}

/** The GUICHAP shape StartTextScreen mutates. */
function makeChapterWindow() {
	const win = new Window(new Region(0, 0, 640, 480));
	registerScriptableWindow(win, "GUICHAP", 62);
	const done = addControl(win, new Button(new Region(0, 400, 60, 20)), 0);
	const area = addControl(
		win,
		new TextArea(new Region(40, 40, 500, 300), new Font(null, 10, 8)),
		2,
	);
	const replay = addControl(win, new Button(new Region(70, 400, 60, 20)), 3);
	const caption = addControl(win, new Label(new Region(0, 10, 200, 12), null, ""), 0x10000000);
	const pic = addControl(win, new Button(new Region(300, 300, 100, 100)), 4);
	return { win, done, area, replay, caption, pic };
}

function makeTable(rows, { defaultValue = "NONE" } = {}) {
	return {
		rows,
		defaultValue,
		getRowIndex(name) {
			return rows.findIndex(([n]) => n === String(name).toUpperCase());
		},
		queryField(r, c) {
			if (r < 0 || c < 0) return defaultValue;
			const cell = rows[r]?.[1]?.[c];
			return cell === undefined || cell === "*" ? defaultValue : cell;
		},
		getColumnCount(r) {
			return rows[r]?.[1]?.length ?? 0;
		},
	};
}

function makeSvc(win, flags = {}) {
	const calls = {
		loads: [],
		pauses: [],
		strings: [],
		display: [],
		music: [],
		sounds: [],
		volumes: [],
		vars: new Map(),
		gameVars: new Map(),
		nextScript: [],
		disabled: [],
	};
	const tables = new Map();
	const views = new Map();
	const svc = {
		calls,
		tables,
		views,
		isBG2OrEE: true,
		getGameString: (id) => (id === 2 ? "chapters" : ""),
		getString: (ref, flags) => {
			calls.strings.push([ref, flags]);
			return `str${ref}`;
		},
		getVar: (name) => calls.vars.get(name) ?? 0,
		setVar: (name, value) => calls.vars.set(name, value),
		GetGameVar: (name) => calls.gameVars.get(name) ?? 0,
		gamePause: (...args) => calls.pauses.push(args),
		displayString: (...args) => calls.display.push(args),
		hardEndPL: () => calls.music.push("hardEndPL"),
		loadMusicPL: (...args) => calls.music.push(args),
		playSound: (...args) => calls.sounds.push(args),
		updateVolume: (vol) => calls.volumes.push(vol),
		setNextScript: (name) => calls.nextScript.push(name),
		hasResource: () => false,
		loadTable: (name) => tables.get(name) ?? null,
		loadWindow: (id, pack) => {
			calls.loads.push([id, pack]);
			return win;
		},
		// SpriteFromPy's ImageMgr lookup (GUIScript.cpp:2258–2264): TextScreen.py:116,119
		// hand a resref to SetPicture/SetBackground, which resolve it here.
		getImage: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 10, h: 10 } }),
		getView: (group) => views.get(group) ?? null,
		gameGetReputation: () => 10,
		game: { reputation: 10 },
		...flags,
	};
	return svc;
}

function setupBackground(win) {
	const manager = {
		modal: [],
		orderBacks: 0,
		getFocusWindow: () => null,
		focusWindow: () => {},
		presentModalWindow(w) {
			manager.modal.push(w);
			return true;
		},
		orderBack() {
			manager.orderBacks++;
		},
		closed: [],
		closeWindow(w) {
			manager.closed.push(w);
		},
	};
	win.manager = manager;
	return manager;
}

test("FindTextRow uses DEFAULT unless it flags -1, then the reputation rows", () => {
	const table = makeTable([
		["DEFAULT", ["10", "0"]],
		["GOOD_REPUTATION", ["11", "0"]],
		["BAD_REPUTATION", ["12", "0"]],
	]);
	assert.equal(findTextRow(makeSvc(null), table), 0);

	const repTable = makeTable([
		["DEFAULT", ["10", "-1"]],
		["GOOD_REPUTATION", ["11", "0"]],
		["BAD_REPUTATION", ["12", "0"]],
	]);
	const good = makeSvc(null);
	good.gameGetReputation = () => 100;
	assert.equal(findTextRow(good, repTable), 1);
	assert.equal(findTextRow(makeSvc(null), repTable), 2, "reputation < 100 → BAD_REPUTATION");
});

test("ToggleAmbients saves, zeroes and restores the ambient volume", () => {
	const svc = makeSvc(null);
	svc.calls.vars.set("Volume Ambients", 70);
	toggleAmbients(svc, 0);
	assert.equal(svc.calls.vars.get("Volume Ambients"), 0);
	toggleAmbients(svc, 1);
	assert.equal(svc.calls.vars.get("Volume Ambients"), 70);
	assert.deepEqual(svc.calls.volumes, [2, 2]); // GEM_SND_VOL_AMBIENTS
});

test("StartTextScreen (BG2) wires the chapter window, caption, buttons and background", () => {
	resetScripting();
	const { win, done, area, replay, caption } = makeChapterWindow();
	const svc = makeSvc(win);
	setupBackground(win);
	svc.tables.set(
		"chapters",
		makeTable(
			[
				["DEFAULT", ["500", "600", "601"]],
				["GOOD_REPUTATION", ["501", "600"]],
				["BAD_REPUTATION", ["502", "600"]],
			],
			{ defaultValue: "CHAP01" },
		),
	);
	const gameWin = { setDisabled: (v) => svc.calls.disabled.push(v) };
	svc.views.set("GAMEWIN", gameWin);

	startTextScreen(svc);

	assert.deepEqual(svc.calls.pauses, [[1, 3]]);
	assert.equal(svc.calls.vars.get("Volume Ambients"), 0, "ambients muted");
	assert.deepEqual(svc.calls.loads, [[62, "GUICHAP"]]);
	assert.deepEqual(svc.calls.music, ["hardEndPL"], "no chapter music for BG2");
	assert.deepEqual(svc.calls.disabled, [true]);
	assert.ok(area.flags & ViewFlags.IgnoreEvents);
	assert.equal(area.colors.initials?.r, 215, "ColorWhitish went to the INITIALS slot");
	// the caption label took the DEFAULT row's strref
	assert.equal(caption.text, "str500");
	// done button: text + GEM_RETURN hotkey
	assert.equal(done.text, "str11973");
	assert.deepEqual(done.hotKey, { key: GEM_KEY.RETURN, mod: 0, global: false });
	assert.equal(replay.text, "str16510");
	// BG2 sets the chapter picture as the window background
	assert.ok(win.background && win.background.ref === "CHAP01");
	// modal shadow none
	assert.deepEqual(win.manager.modal, [win]);
	// the replay pass pushed the scrolling chapter text (refs 600, 601 + flags 14)
	assert.ok(svc.calls.strings.some(([ref, flags]) => ref === 600 && flags === 14));
	assert.ok(svc.calls.strings.some(([ref, flags]) => ref === 601 && flags === 14));
	assert.ok(area.queryText().includes("str600") && area.queryText().includes("str601"));
	assert.ok(area.queryText().startsWith("\n"), "pushed below the visible area first");
});

test("StartTextScreen (BG2 epilogue) loads the *picture into control 4 LOCKED", () => {
	resetScripting();
	const { win, pic } = makeChapterWindow();
	const svc = makeSvc(win);
	setupBackground(win);
	svc.tables.set("chapters", makeTable([["DEFAULT", ["500", "600"]]], { defaultValue: "*EPILOG" }));
	svc.views.set("GAMEWIN", { setDisabled: () => {} });

	startTextScreen(svc);
	assert.deepEqual(svc.calls.loads, [[63, "GUICHAP"]]);
	assert.equal(pic.state, 4, "IE_GUI_BUTTON_LOCKED");
	assert.equal(pic.picture?.ref, "EPILOG");
	assert.equal(win.background, null, "no window background for the epilogue");
});

test("StartTextScreen skips the demo intro when SkipIntroVideos is set", () => {
	resetScripting();
	const { win } = makeChapterWindow();
	const svc = makeSvc(win, { isGemRBDemo: true, isBG2OrEE: false });
	svc.calls.vars.set("SkipIntroVideos", 1);
	svc.calls.gameVars.set("completed", 0);

	startTextScreen(svc);
	assert.deepEqual(svc.calls.pauses, [[0, 3]]);
	assert.deepEqual(svc.calls.loads, []);
	assert.equal(svc.calls.vars.get("Volume Ambients"), undefined);
});

test("StartTextScreen with an empty text-screen name ends and reactivates", () => {
	resetScripting();
	const { win } = makeChapterWindow();
	const svc = makeSvc(win);
	svc.getGameString = () => "";
	setupBackground(win);
	const gameWin = { setDisabled: (v) => svc.calls.disabled.push(v) };
	svc.views.set("GAMEWIN", gameWin);
	svc.calls.vars.set("Volume Ambients", 40);

	startTextScreen(svc);
	assert.deepEqual(svc.calls.loads, []);
	assert.deepEqual(svc.calls.pauses, [
		[1, 3],
		[0, 3],
	]);
	assert.deepEqual(svc.calls.disabled, [false]);
	assert.equal(svc.calls.vars.get("Volume Ambients"), 40, "ambients restored");
});

test("IWD1/2 use the chapters table and the two-column hack", () => {
	resetScripting();
	const { win, area } = makeChapterWindow();
	const svc = makeSvc(win, { isBG2OrEE: false, isIWD2: true });
	setupBackground(win);
	svc.calls.gameVars.set("CHAPTER", 3);
	svc.tables.set(
		"chapters",
		makeTable([
			["0", ["0"]],
			["1", ["0"]],
			["2", ["0"]],
			["3", ["0"]],
			["4", ["700", "701", "702"]],
		]),
	);
	svc.views.set("GAMEWIN", { setDisabled: () => {} });

	startTextScreen(svc);
	// ID = CHAPTER & 0x7fffffff, Row = Chapter + 1
	assert.deepEqual(svc.calls.loads, [[3, "GUICHAP"]]);
	assert.ok(svc.calls.strings.some(([ref]) => ref === 700)); // caption strref
	assert.ok(svc.calls.strings.some(([ref]) => ref === 701)); // first text column
	assert.ok(!svc.calls.strings.some(([ref]) => ref === 702), "count forced to 2");
	assert.ok(area.queryText().includes("str701"));
});

test("IWD:EE's one-row chptxt table shows its caption and narration", () => {
	// The game ships one table per chapter (`chptxt1.2da`): a single DEFAULT row whose two
	// columns are the caption strref and the narration, and AR2100.BCS names the table with
	// TextScreen("chptxt1",1) on entering Kuldahar. Reading row `CHAPTER` (upstream's
	// `Row = Chapter`) fell off the table and drew a blank plaque.
	resetScripting();
	const { win, area } = makeChapterWindow();
	const svc = makeSvc(win, { isBG2OrEE: false, isIWD1: false, isAnyEE: true });
	setupBackground(win);
	svc.getGameString = () => "chptxt1";
	svc.calls.gameVars.set("CHAPTER", 1);
	svc.tables.set("chptxt1", makeTable([["DEFAULT", ["16203", "14453"]]]));
	svc.views.set("GAMEWIN", { setDisabled: () => {} });

	startTextScreen(svc);
	assert.deepEqual(svc.calls.loads, [[1, "GUICHAP"]], "the chapter picks the window, as upstream");
	assert.ok(
		svc.calls.strings.some(([ref]) => ref === 16203),
		"the caption strref is set",
	);
	assert.ok(area.queryText().includes("str14453"), "the narration fills the text area");
});
test("EndTextScreen closes, plays the GUI sound and reactivates the game", () => {
	resetScripting();
	const { win, done } = makeChapterWindow();
	const svc = makeSvc(win);
	const manager = setupBackground(win);
	svc.tables.set("chapters", makeTable([["DEFAULT", ["500", "600"]]], { defaultValue: "C" }));
	const gameWin = { setDisabled: (v) => svc.calls.disabled.push(v) };
	svc.views.set("GAMEWIN", gameWin);

	startTextScreen(svc);
	done.performAction(); // OnPress → EndTextScreen

	assert.deepEqual(manager.closed, [win], "DestroyOnClose window is destroyed on Close");
	assert.deepEqual(svc.calls.sounds.at(-1), [null, "GUI", 0, 0, 4]);
	// Close fires the handler and EndTextScreen calls it again (upstream too)
	assert.deepEqual(svc.calls.disabled, [true, false, false]);
	assert.deepEqual(svc.calls.pauses.at(-1), [0, 3]);
	assert.equal(svc.calls.vars.get("Volume Ambients"), 0, "never muted was 0");
});

test("ReactivateGame sends QuitGame after the 25ecred epilogue", () => {
	resetScripting();
	const { win } = makeChapterWindow();
	const svc = makeSvc(win, { getGameString: () => "25ecred" });
	setupBackground(win);
	svc.tables.set("25ecred", makeTable([["DEFAULT", ["500", "600"]]]));
	svc.views.set("GAMEWIN", { setDisabled: () => {} });

	startTextScreen(svc);
	reactivateGame(svc);
	assert.deepEqual(svc.calls.nextScript, ["QuitGame"]);
});

test("ReplayTextScreen adds blank paragraphs outside the GemRB demo", () => {
	resetScripting();
	const { win, area } = makeChapterWindow();
	const svc = makeSvc(win);
	setupBackground(win);
	svc.tables.set(
		"chapters",
		makeTable([
			["DEFAULT", ["500", "600", "601"]],
			["GOOD_REPUTATION", ["501"]],
			["BAD_REPUTATION", ["502"]],
		]),
	);
	svc.views.set("GAMEWIN", { setDisabled: () => {} });
	startTextScreen(svc);
	area.clearText();
	replayTextScreen(svc);

	const text = area.queryText();
	assert.ok(text.includes("str600\n\nstr601"), "paragraphs joined with a blank line");
});

test("StartTextScreen refuses a missing GUICHAP window", () => {
	resetScripting();
	const svc = makeSvc(null);
	svc.loadWindow = () => null;
	svc.tables.set("chapters", makeTable([["DEFAULT", ["500", "600"]]]));

	assert.doesNotThrow(() => startTextScreen(svc));
	assert.equal(textScreenState().textScreen, null);
});

test("textAreaSetChapterText pushes the text and sets IgnoreEvents", () => {
	const win = new Window(new Region(0, 0, 640, 480));
	const area = addControl(win, new TextArea(new Region(0, 0, 400, 100), new Font(null, 10, 8)), 5);
	const gs = { gameData: { getTextSpeed: () => 0 } };

	textAreaSetChapterText(gs, area, "chapter body");
	const text = area.queryText();
	assert.ok(text.includes("chapter body"));
	const lines = text.split("\n").length - 1;
	assert.ok(lines > 2, "leading and trailing newline padding");
	assert.ok(area.flags & ViewFlags.IgnoreEvents);
	assert.ok(area.scrollview.scrollOffset().y < 0, "scrolled past the top");

	assert.equal(textAreaSetChapterText(gs, null, "x"), null); // logged refusal
});

test("TextArea colors use COLOR_TYPE (INITIALS slot exists)", () => {
	assert.equal(typeof COLOR_TYPE.INITIALS, "number");
	assert.ok(TextAreaFlags);
});
