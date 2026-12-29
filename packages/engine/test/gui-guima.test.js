// Pins for the GUIMA/GUIMACommon/GUIClasses port: the GUIClass createView
// factory (GUIScript.cpp:1985–2117) and ReplaceSubview (GUIClasses.py:145),
// WorldMapControl.GetDestinationArea (GUIScript.cpp:2850–2930), the GUIMAP
// window (GUIMA.py:19–252) and the GUIWMAP travel window + MoveToNewArea
// (GUIMA.py:97–301, GUIMACommon.py:12–57).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction, controlActionKey } from "../src/core/GUI/Control.js";
import { GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import {
	getGuiDictionary,
	getControl as getScriptingControl,
	registerScriptableControl,
	registerScriptableWindow,
	setGuiDictionary,
} from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { MapControl, MapNoteState } from "../src/core/GUI/MapControl.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { View } from "../src/core/GUI/View.js";
import { Window, WindowFlags } from "../src/core/GUI/Window.js";
import { WorldMapControl } from "../src/core/GUI/WorldMapControl.js";
import { ADIRF } from "../src/core/Map.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { createView, replaceSubview, ViewType } from "../src/GUIScripts/GUIClasses.js";
import {
	addNoteWindow,
	changeTooltip,
	getWorldMapControl,
	hasMapNotes,
	initMapWindow,
	initWorldMapWindow,
	mapC,
	mapE,
	mapN,
	mapNE,
	mapNW,
	mapS,
	mapSE,
	mapSW,
	mapW,
	openTravelMapWindow,
	openTravelWindow,
	showMap,
} from "../src/GUIScripts/GUIMA.js";
import { moveToNewArea } from "../src/GUIScripts/GUIMACommon.js";
import { HCStrings } from "../src/includes/strrefs.js";

/** Clear the global scripting registry so each test starts from a clean GUI. */
function resetScripting() {
	const refs = [];
	for (const defs of ScriptEngine.GUIDict.values()) refs.push(...defs.values());
	for (const ref of refs) ref.getObject?.()?.clearScriptingRefs?.();
	ScriptEngine.GUIDict.clear();
}

function makeGame(overrides = {}) {
	return {
		controlStatus: 0,
		currentArea: "AR0601",
		worldMapArea: "AR0601",
		getCurrentArea: () => null,
		randomEncounter: () => false,
		...overrides,
	};
}

/** A WMP stand-in with the surface WorldMapControl reads. */
function makeWorldMap({
	mos = { Frame: new Region(0, 0, 200, 120) },
	entries = [],
	distance = 5,
	link = null,
	encounter = false,
	area = null,
} = {}) {
	const calls = { distances: [], cleared: 0, encounterAreas: [] };
	return {
		Flags: 0,
		bam: { getFrame: (f, c) => ({ Frame: new Region(2, 1, 20, 10), f, c }) },
		calls,
		getMapMOS: () => mos,
		getEntryCount: () => entries.length,
		getEntry: (i) =>
			(typeof i === "number" ? entries[i] : entries.find((e) => e.AreaResRef === i)) ?? null,
		findNearestEntry: () => null,
		calculateDistances: (name, dir) => calls.distances.push({ name, dir }),
		getDistance: (name) => (typeof distance === "function" ? distance(name) : distance),
		getArea: () => area,
		clearEncounterArea: () => calls.cleared++,
		setEncounterArea: (a, l) => calls.encounterAreas.push({ area: a, link: l }),
		getEncounterLink: () => ({ link, encounter }),
	};
}

/** The script svc seam GUIMA/GUIMACommon read, plus the WorldMapControl services. */
function makeSvc({ game = makeGame(), worldmap = makeWorldMap(), ...flags } = {}) {
	const dict = new Map();
	setGuiDictionary(dict);
	const calls = {
		loads: [],
		RevealArea: [],
		pauses: [],
		mapnotes: [],
		tokens: new Map(),
		movements: [],
		exec: [],
		display: [],
		strings: [],
		ambush: [],
		bamRefs: [],
	};
	const svc = {
		game,
		worldmap,
		dict,
		calls,
		getVar: (name) => (dict.has(name) ? dict.get(name) : 0),
		setVar: (name, value) => dict.set(name, value),
		getString: (ref) => {
			calls.strings.push(ref);
			return ref === 23084 ? "Travel" : `str${ref}`;
		},
		getFont: (ref) => ({ ref }),
		getAnimationFactory: (ref) => {
			calls.bamRefs.push(ref);
			return { ref, getFrame: (f, c) => ({ ref, f, c }) };
		},
		getGame: () => game,
		getWorldMap: () => worldmap,
		getGameData: () => ({ getAreaAlias: () => -1 }),
		cursorAt: () => null,
		getDictionary: () => dict,
		hasFeature: () => false,
		displaymsg: {
			getColor: () => null,
			displayConstantString: (...args) => calls.ambush.push(args),
		},
		loadWindow: (id, pack, pos) => {
			calls.loads.push([id, pack, pos]);
			return svc.loaders?.(id, pack) ?? null;
		},
		getView: (group) => svc.views?.[group] ?? null,
		RevealArea: (...args) => calls.RevealArea.push(args),
		gamePause: (...args) => calls.pauses.push(args),
		SetMapnote: (...args) => calls.mapnotes.push(args),
		SetToken: (name, value) => calls.tokens.set(name, value),
		// The GemRB binding name the ported script reads (GUIMACommon.py:34).
		CreateMovement: (...args) => {
			calls.movements.push(args);
			return true;
		},
		executeString: (...args) => calls.exec.push(args),
		displayString: (...args) => calls.display.push(args),
		...flags,
	};
	return svc;
}

function makeManager(win) {
	const modal = [];
	const closed = [];
	return {
		modal,
		closed,
		presentModalWindow: (w) => {
			modal.push(w);
			return true;
		},
		getFocusWindow: () => win,
		focusWindow: () => {},
		orderBack: () => {},
		closeWindow: (w) => closed.push(w),
	};
}

function addControl(win, control, id) {
	control.controlId = id;
	win.addSubview(control);
	return control;
}

function makeButton(win, id) {
	return addControl(win, new Button(new Region(0, 0, 20, 20)), id);
}

/** The GUIMAP:2 CHU shape InitMapWindow mutates. */
function makeMapWindow() {
	const win = new Window(new Region(0, 0, 640, 480));
	const button1 = makeButton(win, 1);
	const placeholder = addControl(win, new Label(new Region(10, 10, 200, 150), null, ""), 2);
	const button3 = makeButton(win, 3);
	const label = addControl(win, new Label(new Region(0, 0, 100, 12), null, ""), 0x10000003);
	return { win, button1, placeholder, button3, label };
}

/** The GUIWMAP CHU shape InitWorldMapWindow mutates. */
function makeWorldWindow({ scrollButtons = true } = {}) {
	const win = new Window(new Region(0, 0, 640, 480));
	const ids = scrollButtons ? [0, 1, 2, 8, 9, 10, 11, 12, 13, 14] : [0];
	for (const cid of ids) makeButton(win, cid);
	const placeholder = addControl(win, new Label(new Region(0, 0, 100, 80), null, ""), 4);
	return { win, placeholder };
}

/** GUIMAP:5 — the note editor InitMapWindow's right-press opens. */
function makeNoteWindow() {
	const win = new Window(new Region(100, 50, 200, 150));
	registerScriptableWindow(win, "GUIMAP", 5);
	const label = addControl(win, new TextArea(new Region(10, 10, 100, 40)), 1);
	for (const cid of [0, 2, 3]) makeButton(win, cid);
	for (let i = 0; i < 8; i++) makeButton(win, 4 + i);
	return { win, label };
}

// ---------------------------------------------------------------- GUIClasses

test("GUIClasses.createView builds the MAP control from FLAG1 and links its label", () => {
	resetScripting();
	const area = { SmallMap: null };
	const svc = makeSvc({ game: makeGame({ getCurrentArea: () => area }) });
	const label = new TextArea(new Region(), null);
	const map = createView(7, ViewType.MAP, new Region(1, 2, 3, 4), svc, { label });

	assert.ok(map instanceof MapControl);
	assert.equal(map.controlId, 7);
	assert.equal(map.LinkedLabel, label);
	assert.equal(map.services, svc); // Record<seam>: the script svc is the kernel
	assert.equal(map.MyMap, area, "UpdateMap reads core->GetGame()->GetCurrentArea");
	assert.equal(svc.calls.bamRefs.at(-1), "FLAG1");
	assert.equal(map.mapFlags.ref, "FLAG1");
});

test("GUIClasses.createView still builds the MAP control when FLAG1 is missing", () => {
	resetScripting();
	const svc = makeSvc();
	svc.getAnimationFactory = () => null;
	const map = createView(2, ViewType.MAP, new Region(), svc, {});
	assert.ok(map instanceof MapControl);
	assert.equal(map.mapFlags, null); // rule 12 logs the missing BAM
	assert.equal(map.LinkedLabel, null);
});

test("GUIClasses.createView builds the WORLDMAP control with font, indicator and kernel", () => {
	resetScripting();
	const worldmap = makeWorldMap();
	const svc = makeSvc({ worldmap });
	const view = createView(4, ViewType.WORLDMAP, new Region(0, 0, 100, 80), svc, {
		font: svc.getFont("floattxt"),
		anim: "WMDAG",
	});

	assert.ok(view instanceof WorldMapControl);
	assert.equal(view.controlId, 4);
	assert.equal(view.ftext.ref, "floattxt");
	assert.deepEqual(view.areaIndicator, { ref: "WMDAG", f: 0, c: 0 });
	assert.equal(view.color_normal.r, 0xf0);
	// the same svc is the WorldMapControl kernel: the ctor already recalculated
	assert.deepEqual(worldmap.calls.distances[0], { name: "AR0601", dir: 255 });

	view.setValue(2); // ValueChange action, WorldMapControl.cpp:45–51
	assert.deepEqual(worldmap.calls.distances.at(-1), { name: "AR0601", dir: 2 });
});

test("GUIClasses.createView WORLDMAP: BG1 colors and a missing anim", () => {
	resetScripting();
	const svc = makeSvc();
	const view = createView(4, ViewType.WORLDMAP, new Region(), svc, {
		font: svc.getFont("toolfont"),
		normal: { r: 0, g: 0, b: 0, a: 0xff },
		selected: { r: 0xff, g: 0, b: 0, a: 0xff },
		notVisited: { r: 0x80, g: 0x80, b: 0xf0, a: 0xa0 },
	});
	assert.equal(view.color_normal.a, 0xff);
	assert.equal(view.color_selected.r, 0xff);
	assert.equal(view.color_notvisited.b, 0xf0);
	assert.equal(view.color_notvisited.a, 0xa0);

	svc.getAnimationFactory = () => null;
	const bare = createView(4, ViewType.WORLDMAP, new Region(), svc, { anim: "WMDAG" });
	assert.equal(bare.areaIndicator, null);
});

test("GUIClasses.createView defaults to a bare View for every other type", () => {
	resetScripting();
	const svc = makeSvc();
	const view = createView(9, ViewType.VIEW, new Region(5, 6, 7, 8), svc);
	assert.ok(view instanceof View);
	assert.equal(view.controlId, 9);
	assert.deepEqual(view.frame, new Region(5, 6, 7, 8));
});

test("GUIClasses.replaceSubview replaces at the same id/frame and clears the old alias", () => {
	resetScripting();
	const svc = makeSvc();
	const win = new Window(new Region(0, 0, 640, 480));
	registerScriptableWindow(win, "GUITEST", 3);
	const old = addControl(win, new Label(new Region(10, 20, 30, 40), null, ""), 5);
	registerScriptableControl(old, 5);
	assert.ok(old.firstScriptingRef(), "the old view was aliased");

	const view = replaceSubview(win, 5, (id, frame) =>
		createView(id, ViewType.TEXTAREA, frame, svc, {}),
	);

	assert.ok(view instanceof TextArea);
	assert.deepEqual(view.frame, new Region(10, 20, 30, 40));
	assert.equal(old.superView, null, "the old subview is destroyed");
	assert.equal(old.firstScriptingRef(), null, "its scripting refs are cleared");
	assert.equal(win.getControl(5), view);
	assert.equal(getScriptingControl(5, win), view, "the replacement was re-aliased");

	assert.equal(
		replaceSubview(win, 99, () => new View(new Region())),
		null,
	);
});

// ------------------------------------------------------- GetDestinationArea

function makeDestination({
	currentArea = "AR0600",
	distance = 5,
	link = null,
	entries = [],
	encounter = false,
	randomEncounter = false,
} = {}) {
	const worldmap = makeWorldMap({ distance, entries });
	if (link) worldmap.getEncounterLink = () => ({ link, encounter });
	const game = makeGame({
		currentArea,
		worldMapArea: currentArea,
		// Game::RandomEncounter rewrites its ResRef& argument (Game.cpp:2535)
		randomEncounter: (ref) => {
			if (randomEncounter) ref.value = `${ref.value.slice(0, 4)}10`;
			return randomEncounter;
		},
	});
	const services = {
		getGame: () => game,
		getWorldMap: () => worldmap,
		getGameData: () => ({ getAreaAlias: () => -1 }),
		cursorAt: () => null,
		getDictionary: () => new Map(),
		displaymsg: { displayConstantString: (...args) => worldmap.calls.ambush.push(args) },
		hasFeature: () => false,
	};
	worldmap.calls.ambush = [];
	const control = new WorldMapControl(
		new Region(0, 0, 100, 80),
		null,
		undefined,
		undefined,
		undefined,
		services,
	);
	control.Area = { AreaName: "AR0700", AreaResRef: "AR0700" };
	return { control, worldmap, game };
}

function makeLink(overrides = {}) {
	return {
		AreaIndex: 0,
		DestEntryPoint: "EXIT1",
		DirectionFlags: 2,
		DistanceScale: 2,
		EncounterChance: 50,
		EncounterAreaResRef: ["", "", "", "", ""],
		...overrides,
	};
}

test("GetDestinationArea: no pointed area returns nothing", () => {
	const { control } = makeDestination();
	control.Area = null;
	assert.equal(control.getDestinationArea(), null);
});

test("GetDestinationArea: the current area is a blocked route (-1)", () => {
	const { control } = makeDestination({ currentArea: "ar0600" });
	control.Area.AreaName = "AR0600";
	control.Area.AreaResRef = "AR0600";
	const dict = control.getDestinationArea();
	assert.deepEqual(dict, { Target: "AR0600", Destination: "AR0600", Distance: -1 });
});

test("GetDestinationArea: no WMP link is a blocked route (-1)", () => {
	const { control } = makeDestination();
	assert.deepEqual(control.getDestinationArea(), {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: -1,
	});
});

test("GetDestinationArea: an evaluated route reports entrance, direction and distance", () => {
	const link = makeLink();
	const { control, worldmap } = makeDestination({ distance: 5, link, encounter: true });
	const dict = control.getDestinationArea(false);
	assert.deepEqual(dict, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 5,
		Entrance: "EXIT1",
		Direction: 2,
	});
	assert.equal(worldmap.calls.cleared, 0, "no encounter evaluation ran");
});

