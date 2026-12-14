// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/thieving.md, the "XP + tables" STRINGS.2DA bullet. The law:
// the game's `strings.2da` is addressed *positionally* by GemRB's `HCStrings`
// enum, so every thieving message a lock, trap or pocket hands to
// `DisplayConstantStringName` is that enum's index — offsets into the 2DA row
// order, not TLK strrefs of their own.
// Oracle: `includes/strrefs.h:21–215` (`enum class HCStrings`, `Scattered = 0`
// then implicit increments) and `DisplayMessage.cpp:45–75,113–121` (the lookup).
// Every number below was counted off the enum this turn, not read from the port;
// the names are the enum's own spelling (note `ContNotpickable`), which is the
// point — the page used to name members that do not exist.
import assert from "node:assert/strict";
import test from "node:test";
import { HCStrings } from "../../../packages/engine/src/includes/strrefs.js";

// strrefs.h, counted from `Scattered = 0`.
const THIEVING = {
	DoorLocked: 2,
	ContLocked: 4,
	DoorNotPickable: 67,
	ContNotpickable: 68,
	LockpickDone: 71,
	LockpickFailed: 72,
	PickpocketDone: 79,
	PickpocketNone: 80,
	PickpocketFail: 81,
	PickpocketEvil: 82,
	PickpocketArmor: 83,
	DisarmDone: 86,
	DisarmFail: 87,
	DoorBashDone: 88,
	DoorBashFail: 89,
	ContBashDone: 90,
	ContBashFail: 91,
	InventoryFull: 110,
	PickpocketInventoryFull: 185,
	TrapFound: 189,
};

test("the thieving HCStrings indices are the enum's own values (strrefs.h:21–215)", () => {
	assert.equal(Object.keys(THIEVING).length, 20);
	for (const [name, value] of Object.entries(THIEVING))
		assert.equal(HCStrings[name], value, `${name} must be ${value}`);
});

test("the names the page used to print are not members: a reader would get undefined", () => {
	// `HCStrings.BashDone` and friends were never in the enum; the real members are
	// `DoorBashDone`/`ContBashDone`, `PickpocketFail`, `DoorNotPickable`/`ContNotpickable`.
	for (const phantom of ["NotPickable", "None", "Fail", "BashDone", "ContNotPickable"])
		assert.equal(phantom in HCStrings, false, `${phantom} must not exist`);
});

test("the enum is one contiguous block: 201 entries, value == position, no duplicates", () => {
	const values = Object.values(HCStrings);
	assert.equal(HCStrings.Scattered, 0);
	assert.equal(values.length, 201);
	assert.equal(new Set(values).size, 201, "no member may repeat a value");
	assert.deepEqual(
		values.filter((v, i) => v !== i),
		[],
		"every member equals its index — inserting one shifts every later message",
	);
	assert.equal(values[values.length - 1], 200);
});

test("the two bash slots and the two pickpocket-fail slots are distinct members (:88–91, :81)", () => {
	// a transposed pair here sends the container's line to the door's string and back
	assert.equal(HCStrings.ContBashDone - HCStrings.DoorBashDone, 2);
	assert.equal(HCStrings.DoorBashFail, HCStrings.DoorBashDone + 1);
	assert.equal(HCStrings.ContBashFail, HCStrings.ContBashDone + 1);
	assert.deepEqual(
		[HCStrings.PickpocketNone, HCStrings.PickpocketFail, HCStrings.PickpocketEvil],
		[80, 81, 82],
	);
});
