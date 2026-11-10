// Round 58: global/per-scriptable timers, state & HP-percent status,
// area/combat counters, Exists. Laws are cited in the implementation
// (script-actions.js / script-triggers.js); these tests pin the quirky
// limbs upstream keeps: strict-< global expiry vs <= per-scriptable, the
// one-shot consume of TimerExpired, NotStateCheck ≠ negated StateCheck,
// integer HP-percent with its zero guards, and unsigned int0 wraps.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Action, Trigger } from "@grb/core";
import { buildScriptRegistry, IF_REALLYDIED } from "@grb/sim";

const reg = buildScriptRegistry({});
const trigger = (name) => reg.triggersByName.get(name.toLowerCase());
const action = (name) => reg.actionsByName.get(name.toLowerCase());

// Fake world mirroring game.js:400–410 scoping: area null/"0"/"GLOBAL"
// all collapse to GLOBAL, names and areas uppercased.
const scopeKey = (area, name) => {
	const areaKey =
		!area || area === "0" || area.toUpperCase() === "GLOBAL" ? "GLOBAL" : area.toUpperCase();
	return `${areaKey}:${String(name).toUpperCase()}`;
};
const makeWorld = (over = {}) => {
	const vars = new Map();
	return {
		gameTime: 1000,
		vars,
		setVariable(name, area, value) {
			vars.set(scopeKey(area, name), value);
		},
		getVariable(name, area) {
			return vars.get(scopeKey(area, name));
		},
		resolveObject: (ref, owner) =>
			ref === "MEPAIR" ? over.pair : ref === "MYSELF" || ref == null ? owner : null,
		...over,
	};
};
const ownerStats = (stateWord) => ({
	getStat: (id) => (id === 206 ? stateWord : 0), // STAT.STATE_ID
	stateGet: (bit) => stateWord & bit,
});

test("SetGlobalTimer stores an absolute expiry tick in the GLOBAL scope", () => {
	const world = makeWorld();
	action("SetGlobalTimer")({ action: { str0: "trap_ready", int0: 5 }, world });
	// Actions.cpp:138–145: seconds × 10 Hz tps + GameTime.
	assert.equal(world.getVariable("trap_ready", "GLOBAL"), 1000 + 50);
	assert.equal(world.getVariable("trap_ready", "0"), 1000 + 50); // same scope
});

test("Compiled global timer actions store their expiry in the encoded scope", () => {
	const world = makeWorld({ realTime: 100 });
	const first = {};
	const second = {};
	const packed = "localsPatrol";
	action("SetGlobalTimer")({ action: new Action({ str0: packed, int0: 5 }), owner: first, world });
	action("RealSetGlobalTimer")({
		action: new Action({ str0: packed, int0: 5 }),
		owner: second,
		world,
	});
	const entry = new Trigger({ rawId: 0, str0: packed });
	world.gameTime = 1051;
	world.realTime = 150;
	assert.equal(trigger("GlobalTimerExpired")({ trigger: entry, owner: first, world }), 1);
	assert.equal(trigger("RealGlobalTimerExact")({ trigger: entry, owner: second, world }), 1);
	assert.equal(trigger("RealGlobalTimerExact")({ trigger: entry, owner: first, world }), 0);
	assert.equal(world.vars.size, 0);
});

test("StartTimer parks GameTime + duration*tps on the owner's scriptTimers", () => {
	const world = makeWorld();
	const owner = {};
	action("StartTimer")({ action: { int0: 2, int1: 3 }, owner, world });
	assert.equal(owner.scriptTimers.get(2), 1000 + 30);
	// re-arm overwrites, never stacks (Scriptable.cpp:1677–1687):
	action("StartTimer")({ action: { int0: 2, int1: 1 }, owner, world });
	assert.equal(owner.scriptTimers.get(2), 1000 + 10);
});

test("StartCombatCounter is a logged no-op (upstream is the battle song)", () => {
	// Actions.cpp:1914–1919 ignores its parameter and plays the area battle
	// song; the sim has no audio model. Must still complete (R_DONE).
	assert.equal(action("StartCombatCounter")({ action: {}, owner: {}, world: makeWorld() }), "done");
});