test("GetDestinationArea: eval without an encounter clears and keeps the distance", () => {
	const link = makeLink();
	const { control, worldmap } = makeDestination({ distance: 5, link, encounter: false });
	const dict = control.getDestinationArea(true);
	assert.equal(dict.Distance, 5);
	assert.equal(dict.Destination, "AR0700");
	assert.equal(worldmap.calls.cleared, 1);
	assert.equal(worldmap.calls.encounterAreas.length, 0);
});

test("GetDestinationArea: a bounty encounter redirects to the link area", () => {
	const link = makeLink({ EncounterChance: 100 });
	const { control, worldmap } = makeDestination({
		distance: (name) => (name === "ENCLINK" ? 20 : 5),
		link,
		entries: [{ AreaName: "ENCLINK", AreaResRef: "ENCLINK" }],
		encounter: true,
		randomEncounter: true,
	});
	const dict = control.getDestinationArea(true);
	assert.equal(dict.Destination, "ENCL10", "the rewritten bounty area (GUIScript.cpp:2901–2903)");
	assert.equal(dict.Entrance, "");
	assert.equal(dict.Distance, 16); // 20 - (2*4/2)
	assert.equal(link.EncounterChance, 0); // >=100 decremented (GUIScript.cpp:2895)
	assert.deepEqual(worldmap.calls.ambush[0], [HCStrings.Ambush, GUIColors.XPCHANGE]);
	assert.deepEqual(worldmap.calls.encounterAreas[0].area, "ENCL10");
});

