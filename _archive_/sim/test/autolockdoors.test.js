// Pass-1 recheck follow-up (round 273): Map::AutoLockDoors (Map.cpp:253 →
// TileMap.cpp:113). On a rest time-skip, randomly close doors — but only with
// RANDOM_BANTER_DIALOGS (BG1; BG2 has it off, gemrb.ini:144, so a no-op on the demo).
// Each door that can auto-close (not DOOR_CANTCLOSE|DOOR_LOCKED, Door.h:110) has a 50%
// chance (Roll(1,2,-1)) of being closed. Wired into advanceTime's >= 1h limb.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap, DOOR_CANTCLOSE, DOOR_LOCKED, DOOR_OPEN, Door, Game } from "@grb/sim";

const makeDoor = (flags) => new Door({ flags, shortName: "DOOR", longName: "TestDoor" });
const setup = (randomBanterDialogs, rng = () => 0.9) => {
	const game = new Game({ rng });
	game.randomBanterDialogs = randomBanterDialogs;
	const map = new AreaMap({ id: "TEST" });
	game.addMap(map);
	return { game, map };
};

test("autoLockDoors is a no-op on BG2 (RANDOM_BANTER_DIALOGS off)", () => {
	const { game, map } = setup(false);
	const door = makeDoor(DOOR_OPEN);
	map.doors.push(door);
	map.autoLockDoors(game);
	assert.ok(door.isDoorOpen(), "feature off → door stays open");
});

test("autoLockDoors closes an open door when the feature is on (BG1)", () => {
	const { game, map } = setup(true, () => 0.9); // roll >= 0.5 → close
	const door = makeDoor(DOOR_OPEN);
	map.doors.push(door);
	map.autoLockDoors(game);
	assert.ok(!door.isDoorOpen(), "door closed");
});

test("autoLockDoors skips locked and cant-close doors", () => {
	const { game, map } = setup(true, () => 0.9);
	const locked = makeDoor(DOOR_OPEN | DOOR_LOCKED);
	const cantclose = makeDoor(DOOR_OPEN | DOOR_CANTCLOSE);
	map.doors.push(locked, cantclose);
	map.autoLockDoors(game);
	assert.ok(locked.isDoorOpen(), "locked door not auto-closed");
	assert.ok(cantclose.isDoorOpen(), "cant-close door not auto-closed");
});

test("the 50% roll can leave a door open", () => {
	const { game, map } = setup(true, () => 0.1); // roll < 0.5 → skip
	const door = makeDoor(DOOR_OPEN);
	map.doors.push(door);
	map.autoLockDoors(game);
	assert.ok(door.isDoorOpen(), "roll skipped → door stays open");
});

test("advanceTime >= 1h invokes autoLockDoors (no-op on BG2)", () => {
	const { game, map } = setup(false);
	const door = makeDoor(DOOR_OPEN);
	map.doors.push(door);
	game.advanceTime(game.time.hourSize);
	assert.ok(door.isDoorOpen(), "BG2 rest skip leaves doors open");
});
