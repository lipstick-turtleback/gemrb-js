// W19-S4-03 — `<RESOURCE>` belongs in the token dictionary, not the GUI one.
//
// Oracle: `core->GetTokenDictionary()["RESOURCE"] = core->GetString(spl->SpellName)`
// (EffectQueue.cpp:1050–1056, the IWD2 evasion feedback) and the same write for op 0x144
// "Protection:Spell3" (FXOpcodes.cpp:8251–8253). `GetTokenDictionary` is Interface's
// `tokens` map (Interface.cpp:2016–2019) — what `<TOKEN>` tags resolve through — while
// `GetDictionary` (:2012–2015) is the GetVar/SetVar store a GUI script reads. The port wrote
// the latter, so the Evaded1 / ResResisted lines rendered an unexpanded tag.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GUIColors } from "../src/core/DisplayMessage.js";
import { EffectQueue, FX_RESULT } from "../src/core/EffectQueue.js";
import { getDictionary, getTokenDictionary, resetDictionaries } from "../src/core/Interface.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { buildFxOpcodes, Effect, OpcodeRegistry } from "../src/index.js";

/** An IWD2 evader: evasion gates on thief level > 1 or a monk level (EffectQueue.cpp:1047). */
const evader = () => ({
	fxqueue: null,
	getGlobalID: () => 7,
	getThiefLevel: () => 5,
	getSavingThrow: () => true,
	getName: () => "evader",
});

/** A save-for-half Damage effect with a spell source — the Evaded1 branch (:1051–1058). */
const damageFx = () =>
	Object.assign(new Effect(), {
		Opcode: 4,
		TimingMode: 0, // FX_DURATION_INSTANT
		Parameter1: 20,
		Parameter2: 0,
		SavingThrowType: 1,
		SavingThrowBonus: 0,
		IsSaveForHalfDamage: true,
		PrimaryType: 0,
		CasterLevel: 1,
		SourceRef: "SPWI304",
		SourceType: 2,
	});

test("evasion writes <RESOURCE> to the token dictionary only (EffectQueue.cpp:1050–1056)", () => {
	resetDictionaries();
	const guiWrites = [];
	const queue = new EffectQueue({
		iwd2fx: true,
		hasFeature: () => false,
		resolveEffect: ({ name }) => (name === "Damage" ? 4 : -1),
		getCasterObject: () => null,
		roll: () => 0,
		displayRollStringName: () => {},
		displayStringName: () => {},
		displayConstantStringName: () => {},
		getSpell: () => ({ SpellName: 42 }),
		getString: (ref) => `spell-${ref}`,
		// The old seam must stay unused: upstream has no GUI-dictionary write here.
		setDictionaryValue: (k, v) => guiWrites.push([k, v]),
		setDictionary: (entries) => guiWrites.push(entries),
	});
	const actor = evader();
	const fx = damageFx();
	assert.equal(queue.checkSaves(actor, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(fx.Parameter1, 0, "evasion cancels the damage");
	assert.equal(getTokenDictionary().get("RESOURCE"), "spell-42", "the token carries the name");
	assert.equal(getDictionary().has("RESOURCE"), false, "the GUI dictionary is untouched");
	assert.deepEqual(guiWrites, [], "and no GUI-dictionary seam was called at all");
});

/** An op 0x144 registry over a source that resolves to an item name. */
function resistSpell3(extra = {}) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature: () => false,
		roll: () => 1,
		resolveEffect: (name) => (name === "Protection:Spell2" ? 206 : -1),
		gameData: {
			exists: (res, cls) => cls === 1005 && res === "HAMMER", // IE_ITM_CLASS_ID
			getItem: () => ({ ItemName: 321 }),
		},
		...extra,
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init({ 206: "Protection:Spell2", 324: "Protection:Spell3" }, { hasFeature: () => false });
	return reg;
}

/** A target whose queue answers the STI matcher (that matcher has its own pins). */
function targetingTarget() {
	return { fxqueue: { checkIWDTargeting: () => true }, Pos: { x: 0, y: 0 } };
}

test("op 0x144 writes <RESOURCE> to the token dictionary only (FXOpcodes.cpp:8251–8253)", () => {
	resetDictionaries();
	const guiWrites = [];
	const shown = [];
	const reg = resistSpell3({
		getString: () => "Hammer of Doom",
		displayConstantStringName: (...args) => shown.push(args),
		setDictionaryValue: (k, v) => guiWrites.push([k, v]),
	});
	const effect = Object.assign(new Effect(), {
		Opcode: 324,
		Resource: "HAMMER",
		SourceRef: "HAMMER",
	});
	const target = targetingTarget();
	assert.equal(reg.getOpcodeDesc(324).fn(null, target, effect), FX_RESULT.ABORT);
	assert.equal(getTokenDictionary().get("RESOURCE"), "Hammer of Doom");
	assert.equal(getDictionary().has("RESOURCE"), false, "the GUI dictionary is untouched");
	assert.deepEqual(guiWrites, []);
	assert.deepEqual(shown, [[HCStrings.ResResisted, GUIColors.WHITE, target]]);
});

test("a resolved source still writes an empty token rather than skipping the write", () => {
	// FXOpcodes.cpp:8253 has no guard: GetString's answer goes in the token unconditionally.
	resetDictionaries();
	const reg = resistSpell3({ getString: () => "", displayConstantStringName: () => {} });
	const effect = Object.assign(new Effect(), {
		Opcode: 324,
		Resource: "HAMMER",
		SourceRef: "HAMMER",
	});
	reg.getOpcodeDesc(324).fn(null, targetingTarget(), effect);
	assert.equal(getTokenDictionary().get("RESOURCE"), "");
});
