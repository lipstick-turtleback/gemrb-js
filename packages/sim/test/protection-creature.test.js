// Pass-3 parity recheck (round 250): Protection:Creature (op 100).
// fx_generic_effect (FXOpcodes.cpp:3558) is a no-op marker (FX_APPLIED); the block
// is the GameScript object-matching filter Matching.cpp:125-137 (DoObjectChecks):
// the source's seven IDS stats (EA/GENERAL/RACE/CLASS/SPECIFIC/SEX/ALIGNMENT) are
// matched against the live op-100 record's Parameter1 (value) + Parameter2 (IDS
// index i+2); a match makes the target un-matchable. Ported as
// Game.isProtectedFromCreature, wired into seeCore (See/Detect) and nearest.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	applySpellEffects,
	FX_DURATION,
	Game,
	OPCODE_PROTECTION_CREATURE,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: 15 } };
const fx = (o) => ({
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	resistance: 1,
	duration: 60,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const spell = (effects) => ({
	name: "PROTTEST",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = (name) => {
	const a = new Scriptable({ scriptName: name });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	a.pos = { x: 0, y: 0 };
	return a;
};
const protect = (target, value, idsIndex) =>
	applySpellEffects(
		target,
		spell([fx({ opcode: OPCODE_PROTECTION_CREATURE, parameter1: value, parameter2: idsIndex })]),
		0,
		1,
		target,
		world,
	);

test("op 100 keeps a live record (FX_APPLIED marker)", () => {
	const target = makeActor("TGT");
	protect(target, 200, 2);
	assert.ok(target.fxqueue.hasOpcodeWithParamPair(OPCODE_PROTECTION_CREATURE, 200, 2));
});

test("isProtectedFromCreature matches the source's EA (allegiance)", () => {
	const game = new Game({ rng: () => 0.5 });
	const source = makeActor("SRC");
	source.allegiance = 200;
	const target = makeActor("TGT");
	protect(target, 200, 2); // IDS index 2 = EA
	assert.equal(game.isProtectedFromCreature(target, source), true);
	// A different allegiance is not protected.
	const other = makeActor("OTHER");
	other.allegiance = 100;
	assert.equal(game.isProtectedFromCreature(target, other), false);
});

test("isProtectedFromCreature matches the source's RACE stat", () => {
	const game = new Game({ rng: () => 0.5 });
	const source = makeActor("SRC");
	source.stats.setBase(STAT.RACE, 4);
	const target = makeActor("TGT");
	protect(target, 4, 4); // IDS index 4 = RACE
	assert.equal(game.isProtectedFromCreature(target, source), true);
});

test("isProtectedFromCreature is false without a matching record", () => {
	const game = new Game({ rng: () => 0.5 });
	const source = makeActor("SRC");
	source.allegiance = 200;
	const target = makeActor("TGT");
	// No protection record at all.
	assert.equal(game.isProtectedFromCreature(target, source), false);
	// A record for a different IDS value does not match.
	protect(target, 999, 2);
	assert.equal(game.isProtectedFromCreature(target, source), false);
});

test("Nearest selector skips a protected candidate", () => {
	const game = new Game({ rng: () => 0.5 });
	const map = new AreaMap({ id: "TEST" });
	game.addMap(map);
	const subject = makeActor("SUBJ");
	subject.allegiance = 200;
	subject.pos = { x: 0, y: 0 };
	map.addActor(subject, game);
	const near = makeActor("NEAR");
	near.pos = { x: 10, y: 0 };
	map.addActor(near, game);
	const far = makeActor("FAR");
	far.pos = { x: 100, y: 0 };
	map.addActor(far, game);
	// Protect NEAR from the subject's EA.
	protect(near, 200, 2);
	// Nearest (selector id 14) should skip NEAR and return FAR.
	const hit = game.resolveObject({ fields: [14] }, subject);
	assert.equal(hit?.scriptName, "FAR", "protected NEAR skipped");
});
