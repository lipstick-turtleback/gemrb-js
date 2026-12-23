// SPDX-License-Identifier: GPL-2.0-or-later
// Pins saving-throws.md §"Build the modifier once", §"School adjustment" and the
// specialist limb against Actor.cpp:3244–3256 (AdjustSaveVsSchool),
// EffectQueue.cpp:1885–1962 (BonusAgainstCreature / BonusForParam2),
// EffectQueue.cpp:1299 (the fx_live table) and Actor.cpp:612–622. Every expected
// total below is computed by hand from the page's arithmetic; nothing replays the
// implementation, and the die/modifier inputs are literals.
import assert from "node:assert/strict";
import test from "node:test";
import { MOD_TYPE } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Actor, Effect, EffectQueue, IE } from "../../../packages/engine/src/index.js";

// Effect names are resolved by the real EffectQueue through this table; the
// numbers are arbitrary on purpose (GemRB resolves by name, so a test that
// hard-coded effects.ids numbers would pin the table, not the law).
const OP = {
	SpellResistance: 80,
	ACVsCreatureType: 81,
	SpellFocus: 82,
	Damage: 12,
	SaveVsSchoolModifier: 83,
};
const resolveEffect = (ref) => (typeof ref === "number" ? ref : (OP[ref.name] ?? -1));
const queue = (extra = {}) => new EffectQueue({ resolveEffect, ...extra });
/** A live effect record; TimingMode 0 is the first `true` in fx_live. */
const live = (fields) => Object.assign(new Effect(), { TimingMode: 0 }, fields);

/** A 2nd-edition actor with one cached spell die and a recording feedback sink. */
function scene(die = 14) {
	const shown = [];
	const actor = new Actor({
		rand: () => die,
		hasFeedback: () => true,
		getHCString: () => "Save",
		displaymsg: { displayStringName: (msg) => shown.push(msg) },
	});
	actor.fxqueue = queue();
	actor.lastSave.savingThrow[0] = die;
	actor.InternalFlags &= ~0; // keep the default flag word
	actor.Modified[IE.IE_SAVEVSSPELL] = 10;
	actor.Modified[IE.IE_LUCK] = 0;
	return { actor, shown };
}

/** Attach a SaveVsSchoolModifier record to the actor's queue. */
function school(actor, { isVariable, mode, parameter1 }) {
	actor.fxqueue.effects.length = 0;
	actor.fxqueue.effects.push(
		live({
			Opcode: OP.SaveVsSchoolModifier,
			IsVariable: isVariable,
			Parameter2: mode,
			Parameter1: parameter1,
		}),
	);
}

const incoming = (primaryType) => ({ PrimaryType: primaryType, SourceRef: "" });

test("school adjustment: replace, multiply and add are three different laws", () => {
	// Replace: a die of 14 and modifier 0 vanish; the effect's 12 is the total.
	// A port that *added* would show 26 and pass both thresholds, so the second
	// assertion (13 refuses a raw 14) is the anti-add guard.
	const replace = scene(14);
	school(replace.actor, { isVariable: 4, mode: MOD_TYPE.ABSOLUTE, parameter1: 12 });
	assert.equal(replace.actor.getSavingThrow(0, 0, incoming(4)), true);
	assert.deepEqual(replace.shown, ["Save 12"]);
	replace.actor.Modified[IE.IE_SAVEVSSPELL] = 13;
	replace.actor.lastSave.prevType = -1;
	assert.equal(replace.actor.getSavingThrow(0, 0, incoming(4)), false);

	// Multiply: 14 × 50 / 100 = 7, so equality at 7 passes and 8 does not.
	const multiply = scene(14);
	school(multiply.actor, { isVariable: 4, mode: MOD_TYPE.PERCENT, parameter1: 50 });
	multiply.actor.Modified[IE.IE_SAVEVSSPELL] = 7;
	assert.equal(multiply.actor.getSavingThrow(0, 0, incoming(4)), true);
	multiply.actor.Modified[IE.IE_SAVEVSSPELL] = 8;
	assert.equal(multiply.actor.getSavingThrow(0, 0, incoming(4)), false);
});

test("the percent product wraps unsigned: −1 × 100 is 42 949 671, not −1", () => {
	// Actor.cpp:3244–3256 multiplies an int by an ieDword, so the product is an
	// unsigned 32-bit wrap before the /100. 1 − 2 = −1 → 0xffffffff × 100 =
	// 0xffffff9c = 4294967196 → /100 = 42949671 (the page's own example).
	const { actor } = scene(1);
	school(actor, { isVariable: 4, mode: MOD_TYPE.PERCENT, parameter1: 100 });
	actor.Modified[IE.IE_SAVEVSSPELL] = 42949671;
	assert.equal(actor.getSavingThrow(0, -2, incoming(4)), true, "equality at the wrapped total");
	actor.Modified[IE.IE_SAVEVSSPELL] = 42949672;
	assert.equal(actor.getSavingThrow(0, -2, incoming(4)), false, "one past the wrapped total");
});

