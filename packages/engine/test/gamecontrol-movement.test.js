// Synthetic pins for GameControl::CanRun (encumbrance gate) + ShouldRun (AlwaysRun) +
// CreateMovement (append waypoint), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("CanRun: null false; encumbrance 1 true; heavy false", () => {
	const ctx = { services: { generateActionDirect: () => ({}) } };
	assert.equal(GameControl.prototype.canRun.call(ctx, null), false);
	assert.equal(GameControl.prototype.canRun.call(ctx, { getEncumbranceFactor: () => 1 }), true);
	assert.equal(GameControl.prototype.canRun.call(ctx, { getEncumbranceFactor: () => 2 }), false);
});

test("ShouldRun: canRun && AlwaysRun", () => {
	assert.equal(
		GameControl.prototype.shouldRun.call({ canRun: () => true, AlwaysRun: true }, {}),
		true,
	);
	assert.equal(
		GameControl.prototype.shouldRun.call({ canRun: () => true, AlwaysRun: false }, {}),
		false,
	);
});

test("CreateMovement: append -> AddWayPoint command", () => {
	let cmd = null;
	const actor = {
		commandActor: (a) => {
			cmd = a;
		},
	};
	const ctx = {
		AlwaysRun: false,
		canRun: () => false,
		services: { generateAction: (s) => ({ s }) },
	};
	GameControl.prototype.createMovement.call(ctx, actor, { x: 1, y: 2 }, true, false);
	assert.equal(cmd.s, "AddWayPoint([1.2])");
	assert.deepEqual(actor.Destination, { x: 1, y: 2 });
});
