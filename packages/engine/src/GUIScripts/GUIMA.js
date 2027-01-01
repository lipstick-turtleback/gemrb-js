// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIMA.py — the GUIMAP area-map window and the GUIWMAP
// travel-map window: map-note editing, the world-map scroll buttons, the
// destination tooltip and the travel click that moves the party.
//
// Port seam (decision r1043): the Python module's `GemRB.*` calls arrive through
// the script `svc`; the concrete controls are built by GUIClasses.createView
// with the same svc as their engine services, so a host supplies:
//   getString(ref), getVar(name)/setVar(name, value), getFont(ref),
//   getAnimationFactory(ref), loadWindow(id, pack, pos), getView(group, id?),
//   revealArea(x, y, r, flags), gamePause(mode, flags),
//   setMapnote(x, y, color, text), gs (the GUIScript facade for setSprites)
// plus the kernel the mapped controls read: getGame, getWorldMap, getGameData,
// cursorAt, getDictionary, getDebugFlags, setMoveViewPort, displaymsg,
// hasFeature, and the GameCheck booleans isBG2OrEE / isBG1 / isIWD2 / isPST.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction, ControlType, controlActionKey } from "../core/GUI/Control.js";
import { GEM_KEY, GEM_MB } from "../core/GUI/EventMgr.js";
import { MapNoteState } from "../core/GUI/MapControl.js";
import { COLOR_TYPE, TextAreaFlags } from "../core/GUI/TextArea.js";
import { ModalShadow, WindowAction, WindowFlags } from "../core/GUI/Window.js";
import { gameProfile, hasBG2Pages } from "../games/index.js";
import { setSprites } from "../plugins/GUIScript/GUIScript.js";
import { placePage } from "./ChuMeasures.js";
import { createView, replaceSubview, ViewType } from "./GUIClasses.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";
import { getWorldMapControl, moveToNewArea, setWorldMapControl } from "./GUIMACommon.js";

/** GUIMA.py:16 — the MapWindow module global. */
let mapWindow = null;

/** GUIDefines.py:71 ColorWhitish — the IWD2 note editor's normal text color. */
const ColorWhitish = new Color(215, 215, 215, 255);

// GUIMACommon.py:14 reads GUIMA.WorldMapControl through the game's own module; the port
// stores that one slot in GUIMACommon so both variants (bg2/IWD and pst) share it (MA-1).
export { getWorldMapControl } from "./GUIMACommon.js";

function isFlag(svc, name) {
	const flag = svc?.[name];
	return typeof flag === "function" ? Boolean(flag()) : Boolean(flag);
}

/**
 * Port deviation (rule 25; WMAPNAMES-1): the maps of BG1:EE have the notes, the font and all eight arrows of BG2, and
 * upstream's `GameCheck.IsBG2OrEE ()` leaves them out.
 */
const hasBG2Maps = (svc) => isFlag(svc, "isBG2OrEE") || hasBG2Pages(svc);

function setTextRef(control, ref, svc) {
	if (!control) return;
	control.setText(svc.getString?.(ref) ?? String(ref));
}

/** RevealMap (GUIMA.py:19–29) — farsee the clicked cell, unpause, close. */
export function revealMap(svc) {
	const posX = svc.getVar?.("MapControlX") ?? 0;
	const posY = svc.getVar?.("MapControlY") ?? 0;

	if (svc.RevealArea) svc.RevealArea(posX, posY, 30, 1);
	else Log(LogLevel.ERROR, "GUIMA", "RevealMap: no RevealArea seam");
	svc.gamePause?.(0, 0);

	mapWindow?.close();
}

/** ShowMap (GUIMA.py:34–57) — the farsight map: locked buttons, note binding. */
export function showMap(svc) {
	const window = openMapWindow(svc);
	if (!window) {
		Log(LogLevel.WARNING, "GUIMA", "ShowMap: GUIMAP did not open");
		return;
	}

	// World Map
	window.getControl(1)?.setState(ButtonState.LOCKED);

	const map = window.getControl(2);

	// Hide or Show mapnotes
	if (hasMapNotes(svc)) {
		window.getControl(3)?.setState(ButtonState.LOCKED);
		window.getControl(0x10000003)?.setText("");
		// GUIMA.py:51 — the farsight map binds ShowMapNotes to IE_GUI_MAP_REVEAL_MAP
		// (3, GUIDefines.py:128–131), not the VIEW_NOTES mode InitMapWindow uses
		// (:87–89); the value selects MapControl's reveal/cursor/action law
		// (MapControl.cpp:279–291, 311–317). W10-GUISB-5.
		map?.bindDictVariable("ShowMapNotes", MapNoteState.REVEAL);
	}

	map?.setAction(ControlAction.Click, () => revealMap(svc));

	window.displayModal(ModalShadow.Gray);
	svc.gamePause?.(0, 0);
}

