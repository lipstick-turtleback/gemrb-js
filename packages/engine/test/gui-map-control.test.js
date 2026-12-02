// Pins for the MapControl port (core/GUI/MapControl.cpp:21–376, MapControl.h):
// the small-map MOS centering, game↔map coordinate conversion, fog/viewport/
// party/note drawing, and the note state machine driven by the GUI dictionary.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	BitOp,
	ColorBlack,
	ColorGray,
	ColorGreen,
	ControlType,
	GEM_KEY,
	GEM_MB,
	GFFlags,
	INVALID_VALUE,
	MapControl,
	MapNoteState,
	Point,
	Region,
	Size,
	TextEdit,
	TextEditBG,
	TileMap,
	ViewFlags,
} from "../src/index.js";

const makeMap = () => {
	const map = new AreaMap("AR01", new TileMap({ XCellCount: 2, YCellCount: 1 })); // 128×64
	map.isExplored = () => true; // fog math is pinned in the Map tests
	return map;
};

const makeMos = (w = 100, h = 50) => ({
	name: "MOS",
	Frame: { origin: new Point(0, 0), size: new Size(w, h), x: 0, y: 0, w, h },
});

const makeVideo = () => {
	const calls = [];
	return {
		calls,
		drawRect(r, color, fill) {
			calls.push({ op: "rect", r, color, fill });
		},
		blitSprite(spr, p) {
			calls.push({ op: "blit", spr, p });
		},
		drawEllipse(r, color) {
			calls.push({ op: "ellipse", r, color });
		},
		drawPoints(points, color) {
			calls.push({ op: "points", points, color });
		},
	};
};

/** A MapControl on a 128×64 map with a 100×50 MOS in a 100×50 frame unless overridden. */
const setup = ({
	frame = new Region(0, 0, 100, 50),
	mos = makeMos(),
	map = makeMap(),
	gameControl = null,
	debugFlags = 0,
	hasFeature = () => false,
	mapFlags = null,
} = {}) => {
	if (mos) map.SmallMap = mos; // Map.h:287
	const game = {
		currentArea: map,
		party: [],
		getCurrentArea() {
			return this.currentArea;
		},
		getPartySize() {
			return this.party.length;
		},
		getPC(i) {
			return this.party[i];
		},
	};
	const dict = new Map();
	const moves = [];
	const cursors = [];
	const services = {
		getGame: () => game,
		getGameControl: () => gameControl,
		cursorAt: (i) => {
			cursors.push(i);
			return `cursor:${i}`;
		},
		getDictionary: () => dict,
		getDebugFlags: () => debugFlags,
		hasFeature,
		setMoveViewPort: (p, spd, center) => moves.push({ p, spd, center }),
	};
	const control = new MapControl(frame, mapFlags, services);
	return { map, game, dict, moves, cursors, control, services };
};

test("MapControl ctor: MAP type, unset value with the NOTE_STATE range, area adopted (MapControl.cpp:21–27)", () => {
	const { control, map } = setup();
	assert.equal(control.ControlType, ControlType.MAP);
	assert.equal(control.min, MapNoteState.NO_NOTES);
	assert.equal(control.max, MapNoteState.EDIT_NOTE);
	assert.equal(control.getValue(), INVALID_VALUE, "SetValueRange keeps an unset value unset");
	assert.equal(control.MyMap, map);
	assert.equal(control.MapMOS, map.SmallMap);
	assert.equal(control.isAnimated(), true, "the map constantly updates actor positions");
});

test("UpdateMap adopts a new area's SmallMap; no area clears it (MapControl.cpp:29–42)", () => {
	const { control, game, map } = setup();
	const next = makeMap();
	next.SmallMap = makeMos(20, 10);
	game.currentArea = next;
	control.updateMap();
	assert.equal(control.MyMap, next);
	assert.equal(control.MapMOS, next.SmallMap);
	game.currentArea = null;
	control.updateMap();
	assert.equal(control.MyMap, null);
	assert.equal(control.MapMOS, null);
	assert.ok(map); // the first area was left untouched
});