test("GetDestinationArea: a regular encounter picks a valid encounter area, centered", () => {
	const link = makeLink({
		EncounterAreaResRef: ["", "ENCA", "", "", ""],
	});
	const { control, worldmap } = makeDestination({
		distance: (name) => (name === "ENCLINK" ? 20 : 5),
		link,
		entries: [{ AreaName: "ENCLINK", AreaResRef: "ENCLINK" }],
		encounter: true,
		randomEncounter: false,
	});
	const dict = control.getDestinationArea(true);
	assert.equal(dict.Destination, "ENCA");
	assert.equal(dict.Entrance, "");
	assert.equal(dict.Direction, ADIRF.CENTER);
	assert.equal(dict.Distance, 16);
	assert.equal(worldmap.calls.ambush.length, 1);
	assert.equal(worldmap.calls.encounterAreas[0].area, "ENCA");
});

test("GetDestinationArea: the encounter cost is returned as a signed distance", () => {
	for (const randomEncounter of [false, true]) {
		const link = makeLink({ EncounterAreaResRef: ["ENCA", "", "", "", ""] });
		const { control } = makeDestination({
			distance: (name) => (name === "ENCLINK" ? -0x80000000 : 5),
			link,
			entries: [{ AreaName: "ENCLINK", AreaResRef: "ENCLINK" }],
			encounter: true,
			randomEncounter,
		});
		assert.equal(control.getDestinationArea(true).Distance, 0x7ffffffc);
	}
});

