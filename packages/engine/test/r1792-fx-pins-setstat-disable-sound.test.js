// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 4 (plan §5.2): PlaySound (3,365 uses — the matrix's top row),
// Stat:SetStat (349), DisableButton (278) and DisableCasting (243).

import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	FX_RESULT,
	IE,
	MOD_TYPE,
	OpcodeRegistry,
	Point,
} from "../src/index.js";

const EFFECTS = {
	111: "DamageBonusModifier2",
	144: "DisableButton",
	145: "DisableCasting",
	174: "PlaySound",
	318: "Stat:SetStat",
};

function setup(extra = {}) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature: () => false,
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

test("op 174 PlaySound plays on the Hits channel, Spatial for a target and ScreenAction for none (FXOpcodes.cpp:5299–5316)", () => {
	const calls = [];
	const reg = setup({ playSound: (...args) => calls.push(args) });
	const desc = reg.getOpcodeDesc(174);
	assert.equal(desc.name, "PlaySound");

	const target = new Actor({});
	target.Pos = new Point(120, 240);
	assert.equal(
		desc.fn(null, target, fx({ Opcode: 174, Resource: "GOT01" })),
		FX_RESULT.NOT_APPLIED,
		"an instant sound must not stick in the queue (:5313)",
	);
	assert.equal(calls[0][0], "GOT01");
	assert.deepEqual(calls[0][1], target.Pos, "the effect plays at the target's own position");
	assert.deepEqual(
		calls[0].slice(2),
		[AudioPreset.SPATIAL, SFXChannel.HITS],
		"target ⇒ Spatial preset, Hits channel",
	);

	calls.length = 0;
	desc.fn(null, null, fx({ Opcode: 174, Resource: "GOT02" }));
	assert.deepEqual(
		calls[0],
		["GOT02", undefined, AudioPreset.SCREEN_ACTION, SFXChannel.HITS],
		"no target ⇒ ScreenAction preset",
	);

	// a dead target is silent (:5303–5305)
	calls.length = 0;
	const dead = new Actor({});
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(desc.fn(null, dead, fx({ Opcode: 174, Resource: "GOT03" })), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(calls, [], "STATE_DEAD short-circuits before the audio call");
});

test("op 318 Stat:SetStat writes the low word's stat with the high word's modifier type (FXOpcodes.cpp:8128–8155)", () => {
	const reg = setup();
	const a = new Actor({});
	const desc = reg.getOpcodeDesc(318);
	// Parameter2 = type << 16 | stat, both ieWord (:8132–8133)
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 318, Parameter1: 1000, Parameter2: IE.IE_XP })),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_XP), 1000, "type 0 = MOD_ADDITIVE against a zero base");

	const b = new Actor({});
	b.setStat(IE.IE_XP, 100, 0);
	desc.fn(
		null,
		b,
		fx({ Opcode: 318, Parameter1: 50, Parameter2: (MOD_TYPE.ADDITIVE << 16) | IE.IE_XP }),
	);
	assert.equal(b.getStat(IE.IE_XP), 150, "ADDITIVE adds to the live value");
	desc.fn(
		null,
		b,
		fx({ Opcode: 318, Parameter1: 33, Parameter2: (MOD_TYPE.ABSOLUTE << 16) | IE.IE_XP }),
	);
	assert.equal(b.getStat(IE.IE_XP), 33, "ABSOLUTE replaces it");
});

test("op 318 refuses 256–386 and above 400, maps 400 to encumbrance (FXOpcodes.cpp:8135–8147)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(318);
	const a = new Actor({});
	const before = a.Modified.slice();
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 318, Parameter1: 5, Parameter2: 300 })),
		FX_RESULT.NOT_APPLIED,
		"the port supports only the 256 real stats, plus the 387+ remap window (:8135–8138)",
	);
	assert.deepEqual(a.Modified, before, "no stat changed on the refused range");

	const b = new Actor({});
	assert.equal(
		desc.fn(null, b, fx({ Opcode: 318, Parameter1: 42, Parameter2: 400 })),
		FX_RESULT.APPLIED,
		"400 is the encumbrance alias (:8141–8142)",
	);
	assert.equal(b.getStat(IE.IE_ENCUMBRANCE), 42);
});

test("op 318 rewrites 387+ into the DamageBonusModifier2 dispatch with the mapped stat (FXOpcodes.cpp:8143–8148)", () => {
	const reg = setup();
	const a = new Actor({});
	const effect = fx({ Opcode: 318, Parameter1: 7, Parameter2: 387 });
	const ret = reg.getOpcodeDesc(318).fn(null, a, effect);
	assert.ok(
		ret === FX_RESULT.APPLIED || ret === FX_RESULT.PERMANENT,
		"the call is forwarded, so the return value is fx_damage_bonus_modifier2's own",
	);
	assert.equal(effect.Opcode, 111, "the effect becomes DamageBonusModifier2 (:8146)");
	assert.equal(
		effect.Parameter2,
		4,
		"damage_mod_map[0] = 4 — the map is {4,2,9,3,1,8,6,5,10,7,11,12,13} (:8131)",
	);
});

