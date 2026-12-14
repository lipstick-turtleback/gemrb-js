// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §1 "The effect record" — the decoded key set.
// The page's table gives offsets; this file pins the *names* the reader produces for each size,
// because the page's transitive-pinning story is weak on purpose: a fixture that writes a name
// into its own bytes, or into an `Effect` it builds, protects nothing. Only a read of a decoded
// object fails on a rename. So the names are asserted here as literals, per version:
//   V1 (48 B, `CRE_EFFECT_V1_SIZE`)  → 18 keys
//   V2 (264 B, `CRE_EFFECT_V2_SIZE`) → 44 keys (38 in the object literal + 6 assigned after the
//   32-byte variable window: variableRaw, variableName, casterLevel, firstApply, secondaryType,
//   trailingRaw — EFFImporter.cpp:169–183)
// Every name is spelled as the page's table spells it. The oracle has no field names at all (the
// C++ struct's members are its own: `Effect.h`), so this pin is the port's contract, and the
// page says so.
import assert from "node:assert/strict";
import test from "node:test";
import {
	CRE_EFFECT_V1_SIZE,
	CRE_EFFECT_V2_SIZE,
	decodeCreEffect,
} from "../../../packages/engine/src/plugins/EFFImporter/EFFImporter.js";

/** A V1 entry: opcode word, target/power bytes, parameters, then the 8-byte resref. */
function v1() {
	const bytes = new Uint8Array(CRE_EFFECT_V1_SIZE);
	const view = new DataView(bytes.buffer);
	view.setUint16(0, 146, true); // opcode
	bytes[2] = 2; // target
	bytes[3] = 3; // power
	view.setUint32(4, 7, true); // parameter1
	view.setUint32(8, 0, true); // parameter2
	bytes[12] = 0; // timingMode
	bytes[13] = 0; // resistance
	view.setUint32(14, 6, true); // duration
	bytes[18] = 100; // probabilityMax
	bytes[19] = 0; // probabilityMin
	for (let i = 0; i < 8; i++) bytes[20 + i] = 0x20; // resource
	view.setUint32(28, 1, true); // diceThrown
	view.setUint32(32, 6, true); // diceSides
	view.setUint32(36, 0, true); // savingThrowType
	view.setInt32(40, 0, true); // savingThrowBonus
	view.setUint16(44, 0, true); // isVariable
	view.setUint16(46, 0, true); // saveForHalf
	return bytes;
}

/** A V2 entry: 8-byte header echo, the fields, then the variable window, caster level, padding. */
function v2({ isVariable = 0, opcode = 146 } = {}) {
	const bytes = new Uint8Array(CRE_EFFECT_V2_SIZE);
	const view = new DataView(bytes.buffer);
	for (let i = 0; i < 8; i++) bytes[i] = 0x45; // "EFF V2.0" echo/padding
	view.setUint32(0x08, opcode, true); // opcode
	view.setUint32(0x0c, 2, true); // target
	view.setUint32(0x10, 3, true); // power
	view.setUint32(0x14, 7, true); // parameter1
	view.setUint32(0x18, 0, true); // parameter2
	view.setUint16(0x1c, 9, true); // timingMode
	view.setUint16(0x1e, 0x1234, true); // unknown2 — high half of the timing dword
	view.setUint32(0x20, 6, true); // duration
	view.setUint16(0x24, 100, true); // probabilityMax
	view.setUint16(0x26, 0, true); // probabilityMin
	view.setUint32(0x48, 0xcafebabe, true); // jeremyIsAnIdiot
	view.setUint16(0x40, isVariable, true); // isVariable
	for (const [i, c] of [..."LOCAL"].entries()) bytes[0xa0 + i] = c.charCodeAt(0); // the variable window
	view.setUint32(0xc0, 7, true); // casterLevel
	view.setUint32(0xcc, 0xab, true); // first trailing byte
	return bytes;
}

const V1_KEYS = [
	"diceSides",
	"diceThrown",
	"duration",
	"isVariable",
	"opcode",
	"parameter1",
	"parameter2",
	"power",
	"probabilityMax",
	"probabilityMin",
	"resistance",
	"resource",
	"saveForHalf",
	"savingThrowBonus",
	"savingThrowType",
	"target",
	"timingMode",
	"version",
];

const V2_KEYS = [
	"casterLevel",
	"diceSides",
	"diceThrown",
	"duration",
	"firstApply",
	"inventorySlot",
	"isVariable",
	"jeremyIsAnIdiot",
	"maxAffectedLevel",
	"minAffectedLevel",
	"opcode",
	"parameter1",
	"parameter2",
	"parameter3",
	"parameter4",
	"parameter5",
	"parameter6",
	"posX",
	"posY",
	"power",
	"primaryType",
	"probabilityMax",
	"probabilityMin",
	"projectile",
	"resistance",
	"resource",
	"resource2",
	"resource3",
	"saveForHalf",
	"savingThrowBonus",
	"savingThrowType",
	"secondaryType",
	"sourceFlags",
	"sourceRef",
	"sourceType",
	"sourceX",
	"sourceY",
	"target",
	"timingMode",
	"trailingRaw",
	"unknown2",
	"variableName",
	"variableRaw",
	"version",
];

test("the V1 entry decodes to its 18 names", () => {
	const fx = decodeCreEffect(v1());
	assert.deepEqual(Object.keys(fx).sort(), V1_KEYS);
	assert.equal(fx.version, 1);
	assert.equal(fx.opcode, 146);
	// V1 has no room for the later fields: their absence is the law, not an accident
	for (const absent of ["parameter3", "casterLevel", "unknown2", "variableRaw"])
		assert.equal(absent in fx, false, `V1 must not carry ${absent}`);
});

test("the V2 entry decodes to its 44 names", () => {
	const fx = decodeCreEffect(v2());
	assert.deepEqual(Object.keys(fx).sort(), V2_KEYS, "the page's §1 table, name for name");
	assert.equal(fx.unknown2, 0x1234, "the high half of the timing word at 0x1e");
	assert.equal(fx.jeremyIsAnIdiot, 0xcafebabe, "the 0x48 dword");
	assert.equal(fx.trailingRaw.length, 60, "the uninterpreted tail at 0xcc");
	assert.equal(fx.variableRaw.length, 32);
});

test("the variable window is read twice: raw always, decoded only when flagged or opcode 187", () => {
	const gated = decodeCreEffect(v2({ isVariable: 0 }));
	assert.equal(gated.variableName, "", "flag clear → the reader seeks over the window");
	assert.equal(gated.variableRaw.length, 32, "the raw view is always there");
	const flagged = decodeCreEffect(v2({ isVariable: 1 }));
	assert.equal(
		flagged.variableName,
		"LOCAL",
		"flag set → the name is decoded, trailing NULs trimmed",
	);
	const forced = decodeCreEffect(v2({ isVariable: 0, opcode: 187 }));
	assert.equal(
		forced.variableName,
		"LOCAL",
		"FAKE_VARIABLE_OPCODE forces it (EFFImporter.cpp:169–173)",
	);
});
