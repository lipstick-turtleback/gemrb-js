// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the event-trigger batch + Scriptable.matchTriggerWithObject. These are
// the MatchTrigger / MatchTriggerWithObject predicates authored scripts use to
// react to game events (death, clicks, enters, attacks, ...).

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@grb/core";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { Actor, initializeIEScript, Matching, Table, TRIGGER } from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

function mkActor(stats = {}) {
	const a = new Actor({});
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

// A sender wired to a real Matching, with an area that resolves the target by ID.
function scene(target) {
	const sender = mkActor();
	sender.area = { getActorByGlobalID: (id) => (id === target?.getGlobalID() ? target : null) };
	sender.services.scriptRuntime = { matching: new Matching({ game: {} }) };
	return sender;
}
const trig = (o = {}) => ({ int0Parameter: 0, objectParameter: null, flags: 0, ...o });
const addTrig = (sender, id, param1 = 0, param2 = 0) =>
	sender.triggers.push({ triggerID: id, param1, param2, flags: 0 });

// --- matchTriggerWithObject ---

test("matchTriggerWithObject matches by triggerID + actor existence", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.entered, target.getGlobalID());
	assert.equal(sender.matchTriggerWithObject(TRIGGER.entered, null), true);
	assert.equal(sender.matchTriggerWithObject(TRIGGER.clicked, null), false, "wrong id");
	// param1 pointing at a missing actor -> no match
	const s2 = scene(target);
	addTrig(s2, TRIGGER.entered, 999999);
	assert.equal(s2.matchTriggerWithObject(TRIGGER.entered, null), false);
});

test("matchTriggerWithObject filters on param2 when param given", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.hitby, target.getGlobalID(), 5);
	assert.equal(sender.matchTriggerWithObject(TRIGGER.hitby, null, 5), true);
	assert.equal(sender.matchTriggerWithObject(TRIGGER.hitby, null, 6), false, "param2 mismatch");
	assert.equal(sender.matchTriggerWithObject(TRIGGER.hitby, null, 0), true, "param 0 wildcard");
});

// --- plain event triggers ---

test("die/wasindialog/tookdamage use MatchTrigger", () => {
	const sender = scene(mkActor());
	addTrig(sender, TRIGGER.die);
	assert.equal(handlers.die(sender, trig()), 1);
	assert.equal(handlers.wasindialog(sender, trig()), 0);
	addTrig(sender, TRIGGER.wasindialog);
	assert.equal(handlers.wasindialog(sender, trig()), 1);
	addTrig(sender, TRIGGER.tookdamage);
	assert.equal(handlers.tookdamage(sender, trig()), 1);
});

// --- object event triggers ---

test("entered/clicked/died/killed use MatchTriggerWithObject", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.entered, target.getGlobalID());
	addTrig(sender, TRIGGER.died, target.getGlobalID());
	assert.equal(handlers.entered(sender, trig()), 1);
	assert.equal(handlers.died(sender, trig()), 1);
	assert.equal(handlers.clicked(sender, trig()), 0);
	assert.equal(handlers.killed(sender, trig()), 0);
	addTrig(sender, TRIGGER.killed, target.getGlobalID());
	assert.equal(handlers.killed(sender, trig()), 1);
});

test("opened also fires on disarmfailed", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.disarmfailed, target.getGlobalID());
	assert.equal(handlers.opened(sender, trig()), 1, "disarmfailed counts as opened");
	const s2 = scene(target);
	addTrig(s2, TRIGGER.opened, target.getGlobalID());
	assert.equal(handlers.opened(s2, trig()), 1);
	assert.equal(handlers.closed(s2, trig()), 0);
});

test("hitby/heard/detected pass int0 as the param2 filter", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.hitby, target.getGlobalID(), 7);
	assert.equal(handlers.hitby(sender, trig({ int0Parameter: 7 })), 1);
	assert.equal(handlers.hitby(sender, trig({ int0Parameter: 8 })), 0);
	addTrig(sender, TRIGGER.heard, target.getGlobalID(), 0);
	assert.equal(handlers.heard(sender, trig({ int0Parameter: 0 })), 1);
});

test("attackedby marks the attacker as LastMarked", () => {
	const attacker = mkActor();
	const sender = scene(attacker);
	addTrig(sender, TRIGGER.attackedby, attacker.getGlobalID());
	const runtime = { matching: { getScriptableFromObject: () => attacker } };
	assert.equal(handlers.attackedby(sender, trig(), runtime), 1);
	assert.equal(sender.objects.LastMarked, attacker.getGlobalID());
	// no match -> no mark
	const s2 = scene(attacker);
	const r2 = { matching: { getScriptableFromObject: () => attacker } };
	assert.equal(handlers.attackedby(s2, trig(), r2), 0);
	assert.equal(s2.objects.LastMarked, 0);
});

test("joins/leaves/receivedorder object events", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.joins, target.getGlobalID());
	addTrig(sender, TRIGGER.leaves, target.getGlobalID());
	assert.equal(handlers.joins(sender, trig()), 1);
	assert.equal(handlers.leaves(sender, trig()), 1);
	assert.equal(handlers.receivedorder(sender, trig()), 0);
});

// --- integration ---

test("integration: Died evaluates through ScriptRuntime", () => {
	const layout = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
ADDITIONAL_RECT 1
EXTRA_PARAMETERS_COUNT 1
TRIGGER_POINT 1
DIALOG_IDS_COUNT 2 gender race
DIALOG_IDS_ORDER 0 2 1`;
	const source = {
		trigger: "IDS\n0x4A Died(O:Object*)\n0x23 True()",
		action: "IDS\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	const { runtime } = initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
	});
	const target = mkActor();
	const sender = mkActor();
	sender.area = { getActorByGlobalID: (id) => (id === target.getGlobalID() ? target : null) };
	sender.services.scriptRuntime = runtime;
	addTrig(sender, TRIGGER.died, target.getGlobalID());
	assert.equal(
		runtime.evaluateTrigger({ triggerID: 0x4a, objectParameter: null, flags: 0 }, sender),
		1,
	);
});
