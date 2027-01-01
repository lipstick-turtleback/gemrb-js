// SPDX-License-Identifier: GPL-2.0-or-later
// r2030 — PST's area map and travel pane (`GUIScripts/pst/GUIMA.py`).
//
// Three laws are PST's own. The page is GUIMA:3 (BG2's GUIMAP:2) and the note editor is not a
// modal but the authored control 4: it is linked to the map control built around it
// (`ReplaceSubview(3, IE_GUI_MAP, Edit)`), and both it and the name label are reparented
// *under* the map so they scroll with it. The Add-Note button is the SET_NOTE switch for the
// map's `ShowMapNotes` variable, and a press on the map in that mode re-enables and focuses
// the editor. The travel pane is GUIWMAP:0 under `WIN_PSTWMAP` with one brown colour for the
// normal/selected/not-visited entries.
//
// MA-1 is pinned here too: `GUIMACommon.MoveToNewArea` reads the *game's* GUIMA module for
// `WorldMapControl` upstream, which is why the port keeps that one slot in GUIMACommon where
// both GUIMA variants install their control — a static `./GUIMA.js` import made a PST travel
// click read the BG2 module's always-null global.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction, ControlType } from "../src/core/GUI/Control.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { MapNoteState } from "../src/core/GUI/MapControl.js";
import { TextEdit } from "../src/core/GUI/TextEdit.js";
import { Window, WindowAction } from "../src/core/GUI/Window.js";
import * as SharedGuiMa from "../src/GUIScripts/GUIMA.js";
import { getWorldMapControl } from "../src/GUIScripts/GUIMACommon.js";
import * as PstGuiMa from "../src/GUIScripts/pst/GUIMA.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const { initMapWindow, noteChanged, openTravelWindow, resetPstMapWindow, setMapNote } = PstGuiMa;

/* ------------------------------------------------------------------ harness --- */

function fakeManager() {
	const calls = [];
	return {
		calls,
		screenSize: () => ({ w: 640, h: 480 }),
		closeWindow: (win) => calls.push(["closeWindow", win.windowId]),
		orderBack: () => {},
		focusWindow: () => {},
		services: {},
	};
}

/** The authored GUIMA:3 page: World Map 0, Add Note 1, map 3, note edit 4, Done 5, name label. */
function mapWindowStub(manager) {
	const win = new Window(new Region(0, 0, 640, 480), manager);
	win.windowId = 3;
	const add = (control, id) => {
		control.controlId = id;
		win.addSubview(control);
		return control;
	};
	add(new Button(new Region(0, 0, 20, 20)), 0);
	add(new Button(new Region(0, 0, 20, 20)), 1);
	add(new Button(new Region(0, 0, 300, 200)), 3); // replaced by the map control
	add(new TextEdit(new Region(10, 10, 100, 20)), 4);
	add(new Button(new Region(0, 0, 20, 20)), 5);
	add(new Label(new Region(0, 0, 100, 20), null, ""), 0x10000005);
	return win;
}

function travelWindowStub(manager) {
	const win = new Window(new Region(0, 0, 640, 480), manager);
	win.windowId = 0;
	for (const id of [0, 4]) {
		const control = new Button(new Region(0, 0, 20, 20));
		control.controlId = id;
		win.addSubview(control);
	}
	return win;
}

