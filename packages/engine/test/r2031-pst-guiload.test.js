// SPDX-License-Identifier: GPL-2.0-or-later
// r2031 — PST's load-game window (`GUIScripts/pst/GUILOAD.py`).
//
// PST does not reuse the shared binder: its pack authors a different frame (cancel 46,
// load 14–17, delete 18–21, previews 1–4, portraits from 22, scrollbar 13, and the
// 0x10000004 / 0x10000008 label blocks), the page opens on the *last* full page, and both
// row buttons carry their row in the `LoadIdx` dictionary variable rather than in the
// button's value — so every handler, the confirmation included, recomputes
// `TopIndex + LoadIdx` (:120, :130).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { ModalShadow, Window, WindowFlags } from "../src/core/GUI/Window.js";
import * as SharedGuiLoad from "../src/GUIScripts/GUILOAD.js";
import * as PstGuiLoad from "../src/GUIScripts/pst/GUILOAD.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const {
	deleteGameCancel,
	deleteGameConfirm,
	deleteGamePress,
	getConfirmWindow,
	getGames,
	getPstLoadWindow,
	getScrollBar,
	loadGamePress,
	onLoad,
	resetPstGUILOADState,
	scrollBarPress,
} = PstGuiLoad;

const STR = {
	4196: "Cancel",
	28648: "Load",
	28640: "Delete",
	28639: "Delete this save?",
};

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

function control(id) {
	const c = {
		controlId: id,
		text: "",
		state: undefined,
		flags: 0,
		hotkey: null,
		picture: undefined,
		actions: new Map(),
		setText(t) {
			c.text = String(t);
			return c;
		},
		setState(s) {
			c.state = s;
			return c;
		},
		setFlags(v, op) {
			c.flags = op === BitOp.SET ? v : (c.flags | v) >>> 0;
			return c;
		},
		setHotKey(key, mod, glob) {
			c.hotkey = { key, mod, glob };
			return c;
		},
		makeEscape() {
			return c.setHotKey(GEM_KEY.ESCAPE, 0, false);
		},
		makeDefault() {
			return c.setHotKey(GEM_KEY.RETURN, 0, false);
		},
		setAction(kind, fn) {
			c.actions.set(kind, fn);
			return c;
		},
		setPicture(p) {
			c.picture = p;
			return c;
		},
		bindDictVariable(name, value, range = null) {
			c.varAssoc = [name, value];
			c.range = range;
			return c;
		},
		frame: { x: 0, y: 0, w: 100, h: 20 },
	};
	return c;
}

function windowOf(id, { withControls = true } = {}) {
	return {
		id,
		controls: new Map(),
		proxy: undefined,
		flags: 0,
		modal: undefined,
		focusCount: 0,
		closed: 0,
		getControl(cid) {
			if (!withControls) return null;
			if (!this.controls.has(cid)) this.controls.set(cid, control(cid));
			return this.controls.get(cid);
		},
		setEventProxy(p) {
			this.proxy = p;
			return this;
		},
		setFlags(v, op) {
			this.flags = op === BitOp.SET ? v : (this.flags | v) >>> 0;
			return this;
		},
		displayModal(shadow) {
			this.modal = shadow;
			return this;
		},
		close() {
			this.closed++;
		},
		focus() {
			this.focusCount++;
		},
	};
}

/** The load screen is PST's own (`pst/LoadScreen.js`), so its window must be real. */
function guilsWindow() {
	const manager = {
		screenSize: () => ({ w: 640, h: 480 }),
		closeWindow: () => {},
		orderBack: () => {},
		focusWindow: () => {},
		presentModalWindow: () => {},
		services: {},
	};
	const win = new Window(new Region(0, 0, 640, 480), manager);
	win.windowId = 0;
	const add = (control, id) => {
		control.controlId = id;
		win.addSubview(control);
		return control;
	};
	add(new Button(new Region(0, 0, 200, 10)), 0); // the progress bar
	add(new Button(new Region(0, 0, 20, 20)), 1); // the skull
	return win;
}

/** A save as `GetSaveGames()` hands it over (core/SaveGame.js). */
function save({ name = "Save", date = "2026-01-01" } = {}) {
	return {
		getName: () => name,
		getDate: () => date,
		getPreview: () => `PREVIEW_${name}`,
		getPortrait: (j) => `PORTRAIT_${name}_${j}`,
	};
}

