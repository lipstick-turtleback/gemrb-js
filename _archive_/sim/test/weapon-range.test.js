// The weapon-range law: Actor::GetWeaponRange (Actor.cpp:7670–7672) =
// min(header Range + 1, GetVisualRange) — the range column is ITM header
// u16 @0x0e (Inventory.cpp:1483/1515; melee header chosen, "projectile has
// no effect on it"), bare hands are the fist ITM (SetupFist,
// Actor.cpp:10098–10116) with Range 0 ⇒ 1 ft — fed through the
// Feet2Pixels isometric ellipse (Core.cpp:175–181: 16 px/ft horizontally,
// 12 vertically), the WithinPersonalRange comparison (Core.cpp:213–217:
// PersonalDistance = hypot − 4 px per CircleSize2Radius unit,
// Core.cpp:84–98 + Selectable.cpp:18–26) and the MoveNearerTo stop
// distance (GSUtils.cpp:1606–1643: goal + 3 × radius each side — the
// lower DistanceFactor 3).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	buildScriptRegistry,
	circleSize2Radius,
	feetToPixels,
	getWeaponRange,
	nearerGoalPx,
	TYPE,
	withinPersonalRangeFeet,
} from "@grb/sim";

// ST_ACTOR everywhere the radius law reads a type (Core.cpp:89–94,
// GSUtils.cpp:1638–1641): plain helpers are actors unless stated otherwise.
const a = (x, y, circleSize) => ({
	x,
	y,
	type: TYPE.ACTOR,
	...(circleSize ? { circleSize } : {}),
});

test("CircleSize2Radius: cs1→3, cs2→4, then (n−1)×4 (Selectable.cpp:18–26)", () => {
	assert.equal(circleSize2Radius({}), 3, "unset circle size defaults to 1");
	assert.equal(circleSize2Radius({ circleSize: 1 }), 3);
	assert.equal(
		circleSize2Radius({ circleSize: 2 }),
		4,
		"2 would be (2−1)*4=4 — the min clamp never binds",
	);
	assert.equal(circleSize2Radius({ circleSize: 3 }), 8);
	assert.equal(circleSize2Radius({ circleSize: 5 }), 16);
});

test("Feet2Pixels is the isometric ellipse: 16 ft/px horiz, 12 vert (Core.cpp:175–181)", () => {
	assert.equal(feetToPixels(1, 0), 16);
	assert.equal(feetToPixels(2, 0), 32);
	assert.equal(feetToPixels(1, Math.PI / 2), 12);
	// diagonal: sqrt(1/((0.5/256)+(0.5/144))) ≈ 13.576 px per foot
	const diag = Math.sqrt(1 / (0.5 / 256 + 0.5 / 144));
	assert.ok(Math.abs(feetToPixels(1, Math.PI / 4) - diag) < 1e-9);
	// sign-agnostic (sin²/cos²): the angle direction does not matter
	assert.equal(feetToPixels(3, Math.PI), feetToPixels(3, 0));
});

test("GetWeaponRange = min(header Range + 1, visual range) (Actor.cpp:7670–7672)", () => {
	// Bare hands: the fist ITM header has Range 0 ⇒ 1 ft. The sim's bare
	// actor carries no weapon, and ?? 0 models the fist's 0 range.
	assert.equal(getWeaponRange({}), 1);
	assert.equal(getWeaponRange({ weapon: { range: 0 } }), 1, "explicit fist ITM header");
	assert.equal(getWeaponRange({ weapon: { range: 1 } }), 2, "longsword SW1H01");
	assert.equal(getWeaponRange({ weapon: { range: 2 } }), 3, "quarterstaff STAF01");
	// GetVisualRange is the IE_VISUALRANGE stat in feet, CRE import seeds
	// 28 (CREImporter.cpp:827 ← VOODOO_VISUAL_RANGE, Scriptable.cpp:34);
	// a short-sighted owner clamps the reach.
	const owner = { weapon: { range: 9 }, stats: { getStat: (s) => (s === 147 ? 8 : 0) } };
	assert.equal(getWeaponRange(owner), 8, "10 ft reach clamped by 8 ft visual range");
	const blindish = { weapon: { range: 20 }, stats: undefined };
	assert.equal(getWeaponRange(blindish), 21, "no stat table ⇒ the 28 ft import default");
});

