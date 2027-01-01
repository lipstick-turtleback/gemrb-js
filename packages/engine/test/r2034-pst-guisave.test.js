// SPDX-License-Identifier: GPL-2.0-or-later
// r2034 — PST's save windows (`GUIScripts/pst/GUISAVE.py`).
//
// The load page's twin with one extra row: the list opens on `max(0, len(Games) - 4 + 1)`
// ("one more for the 'new game'", :79) and the row just past the last save is the "Empty"
// slot that starts a save (:101–106). PST's own shapes, pinned here: both windows are
// *toggles* (:33–41, :184–192), the delete question hides the page and takes the focus
// instead of shadowing it (:161, :177), the detail window is GUISAVE 1 and the question
// GUISAVE 3, and `CloseSaveWindow` re-enters the page to close it before either quitting to
// `Start` or handing over to `GUIOPT.OpenOptionsWindow` (:288–296).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import * as SharedGuiSave from "../src/GUIScripts/GUISAVE.js";
import * as PstGuiSave from "../src/GUIScripts/pst/GUISAVE.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const {
	cancelPress,
	checkSaveName,
	closeSaveWindow,
	confirmedSaveGame,
	deleteGameCancel,
	deleteGameConfirm,
	deleteGamePress,
	getConfirmWindow,
	getCurrentPreview,
	getGames,
	getSaveDetailWindow,
	getSaveWindow,
	getScrollBar,
	openSaveDetailWindow,
	openSaveWindow,
	quickSavePressed,
	resetPstSaveWindow,
	saveGamePress,
	scrollBarPress,
} = PstGuiSave;

/* ------------------------------------------------------------------ harness --- */

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

