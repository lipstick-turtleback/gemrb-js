// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/wild-surge.md §"How often a surge actually happens": the page's
// probability law, checked by sweeping the roll instead of quoting a fraction.
// Oracle spans:
//  - the gate and the arithmetic: Scriptable.cpp:1437–1460 — `roll = Roll(1,100,0)`; a surge is
//    *considered* only when `(roll <= 5 && IE_SURGEMOD) || IE_FORCESURGE`; then
//    `check = roll + IE_SURGEMOD` plus `GetCasterLevel(spellType)` unless `IE_FORCESURGE == 7`;
//  - the outcome: `:1469` — `0 < check < 100` looks up row `check − 1`, anything else is a normal
//    cast. The engine's own comment (`:1416–1421`) says "Anyone with some wildness has 5% chance of
//    getting a wild surge when casting" — that 5 % is the *gate*, not the surge rate.
// The closed form this file pins, for a caster at level L with modifier M and no chaos shield:
//   gate   = (r <= 5 && M !== 0) || F !== 0
//   check  = r + M + (F === 7 ? 0 : L)
//   surges = |{ r in 1..100 : gate && 0 < check < 100 }|
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE, Point, ScriptableType } from "../../../packages/engine/src/index.js";

/** An actor wired for `checkWildSurge`; `rows` records every wildmag.2da index requested. */
function caster({ roll, surgemod = 0, forcesurge = 0, level = 1 }) {
	const rows = [];
	const actor = new Actor({
		getSpell: (ref) =>
			ref ? { Flags: 0, SpellType: 1, SpellLevel: 1, containsTamingOpcode: () => false } : null,
		getProjectileByIndex: () => null,
		game: { combatCounter: 0, getActorByGlobalID: () => null, time: { round_size: 90 } },
		gameData: {
			getSurgeSpell: (index) => {
				rows.push(index);
				return { spell: "SPIN011", message: 1 };
			},
			exists: () => true,
		},
		getHCString: () => "Wild Surge:",
		getString: () => "surge",
		displaymsg: { displayStringName: () => {}, displayConstantStringName: () => {} },
		roll: () => roll,
	});
	actor.setPos(new Point(0, 0));
	actor.Type = ScriptableType.ST_ACTOR;
	actor.SpellResRef = "SPWI112";
	actor.getCasterLevel = () => level;
	actor.Modified[IE.IE_SURGEMOD] = surgemod;
	actor.Modified[IE.IE_FORCESURGE] = forcesurge;
	return { actor, rows };
}

/** Sweep all 100 rolls; return the rolls that produced a table lookup (i.e. a real surge). */
function surgingRolls(options) {
	const out = [];
	for (let roll = 1; roll <= 100; roll++) {
		const { actor, rows } = caster({ ...options, roll });
		actor.checkWildSurge();
		if (rows.length) out.push(roll);
	}
	return out;
}

/** The page's own formula, computed without touching the engine. */
const closedForm = (M, L, F = 0) => {
	const out = [];
	for (let r = 1; r <= 100; r++) {
		const gate = (r <= 5 && M !== 0) || F !== 0;
		const check = r + M + (F === 7 ? 0 : L);
		if (gate && check > 0 && check < 100) out.push(r);
	}
	return out;
};

test("the sweep of all 100 rolls equals the page's closed form", () => {
	const vectors = [
		[0, 0, 0], // no modifier at all: never
		[5, 10, 0], // the ordinary wild mage: 5 rolls pass the gate, all land in range
		[5, 95, 0], // high level + modifier: every gated check is >= 101, so nothing happens
		[5, -10, 0], // negative check: also a normal cast
		[98, 0, 0], // only roll 1 gives check 99
		[50, 45, 0], // roll 5 → 100 → normal
		[0, 3, 1], // forcesurge alone opens the gate for every roll
		[1, 0, 7], // forcesurge == 7 skips the caster-level bonus
	];
	for (const [M, L, F] of vectors) {
		assert.deepEqual(
			surgingRolls({ surgemod: M, level: L, forcesurge: F }),
			closedForm(M, L, F),
			`M=${M} L=${L} F=${F}`,
		);
	}
});

test("the gate is five rolls wide, and only with a modifier", () => {
	// The engine's comment says 5 %; that is the gate, not the surge rate.
	assert.deepEqual(surgingRolls({ surgemod: 5, level: 10 }), [1, 2, 3, 4, 5]);
	// Roll 6 would compute a legal check (6 + 1 = 7), but the gate stops it before the arithmetic.
	assert.deepEqual(surgingRolls({ surgemod: 1, level: 0 }), [1, 2, 3, 4, 5]);
	// And a modifier big enough to push every gated check to 100+ surges on nothing at all.
	assert.deepEqual(surgingRolls({ surgemod: 100, level: 0 }), []);
	// Without a modifier the gate is shut, so a natural 1 is a normal cast too.
	assert.deepEqual(surgingRolls({ surgemod: 0, level: 0 }), []);
});

test("a high-level caster's bonus can swallow the surge", () => {
	// check = r + 5 + 95 >= 101 for every gated roll → the table is never read.
	assert.deepEqual(surgingRolls({ surgemod: 5, level: 95 }), []);
	// One level lower and only roll 1 fits (1 + 5 + 94 = 100 → still normal); 93 is the edge.
	assert.deepEqual(surgingRolls({ surgemod: 5, level: 93 }), [1]);
});