test("GlobalTimerExpired/NotExpired: both strict, zero/missing false on both", () => {
	const expired = trigger("GlobalTimerExpired");
	const notExpired = trigger("GlobalTimerNotExpired");
	const run = (fn, value, world = makeWorld()) => {
		if (value !== undefined) world.setVariable("t", null, value);
		return fn({ trigger: { str0: "t", str1: null, int0: 0 }, world });
	};
	// Triggers.cpp:818–839: expiry 900 is behind gameTime 1000 → expired.
	assert.equal(run(expired, 900), 1);
	assert.equal(run(expired, 1001), 0);
	assert.equal(run(expired, 1000), 0); // strict <, equality is NOT expired
	assert.equal(run(expired, 0), 0); // zero timer is never valid (no ZERO_TIMER_IS_VALID)
	assert.equal(run(expired, undefined), 0); // missing never expired
	assert.equal(run(notExpired, 1001), 1);
	assert.equal(run(notExpired, 900), 0);
	assert.equal(run(notExpired, 1000), 0); // strict >, equality is NOT unexpired
	assert.equal(run(notExpired, 0), 0); // "if the timer doesn't exist or is zero, false"
	assert.equal(run(notExpired, undefined), 0);
	// scope rides str1 like the other Global-family reads:
	const world = makeWorld({ maps: [{ id: "AR0601" }] });
	world.setVariable("t", "AR0601", 900);
	assert.equal(expired({ trigger: { str0: "t", str1: "ar0601", int0: 0 }, world }), 1);
	assert.equal(expired({ trigger: { str0: "t", str1: "GLOBAL", int0: 0 }, world }), 0);
});

test("TimerExpired: <= expiry fires once and the entry is consumed", () => {
	const run = trigger("TimerExpired");
	const world = makeWorld();
	const owner = { scriptTimers: new Map([[1, 1001]]) };
	assert.equal(run({ trigger: { int0: 1 }, owner, world }), 0, "not yet");
	assert.equal(owner.scriptTimers.size, 1, "unexpired timer survives the check");
	owner.scriptTimers.set(1, 1000);
	assert.equal(run({ trigger: { int0: 1 }, owner, world }), 1, "expiry == gameTime counts (<=)");
	assert.equal(owner.scriptTimers.size, 0, "expired timers go inactive after being checked");
	assert.equal(run({ trigger: { int0: 1 }, owner, world }), 0, "one-shot consume");
	assert.equal(run({ trigger: { int0: 9 }, owner: {}, world }), 0, "missing timer id is false");
});

test("StateCheck is a bitmask over IE_STATE_ID; unresolvable target is false", () => {
	const run = trigger("StateCheck");
	const owner = { stats: ownerStats(0x0008) };
	const world = makeWorld({ pair: { stats: ownerStats(0x0008) } });
	assert.equal(run({ trigger: { int0: 0x8 }, owner, world }), 1, "empty object → sender");
	assert.equal(run({ trigger: { object: "MEPAIR", int0: 0x8 }, owner, world }), 1);
	assert.equal(run({ trigger: { int0: 0x4 }, owner, world }), 0, "other bits don't match");
	assert.equal(run({ trigger: { object: "GHOST", int0: 0x8 }, owner, world }), 0);
	assert.equal(run({ trigger: { int0: 0x8 }, owner: {}, world }), 0, "no stats → false");
});

test("NotStateCheck is NOT negated StateCheck: fires on stat & ~mask", () => {
	const run = trigger("NotStateCheck");
	const world = makeWorld();
	// Triggers.cpp:2596–2608: state 0xC outside mask 0x8 is 0x4 → true.
	assert.equal(run({ trigger: { int0: 0x8 }, owner: { stats: ownerStats(0x000c) }, world }), 1);
	assert.equal(run({ trigger: { int0: 0xc }, owner: { stats: ownerStats(0x000c) }, world }), 0);
	// an actor with NO states fails both StateCheck and NotStateCheck:
	assert.equal(run({ trigger: { int0: 0 }, owner: { stats: ownerStats(0) }, world }), 0);
	assert.equal(
		trigger("StateCheck")({ trigger: { int0: 0 }, owner: { stats: ownerStats(0) }, world }),
		0,
	);
	assert.equal(
		run({ trigger: { object: "GHOST", int0: 0x8 }, owner: { stats: ownerStats(0) }, world }),
		0,
	);
});

