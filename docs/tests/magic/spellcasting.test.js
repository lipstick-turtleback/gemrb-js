// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	Effect,
	EffectQueue,
	IE,
	Point,
	SPLExtHeader,
	Spell,
} from "../../../packages/engine/src/index.js";

const hdr = (RequiredLevel, Range = 15, Target = 1) =>
	Object.assign(new SPLExtHeader(), { RequiredLevel, Range, Target });
const actor = {
	Type: 0,
	getGlobalID: () => 23,
	getVisualRange: () => 20,
	getCasterLevel: () => 5,
	Modified: { [IE.IE_SPELLDURATIONMODMAGE]: 150, [IE.IE_LUCK]: 1 },
};
const effect = (Opcode, Target) =>
	Object.assign(new Effect(), { Opcode, Target, Duration: 7, PrimaryType: 0 });
test("threshold scan respects ties, unsorted input, level floor and dead-target range", () => {
	const spell = new Spell();
	assert.equal(spell.getHeaderIndexFromLevel(1), -1);
	spell.ext_headers = [hdr(5), hdr(5, 25), hdr(8), hdr(3)];
	assert.deepEqual(
		[-1, 0, 4, 5, 7, 8, 90].map((l) => spell.getHeaderIndexFromLevel(l)),
		[-1, 0, 0, 1, 1, 3, 3],
	);
	assert.equal(spell.getCastingDistance(actor), 20);
	spell.ext_headers[1].Target = 3;
	assert.equal(spell.getCastingDistance(actor), 0x7fffffff);
	spell.ext_headers = [hdr(0, 7), hdr(1, 11)];
	assert.equal(spell.getCastingDistance({ Type: 2, getVisualRange: () => 20 }), 11);
});
test("casting and ability blocks run separately, with per-effect target overrides before partition", () => {
	const spell = Object.assign(new Spell(), {
		SpellType: 1,
		SpellLevel: 3,
		CastingFeatureCount: 1,
		casting_features: [effect(10, 1)],
		ext_headers: [hdr(1)],
	});
	spell.ext_headers[0].features = [
		effect(11, 1),
		effect(12, 1),
		effect(13, 0),
		effect(14, 3),
		effect(15, 1),
	];
	const applied = [],
		pos = new Point(30, 40);
	const services = {
		damageOpcode: 12,
		overrideTarget: (fx) => fx.Opcode === 12,
		makeQueue: () => new EffectQueue(),
		spellfocus: [{ stat: IE.IE_LUCK, val1: 2, val2: 4 }],
		applyEffectQueue: (q, target, owner) => {
			assert.equal(target, actor);
			assert.equal(owner, actor);
			applied.push(q.effects);
		},
	};
	assert.equal(spell.getEffectBlock(actor, pos, -1, 8, 0, services).getEffectsCount(), 0);
	const payload = spell.getEffectBlock(actor, pos, 0, 8, 73, services).effects;
	assert.deepEqual(
		applied.map((batch) => batch.map((f) => f.Opcode)),
		[[10], [11, 15]],
	);
	for (const f of applied.flat()) {
		assert.equal(f.Projectile, 0);
		assert.deepEqual([f.Pos.x, f.Pos.y], [30, 40]);
	}
	assert.deepEqual(
		payload.map((f) => [f.Opcode, f.Target, f.Projectile]),
		[
			[12, 2, 73],
			[13, 2, 73],
			[14, 3, 73],
		],
	);
	assert.equal(payload[0].SourceFlags & 0x400, 0x400);
	for (const f of [...applied.flat(), ...payload])
		assert.deepEqual(
			[f.CasterLevel, f.CasterID, f.SpellLevel, f.InventorySlot, f.Duration, f.SavingThrowBonus],
			[8, 23, 3, 65535, 10, 2],
		);
	assert.notEqual(payload[0], spell.ext_headers[0].features[1]);
});
test("simplified duration uses the block argument while caster level remains independent", () => {
	const spell = Object.assign(new Spell(), {
		Flags: 64,
		TimePerLevel: 2,
		TimeConstant: 1,
		ext_headers: [hdr(1)],
	});
	spell.ext_headers[0].features = [0, 1, 3, 4, 10].map((TimingMode) =>
		Object.assign(effect(1, 2), { TimingMode }),
	);
	const result = spell.getEffectBlock(null, new Point(), 4, 9, 0, {
		damageOpcode: 12,
		round_sec: 6,
		makeQueue: () => new EffectQueue(),
	});
	assert.deepEqual(
		result.effects.map((f) => f.Duration),
		[54, 7, 54, 54, 7],
	);
	assert.ok(result.effects.every((f) => f.CasterLevel === 9));
});