/** InitMapWindow (GUIMA.py:61–95). */
export function initMapWindow(window, svc) {
	mapWindow = window;

	// World Map
	window.getControl(1)?.setAction(ControlAction.Click, () => openTravelWindow(null, svc));

	const label = window.getControl(0x10000003) ?? null;

	// Map Control
	if (label) label.setText("");
	const map = replaceSubview(window, 2, (id, frame) =>
		createView(id, ViewType.MAP, frame, svc, { label }),
	);
	if (!map) {
		Log(LogLevel.ERROR, "GUIMA", "InitMapWindow: no control 2 to replace with the map");
		return null;
	}

	// GUIMA.py:81 — a double click closes the map (Window.Close).
	map.setAction(controlActionKey(ControlAction.Click, 0, GEM_MB.ACTION, 2), () => window.close());

	// Hide or Show mapnotes
	if (hasMapNotes(svc)) {
		const button = window.getControl(3);
		if (button) {
			button.setFlags(ButtonFlags.CHECKBOX, BitOp.OR);
			button.bindDictVariable("ShowMapNotes", MapNoteState.VIEW_NOTES);
		}

		map.bindDictVariable("ShowMapNotes", MapNoteState.VIEW_NOTES);
		map.setAction(ControlAction.RightClick, () => addNoteWindow(svc));
		map.setValue(MapNoteState.VIEW_NOTES);
	}

	map.setFocus();
	return map;
}

/** InitWorldMapWindow (GUIMA.py:97–168) — the GUIWMAP travel window. */
export function initWorldMapWindow(window, svc) {
	window.setFlags(WindowFlags.AlphaChannel, BitOp.NAND);

	let control = null;
	if (hasBG2Maps(svc)) {
		control = replaceSubview(window, 4, (id, frame) =>
			createView(id, ViewType.WORLDMAP, frame, svc, {
				font: svc.getFont?.("floattxt") ?? null,
				anim: "WMDAG",
			}),
		);
	} else if (isFlag(svc, "isBG1")) {
		// GUIMA.py:104–108 — BG1's tool font and palette
		control = replaceSubview(window, 4, (id, frame) =>
			createView(id, ViewType.WORLDMAP, frame, svc, {
				font: svc.getFont?.("toolfont") ?? null,
				anim: "WMDAG",
				normal: { r: 0, g: 0, b: 0, a: 0xff },
				selected: { r: 0xff, g: 0, b: 0, a: 0xff },
				notVisited: { r: 0x80, g: 0x80, b: 0xf0, a: 0xa0 },
			}),
		);
	} else {
		control = replaceSubview(window, 4, (id, frame) =>
			createView(id, ViewType.WORLDMAP, frame, svc, {
				font: svc.getFont?.("infofont") ?? null,
				anim: "WMDAG",
			}),
		);
	}
	setWorldMapControl(control);
	if (!control) {
		Log(LogLevel.ERROR, "GUIMA", "InitWorldMapWindow: no control 4 to replace with the world map");
		return null;
	}

	// Port deviation (owner request, rule 25; WMAPROOM-1): BG1:EE and BG2:EE begin the map under the compass and leave a
	// sixth of the page empty above it. The map goes up to the heading there, behind the buttons.
	if (gameProfile(svc).places?.worldMap) {
		placePage(window, svc, "worldMap");
		window.addSubviewInFrontOfView(control, null);
	}

	control.setAction(ControlAction.Click, () => moveToNewArea(svc));
	control.setAction(ControlAction.HoverBegin, () => changeTooltip(svc));
	// center on current area
	mapC();

	if (!isFlag(svc, "isIWD2")) {
		const bindScroll = (id, fn) => {
			const button = window.getControl(id);
			button?.setAction(ControlAction.Click, fn);
			button?.setActionInterval(200);
		};
		// north / south
		bindScroll(1, mapN);
		bindScroll(2, mapS);
	}

	if (hasBG2Maps(svc)) {
		const bindScroll = (id, fn) => {
			const button = window.getControl(id);
			button?.setAction(ControlAction.Click, fn);
			button?.setActionInterval(200);
		};
		// northwest / northeast / west / center / east / southwest / southeast
		bindScroll(8, mapNW);
		bindScroll(9, mapNE);
		bindScroll(10, mapW);
		bindScroll(11, mapC);
		bindScroll(12, mapE);
		bindScroll(13, mapSW);
		bindScroll(14, mapSE);
	}

	// Done
	const done = window.getControl(0);
	done?.setState(ButtonState.UNPRESSED);
	done?.setAction(ControlAction.Click, () => openMapWindow(svc));
	return control;
}

