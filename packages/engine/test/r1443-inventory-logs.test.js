// r1443 — rule-12 + verbatim fidelity in Inventory.js: equipItem's bad-item ERROR is
// upstream's exact text "Invalid item Equipped: {} Slot: {}" (Inventory.cpp:940, was
// rephrased lowercase); cacheWeaponInfo's missing-weapon WARNING now carries upstream's
// owner "Actor" and text "Missing or invalid weapon item: {}!" (Inventory.cpp:1439,
// was an ERROR owned "Inventory"); addSlotItemRes's no-area ERROR keeps upstream's
// "argh, " (Inventory.cpp:1650).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Inventory } from "../src/core/Inventory.js";

function capture(fn) {
	const lines = [];
	toggleLogging(false, true); // clear writers from earlier tests
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
}

test("r1443 equipItem logs upstream 'Invalid item Equipped: {} Slot: {}' (Inventory.cpp:940)", () => {
	const inv = new Inventory({
		querySlotEffects: () => 1,
		getItem: () => null,
	});
	inv.Owner = { Pos: { x: 0, y: 0 } };
	inv.Slots[3] = { ItemResRef: "MISSING1", Flags: 0 };
	const { lines, result } = capture(() => inv.equipItem(3));
	assert.equal(result, false);
	assert.deepEqual(lines, ["ERROR [Inventory] Invalid item Equipped: MISSING1 Slot: 3"]);
});

test("r1443 cacheWeaponInfo logs 'Missing or invalid weapon item: {}!' as Actor WARNING (Inventory.cpp:1439)", () => {
	const owner = {
		weaponInfo: [{ slot: 0, extHeader: null, item: null, wflags: 0 }, {}],
		isDualWielding: () => false,
	};
	const inv = new Inventory({
		querySlotEffects: () => 0,
		getItem: () => null,
	});
	inv.Owner = owner;
	inv.getEquippedSlot = () => 3;
	inv.getUsedWeapon = () => ({ item: { ItemResRef: "BOW99" }, slot: 3 });
	const { lines } = capture(() => inv.cacheWeaponInfo(false));
	assert.deepEqual(lines, ["WARNING [Actor] Missing or invalid weapon item: BOW99!"]);
});

test("r1443 addSlotItemRes without area logs upstream 'argh, ...' text (Inventory.cpp:1650)", () => {
	const inv = new Inventory({
		game: { getCurrentArea: () => null },
	});
	inv.Owner = { Pos: { x: 0, y: 0 } };
	// force addSlotItem to fail so the no-area branch runs
	inv.addSlotItem = () => 0; // ASI.FAILED
	const { lines } = capture(() => inv.addSlotItemRes("GEM01", 3, 1, 0, 0, 0));
	assert.ok(
		lines.some((l) =>
			l.includes("AddSlotItemRes: argh, no area and the inventory is full, bailing out!"),
		),
		JSON.stringify(lines),
	);
});
