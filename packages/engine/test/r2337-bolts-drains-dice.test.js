// SPDX-License-Identifier: GPL-2.0-or-later
// BOLT-1: whom a passing bolt strikes. DRAIN-CAP-1: the caps and the leftovers of a draining hit.
// DICE-SPECIAL-1: a flag in the "special" field is not a request for more dice.
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { PEF, Projectile } from "../src/core/Projectile.js";
import {
	Actor,
	buildFxOpcodes,
	DAMAGE,
	DamageFlags,
	EFFECT_FLAGS,
	Effect,
	EffectQueue,
	FX_DURATION,
	GFFlags,
	IE,
	IF,
	OpcodeRegistry,
	Point,
	ScriptableType,
} from "../src/index.js";

const fx = (fields) => Object.assign(new Effect(), fields);
const EE = (feature) => feature === GFFlags.HAS_EE_EFFECTS;

/** A bolt along the given corners, one node per pixel; `actors` are { id, x, y, circle }. */
function bolt(t, corners, actors) {
	const hits = [];
	t.mock.method(EffectQueue.prototype, "addAllEffects", (target) => hits.push(target.id));
	const pro = new Projectile({ getGameTime: () => 100 });
	pro.projectileName = "lightb";
	pro.Caster = 1;
	pro.ExtFlags = PEF.BOUNCE | PEF.CONTINUE;
	pro.effects = new EffectQueue({});
	pro.effects.checkImmunity = () => 1;
	const bodies = actors.map(({ id, x, y, circle }) => ({
		id,
		Type: ScriptableType.ST_ACTOR,
		Pos: new Point(x, y),
		getGlobalID: () => id,
		circleSize2Radius: () => circle,
	}));
	pro.area = {
		getActorByGlobalID: () => null,
		getActorsInRect: (rect) => {
			assert.ok(rect instanceof Region);
			return bodies.filter((body) => rect.pointInside(body.Pos));
		},
	};
	pro.path = [];
	for (let i = 1; i < corners.length; i++) {
		const [a, b] = [corners[i - 1], corners[i]];
		const steps = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
		for (let k = i > 1 ? 1 : 0; k <= steps; k++) {
			const point = new Point(
				Math.trunc(a[0] + ((b[0] - a[0]) * k) / steps),
				Math.trunc(a[1] + ((b[1] - a[1]) * k) / steps),
			);
			pro.path.push({ point, orient: i });
		}
	}
	return {
		hits,
		/** Fly in windows of `step` nodes that share their ends, as DoStep does. */
		fly(step) {
			const last = pro.path.length - 1;
			for (let at = 0; at < last; at += step) pro.lineTarget(at, Math.min(at + step, last) + 1);
			return hits;
		},
	};
}

test("BOLT-1: a bolt strikes everybody whose circle it crosses, once", (t) => {
	const actors = [
		{ id: 2, x: 100, y: 7, circle: 2 }, // beside the line, touched by it
		{ id: 3, x: 136, y: 0, circle: 2 }, // exactly where two ticks meet (17 × 8)
		{ id: 4, x: 160, y: 40, circle: 2 }, // out of reach
		{ id: 5, x: 200, y: 20, circle: 7 }, // a dragon, reached by many ticks
	];
	const run = bolt(
		t,
		[
			[0, 0],
			[300, 0],
		],
		actors,
	);
	assert.deepEqual(run.fly(17), [2, 3, 5]);
});

test("BOLTWALL-1: a turn of the path is no reason to strike the same creature again", (t) => {
	const run = bolt(
		t,
		[
			[0, 0],
			[200, 0],
			[0, 20],
		],
		[{ id: 2, x: 100, y: 5, circle: 3 }],
	);
	assert.deepEqual(run.fly(17), [2]);
});

test("BOLT-1: the bolt is aimed from where it starts, through its target", () => {
	const pro = new Projectile({});
	const aimed = [];
	pro.nextTarget = (point) => aimed.push(point);
	pro.area = { getActorByGlobalID: () => ({ Pos: new Point(135, 25) }) };
	pro.ExtFlags = PEF.CONTINUE;
	pro.Origin = new Point(0, 0); // the feet
	pro.Pos = new Point(14, -14); // the hand
	pro.Range = 28;
	pro.setTarget(9);
	const [end] = aimed;
	const slope = (end.y - pro.Pos.y) / (end.x - pro.Pos.x);
	assert.ok(end.x > 400, "it goes on behind the target");
	assert.ok(Math.abs(pro.Pos.y + slope * (135 - pro.Pos.x) - 25) < 1, "and passes through it");
});