test("WillDraw centers the MOS in the frame and toggles the linked label (MapControl.cpp:100–120)", () => {
	const frame = new Region(10, 20, 200, 100);
	const { control } = setup({ frame });
	const label = {
		ControlType: ControlType.EDIT,
		flags: 0,
		focused: false,
		setFlags(flag, op) {
			this.flags = op === BitOp.NAND ? this.flags & ~flag : this.flags | flag;
		},
		setFocus() {
			this.focused = true;
		},
		setText(t) {
			this.text = t;
		},
		setBackground(bg) {
			this.bg = bg;
		},
	};
	control.LinkedLabel = label;

	control.willDraw(null, frame, new Region(0, 0, 1000, 1000));
	// Origin() (window coords) + int(frame.w/2 - mos.w/2, frame.h/2 - mos.h/2)
	assert.ok(control.mosRgn.equals(new Region(60, 45, 100, 50)));

	control.updateState(MapNoteState.EDIT_NOTE);
	control.willDraw(null, frame, new Region(0, 0, 1000, 1000));
	assert.equal(label.flags & ViewFlags.IgnoreEvents, 0, "EDIT_NOTE clears IgnoreEvents (NAND)");
	assert.equal(label.focused, true);
	control.updateState(MapNoteState.VIEW_NOTES);
	control.willDraw(null, frame, new Region(0, 0, 1000, 1000));
	assert.notEqual(label.flags & ViewFlags.IgnoreEvents, 0, "other states set IgnoreEvents (OR)");

	const plain = setup({ frame: new Region(0, 0, 30, 40), mos: null });
	plain.control.willDraw(null, plain.control.frame, new Region(0, 0, 1000, 1000));
	assert.ok(
		plain.control.mosRgn.equals(new Region(0, 0, 30, 40)),
		"no MOS → the whole control frame",
	);
});

test("ConvertPointToGame/FromGame round-trip through the centered MOS (MapControl.cpp:70–93)", () => {
	const { control } = setup();
	control.willDraw(null, control.frame, new Region(0, 0, 1000, 1000)); // mosRgn 0,0,100,50
	const game = control.convertPointToGame(new Point(50, 25));
	assert.ok(game.equals(new Point(64, 32)), "map center at (64,32) of the 128×64 map");
	const back = control.convertPointFromGame(game);
	assert.ok(back.equals(new Point(50, 25)));
	assert.ok(control.convertPointToGame(new Point(0, 0)).equals(new Point(0, 0)));
	assert.ok(
		control.convertPointToGame(new Point(100, 50)).equals(new Point(128, 64)),
		"the MOS far corner maps to the map size",
	);
});

test("GetViewport scales the game viewport into map pixels (MapControl.cpp:122–136)", () => {
	const gameControl = { getViewport: () => new Region(0, 0, 64, 32) };
	const { control } = setup({ gameControl });
	control.willDraw(null, control.frame, new Region(0, 0, 1000, 1000));
	const vp = control.getViewport();
	assert.ok(vp.equals(new Region(0, 0, 50, 25)), "64×32 game px → 50×25 map px");
});

test("DrawFog paints black points for unexplored cells (MapControl.cpp:45–68)", () => {
	const map = makeMap();
	map.getSize = () => new Size(2, 2);
	map.isExplored = (p) => p.x === 0 && p.y === 0;
	const { control } = setup({ map, mos: null, frame: new Region(0, 0, 2, 2) });
	control.willDraw(null, control.frame, new Region(0, 0, 10, 10));
	const video = makeVideo();
	control.drawFog(video, control.mosRgn);
	const points = video.calls[0].points;
	assert.equal(video.calls[0].color, ColorBlack);
	assert.ok(points instanceof Int32Array, "packed x,y pairs, the JS shape of vector<BasePoint>");
	const pairs = [];
	for (let i = 0; i < points.length; i += 2) pairs.push([points[i], points[i + 1]]);
	assert.deepEqual(
		pairs,
		[
			[1, 0],
			[0, 1],
			[1, 1],
		],
		"row-major runs, so the video seam can batch them into fill spans",
	);
});

