// Pass-3 parity recheck (round 237): BG2 spell disruption. A casting actor that
// takes a damaging hit is ALWAYS interrupted (Actor.cpp:4489–4496 GetHit →
// CheckSpellDisruption :4143, `if (!third) return true` :4181 — the IWD2/EE
// concentration rolls are dead on BG2). The InterruptCasting flag is consumed
// by the cast's next SpellCore pass (GSUtils.cpp:2191–2205 InterruptSpellcasting)
// and reset at every Scriptable::Update tail (Scriptable.cpp:184).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { damageActor, Scriptable, spellCoreAction } from "@grb/sim";

const castingActor = (name = "CASTER") => {
	const a = new Scriptable({ scriptName: name });
	a.hp = a.hpMax = 20;
	a.pos = { x: 0, y: 0 };
	// An active cast (countdown in progress) — the sim's "casting" state.
	a.currentSpell = {
		resRef: "SPWI112",
		level: 0,
		target: null,
		spell: { extHeaders: [{ range: 0, target: 2 }] },
		headerIndex: -1,
		state: 5,
		pending: false,
	};
	return a;
};

test("a damaging hit on a casting actor sets InterruptCasting (Actor.cpp:4135–4137)", () => {
	const caster = castingActor();
	damageActor(caster, 5, 0, null, 0, undefined);
	assert.equal(caster.interruptCasting, true);
	assert.equal(caster.hp, 15, "the damage still lands");
});

test("a damaging hit on a NON-casting actor does not set InterruptCasting", () => {
	const actor = castingActor();
	actor.currentSpell = null; // not casting
	damageActor(actor, 5, 0, null, 0, undefined);
	assert.equal(actor.interruptCasting, false);
});

test("a zero-damage (fully resisted) hit does not disrupt — GetHit is gated on damage > 0", () => {
	const caster = castingActor();
	damageActor(caster, 0, 0, null, 0, undefined);
	assert.equal(caster.interruptCasting, false, "Actor.cpp:4489 `if (damage > 0)`");
});

test("SpellCore aborts the cast when InterruptCasting is set (GSUtils.cpp:2197)", () => {
	const owner = castingActor();
	owner.isPC = true;
	const target = new Scriptable({ scriptName: "VICTIM" });
	target.pos = { x: 10, y: 0 };
	owner.currentSpell.target = target;
	owner.interruptCasting = true;
	const world = { resolveObject: () => target, thieving: { strings: (hc) => hc } };
	const verdict = spellCoreAction(0)({ action: { objects: [] }, owner, world });
	assert.equal(verdict, "done");
	assert.equal(owner.currentSpell, null, "the cast is dropped, never delivered");
});

test("SpellCore continues the countdown when InterruptCasting is clear", () => {
	const owner = castingActor();
	const target = new Scriptable({ scriptName: "VICTIM" });
	target.pos = { x: 10, y: 0 };
	owner.currentSpell.target = target;
	owner.interruptCasting = false;
	const world = { resolveObject: () => target };
	const verdict = spellCoreAction(0)({ action: { objects: [] }, owner, world });
	assert.equal(verdict, undefined, "countdown holds the action");
	assert.ok(owner.currentSpell, "cast still in progress");
	assert.equal(owner.currentSpell.state, 4, "5 → 4 decrement");
});

test("Scriptable::Update resets InterruptCasting each tick (Scriptable.cpp:184)", () => {
	const s = new Scriptable({ scriptName: "CASTER" });
	s.interruptCasting = true;
	s.update({});
	assert.equal(s.interruptCasting, false);
});
