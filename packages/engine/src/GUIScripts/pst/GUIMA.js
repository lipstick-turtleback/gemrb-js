// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIMA.py — PST's area map and its world-travel pane.
//
// PST's map page is GUIMA **window 3** (BG2's is GUIMAP:2) and it is built differently from
// the shared file: the note editor is not a modal window but the authored control 4, which is
// reparented *under* the map and double-linked to it, and the map control itself is created
// with that editor as its `LinkedLabel` (`ReplaceSubview(3, IE_GUI_MAP, Edit)`, :39). The map
// name comes from `MAPNAME.2D`'s `STRING` column keyed by the current area (:48–49), and both
// the label and the editor then move under the map so they scroll with it (:59–60).
//
// The travel pane is GUIWMAP:0 under its own alias `WIN_PSTWMAP` (:74) — the alias is what
// GUIMACommon's exit code looks for — with the world map built from `FONTDLG`/`WMPTY` and the
// same brown colour for the normal/selected/not-visited entries (:77).
//
// Note editing is a two-step handshake the shared file does with a modal: pressing the map in
// SET_NOTE mode re-enables the editor and focuses it (:108–118); the editor's Done action
// (`TextEdit.Action.Done`) then clears itself, restores the `MAMOSED1` background, writes the
// note at `MapControlX/Y` and puts the map back into VIEW_NOTES (:93–106).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ControlAction, controlActionKey } from "../../core/GUI/Control.js";
import { GEM_MB } from "../../core/GUI/EventMgr.js";
import { getScriptingView, viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { MapNoteState } from "../../core/GUI/MapControl.js";
import { TextEdit } from "../../core/GUI/TextEdit.js";
import { ViewFlags } from "../../core/GUI/View.js";
import {
	controlSetVarAssoc,
	tableGetValue,
	viewSetBackground,
} from "../../plugins/GUIScript/GUIScript.js";
import { createView, reparentSubview, replaceSubview, ViewType } from "../GUIClasses.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "../GUICommonWindows.js";
import {
	getGameString,
	getWorldMapControl,
	moveToNewArea,
	setWorldMapControl,
} from "../GUIMACommon.js";

// GUIMA.py:16 `WorldMapControl` — the one live slot GUIMACommon reads (see that module).

/** The travel map's three entry colours (GUIMA.py:76) — one dict, passed three times. */
const MAP_COLOR = new Color(30, 8, 0, 0xff);

/** GUIMA.py:14 `from GUIDefines import *` — the two strrefs the page prints. */
const ST_WORLD_MAP = 20429;
const ST_ADD_NOTE = 4182;
const ST_DONE = 1403;

/** The world map's font and palette animation (:77). */
const WMAP_FONT = "FONTDLG";
const WMAP_ANIM = "WMPTY";

/** The module global, for GUIMACommon and the tests. */
export { getWorldMapControl } from "../GUIMACommon.js";

/** Reset the module global — test isolation only (upstream keeps it forever). */
export function resetPstMapWindow() {
	setWorldMapControl(null);
}

function setTextRef(control, ref, svc) {
	if (!control) return;
	control.setText(svc.getString?.(ref) ?? String(ref));
}

/**
 * InitMapWindow (GUIMA.py:19–68) — alias WIN_MAP, wire the four buttons, turn control 3 into
 * the map (with control 4 as its linked note editor), print the area's `MAPNAME` row and move
 * the name label and the editor under the map.
 * @param {object} window the GUIMA:3 window
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the map control, or null when control 3 is missing
 */
export function initMapWindow(window, svc) {
	viewAddAlias(window, "WIN_MAP", 0, true); // :20

	// World Map (:23–25)
	const worldMapButton = window.getControl(0);
	setTextRef(worldMapButton, ST_WORLD_MAP, svc);
	worldMapButton?.setAction(ControlAction.Click, () => openTravelWindow(null, svc));

	// Add Note (:28–30) — the button is the SET_NOTE switch for the map's own variable.
	const addNote = window.getControl(1);
	setTextRef(addNote, ST_ADD_NOTE, svc);
	if (addNote) controlSetVarAssoc(svc.gs ?? svc, addNote, "ShowMapNotes", MapNoteState.SET_NOTE);

	// Note text (:33–35)
	const edit = window.getControl(4);
	edit?.setAction(TextEdit.Action.Done, () => noteChanged(svc, edit));
	edit?.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);

	// Map Control (:39–46) — the editor is the map's LinkedLabel (ronote/usernote pins).
	const map = replaceSubview(window, 3, (id, frame) =>
		createView(id, ViewType.MAP, frame, svc, { label: edit }),
	);
	if (!map) {
		Log(LogLevel.ERROR, "pst/GUIMA", "InitMapWindow: no control 3 to replace with the map");
		return null;
	}
	viewAddAlias(map, "MAP", 0, true); // :40

	controlSetVarAssoc(svc.gs ?? svc, map, "ShowMapNotes", MapNoteState.VIEW_NOTES); // :42
	map.setValue(MapNoteState.VIEW_NOTES); // :43 SetStatus
	map.setAction(ControlAction.Click, () => setMapNote(svc)); // :45
	// :46 — a double click closes the page (Window.Close on a right-button press).
	map.setAction(controlActionKey(ControlAction.Click, 0, GEM_MB.ACTION, 2), () => window.close());

	// :48–52 — the area's row name from MAPNAME's STRING column.
	const mapTable = svc.loadTable?.("MAPNAME") ?? null;
	if (!mapTable) Log(LogLevel.WARNING, "pst/GUIMA", "InitMapWindow: MAPNAME.2DA did not load");
	// The cell is a strref, and SetText resolves a number as one (GUIScript.cpp:1342–1344).
	const mapName = mapTable ? tableGetValue(mapTable, getGameString(svc, 1), "STRING") : "";
	const label = window.getControl(0x10000005);
	if (typeof mapName === "number") setTextRef(label, mapName, svc);
	else label?.setText(mapName ?? "");

	// :59–60 — both overlap the map, so they become its children and scroll with it.
	if (label) reparentSubview(window, label, map);
	if (edit) reparentSubview(window, edit, map);

	// Done (:63–66)
	const done = window.getControl(5);
	setTextRef(done, ST_DONE, svc);
	done?.setAction(ControlAction.Click, () => window.close());
	done?.makeEscape?.();
	return map;
}