function makeControl(id) {
	return {
		id,
		value: undefined,
		flags: 0,
		state: undefined,
		text: null,
		tooltip: null,
		actions: new Map(),
		binds: [],
		hotkeys: [],
		picture: undefined,
		setAction(action, handler) {
			this.actions.set(action, handler);
		},
		setFlags(flag, op) {
			if (op === BitOp.SET) this.flags = flag;
			else if (op === BitOp.OR) this.flags |= flag;
			else if (op === BitOp.NAND) this.flags &= ~flag;
		},
		setState(state) {
			this.state = state;
		},
		setValue(v) {
			this.value = v;
		},
		getValue() {
			return this.value;
		},
		setText(t) {
			this.text = t;
		},
		queryText() {
			return this.text ?? "";
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		setPicture(pic) {
			this.picture = pic;
		},
		bindDictVariable(name, value, range = null) {
			this.binds.push({ name, value });
			this.range = range;
		},
		setHotKey(key, mod, global) {
			this.hotkeys.push({ key, mod, global });
		},
		makeDefault() {
			this.setHotKey(GEM_KEY.RETURN, 0, false);
		},
		makeEscape() {
			this.setHotKey(GEM_KEY.ESCAPE, 0, false);
		},
		focus() {
			this.focused = true;
		},
	};
}

function makeWindow(name) {
	const controls = new Map();
	return {
		name,
		controls,
		closed: false,
		visible: true,
		disabled: null,
		setVisible(vis) {
			this.visible = vis;
		},
		setDisabled(state) {
			this.disabled = state;
		},
		displayModal(shadow) {
			this.modal = shadow;
		},
		close() {
			this.closed = true;
		},
		focusCount: 0,
		focus() {
			this.focusCount++;
		},
		// Window::SetFocused (Window.cpp:221) — what `Edit.Focus ()` really calls
		// (GUIScript.cpp:2353–2365) and what ShowModal leaves dangling (SVLW56-1).
		setFocused(view) {
			this.focusedView = view;
		},
		setEventProxy(proxy) {
			this.eventProxy = proxy;
		},
		setFlags() {},
		setEventHandler() {},
		getControl(cid) {
			if (!controls.has(cid)) controls.set(cid, makeControl(cid));
			return controls.get(cid);
		},
	};
}

/** A save as `GetSaveGames()` hands it over (core/SaveGame.js). */
function save({ name = "Save", date = "2026-03-01", gameDate = "Day 3" } = {}) {
	return {
		getName: () => name,
		getDate: () => date,
		getGameDate: () => gameDate,
		getPreview: () => `PREVIEW_${name}`,
		getPortrait: (j) => `PORTRAIT_${name}_${j}`,
	};
}

function scene({ games = [], gameWin = null } = {}) {
	const vars = new Map();
	const log = {
		loaded: [],
		saved: [],
		savedSlot: [],
		deleted: [],
		deleted2: [],
		quit: 0,
		next: [],
	};
	const windows = new Map();
	const svc = {
		gameType: "pst",
		vars,
		log,
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		getString: (ref) => `S${ref}`,
		getView: (name) => (name === "GAMEWIN" ? gameWin : null),
		gamePreview: () => ({ ref: "PREVIEW" }),
		getSaveGames: () => games,
		saveGame: (...args) => log.saved.push(args),
		saveGameSlot: (...args) => log.savedSlot.push(args),
		deleteSaveGame: (game) => log.deleted.push(game),
		quitGame: () => {
			log.quit++;
		},
		setNextScript: (name) => log.next.push(name),
		loadWindow: (id, pack) => {
			if (pack !== "GUISAVE") return null; // GUIOPT is not this file's business
			log.loaded.push([pack, id]);
			const win = makeWindow(`${pack}:${id}`);
			windows.set(id, win);
			return win;
		},
		windows,
	};
	svc.gs = { getVar: svc.getVar, setVar: svc.setVar, getString: svc.getString };
	return svc;
}

/* ----------------------------------------------------------------- registry --- */

test("pst/GUISAVE is PST's own module, not the shared binder", () => {
	const pst = resolveGuiScriptModule("pst", "GUISAVE");
	assert.equal(pst, PstGuiSave);
	assert.notEqual(pst.openSaveWindow, SharedGuiSave.openSaveWindow);
});

/* ------------------------------------------------------------ OpenSaveWindow --- */

test("OpenSaveWindow takes the preview between two GAMEWIN states (:24–44)", () => {
	resetPstSaveWindow();
	const states = [];
	const gameWin = {
		setDisabled: (state) => states.push(state),
	};
	const svc = scene({ gameWin });
	const win = openSaveWindow(svc);

	assert.deepEqual(states, [false, true], ":28–31 re-enabled only while the screenshot is taken");
	assert.equal(getCurrentPreview()?.ref, "PREVIEW");
	assert.equal(getSaveWindow(), win);
	assert.deepEqual(svc.log.loaded, [["GUISAVE", 0]], ':43 LoadWindow(0, "GUISAVE")');
});

test("OpenSaveWindow binds PST's frame: 46, the SaveIdx rows, previews and portraits (:47–77)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: [save({ name: "A" })] });
	const win = openSaveWindow(svc);

	const cancel = win.getControl(46);
	assert.equal(cancel.text, "S4196", ":48");
	assert.deepEqual(cancel.hotkeys, [{ key: GEM_KEY.ESCAPE, mod: 0, global: false }], ":50");
	assert.equal(svc.vars.get("SaveIdx"), 0, ":51");

	for (let i = 0; i < 4; i++) {
		const saveButton = win.getControl(14 + i);
		assert.equal(saveButton.text, "S28645", ":55");
		assert.deepEqual(saveButton.binds, [{ name: "SaveIdx", value: i }], ":58");
		const deleteButton = win.getControl(18 + i);
		assert.equal(deleteButton.text, "S28640", ":62");
		assert.deepEqual(deleteButton.binds, [{ name: "SaveIdx", value: i }], ":64");
		assert.equal(
			win.getControl(1 + i).flags,
			ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE,
			":68 — the save preview is picture-only, not LOCKED like the load page's",
		);
	}
	assert.equal(
		win.getControl(22).flags,
		ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE,
		":73 portraits are picture-only too",
	);
	assert.equal(win.eventProxy, win.getControl(13), ":77 SetEventProxy(ScrollBar)");
	assert.equal(getScrollBar(), win.getControl(13));
});

test("OpenSaveWindow opens one row past the last save, with no scrollbar range (:79–83)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: Array.from({ length: 5 }, (_, i) => save({ name: `S${i}` })) });
	const win = openSaveWindow(svc);

	assert.equal(svc.vars.get("TopIndex"), 2, ":79 max(0, 5 - 4 + 1)");
	const bar = win.getControl(13);
	assert.deepEqual(bar.binds, [{ name: "TopIndex", value: 2 }], ":82 SetVarAssoc(name, value)");
	assert.equal(bar.range, null, ":82 — PST's save bar gets no range, unlike its load page");
	// The page shows saves 2, 3, 4 and then the empty "new game" slot.
	assert.equal(win.getControl(0x10000004).text, "S2");
	assert.equal(win.getControl(0x10000006).text, "S4");
	assert.equal(win.getControl(0x10000007).text, "S28647", ":102 the empty slot");
});