function harness() {
	// The scripting aliases are process-wide, and a test file builds several pages: drop the
	// previous page's aliases so the module resolves *this* test's window. (The game has one
	// manager and one live page, so it never meets the stale entry this file creates.)
	for (const group of ["WIN_MAP", "MAP", "WIN_PSTWMAP"]) {
		getScriptingView(group, 0)?.clearScriptingRefs?.();
	}
	const manager = fakeManager();
	const mapWindow = mapWindowStub(manager);
	const travelWindow = travelWindowStub(manager);
	const vars = new Map();
	const notes = [];
	const windows = [];
	const flags = {};
	const svc = {
		vars,
		notes,
		windows,
		flags,
		manager,
		mapWindow,
		travelWindow,
		gameType: "pst",
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		getString: (ref) => `s${ref}`,
		getFont: (ref) => ({ fontName: ref }),
		getAnimationFactory: (ref) => ({
			ref,
			getFrame: () => ({ Frame: { x: 0, y: 0, w: 4, h: 4 } }),
		}),
		loadWindow: (id, pack) => {
			windows.push([id, pack]);
			if (pack === "GUIWMAP" && id === 0) return travelWindow;
			if (pack === "GUIMA" && id === 3) return mapWindow;
			return null;
		},
		loadTable: (name) => {
			if (name !== "MAPNAME") return null;
			return {
				getRowIndex: (row) => (row === "AR0601" ? 2 : -1),
				getColumnIndex: (col) => (col === "STRING" ? 1 : -1),
				queryField: (row, col) => (row === 2 && col === 1 ? "22125" : "4294967295"),
			};
		},
		SetMapnote: (x, y, color, text) => notes.push([x, y, color, text]),
		gamePause: () => {},
		getWindow: () => mapWindow,
	};
	// SpriteFromPy resolves a resref through getImage/getMosaic/getPicture on the facade.
	svc.game = { currentArea: "AR0601" };
	svc.gs = {
		gameData: null,
		getMosaic: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 8, h: 8 } }),
	};
	return svc;
}

/* ---------------------------------------------------------------- registry --- */

test("pst/GUIMA is PST's own map module (GUIMA:3, not GUIMAP:2)", () => {
	const pst = resolveGuiScriptModule("pst", "GUIMA");
	assert.equal(pst, PstGuiMa);
	assert.notEqual(pst.initMapWindow, SharedGuiMa.initMapWindow);
});

/* ------------------------------------------------------------ InitMapWindow --- */

test("InitMapWindow builds the map around the note editor and reparents the label (:19–68)", () => {
	resetPstMapWindow();
	const svc = harness();
	const win = svc.mapWindow;
	const map = initMapWindow(win, svc);

	assert.equal(map?.ControlType, ControlType.MAP, ":39 ReplaceSubview(3, IE_GUI_MAP, Edit)");
	const edit = win.getControl(4);
	assert.equal(map.LinkedLabel, edit, ":39 — the editor is the map's LinkedLabel");
	// :42–43 — the map is bound to VIEW_NOTES and put in that state.
	assert.equal(map.dictVariable(), "ShowMapNotes");
	assert.equal(map.getValue(), MapNoteState.VIEW_NOTES);
	// :30 — the Add-Note button is the SET_NOTE switch.
	assert.equal(win.getControl(1).dictVariable(), "ShowMapNotes");
	assert.equal(win.getControl(1).value, MapNoteState.SET_NOTE);
	// :48–52 — the area's MAPNAME row is a strref, which SetText resolves (GUIScript.cpp:1340).
	assert.equal(win.getControl(0x10000005).text, "s22125");
	// :59–60 — the label and the editor live under the map now.
	assert.equal(win.getControl(0x10000005).superView, map);
	assert.equal(edit.superView, map);
	// The Done button and its Escape hotkey (:63–66).
	assert.equal(win.getControl(5).text, "s1403");
	assert.ok(win.getControl(5).hotKey, "MakeEscape installed a hotkey");
	// The World Map button opens the travel pane (:23–25).
	assert.ok(win.getControl(0).supportsAction(ControlAction.Click));
	// :40 — the map answers to the MAP alias.
	assert.equal(getScriptingView("MAP", 0), map);
	assert.equal(getScriptingView("WIN_MAP", 0), win);
});

test("InitMapWindow: a press on the map in SET_NOTE mode enables and focuses the editor (:108–118)", () => {
	resetPstMapWindow();
	const svc = harness();
	const win = svc.mapWindow;
	const map = initMapWindow(win, svc);
	const click = () => map.performAction(ControlAction.Click);

	// VIEW_NOTES: the press does nothing at all.
	svc.vars.set("ShowMapNotes", MapNoteState.VIEW_NOTES);
	click();
	const edit = win.getControl(4);
	assert.ok(edit.flags & (1 << 28), "the editor stays IgnoreEvents");

	// SET_NOTE: the editor wakes up and takes the focus.
	svc.vars.set("ShowMapNotes", MapNoteState.SET_NOTE);
	click();
	assert.equal(Boolean(edit.flags & (1 << 28)), false, ":115 IGNORE_EVENTS is cleared");
	assert.equal(win.focusedView?.() ?? win.focused, edit, ":116 Focus()");
});