/** Creatures with working effects, and a draining hit between two of them. */
function creatures() {
	const registry = new OpcodeRegistry();
	const services = {
		hasFeature: EE,
		getGameTime: () => 1000,
		defaultTicksPerSec: 15,
		getOpcodeDesc: (opcode) => registry.getOpcodeDesc(opcode),
		opcodeFlags: (opcode) => registry.getOpcodeFlags(opcode),
		resolveEffect: (ref) => registry.resolveEffect(ref),
	};
	const ctx = {
		hasFeature: EE,
		resolveEffect: (ref) => registry.resolveEffect(ref),
		applyEffect: (effect, target) => {
			effect.FirstApply = 1;
			effect.Target = 2;
			target.fxqueue.addEffect(effect);
			target.fxqueue.applyEffect(target, target.fxqueue.effects.at(-1), 1);
		},
	};
	const mk = (hp, max) => {
		const actor = new Actor({ hasFeature: EE, rand: (low) => low });
		actor.createStats();
		actor.registerDefaultPCFs();
		actor.Timers.checkHP = 0; // past the first refresh (Actor.cpp:2827)
		actor.InternalFlags |= IF.INITIALIZED | IF.USEDSAVE;
		actor.fxqueue = new EffectQueue(services);
		actor.fxqueue.setOwner(actor);
		for (const [stat, value] of [
			[IE.IE_MAXHITPOINTS, max],
			[IE.IE_HITPOINTS, hp],
		]) {
			actor.BaseStats[stat] = value;
			actor.Modified[stat] = value;
		}
		return actor;
	};
	registry.registerOpcodes(buildFxOpcodes(ctx));
	registry.init({ 18: "MaximumHPModifier" }, { hasFeature: EE });
	const drain = (caster, target, amount, flags, duration) => {
		const handler = buildFxOpcodes({ ...ctx, getCasterObject: () => caster }).find(
			(desc) => desc.name === "Damage",
		);
		const effect = fx({
			Parameter1: amount,
			Parameter2: DAMAGE.DAMAGE_MAGIC << 16,
			IsVariable: flags,
			Duration: duration,
			SourceRef: "SPWI119A",
		});
		handler.fn(caster, target, effect);
	};
	const hp = (actor) => [actor.getBase(IE.IE_HITPOINTS) | 0, actor.getStat(IE.IE_MAXHITPOINTS) | 0];
	return { mk, drain, hp, registry };
}

const { DrainFromTarget, DrainFromTargetNC, DrainFromSource, CapToTarget, CapToSource } =
	DamageFlags;

test("DRAIN-CAP-1: an unhurt drainer still hurts, and is not healed beyond the maximum", () => {
	const { mk, drain, hp } = creatures();
	const [sarevok, victim] = [mk(30, 30), mk(50, 50)];
	drain(sarevok, victim, 6, DrainFromTarget | CapToTarget, 0); // SW2H16, the vampires
	assert.deepEqual(
		[hp(sarevok), hp(victim)],
		[
			[30, 30],
			[44, 50],
		],
	);
});

test("DRAIN-CAP-1: bit 6 takes no more than the target has, bit 7 no more than the drainer lacks", () => {
	const { mk, drain, hp } = creatures();
	const [caster, victim] = [mk(10, 30), mk(5, 50)];
	victim.BaseStats[IE.IE_MINHITPOINTS] = 2;
	victim.Modified[IE.IE_MINHITPOINTS] = 2;
	drain(caster, victim, 20, DrainFromTarget | CapToTarget, 0);
	assert.deepEqual(
		[hp(caster), hp(victim)],
		[
			[13, 30],
			[2, 50],
		],
	);
	const other = mk(50, 50);
	drain(caster, other, 40, DrainFromTarget | CapToSource, 0);
	assert.deepEqual(
		[hp(caster), hp(other)],
		[
			[30, 30],
			[33, 50],
		],
	);
});

test("DRAIN-CAP-1: The Vampire's Revenge hurts its wielder and heals the target", () => {
	const { mk, drain, hp } = creatures();
	const flags = DrainFromTarget | DrainFromSource | CapToTarget | CapToSource; // SW1H19, 0xc3
	const [wielder, target] = [mk(30, 30), mk(20, 50)];
	drain(wielder, target, 7, flags, 0);
	assert.deepEqual(
		[hp(wielder), hp(target)],
		[
			[23, 30],
			[27, 50],
		],
	);
	const nearlyWell = mk(48, 50);
	drain(wielder, nearlyWell, 7, flags, 0);
	assert.deepEqual(
		[hp(wielder), hp(nearlyWell)],
		[
			[21, 30],
			[50, 50],
		],
	);
});

test("DRAIN-CAP-1: what is left over stays for a while; only the largest counts", () => {
	const { mk, drain, hp, registry } = creatures();
	const caster = mk(3, 4); // IESDP's own example, opcode 12
	const victim = mk(50, 50);
	const flags = DrainFromTargetNC | CapToTarget;
	drain(caster, victim, 4, flags, 60);
	assert.deepEqual(hp(caster), [7, 7]);
	drain(caster, victim, 4, flags, 60);
	assert.deepEqual(hp(caster), [8, 8]);
	drain(caster, victim, 4, flags, 60);
	assert.deepEqual(hp(caster), [8, 8], "never beyond");
	assert.deepEqual(hp(victim), [38, 50], "though each one hurts");
	const kept = caster.fxqueue.effects.filter(
		(effect) => effect.Opcode === registry.resolveEffect("MaximumHPModifier"),
	);
	assert.equal(kept.length, 3);
	for (const effect of kept) {
		assert.equal(effect.Parameter2, 6);
		assert.notEqual(effect.TimingMode, FX_DURATION.INSTANT_PERMANENT);
		assert.equal(effect.SourceRef, "SPWI119A");
	}
	const hurt = mk(1, 20);
	drain(hurt, victim, 4, flags, 60);
	assert.deepEqual(hp(hurt), [5, 20]);
	assert.equal(hurt.fxqueue.effects.length, 0, "nothing left over, nothing kept");
});

test("DICE-SPECIAL-1: flags add no dice in the Enhanced Editions", () => {
	const rolled = (hasFeature) => {
		const queue = new EffectQueue({
			opcodeFlags: () => EFFECT_FLAGS.DICED,
			roll: (dice) => dice,
			hasFeature,
		});
		const fireball = fx({ DiceThrown: 10, DiceSides: 6, CasterLevel: 10, IsVariable: 0x100 });
		queue.checkLevel(null, fireball);
		return fireball.Parameter1;
	};
	assert.equal(rolled(EE), 10);
	assert.equal(
		rolled(() => false),
		20,
		"the older games keep upstream's rule",
	);
});
