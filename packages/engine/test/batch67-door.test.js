// Batch 67 — Door state/lock/secret mechanics (round 532).
// Pins IsOpen/SetDoorOpen/SetDoorLocked/Visible/TryDetectSecret/Try*Lock/
// CanDetectTrap (Door.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	DOOR_BROKEN,
	DOOR_DETECTABLE,
	DOOR_FOUND,
	DOOR_HIDDEN,
	DOOR_LOCKED,
	DOOR_OPEN,
	DOOR_SECRET,
	Door,
} from "../src/index.js";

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