function scene({
	games = [],
	win = windowOf(0),
	confirm = windowOf(1),
	guils = guilsWindow(),
} = {}) {
	const log = { windows: [], loaded: [], entered: 0, deleted: [], tokens: [] };
	const vars = new Map();
	const svc = {
		gameType: "pst",
		log,
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		SetToken: (name, value) => log.tokens.push([name, value]),
		GetToken: () => "7", // a CHAPTER0 token must not reach PST's date label
		getString: (ref) => STR[ref] ?? `str${ref}`,
		getSaveGames: () => games,
		setupLoadGame: (game) => log.loaded.push(game),
		enterGame: () => {
			log.entered++;
		},
		deleteSaveGame: (game) => log.deleted.push(game),
		loadWindow: (id, pack) => {
			log.windows.push([pack, id]);
			if (pack === "GUILOAD" && id === 0) return win;
			if (pack === "GUILOAD" && id === 1) return confirm;
			if (pack === "guils" && id === 0) return guils;
			return null;
		},
		getGameString: () => "GAMELOAD",
		getPicture: () => null,
		gamePause: () => {},
		vars,
		win,
		confirm,
		guils,
	};
	// SetBackground resolves the mosaic through the facade's own accessors.
	svc.gs = { getMosaic: (ref) => ({ ref }) };
	return svc;
}

/** Ten saves so the opening page is the *last* one (:61–64). */
function tenSaves() {
	return Array.from({ length: 10 }, (_, i) => save({ name: `S${i}`, date: `2026-01-${i + 1}` }));
}

/* ----------------------------------------------------------------- registry --- */

test("pst/GUILOAD is PST's own module, not the shared binder", () => {
	const pst = resolveGuiScriptModule("pst", "GUILOAD");
	assert.equal(pst, PstGuiLoad);
	assert.notEqual(pst.onLoad, SharedGuiLoad.onLoad);
});

/* -------------------------------------------------------------------- OnLoad --- */

test("OnLoad binds the PST frame: cancel 46, rows 14–17/18–21, previews 1–4 (:20–71)", () => {
	resetPstGUILOADState();
	const svc = scene({ games: tenSaves() });
	const win = onLoad(svc);
	assert.equal(win, svc.win);
	assert.equal(getPstLoadWindow(), svc.win);
	assert.deepEqual(svc.log.windows, [["GUILOAD", 0]], ':23 LoadWindow(0, "GUILOAD")');

	// :24–27 — the frame's Cancel closes the window and is the escape route.
	const cancel = win.getControl(46);
	assert.equal(cancel.text, "Cancel");
	assert.deepEqual(cancel.hotkey, { key: GEM_KEY.ESCAPE, mod: 0, glob: false });
	cancel.actions.get(ControlAction.Click)();
	assert.equal(win.closed, 1);

	// :29 — the row variable starts at the first row.
	assert.equal(svc.vars.get("LoadIdx"), 0);

	// :31–42 — four Load and four Delete rows, each carrying its row in `LoadIdx`. The
	// draw at the end of OnLoad (:67) enables them again, so with ten saves they are up.
	for (let i = 0; i < 4; i++) {
		const load = win.getControl(14 + i);
		assert.equal(load.text, "Load", ":33");
		assert.equal(load.state, ButtonState.ENABLED, ":35 disabled, then :82 re-enabled by the draw");
		assert.deepEqual(load.varAssoc, ["LoadIdx", i], ':36 SetVarAssoc("LoadIdx", i)');
		const del = win.getControl(18 + i);
		assert.equal(del.text, "Delete", ":39");
		assert.equal(del.state, ButtonState.ENABLED, ":41 then :83");
		assert.deepEqual(del.varAssoc, ["LoadIdx", i], ":42");
	}

	// :44–47 — the previews are locked and picture-only.
	for (let i = 0; i < 4; i++) {
		const preview = win.getControl(1 + i);
		assert.equal(preview.state, ButtonState.LOCKED);
		assert.equal(preview.flags, ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, ":47 OP_SET");
	}

	// :49–55 — four rows of six portraits starting at 22, all locked, picture-only.
	assert.equal(win.getControl(22).state, ButtonState.LOCKED);
	assert.equal(win.getControl(22).flags, ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE);
	assert.equal(win.getControl(45).state, ButtonState.LOCKED, "22 + 3*6 + 5 — the last portrait");

	// :57–70 — the scrollbar owns the wheel, the page opens at its end and takes the focus.
	assert.equal(win.proxy, win.getControl(13), ":69 SetEventProxy(ScrollBar)");
	assert.equal(svc.vars.get("TopIndex"), 6, ":61–65 len(Games)-4");
	assert.deepEqual(win.getControl(13).varAssoc, ["TopIndex", 6], ":66 binds the page index");
	assert.equal(win.focusCount, 1, ":70 Focus()");
});

test("OnLoad seeds the first page when the save list is short (:61–64)", () => {
	resetPstGUILOADState();
	const svc = scene({ games: [save({ name: "Only" })] });
	onLoad(svc);
	assert.equal(svc.vars.get("TopIndex"), 0, ":63–64 len(Games) <= 3 → 0");
	assert.equal(svc.win.getControl(14).state, ButtonState.ENABLED, "the one save fills row 0");
	assert.equal(svc.win.getControl(0x10000004).text, "Only");
});

