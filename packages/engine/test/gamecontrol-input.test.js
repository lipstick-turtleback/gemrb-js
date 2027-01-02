// GameControl's input path (draw-move milestone 5): OnMouseOver/UpdateCursor
// (GameControl.cpp:1305–1497), OnMouseDown/Drag/Up (:1523–1565, 2164–2350), WillDraw's
// selection highlight and scrolling (:406–463), OnKeyPress/Release (:704–809, 1153–1189),
// DispatchEvent (:687–701), OnMouseWheelScroll/ScaleViewport (:2454–2489) and
// ConvertPointFromScreen (:2916–2927), on a synthetic area.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ControllerButton, EventMgr, MouseMoveMask, mouseDown } from "../src/core/GUI/EventMgr.js";
import {
	GameControl,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	SK,
	TargetMode,
} from "../src/core/GUI/GameControl.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { DOOR_LOCKED, Door } from "../src/core/Scriptable/Door.js";
import { InfoPoint } from "../src/core/Scriptable/InfoPoint.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";

let nextID = 1;
/** A creature at `pos` with the EA `ea`; hit within 10 px of its position. */
function creature(pos, ea, extra = {}) {
	const id = nextID++;
	const stats = { [IE.IE_EA]: ea, ...(extra.stats ?? {}) };
	return {
		id,
		Pos: new Point(pos.x, pos.y),
		Type: 0,
		InParty: extra.InParty ?? 0,
		Over: false,
		Modified: stats,
		commands: [],
		getGlobalID: () => id,
		getStat: (s) => stats[s] ?? 0,
		getBase: (s) => stats[s] ?? 0,
		validTarget: () => true,
		setOver(v) {
			this.Over = v;
		},
		isOver(p) {
			return Math.abs(p.x - this.Pos.x) <= 10 && Math.abs(p.y - this.Pos.y) <= 10;
		},
		stop() {},
		setModal() {},
		commandActor(action) {
			this.commands.push(action);
		},
		getCurrentArea: () => extra.area,
	};
}

/** An area 1000×1000, all walkable, with the given actors and a door at x 400–420. */
function setup({ actors = [], door = null } = {}) {
	const game = {
		selected: [],
		pcs: [],
		getPartySize: () => game.pcs.length,
		findPC: (slot) => game.pcs.find((pc) => pc.InParty === slot) ?? null,
		getFirstSelectedPC: () => game.selected.find((a) => a.InParty) ?? null,
		onlyNPCsSelected: () => false,
		selectActor(actor, select) {
			if (!actor) {
				// Game::SelectActor(nullptr, select): everyone or no one
				game.selected.length = 0;
				if (select) game.selected.push(...game.pcs);
				return true;
			}
			if (select && !game.selected.includes(actor)) game.selected.push(actor);
			if (!select) game.selected.splice(game.selected.indexOf(actor), 1);
			return true;
		},
		getCurrentArea: () => area,
	};
	const area = {
		actors,
		getActorByGlobalID: (id) => actors.find((a) => a.getGlobalID() === id) ?? null,
		getActorAt: (p) => actors.find((a) => a.isOver(p)) ?? null,
		getActorsInRect: (rgn) => actors.filter((a) => rgn.pointInside(a.Pos)),
		isVisible: () => true,
		isExplored: () => true,
		getCursor: () => IE_CURSOR.IE_CURSOR_WALK,
		getBlocked: () => 1, // PASSABLE
		getSize: () => ({ w: 1000, h: 1000 }),
		tileMap: {
			getDoor: (p) => (door && p.x >= 400 && p.x <= 420 ? door : null),
			getDoors: () => (door ? [door] : []),
			getInfoPoint: () => null,
			getContainer: () => null,
		},
	};
	const generated = [];
	const events = [];
	const hotKeys = [];
	game.sendHotKey = (key) => hotKeys.push(key);
	const gc = new GameControl(new Region(0, 0, 200, 100), {
		game,
		getCurrentArea: () => area,
		generateAction: (text) => {
			const action = { text };
			generated.push(action);
			return action;
		},
		generateActionDirect: (text, target) => {
			const action = { text, target };
			generated.push(action);
			return action;
		},
		// formatio.2da row 0 shape: a wedge behind the leader
		getFormation: () => [new Point(0, 0), new Point(-25, 30), new Point(25, 30), new Point(0, 60)],
		setEventFlag: (f) => events.push(["flag", f]),
		togglePause: () => events.push(["pause"]),
	});
	gc.DialogueFlags = 0;
	gc.viewport = new Region(0, 0, 200, 100);
	gc.hotKeys = hotKeys;
	// GameControl.cpp:689,1700 — both event gates read `!window || window->IsDisabled() ||
	// (Flags() & IgnoreEvents)`; r1694e dropped the port's `services.ignoreEvents` stand-in for
	// a real `attachGameControl` (Interface.cpp:879), so a headless control needs a window.
	gc.window = { isDisabled: () => false };
	for (const a of actors) {
		a.getCurrentArea = () => area;
		a.isSelected = () => game.selected.includes(a);
	}
	return { gc, game, area, generated, events };
}

