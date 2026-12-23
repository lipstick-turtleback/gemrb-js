// Synthetic pins for GameControl::CanRun (encumbrance gate) + ShouldRun (AlwaysRun) +
// CreateMovement (append waypoint), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("CanRun: null false; encumbrance 1 true; heavy false", () => {
	const ctx = { services: { hasAction: () => true } };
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

// 2026-12-07: CommandSelectedMovement's travel limb is upstream's string overload
// (`party[0]->AddAction("NIDSpecial2()")`, GameControl.cpp:2450), i.e. Scriptable.cpp:371–375
// compiles the text first. Calling the record limb queued the bare string, and the next
// ProcessActions died on `action.objects[0]` (GameScript.js:555).
test("CommandSelectedMovement over a travel region queues a compiled NIDSpecial2", () => {
	const seen = [];
	const actor = {
		isSelected: () => true,
		InParty: true,
		stop() {},
		commandActor() {},
		setInternalFlag() {},
		getCurrentArea: () => ({ getCursor: () => 34 /* IE_CURSOR_TRAVEL */ }),
		addAction: (a) => seen.push(["addAction", a]),
		addActionString: (text) => seen.push(["addActionString", text]),
	};
	const game = { getPartySize: () => 1, findPC: () => actor, selected: [actor] };
	const ctx = {
		services: { game },
		AlwaysRun: false,
		isFormationRotation: false,
		formationBaseAngle: 0,
		shouldTriggerWorldMap: () => false,
		getFormationPoints: () => [{ x: 1, y: 2 }],
		createMovement() {},
	};
	GameControl.prototype.commandSelectedMovement.call(ctx, { x: 10, y: 10 }, false, false, false);
	assert.deepEqual(seen, [["addActionString", "NIDSpecial2()"]]);
});
