// r2331 — pause audit round 2 (audit-pause-2026-12-12 rows 29–42, PAU-5).
// SetPriority reaches the one HandleAutopauseForVisible port (Map.cpp:2412,2426), and
// a soft pause is refused in a dialog as well as a cutscene (Interface.h:457, :4055).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { DF, ScreenFlags } from "../src/core/GUI/GameControl.js";
import { PauseFlags, PauseState, setPause, togglePause } from "../src/core/Interface.js";
import { Actor, AreaMap, Game, IE, IF, Point } from "../src/index.js";

function hostile(map, name, y) {
	const actor = new Actor({});
	actor.setScriptName(name);
	actor.Pos = new Point(0, y);
	map.addActor(actor, true);
	actor.setBase(IE.IE_EA, IE.EA_ENEMY);
	actor.activate();
	return actor;
}

test("ENEMY autopause fires only while no hostile was visible last frame (Map.cpp:2412,2426)", () => {
	const pauses = [];
	const game = new Game();
	let visibleY = 0;
	const map = new AreaMap("area", null, {
		isVisible: (pos) => pos.y <= visibleY,
		autopause: (flag, actor) => pauses.push([flag, actor.getScriptName()]),
	});
	map.actorSpottedByPlayer = () => {};
	const first = hostile(map, "first", 10);
	const second = hostile(map, "second", 20);

	visibleY = 10;
	map.generateQueues(game);
	assert.deepEqual(pauses, [[7 /* AUTOPAUSE.ENEMY */, "first"]]);
	assert.equal(map.hostilesVisible, true);
	assert.ok(first.getInternalFlag() & IF.TRIGGER_AP);

	visibleY = 20; // a second hostile appears while one is already on screen
	map.generateQueues(game);
	assert.equal(pauses.length, 1, "doPause = !hostilesVisible: no new pause");
	assert.ok(second.getInternalFlag() & IF.TRIGGER_AP, "still marked as triggered");

	visibleY = 0; // every hostile out of sight resets hostilesVisible
	map.generateQueues(game);
	assert.equal(map.hostilesVisible, false);
	visibleY = 20;
	map.generateQueues(game);
	assert.equal(pauses.length, 1, "IF_TRIGGER_AP: a seen hostile never pauses twice");
});

function mkGC({ dialog = false, cutscene = false } = {}) {
	const gc = {
		flags: 0,
		screen: cutscene ? 1 << ScreenFlags.Cutscene : 0,
		getDialogueFlags: () => gc.flags,
		getScreenFlags: () => gc.screen,
		inDialog: () => dialog,
		setDialogueFlags: (bit, op) => {
			if (op === BitOp.OR) gc.flags |= bit;
			else if (op === BitOp.NAND) gc.flags &= ~bit;
		},
		setDisplayText: () => {},
	};
	return gc;
}

test("a soft pause is refused in a dialog, not only a cutscene (Interface.h:457, Interface.cpp:4055)", () => {
	const gc = mkGC({ dialog: true });
	const seams = { getGameControl: () => gc };
	assert.equal(setPause(true, 0, seams), false, "InCutSceneMode(checkDialog = true)");
	assert.equal(togglePause(seams), PauseState.Off);
	assert.equal(setPause(true, PauseFlags.FORCED, seams), true, "PF_FORCED pauses anyway");
	assert.ok(gc.flags & DF.FREEZE_SCRIPTS);
});