test("GetDestinationArea: no valid encounter area keeps the route distance", () => {
	const link = makeLink({ EncounterAreaResRef: ["", "AR0600", "", "", ""] });
	const { control, worldmap } = makeDestination({
		link,
		entries: [{ AreaName: "ENCLINK", AreaResRef: "ENCLINK" }],
		encounter: true,
		randomEncounter: false,
	});
	const dict = control.getDestinationArea(true);
	assert.equal(dict.Destination, "AR0700");
	assert.equal(dict.Distance, 5);
	assert.equal(worldmap.calls.ambush.length, 0);
	assert.equal(worldmap.calls.encounterAreas.length, 0);
});

// --------------------------------------------------------------- GUIMAP

test("InitMapWindow replaces control 2 with the map and binds the note state", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isBG2OrEE = true;
	const { win, placeholder, button3, label } = makeMapWindow();
	label.setText("stale");

	const map = initMapWindow(win, svc);
	assert.ok(map instanceof MapControl);
	assert.equal(map.LinkedLabel, label);
	assert.equal(label.text, "");
	assert.equal(win.getControl(2), map);
	assert.equal(placeholder.superView, null, "the placeholder was destroyed");
	assert.deepEqual(map.frame, new Region(10, 10, 200, 150));

	// Hide or Show mapnotes (GUIMA.py:84–92)
	assert.ok(button3.flags & ButtonFlags.CHECKBOX);
	// GUIMA.py:87–89 — the journal map binds VIEW_NOTES.
	assert.equal(getGuiDictionary().get("ShowMapNotes"), MapNoteState.VIEW_NOTES);
	assert.equal(map.getValue(), MapNoteState.VIEW_NOTES);
	assert.ok(map.supportsAction(ControlAction.RightClick));
	assert.equal(win.focusedView(), map, "Map.Focus()");

	// the right press opens GUIMAP:5 (which our svc refuses → rule-12 log)
	map.performAction(ControlAction.RightClick);
	assert.deepEqual(svc.calls.loads.at(-1).slice(0, 2), [5, "GUIMAP"]);

	// double click closes (IE_ACT_MOUSE_PRESS, action button, 2 repeats)
	win.manager = makeManager(win);
	map.performAction(controlActionKey(ControlAction.Click, 0, GEM_MB.ACTION, 2));
	assert.deepEqual(win.manager.closed, [win]);
});

test("InitMapWindow on BG1 leaves the notes unchecked and unbound", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isBG2OrEE = false;
	svc.isBG1 = true;
	const { win, button3 } = makeMapWindow();
	const map = initMapWindow(win, svc);

	assert.equal(button3.flags & ButtonFlags.CHECKBOX, 0);
	assert.equal(map.dictVariable(), null);
	assert.equal(getGuiDictionary().get("ShowMapNotes"), undefined);
	assert.equal(map.supportsAction(ControlAction.RightClick), false);
});

test("InitMapWindow without control 2 logs and refuses", () => {
	resetScripting();
	const svc = makeSvc();
	const win = new Window(new Region());
	registerScriptableWindow(win, "GUIMAP", 2);
	makeButton(win, 1);
	assert.equal(initMapWindow(win, svc), null);
});

test("ShowMap locks the note buttons, clears the label and reveals on click", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isBG2OrEE = true;
	const { win, button1, button3, label } = makeMapWindow();
	label.setText("note");
	svc.loaders = (id, pack) => (id === 2 && pack === "GUIMAP" ? win : null);
	win.manager = makeManager(win);
	svc.dict.set("MapControlX", 7);
	svc.dict.set("MapControlY", 9);

	showMap(svc);
	assert.deepEqual(win.manager.modal, [win]);
	assert.equal(button1.state, ButtonState.LOCKED);
	// GUIMA.py:90 sets button 3 LOCKED, but its VarAssoc bind redraws it through
	// the dict (UpdateState: Sum & value → SELECTED), which is the upstream outcome.
	assert.equal(button3.state, ButtonState.SELECTED);
	assert.equal(label.text, "");
	// GUIMA.py:51 — the farsight map binds IE_GUI_MAP_REVEAL_MAP (3), not the
	// VIEW_NOTES mode InitMapWindow uses (:87–89) for the journal map (W10-GUISB-5).
	assert.equal(getGuiDictionary().get("ShowMapNotes"), MapNoteState.REVEAL);
	assert.deepEqual(svc.calls.pauses, [[0, 0]]);

	const map = win.getControl(2);
	map.performAction();
	assert.deepEqual(svc.calls.RevealArea, [[7, 9, 30, 1]]); // RevealArea(x, y, 30, 1)
	assert.ok(svc.calls.pauses.length >= 2);
	assert.deepEqual(win.manager.closed, [win]);
});

test("HasMapNotes is the BG2/IWD2/PST set", () => {
	assert.equal(hasMapNotes({ isBG2OrEE: true }), true);
	assert.equal(hasMapNotes({ isIWD2: true }), true);
	assert.equal(hasMapNotes({ isPST: () => true }), true);
	assert.equal(hasMapNotes({ isBG1: true }), false);
	assert.equal(
		hasMapNotes({ isBG1: true, gameType: "bgee" }),
		true,
		"BG1:EE has them (WMAPNAMES-1)",
	);
});

// -------------------------------------------------------------- GUIWMAP

test("InitWorldMapWindow (BG2/EE): alpha reset, floattxt font, centered, scroll buttons", () => {
	resetScripting();
	const worldmap = makeWorldMap({
		area: { pos: new Point(100, 50) },
		link: makeLink(),
		distance: (name) => (name === "AR0700" ? 7 : 3),
	});
	const svc = makeSvc({ worldmap });
	svc.isBG2OrEE = true;
	const { win } = makeWorldWindow();
	win.setFlags(WindowFlags.AlphaChannel, BitOp.OR);

	const control = initWorldMapWindow(win, svc);
	assert.equal(getWorldMapControl(), control);
	assert.equal(win.flags & WindowFlags.AlphaChannel, 0);
	assert.equal(control.ftext.ref, "floattxt");
	assert.deepEqual(control.areaIndicator, { ref: "WMDAG", f: 0, c: 0 });
	assert.deepEqual(control.Pos, new Point(50, 10), "MapC centers on the current area");

	// north/south and the six BG2 scroll buttons, each with the 200-ms repeat
	for (const id of [1, 2, 8, 9, 10, 11, 12, 13, 14]) {
		const button = win.getControl(id);
		assert.ok(button.supportsAction(ControlAction.Click), `button ${id} scrolls`);
		assert.equal(button.repeatDelay, 200);
	}
	win.getControl(1).performAction();
	assert.deepEqual(control.Pos, new Point(50, 0));
	win.getControl(12).performAction();
	assert.deepEqual(control.Pos, new Point(60, 0));

	// hover tooltip through ReplaceSubview's seam (GUIMA.ChangeTooltip)
	control.Area = { AreaName: "AR0700" };
	control.performAction(ControlAction.HoverBegin);
	assert.equal(control.tooltip, "Travel: 7");

	// Done opens the GUIMAP window (GUIMA.py:163–166)
	assert.equal(win.getControl(0).state, ButtonState.UNPRESSED);
	win.getControl(0).performAction();
	assert.deepEqual(svc.calls.loads.at(-1).slice(0, 2), [2, "GUIMAP"]);
});

