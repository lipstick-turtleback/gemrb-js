// SPDX-License-Identifier: GPL-2.0-or-later
// BODYMIDDLE-1: effects that ask for the height of their bearer stand at the middle of its body, whatever the
// creature does and however long its weapon is. packages/engine-docs/mechanics/magic/projectiles.md
import assert from "node:assert/strict";
import test from "node:test";
import { IE_VVC } from "../src/core/ScriptedAnimation.js";
import { Actor, Point } from "../src/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

/** An actor in mid-swing: its box is 138 high, its standing picture reaches 52 above the feet. */
function swinging(standing = { Frame: { x: 20, y: 52, w: 40, h: 60 } }) {
	const actor = new Actor({});
	actor.BBox = { x: 0, y: 0, w: 117, h: 138 };
	const anims = {
		stanceID: 0,
		nextStanceID: 7,
		asked: 0,
		getAnimation(stance) {
			anims.asked++;
			anims.stanceID = anims.nextStanceID = stance;
			return standing && [{ getFrame: () => standing }];
		},
	};
	actor.getAnims = () => anims;
	return { actor, anims };
}

test("the middle is the standing body's, asked for once, and the stance stays as it was", () => {
	const { actor, anims } = swinging();
	assert.equal(actor.bodyMiddle(), 26);
	assert.equal(actor.bodyMiddle(), 26);
	assert.equal(anims.asked, 1);
	assert.deepEqual([anims.stanceID, anims.nextStanceID], [0, 7]);
});

test("a creature without a standing picture uses the middle of its box", () => {
	assert.equal(swinging(null).actor.bodyMiddle(), 69);
	const bare = new Actor({});
	bare.BBox = { x: 0, y: 0, w: 1, h: 61 };
	bare.getAnims = () => null;
	assert.equal(bare.bodyMiddle(), 30);
});

test("a hit's picture is lifted by upstream's height, a record that follows the body is not", () => {
	const { actor } = swinging();
	const shown = [];
	actor.addVVCell = (cell) => shown.push(cell);
	for (const SequenceFlags of [0, IE_VVC.HEIGHT]) {
		actor.services.gameData = { getScriptedAnimation: () => ({ SequenceFlags, ZOffset: -10 }) };
		actor.addAnimation("FIREH", -1, 22, 1);
	}
	assert.deepEqual(
		shown.map((cell) => cell.ZOffset),
		[22, -10],
	);
});

test("an effect that stays on the map stands at the middle of its creature too (opcode 215)", () => {
	const { actor } = swinging();
	const cells = [];
	actor.getCurrentArea = () => ({ addVVCell: (cell) => cells.push(cell), hasVVCCell: () => false });
	actor.Pos = new Point(300, 400);
	for (const SequenceFlags of [0, IE_VVC.HEIGHT]) {
		const gameData = {
			getScriptedAnimation: () => ({
				SequenceFlags,
				XOffset: 0,
				YOffset: 0,
				ZOffset: -1,
				anims: [],
				setPos() {},
				setDefaultDuration() {},
				playOnce() {},
			}),
		};
		const effects = buildFxOpcodes({ gameData, game: { gameTime: 0 }, resolveEffect: () => 0 });
		const { fn } = effects.find((effect) => effect.name === "PlayVisualEffect");
		for (const Parameter2 of [0, 2])
			fn(actor, actor, {
				Parameter2,
				Resource: "X",
				FirstApply: 1,
				Pos: actor.Pos,
				Source: actor.Pos,
			});
	}
	assert.deepEqual(
		cells.map((cell) => cell.ZOffset),
		[-1, -1, 25, 25],
	);
});