const move = (gc, x, y) => {
	gc.onGlobalMouseMove({ x, y, buttonStates: 0 });
	gc.onMouseOver({ x, y });
	gc.willDraw();
};
const click = (gc, x, y, mod = 0, button = GEM_MB.ACTION) => {
	gc.onMouseDown({ x, y, button, repeats: 1 }, mod);
	return gc.onMouseUp({ x, y, button, repeats: 1 }, mod);
};

test("OnMouseOver/UpdateCursor: the actor under the mouse picks the attack, talk or normal cursor", () => {
	const hostile = creature({ x: 50, y: 50 }, 255);
	const neutral = creature({ x: 100, y: 50 }, 128);
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc } = setup({ actors: [hostile, neutral, pc] });
	move(gc, 50, 50);
	assert.equal(gc.getLastActor(), hostile);
	assert.ok(hostile.Over, "SetLastActor sets the hover circle");
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_ATTACK);
	move(gc, 100, 50);
	assert.equal(hostile.Over, false, "the previous last actor is cleared");
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_TALK);
	move(gc, 150, 50);
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_NORMAL);
	move(gc, 20, 90);
	assert.equal(gc.getLastActor(), null);
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_WALK, "the map's own cursor");
});

test("one jump of the mouse onto a creature is enough to click it (HOVER-LAG-1)", () => {
	const neutral = creature({ x: 100, y: 50 }, 128);
	const { gc } = setup({ actors: [neutral] });
	move(gc, 20, 90);
	// the order of EventMgr: the window manager's OnMouseOver first, the global monitor after
	gc.onMouseOver({ pos: { x: 100, y: 50 }, x: 100, y: 50 });
	gc.onGlobalMouseMove({ pos: { x: 100, y: 50 }, buttonStates: 0 });
	gc.willDraw();
	assert.equal(gc.getLastActor(), neutral);
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_TALK);
});

test("a tap reaches what is under it without a motion before it (HOVER-TAP-1)", () => {
	const neutral = creature({ x: 100, y: 50 }, 128);
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc, game, generated } = setup({ actors: [neutral, pc] });
	game.pcs.push(pc);
	game.selected.push(pc);
	click(gc, 100, 50);
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_TALK);
	assert.ok(
		generated.some(({ target }) => target === neutral),
		"the party member goes to talk",
	);
	// and the ground tapped next is the ground, not the creature seen last
	generated.length = 0;
	click(gc, 20, 90);
	assert.equal(gc.getLastActor(), null);
	assert.ok(!generated.some(({ target }) => target === neutral));
	// a mouse: the motion, the press and the release all come before the next frame picks a cursor
	generated.length = 0;
	gc.lastCursor = IE_CURSOR.IE_CURSOR_BLOCKED;
	gc.onMouseOver({ pos: { x: 100, y: 50 }, x: 100, y: 50 });
	click(gc, 100, 50);
	assert.ok(generated.some(({ target }) => target === neutral));
});

test("a press sees who has come under a pointer that rests (HOVER-STILL-1)", () => {
	const neutral = creature({ x: 180, y: 90 }, 128);
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc, game, generated } = setup({ actors: [neutral, pc] });
	game.pcs.push(pc);
	game.selected.push(pc);
	move(gc, 100, 50);
	assert.equal(gc.getLastActor(), null, "nobody is there yet");
	neutral.Pos = new Point(100, 50); // walks there, or the view scrolls
	click(gc, 100, 50);
	assert.ok(generated.some(({ target }) => target === neutral));
});