test("InitWorldMapWindow (BG1): toolfont and the BG1 palette", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isBG1 = true;
	const { win } = makeWorldWindow();
	const control = initWorldMapWindow(win, svc);
	assert.equal(control.ftext.ref, "toolfont");
	assert.deepEqual(
		[control.color_normal.r, control.color_normal.g, control.color_notvisited.a],
		[0, 0, 0xa0],
	);
	assert.equal(control.color_selected.g, 0);
});

test("InitWorldMapWindow (BG1:EE): the names' own font, and all eight arrows (WMAPNAMES-1)", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isBG1 = true;
	svc.gameType = "bgee";
	const { win } = makeWorldWindow();
	assert.equal(initWorldMapWindow(win, svc).ftext.ref, "floattxt");
	for (const id of [1, 2, 8, 9, 10, 11, 12, 13, 14])
		assert.ok(win.getControl(id).supportsAction(ControlAction.Click), `button ${id} scrolls`);
});

test("InitWorldMapWindow (IWD2): infofont and no N/S scroll bindings", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isIWD2 = true;
	const { win } = makeWorldWindow();
	const control = initWorldMapWindow(win, svc);
	assert.equal(control.ftext.ref, "infofont");
	assert.equal(win.getControl(1).supportsAction(ControlAction.Click), false);
	assert.equal(win.getControl(2).supportsAction(ControlAction.Click), false);
});

test("OpenTravelMapWindow loads GUIWMAP:0, or :2 on IWD2", () => {
	resetScripting();
	const bg2 = makeSvc();
	assert.equal(openTravelMapWindow(bg2), null);
	assert.deepEqual(bg2.calls.loads.at(-1).slice(0, 2), [0, "GUIWMAP"]);

	resetScripting();
	const iwd2 = makeSvc();
	iwd2.isIWD2 = true;
	assert.equal(openTravelMapWindow(iwd2), null);
	assert.deepEqual(iwd2.calls.loads.at(-1).slice(0, 2), [2, "GUIWMAP"]);
});

test("OpenTravelWindow binds Travel (None = INVALID_VALUE) and disables Done", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isBG2OrEE = true;
	svc.loaders = (id, pack) => (pack === "GUIWMAP" ? makeWorldWindow().win : null);
	openTravelWindow(null, svc);
	assert.equal(getGuiDictionary().get("Travel"), 0xffffffff);

	resetScripting();
	const svc2 = makeSvc();
	svc2.isBG2OrEE = true;
	let doneWin = null;
	svc2.loaders = (id, pack) => {
		if (pack !== "GUIWMAP") return null;
		doneWin = makeWorldWindow().win;
		return doneWin;
	};
	openTravelWindow(3, svc2);
	assert.equal(getGuiDictionary().get("Travel"), 3);
	assert.equal(doneWin.getControl(0).state, ButtonState.DISABLED);
});

test("The scroll helpers pan by 10 px and MapC recenters", () => {
	resetScripting();
	const worldmap = makeWorldMap({
		mos: { Frame: new Region(0, 0, 1000, 1000) },
		area: { pos: new Point(500, 500) },
	});
	const svc = makeSvc({ worldmap });
	svc.isBG2OrEE = true;
	initWorldMapWindow(makeWorldWindow().win, svc);
	const control = getWorldMapControl();

	control.Pos = new Point(100, 100);
	mapN();
	assert.deepEqual(control.Pos, new Point(100, 90));
	mapNE();
	assert.deepEqual(control.Pos, new Point(110, 80));
	mapE();
	assert.deepEqual(control.Pos, new Point(120, 80));
	mapSE();
	assert.deepEqual(control.Pos, new Point(130, 90));
	mapS();
	assert.deepEqual(control.Pos, new Point(130, 100));
	mapSW();
	assert.deepEqual(control.Pos, new Point(120, 110));
	mapW();
	assert.deepEqual(control.Pos, new Point(110, 110));
	mapNW();
	assert.deepEqual(control.Pos, new Point(100, 100));

	mapC();
	assert.deepEqual(control.Pos, new Point(450, 460)); // 500 - (100/2, 80/2)
});

test("ChangeTooltip reads the world-map route; no route clears the tooltip", () => {
	resetScripting();
	const worldmap = makeWorldMap({
		link: makeLink(),
		distance: (name) => (name === "AR0700" ? 12 : 0),
	});
	const svc = makeSvc({ worldmap });
	initWorldMapWindow(makeWorldWindow().win, svc);
	const control = getWorldMapControl();

	control.Area = { AreaName: "AR0700" };
	changeTooltip(svc);
	assert.equal(control.tooltip, "Travel: 12");

	control.Area = null;
	changeTooltip(svc);
	assert.equal(control.tooltip, "");
});

// ------------------------------------------------------------ AddNoteWindow

function setupNoteEditor(svc, { iwd2 = false } = {}) {
	const { win: mapWin, label } = makeMapWindow();
	svc.isBG2OrEE = !iwd2;
	svc.isIWD2 = iwd2;
	initMapWindow(mapWin, svc);
	label.setText("Old note"); // the map message lives in the linked label
	const note = makeNoteWindow();
	svc.loaders = (id, pack) => (id === 5 && pack === "GUIMAP" ? note.win : null);
	return { mapWin, label, note };
}

