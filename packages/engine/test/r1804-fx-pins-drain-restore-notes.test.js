// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 16 (plan §5.2): DrainSpells (244), RestoreSpells (261),
// RemoveMapNote (254), Bounce:SpellLevel (199) and DetectAlignment (115).
//
// fx-pin: DrainSpells RestoreSpells RemoveMapNote Bounce:SpellLevel DetectAlignment

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	BNC,
	buildFxOpcodes,
	Effect,
	FX_RESULT,
	HCStrings,
	IE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	OpcodeRegistry,
	PI,
} from "../src/index.js";

const EFFECTS = {
	115: "DetectAlignment",
	199: "Bounce:SpellLevel",
	244: "DrainSpells",
	254: "RemoveMapNote",
	261: "RestoreSpells",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
	return -1;
};

// `wrap()` closes over the ctx buildFxOpcodes creates (handlers.js:5843), so a
// test that needs a seam builds its own registry.
function setup(ctx = {}) {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes({ resolveEffect, hasFeature: () => false, ...ctx }));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

test("op 244 DrainSpells depletes Parameter1 spells of the chosen type (FXOpcodes.cpp:6989)", () => {
	const reg = setup();
	const calls = [];
	let remaining = 3;
	const a = new Actor({});
	a.spellbook = {
		depleteSpell: (type) => {
			calls.push(type);
			if (remaining <= 0) return false;
			remaining--;
			return true;
		},
	};

	assert.equal(
		reg.getOpcodeDesc(244).fn(null, a, fx({ Opcode: 244, Parameter1: 5, Parameter2: 0 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(
		calls,
		[IE_SPELL_TYPE_WIZARD, IE_SPELL_TYPE_WIZARD, IE_SPELL_TYPE_WIZARD, IE_SPELL_TYPE_WIZARD],
		"Parameter2 0 = wizard; the loop stops on the first failed deplete",
	);
	assert.equal(IE_SPELL_TYPE_WIZARD, 1, "Spellbook.h:50–51");
	assert.equal(IE_SPELL_TYPE_PRIEST, 0);

	calls.length = 0;
	remaining = 1;
	reg.getOpcodeDesc(244).fn(null, a, fx({ Opcode: 244, Parameter1: 5, Parameter2: 1 }), {});
	assert.deepEqual(calls, [IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_PRIEST], "Parameter2 ≠ 0 = priest");
});

test("op 244 terminates on an adversarial Parameter1 (rule 21) — the book bounds the loop", () => {
	const reg = setup();
	let calls = 0;
	const a = new Actor({});
	a.spellbook = {
		depleteSpell: () => {
			calls++;
			return calls <= 2; // the third call fails
		},
	};
	// `ieDword i = Parameter1; while (i--)` would spin ~4e9 times if the book never
	// ran dry; upstream relies on DepleteSpell returning false, and so do we.
	reg.getOpcodeDesc(244).fn(null, a, fx({ Opcode: 244, Parameter1: 0xffffffff }), {});
	assert.equal(calls, 3, "two successful depletes, then the failing one that breaks");
});

test("op 261 RestoreSpells forwards both parameters to Actor.RestoreSpellLevel (FXOpcodes.cpp:7250)", () => {
	const reg = setup();
	const seen = [];
	const a = new Actor({});
	a.restoreSpellLevel = (...args) => seen.push(args);
	assert.equal(
		reg.getOpcodeDesc(261).fn(null, a, fx({ Opcode: 261, Parameter1: 4, Parameter2: 3 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(seen, [[4, 3]], "(level, type) — no transformation in the handler");
});

test("op 254 RemoveMapNote removes by position, and delays while mapless (FXOpcodes.cpp:7129)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(254);

	// no target ⇒ the owner is the marker; a mapless marker returns FX_APPLIED (delay)
	const mapless = { getCurrentArea: () => null };
	assert.equal(desc.fn(mapless, null, fx({ Opcode: 254 }), {}), FX_RESULT.APPLIED);

	// a target with a map wins over the owner
	const removed = [];
	const withMap = { getCurrentArea: () => ({ removeMapNote: (p) => removed.push(p) }) };
	const e = fx({ Opcode: 254 });
	e.Pos.x = 1234;
	e.Pos.y = 567;
	assert.equal(desc.fn(mapless, withMap, e, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(removed, [e.Pos], "RemoveMapNote(fx->Pos) uses the effect position");
});

test("op 199 Bounce:SpellLevel or-ises BNC_LEVEL into IE_BOUNCE (FXOpcodes.cpp:5820)", () => {
	const reg = setup();
	const a = new Actor({});
	a.setBase(IE.IE_BOUNCE, BNC.OPCODE); // a bounce on the opcode axis
	const icons = [];
	a.addPortraitIcon = (i) => icons.push(i);

	assert.equal(reg.getOpcodeDesc(199).fn(null, a, fx({ Opcode: 199 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_BOUNCE), BNC.OPCODE | BNC.LEVEL, "BNC_LEVEL is or-ed onto the base");
	assert.equal(BNC.LEVEL, 4, "EffectQueue.h:51–62");
	assert.deepEqual(icons, [PI.BOUNCE2], "the bounce portrait icon");

	// applying it again is idempotent on the bitfield
	reg.getOpcodeDesc(199).fn(null, a, fx({ Opcode: 199 }), {});
	assert.equal(a.getStat(IE.IE_BOUNCE), BNC.OPCODE | BNC.LEVEL);
	assert.equal(icons.length, 2, "the icon is added each time, as upstream does");
});

test("op 115 DetectAlignment matches the G/E nibble for Parameter2 0–2 (FXOpcodes.cpp:3789)", () => {
	const shown = [];
	const reg = setup({ displayConstantStringName: (...args) => shown.push(args) });
	const a = new Actor({});
	// chaotic evil: evil (3) in the G/E nibble, chaotic (0x30) in the L/C nibble
	a.setStat(IE.IE_ALIGNMENT, IE.AL_CHAOTIC | IE.AL_EVIL);
	const glows = [];
	a.setColorMod = (...args) => glows.push(args);

	assert.equal(
		reg.getOpcodeDesc(115).fn(null, a, fx({ Opcode: 115, Parameter2: 0 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(shown.length, 1);
	assert.equal(shown[0][0], HCStrings.Evil, "HCStrings::Evil");
	assert.equal(glows[0][0], 0xff, "speed 0xff");
	assert.equal(glows[0][2], 30, "a 30-frame glow");
	assert.deepEqual([glows[0][3].r, glows[0][3].g, glows[0][3].b], [0xff, 0, 0], "red glow");

	// Parameter2 2 checks GOOD (1) — the evil actor misses and nothing is displayed
	shown.length = 0;
	glows.length = 0;
	assert.equal(
		reg.getOpcodeDesc(115).fn(null, a, fx({ Opcode: 115, Parameter2: 2 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(shown, []);
	assert.deepEqual(glows, []);
});

test("op 115 Parameter2 3–5 checks the L/C nibble (FXOpcodes.cpp:3796–3800)", () => {
	const shown = [];
	const reg = setup({ displayConstantStringName: (...args) => shown.push(args) });
	const a = new Actor({});
	a.setStat(IE.IE_ALIGNMENT, IE.AL_LAWFUL | IE.AL_GOOD); // lawful good
	a.setColorMod = () => {};

	assert.equal(
		reg.getOpcodeDesc(115).fn(null, a, fx({ Opcode: 115, Parameter2: 5 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(shown[0][0], HCStrings.Lawful);
	assert.equal(IE.AL_LAWFUL, 0x10, "3,4,5 map to 0x30, 0x20, 0x10");

	// a chaotic actor misses the lawful check ...
	shown.length = 0;
	a.setStat(IE.IE_ALIGNMENT, IE.AL_CHAOTIC | IE.AL_GOOD);
	reg.getOpcodeDesc(115).fn(null, a, fx({ Opcode: 115, Parameter2: 5 }), {});
	assert.deepEqual(shown, []);

	// ... and hits the chaotic one
	reg.getOpcodeDesc(115).fn(null, a, fx({ Opcode: 115, Parameter2: 3 }), {});
	assert.equal(shown.length, 1);
	assert.equal(shown[0][0], HCStrings.Chaotic);
});

test("op 115 uses ColorBlack as the 'pick the default' sentinel (FXOpcodes.cpp:3806–3843)", () => {
	const shown = [];
	const reg = setup({ displayConstantStringName: (...args) => shown.push(args) });
	const a = new Actor({});
	a.setStat(IE.IE_ALIGNMENT, IE.AL_GOOD);
	a.setColorMod = () => {};

	// black (Parameter1 0) → the alignment's own colour
	reg.getOpcodeDesc(115).fn(null, a, fx({ Opcode: 115, Parameter1: 0, Parameter2: 2 }), {});
	const black = shown[0][1];
	assert.deepEqual([black.r, black.g, black.b], [0, 0xff, 0], "ColorGreen for good");
	assert.equal(black.a, 0xff, "alpha is forced to 0xff");

	// a non-black Parameter1 is used verbatim, decoded as Color(uint32_t px)
	shown.length = 0;
	reg
		.getOpcodeDesc(115)
		.fn(null, a, fx({ Opcode: 115, Parameter1: 0xff0000ff, Parameter2: 2 }), {});
	const chosen = shown[0][1];
	assert.deepEqual(
		[chosen.r, chosen.g, chosen.b],
		[0xff, 0x00, 0x00],
		"r=px>>24, g=px>>16, b=px>>8 (RGBAColor.h:26–31)",
	);
	assert.equal(chosen.a, 0xff);
});

test("op 115 with an out-of-range Parameter2 matches nothing (no silent crash)", () => {
	const shown = [];
	const reg = setup({ displayConstantStringName: (...args) => shown.push(args) });
	const a = new Actor({});
	a.setStat(IE.IE_ALIGNMENT, IE.AL_EVIL);
	a.setColorMod = () => {};
	// upstream indexes ge[Parameter2] unchecked (FXOpcodes.cpp:3796); JS reads
	// undefined, which never equals the masked nibble — nothing is displayed
	assert.equal(
		reg.getOpcodeDesc(115).fn(null, a, fx({ Opcode: 115, Parameter2: 9 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(shown, []);
});