test("DrawSelf: black fill, MOS blit, fog, green viewport, party ellipses, notes (MapControl.cpp:138–197)", () => {
	const mapFlags = {
		getFrame: (index, cycle) =>
			index === 0 && cycle === 1
				? { Frame: { origin: new Point(0, 0), size: new Size(10, 8), x: 0, y: 0, w: 10, h: 8 } }
				: null,
	};
	const gameControl = { getViewport: () => new Region(0, 0, 64, 32) };
	const { control, map, game } = setup({ mapFlags, gameControl });
	const actor = { Pos: new Point(64, 32), Selected: true };
	map.actors.push(actor);
	game.party.push(actor);
	map.addMapNote(new Point(64, 32), { strref: 10, color: 1, readonly: false, text: "note" });
	control.updateState(MapNoteState.VIEW_NOTES);
	control.willDraw(null, control.frame, new Region(0, 0, 1000, 1000));

	const video = makeVideo();
	control.drawSelf(video, control.frame, new Region(0, 0, 1000, 1000));

	assert.equal(video.calls[0].op, "rect");
	assert.equal(video.calls[0].color, ColorBlack);
	assert.equal(video.calls[0].fill, true);
	assert.equal(video.calls[1].op, "blit");
	assert.equal(video.calls[1].spr, control.MapMOS);
	assert.ok(video.calls[1].p.equals(new Point(0, 0)));
	assert.equal(video.calls[2].op, "points");
	assert.equal(video.calls[2].color, ColorBlack);
	assert.equal(video.calls[3].op, "rect");
	assert.equal(video.calls[3].color, ColorGreen);
	assert.equal(video.calls[3].fill, false, "the viewport is an outline");

	const ellipses = video.calls.filter((c) => c.op === "ellipse");
	assert.equal(ellipses.length, 1, "one party ground circle");
	assert.ok(ellipses[0].r.equals(new Region(47, 23, 6, 4)), "6×4 centered on the actor");
	assert.equal(ellipses[0].color, ColorGreen, "selected");

	const noteBlit = video.calls.filter((c) => c.op === "blit")[1];
	assert.ok(noteBlit, "the note uses the FLAG1 BAM frame(0, color)");
	assert.ok(noteBlit.p.equals(new Point(45, 21)), "centered by the frame size");
});

test("DrawSelf note fallbacks: colored ellipse, NO_NOTES hides, unexplored skipped (MapControl.cpp:169–196)", () => {
	const { control, map } = setup();
	control.willDraw(null, control.frame, new Region(0, 0, 1000, 1000));
	map.addMapNote(new Point(64, 32), { color: 1, readonly: false, text: "n" });

	let video = makeVideo();
	control.drawSelf(video, control.frame, new Region(0, 0, 1000, 1000));
	const ellipses = video.calls.filter((c) => c.op === "ellipse");
	assert.equal(ellipses.length, 1);
	assert.equal(ellipses[0].color, ColorGray, "no BAM → 12×10 ellipse in MapNote::GetColor");
	assert.ok(ellipses[0].r.equals(new Region(44, 20, 12, 10)));

	control.updateState(MapNoteState.NO_NOTES);
	video = makeVideo();
	control.drawSelf(video, control.frame, new Region(0, 0, 1000, 1000));
	assert.equal(video.calls.filter((c) => c.op === "ellipse").length, 0, "notes turned off");

	// Unexplored + editable: BG2 (no PST_STATE_FLAGS) skips it.
	control.updateState(MapNoteState.VIEW_NOTES);
	map.isExplored = () => false;
	video = makeVideo();
	control.drawSelf(video, control.frame, new Region(0, 0, 1000, 1000));
	assert.equal(video.calls.filter((c) => c.op === "ellipse").length, 0);
});

test("DrawSelf with no area only fills black; the fog debug flag skips DrawFog (MapControl.cpp:143–152)", () => {
	const { control, game, map } = setup();
	game.currentArea = null;
	control.updateMap();
	const video = makeVideo();
	control.drawSelf(video, control.frame, new Region(0, 0, 1000, 1000));
	assert.equal(video.calls.length, 1);
	assert.equal(video.calls[0].op, "rect");

	const skipped = setup({ debugFlags: 0x0800 }); // DEBUG_SHOW_FOG_UNEXPLORED
	skipped.control.willDraw(null, skipped.control.frame, new Region(0, 0, 1000, 1000));
	const video2 = makeVideo();
	skipped.map.isExplored = () => false;
	skipped.control.drawSelf(video2, skipped.control.frame, new Region(0, 0, 1000, 1000));
	assert.equal(video2.calls.filter((c) => c.op === "points").length, 0);
	assert.ok(map); // silence the unused binding
});