test("AddNoteWindow fills the editor, resets the eight flag radios and saves the note", () => {
	resetScripting();
	const svc = makeSvc();
	svc.gs = {
		gameData: {
			getFactoryResource: (ref) => {
				svc.calls.bamRefs.push(ref);
				return { getFrame: (f, c) => ({ ref, f, c }) };
			},
		},
	};
	const { mapWin, note } = setupNoteEditor(svc);
	const noteWin = addNoteWindow(svc);

	assert.equal(noteWin, note.win);
	assert.equal(noteWin.flags & WindowFlags.AlphaChannel, WindowFlags.AlphaChannel);
	assert.equal(note.label.queryText(), "Old note");
	assert.equal(noteWin.focusedView(), note.label);

	for (let i = 0; i < 8; i++) {
		const radio = noteWin.getControl(4 + i);
		assert.ok(radio.flags & ButtonFlags.RADIOBUTTON);
		assert.equal(radio.dictVariable(), "Color");
	}
	// 8 radio SetSprites + 1 for the map control's own note BAM (GUIClasses.js:59)
	assert.equal(svc.calls.bamRefs.filter((r) => r === "FLAG1").length, 9);
	assert.equal(getGuiDictionary().get("Color"), 7);

	// the editor's set button resolves its strref and saves through SetMapnote
	const set = noteWin.getControl(0);
	assert.equal(set.text, "str11973");
	assert.deepEqual(set.hotKey, { key: GEM_KEY.RETURN, mod: 0, global: false });
	svc.dict.set("MapControlX", 11);
	svc.dict.set("MapControlY", 22);
	set.performAction();
	assert.deepEqual(svc.calls.mapnotes, [[11, 22, 7, "Old note"]]);
	// DestroyOnClose drops the window's scripting refs (the Closed handler ran)
	assert.equal(noteWin.firstScriptingRef(), null);
	// OnClose restores view-notes on the map (GUIMA.py:198)
	assert.equal(getGuiDictionary().get("ShowMapNotes"), MapNoteState.VIEW_NOTES);
	assert.ok(mapWin);
});

test("AddNoteWindow cancel closes without saving; the escape hotkey is registered", () => {
	resetScripting();
	const svc = makeSvc();
	const { note } = setupNoteEditor(svc);
	const noteWin = addNoteWindow(svc);

	const cancel = noteWin.getControl(2);
	assert.equal(cancel.text, "str13727");
	assert.deepEqual(cancel.hotKey, { key: GEM_KEY.ESCAPE, mod: 0, global: false });
	cancel.performAction();
	assert.equal(svc.calls.mapnotes.length, 0);
	assert.equal(noteWin.firstScriptingRef(), null);
	assert.ok(note);
});

test("AddNoteWindow remove saves an empty note", () => {
	resetScripting();
	const svc = makeSvc();
	const { note } = setupNoteEditor(svc);
	const noteWin = addNoteWindow(svc);

	const remove = noteWin.getControl(3);
	assert.equal(remove.text, "str13957");
	svc.dict.set("MapControlX", 1);
	svc.dict.set("MapControlY", 2);
	remove.performAction();
	assert.deepEqual(svc.calls.mapnotes, [[1, 2, 7, ""]]);
	assert.ok(note);
});

test("AddNoteWindow (IWD2) turns control 1 into an editable text area and centers the editor", () => {
	resetScripting();
	const svc = makeSvc();
	const { note } = setupNoteEditor(svc, { iwd2: true });
	const noteWin = addNoteWindow(svc);

	const area = noteWin.getControl(1);
	assert.ok(area instanceof TextArea);
	assert.notEqual(area, note.label, "control 1 was replaced");
	assert.ok(area.isEditable());
	assert.equal(area.colors.normal.r, 215); // ColorWhitish
	assert.equal(area.font.ref, "NORMAL");
	assert.equal(area.queryText(), "Old note");

	// map (640×480) center minus half the note frame (200×150), then -60 x
	assert.equal(noteWin.frame.x, 0 + 320 - 100 - 60);
	assert.equal(noteWin.frame.y, 0 + 240 - 75);
	assert.equal(noteWin.frame.w, 200);
	assert.equal(noteWin.frame.h, 150);
});

test("AddNoteWindow refuses a missing GUIMAP:5", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isBG2OrEE = true;
	const { win } = makeMapWindow();
	initMapWindow(win, svc);
	svc.loaders = () => null;
	assert.equal(addNoteWindow(svc), null);
	assert.deepEqual(svc.calls.loads.at(-1).slice(0, 2), [5, "GUIMAP"]);
});

// -------------------------------------------------------------- MoveToNewArea

function setupTravel(svc, travel) {
	const { win } = makeWorldWindow({ scrollButtons: false });
	initWorldMapWindow(win, svc);
	const control = getWorldMapControl();
	const seen = { evalArg: null };
	control.getDestinationArea = (evaluateEncounter) => {
		seen.evalArg = evaluateEncounter;
		return travel;
	};
	return { control, seen };
}

test("MoveToNewArea: no selection, same area and a -1 route all stop before moving", () => {
	resetScripting();
	const svc = makeSvc();
	let { seen } = setupTravel(svc, null);
	moveToNewArea(svc);
	assert.deepEqual(svc.calls.movements, []);
	assert.equal(seen.evalArg, true); // not PST → random encounters evaluated

	resetScripting();
	const same = makeSvc({ game: makeGame({ currentArea: "AR0601" }) });
	seen = setupTravel(same, {
		Target: "AR0601",
		Destination: "ar0601",
		Distance: 3,
		Entrance: "X",
		Direction: 0,
	}).seen;
	moveToNewArea(same);
	assert.deepEqual(same.calls.movements, []);

	resetScripting();
	const blocked = makeSvc();
	seen = setupTravel(blocked, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: -1,
		Entrance: "X",
		Direction: 0,
	}).seen;
	moveToNewArea(blocked);
	assert.deepEqual(blocked.calls.movements, []);
});

test("MoveToNewArea: CreateMovement with the route entrance (FROMMAP fallback)", () => {
	resetScripting();
	const svc = makeSvc();
	setupTravel(svc, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 3,
		Entrance: "",
		Direction: 4,
	});
	moveToNewArea(svc);
	assert.deepEqual(svc.calls.movements, [["AR0700", "FROMMAP", 4]]);
});