test("a creature that walks on before the click leaves no talk mode behind (STICKY-MODE-1)", () => {
	const neutral = creature({ x: 100, y: 50 }, 128);
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc, game } = setup({ actors: [neutral, pc] });
	game.pcs.push(pc);
	game.selected.push(pc);
	move(gc, 100, 50);
	neutral.Pos = new Point(180, 90);
	click(gc, 100, 50);
	assert.equal(gc.targetMode, TargetMode.None);
	// a mode the player chose waits for its target
	gc.setTargetMode(TargetMode.Talk);
	click(gc, 100, 50);
	assert.equal(gc.targetMode, TargetMode.Talk);
});

test("UpdateCursor: a door under the mouse becomes overMe and gives its cursor", () => {
	const door = {
		Type: 4,
		Cursor: IE_CURSOR.IE_CURSOR_DOOR,
		Flags: DOOR_LOCKED,
		Highlight: false,
		visible: () => true,
		visibleTrap: () => false,
		getCursor: Door.prototype.getCursor,
	};
	const { gc } = setup({ door });
	gc.viewport = new Region(350, 0, 200, 100);
	move(gc, 60, 40); // game point 410,40
	assert.equal(gc.overMe, door);
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_DOOR);
	gc.services.cursorAt = (index) => index;
	assert.equal(gc.cursor(), IE_CURSOR.IE_CURSOR_DOOR);
	// the pressed frame (+1) comes from the LIVE EventMgr::MouseDown (GameControl.cpp:1296)
	const mgr = new EventMgr();
	mgr.services.windowManager = { dispatchEvent: () => false };
	assert.equal(mouseDown(), false);
	mgr.dispatchEvent({ ...EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 1, true), buttonStates: 1 });
	assert.equal(mouseDown(), true);
	assert.equal(gc.cursor(), IE_CURSOR.IE_CURSOR_DOOR + 1);
	mgr.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 1, false));
	assert.equal(mouseDown(), false);
	assert.equal(gc.cursor(), IE_CURSOR.IE_CURSOR_DOOR);
	gc.setTargetMode(TargetMode.Pick);
	gc.updateCursor();
	// Door::GetCursor: Pick + DOOR_LOCKED returns IE_CURSOR_LOCK (the door cursor),
	// not the container lock cursor LOCK2.
	assert.equal(gc.cursor(), IE_CURSOR.IE_CURSOR_LOCK);
	door.visibleTrap = () => true;
	gc.updateCursor();
	assert.equal(gc.cursor(), IE_CURSOR.IE_CURSOR_TRAP);
	gc.outlineDoors();
	assert.ok(door.Highlight);
	gc.setPointerOverWorld(false);
	assert.equal(gc.overMe, null);
	assert.equal(door.Highlight, false);
});

test("TALKHOVER-1: during a talk nothing on the map lights up under the pointer", () => {
	const { gc, area } = setup();
	const point = { Type: 2, getCursor: () => IE_CURSOR.IE_CURSOR_INFO, visibleTrap: () => false };
	area.tileMap.getInfoPoint = () => point;
	area.tileMap.getInfoPoints = () => [point];
	move(gc, 55, 40);
	assert.equal(gc.overMe, point);
	gc.inDialog = () => true;
	gc.updateCursor();
	gc.outlineInfoPoints();
	assert.equal(gc.overMe, null);
	assert.ok(!point.Highlight);
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_NORMAL);
});

test("a clickable trigger highlights on hover and a detected trap takes precedence", () => {
	const { gc, area } = setup();
	const point = {
		Type: 2,
		Cursor: IE_CURSOR.IE_CURSOR_INFO,
		getCursor: InfoPoint.prototype.getCursor,
		visibleTrap: () => false,
	};
	area.tileMap.getInfoPoint = () => point;
	area.tileMap.getInfoPoints = () => [point];
	move(gc, 55, 40);
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_INFO);
	gc.outlineInfoPoints();
	assert.ok(point.Highlight);
	gc.setTargetMode(TargetMode.Pick);
	gc.updateCursor();
	assert.ok(gc.isDisabledCursor());
	point.visibleTrap = () => true;
	gc.updateCursor();
	gc.outlineInfoPoints();
	assert.equal(gc.lastCursor, IE_CURSOR.IE_CURSOR_TRAP);
	assert.ok(point.Highlight);
	area.getCursor = () => IE_CURSOR.IE_CURSOR_INVALID;
	gc.updateCursor();
	assert.equal(gc.overMe, null, "an unexplored tile cannot hold on to a previous target");
});

