// Wild-magic hardcoded surges + spell-shaping — Scriptable::HandleHardcodedSurge
// (Scriptable.cpp:1495–1598) and ModifyProjectile (:696–795) + the num_castings
// limb of CreateProjectile (:812). The wildmag.2da rows that are not real spells
// (ID / ID.param1 / +SPELLREF) populate WildSurgeSpellMods (Actor.h:228–236),
// consumed at delivery by applyWildSurgeMods. Case '7' (random known spell of the
// same level) filters the flat known-spell array by level; case '3' (recursive
// rerolls) is an unported follow-up (no-op).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	applyWildSurgeMods,
	buildScriptRegistry,
	castSpellNow,
	FX_TARGET,
	Game,
	handleHardcodedSurge,
	makeWildSurgeMods,
	Scriptable,
	STAT,
	StatTable,
	WSTC,
} from "@grb/sim";

const rngForRoll = (r) => () => (r - 1) / 100;

const makeCaster = ({ forcesurge = 0 } = {}) => {
	const a = new Scriptable({ scriptName: "WILDMAGE" });
	a.stats = new StatTable();
	a.level = 1;
	a.hp = a.hpMax = 20;
	if (forcesurge) a.stats.setBase(STAT.FORCESURGE, forcesurge);
	return a;
};

const spell = (effects) => ({
	name: "SPWI112",
	spellType: 1,
	spellLevel: 1,
	flags: 0,
	extHeaders: [{ castingTime: 1, projectileAnimation: 0, effects }],
});

// ── HandleHardcodedSurge: the prefix cases ──────────────────────────────────

test("case 0: num_castings = param1", () => {
	const c = makeCaster();
	assert.equal(handleHardcodedSurge(c, "0.5", spell([]), new Game({})), true);
	assert.equal(c.wildSurgeMods.num_castings, 5);
});

test("case 1: projectile_id = param1", () => {
	const c = makeCaster();
	handleHardcodedSurge(c, "1.42", spell([]), new Game({}));
	assert.equal(c.wildSurgeMods.projectile_id, 42);
});

test("case 2: target_type + WSTC_ADDTYPE", () => {
	const c = makeCaster();
	handleHardcodedSurge(c, "2.4", spell([]), new Game({}));
	assert.equal(c.wildSurgeMods.target_type, 4);
	assert.equal(c.wildSurgeMods.target_change_type, WSTC.ADDTYPE);
});

test("case 4: target_type + WSTC_SETTYPE", () => {
	const c = makeCaster();
	handleHardcodedSurge(c, "4.2", spell([]), new Game({}));
	assert.equal(c.wildSurgeMods.target_type, 2);
	assert.equal(c.wildSurgeMods.target_change_type, WSTC.SETTYPE);
});

test("case 5: WSTC_RANDOMIZE", () => {
	const c = makeCaster();
	handleHardcodedSurge(c, "5", spell([]), new Game({}));
	assert.equal(c.wildSurgeMods.target_change_type, WSTC.RANDOMIZE);
});

test("case 6: saving_throw_mod = param1", () => {
	const c = makeCaster();
	handleHardcodedSurge(c, "6.3", spell([]), new Game({}));
	assert.equal(c.wildSurgeMods.saving_throw_mod, 3);
});

test("case 8: projectile_speed_mod = param1", () => {
	const c = makeCaster();
	handleHardcodedSurge(c, "8.50", spell([]), new Game({}));
	assert.equal(c.wildSurgeMods.projectile_speed_mod, 50);
});

test("default case aborts (returns false)", () => {
	const c = makeCaster();
	assert.equal(handleHardcodedSurge(c, "XYZ", spell([]), new Game({})), false);
});

test("case 3 is a no-op follow-up (returns true)", () => {
	const c = makeCaster();
	assert.equal(handleHardcodedSurge(c, "3.2", spell([]), new Game({})), true);
});

// case 7: random known spell of the same level (hot-cache level filter).
const surgeGame = (known) => {
	const g = new Game({ rng: () => 0 }); // roll 1 → index 0
	g.spellLoader = { peek: (key) => known[key.toUpperCase()] ?? null };
	return g;
};

