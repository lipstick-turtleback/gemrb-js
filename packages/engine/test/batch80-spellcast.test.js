// Batch 80 — Scriptable SpellCast (round 547).
// Pins Scriptable.cpp:1346–1423: level/header resolution, casting-time math
// (mental speed + casting-speed cap), glow/cfb application, force-surge
// cleanup, WMLevelMod/comment/event-flag side effects.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Actor,
	Effect,
	EffectQueue,
	FX_DURATION,
	IE,
	IE_SPL,
	Point,
	Scriptable,
	ScriptableType,
	SPLExtHeader,
	Spell,
} from "../src/index.js";

const hdr = (o = {}) => Object.assign(new SPLExtHeader(), { CastingTime: 5, RequiredLevel: 1 }, o);
const mkSpell = (o = {}) => {
	const s = new Spell();
	s.SpellType = IE_SPL.WIZARD;
	s.SpellLevel = 3;
	s.Name = "SPWI304";
	s.CastingSound = -1; // no glow sound
	s.ext_headers = [hdr()];
	Object.assign(s, o);
	return s;
};

function scene({ spl = mkSpell(), instant = false, target = null, level = 0, services = {} } = {}) {
	const queues = [];
	const eventFlags = [];
	const game = { gameTime: 1000, nextBored: 3, time: { round_size: 90 } };
	const actor = new Actor({
		game,
		getSpell: () => spl,
		setEventFlag: (f) => eventFlags.push(f),
		makeEffectQueue: () => {
			const q = new EffectQueue({ roll: () => 0 });
			queues.push(q);
			return q;
		},
		fxqueue: new EffectQueue({
			resolveEffect: (name) => ({ CastingSpeedModifier: 200, ForceSurgeModifier: 201 })[name] ?? -1,
		}),
		roll: (dice, _size, adj) => dice + adj,
		...services,
	});
	actor.getCasterLevel = () => 5;
	actor.setPos(new Point(0, 0));
	actor.SpellResRef = "SPWI304";
	return { actor, spl, queues, eventFlags, game, instant, target, level };
}

test("SpellCast: level/header resolution + duration math (Scriptable.cpp:1348–1378)", () => {
	const s = scene();
	assert.equal(s.actor.spellCast(false, null, 0), 45, "CastingTime 5 × round 90 / 10");
	assert.equal(s.actor.SpellHeader, 0);
	// explicit level picks the matching header
	s.spl.ext_headers = [hdr({ RequiredLevel: 1 }), hdr({ RequiredLevel: 5, CastingTime: 2 })];
	assert.equal(s.actor.spellCast(false, null, 5), 18);
	assert.equal(s.actor.SpellHeader, 1);
	// level 0 resolves through GetCasterLevel
	s.actor.spellCast(false, null, 0);
	assert.equal(s.actor.SpellHeader, 1, "caster level 5 → header 1");
	// instant zeroes the duration
	assert.equal(s.actor.spellCast(true, null, 5), 0);
	// non-actors always use header 0
	const door = new Scriptable(ScriptableType.ST_DOOR, {
		getSpell: () => s.spl,
		game: { time: { round_size: 90 } },
	});
	door.SpellResRef = "SPWI304";
	assert.equal(door.spellCast(false), 45);
	assert.equal(door.SpellHeader, 0);
});

test("SpellCast: mental speed + clamp + casting-speed cap (Scriptable.cpp:1360–1372)", () => {
	const s = scene();
	s.actor.Modified[IE.IE_MENTALSPEED] = 2;
	assert.equal(s.actor.spellCast(false), 27, "(5-2) × 90 / 10");
	s.actor.Modified[IE.IE_MENTALSPEED] = 50;
	assert.equal(s.actor.spellCast(false), 0, "clamped at 0");
	s.actor.Modified[IE.IE_MENTALSPEED] = 0;
	s.spl.ext_headers = [hdr({ CastingTime: 15 })];
	assert.equal(s.actor.spellCast(false), 90, "clamped at 10");
	// CastingSpeedModifier param2=2 caps below 10 instead of subtracting
	s.spl.ext_headers = [hdr({ CastingTime: 5 })];
	s.actor.fxqueue.addEffect(
		Object.assign(s.actor.fxqueue.createEffect(200, 3, 2, FX_DURATION.INSTANT_PERMANENT), {}),
	);
	assert.equal(s.actor.spellCast(false), 27, "cap 3 beats mental-speed subtraction");
});