test("op 144 DisableButton sets 1 << Parameter2 and skips 6+ on an IWD book (FXOpcodes.cpp:4669–4692)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(144);

	const bg2 = new Actor({});
	bg2.spellbook = { isIWDSpellBook: () => false };
	desc.fn(null, bg2, fx({ Opcode: 144, Parameter2: 3 }));
	assert.equal(
		bg2.getStat(IE.IE_DISABLEDBUTTON) & (1 << 3),
		1 << 3,
		"the BG2 branch has no upper limit",
	);

	const iwd = new Actor({});
	iwd.spellbook = { isIWDSpellBook: () => true };
	desc.fn(null, iwd, fx({ Opcode: 144, Parameter2: 6 }));
	assert.equal(
		iwd.getStat(IE.IE_DISABLEDBUTTON) & (1 << 6),
		0,
		"IWD2's flexible bar only has 0–5 (:4680–4682)",
	);
	desc.fn(null, iwd, fx({ Opcode: 144, Parameter2: 5 }));
	assert.equal(
		iwd.getStat(IE.IE_DISABLEDBUTTON) & (1 << 5),
		1 << 5,
		"5 is still inside the IWD2 range",
	);
});

test("op 144 raises EF_ACTION only on the first apply of an uncontrollable actor (FXOpcodes.cpp:4686–4689)", () => {
	const flags = [];
	const reg = setup({ setEventFlag: (f) => flags.push(f) });
	const desc = reg.getOpcodeDesc(144);
	const make = (ea) => {
		const a = new Actor({});
		a.spellbook = { isIWDSpellBook: () => false };
		a.setStat(IE.IE_EA, ea, 0);
		return a;
	};
	// The test is `GetStat(IE_EA) < EA_CONTROLLABLE` — numeric, and EA is *not* ordered by
	// friendliness (EA_ENEMY is 255, EA_CONTROLLABLE 15), so 2 passes and 15/255 do not.
	desc.fn(null, make(2), fx({ Opcode: 144, Parameter2: 1, FirstApply: 1 }));
	assert.deepEqual(flags, [8], "FirstApply + EA below EA_CONTROLLABLE raises EF_ACTION (8)");
	flags.length = 0;
	desc.fn(null, make(2), fx({ Opcode: 144, Parameter2: 1, FirstApply: 0 }));
	assert.deepEqual(flags, [], "a re-apply does not raise it again");
	desc.fn(null, make(IE.EA_CONTROLLABLE), fx({ Opcode: 144, Parameter2: 1, FirstApply: 1 }));
	assert.deepEqual(flags, [], "EA_CONTROLLABLE itself is not < EA_CONTROLLABLE (strict compare)");
	desc.fn(null, make(IE.EA_ENEMY), fx({ Opcode: 144, Parameter2: 1, FirstApply: 1 }));
	assert.deepEqual(flags, [], "EA_ENEMY (255) is above the controlling line");
});

test("op 145 DisableCasting maps Parameter2 through the BG2 table and the IWD2 one (FXOpcodes.cpp:4700–4738)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(145);
	// BG2: -1 → 1 (item), 0 → 4 (mage), 1 → 2 (cleric), 2 → 8 (innate), 3 → 16 (class)
	for (const [parameter2, bit] of [
		[-1, 1],
		[0, 4],
		[1, 2],
		[2, 8],
		[3, 16],
	]) {
		const a = new Actor({});
		a.spellbook = { isIWDSpellBook: () => false, getKnownSpellsCount: () => 0 };
		desc.fn(null, a, fx({ Opcode: 145, Parameter2: parameter2 }));
		assert.equal(a.getStat(IE.IE_CASTING) & bit, bit, `BG2 Parameter2 ${parameter2} → bit ${bit}`);
	}
	// IWD2: index 0..6 → {1, 14, 6, 2, 4, 8, 16}
	for (const [parameter2, bit] of [
		[-1, 1],
		[0, 14],
		[1, 6],
		[2, 2],
	]) {
		const a = new Actor({});
		a.spellbook = { isIWDSpellBook: () => true };
		a.getBookMask = () => 0;
		desc.fn(null, a, fx({ Opcode: 145, Parameter2: parameter2 }));
		assert.equal(a.getStat(IE.IE_CASTING) & bit, bit, `IWD2 Parameter2 ${parameter2} → bit ${bit}`);
	}
	// tmp >= 7 writes nothing (Parameter2 6 and above on the BG2 table)
	const high = new Actor({});
	high.spellbook = { isIWDSpellBook: () => false, getKnownSpellsCount: () => 0 };
	desc.fn(null, high, fx({ Opcode: 145, Parameter2: 6 }));
	assert.equal(high.getStat(IE.IE_CASTING), 0, "tmp = 7 falls outside the six-entry table");
});

test("op 145 warns about a disabled mage and raises EF_ACTION on first apply (FXOpcodes.cpp:4727–4736)", () => {
	const flags = [];
	const warnings = [];
	const reg = setup({
		setEventFlag: (f) => flags.push(f),
		displayConstantStringName: (...args) => warnings.push(args),
	});
	const a = new Actor({});
	a.spellbook = {
		isIWDSpellBook: () => false,
		getKnownSpellsCount: (type) => (type === 1 ? 2 : 0),
	};
	a.setStat(IE.IE_EA, 2, 0); // below EA_CONTROLLABLE (15), so the warning branch is reachable
	reg.getOpcodeDesc(145).fn(null, a, fx({ Opcode: 145, Parameter2: 0, FirstApply: 1 }));
	assert.equal(
		warnings.length,
		1,
		"a known mage spellbook makes the mage-spells warning fire (:4729–4731)",
	);
	assert.deepEqual(flags, [8]);

	// Parameter2 1 (cleric) never warns, even with known spells
	warnings.length = 0;
	reg.getOpcodeDesc(145).fn(null, a, fx({ Opcode: 145, Parameter2: 1, FirstApply: 1 }));
	assert.equal(warnings.length, 0);
});