/**
 * OpenTravelWindow (GUIMA.py:70–91) — GUIWMAP:0 under `WIN_PSTWMAP`, the world map built from
 * FONTDLG/WMPTY, the `Travel` binding, and a Done button that closes the pane.
 * @param {number|null} travel the destination the map was opened for (null = free browse)
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the travel window
 */
export function openTravelWindow(travel, svc) {
	if (typeof svc?.loadWindow !== "function") {
		Log(LogLevel.ERROR, "pst/GUIMA", "OpenTravelWindow: GemRB.LoadWindow is not available");
		return null;
	}
	const window = svc.loadWindow(0, "GUIWMAP"); // :73
	if (!window) {
		Log(LogLevel.ERROR, "pst/GUIMA", "OpenTravelWindow: GUIWMAP window 0 not found");
		return null;
	}
	viewAddAlias(window, "WIN_PSTWMAP", 0, true); // :74

	const wmap = replaceSubview(window, 4, (id, frame) =>
		createView(id, ViewType.WORLDMAP, frame, svc, {
			font: svc.getFont?.(WMAP_FONT) ?? null,
			anim: WMAP_ANIM,
			normal: MAP_COLOR,
			selected: MAP_COLOR,
			notVisited: MAP_COLOR,
		}),
	); // :77
	setWorldMapControl(wmap);
	if (!wmap) {
		Log(
			LogLevel.ERROR,
			"pst/GUIMA",
			"OpenTravelWindow: no control 4 to replace with the world map",
		);
		return window;
	}

	// :78 — Travel is None on the free-browse call, which binds INVALID_VALUE
	// (GUIScript.cpp:1865–1875).
	wmap.bindDictVariable("Travel", typeof travel === "number" ? travel >>> 0 : 0xffffffff);
	wmap.scrollTo?.(new Point(0, 0)); // :80 — center on the current area
	wmap.setFocus?.(); // :81
	if (travel !== null && travel !== undefined) {
		wmap.setAction(ControlAction.Click, () => moveToNewArea(svc)); // :83
	}

	// Done (:86–88)
	const done = window.getControl(0);
	setTextRef(done, ST_DONE, svc);
	done?.setAction(ControlAction.Click, () => window.close());
	return window;
}