test("SpellCast: casting glow on the caster, skipped for removal/instant (Scriptable.cpp:1381–1388)", () => {
	const s = scene({ spl: mkSpell({ CastingSound: 5 }) });
	s.actor.spellCast(false);
	// glow queue + cfb queue (+ selfqueue inside getEffectBlock)
	assert.ok(s.queues.length >= 2, "glow and cfb queues created");
	const before = s.queues.length;
	s.actor.Modified[IE.IE_AVATARREMOVAL] = 1;
	s.actor.spellCast(false);
	assert.equal(s.queues.length - before, 2, "avatar removal skips the glow queue");
	s.actor.Modified[IE.IE_AVATARREMOVAL] = 0;
	const beforeInstant = s.queues.length;
	s.actor.spellCast(true);
	assert.equal(s.queues.length - beforeInstant, 2, "instant skips the glow queue");
});

test("SpellCast: cfb applies to actor target, else to the caster (Scriptable.cpp:1390–1398)", () => {
	const applied = [];
	const s = scene({
		spl: mkSpell({
			casting_features: [Object.assign(new Effect(), { Opcode: 12, Target: 1, PrimaryType: 0 })],
			CastingFeatureCount: 1,
		}),
		services: {
			makeEffectQueue: () => {
				const q = new EffectQueue({ roll: () => 0 });
				q.addAllEffects = (target, dest) => applied.push({ target, dest });
				return q;
			},
		},
	});
	const target = new Actor();
	target.setPos(new Point(50, 60));
	s.actor.spellCast(false, target, 5);
	assert.equal(applied.at(-1).target, target, "actor target receives the cfb");
	assert.deepEqual(applied.at(-1).dest, new Point(50, 60));
	s.actor.spellCast(false, null, 5);
	assert.equal(applied.at(-1).target, s.actor, "no target → caster");
	const door = new Scriptable(ScriptableType.ST_DOOR);
	door.Pos = new Point(1, 2);
	s.actor.spellCast(false, door, 5);
	assert.equal(applied.at(-1).target, s.actor, "non-actor target → caster");
});

test("SpellCast: force-surge cleanup + side effects (Scriptable.cpp:1399–1410)", () => {
	const s = scene();
	s.actor.WMLevelMod = 7;
	s.actor.Modified[IE.IE_FORCESURGE] = 1;
	const surgeFx = s.actor.fxqueue.createEffect(201, 0, 1, FX_DURATION.INSTANT_PERMANENT);
	s.actor.fxqueue.addEffect(surgeFx);
	const queued = s.actor.fxqueue.effects.at(-1); // AddEffect copies (EffectQueue.cpp:407–415)
	s.actor.spellCast(false);
	assert.equal(s.actor.WMLevelMod, 0);
	assert.equal(queued.TimingMode, FX_DURATION.JUST_EXPIRED, "one-shot force-surge removed");
	assert.ok(s.actor.Timers.nextComment > 0, "comment timer re-armed");
	// the default "Bored Timeout" 3000 keeps party boredom (ResetCommentTime, Actor.cpp:11362)
	assert.deepEqual(s.eventFlags, [8], "EF_ACTION per cast");
	// forcesurge != 1 keeps the effect
	const s2 = scene();
	s2.actor.Modified[IE.IE_FORCESURGE] = 2;
	const fx2 = s2.actor.fxqueue.createEffect(201, 0, 1, FX_DURATION.INSTANT_PERMANENT);
	s2.actor.fxqueue.addEffect(fx2);
	const queued2 = s2.actor.fxqueue.effects.at(-1);
	s2.actor.spellCast(false);
	assert.equal(queued2.TimingMode, FX_DURATION.INSTANT_PERMANENT);
});

test("SpellCast: without a queue factory the timing path still runs (seam degradation)", () => {
	const s = scene({ services: { makeEffectQueue: () => null } });
	assert.equal(s.actor.spellCast(false), 45);
	assert.equal(s.actor.WMLevelMod, 0);
	assert.deepEqual(s.eventFlags, [8]);
});
