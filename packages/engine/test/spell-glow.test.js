// SPDX-License-Identifier: GPL-2.0-or-later
// SPELLGLOW-1: a spell covers a creature in its colour, which fades.
import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { Actor, buildFxOpcodes, Effect, FX_RESULT, IE, RGBModifier } from "../src/index.js";

/** A creature of a game, hit by the orange of a healing spell. */
function hit(gameType, speed = 30) {
	const { fn } = buildFxOpcodes({ gameType }).find(({ name }) => name === "AlchemyModifier");
	const actor = new Actor({});
	const glow = { locked: false, type: RGBModifier.NONE, speed: 0 };
	actor.getAnims = () => ({ GlobalColorMod: glow });
	const fx = new Effect();
	Object.assign(fx, { Opcode: 61, Parameter1: 0x468cd700, Parameter2: speed << 16 });
	return { actor, glow, left: fn(null, actor, fx) };
}

test("in the Enhanced Editions the creature is in the colour at once, and no effect stays", () => {
	for (const game of ["bgee", "bg2ee", "iwdee"]) {
		const { glow, left } = hit(game);
		assert.equal(left, FX_RESULT.NOT_APPLIED, game);
		assert.deepEqual(glow.rgb, Color.fromBGRA(0x468cd700));
		assert.equal(glow.type, RGBModifier.ADD);
		assert.equal(glow.phase, glow.speed, "the strongest point of the wave");
		assert.equal(glow.locked, true, "the next look at the effects does not end it");
	}
});

test("a colour without a speed would stay for good, so it is not shown", () => {
	assert.equal(hit("iwdee", 0).glow.type, RGBModifier.NONE);
});

test("the classic games keep their alchemy", () => {
	const { actor, glow, left } = hit("bg2", 0);
	assert.equal(left, FX_RESULT.APPLIED);
	assert.equal(glow.type, RGBModifier.NONE);
	assert.equal(actor.getStat(IE.IE_ALCHEMY), 255, "as much as a skill can be");
});