test("case 7 picks a known spell of the same level", () => {
	const c = makeCaster();
	c.spells = ["SPWI112", "SPWI211"]; // level 1 + level 2
	const known = {
		SPWI112: { spellLevel: 1 },
		SPWI211: { spellLevel: 2 },
	};
	const g = surgeGame(known);
	assert.equal(handleHardcodedSurge(c, "7", spell([]), g), true); // original level 1
	assert.equal(c.wildSurgeMods.replacement_spell, "SPWI112");
});

test("case 7 with no same-level known spell sets no replacement", () => {
	const c = makeCaster();
	c.spells = ["SPWI211"]; // only level 2
	const g = surgeGame({ SPWI211: { spellLevel: 2 } });
	handleHardcodedSurge(c, "7", spell([]), g); // original level 1
	assert.equal(c.wildSurgeMods.replacement_spell, null);
});

test("case 7 with no known spells sets no replacement", () => {
	const c = makeCaster();
	const g = surgeGame({});
	handleHardcodedSurge(c, "7", spell([]), g);
	assert.equal(c.wildSurgeMods.replacement_spell, null);
});

test("case +: applies the extra hot-cached spell to the caster", () => {
	const c = makeCaster();
	c.hp = c.hpMax = 20;
	const g = new Game({ rng: () => 0.5 });
	// extra spell heals 5 (op17 current-HP, negative damage = heal)
	const extra = {
		name: "SPWM101",
		spellType: 4,
		spellLevel: 0,
		flags: 0,
		extHeaders: [
			{
				castingTime: 1,
				effects: [{ opcode: 17, target: 1, parameter1: -5, parameter2: 0, timingMode: 1 }],
			},
		],
	};
	g.spellLoader = { peek: (r) => (r === "SPWM101" ? extra : null), load: async () => null };
	assert.equal(handleHardcodedSurge(c, "+SPWM101", spell([]), g), true);
	assert.equal(c.hp, 15, "extra spell applied to the caster");
});

// ── applyWildSurgeMods: the shaping ─────────────────────────────────────────

const castOf = (sp, target) => ({ spell: sp, headerIndex: 0, level: 1, target });

test("saving_throw_mod adds to every feature's SavingThrowBonus (clone, not cached)", () => {
	const c = makeCaster();
	c.wildSurgeMods = makeWildSurgeMods();
	c.wildSurgeMods.saving_throw_mod = 4;
	const sp = spell([{ opcode: 12, target: FX_TARGET.PRESET, savingThrowBonus: 1 }]);
	const cast = castOf(sp, makeCaster());
	applyWildSurgeMods(c, cast, new Game({}));
	assert.equal(cast.spell.extHeaders[0].effects[0].savingThrowBonus, 5);
	assert.equal(sp.extHeaders[0].effects[0].savingThrowBonus, 1, "cached spell untouched");
	assert.equal(c.wildSurgeMods, null, "mods consumed");
});

test("projectile_id overrides the header ProjectileAnimation + self→preset", () => {
	const c = makeCaster();
	c.wildSurgeMods = makeWildSurgeMods();
	c.wildSurgeMods.projectile_id = 42;
	const sp = spell([{ opcode: 12, target: FX_TARGET.SELF }]);
	const cast = castOf(sp, makeCaster());
	applyWildSurgeMods(c, cast, new Game({}));
	assert.equal(cast.spell.extHeaders[0].projectileAnimation, 42);
	assert.equal(cast.spell.extHeaders[0].effects[0].target, FX_TARGET.PRESET);
});

test("WSTC_SETTYPE retargets every feature", () => {
	const c = makeCaster();
	c.wildSurgeMods = makeWildSurgeMods();
	c.wildSurgeMods.target_change_type = WSTC.SETTYPE;
	c.wildSurgeMods.target_type = FX_TARGET.PRESET;
	const sp = spell([
		{ opcode: 12, target: FX_TARGET.SELF },
		{ opcode: 12, target: FX_TARGET.ALL },
	]);
	const cast = castOf(sp, makeCaster());
	applyWildSurgeMods(c, cast, new Game({}));
	for (const fx of cast.spell.extHeaders[0].effects) assert.equal(fx.target, FX_TARGET.PRESET);
});