/* ------------------------------------------------------------ ScrollBarPress --- */

test("ScrollBarPress draws the page: name, file date, preview and portraits (:73–115)", () => {
	resetPstGUILOADState();
	const games = tenSaves();
	const svc = scene({ games });
	const win = onLoad(svc); // opens on rows 6..9
	assert.equal(svc.vars.get("TopIndex"), 6);

	// Row 0 of the page is save 6.
	assert.equal(win.getControl(14).state, ButtonState.ENABLED, ":82");
	assert.equal(win.getControl(18).state, ButtonState.ENABLED, ":83");
	assert.equal(win.getControl(0x10000004).text, "S6", ":89 GetName()");
	assert.equal(win.getControl(0x10000008).text, "2026-01-7", ":96 GetDate()");
	assert.equal(win.getControl(1).picture, "PREVIEW_S6", ":104 GetPreview()");
	assert.equal(win.getControl(22).picture, "PORTRAIT_S6_0", ":112 GetPortrait(0)");
	assert.equal(win.getControl(27).picture, "PORTRAIT_S6_5", ":108 row 0, portrait 5");

	// Scrolling up to row 2 puts save 2 on the top row and save 5 on the bottom one.
	svc.vars.set("TopIndex", 2);
	scrollBarPress(svc);
	assert.equal(win.getControl(0x10000004).text, "S2");
	assert.equal(win.getControl(0x10000007).text, "S5");
	assert.equal(win.getControl(22).picture, "PORTRAIT_S2_0");
	assert.equal(win.getControl(40).picture, "PORTRAIT_S5_0", "22 + 3*6");

	// An empty row clears both buttons, the labels and the pictures.
	svc.vars.set("TopIndex", 3);
	const short = scene({ games: [save({ name: "A" })] });
	resetPstGUILOADState();
	const win2 = onLoad(short);
	scrollBarPress(short);
	assert.equal(win2.getControl(15).state, ButtonState.DISABLED, ":85");
	assert.equal(win2.getControl(19).state, ButtonState.DISABLED, ":86");
	assert.equal(win2.getControl(0x10000005).text, "", "the empty row has no name");
	assert.equal(win2.getControl(2).picture, null, ":106 SetPicture(None) on the empty row");
	assert.equal(win2.getControl(28).picture, null, ":114 row 1 has no portraits");
});

test("ScrollBarPress prints the save file date only — PST has no chapter prefix (:96)", () => {
	resetPstGUILOADState();
	const svc = scene({ games: [save({ name: "A", date: "2026-02-03" })] });
	onLoad(svc);
	// `getToken` answers "7" in this harness; BG1's binder would print "Chapter. date".
	assert.equal(svc.win.getControl(0x10000008).text, "2026-02-03");
});

/* -------------------------------------------------------------- LoadGamePress --- */

test("LoadGamePress closes, starts the load screen, loads the row and enters (:117–124)", () => {
	resetPstGUILOADState();
	const svc = scene({ games: tenSaves() });
	onLoad(svc); // TopIndex 6
	svc.vars.set("LoadIdx", 2);
	loadGamePress(svc);
	assert.equal(svc.win.closed, 1, ":118–119");
	// :120 — TopIndex + LoadIdx.
	assert.deepEqual(
		svc.log.loaded.map((g) => g.getName()),
		["S8"],
		":120–122",
	);
	assert.ok(
		svc.log.windows.some(([pack, id]) => pack === "guils" && id === 0),
		":121 LoadScreen.StartLoadScreen()",
	);
	assert.equal(svc.log.entered, 1, ":123 GemRB.EnterGame()");
	// PST's own load screen owns the LOADWIN alias (:21 of pst/LoadScreen.py).
	getScriptingView("LOADWIN", 0)?.clearScriptingRefs?.();
});

test("LoadGamePress logs and refuses when the row holds no save (rule 12)", () => {
	resetPstGUILOADState();
	const svc = scene({ games: tenSaves() });
	onLoad(svc);
	svc.vars.set("LoadIdx", 9); // past the end: TopIndex 6 + 9
	const lines = captureLogs(() => loadGamePress(svc));
	assert.equal(svc.log.loaded.length, 0);
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && /no save at row 15/.test(l.message)),
		"the refusal names the row",
	);
});

/* ------------------------------------------------------------------- Delete --- */