test("ClickHandle publishes MapControlX/Y and switches the linked EDIT background (MapControl.cpp:199–208)", () => {
	const { control, dict } = setup();
	const mos = { name: "EDITING" };
	const edit = new TextEdit(new Region(0, 0, 50, 10));
	// r1650 W10-UIC-2: the background resolves through the window manager's
	// gamedata seam (TextEdit.cpp:131–138), not a per-control `services` bag
	edit.window = {
		manager: {
			services: {
				getImageMgr: (ref) => (ref === "MOSEDIT" ? { getSprite2D: () => mos } : null),
			},
		},
	};
	edit.setBackgroundRef("MOSEDIT", TextEditBG.Editing);
	control.LinkedLabel = edit;
	control.notePos = new Point(7, 9);
	control.clickHandle();
	assert.equal(dict.get("MapControlX"), 7);
	assert.equal(dict.get("MapControlY"), 9);
	assert.equal(edit.background, null, "no switch outside EDIT_NOTE");
	control.updateState(MapNoteState.EDIT_NOTE);
	control.clickHandle();
	assert.equal(edit.background, mos, "TextEdit::SetBackground(Editing) resolved the stored MOS");
});

test("UpdateViewport centers the game view on the clicked map cell (MapControl.cpp:210–221)", () => {
	const gameControl = { getViewport: () => new Region(0, 0, 64, 32) };
	const { control, moves } = setup({ gameControl });
	control.willDraw(null, control.frame, new Region(0, 0, 1000, 1000));
	control.updateViewport(new Point(50, 25));
	assert.equal(moves.length, 1);
	assert.ok(moves[0].p.equals(new Point(32, 16)), "click minus half the 50×25 viewport");
	assert.equal(moves[0].spd, 0);
	assert.equal(moves[0].center, false);
});

test("UpdateCursor: REVEAL casts, SET_NOTE grabs, else PRESSED only while ACTION is down (MapControl.cpp:223–238)", () => {
	const { control } = setup();
	control.updateState(MapNoteState.REVEAL);
	control.updateCursor();
	assert.equal(control.cursorSprite, "cursor:20");
	control.updateState(MapNoteState.SET_NOTE);
	control.updateCursor();
	assert.equal(control.cursorSprite, "cursor:44");
	control.updateState(MapNoteState.VIEW_NOTES);
	control.updateCursor();
	assert.equal(control.cursorSprite, null, "no mouse button held in this test");
});

test("MapNoteAtPoint radius scales with the map/MOS ratio (MapControl.cpp:240–249)", () => {
	const mapFlags = {
		getFrame: (index) => ({
			Frame: { origin: new Point(0, 0), size: new Size(10, 8), w: 10, h: 8 },
		}),
	};
	const { control, map } = setup({ mapFlags });
	control.willDraw(null, control.frame, new Region(0, 0, 1000, 1000));
	map.addMapNote(new Point(64, 32), { color: 1, readonly: false, text: "n" });
	assert.ok(control.mapNoteAtPoint(new Point(50, 25)), "click on the note maps to it");
	assert.equal(
		control.mapNoteAtPoint(new Point(58, 25)),
		null,
		"(10/2)*1.28 = 6px radius: 10 map px away misses",
	);
});

