// Wave 17 W17-S4-06…-09 — every effect-reference name must resolve to a registered desc.
//
// RAND's EffectRef lookup resolves a NAME against the 375-entry EffectDesc table
// (EffectQueue::FindEffect, EffectQueue.cpp:50–64); a name no desc defines resolves to
// -2/`null` and the handler silently does nothing while the caller logs an ERROR. Four
// literals were wrong and invisible to every gate:
//   * PST `fx_overlay` passed "ArmorClassModifier" (5 sites) where the oracle's ref is
//     "ACVsDamageTypeModifier" (PSTOpcodes.cpp:688) — four PST shield spells lost their
//     AC limb; the same file's `SaveVs*` twins were right, which is why it read as fine.
//   * IWD2 `LichTouch` passed "HoldCreature" for "State:Hold" (IWDOpcodes.cpp:299,794).
//   * simulacrum passed "LevelDrain" for "LevelDrainModifier" (FXOpcodes.cpp:826,6863).
//   * the DisplayString suppression guard asked for "Protection:DisplayString" for
//     "Protection:String" (FXOpcodes.cpp:830,4552), so it never matched a queue entry.
// The sweep below is the gate wave 17 asked for: every string literal this tree hands to
// resolveEffect/createEffect/createEffectCopy/applyEffectCopy, diffed against the registry.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { OpcodeRegistry } from "../src/core/OpcodeRegistry.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

const SRC = new URL("../src/", import.meta.url).pathname;
const PLUGIN_FILES = [
	"plugins/FXOpcodes/handlers.js",
	"plugins/IWDOpcodes/IWDOpcodes.js",
	"plugins/PSTOpcodes/PSTOpcodes.js",
];
const PATTERNS = [
	/resolveEffect\(\s*"([^"]+)"/g,
	/createEffect\(\s*"([^"]+)"/g,
	/createEffectCopy\(\s*[^,]+,\s*"([^"]+)"/g,
	/applyEffectCopy\(\s*[^,]+,\s*"([^"]+)"/g,
];
const ctx = {
	hasFeature: () => false,
	roll: () => 1,
	getGameTime: () => 0,
	defaultTicksPerSec: 15,
	getGame: () => ({ Ticks: 0, GameTime: 0 }),
	getString: () => "",
};
function fullRegistry() {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes(buildFxOpcodes(ctx));
	registry.registerOpcodes(buildIwdOpcodes(ctx));
	registry.registerOpcodes(buildPstOpcodes(ctx));
	return registry;
}

test("every literal effect ref this tree passes resolves to a registered desc", () => {
	const registry = fullRegistry();
	const names = new Set();
	for (const rel of PLUGIN_FILES) {
		const text = readFileSync(join(SRC, rel), "utf8");
		for (const re of PATTERNS) for (const m of text.matchAll(re)) names.add(m[1]);
	}
	assert.ok(names.size > 50, `the sweep found ${names.size} distinct ref names`);
	const unresolved = [...names].filter((n) => !registry.findEffect(n)).sort();
	assert.deepEqual(unresolved, [], "a ref name with no EffectDesc silently resolves to -2");
});

test("the four names wave 17 corrected are registered under their oracle spelling", () => {
	const registry = fullRegistry();
	for (const name of [
		"ACVsDamageTypeModifier",
		"State:Hold",
		"LevelDrainModifier",
		"Protection:String",
	]) {
		assert.ok(registry.findEffect(name), `${name} is a registered desc`);
	}
	for (const wrong of [
		"ArmorClassModifier",
		"HoldCreature",
		"LevelDrain",
		"Protection:DisplayString",
	]) {
		assert.equal(registry.findEffect(wrong), null, `${wrong} is not an effect name`);
	}
});

test("PST Overlay's shield arm now copies the AC effect under the oracle's name", () => {
	const registry = fullRegistry();
	const descs = buildPstOpcodes(ctx);
	const overlay = descs.find((d) => d.name === "Overlay");
	assert.ok(overlay, "Overlay is registered");
	const copied = [];
	const target = {
		applyEffectCopy(_fx, name) {
			copied.push(name);
		},
		fxqueue: { removeAllEffectsWithProjectile() {}, hasEffectWithSource: () => null },
		hasVVCCell: () => true,
		getVVCCells: () => [],
	};
	// Parameter2 = 1 is the shield arm (PSTOpcodes.cpp:745–1018).
	overlay.fn(
		null,
		target,
		{ Opcode: 0xc9, Parameter1: 0, Parameter2: 1, CasterLevel: 5, FirstApply: 1, Duration: 0 },
		ctx,
	);
	assert.ok(copied.includes("ACVsDamageTypeModifier"), `copied: ${copied.join(", ")}`);
	for (const name of copied) {
		assert.ok(registry.findEffect(name), `${name} resolves (else the copy is a no-op)`);
	}
});