test("DeleteGamePress asks first in GUILOAD window 1 (:148–167)", () => {
	resetPstGUILOADState();
	const svc = scene({ games: tenSaves() });
	onLoad(svc);
	deleteGamePress(svc);
	assert.equal(getConfirmWindow(), svc.confirm);
	assert.equal(svc.confirm.flags, WindowFlags.AlphaChannel, ":152 WF_ALPHA_CHANNEL|OP_OR");
	assert.equal(svc.confirm.getControl(0).text, "Delete this save?", ":155");
	const del = svc.confirm.getControl(1);
	assert.equal(del.text, "Delete", ":158");
	assert.deepEqual(del.hotkey, { key: GEM_KEY.RETURN, mod: 0, glob: false }, ":160 MakeDefault()");
	assert.ok(del.actions.get(ControlAction.Click), ":159 OnPress(DeleteGameConfirm)");
	const cancel = svc.confirm.getControl(2);
	assert.equal(cancel.text, "Cancel", ":163");
	assert.deepEqual(cancel.hotkey, { key: GEM_KEY.ESCAPE, mod: 0, glob: false }, ":165");
	assert.equal(svc.confirm.modal, ModalShadow.Gray, ":166 ShowModal(MODAL_SHADOW_GRAY)");
});

test("DeleteGameConfirm deletes, steps the page back and re-binds the range (:126–140)", () => {
	resetPstGUILOADState();
	const games = tenSaves();
	const svc = scene({ games });
	const win = onLoad(svc); // TopIndex 6
	svc.vars.set("LoadIdx", 1); // the row the delete button set
	deleteGamePress(svc);
	deleteGameConfirm(svc);

	assert.deepEqual(
		svc.log.deleted.map((g) => g.getName()),
		["S7"],
		":130–131 TopIndex + LoadIdx",
	);
	assert.equal(getGames().length, 9, ":132 del Games[Pos]");
	// :133–135 — the stepped index is re-bound to the scrollbar (SetVarAssoc binds the
	// control; the dictionary keeps its value until the bar is actually pressed), and the
	// range is the real page count, not the opening index.
	assert.deepEqual(win.getControl(13).varAssoc, ["TopIndex", 5]);
	assert.deepEqual(win.getControl(13).range, [0, 5], "max(0, 9 - 4)");
	// :136 — the redraw still reads the dictionary, so the window shows the shifted list.
	assert.equal(win.getControl(0x10000004).text, "S6");
	assert.equal(win.getControl(0x10000005).text, "S8");
	assert.equal(win.getControl(0x10000006).text, "S9");
	assert.equal(win.getControl(0x10000007).text, "", "the row past the shortened list");
	assert.equal(svc.confirm.closed, 1, ":137–138");
	assert.equal(win.focusCount, 2, ":139 Focus()");
});

test("a delete that empties the page re-binds the scrollbar to zero (:135)", () => {
	resetPstGUILOADState();
	const svc = scene({ games: [save({ name: "Only" })] });
	const win = onLoad(svc); // TopIndex 0
	svc.vars.set("LoadIdx", 0);
	deleteGamePress(svc);
	deleteGameConfirm(svc);
	assert.equal(getGames().length, 0);
	assert.deepEqual(win.getControl(13).range, [0, 0], "max(0, 0 - 4)");
	assert.equal(win.getControl(14).state, ButtonState.DISABLED);
	assert.equal(win.getControl(0x10000004).text, "");
});

test("DeleteGameCancel drops the question and gives the page its focus (:142–146)", () => {
	resetPstGUILOADState();
	const svc = scene({ games: tenSaves() });
	const win = onLoad(svc);
	deleteGamePress(svc);
	deleteGameCancel(svc);
	assert.equal(svc.confirm.closed, 1, ":143–144");
	assert.equal(win.focusCount, 2, ":145");
	assert.equal(getGames().length, 10, "nothing was deleted");
});

/* ------------------------------------------------------------ missing pieces --- */

test("a pack without the authored controls logs each refusal and still binds the rest (rule 12)", () => {
	resetPstGUILOADState();
	const win = windowOf(0, { withControls: false });
	const svc = scene({ games: tenSaves(), win });
	const lines = captureLogs(() => onLoad(svc));
	const warnings = lines.filter((l) => l.level === LogLevel.WARNING && l.owner === "pst/GUILOAD");
	// OnLoad names 46, the four load rows, the four delete rows, the four previews and the
	// scrollbar (14); the draw at :67 then names the eight row buttons again.
	assert.equal(warnings.length, 22);
	assert.ok(
		warnings.some((l) => /no control 46/.test(l.message)),
		"the cancel button is named",
	);
	assert.equal(getScrollBar(), null);
	assert.equal(win.proxy, null, "with no scrollbar the wheel stays unbound");
});

test("OnLoad logs a refusal when GUILOAD window 0 is unavailable", () => {
	resetPstGUILOADState();
	const svc = scene({ win: null });
	svc.loadWindow = () => null;
	const lines = captureLogs(() => onLoad(svc));
	assert.equal(getPstLoadWindow(), null);
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && /window 0 is unavailable/.test(l.message)),
	);
});