/** ToggleMapWindow (GUIMA.py:90) — GUIMA:3, no update handler and no pause. */
export function toggleMapWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		3,
		"GUIMA",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initMapWindow(window, svc),
	)(button);
}

/** OpenMapWindow (GUIMA.py:91) — GUIMA:3, open once. */
export function openMapWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		3,
		"GUIMA",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initMapWindow(window, svc),
	)(button);
}

/**
 * NoteChanged (GUIMA.py:93–106) — the editor's Done action: swallow events again, clear the
 * text, restore the blank note background, write the note at the map's last click and put the
 * map back into VIEW_NOTES so the new pin shows.
 * @param {object} svc the GUI-script facade
 * @param {object} edit the note editor (control 4)
 */
export function noteChanged(svc, edit) {
	edit?.setFlags(ViewFlags.IgnoreEvents, BitOp.OR); // :94
	const text = edit?.queryText?.() ?? ""; // :95
	edit?.setText(""); // :96
	// :97 — SetBackground is the generic View binding (GUIScript.cpp:2242–2266), so the resref
	// is resolved through SpriteFromPy before it reaches the view.
	if (edit) viewSetBackground(edit, "MAMOSED1", svc.gs ?? svc);
	const posX = svc.getVar?.("MapControlX") ?? 0; // :98
	const posY = svc.getVar?.("MapControlY") ?? 0; // :99
	if (svc.SetMapnote)
		svc.SetMapnote(posX, posY, 1, text); // :100
	else Log(LogLevel.ERROR, "pst/GUIMA", "NoteChanged: no SetMapnote seam");

	// :102–104 — through the MAP alias: the page may have replaced the control since.
	const map = getMapView();
	if (map) {
		controlSetVarAssoc(svc.gs ?? svc, map, "ShowMapNotes", MapNoteState.VIEW_NOTES);
		map.setValue(MapNoteState.VIEW_NOTES);
	} else {
		Log(LogLevel.WARNING, "pst/GUIMA", "NoteChanged: no MAP view to switch back to VIEW_NOTES");
	}
}

/**
 * SetMapNote (GUIMA.py:108–118) — a press on the map only does something in SET_NOTE mode:
 * it re-enables the note editor (which the page keeps hidden from events until asked) and
 * focuses it so the player can type.
 * @param {object} svc the GUI-script facade
 */
export function setMapNote(svc) {
	if ((svc.getVar?.("ShowMapNotes") ?? 0) !== MapNoteState.SET_NOTE) return; // :109–110

	const mapWindow = getScriptingView("WIN_MAP", 0); // :112 — GemRB.GetView ("WIN_MAP")
	const edit = mapWindow?.getControl?.(4) ?? null; // :114
	if (!edit) {
		Log(LogLevel.WARNING, "pst/GUIMA", "SetMapNote: no note editor on the map window");
		return;
	}
	edit.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND); // :115
	edit.setFocus?.(); // :116
}

/** The `MAP` alias (GUIMA.py:102) — the fallback is named in one place. */
function getMapView() {
	const map = getScriptingView("MAP", 0);
	if (map) return map;
	const fallback = getScriptingView("WIN_MAP", 0)?.getControl?.(3) ?? null;
	if (!fallback)
		Log(LogLevel.WARNING, "pst/GUIMA", "the MAP view is not registered and control 3 is gone");
	return fallback;
}