test("MoveToNewArea: zero hours moves without advancing time", () => {
	resetScripting();
	const svc = makeSvc();
	setupTravel(svc, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 0,
		Entrance: "EXIT1",
		Direction: 0,
	});
	moveToNewArea(svc);
	assert.deepEqual(svc.calls.movements, [["AR0700", "EXIT1", 0]]);
	assert.deepEqual(svc.calls.exec, []);
	assert.equal(svc.calls.tokens.size, 0);
	assert.deepEqual(svc.calls.display, []);
});

test("MoveToNewArea advances time after a prepared destination succeeds", async () => {
	resetScripting();
	const svc = makeSvc();
	setupTravel(svc, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 2,
		Entrance: "EXIT1",
		Direction: 0,
	});

	const { promise, resolve } = Promise.withResolvers();
	svc.CreateMovement = () => promise;
	const travel = moveToNewArea(svc);
	assert.deepEqual(svc.calls.exec, [], "loading does not advance game time");
	assert.deepEqual(svc.calls.display, []);
	resolve(true);
	await travel;
	assert.deepEqual(svc.calls.exec, [["AdvanceTime(600)", 1]]);
	assert.deepEqual(svc.calls.display, [[10689, ColorWhite]]);

	// GUIMACommon.py:34,36–57: the answer is discarded, so a seam that cannot prepare
	// the move still books the clock and prints the journey line (TRAVEL24-F1, r2114).
	svc.CreateMovement = () => Promise.resolve(false);
	await moveToNewArea(svc);
	assert.deepEqual(svc.calls.exec[1], ["AdvanceTime(600)", 1]);
	assert.equal(svc.calls.exec.length, 2, "failed preparation still consumes travel time");
	assert.equal(svc.calls.display.length, 2);
});

test("MoveToNewArea: hours become seconds; the >1 and ==1 duration strings", () => {
	resetScripting();
	const svc = makeSvc();
	setupTravel(svc, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 2,
		Entrance: "EXIT1",
		Direction: 0,
	});
	moveToNewArea(svc);
	assert.deepEqual(svc.calls.exec, [["AdvanceTime(600)", 1]]);
	assert.equal(svc.calls.tokens.get("HOUR"), "2");
	assert.equal(svc.calls.tokens.get("DURATION"), "str10700");
	assert.deepEqual(svc.calls.display, [[10689, ColorWhite]]);

	resetScripting();
	const short = makeSvc();
	setupTravel(short, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 1,
		Entrance: "EXIT1",
		Direction: 0,
	});
	moveToNewArea(short);
	assert.equal(short.calls.tokens.get("DURATION"), "str10701");
});

test("MoveToNewArea: PST logs the journey instead of tokenising", () => {
	resetScripting();
	const svc = makeSvc();
	svc.isPST = true;
	const { seen } = setupTravel(svc, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 3,
		Entrance: "",
		Direction: 0,
	});
	moveToNewArea(svc);
	assert.equal(seen.evalArg, false, "no random encounters in PST");
	assert.deepEqual(svc.calls.exec, [["AdvanceTime(900)", 1]]);
	assert.deepEqual(svc.calls.display, []);
	assert.equal(svc.calls.tokens.size, 0);
	assert.ok(svc.calls.strings.includes(19261));
	assert.ok(svc.calls.strings.includes(19313)); // > 1 hour
	assert.equal(svc.calls.movements[0][1], "FROMMAP");

	resetScripting();
	const one = makeSvc();
	one.isPST = true;
	setupTravel(one, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 1,
		Entrance: "",
		Direction: 0,
	});
	moveToNewArea(one);
	assert.ok(one.calls.strings.includes(19312));
	assert.equal(one.calls.strings.includes(19313), false);
});

test("MoveToNewArea: the PST map window closes and unpauses on travel", () => {
	resetScripting();
	const svc = makeSvc();
	let closed = 0;
	svc.views = { WIN_PSTWMAP: { close: () => closed++ } };
	setupTravel(svc, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 0,
		Entrance: "",
		Direction: 0,
	});
	moveToNewArea(svc);
	assert.equal(closed, 1);
	assert.deepEqual(svc.calls.pauses, [[0, 0]]);
});

test("MoveToNewArea without a CreateMovement seam logs and stops", () => {
	resetScripting();
	const svc = makeSvc();
	delete svc.CreateMovement;
	setupTravel(svc, {
		Target: "AR0700",
		Destination: "AR0700",
		Distance: 2,
		Entrance: "",
		Direction: 0,
	});
	moveToNewArea(svc);
	assert.deepEqual(svc.calls.exec, []);
	assert.equal(svc.calls.tokens.size, 0);
});

test("BG2:EE stock GUIMAP opens from the authored menu button and restores the HUD", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const {
		bootEngine,
		CHUImporter,
		createWindowFromChu,
		EventMgr,
		extToType,
		getScriptingView,
		MapControl,
		parseChu,
		Point,
		selectionChanged,
		SV_HEIGHT,
		SV_WIDTH,
		SearchmapPoint,
		toggleMapWindow,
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

	const dict = eng.guiScript.getVar; // boot shares one Map with GUIScriptInterface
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
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref),
		getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => views[name] ?? null,
		loadWindow: (id, packName, pos) => manager.loadWindow(id, packName, pos),
		gameControl: eng.control,
		gamePause,
		getGameTime: () => eng.game.gameTime,
		RevealArea: (x, y, radius, flags) => {
			const map = eng.game.getCurrentArea();
			if (!map) return false;
			map.exploreMapChunk(new SearchmapPoint(new Point(x, y)), radius, Boolean(flags));
			return true;
		},
		updatePortraitWindow: () => false,
		closeContainerWindow: () => false,
		playSound: () => false,
	};
	eng.guiHooks.selectionChanged = () => selectionChanged(svc);

	const mapButton = menu.getControl(1); // optionTables Map control
	// The click below looks for a note on the map, so there has to be a place.
	assert.ok(eng.game.getMap("AR0602", true));
	toggleMapWindow(svc, mapButton);
	const page = getScriptingView("WIN_TOP", 0);
	assert.equal(page.windowId, 2, "authored map page");
	// GUIMA.py:170 omits the pause parameter (unlike GUIJRNL.py:253): the map page
	// disables the game window and declutters the HUD but does not pause.
	assert.equal(eng.isPaused(), false);
	assert.equal(manager.gameWin.isDisabled(), true);
	assert.equal(actions.isVisible(), false);
	assert.equal(messages.isVisible(), false);
	assert.equal(mapButton.state, ButtonState.SELECTED);
	assert.equal(eng.guiScript.getVar("OPTBTN"), 1);

	// InitMapWindow replaced the picture control with the engine Map view
	assert.ok(page.getControl(2) instanceof MapControl, "control 2 is the Map view");
	assert.equal(page.getControl(0x10000003)?.text ?? "", "");

	// Mouse-up on the map publishes the clicked cell (MapControl.cpp:199–208)
	page.getControl(2).onMouseUp(new Point(40, 40), { button: 0, repeats: 1, mod: 0 });
	assert.notEqual(dict("MapControlX"), null, "MapControl bound MapControlX");

	toggleMapWindow(svc, mapButton);
	assert.equal(getScriptingView("WIN_TOP", 0), null);
	assert.equal(eng.isPaused(), false);
	assert.equal(manager.gameWin.isDisabled(), false);
	assert.equal(actions.isVisible(), true);
	assert.equal(messages.isVisible(), true);
	assert.equal(mapButton.state, ButtonState.UNPRESSED);
});

