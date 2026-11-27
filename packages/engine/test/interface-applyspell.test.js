// Interface::ApplySpell / ApplySpellPoint (Interface.cpp:3648–3674): the
// canonical entry delegates to the installed spell core, and logs when none
// is installed (rule 12 — upstream is silent on a missing spell instead).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { applySpell, applySpellPoint, setSpellCore } from "../src/core/Interface.js";

test("no spell core refuses and returns false", () => {
	setSpellCore(null);
	assert.equal(applySpell("spl0001", { Pos: { x: 1, y: 2 } }, { getGlobalID: () => 5 }, 0), false);
	assert.equal(applySpellPoint("spl0001", {}, { x: 3, y: 4 }, { getGlobalID: () => 5 }, 1), false);
});

test("delegates to the installed spell core (:3648–3674 shapes)", () => {
	const calls = [];
	setSpellCore({
		applySpell: (ref, actor, caster, level) => {
			calls.push(`spell:${ref}:${actor.Pos.x}:${level}`);
			return true;
		},
		applySpellPoint: (ref, map, pos, caster, level) => {
			calls.push(`point:${ref}:${pos.x}:${caster.getGlobalID()}:${level}`);
			return true;
		},
	});
	assert.equal(applySpell("spl0002", { Pos: { x: 7, y: 9 } }, { getGlobalID: () => 3 }, 2), true);
	assert.equal(applySpellPoint("spl0003", {}, { x: 4, y: 5 }, { getGlobalID: () => 3 }, 4), true);
	assert.deepEqual(calls, ["spell:spl0002:7:2", "point:spl0003:4:3:4"]);
	setSpellCore(null);
});
