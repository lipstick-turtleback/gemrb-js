// SPDX-License-Identifier: GPL-2.0-or-later
// r1963 — the three IWD summon opcodes were ported (r1455) but never registered, so opcodes
// 0xf0 (`IWDMonsterSummoning`), 0xf8 (`SummonShadowMonster`) and 0x103 (`SummonCreature2`) could
// not fire at all: `FindEffect(name)` is what the effect queue uses to turn an `effects.ids` name
// into a handler (EffectQueue.cpp:50–64, IWDOpcodes.cpp:307–322). This pins the registration and
// each handler's law against its upstream body.

import assert from "node:assert/strict";
import test from "node:test";
import { FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { EFFECT_FLAGS, FX_RESULT } from "../src/core/EffectQueue.js";
import { UNHARDCODED_IWD2 } from "../src/data/unhardcoded/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

/** Every EffectDesc the boot installs (FX + IWD + PST), name-keyed by the caller. */
function descs() {
	return [...buildFxOpcodes({}), ...buildIwdOpcodes({}), ...buildPstOpcodes({})];
}

/** IWD2's `effects.ids` names, read from the vendored GemRB table (474-file set, r1961). */
const IWD2_EFFECT_NAMES = (() => {
	const raw = UNHARDCODED_IWD2["effects.ids"];
	// text-format tables are vendored as strings, binary ones as { b64 }
	const text = typeof raw === "string" ? raw : new TextDecoder("latin1").decode(raw);
	const names = [];
	for (const line of text.split("\n")) {
		const m = line.match(/^\s*(?:0x[0-9a-fA-F]+|\d+)\s+(\S+)/u);
		if (m) names.push(m[1]);
	}
	return names;
})();

/** An IWD registry with a spy ctx — no boot, no data files. */
function registry(ctx = {}) {
	const descs = buildIwdOpcodes(ctx);
	const byName = new Map(descs.map((d) => [d.name, d]));
	return { descs, byName };
}

/** A spy context recording every summon the handler makes. */
function spyCtx(overrides = {}) {
	const summons = [];
	const twoDas = [];
	const ctx = {
		getResRefFrom2DA: (name) => {
			twoDas.push(name);
			return [`${name}_CRE`, "", `${name}_HIT`];
		},
		createUnsummonEffect: (fx) => ({ unsummon: fx.Opcode }),
		summonCreature: (...args) => summons.push(args),
		...overrides,
	};
	return { ctx, summons, twoDas };
}

/** A minimal actor stand-in: the handlers only need Pos and the area back-reference. */
function actor(x, y, area = {}) {
	return { Pos: { x, y }, getCurrentArea: () => area };
}

/** Capture the engine log lines a call produces. */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner, message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

test("r1963 the three IWD summon opcodes are registered once, with their upstream flags", () => {
	const { descs, byName } = registry();
	// The registry is name-keyed and sorted; `FindEffect` returns the first match in that order
	// (EffectQueue.cpp:50–64), so a duplicate entry is a dead row that hides a real handler.
	const seen = new Map();
	for (const d of descs) seen.set(d.name, (seen.get(d.name) ?? 0) + 1);
	assert.deepEqual(
		[...seen].filter(([, n]) => n > 1),
		[],
		"no EffectDesc name may be registered twice",
	);
	// 113 is upstream's own active row count: `effectnames[]` carries 114 entries with
	// PreventAISlowDown commented out ("same as bg2", IWDOpcodes.cpp:307–322).
	assert.equal(descs.length, 113, "every active upstream row, and nothing invented");
	for (const name of ["IWDMonsterSummoning", "SummonShadowMonster", "SummonCreature2"]) {
		const desc = byName.get(name);
		assert.ok(desc, `${name} resolves by name`);
		assert.equal(typeof desc.fn, "function", `${name}'s handler is callable`);
	}
	// IWDOpcodes.cpp:307–322 — the flag words are part of the effect's timing law, not decoration
	assert.equal(byName.get("IWDMonsterSummoning").flags, EFFECT_FLAGS.DICED | EFFECT_FLAGS.NO_ACTOR);
	assert.equal(byName.get("SummonShadowMonster").flags, EFFECT_FLAGS.NO_ACTOR);
	assert.equal(
		byName.get("SummonCreature2").flags,
		EFFECT_FLAGS.DICED | EFFECT_FLAGS.PRESET_TARGET,
	);
});

test("r1963 every IWD2 effects.ids name resolves to a handler somewhere", () => {
	// The boot installs the FX, IWD and PST tables into one registry and then resolves names from
	// the game's effects.ids (boot.js:4687–4696). Measured here over the three builders, so a
	// future rename in one of them cannot silently orphan an opcode the game ships.
	const have = new Set(descs().map((d) => d.name.toUpperCase()));
	const missing = IWD2_EFFECT_NAMES.filter((n) => !have.has(n.toUpperCase()));
	assert.deepEqual(missing, [], "no IWD2 effect name may be left without a handler");
	assert.equal(IWD2_EFFECT_NAMES.length, 370, "IWD2's effects.ids carries 370 names");
});

test("r1963 IWDMonsterSummoning clamps Parameter2 to row 0 and summons at the effect position", () => {
	const { ctx, summons, twoDas } = spyCtx();
	const fn = registry(ctx).byName.get("IWDMonsterSummoning").fn;
	const owner = actor(5, 6);
	const target = actor(7, 8);
	const fx = { Opcode: 0xf0, Parameter1: 2, Parameter2: 0, Pos: { x: 100, y: 200 }, Resource: "" };
	assert.equal(fn(owner, target, fx, ctx), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(twoDas, ["MSUMMO1"], "row 0 of iwd_monster_2da");
	assert.equal(summons.length, 1);
	const [monster, areahit, who, on, pos, eamod, count] = summons[0];
	assert.equal(monster, "MSUMMO1_CRE");
	assert.equal(areahit, "MSUMMO1_HIT", "the third 2DA column is the area hit resref");
	assert.equal(who, owner);
	assert.equal(on, target);
	assert.deepEqual(pos, { x: 100, y: 200 }, "the effect's own position, not the target's");
	assert.equal(eamod, 0, "EAM_SOURCEALLY");
	assert.equal(count, 2, "Parameter1 copies");
	// the last row of the 13-entry table
	fx.Parameter2 = 12;
	fn(owner, target, fx, ctx);
	assert.equal(twoDas.at(-1), "MSUMMOM");
	// out of range falls back to row 0, and the field is rewritten (upstream mutates fx)
	fx.Parameter2 = 13;
	fn(owner, target, fx, ctx);
	assert.equal(twoDas.at(-1), "MSUMMO1");
	assert.equal(fx.Parameter2, 0, "the clamp is stored back, as upstream does");
});

test("r1963 SummonShadowMonster uses its own three-entry table and bound", () => {
	const { ctx, summons, twoDas } = spyCtx();
	const fn = registry(ctx).byName.get("SummonShadowMonster").fn;
	const fx = { Opcode: 0xf8, Parameter1: 1, Parameter2: 2, Pos: { x: 1, y: 2 } };
	fn(actor(0, 0), actor(3, 4), fx, ctx);
	assert.deepEqual(twoDas, ["SHADES"], "row 2 of { SMONSTE, DSMONST, SHADES }");
	assert.equal(summons[0][6], 1);
	// IWD_SSM is 3: an index of 3 is out of range even though upstream declares the array wider
	fx.Parameter2 = 3;
	fn(actor(0, 0), actor(3, 4), fx, ctx);
	assert.equal(twoDas.at(-1), "SMONSTE");
	assert.equal(fx.Parameter2, 0);
});

test("r1963 SummonCreature2 summons Parameter1 copies with the allegiance from Parameter2", () => {
	// Parameter2 0/1/2 → eamods = DEFAULT / SOURCEALLY / SOURCEENEMY
	for (const [p2, expected] of [
		[0, 5],
		[1, 0],
		[2, 1],
	]) {
		const { ctx, summons } = spyCtx();
		const fn = registry(ctx).byName.get("SummonCreature2").fn;
		const fx = {
			Opcode: 0x103,
			Parameter1: 3,
			Parameter2: p2,
			Resource: "SUMMON",
			Resource2: "VVC",
		};
		assert.equal(fn(actor(1, 1), actor(9, 9), fx, ctx), FX_RESULT.NOT_APPLIED);
		assert.equal(summons.length, 3, "Parameter1 copies");
		for (const s of summons) {
			assert.equal(s[0], "SUMMON", "the resource is the creature");
			assert.equal(s[1], "VVC", "Resource2 is the vvc, not the area hit");
			assert.equal(s[5], expected);
			assert.equal(s[6], 0, "no per-call count: the loop already expands it");
			assert.deepEqual(s[4], { x: 9, y: 9 }, "at the target");
		}
	}
	// Parameter2 3 = "at the source", and the allegiance stays EAM_DEFAULT
	const { ctx, summons } = spyCtx();
	const fn3 = registry(ctx).byName.get("SummonCreature2").fn;
	const fx = { Opcode: 0x103, Parameter1: 1, Parameter2: 3, Resource: "SUMMON", Resource2: "" };
	fn3(actor(4, 4), actor(9, 9), fx);
	assert.deepEqual(summons[0][4], { x: 4, y: 4 });
	assert.equal(summons[0][5], 5, "EAM_DEFAULT, because 3 is not an eamods index");
});

test("r1963 SummonCreature2 takes the preset position only on a preset target", () => {
	const { ctx, summons } = spyCtx();
	const fn = registry(ctx).byName.get("SummonCreature2").fn;
	const fx = {
		Opcode: 0x103,
		Parameter1: 1,
		Parameter2: 0,
		Target: FX_TARGET.PRESET,
		Pos: { x: 50, y: 60 },
		Resource: "SUMMON",
	};
	fn(actor(1, 1), actor(9, 9), fx);
	assert.deepEqual(summons[0][4], { x: 50, y: 60 }, "FX_TARGET_PRESET uses the effect position");
	fx.Target = FX_TARGET.SELF;
	fn(actor(1, 1), actor(9, 9), fx);
	assert.deepEqual(summons.at(-1)[4], { x: 9, y: 9 }, "any other target keeps the target position");
});

test("r1963 SummonCreature2 clamps a corrupt Parameter1, says so, and keeps the loop leftover", () => {
	const { ctx, summons } = spyCtx();
	const fn = registry(ctx).byName.get("SummonCreature2").fn;
	const fx = { Opcode: 0x103, Parameter1: 1_000_000, Parameter2: 0, Resource: "SUMMON" };
	const lines = captureLogs(() => fn(actor(1, 1), actor(9, 9), fx));
	assert.equal(summons.length, 64, "clamped to MAX_SUMMON_CREATURE2 (rule 21)");
	assert.equal(lines.length, 1, "the clamp is logged, not silent (rule 12)");
	assert.equal(lines[0].level, LogLevel.WARNING);
	assert.match(lines[0].message, /clamped \(rule 21\)/);
	// `while (fx->Parameter1--)`'s terminating test leaves 0xFFFFFFFF behind (IWDOpcodes.cpp:1058)
	assert.equal(fx.Parameter1, 0xffffffff);
	// a zero count summons nothing and leaves the field alone
	const zero = { Opcode: 0x103, Parameter1: 0, Parameter2: 0, Resource: "SUMMON" };
	const none = spyCtx();
	const zeroFn = registry(none.ctx).byName.get("SummonCreature2").fn;
	zeroFn(actor(1, 1), actor(9, 9), zero);
	assert.equal(none.summons.length, 0);
	assert.equal(zero.Parameter1, 0, "a zero count is not rewritten");
});

test("r1963 SummonCreature2 refuses without a target and reports APPLIED without an area", () => {
	const { ctx, summons } = spyCtx();
	const fn = registry(ctx).byName.get("SummonCreature2").fn;
	const fx = { Opcode: 0x103, Parameter1: 1, Parameter2: 0, Resource: "SUMMON" };
	assert.equal(fn(actor(1, 1), null, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(summons.length, 0, "nothing is summoned without a target");
	// target exists but is not on a map: upstream returns APPLIED and summons nothing
	const homeless = { Pos: { x: 0, y: 0 }, getCurrentArea: () => null };
	assert.equal(fn(actor(1, 1), homeless, fx), FX_RESULT.APPLIED);
	assert.equal(summons.length, 0);
});
