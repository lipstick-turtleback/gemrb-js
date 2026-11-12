// Spell depletion + rest recharge (gap review MAG-01/REST-01): casting spends a
// usable memorized copy (Spellbook.cpp:950); rest recharges all copies (:931)
// and heals/revives the party. Innates (known-only) never deplete.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { depleteMemorizedSpell, Game, IF_REALLYDIED, Scriptable } from "../src/index.js";

function mage() {
	const a = new Scriptable({ type: 0, scriptName: "MAGE" });
	a.hp = 3;
	a.hpMax = 10;
	a.cre = {
		memorizedSpells: [
			{ resRef: "SPWI112", flags: 1 },
			{ resRef: "SPWI112", flags: 1 },
		],
	};
	return a;
}

test("depleteMemorizedSpell spends one usable copy at a time", () => {
	const a = mage();
	assert.equal(depleteMemorizedSpell(a, "SPWI112"), true);
	assert.equal(a.cre.memorizedSpells.filter((m) => m.flags & 1).length, 1);
	assert.equal(depleteMemorizedSpell(a, "SPWI112"), true);
	assert.equal(a.cre.memorizedSpells.filter((m) => m.flags & 1).length, 0);
	assert.equal(depleteMemorizedSpell(a, "SPWI112"), false, "no usable copy left");
});

test("known-only spells (innates) never deplete", () => {
	const a = new Scriptable({ type: 0 });
	a.cre = { knownSpells: [{ resRef: "SPIN938" }], memorizedSpells: [] };
	assert.equal(depleteMemorizedSpell(a, "SPIN938"), false);
});

test("restParty recharges memorized copies and heals/revives", () => {
	const game = new Game({ rng: () => 0.5 });
	const a = mage();
	depleteMemorizedSpell(a, "SPWI112");
	depleteMemorizedSpell(a, "SPWI112");
	a.internalFlags = IF_REALLYDIED;
	game.party.push(a);
	let rested = 0;
	game.onRest = () => rested++;
	game.restParty();
	assert.equal(a.hp, 10, "healed to max");
	assert.equal(a.internalFlags & IF_REALLYDIED, 0, "revived");
	assert.equal(
		a.cre.memorizedSpells.every((m) => m.flags & 1),
		true,
		"recharged",
	);
	assert.equal(rested, 1);
});
