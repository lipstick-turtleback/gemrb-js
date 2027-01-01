// Actor upstream constants that used to be read from unset services: summon kill XP
// (Actor.cpp:5634, SEX_SUMMON/EA_CONTROLLED), corpse removal after core->Time.day_size
// (Actor.cpp:5951), the fatigue clock's hour_size (Actor.cpp:3195) and Turn's control refs.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { defaultTimeStruct } from "../src/core/Core.js";
import { AreaMap } from "../src/core/Map.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("a controlled summon's kill grants party XP (Actor.cpp:5634)", () => {
	const shared = [];
	const victim = new Actor({ game: { shareXP: (xp, flags) => shared.push([xp, flags]) } });
	victim.Modified[IE.IE_XPVALUE] = 120;
	const summon = new Actor({});
	summon.Modified[IE.IE_SEX] = IE.SEX_SUMMON;
	summon.Modified[IE.IE_EA] = IE.EA_CONTROLLED;
	assert.equal(victim.processKillXP(summon, true), true);
	assert.equal(shared[0][0], 120);
	const stranger = new Actor({});
	stranger.Modified[IE.IE_EA] = IE.EA_NEUTRAL;
	assert.equal(victim.processKillXP(stranger, true), false, "an unrelated killer grants nothing");
});

test("core->Time comes from the game's TimeStruct, BG2 table when headless", () => {
	const time = defaultTimeStruct();
	assert.equal(time.hour_size, 4500, "300 s × 15 ticks");
	assert.equal(time.day_size, 4500 * 24);
	const custom = defaultTimeStruct();
	custom.round_sec = 9;
	const a = new Actor({ game: { time: custom } });
	assert.equal(a.svc().getTime(), custom, "Scriptable.svc().getTime is the game's TimeStruct");
});

test("Turn: an evil cleric controls undead via the ControlCreature effect ref (Actor.cpp:5475–5484)", () => {
	const applied = [];
	const undead = new Actor({
		applyEffect: (fx, target, caster) => applied.push([fx, target, caster]),
		gameData: { getMiscRule: () => 0 },
	});
	undead.Modified[IE.IE_GENERAL] = IE.GEN_UNDEAD;
	const created = [];
	undead.fxqueue = {
		createEffect: (ref, p1, p2, timing) => {
			created.push(ref.name);
			return { ref, p1, p2, timing };
		},
	};
	const cleric = new Actor({});
	cleric.Modified[IE.IE_ALIGNMENT] = IE.AL_LAWFUL_EVIL;
	const area = new AreaMap("turn-evil", null, { isVisibleLOS: () => true });
	area.addActor(cleric, true);
	area.addActor(undead, true);
	undead.turn(cleric, 30);
	assert.deepEqual(created, ["ControlCreature"], "control_creature_ref, not an undefined opcode");
	assert.equal(applied.length, 1);
	const [fx, target, caster] = applied[0];
	assert.equal(fx.p1, IE.GEN_UNDEAD);
	assert.equal(fx.Duration, defaultTimeStruct().round_sec * 10, "core->Time.round_sec * 10");
	assert.equal(fx.Target, 2, "FX_TARGET_PRESET");
	assert.equal(target, undead);
	assert.equal(caster, cleric);
});

test("UpdateFatigue subtracts the STAT_CON_FATIGUE bonus instead of zeroing fatigue (Actor.cpp:3204–3215)", () => {
	const columns = [];
	const a = new Actor({
		InParty: 1,
		game: { gameTime: 100 },
		gameControl: { inDialog: () => false },
		hasFeature: () => false,
		getConstitutionBonus: (column, value) => (columns.push([column, value]), 2),
	});
	a.fxqueue = { hasEffectWithParam: () => null };
	a.Timers.lastRested = 90;
	a.Timers.lastFatigueCheck = 95;
	a.Modified[IE.IE_CON] = 16;
	a.Modified[IE.IE_FATIGUE] = 5;
	a.updateFatigue();
	assert.deepEqual(columns, [[4, 16]], "hpconbon column STAT_CON_FATIGUE");
	assert.equal(a.Modified[IE.IE_FATIGUE], 3, "5 − 2, not 0");
});