/** ToggleMapWindow (GUIMA.py:170) — GUIMAP:2, toggling. The pressed option
 * button arrives through the keymap's RunFunction seam (GUIScript.cpp passes it);
 * GUIMA.py declares none, but CreateTopWinLoader's closure takes it for OPTBTN. */
export function toggleMapWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIMAP",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initMapWindow(window, svc),
	)(button);
}

/** OpenMapWindow (GUIMA.py:171) — GUIMAP:2, open once. */
export function openMapWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIMAP",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initMapWindow(window, svc),
	)(button);
}

/** OpenTravelMapWindow (GUIMA.py:177–178) — GUIWMAP:0 (GUIWMAP:2 on IWD2). */
export function openTravelMapWindow(svc) {
	const wid = isFlag(svc, "isIWD2") ? 2 : 0;
	return createTopWinLoader(
		svc,
		wid,
		"GUIWMAP",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initWorldMapWindow(window, svc),
	)(null);
}

/** OpenTravelWindow (GUIMA.py:176–182) — bind "Travel" and disable the Done button. */
export function openTravelWindow(travel, svc) {
	const window = openTravelMapWindow(svc);
	// GUIMA.py:178 WorldMapControl.SetVarAssoc("Travel", Travel): None becomes
	// INVALID_VALUE (GUIScript.cpp:1866–1876).
	const value = typeof travel === "number" ? travel >>> 0 : 0xffffffff;
	getWorldMapControl()?.bindDictVariable("Travel", value);

	if (travel !== null && travel !== undefined) {
		window?.getControl(0)?.setState(ButtonState.DISABLED);
	}
}

/** HasMapNotes (GUIMA.py:184–185). */
export function hasMapNotes(svc) {
	return hasBG2Maps(svc) || isFlag(svc, "isIWD2") || isFlag(svc, "isPST");
}

