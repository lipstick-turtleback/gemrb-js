// Wild-magic surge check — Scriptable::CheckWildSurge (Scriptable.cpp:1425–1493),
// the surge mechanic the round-271 ForceSurgeModifier/WildSurgeModifier stats
// feed. Ports the roll gate, the check arithmetic (caster-level bonus, the
// forcesurge==7 skip, the chaos-shield avert), the HLA/trigger + taming-opcode
// skips, and the wildmag.2da table lookup; wired into continueCast (CastSpell
// :1329) to replace the spell being cast. HandleHardcodedSurge (:1495) and the
// wildSurgeMods spell-shaping (:705–937) are unported follow-ups.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	buildScriptRegistry,
	castSpellNow,
	checkWildSurge,
	containsTamingOpcode,
	ensureFxqueue,
	ensureSurgeTable,
	FX_DURATION,
	Game,
	Scriptable,
	SF,
	STAT,
	StatTable,
	TAMING_OPCODES,
} from "@grb/sim";

// roll(rng,1,100,0) = 1 + floor(rng()*100): rng (R-1)/100 → roll R.
const rngForRoll = (r) => () => (r - 1) / 100;

const makeCaster = ({ level = 1, surgemod = 0, forcesurge = 0, chaosshield = 0 } = {}) => {
	const a = new Scriptable({ scriptName: "WILDMAGE" });
	a.stats = new StatTable();
	a.level = level;
	a.hp = a.hpMax = 20;
	if (surgemod) a.stats.setBase(STAT.SURGEMOD, surgemod);
	if (forcesurge) a.stats.setBase(STAT.FORCESURGE, forcesurge);
	if (chaosshield) a.stats.setBase(STAT.CHAOSSHIELD, chaosshield);
	return a;
};

// A synthetic surge table so the lookup is deterministic (row index = check-1).
const surgeGame = (rng, rows) => {
	const g = new Game({ rng });
	g.surgeTable = rows ?? [{ spell: "SPWM101", message: "0x13b" }];
	return g;
};

const spell = (flags = 0, effects = []) => ({
	name: "SPWI112",
	spellType: 1,
	spellLevel: 1,
	flags,
	extHeaders: [{ castingTime: 1, effects }],
});

test("no surge without surgemod or forcesurge (even on a low roll)", () => {
	const caster = makeCaster();
	const r = checkWildSurge(caster, spell(), surgeGame(rngForRoll(1)));
	assert.equal(r.surged, false);
});

test("roll <= 5 with a nonzero surgemod triggers a surge", () => {
	const caster = makeCaster({ surgemod: 10, level: 1 });
	// check = roll(5) + surgemod(10) + level(1) = 16 → row 15.
	const g = surgeGame(
		rngForRoll(5),
		Array.from({ length: 20 }, (_, i) => ({ spell: `SPWM${i}`, message: "*" })),
	);
	const r = checkWildSurge(caster, spell(), g);
	assert.equal(r.surged, true);
	assert.equal(r.check, 16);
	assert.equal(r.resRef, "SPWM15");
});

test("roll > 5 with surgemod but no forcesurge does NOT surge", () => {
	const caster = makeCaster({ surgemod: 10 });
	const r = checkWildSurge(caster, spell(), surgeGame(rngForRoll(6)));
	assert.equal(r.surged, false);
});

test("forcesurge triggers a surge regardless of the roll", () => {
	const caster = makeCaster({ forcesurge: 1, level: 1 });
	// check = roll(51) + 0 + level(1) = 52.
	const r = checkWildSurge(caster, spell(), surgeGame(rngForRoll(51)));
	assert.equal(r.surged, true);
	assert.equal(r.check, 52);
});

test("SF_HLA spells ignore wild surges", () => {
	const caster = makeCaster({ forcesurge: 1 });
	const r = checkWildSurge(caster, spell(SF.HLA), surgeGame(rngForRoll(1)));
	assert.equal(r.surged, false);
});

test("SF_TRIGGER spells ignore wild surges", () => {
	const caster = makeCaster({ forcesurge: 1 });
	const r = checkWildSurge(caster, spell(SF.TRIGGER), surgeGame(rngForRoll(1)));
	assert.equal(r.surged, false);
});

test("a taming opcode anywhere in the spell disables surges", () => {
	const caster = makeCaster({ forcesurge: 1 });
	const taming = spell(0, [{ opcode: 0x20 }]); // Cure:Death (EFFECT_TAMING)
	assert.equal(containsTamingOpcode(taming), true);
	const r = checkWildSurge(caster, taming, surgeGame(rngForRoll(1)));
	assert.equal(r.surged, false);
});

test("containsTamingOpcode false for a plain spell", () => {
	assert.equal(containsTamingOpcode(spell(0, [{ opcode: 12 }])), false);
	assert.equal(TAMING_OPCODES.has(0x101), true); // Sequencer:Create
});

test("forcesurge == 7 skips the caster-level bonus (complicated surge)", () => {
	const caster = makeCaster({ forcesurge: 7, level: 10 });
	// check = roll(50) + 0 (no level bonus) = 50.
	const r = checkWildSurge(caster, spell(), surgeGame(rngForRoll(50)));
	assert.equal(r.surged, true);
	assert.equal(r.check, 50);
});

test("chaos shield averts the surge (check forced to 0)", () => {
	const caster = makeCaster({ forcesurge: 1, chaosshield: 1, level: 1 });
	const r = checkWildSurge(caster, spell(), surgeGame(rngForRoll(50)));
	assert.equal(r.surged, false);
	assert.equal(r.check, 0);
});

