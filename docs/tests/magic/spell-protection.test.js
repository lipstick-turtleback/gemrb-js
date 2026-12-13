// SPDX-License-Identifier: GPL-2.0-or-later
// The globe laws of docs/engine/mechanics/magic/spell-protection.md, through the real opcode
// handlers and the real effect-queue gate:
//  - op 102 writes `1 << value` into IE_MINORGLOBE plus IMM_LEVEL into IE_IMMUNITY for level <= 9,
//    and nothing above (FXOpcodes.cpp:3571–3583); op 155 / op 156 refuse on a dead target and set
//    their bit-0 / whole-word marker otherwise (:5027–5048), the PCF observing the stat;
//  - absorption reads the live record: a matching `Protection:SpellLevel` record resists,
//    self-cast does not, *MagicAttack* pierces, and `Protection:SpellLevelDec` (op 201) spends one
//    use per resist (EffectQueue.cpp:786, :829–834).
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESIST,
	FX_RESULT,
	IE,
	OpcodeRegistry,
} from "../../../packages/engine/src/index.js";

/** A registry bound to the opcodes this page owns. */
function registry() {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init({
		102: "Protection:SpellLevel",
		155: "Overlay:MinorGlobe",
		156: "Overlay:ShieldGlobe",
		200: "Bounce:SpellLevel",
		201: "Protection:SpellLevelDec",
	});
	return reg;
}

/** A minimal actor the handlers can write to, recording the PCF calls. */
function target({ dead = false } = {}) {
	const pcf = [];
	const a = {
		Modified: new Array(300).fill(0),
		stateGet: () => (dead ? 1 : 0),
		getStat: (stat) => a.Modified[stat],
		stateSet() {},
		extstateSet() {},
		setSpellState() {},
		hasSpellState: () => false,
		addPortraitIcon() {},
		setOverlay() {},
	};
	// STAT_SET / STAT_SET_PCF / STAT_BIT_OR read and write `Modified` through setStat;
	// STAT_BIT_OR_PCF goes through newStat(stat, mod, MOD_TYPE.BITOR) (EffectQueue.h:96–100).
	a.setStat = (stat, value) => {
		const old = a.Modified[stat];
		a.Modified[stat] = value;
		pcf.push([stat, old, value]);
	};
	a.newStat = (stat, mod, mode) => {
		// MOD_TYPE.BITOR is 9 (Actor.js:423); any other mode here is a different law
		if (mode !== 9) throw new Error(`unexpected MOD_TYPE ${mode}`);
		a.setStat(stat, a.Modified[stat] | mod);
	};
	return { actor: a, pcf };
}

/** Dispatch one opcode through the registry's own descriptor. */
function apply(reg, opcode, actor, fx = new Effect()) {
	const desc = reg.getOpcodeDesc(opcode);
	assert.ok(desc, `opcode ${opcode} must be registered`);
	return desc.fn(null, actor, fx);
}

const fxWith = (o) => Object.assign(new Effect(), o);

test("op 102 sets bit `value` of IE_MINORGLOBE and IMM_LEVEL, and refuses above 9", () => {
	const reg = registry();
	// the documented bit indices, as literal powers of two: 0 → bit 0, 3 → bit 3, 9 → bit 9
	for (const [level, bit] of [
		[0, 1],
		[3, 8],
		[9, 512],
	]) {
		const { actor } = target();
		assert.equal(apply(reg, 102, actor, fxWith({ Parameter1: level })), FX_RESULT.APPLIED);
		assert.equal(actor.Modified[IE.IE_MINORGLOBE], bit, `level ${level} → bit ${level}`);
		assert.equal(actor.Modified[IE.IE_IMMUNITY], 4, "IMM_LEVEL (EffectQueue.h:65)");
	}
	// levels stack: two records OR their bits together
	const { actor } = target();
	apply(reg, 102, actor, fxWith({ Parameter1: 1 }));
	apply(reg, 102, actor, fxWith({ Parameter1: 2 }));
	assert.equal(actor.Modified[IE.IE_MINORGLOBE], 0b110, "bits 1 and 2");
	// 10 and above write nothing at all
	const high = target();
	assert.equal(apply(reg, 102, high.actor, fxWith({ Parameter1: 10 })), FX_RESULT.NOT_APPLIED);
	assert.equal(high.actor.Modified[IE.IE_MINORGLOBE], 0);
	assert.equal(high.actor.Modified[IE.IE_IMMUNITY], 0, "and no IMM_LEVEL either");
});

