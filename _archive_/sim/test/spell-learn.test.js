// Pass-3 parity recheck (round 263): Spell:Learn (op 147) + learnSpell.
// fx_learn_spell (FXOpcodes.cpp:4787): LearnSpell(Resource, Parameter1 ^ LS_STATS).
// Actor::LearnSpell (Actor.cpp:6405): already-known + !LS_MEMO → no-op; innates always
// memorized (:6417); the LS_STATS learn-chance roll (:6425) only fires at difficulty >
// Normal — the sim operates at Normal (intmod not on demo), so it is skipped. The spell
// is read from the hot cache, else loaded async. LS_LEARN/LS_ADDXP ride onLearnSpell.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	Game,
	LS_MEMO,
	learnSpell,
	OPCODE_SPELL_LEARN,
	Scriptable,
	StatTable,
} from "@grb/sim";

const header = { location: 2, target: 2, featureCount: 0, effects: [] };
const wizardSpell = {
	name: "SPWI112",
	spellType: 1,
	spellLevel: 1,
	flags: 0,
	extHeaders: [header],
};
const innateSpell = {
	name: "SPIN101",
	spellType: 4,
	spellLevel: 0,
	flags: 0,
	extHeaders: [header],
};

const makeGame = (spells) => {
	const game = new Game({ rng: () => 0.5 });
	const cache = new Map(Object.entries(spells).map(([k, v]) => [k.toUpperCase(), v]));
	game.spellLoader = {
		peek: (r) => cache.get(r.toUpperCase()),
		load: async (r) => cache.get(r.toUpperCase()) ?? null,
	};
	return game;
};
const makeActor = () => {
	const a = new Scriptable({ scriptName: "MAGE" });
	a.stats = new StatTable();
	a.spells = [];
	return a;
};
const fx = (o) => ({
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 1,
	duration: 0,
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
	name: "LEARN",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});

test("learnSpell adds a wizard spell to the known spellbook", () => {
	const game = makeGame({ SPWI112: wizardSpell });
	const actor = makeActor();
	let fired = null;
	game.onLearnSpell = (e) => {
		fired = e;
	};
	learnSpell(game, actor, "SPWI112", 0);
	assert.ok(actor.spells.includes("SPWI112"), "known spell added");
	assert.ok(fired, "onLearnSpell seam fired");
	assert.equal(actor.memorizedSpells ?? undefined, undefined, "wizard spell not auto-memorized");
});

test("learnSpell memorizes an innate spell (always LS_MEMO)", () => {
	const game = makeGame({ SPIN101: innateSpell });
	const actor = makeActor();
	learnSpell(game, actor, "SPIN101", 0);
	assert.ok(actor.spells.includes("SPIN101"));
	assert.ok(
		(actor.memorizedSpells ?? []).some((m) => m.resRef === "SPIN101" && m.flags & 1),
		"innate memorized usable",
	);
});

test("learnSpell is a no-op for an already-known spell without LS_MEMO", () => {
	const game = makeGame({ SPWI112: wizardSpell });
	const actor = makeActor();
	actor.spells = ["SPWI112"];
	let fired = null;
	game.onLearnSpell = (e) => {
		fired = e;
	};
	learnSpell(game, actor, "SPWI112", 0);
	assert.equal(fired, null, "LSR_KNOWN — no re-learn");
});

test("learnSpell with LS_MEMO re-memorizes an already-known spell", () => {
	const game = makeGame({ SPWI112: wizardSpell });
	const actor = makeActor();
	actor.spells = ["SPWI112"];
	learnSpell(game, actor, "SPWI112", LS_MEMO);
	assert.ok(
		(actor.memorizedSpells ?? []).some((m) => m.resRef === "SPWI112"),
		"LS_MEMO adds a memorized copy",
	);
});

test("learnSpell ignores an invalid spell (cached null)", () => {
	const game = makeGame({ SPWI999: null });
	const actor = makeActor();
	learnSpell(game, actor, "SPWI999", 0);
	assert.equal(actor.spells.length, 0, "LSR_INVALID — nothing learned");
});

test("learnSpell loads an uncached spell async, then learns it", async () => {
	const game = new Game({ rng: () => 0.5 });
	game.spellLoader = {
		peek: () => undefined, // never hot-cached
		load: async (r) => (r.toUpperCase() === "SPWI112" ? wizardSpell : null),
	};
	const actor = makeActor();
	learnSpell(game, actor, "SPWI112", 0);
	assert.equal(actor.spells.length, 0, "not learned synchronously");
	await new Promise((r) => setTimeout(r, 0));
	assert.ok(actor.spells.includes("SPWI112"), "learned after the async load");
});

test("op 147 learns the spell via applySpellEffects", () => {
	const game = makeGame({ SPWI112: wizardSpell });
	const actor = makeActor();
	applySpellEffects(
		actor,
		spell([fx({ opcode: OPCODE_SPELL_LEARN, resource: "SPWI112" })]),
		0,
		1,
		actor,
		game,
	);
	assert.ok(actor.spells.includes("SPWI112"), "op 147 → learnSpell");
});
