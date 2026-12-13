// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { DF_FREEZE_SCRIPTS } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { Actor, AreaMap, Game, IE } from "../../../packages/engine/src/index.js";

test("the area pass precedes the dialogue freeze check, independently of cutscene mode", () => {
	for (const cutscene of [false, true]) {
		for (const freeze of [false, true]) {
			const order = [];
			let flags = 0;
			const gameControl = { inCutscene: () => cutscene, getDialogueFlags: () => flags };
			const game = new Game({ gameControl });
			const area = new AreaMap("AR1234", null, { gameControl });
			const pc = new Actor({ InParty: 1, gameControl });
			area.addActor(pc, true);
			pc.activate();
			area.processActions = () => {
				order.push("area");
				if (freeze) flags = DF_FREEZE_SCRIPTS;
			};
			pc.processActions = () => order.push("actor");
			area.updateScripts(game);
			assert.deepEqual(
				order,
				freeze ? ["area"] : ["area", "actor"],
				JSON.stringify({ cutscene, freeze }),
			);
		}
	}
});

test("only the map holding the current actor runner is pinned by runner identity", () => {
	let runner = null;
	const game = new Game({ getCutsceneRunner: () => runner });
	const a = new AreaMap("AR1234"),
		b = new AreaMap("AR4567");
	const left = new Actor(),
		right = new Actor();
	a.addActor(left, true);
	b.addActor(right, true);
	for (const actor of [left, right]) actor.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	for (const [target, free] of [
		[left, [false, true]],
		[right, [true, false]],
		[a, [true, true]],
		[null, [true, true]],
	]) {
		runner = target;
		assert.deepEqual([a.canFree(game), b.canFree(game)], free);
	}
});