test("WithinPersonalRange compares px hypot − 4×r each side vs Feet2Pixels (Core.cpp:84–98,213–217)", () => {
	// circleSize 1 pair: PersonalDistance = hypot − 12 − 12.
	// Offset 38 px east ⇒ 14 px personal; 1 ft reach = 16 px horizontal…
	assert.equal(withinPersonalRangeFeet(a(0, 0), a(38, 0), 1), true);
	// …but only 12 px vertical, so the same 14 px personal offset fails.
	assert.equal(withinPersonalRangeFeet(a(0, 0), a(0, 38), 1), false);
	assert.equal(withinPersonalRangeFeet(a(0, 0), a(0, 35), 1), true, "11 px ≤ 12 px");
	// big monsters (circleSize 2 ⇒ r 4, 16 px each): 40 px personal left
	// at a 72 px offset; 10 ft at the diagonal ellipse ≈ 135.8 px.
	assert.equal(withinPersonalRangeFeet(a(0, 0, 2), a(60, 40, 2), 10), true);
	assert.equal(
		withinPersonalRangeFeet(a(0, 0, 2), a(60, 40, 2), 5),
		true,
		"40 ≤ 5×13.576≈67.9 — still inside 5 ft",
	);
	assert.equal(
		withinPersonalRangeFeet(a(0, 0, 2), a(100, 0, 2), 5),
		true,
		"hypot 100 − 32 = 68 ≤ 5×16 = 80 — inside 5 ft east",
	);
	assert.equal(
		withinPersonalRangeFeet(a(0, 0, 2), a(120, 0, 2), 5),
		false,
		"hypot 120 − 32 = 88 > 80 px — the same 5 ft run out",
	);
});

test("MoveNearerTo stop distance adds 3 px per radius, not 4 (GSUtils.cpp:1636–1642)", () => {
	// lower DistanceFactor 3: mover cs1 (r 3) + ST_ACTOR target cs1 (r 3).
	assert.equal(nearerGoalPx(16, a(0, 0), a(60, 0)), 34);
	assert.equal(nearerGoalPx(16, a(0, 0, 2), a(60, 0, 2)), 40, "3×4 + 3×4 = 24");
	// GSUtils.cpp:1639: the target term applies only to ST_ACTOR — a door
	// (round 69) contributes nothing even if it carries a circleSize.
	assert.equal(nearerGoalPx(16, a(0, 0), { x: 60, y: 0, type: TYPE.DOOR }), 25);
	assert.equal(nearerGoalPx(16, a(0, 0), { x: 60, y: 0, type: TYPE.CONTAINER }), 25);
});

test("InWeaponRange trigger evaluates the same predicate (Triggers.cpp:3625–3650)", () => {
	const registry = buildScriptRegistry();
	const trigger = registry.triggersByName.get("inweaponrange");
	assert.ok(trigger, "registered under its TriggerName");
	const owner = { x: 0, y: 0, type: TYPE.ACTOR };
	const world = (target) => ({ resolveObject: () => target });
	// fist reach 1 ft: 12 px personal (38−12−12… use cs unset = 1 each)
	assert.equal(trigger({ trigger: { object: 5 }, owner, world: world(a(38, 0)) }), true);
	assert.equal(
		trigger({ trigger: { object: 5 }, owner, world: world(a(0, 38)) }),
		false,
		"12 px/ft vertical",
	);
	assert.equal(
		trigger({ trigger: { object: 5 }, owner, world: world(null) }),
		false,
		"no target ⇒ 0",
	);
	const archer = { x: 0, y: 0, weapon: { range: 9 }, type: TYPE.ACTOR };
	assert.equal(
		trigger({ trigger: { object: 5 }, owner: archer, world: world(a(100, 0)) }),
		true,
		"10 ft",
	);
	assert.equal(trigger({ trigger: { object: 5 }, owner: archer, world: world(a(200, 0)) }), false);
});
