// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/doors.md — the door state machine exercised on the real
// Door / DoorTrigger / TileMap classes: the BCS OpenDoor pass (no trigger, still
// auto-unlocks), the ARE boot pass (Ticks 0 keeps the lock), the trigger matrix, the
// tile-run selection, the integer-half position, HitTest and the INFO_DOOR link.
// Import Container FIRST: Door.js→Highlightable→GSUtils→EffectQueue→Actor→
// StatTriggerLinks→Container closes a cycle whose class-body order needs Highlightable
// initialized (boot.js resolves it via TileMap→Container first).
import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Container } from "../../../packages/engine/src/core/Scriptable/Container.js";
import {
	DOOR_HIDDEN,
	DOOR_LOCKED,
	DOOR_OPEN,
	Door,
	DoorTrigger,
} from "../../../packages/engine/src/core/Scriptable/Door.js";
import { INFO_DOOR, TRIGGER } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "../../../packages/engine/src/core/Searchmap.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";

// TileProps.h:33–40 — IMPASSABLE is 0, so a cell painted "impassable" keeps PASSABLE.
const PASSABLE = PATH_MAP_FLAGS.PASSABLE;
const CLOSED_PAINT = PASSABLE;
const OPEN_PAINT = PASSABLE | PATH_MAP_FLAGS.DOOR_OPAQUE | PATH_MAP_FLAGS.DOOR_IMPASSABLE;
const EF_TARGETMODE = 4096; // Interface.h:166
const tilesOf = (door) => door.overlay.tiles.map((tile) => tile.tileIndex);

/** Self-referential map stand-in: setMap() requires area.getCurrentArea() === area. */
function makeArea(cellFlags = PASSABLE) {
	const paints = [];
	const cells = new Map();
	const area = {
		paints,
		cells,
		jumped: [],
		stencilResets: 0,
		resetStencilViewport() {
			area.stencilResets++;
		},
		getCurrentArea() {
			return area;
		},
		tileMap: new TileMap(),
		jumpActors(jump) {
			area.jumped.push(jump);
		},
		getActorsInRect: () => [],
	};
	area.tileProps = {
		size: new Region(0, 0, 64, 64),
		querySearchMap: (p) => cells.get(`${p.x},${p.y}`) ?? cellFlags,
		paintSearchMap(p, value) {
			cells.set(`${p.x},${p.y}`, value);
			paints.push([p.x, p.y, value]);
		},
	};
	return area;
}

/** Door.cpp:52–55 — overlay = overlay 0's Tile { anim[2] }, tiles = the door's cells. */
function makeDoor({
	area = makeArea(),
	flags = 0,
	closedIndex = 0,
	ticks = 0,
	trapped = false,
} = {}) {
	const events = [];
	const door = new Door({
		setEventFlag: (flag) => events.push(flag),
		hasFeature: () => false, // BG2: neither REVERSE_DOOR nor RULES_3ED
		playSound: (ref) => events.push(["sound", ref]),
	});
	door.ID = "Door01";
	door.setScriptName("Door01");
	door.Flags = flags;
	door.closedIndex = closedIndex;
	door.Trapped = trapped;
	door.Ticks = ticks;
	door.overlay = { tiles: [{ tileIndex: closedIndex }, { tileIndex: closedIndex }] };
	door.setTiles([0, 1]);
	door.open_ib = [new Point(2, 0)];
	door.closed_ib = [new Point(1, 0)];
	door.setMap(area); // Scriptable.cpp:108–115
	// Scriptable.cpp:62 queues trigger_oncreation (0x36) in every ctor; the door's own
	// state triggers start from an empty queue here so each list below is exact.
	door.clearTriggers();
	door.events = events;
	return door;
}

test("the BCS OpenDoor pass queues no trigger and still auto-unlocks (Door.cpp:244–259)", () => {
	const door = makeDoor({ flags: DOOR_LOCKED, ticks: 5 });
	const area = door.getCurrentArea();
	door.setDoorOpen(true, false, 4242, false); // Actions.cpp:2583–2589
	assert.equal(door.triggers.length, 0, "addTrigger = false queues nothing (:245, :260)");
	assert.equal(door.isLocked(), false, "the auto-unlock is outside the addTrigger guard (:257)");
	assert.equal(door.Flags & DOOR_OPEN, DOOR_OPEN, "ToggleTiles sets DOOR_OPEN (:267, :123)");
	// closedIndex 0: the closed artwork is anim[0], so "open" points at anim[1] (:107)
	assert.deepEqual(tilesOf(door), [1, 1], ":103–124 one index for every door cell");
	const expected = [
		[1, 0, CLOSED_PAINT],
		[2, 0, OPEN_PAINT],
	];
	assert.deepEqual(area.paints, expected, ":86–91 open cells gain opaque|impassable");
	assert.deepEqual(door.events, [EF_TARGETMODE], ":271 forgets the door cursor");
	assert.equal(area.stencilResets, 1, ":39 the wall stencil is invalidated once per state change");
});

test("a booted door (Ticks 0) keeps its lock and queues the harmless trigger (Door.cpp:245–259)", () => {
	const door = makeDoor({ flags: DOOR_LOCKED, ticks: 0 });
	door.setDoorOpen(true, false, 0); // AREImporter.cpp:423–429 (addTrigger defaults true)
	assert.equal(door.isLocked(), true, "Ticks > 0 is required to unlock (:257)");
	assert.deepEqual(
		door.triggers.map((t) => [t.triggerID, t.param1]),
		[[TRIGGER.harmlessopened, 0]],
		":249 harmlessopened, param1 = the opener's global id",
	);
	door.update(); // the map tick: Map.cpp:573–576 → Scriptable::Update
	assert.equal(door.Ticks, 1, "Scriptable.cpp:161–185 ticks the door");
	door.setDoorOpen(false, false, 0);
	door.setDoorOpen(true, false, 0);
	assert.equal(door.isLocked(), false, "past the load, opening any door unlocks it (:257)");
});

