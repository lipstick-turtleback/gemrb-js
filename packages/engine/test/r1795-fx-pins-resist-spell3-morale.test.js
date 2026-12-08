// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 7 (plan §5.2): Protection:Spell3 (532 BG2:EE uses — the largest
// row left), Bounce:Projectile (186), MoraleBreakModifier (145), MoraleModifier (141).

import assert from "node:assert/strict";
import test from "node:test";
import { getDictionary, getTokenDictionary, resetDictionaries } from "../src/core/Interface.js";
import {
	Actor,
	BNC,
	buildFxOpcodes,
	Effect,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	GUIColors,
	HCStrings,
	IE,
	MOD_TYPE,
	OpcodeRegistry,
} from "../src/index.js";

const EFFECTS = {
	23: "MoraleModifier",
	106: "MoraleBreakModifier",
	197: "Bounce:Projectile",
	206: "Protection:Spell2",
	324: "Protection:Spell3",
};

function setup(extra = {}) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature: () => false,
		roll: () => 1,
		resolveEffect: (name) => {
			for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
			return -1;
		},
		...extra,
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

/** Target whose queue answers the STI matcher with `answer` (that matcher has its own pins). */
function targetingTarget(answer) {
	const a = new Actor({});
	const asked = [];
	a.fxqueue = {
		checkIWDTargeting: (owner, target, value, type, effect) => {
			asked.push([value, type, effect]);
			return answer;
		},
	};
	a.asked = asked;
	return a;
}

test("op 324 with a failed IWD target check returns FX_NOT_APPLIED and rewrites nothing (FXOpcodes.cpp:8219–8221)", () => {
	const reg = setup();
	const a = targetingTarget(false);
	const effect = fx({ Opcode: 324, Parameter1: 7, Parameter2: 9, Resource: "SPWI102" });
	assert.equal(reg.getOpcodeDesc(324).fn(null, a, effect), FX_RESULT.NOT_APPLIED);
	assert.equal(effect.Opcode, 324, "the effect stays Protection:Spell3");
	assert.equal(a.asked.length, 1, "the matcher was consulted once");
	assert.deepEqual(
		[a.asked[0][0], a.asked[0][1]],
		[7, 9],
		"Parameter1/Parameter2 ride in as value/type (:8219)",
	);
});

test("op 324 converts itself to Protection:Spell2 and stops when SourceRef differs (FXOpcodes.cpp:8225–8229)", () => {
	const reg = setup();
	const a = targetingTarget(true);
	const effect = fx({ Opcode: 324, Parameter1: 1, Resource: "SPWI304", SourceRef: "SPWI100" });
	assert.equal(reg.getOpcodeDesc(324).fn(null, a, effect), FX_RESULT.APPLIED);
	assert.equal(
		effect.Opcode,
		206,
		"ResolveEffect(Protection:Spell2) so a lingering copy protects without text (:8225)",
	);
});

test("op 324 shows the resisted message with the item/spell name and aborts (FXOpcodes.cpp:8231–8260)", () => {
	// FXOpcodes.cpp:8253 writes `core->GetTokenDictionary()` (Interface.cpp:2016–2019) — the
	// dictionary <TOKEN> tags resolve through, not the GetVar/SetVar one (W19-S4-03).
	resetDictionaries();
	const shown = [];
	const reg = setup({
		displayConstantStringName: (...args) => shown.push(args),
		getString: (ref) => (ref === 321 ? "Hammer of Doom" : ""),
		gameData: {
			exists: (res, cls) => cls === 1005 && res === "HAMMER", // IE_ITM_CLASS_ID
			getItem: () => ({ ItemName: 321 }),
		},
	});
	const a = targetingTarget(true);
	const effect = fx({ Opcode: 324, Resource: "HAMMER", SourceRef: "HAMMER" });
	assert.equal(
		reg.getOpcodeDesc(324).fn(null, a, effect),
		FX_RESULT.ABORT,
		"the last return is FX_ABORT so the resisted spell stops applying (:8259)",
	);
	assert.equal(
		getTokenDictionary().get("RESOURCE"),
		"Hammer of Doom",
		"the RESOURCE token carries the source's name (:8255)",
	);
	assert.equal(getDictionary().has("RESOURCE"), false, "and not the GUI dictionary");
	assert.equal(shown.length, 1);
	assert.equal(shown[0][0], HCStrings.ResResisted, "ResResisted is the string shown");
	assert.equal(shown[0][1], GUIColors.WHITE);
});

