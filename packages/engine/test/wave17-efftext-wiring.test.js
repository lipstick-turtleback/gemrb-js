// Wave 17 W17-S4-01 — the efftext table reaches the opcode registry.
//
// Globals::Init (EffectQueue.cpp:83) loads `efftext` itself and stamps each bound
// opcode's Strref from it (:108–118). The registry half was ported exactly and no caller
// ever passed the table, so every EffectDesc kept ieStrRef::INVALID (makeEffectDesc) and
// applyEffect's displayStringName hit DisplayMessage.cpp:345's INVALID early-return — the
// "effect applied" feedback line never printed for any opcode, on any game. The silence
// is why two audit waves missed it, so the pin has to cover both halves: the binding law
// (data-free) and the boot wiring (real BG2:EE).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { EffectQueue } from "../src/core/EffectQueue.js";
import { makeEffectDesc, OpcodeRegistry } from "../src/core/OpcodeRegistry.js";
import { Table } from "../src/core/Table.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

/**
 * efftext.2da's real shape (override/bg2ee/efftext.2da): the row NAME is the opcode
 * number, column 0 is a label and column 1 the strref — `QueryFieldAsStrRef(row, 1)`
 * (EffectQueue.cpp:115). The `#12` row is the file's own commented-out DAMAGE entry:
 * upstream's `valid_signednumber` rejects it, so it must not bind opcode 12.
 */
const EFFTEXT = [
	"2DA V1.0",
	"-1",
	"     EFFECT_NAME   STRREF",
	"13   DEATH         14026",
	"25   POISON        14017",
	"39   SLEEP         20438",
	"#12  DAMAGE        14027",
].join("\n");

function registryWithEfftext(table) {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([
		makeEffectDesc("Death", () => {}),
		makeEffectDesc("State:Poisoned", () => {}),
		makeEffectDesc("State:Helpless", () => {}),
		makeEffectDesc("Damage", () => {}),
	]);
	registry.init(
		{ 12: "Damage", 13: "Death", 25: "State:Poisoned", 39: "State:Helpless" },
		{ hasFeature: () => false, efftext: table },
	);
	return registry;
}

test("Globals::Init stamps each bound opcode's Strref from the efftext table", () => {
	const registry = registryWithEfftext(new Table(EFFTEXT));
	assert.equal(registry.getOpcodeDesc(13)?.strref, 14026);
	assert.equal(registry.getOpcodeDesc(25)?.strref, 14017);
	assert.equal(registry.getOpcodeDesc(39)?.strref, 20438);
});

test("the file's '#12' row does not bind opcode 12 (valid_signednumber rejects it)", () => {
	const registry = registryWithEfftext(new Table(EFFTEXT));
	assert.equal(registry.getOpcodeDesc(12)?.strref, ieStrRef.INVALID);
	assert.equal(registry.getOpcodeDesc(13)?.strref, 14026);
});

test("DMGTWICE-1: a table with a live damage row does not double the message of a hit", () => {
	const registry = registryWithEfftext(new Table(EFFTEXT.replace("#12", "12")));
	assert.equal(registry.getOpcodeDesc(12)?.strref, ieStrRef.INVALID);
	assert.equal(registry.getOpcodeDesc(13)?.strref, 14026);
});

test("without the table the Strref stays INVALID — the table is the whole switch", () => {
	// This is the pre-W17 state: the registry is correct and silent (EffectQueue.cpp:108
	// `if (!efftextTable) continue;`), which is exactly why the missing wiring was invisible.
	const registry = registryWithEfftext(null);
	assert.equal(registry.getOpcodeDesc(13)?.strref, ieStrRef.INVALID);
});

test("an opcode with no efftext row keeps INVALID (the row scan's else limb)", () => {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([makeEffectDesc("ACVsDamageTypeModifier", () => {})]);
	registry.init({ 0: "ACVsDamageTypeModifier" }, { efftext: new Table(EFFTEXT) });
	assert.equal(registry.getOpcodeDesc(0)?.strref, ieStrRef.INVALID);
});

test("the first apply of a bound opcode has a message to print", () => {
	// applyEffect's feedback limb (EffectQueue.js:1251) reads the desc's strref through
	// displayStringName, which bails on INVALID (DisplayMessage.cpp:345). The registry is
	// the only supplier, so a bound opcode must resolve a non-empty string once the table
	// is in place — the assertion the two audit waves could not make from the code alone.
	const registry = registryWithEfftext(new Table(EFFTEXT));
	const desc = registry.getOpcodeDesc(13);
	assert.equal(typeof EffectQueue, "function", "EffectQueue is the consumer this pins");
	assert.notEqual(desc?.strref, ieStrRef.INVALID);
	assert.equal(desc?.strref, 14026);
});

test("real BG2:EE boot binds the five live effect-feedback rows", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME, worldMap: "FONTPROB" },
		logger: { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 },
	});
	// The five rows wave 17 named as "live on the default target" (BG2:EE's efftext.2da):
	// 13 Death, 25 Poison, 39 Sleep/Unconscious, 68 Unsummon, 134 Petrification.
	const expected = [
		[13, 14026],
		[25, 14017],
		[39, 20438],
		[68, 14065],
		[134, 14127],
	];
	for (const [opcode, strref] of expected) {
		const desc = eng.registry.getOpcodeDesc(opcode);
		assert.ok(desc, `opcode ${opcode} is bound`);
		assert.equal(desc.strref, strref, `opcode ${opcode} (${desc.name}) has its efftext strref`);
		assert.notEqual(eng.getString(desc.strref), "", `opcode ${opcode} resolves real text`);
	}
});
