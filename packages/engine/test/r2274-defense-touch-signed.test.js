// SPDX-FileCopyrightText: 2026 Contributors to the GemRB.js project
//
// SPDX-License-Identifier: GPL-2.0-or-later

// r2274 (DTM-1–3): signed narrowing in GetDefense, BonusAgainstCreature and TouchAttack.
// Stats and effect parameters are ieDword upstream (Actor.h:448); a negative modifier is
// stored as its two's-complement dword and must read back as a negative int where the
// oracle converts it.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, Effect, EffectQueue, FX_DURATION, IE, IF } from "../src/index.js";

const dword = (n) => n >>> 0;

function mkActor(services = {}) {
	const a = new Actor({ rand: (lo) => lo, damageInfo: () => new Map(), ...services });
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	a.Modified = [...a.BaseStats];
	a.fxqueue = new EffectQueue({ rand: (lo) => lo, ...services });
	return a;
}
const fx = (o) => Object.assign(new Effect(), o);

test("DTM-1 GetDefense: a dword-stored negative damage-type modifier lowers defense (Actor.cpp:7221–7240)", () => {
	const a = mkActor();
	a.AC.SetNatural(10);
	a.Modified[IE.IE_ACPIERCINGMOD] = dword(-3);
	a.Modified[IE.IE_ACSLASHINGMOD] = dword(-1);
	assert.equal(a.getDefense(1), 7, "piercing: 10 + (int)0xFFFFFFFD");
	assert.equal(a.getDefense(3), 9, "slashing: 10 + (int)0xFFFFFFFF");
	assert.equal(a.getDefense(0), 10, "crushing unmodified");
});

test("DTM-2 BonusAgainstCreature: ieDword sum returned as a signed int (EffectQueue.cpp:1922–1929)", () => {
	const q = new EffectQueue();
	q.addEffect(
		fx({
			Opcode: 100,
			Parameter1: 0,
			Parameter3: dword(-3),
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	const target = mkActor();
	assert.equal(q.bonusAgainstCreature(100, target), -3, "a negative amount stays negative");
	q.addEffect(
		fx({ Opcode: 100, Parameter1: 0, Parameter3: 5, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	assert.equal(q.bonusAgainstCreature(100, target), 2, "0xFFFFFFFD + 5 wraps to 2");
	q.addEffect(
		fx({ Opcode: 100, Parameter1: 0, Parameter3: 0, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	assert.equal(
		q.bonusAgainstCreature(100, target),
		4,
		"a zero amount still counts as the default 2",
	);
});

test("DTM-3 TouchAttack: a negative critical-hit bonus is read as signed (Actor.cpp:11868)", () => {
	const caster = {
		luckyRoll: () => 17,
		getStat: (stat) => (stat === IE.IE_CRITICALHITBONUS ? dword(-2) : 0),
		getToHit: () => 0,
	};
	const target = mkActor({});
	target.services.game = { getActorByGlobalID: () => caster };
	target.services.gameData = { ...(target.services.gameData ?? {}), getMiscRule: () => 20 };
	target.getDefense = () => 100; // far out of reach: only a critical success could hit
	target.isReverseToHit = () => false;
	const pro = { ExtFlags: 0x1000000, getCaster: () => 7, form: 0 };
	assert.equal(target.touchAttack(pro), false, "17 < 20 - (-2): no critical, the roll misses");

	caster.getStat = (stat) => (stat === IE.IE_CRITICALHITBONUS ? 3 : 0);
	assert.equal(target.touchAttack(pro), true, "17 >= 20 - 3: critical success");
});