test("REGIONLINE-1: a region with a text gets a line, a way out its color, and one that does nothing stays dark", () => {
	const { gc, area } = setup();
	const point = new InfoPoint();
	point.getCursor = () => IE_CURSOR.IE_CURSOR_INFO;
	area.tileMap.getInfoPoint = () => point;
	area.tileMap.getInfoPoints = () => [point];
	move(gc, 55, 40);
	gc.outlineInfoPoints();
	assert.ok(!point.Highlight, "no text, talk or script");
	point.overHead.setText("A large ice patch", false);
	gc.outlineInfoPoints();
	assert.deepEqual([point.Highlight, point.lineOnly], [true, true]);
	point.Type = 3;
	gc.outlineInfoPoints();
	assert.deepEqual([point.Highlight, point.lineOnly], [true, false]);
});

test("OnMouseUp on a hostile: the attack cursor enters attack mode and every selected PC attacks (PerformActionOn)", () => {
	const hostile = creature({ x: 50, y: 50 }, 255);
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc, game, generated } = setup({ actors: [hostile, pc] });
	game.pcs.push(pc);
	game.selected.push(pc);
	move(gc, 50, 50);
	click(gc, 50, 50);
	assert.equal(generated.at(-1).text, "NIDSpecial3()");
	assert.equal(generated.at(-1).target, hostile);
	assert.equal(pc.commands.at(-1), generated.at(-1));
	assert.equal(gc.getTargetMode(), TargetMode.None, "PerformActionOn resets the target mode");
});

test("OnMouseUp on a neutral talks through the talk initiator (NIDSpecial1)", () => {
	const npc = creature({ x: 100, y: 50 }, 128);
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc, game, generated } = setup({ actors: [npc, pc] });
	game.pcs.push(pc);
	game.selected.push(pc);
	move(gc, 100, 50);
	click(gc, 100, 50);
	assert.equal(generated.at(-1).text, "NIDSpecial1()");
	assert.equal(generated.at(-1).target, npc);
});

test("OnMouseUp on open ground walks the selection there (CommandSelectedMovement)", () => {
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc, game, generated } = setup({ actors: [pc] });
	game.pcs.push(pc);
	game.selected.push(pc);
	gc.viewport = new Region(100, 200, 200, 100);
	move(gc, 20, 30);
	click(gc, 20, 30);
	assert.equal(generated.at(-1).text, "MoveToPoint([120.230])");
	assert.deepEqual([pc.Destination.x, pc.Destination.y], [120, 230]);
});

test("mouse, touch and controller use the same screen point in an offset game window", (t) => {
	const priorTouchInput = EventMgr.TouchInputEnabled;
	EventMgr.TouchInputEnabled = true;
	t.after(() => {
		EventMgr.TouchInputEnabled = priorTouchInput;
	});
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc, game, generated } = setup({ actors: [pc] });
	game.pcs.push(pc);
	game.selected.push(pc);
	gc.viewport = new Region(100, 200, 200, 100);
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 1000 });
	manager.gameWin.setFrame(new Region(100, 40, 200, 100));
	manager.gameWin.setVisible(true);
	manager.gameWin.addSubview(gc);
	events.registerEventMonitor((event) => gc.onGlobalMouseMove(event), MouseMoveMask);

	const point = new Point(120, 70);
	events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
	gc.willDraw();
	events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
	events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));

	for (const down of [true, false]) {
		const touch = EventMgr.createTouchEvent([{ x: point.x, y: point.y, id: 1 }], 1, down);
		touch.mod = GEM_MOD.SHIFT;
		events.dispatchEvent(touch);
	}

	events.dispatchEvent(EventMgr.createControllerButtonEvent(ControllerButton.A, true));
	events.dispatchEvent(EventMgr.createControllerButtonEvent(ControllerButton.A, false));
	assert.deepEqual(
		generated.map((action) => action.text),
		["MoveToPoint([120.230])", "AddWayPoint([120.230])", "MoveToPoint([120.230])"],
	);
});