test("op 155 / op 156: dead targets are refused, live ones set their marker", () => {
	const reg = registry();
	const dead155 = target({ dead: true });
	assert.equal(apply(reg, 155, dead155.actor), FX_RESULT.NOT_APPLIED);
	assert.equal(dead155.actor.Modified[IE.IE_MINORGLOBE], 0, "a dead target keeps a clean word");

	const live155 = target();
	assert.equal(apply(reg, 155, live155.actor), FX_RESULT.APPLIED);
	assert.equal(live155.actor.Modified[IE.IE_MINORGLOBE], 1, "the bit-0 overlay marker");
	assert.deepEqual(live155.pcf, [[IE.IE_MINORGLOBE, 0, 1]], "the stat write runs the PCF");

	const dead156 = target({ dead: true });
	assert.equal(apply(reg, 156, dead156.actor), FX_RESULT.NOT_APPLIED);
	assert.equal(dead156.actor.Modified[IE.IE_SHIELDGLOBE], 0);

	const live156 = target();
	assert.equal(apply(reg, 156, live156.actor), FX_RESULT.APPLIED);
	assert.equal(live156.actor.Modified[IE.IE_SHIELDGLOBE], 1, "STAT_SET_PCF, the whole word");
});

// ── the absorption gate (EffectQueue.cpp:786, :829–834) ─────────────────────

/** A defender with a real effect queue, plus a helper that pushes protection records. */
function scene() {
	const reg = registry();
	const services = {
		opcodeFlags: (op) => reg.getOpcodeFlags(op),
		getOpcodeDesc: (op) => reg.getOpcodeDesc(op),
		resolveEffect: (ref) => reg.resolveEffect(ref),
		roll: () => 1,
		getGameTime: () => 0,
	};
	const defender = new Actor({ ...services });
	defender.fxqueue = new EffectQueue({
		...services,
		// game->GetActorByGlobalID(fx.CasterID): the self-cast arm needs the caster back
		getCasterObject: (fx) => (fx.CasterID === defender.getGlobalID() ? defender : null),
	});
	defender.fxqueue.setOwner(defender);
	// The plain record keeps the protected level in Parameter1 (Parameter2 must be 0); the
	// decrementing twin keeps it in Parameter2, with Parameter1 as the remaining uses.
	const record = (name, levelOrUses, casterId, { levelInParam2 = false, uses = 1 } = {}) =>
		defender.fxqueue.addEffect(
			fxWith({
				Opcode: reg.resolveEffect({ name, opcode: -1 }),
				Parameter1: levelInParam2 ? uses : levelOrUses,
				Parameter2: levelInParam2 ? levelOrUses : 0,
				Power: 0,
				TimingMode: FX_DURATION.INSTANT_PERMANENT,
				CasterID: casterId,
			}),
		);
	return { reg, defender, record };
}

test("a live Protection:SpellLevel record resists its level, except from the caster itself", () => {
	const self = scene();
	const d = self.defender;
	const id = d.getGlobalID();
	self.record("Protection:SpellLevel", 3, id);
	const fromSelf = d.fxqueue.checkType(d, fxWith({ Power: 3, CasterID: id }));
	assert.notEqual(fromSelf, 0, "self-cast is never resisted (`!self`)");

	// the same record does absorb the same level from anyone else
	const other = scene();
	other.record("Protection:SpellLevel", 3, 99);
	assert.equal(
		other.defender.fxqueue.checkType(other.defender, fxWith({ Power: 3, CasterID: 99 })),
		0,
		"another caster is resisted",
	);
	// a different level is untouched, and so is a level-0 effect
	const near = scene();
	near.record("Protection:SpellLevel", 3, 99);
	const at4 = near.defender.fxqueue.checkType(near.defender, fxWith({ Power: 4, CasterID: 99 }));
	assert.notEqual(at4, 0);
	const at0 = near.defender.fxqueue.checkType(near.defender, fxWith({ Power: 0, CasterID: 99 }));
	assert.notEqual(at0, 0, "Power 0 never matches (the `fx.Power &&` guard)");
});

