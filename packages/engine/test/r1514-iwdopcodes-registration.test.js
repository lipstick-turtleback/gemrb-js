// r1514 — four IWD2 handlers were ported but never named in buildIwdOpcodes, so upstream's
// opcodes 0x118 TurnUndead2, 0x1a1 AreaEffect, 0x1ae ProjectileUseEffectList and 0x1ff
// TurnUndead3 could never be bound: OpcodeRegistry.init resolves names from effects.ids, so a
// missing EffectDesc makes the effect unreachable dead code. Upstream registers all four
// (IWDOpcodes.cpp:206,241,251,279).
//
// These tests walk the real binding path — OpcodeRegistry.init over an effects.ids map, which
// error()s (FATAL + throw) on an unregistered name — so removing a registration from the
// builder fails them.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { buildIwdOpcodes, EFFECT_FLAGS, FX_RESULT, OpcodeRegistry } from "../src/index.js";

// IWD2 slots (IWDOpcodes.cpp effectnames[] comments).
const IWD2_IDS = new Map([
	[0x118, "TurnUndead2"],
	[0x1a1, "AreaEffect"],
	[0x1ae, "ProjectileUseEffectList"],
	[0x1ff, "TurnUndead3"],
]);

const bound = () => {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes(buildIwdOpcodes());
	registry.init(IWD2_IDS, { hasFeature: () => false });
	return registry;
};

test("r1514: the four IWD2 names bind from effects.ids", () => {
	const registry = bound();
	for (const [opcode, name] of IWD2_IDS) {
		const desc = registry.getOpcodeDesc(opcode);
		assert.ok(desc, `opcode 0x${opcode.toString(16)} (${name}) must be bound`);
		assert.equal(desc.name, name);
		assert.equal(desc.opcode, opcode);
		// Registered through `wrap`, so the descriptor carries a callable handler.
		assert.equal(typeof desc.fn, "function");
	}
});

test("r1514: flags match upstream's EffectDesc rows", () => {
	const registry = bound();
	// IWDOpcodes.cpp:241 — EffectDesc("AreaEffect", fx_area_effect, EFFECT_NO_ACTOR, -1)
	assert.equal(registry.getOpcodeFlags(0x1a1), EFFECT_FLAGS.NO_ACTOR);
	for (const opcode of [0x118, 0x1ae, 0x1ff]) {
		assert.equal(registry.getOpcodeFlags(opcode), 0, `opcode 0x${opcode.toString(16)}`);
	}
});

test("r1514: AreaEffect's first branch runs (missing map / AE_REPEAT)", () => {
	// The builder's `wrap` injects its own ctx, so the 3-arg call is the dispatch shape.
	const fn = bound().getOpcodeDesc(0x1a1).fn;
	// IWDOpcodes.cpp:2444 — no map: the AE_REPEAT bit (bit 0 of Parameter2) picks the result.
	assert.equal(fn(null, null, { Parameter2: 0 }), FX_RESULT.NOT_APPLIED);
	assert.equal(fn(null, null, { Parameter2: 1 }), FX_RESULT.APPLIED);
	assert.equal(fn(null, null, { Parameter2: 3 }), FX_RESULT.APPLIED); // AE_REPEAT | AE_TARGETEXCL
});

test("r1514: ProjectileUseEffectList bails without an owner", () => {
	const fn = bound().getOpcodeDesc(0x1ae).fn;
	// IWDOpcodes.cpp:2677 — `if (!Owner) return FX_NOT_APPLIED;`
	assert.equal(fn(null, null, { Parameter2: 0 }), FX_RESULT.NOT_APPLIED);
});

test("r1514: every fx_ handler in IWDOpcodes.js is registered by its builder", () => {
	// The bug this round fixed was a *defined but unnamed* handler. Keep the class closed:
	// a new fx_ function must reach the builder's makeEffectDesc list (or be listed here as an
	// intentional non-opcode helper).
	const src = fs.readFileSync(
		new URL("../src/plugins/IWDOpcodes/IWDOpcodes.js", import.meta.url),
		"utf8",
	);
	const defined = [...src.matchAll(/^function (\w+)\(/gm)].map((m) => m[1]);
	const builder = src.slice(src.indexOf("export function buildIwdOpcodes"));
	const nonOpcodeHelpers = new Set([
		"handleBonus",
		"handleSaveBoni",
		"undepleteSourceInnate",
		"applyDamageNearby",
		"setSkinGradient",
	]);
	const unnamed = defined.filter(
		(name) => !nonOpcodeHelpers.has(name) && !builder.includes(`wrap(${name})`),
	);
	assert.deepEqual(unnamed, [], `handlers defined but never registered: ${unnamed.join(", ")}`);
});