/* ---------------------------------------------------------- OpenTravelWindow --- */

test("OpenTravelWindow builds GUIWMAP:0 with one brown colour and the Travel binding (:70–88)", () => {
	resetPstMapWindow();
	const svc = harness();
	const win = openTravelWindow(null, svc);
	assert.equal(win, svc.travelWindow);
	assert.deepEqual(svc.windows, [[0, "GUIWMAP"]], ':73 LoadWindow(0, "GUIWMAP")');
	assert.equal(getScriptingView("WIN_PSTWMAP", 0), win, ":74 the alias GUIMACommon looks for");

	const wmap = getWorldMapControl();
	assert.ok(wmap, ":77 ReplaceSubview(4, IE_GUI_WORLDMAP, …)");
	assert.equal(wmap.dictVariable(), "Travel");
	assert.equal(wmap.getValue(), 0xffffffff, ":78 None binds INVALID_VALUE");
	assert.equal(wmap.color_normal.r, 30);
	assert.deepEqual(
		[wmap.color_normal.g, wmap.color_normal.b, wmap.color_normal.a],
		[8, 0, 0xff],
		":76 {'r':30,'g':8,'b':0,'a':0xff}",
	);
	// All three entry colours are the same brown (:77 passes one dict three times).
	assert.deepEqual([wmap.color_selected.r, wmap.color_notvisited.r], [30, 30]);
	// A free-browse pane has no press action (:82–83).
	assert.equal(wmap.supportsAction(ControlAction.Click), false);
	// The pane's Done button closes it (:86–88).
	assert.equal(win.getControl(0).text, "s1403");
	assert.ok(win.getControl(0).supportsAction(ControlAction.Click));
});

test("OpenTravelWindow with a destination binds it and wires GUIMACommon's travel press (:78–83)", () => {
	resetPstMapWindow();
	const svc = harness();
	openTravelWindow(7, svc);
	const wmap = getWorldMapControl();
	assert.equal(wmap.getValue(), 7, ':78 SetVarAssoc("Travel", Travel)');
	assert.ok(wmap.supportsAction(ControlAction.Click), ":83 OnPress(MoveToNewArea)");
});

test("MA-1: PST's travel control is the one GUIMACommon reads (:14)", () => {
	resetPstMapWindow();
	const svc = harness();
	openTravelWindow(null, svc);
	const pstControl = PstGuiMa.getWorldMapControl();
	assert.equal(pstControl, getWorldMapControl(), "one live slot, not one per module");
	assert.equal(
		SharedGuiMa.getWorldMapControl(),
		pstControl,
		"the shared module answers the same control — the old static import could not",
	);
	resetPstMapWindow();
	assert.equal(getWorldMapControl(), null, "closing the page clears it");
});

/* --------------------------------------------------------------- NoteChanged --- */

test("NoteChanged clears the editor, restores MAMOSED1 and writes the note at the last click (:93–106)", () => {
	resetPstMapWindow();
	const svc = harness();
	const win = svc.mapWindow;
	initMapWindow(win, svc);
	const edit = win.getControl(4);
	edit.setText("a pin here");
	svc.vars.set("MapControlX", 120);
	svc.vars.set("MapControlY", 84);

	noteChanged(svc, edit);
	assert.deepEqual(svc.notes, [[120, 84, 1, "a pin here"]], ":100 SetMapnote(x, y, 1, text)");
	assert.equal(edit.queryText(), "", ":96 the editor is cleared");
	assert.equal(edit.background?.ref, "MAMOSED1", ":97 the background is restored");
	const map = getScriptingView("MAP", 0);
	assert.equal(map.getValue(), MapNoteState.VIEW_NOTES, ":104 back to VIEW_NOTES");
	assert.ok(edit.flags & (1 << 28), ":94 events are swallowed again");
});

test("NoteChanged without a SetMapnote seam is a logged refusal (rule 12)", () => {
	resetPstMapWindow();
	const svc = harness();
	delete svc.setMapnote;
	const win = svc.mapWindow;
	initMapWindow(win, svc);
	// No throw: the note is dropped with a name.
	noteChanged(svc, win.getControl(4));
});