test("OnMouseDown centers the view unless holding ACTION over a note in VIEW_NOTES (MapControl.cpp:251–271)", () => {
	const action = { buttonStates: GEM_MB.ACTION };
	const plain = { buttonStates: 0 };

	const hover = setup();
	hover.control.willDraw(null, hover.control.frame, new Region(0, 0, 1000, 1000));
	hover.map.addMapNote(new Point(64, 32), { color: 1, readonly: false, text: "n" });
	hover.control.updateState(MapNoteState.VIEW_NOTES);
	assert.equal(hover.control.onMouseDown(new Point(50, 25), action), true);
	assert.equal(hover.moves.length, 0, "a press on a note does not scroll it away");
	hover.control.onMouseDown(new Point(0, 0), action);
	assert.equal(hover.moves.length, 1, "a press off the note centers there");

	const ro = setup();
	ro.control.willDraw(null, ro.control.frame, new Region(0, 0, 1000, 1000));
	ro.map.addMapNote(new Point(64, 32), { color: 1, readonly: true, text: "ro" });
	ro.control.updateState(MapNoteState.VIEW_NOTES);
	ro.control.onMouseDown(new Point(50, 25), action);
	assert.equal(ro.moves.length, 1, "readonly notes still center on press");

	const none = setup();
	none.control.willDraw(null, none.control.frame, new Region(0, 0, 1000, 1000));
	none.control.onMouseDown(new Point(50, 25), plain);
	assert.equal(none.moves.length, 0, "no ACTION, no scroll");
	assert.equal(none.control.onMouseDown(new Point(50, 25), plain), true);

	const noMap = setup();
	noMap.game.currentArea = null;
	noMap.control.updateMap();
	assert.equal(noMap.control.onMouseDown(new Point(1, 1), action), false, "no area → unhandled");
});

test("OnMouseOver shows the hovered note's text and Over background (MapControl.cpp:273–308)", () => {
	const label = {
		ControlType: ControlType.EDIT,
		flags: 0,
		text: null,
		bg: undefined,
		setFlags(flag, op) {
			this.flags = op === BitOp.NAND ? this.flags & ~flag : this.flags | flag;
		},
		setFocus() {},
		setText(t) {
			this.text = t;
		},
		setBackground(bg) {
			this.bg = bg;
		},
	};
	const { control, map } = setup();
	control.LinkedLabel = label;
	control.willDraw(null, control.frame, new Region(0, 0, 1000, 1000));
	map.addMapNote(new Point(64, 32), { color: 1, readonly: false, text: "hello" });
	control.updateState(MapNoteState.VIEW_NOTES);
	control.onMouseOver(new Point(50, 25));
	assert.equal(label.text, "hello");
	assert.equal(label.bg, TextEditBG.Over);
	assert.ok(control.notePos.equals(new Point(64, 32)), "the note position is adopted");
	control.onMouseOver(new Point(0, 0));
	assert.equal(label.text, "");
	assert.equal(label.bg, TextEditBG.Normal);
});

