// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 6 (plan §5.2): the whole `makeBaseOrStatModifier` family at once.
//
// Sixteen upstream functions share that one body (`FXOpcodes.cpp:2066–3454` — the ten
// elemental/physical resistances plus the six skill modifiers), so this file pins all
// sixteen `EffectDesc` rows against the one law:
//   `TimingMode == INSTANT_PERMANENT ? BASE_MOD(stat) : STAT_MOD(stat)`, returning
//   FX_PERMANENT either way (never APPLIED — the queue keeps them).

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	FX_DURATION,
	FX_RESULT,
	IE,
	MOD_TYPE,
	OpcodeRegistry,
} from "../src/index.js";

// fx-pin: AcidResistanceModifier ColdResistanceModifier ElectricityResistanceModifier FireResistanceModifier MagicalFireResistanceModifier MagicalColdResistanceModifier SlashingResistanceModifier CrushingResistanceModifier PiercingResistanceModifier MissilesResistanceModifier OpenLocksModifier FindTrapsModifier PickPocketsModifier FatigueModifier IntoxicationModifier TrackingModifier
// opcode → [EffectDesc name, IE stat] — the BG2:EE numbers from effects.ids.
const ROWS = new Map([
	[27, ["AcidResistanceModifier", IE.IE_RESISTACID]],
	[28, ["ColdResistanceModifier", IE.IE_RESISTCOLD]],
	[29, ["ElectricityResistanceModifier", IE.IE_RESISTELECTRICITY]],
	[30, ["FireResistanceModifier", IE.IE_RESISTFIRE]],
	[84, ["MagicalFireResistanceModifier", IE.IE_RESISTMAGICFIRE]],
	[85, ["MagicalColdResistanceModifier", IE.IE_RESISTMAGICCOLD]],
	[86, ["SlashingResistanceModifier", IE.IE_RESISTSLASHING]],
	[87, ["CrushingResistanceModifier", IE.IE_RESISTCRUSHING]],
	[88, ["PiercingResistanceModifier", IE.IE_RESISTPIERCING]],
	[89, ["MissilesResistanceModifier", IE.IE_RESISTMISSILE]],
	[90, ["OpenLocksModifier", IE.IE_LOCKPICKING]],
	[91, ["FindTrapsModifier", IE.IE_TRAPS]],
	[92, ["PickPocketsModifier", IE.IE_PICKPOCKET]],
	[93, ["FatigueModifier", IE.IE_FATIGUE]],
	[94, ["IntoxicationModifier", IE.IE_INTOXICATION]],
	[95, ["TrackingModifier", IE.IE_TRACKING]],
]);

const EFFECTS = Object.fromEntries([...ROWS].map(([op, [name]]) => [op, name]));

function registry() {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(
		buildFxOpcodes({
			hasFeature: () => false,
			resolveEffect: (name) => {
				for (const [op, [id]] of ROWS) if (id === name) return op;
				return -1;
			},
		}),
	);
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

test("all sixteen BASE_MOD/STAT_MOD rows write their own IE stat from the opcode alone", () => {
	const reg = registry();
	for (const [op, [name, stat]] of ROWS) {
		const desc = reg.getOpcodeDesc(op);
		assert.equal(desc?.name, name, `op ${op} must register ${name}`);
		const a = new Actor({});
		assert.equal(
			desc.fn(
				null,
				a,
				fx({
					Opcode: op,
					Parameter1: 23,
					Parameter2: MOD_TYPE.ADDITIVE,
					TimingMode: FX_DURATION.INSTANT_LIMITED,
				}),
			),
			FX_RESULT.PERMANENT,
			`${name} returns FX_PERMANENT`,
		);
		assert.equal(a.getStat(stat), 23, `${name} writes IE stat ${stat}`);
		// and it did not touch a neighbour (the factory closes over one stat only)
		assert.equal(a.getStat(stat + 1), 0, `${name} touches no neighbour`);
	}
});

test("INSTANT_PERMANENT routes to the base stat, everything else to the live one (FXOpcodes.cpp:2079–2089 shape)", () => {
	const reg = registry();
	for (const [op, [name, stat]] of ROWS) {
		const base = new Actor({});
		reg.getOpcodeDesc(op).fn(
			null,
			base,
			fx({
				Opcode: op,
				Parameter1: 40,
				Parameter2: MOD_TYPE.ABSOLUTE,
				TimingMode: FX_DURATION.INSTANT_PERMANENT,
			}),
		);
		assert.equal(base.getBase(stat), 40, `${name}: INSTANT_PERMANENT writes BaseStats`);
		// SetBase preserves the modified diff (Actor.cpp:2555–2571), so with a zero diff
		// both sides read 40 — the *base* write is what survives a reinit.
		assert.equal(base.getStat(stat), 40, `${name}: the live value follows the base at a zero diff`);

		const live = new Actor({});
		live.setBase(stat, 10);
		reg.getOpcodeDesc(op).fn(
			null,
			live,
			fx({
				Opcode: op,
				Parameter1: 15,
				Parameter2: MOD_TYPE.ADDITIVE,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
			}),
		);
		assert.equal(live.getStat(stat), 25, `${name}: the timed path adds to the live value`);
		if (stat !== IE.IE_INTOXICATION) {
			assert.equal(live.getBase(stat), 10, `${name}: the base is untouched by the timed path`);
		}
		// IntoxicationModifier is the exception: IE_INTOXICATION owns a PCF
		// (`pcf_intoxication`, Actor.cpp:1525–1556), so SetStat recomputes the base from
		// the live value — upstream's own refresh, not a lost write.
	}
});

test("Parameter2 is the modifier type on both paths, like every STAT_MOD family (EffectQueue.h:87–107)", () => {
	const reg = registry();
	const absolute = new Actor({});
	absolute.setStat(IE.IE_RESISTFIRE, 90);
	reg.getOpcodeDesc(30).fn(
		null,
		absolute,
		fx({
			Opcode: 30,
			Parameter1: 5,
			Parameter2: MOD_TYPE.ABSOLUTE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	assert.equal(absolute.getStat(IE.IE_RESISTFIRE), 5, "ABSOLUTE replaces instead of adding");

	const percent = new Actor({});
	percent.setBase(IE.IE_RESISTCOLD, 200); // NewStat's PERCENT reads the base (Actor.cpp:3403–3456)
	reg.getOpcodeDesc(28).fn(
		null,
		percent,
		fx({
			Opcode: 28,
			Parameter1: 50,
			Parameter2: MOD_TYPE.PERCENT,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	assert.equal(percent.getStat(IE.IE_RESISTCOLD), 100, "PERCENT scales the live value");
});

test("the sixteen rows are the complete base-or-stat family — no resistance row is served by another body", () => {
	const reg = registry();
	const names = [...ROWS.values()].map(([name]) => name);
	assert.equal(new Set(names).size, 16, "sixteen distinct names, sixteen rows");
	for (const [op, [name]] of ROWS) {
		assert.equal(reg.getOpcodeDesc(op)?.name, name);
	}
	// the FX_APPLIED resistances are deliberately NOT in this family (they have no base variant)
	const magic = reg.getOpcodeDesc(31);
	assert.equal(
		magic,
		null,
		"MagicDamageResistanceModifier (31) is registered by its own body, not this one",
	);
});