test("OpenSaveWindow is a toggle: the second call closes the page (:33–41)", () => {
	resetPstSaveWindow();
	const svc = scene();
	const win = openSaveWindow(svc);
	assert.equal(openSaveWindow(svc), null, ':33–41 a page is up, so "open" closes');
	assert.equal(win.closed, true, ":37 SaveWindow.Close()");
	assert.equal(getSaveWindow(), null, ":38");
});

/* ------------------------------------------------------------ ScrollBarPress --- */

test("ScrollBarPress draws saves, then the Empty row, then blanks (:85–125)", () => {
	resetPstSaveWindow();
	const games = [save({ name: "A", date: "d1" }), save({ name: "B", date: "d2" })];
	const svc = scene({ games });
	const win = openSaveWindow(svc); // opens at max(0, 2-4+1) = 0

	assert.equal(win.getControl(0x10000004).text, "A", ":96");
	assert.equal(win.getControl(0x10000008).text, "d1", ":97 the file date, not the game date");
	assert.equal(win.getControl(14).state, ButtonState.ENABLED, ":98");
	assert.equal(win.getControl(18).state, ButtonState.ENABLED, ":99");
	assert.equal(win.getControl(1).picture, "PREVIEW_A", ":100");
	assert.equal(win.getControl(22).picture, "PORTRAIT_A_0", ":123");

	// Row 2 is the "new game" slot: named by strref, savable, not deletable.
	assert.equal(win.getControl(0x10000006).text, "S28647", ":102");
	assert.equal(win.getControl(0x1000000a).text, "", ":103");
	assert.equal(win.getControl(16).state, ButtonState.ENABLED, ":104");
	assert.equal(win.getControl(20).state, ButtonState.DISABLED, ":105");
	assert.equal(win.getControl(3).picture, null, ":106");

	// Row 3 is past the new slot: everything blank.
	assert.equal(win.getControl(0x10000007).text, "", ":108");
	assert.equal(win.getControl(17).state, ButtonState.DISABLED, ":110");
	assert.equal(win.getControl(21).state, ButtonState.DISABLED, ":111");
	assert.equal(win.getControl(43).picture, null, ":125");
});

/* ------------------------------------------------------------- detail window --- */

test("OpenSaveDetailWindow binds GUISAVE 1 and toggles itself (:184–244)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: [save({ name: "Old", gameDate: "Day 9" })] });
	openSaveWindow(svc); // TopIndex 0, SaveIdx 0

	const dialog = openSaveDetailWindow(svc);
	assert.deepEqual(svc.log.loaded.at(-1), ["GUISAVE", 1], ":194");
	assert.equal(getSaveDetailWindow(), dialog);

	assert.equal(dialog.getControl(4).text, "S28644", ":202 the slot exists → Overwrite");
	assert.deepEqual(dialog.getControl(4).hotkeys, [{ key: GEM_KEY.RETURN, mod: 0, global: false }]);
	assert.equal(dialog.getControl(5).text, "S4196", ":210");
	assert.deepEqual(dialog.getControl(5).hotkeys, [{ key: GEM_KEY.ESCAPE, mod: 0, global: false }]);
	assert.equal(dialog.getControl(0x10000002).text, "Day 9", ":228 the *game* date here");
	assert.equal(dialog.getControl(1).text, "Old", ":223 the name prefilled");
	assert.ok(dialog.getControl(1).actions.get(ControlAction.ValueChange), ":224 OnChange");
	assert.ok(dialog.getControl(1).actions.get(ControlAction.CustomAction), ":225 OnDone");
	assert.equal(dialog.getControl(0).picture?.ref, "PREVIEW", ":233 the captured preview");
	assert.equal(
		dialog.getControl(6).flags,
		ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE,
		":240 portrait flags",
	);
	assert.equal(dialog.modal, ModalShadow.Gray, ":243");
	assert.equal(
		dialog.focusedView,
		dialog.getControl(1),
		":244 Edit.Focus() → Window::SetFocused after ShowModal (GUIScript.cpp:2362)",
	);

	// The toggle closes it again (:187–192).
	assert.equal(openSaveDetailWindow(svc), null);
	assert.equal(dialog.closed, true);
	assert.equal(getSaveDetailWindow(), null);
});