test("edge scrolling uses unscaled view coordinates while movement keeps the zoom transform", () => {
	const { gc } = setup();
	const manager = new WindowManager();
	manager.gameWin.setFrame(new Region(100, 40, 200, 100));
	manager.gameWin.addSubview(gc);
	gc.services.getMouseScrollSpeed = () => 20;
	gc.services.edgeScrollOffset = 5;
	gc.setScalePercent(50, true);

	const point = new Point(102, 90);
	assert.equal(gc.onGlobalMouseMove({ pos: point }), true);
	assert.deepEqual(gc.vpVector, new Point(-10, 0), "the pointer is near the actual left edge");
	assert.deepEqual(gc.screenMousePos, point, "world targeting still takes the screen point");
	assert.deepEqual(gc.convertPointFromScreen(point), new Point(51, 45));
});

test("a group move spreads the selection over integer formation points (GetFormationPoint, :137–229)", () => {
	const pcs = [1, 2, 3].map((slot) => creature({ x: 40 * slot, y: 50 }, 2, { InParty: slot }));
	const { gc, game, generated } = setup({ actors: pcs });
	game.pcs.push(...pcs);
	game.selected.push(...pcs);
	gc.viewport = new Region(300, 300, 200, 100);
	move(gc, 50, 50);
	click(gc, 50, 50);
	const moves = generated.filter((a) => a.text.startsWith("MoveToPoint"));
	assert.equal(moves.length, 3);
	for (const m of moves) assert.match(m.text, /^MoveToPoint\(\[-?\d+\.-?\d+\]\)$/);
	const dests = pcs.map((a) => `${a.Destination.x},${a.Destination.y}`);
	assert.equal(new Set(dests).size, 3, "every member gets its own spot");
	assert.ok(dests.includes("350,350"), "the leader goes to the clicked point");
});

test("OnMouseUp on a blocked point does nothing", () => {
	const pc = creature({ x: 150, y: 50 }, 2, { InParty: 1 });
	const { gc, game, area, generated } = setup({ actors: [pc] });
	game.pcs.push(pc);
	game.selected.push(pc);
	area.getCursor = () => IE_CURSOR.IE_CURSOR_BLOCKED;
	move(gc, 20, 30);
	assert.equal(click(gc, 20, 30), false);
	assert.equal(generated.length, 0);
});

test("a click on a party member selects it; shift adds to the selection (MakeSelection)", () => {
	const a = creature({ x: 50, y: 50 }, 2, { InParty: 1 });
	const b = creature({ x: 100, y: 50 }, 2, { InParty: 2 });
	const { gc, game } = setup({ actors: [a, b] });
	game.pcs.push(a, b);
	game.selected.push(a);
	move(gc, 100, 50);
	click(gc, 100, 50);
	assert.deepEqual(game.selected, [b]);
	move(gc, 50, 50);
	click(gc, 50, 50, GEM_MOD.SHIFT);
	assert.deepEqual(game.selected, [b, a]);
});

test("a left drag draws the selection rect; WillDraw highlights and the release selects the actors inside", () => {
	const a = creature({ x: 50, y: 50 }, 2, { InParty: 1 });
	const b = creature({ x: 90, y: 60 }, 2, { InParty: 2 });
	const far = creature({ x: 180, y: 90 }, 2, { InParty: 3 });
	const enemy = creature({ x: 70, y: 55 }, 255);
	const { gc, game } = setup({ actors: [a, b, far, enemy] });
	game.pcs.push(a, b, far);
	game.selected.push(far);
	move(gc, 30, 30);
	gc.onMouseDown({ x: 30, y: 30, button: GEM_MB.ACTION, repeats: 1 }, 0);
	gc.onGlobalMouseMove({ x: 120, y: 80, buttonStates: GEM_MB.ACTION });
	gc.onMouseDrag({ x: 120, y: 80, buttonStates: GEM_MB.ACTION });
	assert.equal(gc.isSelectionRect, true);
	gc.willDraw();
	assert.deepEqual(gc.highlighted, [a, b], "enemies are not highlighted (GA_NO_ENEMY)");
	assert.ok(a.Over && b.Over);
	gc.onMouseUp({ x: 120, y: 80, button: GEM_MB.ACTION, repeats: 1 }, 0);
	assert.deepEqual(game.selected, [a, b]);
	assert.equal(gc.isSelectionRect, false, "ClearMouseState");
});