test("MagicAttack only pierces the op-201 twin; that twin spends one use per resist", () => {
	// The plain record has no pierce guard (`!self` only, EffectQueue.cpp:786): a MagicAttack
	// spell of the same level is still absorbed. Only the decrementing twin is pierced (:829).
	const pierce = scene();
	pierce.record("Protection:SpellLevel", 3, 99);
	const plainHit = pierce.defender.fxqueue.checkType(
		pierce.defender,
		fxWith({ Power: 3, CasterID: 99, SecondaryType: 4 }),
	);
	assert.equal(plainHit, 0, "the plain level immunity absorbs even MagicAttack");
	const pierceDec = scene();
	pierceDec.record("Protection:SpellLevelDec", 3, 99, { levelInParam2: true });
	const twinHit = pierceDec.defender.fxqueue.checkType(
		pierceDec.defender,
		fxWith({ Power: 3, CasterID: 99, SecondaryType: 4 }),
	);
	assert.notEqual(twinHit, 0, "but the decrementing twin is pierced");

	const dec = scene();
	dec.record("Protection:SpellLevelDec", 3, 99, { levelInParam2: true });
	const incoming = fxWith({ Power: 3, CasterID: 99 });
	assert.equal(dec.defender.fxqueue.checkType(dec.defender, incoming), 0, "the twin resists");
	const decOp = dec.reg.resolveEffect({ name: "Protection:SpellLevelDec", opcode: -1 });
	const left = dec.defender.fxqueue.effects.filter((fx) => fx.Opcode === decOp);
	assert.equal(left.length, 1, "still one record — it is consumed, not removed");
	assert.equal(left[0].Parameter1, 0, "its single use is spent");
	// …and a record at 0 no longer resists (`DecreaseParam1OfEffect` returns false)
	const spent = dec.defender.fxqueue.checkType(dec.defender, incoming);
	assert.notEqual(spent, 0, "an empty record passes");
	// the bypass flag skips it even with a live record
	left[0].Parameter1 = 3;
	const bypassed = dec.defender.fxqueue.checkType(
		dec.defender,
		fxWith({ Power: 3, CasterID: 99, Resistance: FX_RESIST.NO_RESIST_BYPASS_BOUNCE }),
	);
	assert.notEqual(bypassed, 0, "FX_NO_RESIST_BYPASS_BOUNCE");
});

test("the twin's guard selects by Parameter2 but the decrement hits every op-201 record", () => {
	// EffectQueue.cpp:829 matches on Parameter2; DecreaseParam1OfEffect (:1823–1839) then spends
	// Parameter1 of EVERY live record of the opcode — an upstream quirk the port keeps.
	const s = scene();
	const decOp = s.reg.resolveEffect({ name: "Protection:SpellLevelDec", opcode: -1 });
	s.record("Protection:SpellLevelDec", 3, 99, { levelInParam2: true, uses: 5 });
	s.record("Protection:SpellLevelDec", 7, 99, { levelInParam2: true, uses: 2 });
	const hit = s.defender.fxqueue.checkType(s.defender, fxWith({ Power: 3, CasterID: 99 }));
	assert.equal(hit, 0, "the level-3 record resists");
	const uses = s.defender.fxqueue.effects
		.filter((fx) => fx.Opcode === decOp)
		.map((fx) => [fx.Parameter2, fx.Parameter1]);
	// 5 - 3 = 2 left on the level-3 record; 2 - 3 clamps to 0 on the level-7 one
	assert.deepEqual(
		uses,
		[
			[3, 2],
			[7, 0],
		],
		"both records lose power=3",
	);
	// the level must be in Parameter2: the same record shape with the level in Parameter1 misses
	const wrong = scene();
	wrong.record("Protection:SpellLevelDec", 3, 99);
	const p1Hit = wrong.defender.fxqueue.checkType(
		wrong.defender,
		fxWith({ Power: 3, CasterID: 99 }),
	);
	assert.notEqual(p1Hit, 0, "Parameter1 alone does not select the twin's level");
	// and the plain record ignores Parameter1 == level when Parameter2 is not 0
	const plain = scene();
	plain.record("Protection:SpellLevel", 3, 99, { levelInParam2: true });
	const p2Hit = plain.defender.fxqueue.checkType(
		plain.defender,
		fxWith({ Power: 3, CasterID: 99 }),
	);
	assert.notEqual(p2Hit, 0, "the plain record requires Parameter2 == 0");
});