test("a new slot shows Save, and an empty name disables it (:204, :249–258)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: [] });
	openSaveWindow(svc); // TopIndex 0 = the Empty row
	const dialog = openSaveDetailWindow(svc);

	assert.equal(dialog.getControl(4).text, "S28645", ":204 Save, not Overwrite");
	assert.equal(dialog.getControl(1).text, "", ":219 a new slot has no name");
	assert.equal(dialog.getControl(4).state, ButtonState.DISABLED, ":256 empty name");

	dialog.getControl(1).setText("Fresh");
	checkSaveName(svc);
	assert.equal(dialog.getControl(4).state, ButtonState.ENABLED, ":258");
});

/* ---------------------------------------------------------------- confirmed --- */

test("ConfirmedSaveGame closes both windows and saves the named slot (:264–283)", () => {
	resetPstSaveWindow();
	const games = [save({ name: "Old" })];
	const svc = scene({ games });
	const win = openSaveWindow(svc);
	const dialog = openSaveDetailWindow(svc);
	dialog.getControl(1).setText("New Name");

	confirmedSaveGame(svc);
	assert.deepEqual(svc.log.saved, [[games[0], "New Name", { ref: "PREVIEW" }]], ":283");
	assert.equal(dialog.closed, true, ":276 the dialog closes through its toggle");
	assert.equal(win.closed, true, ":290 the page closes through its toggle");
	assert.equal(getSaveWindow(), null);
	assert.equal(getSaveDetailWindow(), null);
});

test("ConfirmedSaveGame refuses an empty name with a log instead of saving (:272–273)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: [] });
	openSaveWindow(svc);
	const dialog = openSaveDetailWindow(svc);
	dialog.getControl(1).setText("");

	const lines = captureLogs(() => confirmedSaveGame(svc));
	assert.equal(svc.log.saved.length, 0, ":273 the empty name returns");
	assert.ok(
		lines.some((l) => l.level === LogLevel.WARNING && /empty name/.test(l.message)),
		"rule 12 names the refusal",
	);
});

test("QuickSavePressed uses the slot form of GemRB.SaveGame (:285–286)", () => {
	resetPstSaveWindow();
	const svc = scene();
	quickSavePressed(svc);
	assert.deepEqual(svc.log.savedSlot, [[1, { ref: "PREVIEW" }]], ":286 SaveGame(1, -1, preview)");
});

/* ------------------------------------------------------------------ delete --- */

test("DeleteGamePress hides the page and asks in GUISAVE 3 (:158–178)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: [save({ name: "A" })] });
	const win = openSaveWindow(svc);
	deleteGamePress(svc);
	const confirm = getConfirmWindow();

	assert.equal(win.visible, false, ":161 SaveWindow.SetVisible(False)");
	assert.deepEqual(svc.log.loaded.at(-1), ["GUISAVE", 3], ":162");
	assert.equal(confirm.getControl(0).text, "S28639", ":165");
	assert.equal(confirm.getControl(1).text, "S28640", ":169");
	assert.deepEqual(confirm.getControl(1).hotkeys, [{ key: GEM_KEY.RETURN, mod: 0, global: false }]);
	assert.equal(confirm.getControl(2).text, "S4196", ":173");
	assert.deepEqual(confirm.getControl(2).hotkeys, [{ key: GEM_KEY.ESCAPE, mod: 0, global: false }]);
	assert.equal(confirm.focusCount, 1, ":177 Focus(), no ShowModal");
	assert.equal(confirm.modal, undefined, ":177 — the question is not a modal");
});

