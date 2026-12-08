// SPDX-License-Identifier: GPL-2.0-or-later
// Batch 67 — Door state/lock/secret mechanics (round 532).
// Pins IsOpen/SetDoorOpen/SetDoorLocked/Visible/TryDetectSecret/Try*Lock/
// CanDetectTrap (Door.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";
import {
	AreaMap,
	DOOR_BROKEN,
	DOOR_DETECTABLE,
	DOOR_FOUND,
	DOOR_HIDDEN,
	DOOR_LOCKED,
	DOOR_OPEN,
	DOOR_SECRET,
	Door,
	EventFlags,
	Point,
	TileMap,
	TRIGGER,
} from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

function mkActor(over = {}) {
	return {
		getStat: () => 50,
		getAbilityBonus: () => 0,
		getGlobalID: () => 7,
		faceTarget: () => {},
		luckyRoll: (_d, size, add) => size + add,
		getXPLevel: () => 1,
		InParty: 0,
		inventory: { countItems: () => 0, removeItem: () => {} },
		...over,
	};
}

test("Door IsOpen/SetDoorOpen (Door.cpp)", () => {
	const d = new Door();
	assert.equal(d.isOpen(), 0);
	d.setDoorOpen(true, false, 0, false);
	assert.equal(d.isOpen(), 1);
	assert.ok(d.Flags & DOOR_OPEN);
	d.setDoorOpen(false, false, 0, false);
	assert.equal(d.isOpen(), 0);
});

test("door state updates search cells and preserves locked state during area import", () => {
	const map = new AreaMap("ARTEST", new TileMap(), {
		tileProps: makeTileProps({ width: 3, height: 1, flags: new Uint8Array([1, 1, 1]) }),
	});
	const events = [];
	// Upstream SetDoorOpen ends with core->SetEventFlag(EF_TARGETMODE) (Door.cpp:271);
	// SetDoorLocked emits no flag (Door.cpp:143–161).
	const d = new Door({ setEventFlag: (flag) => events.push(flag) });
	d.setMap(map);
	d.Flags = DOOR_LOCKED;
	d.closed_ib = [new Point(0, 0)];
	d.open_ib = [new Point(1, 0)];
	d.setDoorOpen(false, false, 0);
	assert.deepEqual(events, [EventFlags.TARGETMODE], "one target-mode flag per open/close");
	assert.equal(d.isLocked(), true);
	assert.equal(
		map.tileProps.querySearchMap(new Point(0, 0)),
		1 | PATH_MAP_FLAGS.DOOR_IMPASSABLE | PATH_MAP_FLAGS.DOOR_OPAQUE,
	);
	assert.equal(map.tileProps.querySearchMap(new Point(1, 0)), 1);
	assert.equal(d.triggers.at(-1).triggerID, TRIGGER.harmlessclosed);
	d.Ticks = 1;
	d.setDoorOpen(true, false, 7);
	assert.equal(d.isLocked(), false);
	assert.equal(map.tileProps.querySearchMap(new Point(0, 0)), 1);
	assert.equal(
		map.tileProps.querySearchMap(new Point(1, 0)),
		1 | PATH_MAP_FLAGS.DOOR_IMPASSABLE | PATH_MAP_FLAGS.DOOR_OPAQUE,
	);
	assert.equal(d.triggers.at(-1).triggerID, TRIGGER.harmlessopened);
	assert.deepEqual(
		events,
		[EventFlags.TARGETMODE, EventFlags.TARGETMODE],
		"open and close each set EF_TARGETMODE (Door.cpp:271)",
	);
	d.setDoorOpen(true, false, 7);
	d.setDoorLocked(false);
	assert.equal(events.length, 3, "unlock emits no event flag (Door.cpp:143–161)");
});

test("Door SetDoorLocked (Door.cpp)", () => {
	const d = new Door();
	d.setDoorLocked(true);
	assert.ok(d.Flags & DOOR_LOCKED);
	d.setDoorLocked(false);
	assert.equal(d.Flags & DOOR_LOCKED, 0);
});

test("Door Visible secret/found/hidden (Door.cpp)", () => {
	const d = new Door();
	assert.equal(d.visible(), true);
	d.Flags = DOOR_SECRET;
	assert.equal(d.visible(), false);
	d.Flags |= DOOR_FOUND;
	assert.equal(d.visible(), true);
	d.Flags |= DOOR_HIDDEN;
	assert.equal(d.visible(), false);
});

test("Door TryDetectSecret (Door.cpp)", () => {
	const d = new Door();
	d.Flags = DOOR_SECRET;
	d.DiscoveryDiff = 30;
	d.tryDetectSecret(50, 7);
	assert.ok(d.Flags & DOOR_FOUND);
});

test("Door TryPickLock unlocks (Door.cpp)", () => {
	const d = new Door();
	d.LockDifficulty = 30;
	d.setDoorLocked(true);
	d.tryPickLock(mkActor());
	assert.equal(d.Flags & DOOR_LOCKED, 0);
});

test("Door TryBashLock marks broken (Door.cpp)", () => {
	const d = new Door();
	d.LockDifficulty = 5;
	d.setDoorLocked(true);
	d.tryBashLock(mkActor());
	assert.ok(d.Flags & DOOR_BROKEN);
	assert.equal(d.Flags & DOOR_LOCKED, 0);
});

test("Door CanDetectTrap (Door.cpp)", () => {
	const d = new Door();
	d.Trapped = 1;
	d.Flags = DOOR_DETECTABLE;
	assert.equal(d.canDetectTrap(), true);
	d.Flags = 0;
	assert.equal(d.canDetectTrap(), false);
});
