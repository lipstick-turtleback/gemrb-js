// Interface::GetEffect (Interface.cpp:3721–3736): cached effect resource,
// level → Power with the -1/0 rules, position stamped; a missing resource
// returns null (rule 12 logs it).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { getEffect } from "../src/core/Interface.js";

const gamedata = {
	getEffect: (ref) => (ref === "fx0001" ? { Power: 0, Pos: null, Opcode: 215 } : null),
};

test("level -1 keeps Power (:3727–3732)", () => {
	const fx = getEffect("fx0001", -1, { x: 5, y: 6 }, { gamedata });
	assert.equal(fx?.Power, 0);
	assert.deepEqual(fx?.Pos, { x: 5, y: 6 });
});

test("level 0 becomes 1, other levels set Power (:3728–3731)", () => {
	assert.equal(getEffect("fx0001", 0, { x: 0, y: 0 }, { gamedata }).Power, 1);
	assert.equal(getEffect("fx0001", 9, { x: 0, y: 0 }, { gamedata }).Power, 9);
});

test("missing effect resource returns null (:3724–3726)", () => {
	assert.equal(getEffect("fxzzzz", 1, { x: 0, y: 0 }, { gamedata }), null);
});
