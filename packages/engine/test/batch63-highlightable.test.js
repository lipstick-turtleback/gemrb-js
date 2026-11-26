// Batch 63 — Highlightable thieving lock/trap mechanics (round 527).
// Pins DetectTrap/TryBashLock/TryPickLock/TryUnlock/TryDisarm
// (Highlightable.cpp:81–246).
import assert from "node:assert/strict";
import { test } from "node:test";
import { GFFlags, Highlightable, InfoPoint } from "../src/index.js";

function mkH(services = {}) {
	const h = new Highlightable();
	// TryUnlock's HasItemCore needs gameData + checkItemType (GSUtils.cpp), and
	// DetectTrap resolves the detective by global id (Highlightable.cpp:100).
	h.services = {
		roll: (_d, size) => size,
		game: { getActorByGlobalID: () => mkActor() },
		gameData: { getItem: (ref) => ({ resRef: ref }), freeItem: () => {} },
		checkItemType: () => false,
		...services,
	};
	h.Scripts = ["trap"];
	return h;
}

function mkActor(over = {}) {
	return {
		getStat: () => 50,
		getAbilityBonus: () => 0,
		getGlobalID: () => 7,
		faceTarget: () => {},
		luckyRoll: (_d, size, add) => size + add,
		getXPLevel: () => 1,
		InParty: 0,
		inventory: {
			countItems: () => 0,
			hasItem: () => false,
			getSlotCount: () => 0,
			getSlotItem: () => null,
			removeItem: () => {},
			removeItemByRef: () => ({ slot: 0 }),
		},
		...over,
	};
}

test("DetectTrap BG search check sets detected (Highlightable.cpp:81–104)", () => {
	const h = mkH();
	h.TrapDetectionDiff = 30;
	h.detectTrap(60, 7); // check = 30 + roll(30) = 60 > 30
	assert.equal(h.TrapDetected, 1);
	// already detected → no-op
	const h2 = mkH();
	h2.TrapDetected = 1;
	h2.TrapDetectionDiff = 0;
	h2.detectTrap(60, 7);
	assert.equal(h2.TrapDetected, 1);
});

test("TryBashLock strength check (Highlightable.cpp:106–137)", () => {
	const h = mkH({ getStrengthBonus: () => 0 });
	assert.equal(h.tryBashLock(mkActor(), 5, "fail"), true, "roll 10 >= 5");
	assert.equal(h.tryBashLock(mkActor(), 100, "fail"), false, "difficulty 100 always fails");
});

test("TryPickLock skill vs difficulty (Highlightable.cpp:139–180)", () => {
	const h = mkH();
	assert.equal(h.tryPickLock(mkActor(), 100, 0, "fail"), false, "difficulty 100");
	assert.equal(h.tryPickLock(mkActor(), 60, 0, "fail"), false, "skill 50 < 60");
	assert.equal(h.tryPickLock(mkActor(), 30, 0, "fail"), true, "skill 50 >= 30");
});

test("TryUnlock key check (Highlightable.cpp:182–224)", () => {
	const h = mkH();
	assert.equal(h.tryUnlock(mkActor()), false, "no key resref");
	h.KeyResRef = "KEY1";
	assert.equal(h.tryUnlock(mkActor()), false, "no key in inventory");
	const withKey = mkActor({
		inventory: {
			countItems: (r) => (r === "KEY1" ? 1 : 0),
			hasItem: (r) => r === "KEY1",
			getSlotCount: () => 0,
			getSlotItem: () => null,
			removeItem: () => {},
			removeItemByRef: () => ({ slot: 0 }),
		},
	});
	assert.equal(h.tryUnlock(withKey), true, "has key");
	assert.equal(h.tryUnlock(withKey, true), true, "remove key");
});

test("TryDisarm success removes trap, fail triggers it (Highlightable.cpp:226–246)", () => {
	const h = mkH();
	h.Trapped = 1;
	h.TrapDetected = 1;
	h.TrapRemovalDiff = 30;
	h.tryDisarm(mkActor()); // check = 25 + roll(25) = 50 > 30
	assert.equal(h.Trapped, 0, "disarmed");
	// fail path
	const h2 = mkH();
	h2.Trapped = 1;
	h2.TrapDetected = 1;
	h2.TrapRemovalDiff = 100;
	h2.trapResets = () => false; // subclass hook (Door/Container/InfoPoint)
	h2.tryDisarm(mkActor()); // 50 < 100 → failed disarm triggers the trap
	assert.equal(h2.Trapped, 0, "failed disarm triggers the trap (clears it)");
});

test("InfoPoint Reset re-evaluates use-point flag (InfoPoint.cpp:42–45)", () => {
	let mode = GFFlags.USEPOINT_400;
	const ip = new InfoPoint({ hasFeature: (f) => f === mode });
	assert.equal(ip.usePointFlag, 1024, "_TRAP_USEPOINT");
	mode = GFFlags.USEPOINT_200;
	ip.reset();
	assert.equal(ip.usePointFlag, 512, "_TRAVEL_NONPC after reset");
});