test("DeleteGameConfirm removes the save, writes TopIndex and re-binds the range (:132–147)", () => {
	resetPstSaveWindow();
	const games = [save({ name: "A" }), save({ name: "B" }), save({ name: "C" })];
	const svc = scene({ games });
	const win = openSaveWindow(svc); // TopIndex 0
	svc.vars.set("TopIndex", 1);
	svc.vars.set("SaveIdx", 1);
	deleteGamePress(svc);
	deleteGameConfirm(svc);

	assert.deepEqual(
		svc.log.deleted.map((g) => g.getName()),
		["C"],
		":136–137 TopIndex + SaveIdx",
	);
	assert.equal(getGames().length, 2, ":138 del Games[Pos]");
	assert.equal(svc.vars.get("TopIndex"), 0, ":139–141 the dictionary is written here, unlike load");
	assert.deepEqual(
		win.getControl(13).binds.at(-1),
		{ name: "TopIndex", value: 0 },
		":142 the stepped index is re-bound",
	);
	// The range counts the extra "new game" row: max(0, 2 - 4 + 1) = 0.
	assert.deepEqual(win.getControl(13).range, [0, 0], ":142 max(0, len - 4 + 1)");
	assert.equal(win.getControl(0x10000004).text, "A", ":143 redraw");
	assert.equal(getConfirmWindow()?.closed, true, ":144–145");
	assert.equal(
		win.focusCount,
		1,
		":146 — and the page is still hidden (:161), as upstream leaves it",
	);
});

test("DeleteGameCancel clears the question; a confirm deliberately does not (:149–156)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: [save({ name: "A" })] });
	const win = openSaveWindow(svc);
	deleteGamePress(svc);
	const confirm = getConfirmWindow();
	deleteGameCancel(svc);
	assert.equal(confirm.closed, true, ":151–153");
	assert.equal(getConfirmWindow(), null, ":154 Cancel clears the global");
	assert.equal(win.focusCount, 1, ":155");

	// A confirm leaves the global set (upstream never clears it there) — pinned, not tidied.
	deleteGamePress(svc);
	deleteGameConfirm(svc);
	assert.notEqual(getConfirmWindow(), null, ":137–140 no Clear in DeleteGameConfirm");
});

/* ------------------------------------------------------------- close/quit --- */

test("CloseSaveWindow with QuitAfterSave quits to Start (:288–294)", () => {
	resetPstSaveWindow();
	const svc = scene();
	const win = openSaveWindow(svc);
	svc.vars.set("QuitAfterSave", 1);
	closeSaveWindow(svc);

	assert.equal(win.closed, true, ":290 the page is closed through its own toggle");
	assert.equal(svc.log.quit, 1, ":292 GemRB.QuitGame()");
	assert.deepEqual(svc.log.next, ["Start"], ':293 SetNextScript("Start")');
});

test("CloseSaveWindow otherwise hands over to GUIOPT (:296)", () => {
	resetPstSaveWindow();
	const svc = scene();
	const win = openSaveWindow(svc);
	closeSaveWindow(svc);

	assert.equal(win.closed, true);
	assert.equal(svc.log.quit, 0, "no quit without the flag");
	// GUIOPT is another module's window: this file only asks for it.
	assert.equal(svc.log.loaded.length, 1, "the save page was the only GUISAVE window");
});

/* ------------------------------------------------------------ missing pieces --- */

test("a pack without the authored controls logs each refusal (rule 12)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: [save({ name: "A" })] });
	const win = makeWindow("GUISAVE:0");
	win.getControl = () => null;
	svc.loadWindow = () => win;
	const lines = captureLogs(() => openSaveWindow(svc));
	const warnings = lines.filter((l) => l.level === LogLevel.WARNING && l.owner === "pst/GUISAVE");
	assert.ok(warnings.some((l) => /no control 46/.test(l.message)));
	assert.ok(warnings.some((l) => /no control 13/.test(l.message)));
	assert.equal(getScrollBar(), null);
});

test("ScrollBarPress and CheckSaveName log when their window is gone (rule 12)", () => {
	resetPstSaveWindow();
	const svc = scene();
	const lines = captureLogs(() => {
		scrollBarPress(svc);
		checkSaveName(svc);
	});
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && /save page is not open/.test(l.message)),
	);
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && /detail window is not open/.test(l.message)),
	);
});

test("CancelPress is the page's own toggle (:180–182)", () => {
	resetPstSaveWindow();
	const svc = scene();
	const win = openSaveWindow(svc);
	cancelPress(svc);
	assert.equal(win.closed, true, ":181 OpenSaveWindow() closes the page it finds");
	assert.equal(getSaveWindow(), null);
});

test("SaveGamePress opens the detail window (:128–130)", () => {
	resetPstSaveWindow();
	const svc = scene({ games: [save({ name: "A" })] });
	openSaveWindow(svc);
	saveGamePress(svc);
	assert.equal(getSaveDetailWindow()?.name, "GUISAVE:1", ":129");
});
