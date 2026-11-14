// Batch 69 — Scriptable trigger broadcast + casting-state reset (round 535).
// Pins SendTriggerToAll (Scriptable.cpp:914–927), ResetCastingState
// (Scriptable.cpp:930–939) and WildSurgeSpellMods (Actor.h:228–236,524).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Actor,
	AreaMap,
	Door,
	GA,
	makeWildSurgeMods,
	Point,
	Region,
	Scriptable,
	ScriptableType,
	Size,
	TRIGGER,
	TriggerEntry,
	WSTC,
} from "../src/index.js";

// Minimal actor for area queries: validTarget honors the GA flags under test.
const gaTarget = {
	validTarget(flags) {
		if (this.dead && flags & GA.NO_DEAD) return false;
		if (!this.scheduled && flags & GA.NO_UNSCHEDULED) return false;
		return true;
	},
};
const mkActor = (o = {}) => ({
	Pos: new Point(0, 0),
	dead: false,
	scheduled: true,
	triggers: [],
	addTrigger(entry) {
		this.triggers.push(entry);
	},
	...gaTarget,
	...o,
});

// The sender must be a real Scriptable (owns sendTriggerToAll).
class BroadcastActor extends Scriptable {
	constructor(o = {}) {
		super(ScriptableType.ST_ACTOR);
		this.dead = false;
		this.scheduled = true;
		Object.assign(this, o);
		this.clearTriggers(); // drop oncreation for clean counts
	}
	validTarget(flags) {
		return gaTarget.validTarget.call(this, flags);
	}
	getStat() {
		return 0;
	}
	getLongName() {
		return "Broadcaster";
	}
	hasMovementInProgress() {
		return false;
	}
	dump() {
		return "actor";
	}
}

test("SendTriggerToAll flag/radius law (Scriptable.cpp:916–923)", () => {
	const s = new Scriptable(ScriptableType.ST_GLOBAL);
	const calls = [];
	s.area = {
		getAllActorsInRadius(p, flags, radius) {
			calls.push({ kind: "actors", p, flags, radius });
			return [];
		},
		getScriptablesInRect(p, radius) {
			calls.push({ kind: "rect", p, radius });
			return [];
		},
		addTrigger() {},
	};
	s.Pos = new Point(7, 9);
	s.sendTriggerToAll(new TriggerEntry(TRIGGER.spellcast, 1, 2));
	assert.equal(calls.length, 2);
	assert.equal(calls[0].kind, "actors");
	assert.equal(calls[0].flags, GA.NO_DEAD | GA.NO_UNSCHEDULED);
	assert.equal(calls[0].radius, 15);
	assert.equal(calls[0].p, s.Pos);
	assert.equal(calls[1].kind, "rect");
	assert.equal(calls[1].radius, 15);
	// extraFlags OR into the actor filter only
	s.sendTriggerToAll(new TriggerEntry(TRIGGER.spellcast), GA.NO_HIDDEN);
	assert.equal(calls[2].flags, GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_HIDDEN);
});

test("SendTriggerToAll reaches actors, scriptables, area — and the sender (Scriptable.cpp:914–927)", () => {
	const m = new AreaMap("test", null, { isVisibleLOS: () => true });
	const sender = new BroadcastActor({ Pos: new Point(0, 0) });
	const near = mkActor({ Pos: new Point(10, 0) });
	const dead = mkActor({ Pos: new Point(10, 0), dead: true });
	const unscheduled = mkActor({ Pos: new Point(10, 0), scheduled: false });
	const far = mkActor({ Pos: new Point(5000, 5000) });
	m.actors.push(sender, near, dead, unscheduled, far);
	const door = new Door();
	door.clearTriggers(); // drop oncreation for clean counts
	door.BBox = new Region(new Point(-5, -5), new Size(10, 10));
	m.tileMap = { getDoors: () => [door], getContainers: () => [], getInfoPoints: () => [] };

	const entry = new TriggerEntry(TRIGGER.spellcast, 10001, 42);
	sender.area = m;
	sender.sendTriggerToAll(entry);

	assert.equal(sender.triggers.length, 1, "NOTE: currently includes the sender");
	assert.equal(near.triggers.length, 1);
	assert.equal(dead.triggers.length, 0, "GA_NO_DEAD filters the dead");
	assert.equal(unscheduled.triggers.length, 0, "GA_NO_UNSCHEDULED filters unscheduled");
	assert.equal(far.triggers.length, 0, "outside the 15ft radius");
	assert.equal(door.triggers.length, 1, "scriptables in rect receive it");
	assert.ok(m.matchTrigger(TRIGGER.spellcast, 10001), "the area itself receives it");
	for (const t of [...sender.triggers, ...near.triggers, ...door.triggers]) {
		assert.equal(t.triggerID, TRIGGER.spellcast);
		assert.equal(t.param1, 10001);
		assert.equal(t.param2, 42);
	}
});