test("a middle drag pans the viewport; a middle click without moving resets the zoom", () => {
	const { gc } = setup();
	gc.viewport = new Region(300, 300, 200, 100);
	gc.onGlobalMouseMove({ x: 50, y: 50, buttonStates: 0 });
	gc.onMouseDrag({ x: 40, y: 45, buttonStates: GEM_MB.MIDDLE, deltaX: -10, deltaY: -5 });
	assert.deepEqual([gc.viewport.x, gc.viewport.y], [290, 295]);
	gc.zoomLevel = 20;
	gc.onMouseUp({ x: 50, y: 50, button: GEM_MB.MIDDLE, repeats: 1 }, 0);
	assert.equal(gc.getScalePercent(), 100);
});

test("OnGlobalMouseMove takes the position from the engine Event (pos) or the host MouseEvent (x/y)", () => {
	const { gc } = setup();
	gc.services.getMouseScrollSpeed = () => 10;
	gc.services.edgeScrollOffset = 10; // core->config.EdgeScrollOffset
	// EventMgr tap shape (EventMgr.js): the Event's position lives in `pos`.
	gc.onGlobalMouseMove({ type: 0, pos: { x: 100, y: 50 }, buttonStates: 0 });
	assert.deepEqual([gc.screenMousePos.x, gc.screenMousePos.y], [100, 50]);
	assert.deepEqual([gc.gameMousePos().x, gc.gameMousePos().y], [100, 50]);
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [0, 0], "inside the edge band");
	// Host-direct shape (no HUD): the MouseEvent itself carries x/y.
	gc.onGlobalMouseMove({ x: 1000, y: 1000, buttonStates: 0 });
	assert.deepEqual([gc.screenMousePos.x, gc.screenMousePos.y], [1000, 1000]);
	assert.ok(gc.vpVector.x > 0 && gc.vpVector.y > 0, "outside the frame scrolls toward the cursor");
	gc.onGlobalMouseMove({ type: 0, pos: { x: 0, y: 0 }, buttonStates: 0 });
	assert.deepEqual(
		[gc.screenMousePos.x, gc.screenMousePos.y],
		[0, 0],
		"engine events are not pinned to the origin",
	);
	assert.ok(gc.vpVector.x < 0 && gc.vpVector.y < 0);
});

test("MoveViewportTo clamps to the map: 64 px of overscroll sideways, none above (GameControl.cpp:1760–1828)", () => {
	const { gc } = setup();
	assert.equal(gc.moveViewportTo(new Point(-500, -500), false), false);
	assert.deepEqual([gc.viewport.x, gc.viewport.y], [-64, 0]);
	gc.moveViewportTo(new Point(5000, 5000), false);
	assert.deepEqual([gc.viewport.x, gc.viewport.y], [1000 - 200 + 64, 1000 - 100 + 50]);
	gc.moveViewportTo(new Point(500, 500), true);
	assert.deepEqual([gc.viewport.x, gc.viewport.y], [400, 450], "centred");
	gc.moveViewportTo(new Point(310.5, 320.75), false);
	assert.deepEqual([gc.viewport.x, gc.viewport.y], [310, 320], "whole pixels only (HALFPIXEL-1)");
});

test("the arrow keys scroll by the keyboard speed while held; the newest of two opposites wins", () => {
	const { gc } = setup();
	gc.viewport = new Region(300, 300, 200, 100);
	const key = (keycode) => ({ keycode, character: "" });
	gc.onKeyPress(key(GEM_KEY.RIGHT), 0);
	assert.equal(gc.scrollKeysActive, SK.RIGHT);
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [64, 0]);
	gc.willDraw();
	assert.equal(gc.viewport.x, 364, "WillDraw moves the viewport by the vector");
	gc.onKeyPress(key(GEM_KEY.LEFT), 0);
	assert.equal(gc.scrollKeysActive, SK.LEFT, "the opposite key overrides");
	gc.onKeyRelease(key(GEM_KEY.LEFT), 0);
	assert.equal(gc.scrollKeysActive, SK.RIGHT, "the still-held key takes over again");
	gc.onKeyRelease(key(GEM_KEY.RIGHT), 0);
	assert.deepEqual([gc.vpVector.x, gc.vpVector.y], [0, 0]);
});