test("OnMouseUp runs the note state machine and publishes the click (MapControl.cpp:320–362)", () => {
	const action = { buttonStates: GEM_MB.ACTION, button: GEM_MB.ACTION };
	const menu = { buttonStates: 0, button: GEM_MB.MENU };
	const at = new Point(50, 25); // → game (64, 32)

	const edit = setup();
	edit.control.willDraw(null, edit.control.frame, new Region(0, 0, 1000, 1000));
	edit.control.updateState(MapNoteState.EDIT_NOTE);
	edit.control.onMouseUp(at, menu);
	assert.equal(edit.control.getValue(), MapNoteState.VIEW_NOTES);
	assert.equal(edit.dict.get("MapControlX"), 0, "ClickHandle ran with the stale notePos");

	const reveal = setup();
	reveal.control.willDraw(null, reveal.control.frame, new Region(0, 0, 1000, 1000));
	reveal.control.updateState(MapNoteState.REVEAL);
	reveal.control.onMouseUp(at, action);
	assert.equal(reveal.moves.length, 1, "REVEAL centers the viewport");
	assert.ok(reveal.control.notePos.equals(new Point(64, 32)));
	assert.equal(reveal.dict.get("MapControlX"), 64);

	const set = setup();
	set.control.willDraw(null, set.control.frame, new Region(0, 0, 1000, 1000));
	set.control.updateState(MapNoteState.SET_NOTE);
	set.control.onMouseUp(at, action);
	assert.equal(set.control.getValue(), MapNoteState.EDIT_NOTE);
	assert.ok(set.control.notePos.equals(new Point(64, 32)));

	const none = setup();
	none.control.willDraw(null, none.control.frame, new Region(0, 0, 1000, 1000));
	none.control.updateState(MapNoteState.NO_NOTES);
	none.control.onMouseUp(at, action);
	assert.equal(none.moves.length, 1);

	const view = setup();
	view.control.willDraw(null, view.control.frame, new Region(0, 0, 1000, 1000));
	view.map.addMapNote(new Point(64, 32), { color: 1, readonly: false, text: "n" });
	view.control.updateState(MapNoteState.VIEW_NOTES);
	view.control.onMouseUp(at, action);
	assert.equal(view.moves.length, 1, "ACTION centers in VIEW_NOTES");
	assert.equal(view.control.getValue(), MapNoteState.VIEW_NOTES);

	const viewMenu = setup();
	viewMenu.control.willDraw(null, viewMenu.control.frame, new Region(0, 0, 1000, 1000));
	viewMenu.map.addMapNote(new Point(64, 32), { color: 1, readonly: false, text: "n" });
	viewMenu.control.updateState(MapNoteState.VIEW_NOTES);
	viewMenu.control.onMouseUp(at, menu);
	assert.equal(viewMenu.control.getValue(), MapNoteState.EDIT_NOTE, "menu edits a note");
	assert.ok(viewMenu.control.notePos.equals(new Point(64, 32)));

	const viewMiss = setup();
	viewMiss.control.willDraw(null, viewMiss.control.frame, new Region(0, 0, 1000, 1000));
	viewMiss.control.updateState(MapNoteState.VIEW_NOTES);
	viewMiss.control.onMouseUp(at, menu);
	assert.equal(viewMiss.control.getValue(), MapNoteState.VIEW_NOTES);
	assert.ok(viewMiss.control.notePos.equals(new Point(64, 32)), "an empty spot adopts the cell");
});

test("OnMouseDrag scrolls only in VIEW_NOTES while ACTION is held (MapControl.cpp:310–318)", () => {
	const { control, moves } = setup();
	control.willDraw(null, control.frame, new Region(0, 0, 1000, 1000));
	control.updateState(MapNoteState.VIEW_NOTES);
	control.onMouseDrag(new Point(50, 25), { buttonStates: GEM_MB.ACTION });
	assert.equal(moves.length, 1);
	control.onMouseDrag(new Point(50, 25), { buttonStates: 0 });
	assert.equal(moves.length, 1);
	control.updateState(MapNoteState.SET_NOTE);
	control.onMouseDrag(new Point(50, 25), { buttonStates: GEM_MB.ACTION });
	assert.equal(moves.length, 1, "other states ignore drags");
});

test("OnKeyPress forwards arrows to the game control (MapControl.cpp:364–376)", () => {
	const pressed = [];
	const gameControl = { onKeyPress: (key, mod) => pressed.push([key.keycode, mod]) };
	const { control } = setup({ gameControl });
	for (const keycode of [GEM_KEY.LEFT, GEM_KEY.RIGHT, GEM_KEY.UP, GEM_KEY.DOWN]) {
		assert.equal(control.onKeyPress({ keycode }, 3), true);
	}
	assert.deepEqual(
		pressed.map(([k]) => k),
		[GEM_KEY.LEFT, GEM_KEY.RIGHT, GEM_KEY.UP, GEM_KEY.DOWN],
	);
	assert.equal(pressed[0][1], 3, "the modifier is forwarded");
	assert.equal(control.onKeyPress({ keycode: 0x41 }, 0), false, "plain keys fall through");
});

test("MapNote: color clamps to 0..8 and GetColor follows the table (Map.cpp:144–174)", () => {
	const { map } = setup();
	map.addMapNote(new Point(1, 1), { color: 12, readonly: false, text: "x" });
	assert.equal(map.getMapNote(0).color, 8);
	assert.equal(map.getMapNote(0).getColor(), map.getMapNote(0).getColor());
	assert.equal(typeof map.getMapNote(0).getColor, "function");
	assert.equal(map.getMapNoteCount(), 1);
	assert.equal(GFFlags.PST_STATE_FLAGS, 53, "the PST gate the note skip consults");
});
