// SPDX-License-Identifier: GPL-2.0-or-later
// OverrideActions / CheckCharmOverride / CheckConfusionOverride
// (Actor.cpp:3929–4035) — the forced-action AI (charm/berserk/confusion/
// feeblemind) with the state-override suppression gate.

import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE, IF } from "../src/index.js";

function mkActor(stats = {}, services = {}) {
	const generated = [];
	const runtime = {
		generateAction: (s) => {
			generated.push(s);
			return { actionID: 0, name: s };
		},
		isSavedTrigger: () => false,
	};
	const a = new Actor({ scriptRuntime: runtime, ...services });
	a.activate();
	a.InternalFlags |= IF.INITIALIZED;
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.stopped = 0;
	a.stop = () => {
		a.stopped++;
	};
	a.queued = [];
	a.addAction = (act) => {
		a.queued.push(act);
	};
	return { a, generated, runtime };
}

test("OverrideActions state-override gate suppresses all (Actor.cpp:4004)", () => {
	const { a, generated } = mkActor(
		{ [IE.IE_STATE_ID]: IE.STATE_FEEBLE },
		{ game: { stateOverrideFlag: 1, stateOverrideTime: 100, gameTime: 0 } },
	);
	assert.equal(a.overrideActions(), false);
	assert.equal(generated.length, 0, "no forced action under state override");
});

test("OverrideActions (Actor.cpp:4030): feeblemind forces NoAction", () => {
	const { a, generated } = mkActor(
		{ [IE.IE_STATE_ID]: IE.STATE_FEEBLE },
		{ game: { gameTime: 0 } },
	);
	a.overrideActions();
	assert.ok(generated.includes("NoAction()"), "feeblemind → NoAction");
});

test("OverrideActions berserk forces Berserk() (Actor.cpp:4010)", () => {
	const { a, generated } = mkActor(
		{ [IE.IE_STATE_ID]: IE.STATE_BERSERK, [IE.IE_CHECKFORBERSERK]: 5 },
		{ game: { gameTime: 0 } },
	);
	a.objects.LastTarget = 0;
	assert.equal(a.overrideActions(), true);
	assert.ok(generated.includes("Berserk()"), "berserk → Berserk()");
	assert.equal(a.BaseStats[IE.IE_CHECKFORBERSERK], 4, "check-for-berserk decremented");
});

test("CheckCharmOverride (Actor.cpp:3938–3967): dire charm forces AttackReevaluate", () => {
	const { a, generated, runtime } = mkActor({
		[IE.IE_STATE_ID]: IE.STATE_CHARMED,
		[IE.IE_EA]: IE.EA_CHARMEDPC,
	});
	a.BaseStats[IE.IE_EA] = IE.EA_PC; // base <= GOODCUTOFF
	a.fxqueue = { hasEffect: (ref) => (ref === "State:Charmed" ? { Parameter2: 2 } : null) };
	assert.equal(a.checkCharmOverride(runtime), true);
	assert.ok(
		generated.includes("AttackReevaluate([GOODCUTOFF],10)"),
		"dire charm → AttackReevaluate",
	);
	// regular charm (Parameter2 0) → no override
	const {
		a: b,
		generated: g2,
		runtime: rt2,
	} = mkActor({
		[IE.IE_STATE_ID]: IE.STATE_CHARMED,
		[IE.IE_EA]: IE.EA_CHARMEDPC,
	});
	b.BaseStats[IE.IE_EA] = IE.EA_PC;
	b.fxqueue = { hasEffect: () => ({ Parameter2: 0 }) };
	assert.equal(b.checkCharmOverride(rt2), false);
	assert.equal(g2.length, 0, "regular charm not overridden");
	// not charmed → false
	const { a: c, runtime: rt3 } = mkActor({ [IE.IE_EA]: IE.EA_CHARMEDPC });
	assert.equal(c.checkCharmOverride(rt3), false);
});

test("CheckConfusionOverride: attack, wander or stand (Actor.cpp:3969–3995)", () => {
	const { a, generated, runtime } = mkActor(
		{ [IE.IE_STATE_ID]: IE.STATE_CONFUSED },
		{ hasFeature: () => true }, // an EE game wanders too: its RunAwayFrom(Nearest) moved nobody
	);
	for (let i = 0; i < 200; i++) assert.equal(a.checkConfusionOverride(runtime), true);
	assert.deepEqual([...new Set(generated)].sort(), [
		"Attack([ANYONE])",
		"NoAction()",
		"RandomWalk()",
	]);
	// not confused → false
	const { a: b, runtime: rt2 } = mkActor({});
	assert.equal(b.checkConfusionOverride(rt2), false);
});