test("OnKeyPress: space toggles the pause, 0 selects the first half of the party, = selects everyone (GameControl.cpp:704–816)", () => {
	const pcs = [1, 2, 3, 4].map((slot) => creature({ x: 40 * slot, y: 50 }, 2, { InParty: slot }));
	const { gc, game, events } = setup({ actors: pcs });
	game.pcs.push(...pcs);
	gc.onKeyPress({ keycode: 0x20, character: " " }, 0);
	assert.deepEqual(events.at(-1), ["pause"]);
	gc.onKeyPress({ keycode: 0x30, character: "0" }, 0);
	assert.deepEqual(
		game.selected.map((a) => a.InParty).toSorted(),
		[1, 2],
		"party size / 2 + 1 slots counted down; slot 0 matches nobody",
	);
	gc.onKeyPress({ keycode: 0x3d, character: "=" }, 0);
	assert.equal(game.selected.length, 4, "SelectActor(-1): Game::SelectActor(nullptr, true)");
});

test("DispatchEvent: ESCAPE raises EF_RESETTARGET; TAB shows the head names", () => {
	const { gc, events } = setup();
	let names = null;
	gc.services.displayHeadHPNames = (show) => (names = show);
	assert.equal(gc.dispatchEvent({ keycode: GEM_KEY.ESCAPE }), false);
	assert.deepEqual(events.at(-1), ["flag", 2048]);
	assert.equal(gc.dispatchEvent({ keycode: GEM_KEY.TAB }), true);
	assert.equal(names, true);
	gc.onKeyRelease({ keycode: GEM_KEY.TAB }, 0);
	assert.equal(names, false);
});

test("WHEELZOOM-1: the wheel stays between 100% and 200% magnification (GameControl.cpp:2487–2522)", () => {
	const { gc } = setup();
	gc.viewport = new Region(100, 100, 200, 100);
	const wheel = (y) => gc.onMouseWheelScroll({ x: 0, y });
	assert.equal(wheel(-1), true);
	assert.equal(gc.getScalePercent(), 100);
	wheel(1);
	assert.equal(gc.getScalePercent(), 95);
	assert.deepEqual(
		[gc.viewport.x, gc.viewport.y, gc.viewport.w, gc.viewport.h],
		[105, 102, 190, 95],
	);
	assert.equal(gc.convertPointFromScreen({ x: 100, y: 40 }).x, 95);
	for (let i = 0; i < 12; i++) wheel(1);
	assert.equal(gc.getScalePercent(), 50);
	assert.equal(gc.convertPointFromScreen({ x: 100, y: 40 }).x, 50);
	wheel(-1);
	assert.equal(gc.getScalePercent(), 55);
	for (let i = 0; i < 12; i++) wheel(-1);
	assert.equal(gc.getScalePercent(), 100);
});

test("WHEELZOOM-1: only vertical wheel zoom limits a restored scale", () => {
	const { gc } = setup();
	for (const [scale, limit] of [
		[25, 50],
		[160, 100],
	]) {
		gc.setScalePercent(scale, true);
		gc.onMouseWheelScroll({ x: 1, y: 0 });
		assert.equal(gc.getScalePercent(), scale);
		gc.onMouseWheelScroll({ x: 0, y: 1 });
		assert.equal(gc.getScalePercent(), limit);
	}
	gc.services.getDictionary = () => 1;
	let pan;
	gc.scroll = (point) => {
		pan = point;
	};
	gc.onMouseWheelScroll({ x: 2, y: 1 });
	assert.deepEqual(pan, new Point(2, -1));
	assert.equal(gc.getScalePercent(), 100);
});

test("setFrameSize sizes the viewport to the frame at the zoom, keeping its centre", () => {
	const { gc } = setup();
	gc.viewport = new Region(100, 100, 200, 100); // centre 200,150
	gc.setFrameSize(400, 300);
	assert.deepEqual([gc.viewport.x, gc.viewport.y, gc.viewport.w, gc.viewport.h], [0, 0, 400, 300]);
});