test("the adjustment is gated on IsVariable === the low 16 bits of the school", () => {
	// Add mode is the `else` branch: −2 lands on the raw 14 to give 12.
	const add = scene(14);
	school(add.actor, { isVariable: 4, mode: MOD_TYPE.ADDITIVE, parameter1: 0xfffffffe });
	add.actor.Modified[IE.IE_SAVEVSSPELL] = 12;
	assert.equal(add.actor.getSavingThrow(0, 0, incoming(4)), true);

	// A different school leaves the total alone: raw 14 ≥ 12 still passes.
	add.actor.Modified[IE.IE_SAVEVSSPELL] = 12;
	assert.equal(add.actor.getSavingThrow(0, 0, incoming(5)), true);

	// `ieWord(school)` truncates, so school 0x10004 still matches IsVariable 4.
	// Replacing with 12 must fail a 13 threshold — proof the record was used.
	add.actor.Modified[IE.IE_SAVEVSSPELL] = 13;
	assert.equal(add.actor.getSavingThrow(0, 0, incoming(0x10004)), false);
});

test("the specialist bonus needs a mage level, a kit outside the baseclass and the school bit", () => {
	const KIT_BASECLASS = 0x4000;
	const specialist = (mageLevel, kit) => {
		const actor = Object.create(Actor.prototype);
		actor.Modified = new Array(256).fill(0);
		actor.Modified[IE.IE_KIT] = kit;
		actor.getMageLevel = () => mageLevel;
		return actor;
	};
	// Bit (school + 5): school 4 → bit 9 → 0x200.
	assert.equal(specialist(3, 0x200).getSpecialistSaveBonus(4), 2);
	assert.equal(specialist(3, 0x200).getSpecialistSaveBonus(3), 0, "wrong school");
	// Only the *exact* KIT_BASECLASS value is excluded (Actor.cpp:618): a kit
	// word that merely carries the 0x4000 bit still earns the bonus.
	assert.equal(
		specialist(3, KIT_BASECLASS | 0x200).getSpecialistSaveBonus(4),
		2,
		"bitwise, not a mask",
	);
	assert.equal(specialist(3, KIT_BASECLASS).getSpecialistSaveBonus(4), 0, "exact baseclass kit");
	assert.equal(specialist(0, 0x200).getSpecialistSaveBonus(4), 0, "no mage level");
	assert.equal(specialist(3, 0).getSpecialistSaveBonus(4), 0, "no kit");
});

const target = (seen) => {
	const t = {
		fxqueue: queue(),
		getDruidLevel: () => 0,
		getSpecialistSaveBonus: () => 0,
		getSavingThrow: (index, modifier) => {
			seen.push([index, modifier]);
			return false;
		},
	};
	return t;
};

test("school sums match the exact Parameter2; the creature sum does not filter on it", () => {
	const seen = [];
	const t = target(seen);
	t.fxqueue.effects.push(
		live({ Opcode: OP.SpellResistance, Parameter1: 3, Parameter2: 3 }), // school 3 → +3
		live({ Opcode: OP.SpellResistance, Parameter1: 100, Parameter2: 2 }), // other school → out
		live({ Opcode: OP.SpellResistance, Parameter1: 4, Parameter2: 3, TimingMode: 3 }), // not live → out
		// Parameter1 0 is the wildcard: it applies with Parameter3 0 → 2.
		live({ Opcode: OP.ACVsCreatureType, Parameter1: 0, Parameter2: 8, Parameter3: 0 }),
		live({ Opcode: OP.ACVsCreatureType, Parameter1: 5, Parameter2: 4, Parameter3: 7 }), // race == 5 → +7
		live({ Opcode: OP.ACVsCreatureType, Parameter1: 6, Parameter2: 4, Parameter3: 9 }), // race ≠ 6 → out
	);
	const caster = { fxqueue: queue(), getStat: (stat) => (stat === IE.IE_RACE ? 5 : 0) };
	// 3 (school) + 2 (wildcard, default amount) + 7 (race hit) = 12 before focus.
	const q = queue({ getCasterObject: () => caster });
	q.checkSaves(t, { SavingThrowType: 1, PrimaryType: 3, SavingThrowBonus: 0, Opcode: 12 });
	assert.deepEqual(seen, [[0, 12]]);

	// The caster's SpellFocus for the same school is subtracted; another school is not.
	caster.fxqueue.effects.push(
		live({ Opcode: OP.SpellFocus, Parameter1: 1, Parameter2: 3 }),
		live({ Opcode: OP.SpellFocus, Parameter1: 40, Parameter2: 2 }),
	);
	seen.length = 0;
	q.checkSaves(t, { SavingThrowType: 1, PrimaryType: 3, SavingThrowBonus: 0, Opcode: 12 });
	assert.deepEqual(seen, [[0, 11]]);
});

test("an unresolved effect reference contributes zero rather than aborting the save", () => {
	const seen = [];
	const t = target(seen);
	t.fxqueue.effects.push(
		live({ Opcode: OP.SpellResistance, Parameter1: 3, Parameter2: 3 }),
		live({ Opcode: OP.ACVsCreatureType, Parameter1: 0, Parameter3: 0 }),
	);
	const q = new EffectQueue({ resolveEffect: () => -1, getCasterObject: () => null });
	q.checkSaves(t, { SavingThrowType: 1, PrimaryType: 3, SavingThrowBonus: 0, Opcode: 12 });
	assert.deepEqual(seen, [[0, 0]]);
});
