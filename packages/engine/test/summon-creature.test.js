// Interface::SummonCreature (Interface.cpp:1691–1828) on fakes: allegiance by EAM mode,
// the summon sex mark, the party's summoning limit, the XP budget loop and the unsummon
// effect copy.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { EAM, summonCreature } from "../src/core/Interface.js";

let ids = 100;
function creature(base = {}) {
	const BaseStats = { [IE.IE_SEX]: 1, [IE.IE_EA]: IE.EA_NEUTRAL, [IE.IE_XP]: 0, ...base };
	const id = ids++;
	return {
		Type: 0,
		BaseStats,
		objects: {},
		triggers: [],
		applied: [],
		circleSize: 1,
		getGlobalID: () => id,
		getStat: (s) => BaseStats[s] ?? 0,
		getBase: (s) => BaseStats[s] ?? 0,
		setBase: (s, v) => {
			BaseStats[s] = v;
		},
		setPosition(p) {
			this.Pos = new Point(p.x, p.y);
		},
		refreshEffects() {},
		addTrigger(t) {
			this.triggers.push(t);
		},
	};
}

function setup({ limit = 0, summons = 0, xp = 0 } = {}) {
	const map = {
		added: [],
		addActor(a) {
			this.added.push(a);
		},
		countSummons: () => summons,
		addVVCell() {},
	};
	const messages = [];
	const svc = {
		game: { gameTime: 0, getCurrentArea: () => map },
		gameData: {
			getCreature: () => creature({ [IE.IE_XP]: xp }),
			getSummoningLimit: () => limit,
			getScriptedAnimation: () => null,
		},
		applyEffect: (fx, target) => target.applied.push(fx),
		displayConstantString: (idx) => messages.push(idx),
	};
	return { map, svc, messages };
}

const summoner = (ea, inParty = 0) =>
	Object.assign(creature({ [IE.IE_EA]: ea }), { InParty: inParty, getCurrentArea: () => null });

test("a party member's ally summon is controlled, marked SEX_SUMMON and loses its XP value", () => {
	const { map, svc } = setup();
	const pc = summoner(IE.EA_PC, 1);
	pc.getCurrentArea = () => map;
	const fx = { clone: () => ({ copy: true }) };
	const ab = summonCreature(svc, "WOLF", "", pc, null, new Point(10, 20), EAM.SOURCEALLY, 0, fx);
	assert.equal(map.added.length, 1, "XP 0 ends the loop after one");
	assert.equal(ab.getBase(IE.IE_EA), IE.EA_CONTROLLED);
	assert.equal(ab.getBase(IE.IE_SEX), IE.SEX_SUMMON);
	assert.equal(ab.objects.LastSummoner, pc.getGlobalID());
	assert.deepEqual([ab.Pos.x, ab.Pos.y], [10, 20]);
	assert.deepEqual(ab.applied, [{ copy: true }], "a copy of the unsummon effect");
	assert.equal(pc.triggers.length, 1, "the summoner gets trigger_summoned");
});

test("an enemy's ally summon is an enemy; an enemy-mode summon from a PC turns on the party", () => {
	const { map, svc } = setup();
	const foe = summoner(255);
	foe.getCurrentArea = () => map;
	assert.equal(
		summonCreature(svc, "X", "", foe, null, new Point(0, 0), EAM.SOURCEALLY, 0, null).getBase(
			IE.IE_EA,
		),
		IE.EA_ENEMY,
	);
	const pc = summoner(IE.EA_PC, 1);
	pc.getCurrentArea = () => map;
	assert.equal(
		summonCreature(svc, "X", "", pc, null, new Point(0, 0), EAM.SOURCEENEMY, 0, null).getBase(
			IE.IE_EA,
		),
		IE.EA_ENEMY,
	);
});

test("the party's summoning limit stops the summon and says so", () => {
	const { map, svc, messages } = setup({ limit: 5, summons: 5 });
	const pc = summoner(IE.EA_PC, 1);
	pc.getCurrentArea = () => map;
	assert.equal(summonCreature(svc, "X", "", pc, null, new Point(0, 0), EAM.ALLY, 0, null), null);
	assert.equal(map.added.length, 0);
	assert.equal(messages.length, 1, "HCStrings.SummoningLimit");
});

test("the XP budget summons several creatures (Monster Summoning's level)", () => {
	const { map, svc } = setup({ xp: 100 });
	const pc = summoner(IE.EA_PC, 1);
	pc.getCurrentArea = () => map;
	summonCreature(svc, "X", "", pc, null, new Point(0, 0), EAM.ALLY, 250, null);
	assert.equal(map.added.length, 3, "250 → 150 → 50 → -50: three summoned");
});