test("right click: TryDefaultTalk on press, and the release cancels a target mode (GameControl.cpp:2211–2298)", () => {
	const npc = creature({ x: 100, y: 50 }, 128);
	let sound = 0;
	npc.playSelectionSound = () => sound++;
	const { gc } = setup({ actors: [npc] });
	let reset = 0;
	gc.services.resetActionBar = () => reset++;
	move(gc, 100, 50);
	gc.setTargetMode(TargetMode.Attack);
	click(gc, 100, 50, 0, GEM_MB.MENU);
	assert.equal(sound, 1);
	assert.equal(gc.getTargetMode(), TargetMode.None);
	assert.equal(reset, 1);
});

test("KEYS-FOCUS-1: an unbound key sends its uppercased character code to SendHotKey", () => {
	// GameControl.cpp:719 — `game->SendHotKey(towupper(Key.character))`, and Game.cpp:529–536
	// queues `TriggerEntry(trigger_hotkey, (ieDword) key)`, i.e. a number. The port sent
	// `String(character).toUpperCase()` ("97"), so every `HotKey(O:x)` trigger compared a string
	// against an unsigned int and never fired (found-issues KEYS-FOCUS-1).
	const { gc } = setup();
	gc.services.resolveKey = () => false; // not a keymap.ini hotkey: falls through to SendHotKey
	// `KeyboardEvent::character` is a `KeyboardKey` (unsigned short, EventMgr.h:90,118): the
	// engine's event factory already holds a number.
	gc.onKeyPress({ keycode: 0x0061, character: 0x61 }, 0);
	gc.onKeyPress({ keycode: 0x0041, character: 0x41 }, 0);
	assert.deepEqual(gc.hotKeys, [0x41, 0x41], "towupper('a') === 'A' === 65");
	gc.onKeyPress({ keycode: 0x002c, character: 0x2c }, 0); // "," — not a special key
	assert.equal(gc.hotKeys.at(-1), 0x2c, "a non-letter passes through unchanged");
});

test("EDGE-SCROLL-1: the view stops at once when the pointer leaves the window, keys keep scrolling", () => {
	const { gc } = setup();
	gc.services.getMouseScrollSpeed = () => 10;
	const moves = [];
	gc.moveViewportTo = (p) => {
		moves.push([p.x, p.y]);
		return true;
	};
	gc.onGlobalMouseMove({ x: 0, y: 50, buttonStates: 0 });
	gc.willDraw();
	assert.deepEqual(moves.splice(0), [[-10, 0]], "held at the left edge");
	gc.setPointerOverWorld(false);
	gc.onGlobalMouseMove({ x: -40, y: 50, buttonStates: 0 }); // the crossing point is reported last
	gc.willDraw();
	assert.deepEqual(moves, []);
	gc.scrollKeysActive = 1;
	gc.isReceivingEvents = () => true;
	gc.vpVector = new Point(-7, 0);
	gc.willDraw();
	assert.deepEqual(moves, [[-7, 0]]);
});

test("EDGESPEED-3: the edges scroll by the clock, whatever the frame rate, and without a ramp", () => {
	for (const fps of [20, 48, 60, 144]) {
		const { gc } = setup();
		let now = 0;
		let x = 0;
		const cursors = [];
		gc.services.getMilliseconds = () => now;
		gc.services.getMouseScrollSpeed = () => 2; // less than a pixel a frame at 144
		gc.services.getScrollFrameMs = () => 1000 / 60;
		gc.services.setScrollCursor = (orient) => cursors.push(orient);
		gc.moveViewportTo = (p) => {
			x = p.x - gc.viewport.x + x;
			return true;
		};
		gc.onGlobalMouseMove({ x: 0, y: 50, buttonStates: 0 });
		gc.willDraw();
		x = 0;
		for (let frame = 1; frame <= fps; frame++) {
			now = (frame * 1000) / fps;
			gc.willDraw();
		}
		assert.ok(Math.abs(x + 120) <= 1, `${fps} frames: 2 pixels, 60 times a second, not ${-x}`);
		assert.ok(!cursors.includes(null), `${fps} frames: the scroll cursor stays`);
		gc.setPointerOverWorld(false);
		gc.willDraw();
		assert.equal(cursors.at(-1), null);
	}
});