test("SendTriggerToAll copies the entry per recipient (by-value law)", () => {
	const m = new AreaMap("test", null, { isVisibleLOS: () => true });
	const sender = new BroadcastActor();
	const near = mkActor();
	m.actors.push(sender, near);
	const door = new Door();
	door.clearTriggers(); // drop oncreation for clean counts
	door.BBox = new Region(new Point(-5, -5), new Size(10, 10));
	m.tileMap = { getDoors: () => [door], getContainers: () => [], getInfoPoints: () => [] };
	sender.area = m;
	const entry = new TriggerEntry(TRIGGER.help, 5, 6);
	entry.flags = 1;
	sender.sendTriggerToAll(entry);

	// upstream passes TriggerEntry by value — edits never leak across owners
	sender.triggers[0].flags = 99;
	sender.triggers[0].param1 = 777;
	assert.equal(near.triggers[0].flags, 1);
	assert.equal(near.triggers[0].param1, 5);
	assert.equal(door.triggers[0].flags, 1);
	assert.equal(entry.flags, 1, "the caller's entry is untouched");
	assert.equal(entry.param1, 5);
	assert.notEqual(sender.triggers[0], near.triggers[0]);
});

test("ResetCastingState initial law (Scriptable.cpp:60,930–939)", () => {
	const s = new Scriptable(ScriptableType.ST_ACTOR);
	assert.equal(s.SpellHeader, -1, "constructor resets to the -1 sentinel, not 0");
	assert.equal(s.SpellResRef, "");
	assert.ok(s.objects.LastTargetPos.isInvalid());
	assert.equal(s.objects.LastSpellTarget, 0);
	assert.equal(s.InterruptCasting, false);
});

test("ResetCastingState clears state + surge mods, keeps InterruptCasting (Scriptable.cpp:930–939)", () => {
	const s = new Scriptable(ScriptableType.ST_GLOBAL);
	s.SpellHeader = 2;
	s.SpellResRef = "SPWI112";
	s.objects.LastTargetPos = new Point(10, 20);
	s.objects.LastSpellTarget = 42;
	s.InterruptCasting = true;
	const caster = new Actor();
	Object.assign(caster.wildSurgeMods, {
		num_castings: 3,
		num_wildrolls: 2,
		projectile_id: 7,
		target_change_type: WSTC.RANDOMIZE,
		target_type: 4,
		projectile_speed_mod: 150,
		saving_throw_mod: -2,
	});
	s.resetCastingState(caster);
	assert.equal(s.SpellHeader, -1);
	assert.equal(s.SpellResRef, "");
	assert.ok(s.objects.LastTargetPos.isInvalid());
	assert.equal(s.objects.LastSpellTarget, 0);
	assert.equal(s.InterruptCasting, true, "Update() clears it, not ResetCastingState");
	assert.deepEqual(caster.wildSurgeMods, makeWildSurgeMods(), "memset zero");
	// nullptr caster arm: no crash, state still cleared
	s.SpellHeader = 1;
	s.resetCastingState();
	assert.equal(s.SpellHeader, -1);
});

test("Actor wildSurgeMods zero-init + WSTC vocabulary (Actor.h:225–236,524)", () => {
	const a = new Actor();
	assert.deepEqual(a.wildSurgeMods, {
		num_castings: 0,
		num_wildrolls: 0,
		projectile_id: 0,
		target_change_type: 0,
		target_type: 0,
		projectile_speed_mod: 0,
		saving_throw_mod: 0,
	});
	assert.equal(WSTC.SETTYPE, 1);
	assert.equal(WSTC.ADDTYPE, 2);
	assert.equal(WSTC.RANDOMIZE, 3);
	assert.notEqual(makeWildSurgeMods(), makeWildSurgeMods(), "fresh object per call");
});