test("WSTC_RANDOMIZE picks a different area actor + self→preset", () => {
	// roll(rng,1,2,-1)=floor(rng()*2): rng 0.99 → index 1 (the other actor, not
	// the caster at index 0). A constant-0 rng would loop forever picking the
	// caster — GemRB's while-loop relies on a random roll (Scriptable.cpp:735).
	const g = new Game({ rng: () => 0.99 });
	const map = new AreaMap({ id: "ARWS" });
	g.addMap(map);
	const c = makeCaster();
	const other = makeCaster();
	for (const a of [c, other]) map.addActor(a, g);
	c.wildSurgeMods = makeWildSurgeMods();
	c.wildSurgeMods.target_change_type = WSTC.RANDOMIZE;
	const sp = spell([{ opcode: 12, target: FX_TARGET.SELF }]);
	const cast = castOf(sp, c); // original target = caster
	applyWildSurgeMods(c, cast, g);
	assert.notEqual(cast.target, c, "randomized away from the caster");
	assert.equal(cast.spell.extHeaders[0].effects[0].target, FX_TARGET.PRESET);
});

test("num_castings → count, projectile_speed_mod → speedMod", () => {
	const c = makeCaster();
	c.wildSurgeMods = makeWildSurgeMods();
	c.wildSurgeMods.num_castings = 3;
	c.wildSurgeMods.projectile_speed_mod = 50;
	const cast = castOf(spell([{ opcode: 12, target: FX_TARGET.PRESET }]), makeCaster());
	const r = applyWildSurgeMods(c, cast, new Game({}));
	assert.equal(r.count, 3);
	assert.equal(r.speedMod, 50);
});

test("no mods → no-op (count 1, speedMod 0, spell unchanged)", () => {
	const c = makeCaster();
	const sp = spell([{ opcode: 12, target: FX_TARGET.PRESET }]);
	const cast = castOf(sp, makeCaster());
	const r = applyWildSurgeMods(c, cast, new Game({}));
	assert.equal(r.count, 1);
	assert.equal(r.speedMod, 0);
	assert.equal(cast.spell, sp);
});

// ── continueCast + castSpellEnd integration ─────────────────────────────────

const setupCast = (surgeRow) => {
	const registry = buildScriptRegistry();
	const game = new Game({ scriptRegistry: registry, rng: rngForRoll(1) });
	const map = new AreaMap({ id: "ARWS" });
	game.addMap(map);
	const caster = makeCaster({ forcesurge: 7 }); // check = roll(1) = 1 → row 0
	const pc = new Scriptable({ type: 1, scriptName: "PC" });
	pc.isPC = true;
	pc.hp = pc.hpMax = 200;
	for (const a of [caster, pc]) map.addActor(a, game);
	game.party.push(pc);
	game.surgeTable = [{ spell: surgeRow, message: "*" }];
	const sp = {
		name: "SPIN938",
		spellType: 4,
		spellLevel: 0,
		flags: 0,
		extHeaders: [
			{
				castingTime: 1,
				effects: [{ opcode: 12, target: 2, parameter1: 4, parameter2: 0x80000, timingMode: 1 }],
			},
		],
	};
	const spells = { SPIN938: sp };
	game.spellLoader = {
		peek: (r) => spells[r.toUpperCase()] ?? null,
		load: async (r) => spells[r.toUpperCase()] ?? null,
	};
	return { game, caster, pc };
};

test("hardcoded surge 0.2 casts the spell twice (double damage)", async () => {
	const { game, caster, pc } = setupCast("0.2");
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0));
	for (let i = 0; i < 12; i++) caster.processActions();
	const r = await p;
	assert.equal(r.ok, true);
	assert.equal(pc.hp, 200 - 8, "spell delivered twice (num_castings=2)");
});

test("an invalid hardcoded surge row aborts the cast", async () => {
	const { game, caster, pc } = setupCast("XYZ");
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0));
	for (let i = 0; i < 12; i++) caster.processActions();
	const r = await p;
	assert.equal(r.ok, false);
	assert.equal(r.reason, "wild surge");
	assert.equal(pc.hp, 200, "no damage — aborted");
});