/** AddNoteWindow (GUIMA.py:187–252) — the GUIMAP:5 note editor. */
export function addNoteWindow(svc) {
	const label = mapWindow?.getControl(0x10000003) ?? null;
	const text = label?.queryText?.() ?? "";

	const noteWindow = svc.loadWindow?.(5, "GUIMAP");
	if (!noteWindow) {
		Log(LogLevel.ERROR, "GUIMA", "AddNoteWindow: GUIMAP window 5 did not load");
		return null;
	}
	noteWindow.setFlags(WindowFlags.AlphaChannel, BitOp.OR);

	const map = mapWindow.getControl(2);
	noteWindow.setEventHandler(WindowAction.Closed, () =>
		map?.bindDictVariable("ShowMapNotes", MapNoteState.VIEW_NOTES),
	);

	let noteLabel;
	if (isFlag(svc, "isIWD2")) {
		// convert to multiline, destroy unwanted resources
		noteLabel = replaceSubview(noteWindow, 1, (id, frame) =>
			createView(id, ViewType.TEXTAREA, frame, svc, { font: svc.getFont?.("NORMAL") ?? null }),
		);
		noteLabel?.setColor(ColorWhitish, COLOR_TYPE.NORMAL);

		// center relative to map
		const mapframe = mapWindow.frame;
		const noteframe = noteWindow.frame;
		noteWindow.setFrame(
			new Region(
				mapframe.x + Math.trunc(mapframe.w / 2) - Math.trunc(noteframe.w / 2) - 60,
				mapframe.y + Math.trunc(mapframe.h / 2) - Math.trunc(noteframe.h / 2),
				noteframe.w,
				noteframe.h,
			),
		);
	} else {
		noteLabel = noteWindow.getControl(1);
		noteLabel?.setBackground(null); // GUIMA.py:213
	}

	// GUIMA.py:201–202 enables editing after IWD2 replaces the original field.
	// BG2:EE authors a TextArea here too, so enable its input on the existing control.
	if (noteLabel?.ControlType === ControlType.TEXTAREA)
		noteLabel.setFlags(TextAreaFlags.Editable, BitOp.OR);
	noteLabel?.setText(text);

	for (let i = 0; i < 8; i++) {
		const flagLabel = noteWindow.getControl(4 + i);
		if (!flagLabel) continue;
		// the .chu is crappy, we have to reset the flags
		if (svc.gs?.gameData) setSprites(svc.gs, flagLabel, "FLAG1", i, 0, 1, 2, 0);
		else Log(LogLevel.ERROR, "GUIMA", "AddNoteWindow: no GameData seam for FLAG1 sprites");
		flagLabel.setFlags(ButtonFlags.RADIOBUTTON, BitOp.SET);
		flagLabel.bindDictVariable("Color", i);
		flagLabel.setAction(ControlAction.Click, () => noteLabel?.setFocus());
	}

	const setMapNote = (noteText) => {
		const posX = svc.getVar?.("MapControlX") ?? 0;
		const posY = svc.getVar?.("MapControlY") ?? 0;
		const color = svc.getVar?.("Color") ?? 0;
		if (svc.SetMapnote) svc.SetMapnote(posX, posY, color, noteText);
		else Log(LogLevel.ERROR, "GUIMA", "SetMapNote: no SetMapnote seam");
		noteWindow.close();
	};

	// set
	const set = noteWindow.getControl(0);
	set?.setAction(ControlAction.Click, () => setMapNote(noteLabel?.queryText?.() ?? ""));
	setTextRef(set, 11973, svc);
	// MakeDefault (GUIClasses.py:346–347) = SetHotKey(GEM_RETURN)
	set?.setHotKey?.(GEM_KEY.RETURN, 0, false);

	// cancel
	const cancel = noteWindow.getControl(2);
	cancel?.setAction(ControlAction.Click, () => noteWindow.close());
	setTextRef(cancel, 13727, svc);
	// MakeEscape (GUIClasses.py:349–350) = SetHotKey(GEM_ESCAPE)
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);

	// remove
	const remove = noteWindow.getControl(3);
	remove?.setAction(ControlAction.Click, () => setMapNote(""));
	setTextRef(remove, 13957, svc);

	noteWindow.displayModal(ModalShadow.Gray);
	noteLabel?.setFocus();
	return noteWindow;
}

/** ChangeTooltip (GUIMA.py:254–265) — the travel-time tooltip on hover. */
export function changeTooltip(svc) {
	const control = getWorldMapControl();
	if (!control) return;
	let tt = "";
	const area = control.getDestinationArea(false);
	if (area && area.Distance >= 0) {
		const travelStr = svc.getString?.(23084) ?? "";
		if (travelStr) {
			tt = `${travelStr}: ${area.Distance}`;
		}
	}
	control.setTooltip(tt);
}

/** The eight scroll buttons (GUIMA.py:267–301) — 10-pixel deltas; MapC recenters. */
export function mapN() {
	getWorldMapControl()?.scrollDelta(new Point(0, -10));
}
export function mapNE() {
	getWorldMapControl()?.scrollDelta(new Point(10, -10));
}
export function mapE() {
	getWorldMapControl()?.scrollDelta(new Point(10, 0));
}
export function mapSE() {
	getWorldMapControl()?.scrollDelta(new Point(10, 10));
}
export function mapS() {
	getWorldMapControl()?.scrollDelta(new Point(0, 10));
}
export function mapSW() {
	getWorldMapControl()?.scrollDelta(new Point(-10, 10));
}
export function mapW() {
	getWorldMapControl()?.scrollDelta(new Point(-10, 0));
}
export function mapNW() {
	getWorldMapControl()?.scrollDelta(new Point(-10, -10));
}
export function mapC() {
	getWorldMapControl()?.scrollTo(new Point(0, 0));
}