test("chaos shield decrements the ChaosShieldModifier counter (op 299)", () => {
	const caster = makeCaster({ forcesurge: 1, chaosshield: 1, level: 1 });
	ensureFxqueue(caster).addEffect({
		opcode: 299,
		target: 2,
		parameter1: 3,
		parameter2: 0,
		timingMode: FX_DURATION.INSTANT_LIMITED,
		duration: 99999,
		resistance: 0,
		probabilityRangeMin: 0,
		probabilityRangeMax: 100,
		diceThrown: 0,
		diceSides: 0,
		savingThrowType: 0,
		savingThrowBonus: 0,
		isVariable: 0,
	});
	const g = surgeGame(rngForRoll(50));
	const events = [];
	g.onDisplayString = (e) => events.push(e.kind);
	checkWildSurge(caster, spell(), g);
	assert.equal(caster.fxqueue.effects[0].parameter1, 2); // 3 → 2
	assert.deepEqual(events, ["chaosShield"]);
});

test("check >= 100 is a normal cast (no surge)", () => {
	const caster = makeCaster({ forcesurge: 1, surgemod: 60, level: 1 });
	// check = 50 + 60 + 1 = 111.
	const r = checkWildSurge(caster, spell(), surgeGame(rngForRoll(50)));
	assert.equal(r.surged, false);
	assert.equal(r.check, 111);
});

test("check <= 0 is a normal cast (absurd antisurge modifier)", () => {
	const caster = makeCaster({ forcesurge: 1, surgemod: -60, level: 1 });
	// check = 5 - 60 + 1 = -54.
	const r = checkWildSurge(caster, spell(), surgeGame(rngForRoll(5)));
	assert.equal(r.surged, false);
});

test("cutscene mode suppresses surges", () => {
	const caster = makeCaster({ forcesurge: 1 });
	const g = surgeGame(rngForRoll(1));
	g.cutSceneMode = true;
	const r = checkWildSurge(caster, spell(), g);
	assert.equal(r.surged, false);
});

test("ensureSurgeTable parses the vendored wildmag.2da (100 rows, SPWM101 first)", () => {
	const g = new Game({ rng: () => 0.5 });
	ensureSurgeTable(g);
	assert.equal(g.surgeTable.length, 100);
	assert.equal(g.surgeTable[0].spell, "SPWM101");
	assert.equal(g.surgeTable[0].message, "0x13b");
	// row 99 is a hardcoded case (+AT2XLVL) — no real spell, caller aborts.
	assert.equal(g.surgeTable[98].spell, "+AT2XLVL");
});

// ── continueCast integration (CastSpell :1329) ──────────────────────────────

const setupCast = ({ surgeSpell, originalDamage = 4, surgeDamage = 99, forcesurge = 7 }) => {
	const registry = buildScriptRegistry();
	const game = new Game({ scriptRegistry: registry, rng: rngForRoll(1) });
	const map = new AreaMap({ id: "ARWSURGE" });
	game.addMap(map);
	const caster = makeCaster({ forcesurge, level: 1 });
	const pc = new Scriptable({ type: 1, scriptName: "PC" });
	pc.isPC = true;
	pc.hp = pc.hpMax = 200;
	for (const a of [caster, pc]) map.addActor(a, game);
	game.party.push(pc);
	// check = roll(1) + 0 (forcesurge==7 skips level) = 1 → surgeTable[0].
	game.surgeTable = [{ spell: "SPWM101", message: "0x13b" }];
	const mkSpell = (name, dmg) => ({
		name,
		spellType: 4,
		spellLevel: 0,
		flags: 0,
		extHeaders: [
			{
				castingTime: 1,
				effects: [{ opcode: 12, target: 2, parameter1: dmg, parameter2: 0x80000, timingMode: 1 }],
			},
		],
	});
	const spells = { SPIN938: mkSpell("SPIN938", originalDamage) };
	if (surgeSpell) spells.SPWM101 = mkSpell("SPWM101", surgeDamage);
	game.spellLoader = {
		peek: (r) => spells[r.toUpperCase()] ?? null,
		load: async (r) => spells[r.toUpperCase()] ?? null,
	};
	return { game, caster, pc };
};

test("a surge replaces the spell being cast (SpellResRef = surgeSpell.spell)", async () => {
	const { game, caster, pc } = setupCast({ surgeSpell: true });
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0));
	for (let i = 0; i < 12; i++) caster.processActions();
	const r = await p;
	assert.equal(r.ok, true);
	assert.equal(r.name, "SPWM101", "delivery reports the surge spell");
	assert.equal(pc.hp, 200 - 99, "surge spell damage applied, not the original");
});

test("a missing surge spell aborts the cast (HandleHardcodedSurge unported)", async () => {
	const { game, caster, pc } = setupCast({ surgeSpell: false });
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0));
	for (let i = 0; i < 12; i++) caster.processActions();
	const r = await p;
	assert.equal(r.ok, false);
	assert.equal(r.reason, "wild surge");
	assert.equal(pc.hp, 200, "no damage — the cast aborted");
});

test("no surge stat → the original spell casts normally", async () => {
	const { game, caster, pc } = setupCast({ surgeSpell: true, forcesurge: 0 });
	const p = castSpellNow(game, caster, "SPIN938", pc);
	await new Promise((r) => setTimeout(r, 0));
	for (let i = 0; i < 12; i++) caster.processActions();
	const r = await p;
	assert.equal(r.ok, true);
	assert.equal(r.name, "SPIN938");
	assert.equal(pc.hp, 200 - 4, "original spell damage");
});