test("HPPercent family: integer percent with zero guards, unsigned int0", () => {
	const lt = trigger("HPPercentLT");
	const gt = trigger("HPPercentGT");
	const eq = trigger("HPPercent");
	const world = makeWorld({ pair: { hp: 50, hpMax: 100 } });
	const at = (int0) => ({ trigger: { object: "MEPAIR", int0 }, owner: {}, world });
	assert.equal(lt(at(50)), 0, "exactly 50% is not LT 50 (strict <)");
	assert.equal(lt(at(51)), 1);
	assert.equal(gt(at(50)), 0, "strict >");
	assert.equal(gt(at(49)), 1);
	assert.equal(eq(at(50)), 1, "HPPercent is the EQ arm");
	// GSUtils.cpp:121–136 truncates toward zero (integer division):
	world.pair.hp = 33;
	assert.equal(eq(at(33)), 1, "33/100 floors to 33%");
	world.pair.hp = 34;
	world.pair.hpMax = 101; // 34*100/101 = 33.66 → 33
	assert.equal(eq(at(33)), 1, "integer div floor");
	// zero guards: maxHP<1 → 0, currentHP<1 → 0 (a dead actor is 0%);
	world.pair.hp = 0;
	assert.equal(lt(at(1)), 1, "0% actor is LT any positive percent");
	world.pair.hpMax = 0;
	assert.equal(lt(at(1)), 1, "maxHP 0 reports 0%, not division noise");
	// IF_REALLYDIED reads 0 HP like GemRB zeroes the stat on death:
	const dead = { hp: 10, hpMax: 10, internalFlags: IF_REALLYDIED };
	const deadWorld = makeWorld({ pair: dead });
	assert.equal(lt({ trigger: { object: "MEPAIR", int0: 1 }, owner: {}, world: deadWorld }), 1);
	// named-but-unresolvable object: false on all arms, not the sender's %.
	assert.equal(
		lt({ trigger: { object: "GHOST", int0: 100 }, owner: { hp: 1, hpMax: 1 }, world }),
		0,
	);
	// unsigned int0 wrap (verbatim `(ieDword) int0Parameter`): −1 → huge.
	assert.equal(lt(at(-1)), 1, "negative percent wraps unsigned");
});

test("AreaCheck compares the current area name case-insensitively", () => {
	const run = trigger("AreaCheck");
	const world = { area: { name: "AR0601" } };
	assert.equal(run({ trigger: { str0: "ar0601" }, world }), 1);
	assert.equal(run({ trigger: { str0: "AR0602" }, world }), 0);
	assert.equal(run({ trigger: { str0: "" }, world }), 0);
	assert.equal(run({ trigger: { str0: "AR0601" }, world: { area: null } }), 0, "no area → false");
});

test("CombatCounter family: unsigned compares against the decaying counter", () => {
	const eq = trigger("CombatCounter");
	const gt = trigger("CombatCounterGT");
	const lt = trigger("CombatCounterLT");
	const run = (fn, int0, counter) => fn({ trigger: { int0 }, world: { combatCounter: counter } });
	assert.equal(run(eq, 5, 5), 1);
	assert.equal(run(gt, 4, 5), 1);
	assert.equal(run(lt, 4, 5), 0);
	assert.equal(run(lt, -1, 0), 1, "−1 wraps to the top of the unsigned range");
	assert.equal(run(eq, -1, 0), 0);
	assert.equal(run(eq, 0, undefined), 1, "absent counter reads 0");
});

test("Exists: resolves while the actor exists; empty object is the sender", () => {
	const run = trigger("Exists");
	const owner = { globalId: 7 };
	const world = makeWorld({ pair: { globalId: 9 } });
	assert.equal(run({ trigger: { object: "MEPAIR" }, owner, world }), 1);
	assert.equal(run({ trigger: { object: "GHOST" }, owner, world }), 0, "named but gone");
	assert.equal(run({ trigger: {}, owner, world }), 1, "empty operand defaults to Sender");
});