test("BG2:EE GUIW10 opens the authored GUIWMAP and travels on a destination click", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const {
		bootEngine,
		ButtonState,
		CHUImporter,
		ControlAction,
		createWindowFromChu,
		EventMgr,
		extToType,
		getScriptingView,
		parseChu,
		SV_HEIGHT,
		SV_WIDTH,
		toggleMapWindow,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
		WorldMapControl,
		WMPDirection,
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
	const chu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const menu = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 0),
		{
			windowManager: manager,
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => eng.getButtonFont?.() ?? null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
		},
	);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);

	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		isBG2OrEE: true,
		isIWD2: false,
		isBG1: false,
		isPST: false,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref),
		getFont: (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => (name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : null),
		loadWindow: (id, packName, pos) => manager.loadWindow(id, packName, pos),
		gameControl: eng.control,
		gamePause: () => 0,
		// GemRB.CreateMovement (GUIScript.cpp:2774) and ExecuteString (GUIScript.cpp:7898).
		getWorldMap: (area) => eng.getWorldMap(area),
		CreateMovement: (area, entrance, direction) =>
			eng.guiScriptSvc().CreateMovement(area, entrance, direction),
		executeString: () => 0,
	};

	// Close stale aliases left by earlier tests (Window.cpp:38–39).
	getScriptingView("WIN_TOP", 0)?.close();
	getScriptingView("GUIMAP", 0)?.close();

	toggleMapWindow(svc, menu.getControl(1));
	const page = getScriptingView("WIN_TOP", 0);
	assert.equal(page.windowId, 2, "authored map page");

	// GUIMA.py:65 — the map page's World Map button opens GUIWMAP:0 once.
	page.getControl(1).performAction(ControlAction.Click);
	const travel = getScriptingView("WIN_TOP", 0);
	assert.equal(travel?.windowId, 0, "authored travel pane (GUIMA.py:174)");
	const wm = travel.getControl(4);
	assert.ok(wm instanceof WorldMapControl, "control 4 replaced with the world map");
	// GUIMA.py:134–142 — EE scroll buttons; center is 11.
	assert.equal(travel.getControl(11)?.state, ButtonState.UNPRESSED);
	assert.equal(eng.isPaused(), false, "the travel pane does not pause");

	// Done reopens the map page (GUIMA.py:163–167).
	travel.getControl(0).performAction(ControlAction.Click);
	assert.equal(getScriptingView("WIN_TOP", 0)?.windowId, 2, "Done returns to the map page");

	const source = eng.game.getMap("AR0700", true);
	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	source.addActor(fighter, true);
	eng.game.selectActor(fighter, true, 1);
	eng.game.worldMapArea = "AR0700";

	// Simulate the asynchronous platform boundary while retaining the real ARE
	// loader, WMP links and movement once preparation finishes.
	let ready = false;
	let requested = null;
	const getBytes = eng.scheduler.getBytesSync.bind(eng.scheduler);
	eng.scheduler.getBytesSync = (ref, type) =>
		String(ref).toUpperCase() === "AR0400" && type === extToType("are") && !ready
			? null
			: getBytes(ref, type);
	const { promise, resolve } = Promise.withResolvers();
	const prepared = promise.then(() => eng.cache.prefetchArea("AR0400"));
	eng.game.services.prepareArea = (ref) => {
		requested = ref;
		return prepared;
	};
	eng.guiHooks.windowServices = svc;
	eng.scriptRuntime.openTravelWindow(WMPDirection.NORTH);
	const picker = getScriptingView("WIN_TOP", 0);
	const control = picker.getControl(4);
	const worldmap = control.worldMap();
	const destination = worldmap.getArea("AR0400");
	assert.equal(worldmap.getDistance(destination.AreaName), 0);
	assert.equal(picker.getControl(0).isDisabled(), true);
	const screen = control.convertPointToScreen(destination.pos.sub(control.Pos));
	events.dispatchEvent(EventMgr.createMouseMotionEvent(screen));
	assert.equal(control.Area, destination, "the mouse points to the original WMP entry");
	events.dispatchEvent(EventMgr.createMouseBtnEvent(screen, GEM_MB.ACTION, true));
	events.dispatchEvent(EventMgr.createMouseBtnEvent(screen, GEM_MB.ACTION, false));
	assert.equal(requested, "AR0400", "the destination loads on the first click");
	assert.equal(fighter.getCurrentArea(), source, "the actor remains on the source while loading");
	ready = true;
	resolve();
	assert.ok(await prepared, "explicit preparation reloads an ARE that was previously unavailable");
	assert.equal(fighter.getCurrentArea()?.getScriptRef().toUpperCase(), "AR0400");
	assert.equal(getScriptingView("WIN_TOP", 0), null, "travel closes the map picker");
});
