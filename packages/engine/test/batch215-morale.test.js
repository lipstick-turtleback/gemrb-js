// SPDX-License-Identifier: GPL-2.0-or-later
// pcf_morale / pcf_morale_break (Actor.cpp:829–870) — the morale panic/recovery
// PCF with the state-override / cutscene / ACF_OVERRIDE panic suppression.

import assert from "node:assert/strict";
import test from "node:test";
import { PanicMode } from "../src/core/Scriptable/Actor.js";
import { Actor, IE, IF, pcf_morale, pcf_morale_break } from "../src/index.js";

function mkActor(stats = {}, services = {}) {
	const a = new Actor(services);
	// record Actor::Panic calls (the recorder replaces the ported method)
	if (services.panic) a.panic = (attacker, mode, extra) => services.panic(a, attacker, mode, extra);
	a.activate();
	a.InternalFlags |= IF.INITIALIZED;
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("pcf_morale panics on low morale (Actor.cpp:845)", () => {
	const panics = [];
	const a = mkActor(
		{ [IE.IE_MORALE]: 5, [IE.IE_MORALEBREAK]: 10 },
		{ panic: (actor, attacker, mode, extra) => panics.push([mode, extra]) },
	);
	pcf_morale(a, 10, 5); // oldValue != 0, morale 5 <= break 10
	assert.equal(panics.length, 1, "panic triggered");
	assert.ok(panics[0][0] >= 1 && panics[0][0] <= 3, "panic mode 1..3");
	assert.equal(panics[0][1], true, "extra feedback");
});

test("pcf_morale state-override/cutscene/first-run suppress panic (Actor.cpp:842)", () => {
	const mk = (services) => {
		const panics = [];
		const a = mkActor(
			{ [IE.IE_MORALE]: 5, [IE.IE_MORALEBREAK]: 10 },
			{ panic: () => panics.push(1), ...services },
		);
		return { a, panics };
	};
	// state override flag+time
	let { a, panics } = mk({ game: { stateOverrideFlag: 1, stateOverrideTime: 100 } });
	pcf_morale(a, 10, 5);
	assert.equal(panics.length, 0, "state override suppresses");
	// cutscene
	({ a, panics } = mk({ inCutSceneMode: () => true }));
	pcf_morale(a, 10, 5);
	assert.equal(panics.length, 0, "cutscene suppresses");
	// first run (oldValue 0)
	({ a, panics } = mk({}));
	pcf_morale(a, 0, 5);
	assert.equal(panics.length, 0, "first run suppresses");
	// ACF_OVERRIDE current action
	({ a, panics } = mk({}));
	a.CurrentAction = { flags: 1 };
	pcf_morale(a, 10, 5);
	assert.equal(panics.length, 0, "ACF_OVERRIDE suppresses");
});

test("pcf_morale recovers from panic when morale rises (Actor.cpp:851)", () => {
	const a = mkActor({
		[IE.IE_MORALE]: 15,
		[IE.IE_MORALEBREAK]: 10,
		[IE.IE_STATE_ID]: IE.STATE_PANIC,
	});
	let cleared = 0;
	const origClear = a.clearActions.bind(a);
	a.clearActions = (...args) => {
		cleared++;
		return origClear(...args);
	};
	pcf_morale(a, 5, 15); // diff +10, recovered (15-10 <= 10) && !lowMorale
	assert.equal(a.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC, 0, "panic cleared");
	assert.equal(cleared, 1, "actions cleared");
});

test("pcf_morale clamps morale to [0,20] (Actor.cpp:833,860)", () => {
	const a = mkActor({ [IE.IE_MORALE]: -5, [IE.IE_MORALEBREAK]: 0 });
	pcf_morale(a, 0, -5);
	assert.equal(a.BaseStats[IE.IE_MORALE], 0, "negative clamps to 0");
	const b = mkActor({ [IE.IE_MORALE]: 25, [IE.IE_MORALEBREAK]: 0 });
	pcf_morale(b, 20, 25);
	assert.equal(b.BaseStats[IE.IE_MORALE], 20, "high clamps to 20");
});

test("pcf_morale_break delegates with diff (Actor.cpp:866)", () => {
	const panics = [];
	const a = mkActor(
		{ [IE.IE_MORALE]: 5, [IE.IE_MORALEBREAK]: 10 },
		{ panic: () => panics.push(1) },
	);
	// break rises 0→10: pcf_morale(actor, 0, 10) → first-run suppresses; use a
	// non-zero old via the diff path: break 5→15 gives newValue-oldValue=10
	pcf_morale_break(a, 5, 15); // pcf_morale(a, 0, 10) → oldValue 0 first run
	assert.equal(panics.length, 0, "first-run diff path suppresses");
});

test("Panic queues the flee/wander/berserk action and sets STATE_PANIC (Actor.cpp:4078–4128)", () => {
	const generated = [];
	const services = {
		generateAction: (text) => (generated.push([text]), { actionID: 1, text }),
		generateActionDirect: (text, target) => (generated.push([text, target]), { actionID: 2, text }),
		hasFeature: () => false,
	};
	const a = mkActor({}, services);
	a.verbalConstant = () => {};
	const attacker = new Actor({});
	a.panic(attacker, PanicMode.RunAway);
	assert.deepEqual(generated[0], ["RunAwayFromNoInterrupt([-1],300)", attacker]);
	assert.ok(a.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC);
	assert.equal(
		a.actionQueue[0]?.text ?? a.getNextAction?.()?.text,
		"RunAwayFromNoInterrupt([-1],300)",
	);
	// already panicked with no current action → no repeat
	a.panic(attacker, PanicMode.RunAway);
	assert.equal(generated.length, 1);
	// RunAway without an actor attacker degrades to RandomWalk
	const b = mkActor({}, services);
	b.verbalConstant = () => {};
	b.panic(null, PanicMode.RunAway);
	assert.deepEqual(generated[1], ["RandomWalk()"]);
	// Berserk sets IE_CHECKFORBERSERK, not STATE_PANIC
	const c = mkActor({}, services);
	c.verbalConstant = () => {};
	c.panic(null, PanicMode.Berserk);
	assert.deepEqual(generated[2], ["Berserk()"]);
	assert.equal(c.BaseStats[IE.IE_CHECKFORBERSERK], 3);
	assert.equal(c.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC, 0);
});

test("RAGETEXT-1: a creature in a rage says so once, not at every morale check", () => {
	const said = [];
	const a = mkActor(
		{},
		{
			displaymsg: { displayConstantStringName: (text) => said.push(text) },
			generateAction: (text) => ({ text }),
		},
	);
	a.addActionInFront = () => {};
	a.panic(null, PanicMode.Berserk, true);
	a.panic(null, PanicMode.Berserk, true);
	assert.equal(said.length, 1);
});