test("the trigger id is chosen by state and Trapped, param1 carries the opener (Door.cpp:245–266)", () => {
	const table = [
		[true, false, TRIGGER.harmlessopened],
		[true, true, TRIGGER.opened],
		[false, false, TRIGGER.harmlessclosed],
		[false, true, TRIGGER.closed],
	];
	for (const [open, trapped, id] of table) {
		const door = makeDoor({ ticks: 0, trapped });
		door.setDoorOpen(open, false, 77);
		assert.deepEqual(
			door.triggers.map((t) => [t.triggerID, t.param1]),
			[[id, 77]],
			JSON.stringify({ open, trapped }),
		);
	}
	const silent = makeDoor({ ticks: 0 });
	silent.setDoorOpen(false, false, 5, false);
	assert.equal(silent.triggers.length, 0, "the close branch also honours addTrigger (:260)");
});

test("ToggleTiles picks the state's run and only State 1 sets DOOR_OPEN (Door.cpp:103–124)", () => {
	for (const closedIndex of [0, 1]) {
		const door = makeDoor({ closedIndex, flags: DOOR_OPEN });
		door.toggleTiles(0, false);
		assert.equal(door.overlay.tiles[0].tileIndex, closedIndex, ":111 State 0 → closedIndex");
		assert.equal(door.overlay.tiles[0].tileIndex, door.overlay.tiles[1].tileIndex);
		assert.equal(door.Flags & DOOR_OPEN, 0, ":123 flag follows the state");
		door.toggleTiles(1, false);
		assert.equal(tilesOf(door)[0], closedIndex ? 0 : 1, ":107 open run is !closedIndex");
		assert.equal(door.Flags & DOOR_OPEN, DOOR_OPEN);
	}
	// Map.cpp ChangeTileState passes State = 2: the open artwork shows, the flag does not move
	const quirk = makeDoor({ closedIndex: 0 });
	quirk.toggleTiles(2, false);
	assert.equal(quirk.overlay.tiles[0].tileIndex, 1, "any nonzero State takes the open branch");
	assert.equal(quirk.Flags & DOOR_OPEN, 0, ":123 State !== !REVERSE_DOOR → not open");
});

test("UpdateDoor centres on the state polygon with integer halves (Door.cpp:65–75)", () => {
	const door = makeDoor();
	door.doorTrigger = new DoorTrigger(
		{ BBox: new Region(100, 200, 37, 11) },
		[],
		{ BBox: new Region(7, 9, 37, 11) },
		[],
	);
	door.updateDoor();
	assert.deepEqual([door.Pos.x, door.Pos.y], [25, 14], ":72–73 closed: 7 + 37/2, 9 + 11/2");
	door.Flags = DOOR_OPEN;
	door.updateDoor();
	assert.deepEqual([door.Pos.x, door.Pos.y], [118, 205], ":67–73 the open polygon when open");
	// upstream writes Pos only inside `if (outline)` (:70–75)
	const bare = makeDoor();
	bare.doorTrigger = new DoorTrigger(null, [], null, []);
	bare.Pos = new Point(33, 44);
	bare.updateDoor();
	assert.deepEqual([bare.Pos.x, bare.Pos.y], [33, 44], "no state polygon → Pos survives");
});

test("HitTest: hidden doors never hit, and each state uses its own bbox (Door.cpp:172–188)", () => {
	const door = makeDoor({ flags: DOOR_OPEN });
	door.BBox = new Region(10, 10, 20, 10);
	door.ClosedBBox = new Region(0, 0, 4, 4);
	door.doorTrigger = new DoorTrigger(null, [], null, []);
	assert.equal(door.hitTest(new Point(10, 10)), true, "inclusive origin");
	assert.equal(door.hitTest(new Point(30, 15)), false, "half-open (Region.h:139)");
	assert.equal(door.hitTest(new Point(29, 19)), true, "last inside pixel");
	assert.equal(door.hitTest(new Point(2, 2)), false, "open state ignores ClosedBBox");
	door.Flags = 0;
	assert.equal(door.hitTest(new Point(2, 2)), true, "closed state uses ClosedBBox");
	assert.equal(door.hitTest(new Point(4, 4)), false, "half-open on both axes");
	door.Flags |= DOOR_HIDDEN;
	assert.equal(door.hitTest(new Point(2, 2)), false, ":173–175 DOOR_HIDDEN never picks");
});

test("the linked InfoPoint takes INFO_DOOR while closed, via the name lookup (Door.cpp:93–100)", () => {
	const area = makeArea();
	// ieVariable match: FixedSizeString<32, strnicmp> (ie_types.h:103) — case-insensitive
	const info = { Flags: 0, getScriptName: () => "Tran0701" };
	area.tileMap.infoPoints.push(info);
	const door = makeDoor({ area });
	door.LinkedInfo = "tran0701";
	door.updateDoor();
	assert.equal(info.Flags & INFO_DOOR, INFO_DOOR, "TileMap.cpp:307–315 finds it ignoring case");
	door.Flags = DOOR_OPEN;
	door.updateDoor();
	assert.equal(info.Flags & INFO_DOOR, 0, ":96–99 open clears the flag");
	door.LinkedInfo = "Tran0799"; // no such InfoPoint: nothing to toggle, no throw
	door.Flags = 0;
	door.updateDoor();
	assert.equal(info.Flags & INFO_DOOR, 0, "an unknown name leaves every InfoPoint alone");
});