test("op 324 falls back to a spell, then to the one-char-shorter resref, before giving up (FXOpcodes.cpp:8240–8252)", () => {
	const made = [];
	const makeReg = (present) =>
		setup({
			displayConstantStringName: () => made.push(["shown"]),
			getString: () => "Sunfire",
			gameData: {
				exists: (res, cls) => present.includes(`${res}/${cls}`),
				getItem: () => ({ ItemName: 0xffffffff }),
				getSpell: () => ({ SpellName: 555 }),
			},
		});
	// spell present under the full resref
	resetDictionaries();
	makeReg(["SPWI999/1006"])
		.getOpcodeDesc(324)
		.fn(
			null,
			targetingTarget(true),
			fx({ Opcode: 324, Resource: "SPWI999", SourceRef: "SPWI999" }),
		);
	assert.equal(
		getTokenDictionary().get("RESOURCE"),
		"Sunfire",
		"the spell's SpellName reaches the token (:8245)",
	);
	assert.deepEqual(made, [["shown"]], "and the message follows it");

	made.length = 0;
	// only the 7-character form exists (the EEs' sunfire-child case)
	resetDictionaries();
	makeReg(["SPWI999/1006"])
		.getOpcodeDesc(324)
		.fn(
			null,
			targetingTarget(true),
			fx({ Opcode: 324, Resource: "SPWI999A", SourceRef: "SPWI999A" }),
		);
	assert.equal(
		getTokenDictionary().get("RESOURCE"),
		"Sunfire",
		"the 7-char truncation finds the parent spell (:8247–8252)",
	);

	// nothing exists: still FX_ABORT, but no message and no token
	made.length = 0;
	resetDictionaries();
	const ret = makeReg([])
		.getOpcodeDesc(324)
		.fn(null, targetingTarget(true), fx({ Opcode: 324, Resource: "NONE", SourceRef: "NONE" }));
	assert.equal(ret, FX_RESULT.ABORT);
	assert.deepEqual(made, [], "no message when nothing resolves (:8254)");
	assert.equal(getTokenDictionary().has("RESOURCE"), false, "and no RESOURCE token either");
});

test("op 197 Bounce:Projectile sets the projectile bounce bit through the PCF path (FXOpcodes.cpp:5800–5804)", () => {
	const reg = setup();
	const a = new Actor({});
	const fired = [];
	a.pcfRegistry = new Map([
		[IE.IE_BOUNCE, (actor, previous, value) => fired.push([previous, value])],
	]);
	assert.equal(reg.getOpcodeDesc(197).fn(null, a, fx({ Opcode: 197 })), FX_RESULT.APPLIED);
	assert.equal(
		a.getStat(IE.IE_BOUNCE) & BNC.PROJECTILE,
		BNC.PROJECTILE,
		"BNC_PROJECTILE lands in IE_BOUNCE",
	);
	assert.equal(fired.length, 1, "STAT_BIT_OR_PCF runs the PCF, so the bounce is re-evaluated");
});

test("op 106 MoraleBreakModifier mirrors the base-or-stat law with FX_PERMANENT (FXOpcodes.cpp:3635–3643)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(106);
	const base = new Actor({});
	assert.equal(
		desc.fn(
			null,
			base,
			fx({
				Opcode: 106,
				Parameter1: -5,
				Parameter2: MOD_TYPE.ADDITIVE,
				TimingMode: FX_DURATION.INSTANT_PERMANENT,
			}),
		),
		FX_RESULT.PERMANENT,
		"upstream returns FX_PERMANENT ('permanent morale break doesn't stick')",
	);
	assert.equal(base.getBase(IE.IE_MORALEBREAK), -5 >>> 0, "INSTANT_PERMANENT writes the base");

	const live = new Actor({});
	desc.fn(
		null,
		live,
		fx({
			Opcode: 106,
			Parameter1: 4,
			Parameter2: MOD_TYPE.ABSOLUTE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	assert.equal(live.getStat(IE.IE_MORALEBREAK), 4, "any other timing writes the live stat");
});

test("op 23 MoraleModifier is vetoed by berserk and by FIXED_MORALE_OPCODE (FXOpcodes.cpp:1845–1865)", () => {
	// berserk first, before the game flag is even consulted
	const berserk = new Actor({});
	berserk.stateSet(IE.STATE_BERSERK);
	assert.equal(
		setup({ hasFeature: () => true })
			.getOpcodeDesc(23)
			.fn(null, berserk, fx({ Opcode: 23, Parameter1: 5 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(berserk.getBase(IE.IE_MORALE), 0, "no morale write while berserk");

	// FIXED_MORALE_OPCODE (EE): morale is pinned to 10 on the base
	const fixed = new Actor({});
	assert.equal(
		setup({ hasFeature: (f) => f === GFFlags.FIXED_MORALE_OPCODE })
			.getOpcodeDesc(23)
			.fn(null, fixed, fx({ Opcode: 23, Parameter1: 5 })),
		FX_RESULT.NOT_APPLIED,
		"the fixed-morale branch returns FX_NOT_APPLIED (:1856)",
	);
	assert.equal(fixed.getBase(IE.IE_MORALE), 10, "BASE_SET(IE_MORALE, 10) (:1855)");
});

test("op 23 only modifies morale when ShouldModifyMorale allows it (FXOpcodes.cpp:1862–1864)", () => {
	const no = new Actor({});
	no.shouldModifyMorale = () => false;
	assert.equal(
		setup()
			.getOpcodeDesc(23)
			.fn(null, no, fx({ Opcode: 23, Parameter1: 9, Parameter2: MOD_TYPE.ADDITIVE })),
		FX_RESULT.APPLIED,
		"the return is FX_APPLIED even when the write is vetoed",
	);
	assert.equal(no.getStat(IE.IE_MORALE), 0, "nothing was written");

	const yes = new Actor({});
	let consulted = 0;
	yes.shouldModifyMorale = () => {
		consulted++;
		return true;
	};
	setup()
		.getOpcodeDesc(23)
		.fn(null, yes, fx({ Opcode: 23, Parameter1: 9, Parameter2: MOD_TYPE.ADDITIVE }));
	// Two calls: the handler asks, and the stat's PCF re-asks after the write.
	assert.ok(consulted >= 1, "ShouldModifyMorale gates the write");
	assert.equal(yes.getStat(IE.IE_MORALE), 9, "the additive write lands");
});
