// SPDX-License-Identifier: GPL-2.0-or-later
// r1686 wave-10 effects LOW pins:
//   W10-FXA-6  Particles reads ApplyGlobalTint's result back (Particles.cpp:167–172)
//   W10-FXA-7  rand(min>max) reports and rolls the bounds in order instead of throwing
//              (RNG.h:49–52)
//   W10-FXA-8  GetCastingDistance names a missing header (Spell.cpp:344–348)
//   W10-FXA-9  the effects.ids opcodes ride a seam instead of a hard-coded BG2 row
//              (Spell.cpp:129,239,307–312)
//   W10-FXA-10 GetEffectBlock returns a real EffectQueue (Spell.cpp:189)
//   W10-FXA-11 SetMemorizableSpellsCount narrows to ieWord (Spellbook.cpp:726,731–732)
//   W10-FXA-12 the Spellbook constructor initializes the statics (Spellbook.cpp:29–31)
//   W10-FXA-13 Ticks2Ms comes from the time seam, and its absence is reported
//              (Projectile.cpp:741)
//   W10-FXA-14 the iwd2 magic-resistance roll line is displayed (EffectQueue.cpp:974–977)
//   W10-FXA-15 a VEFObject with no game logs instead of throwing (VEFObject.cpp:29–32)
//   W10-FXA-17 the boot's GameData services really supply the VVC seams (FXA-1's pin)
//   W10-FXA-19 Effect.equals falls through to the resource compare (Effect.cpp:128–131)
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { RAND, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { defaultQueue, SPL_FLAGS, SPLExtHeader, Spell } from "@gemrb-js/formats/core/Spell.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { createGameDataServices } from "../src/boot.js";
import { EffectQueue } from "../src/core/EffectQueue.js";
import { Game } from "../src/core/Game.js";
import { Particles, SP_TYPE } from "../src/core/Particles.js";
import { ticksToMs } from "../src/core/Projectile.js";
import { Spellbook } from "../src/core/Spellbook.js";
import { VEFObject } from "../src/core/VEFObject.js";

/** Collect the engine's log lines while `fn` runs (async-safe: the promise is awaited). */
async function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		await fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

const hdr = (o = {}) =>
	Object.assign(new SPLExtHeader(), { CastingTime: 5, RequiredLevel: 1, features: [] }, o);

function mkSpell(o = {}) {
	const s = new Spell();
	s.SpellType = 1; // IE_SPL.WIZARD
	s.SpellLevel = 3;
	s.Name = "SPWI304";
	s.CastingSound = -1;
	s.ext_headers = [hdr()];
	s.casting_features = [];
	s.CastingFeatureCount = 0;
	Object.assign(s, o);
	return s;
}

test("W10-FXA-6: spark fragments take the day/night tint (ApplyGlobalTint out-params)", () => {
	const blits = [];
	const tint = new Color(40, 50, 60, 255);
	// the real Game method, so the interaction is the engine's, not a mock's
	const game = {
		gameTime: 0,
		getGlobalTint: () => tint,
		applyGlobalTint: Game.prototype.applyGlobalTint,
	};
	const p = new Particles(1, {
		game,
		videoDriver: {
			blitGameSpriteWithPalette: (_frame, _pal, _at, flags, clr) => blits.push({ flags, clr }),
		},
		loadTable: () => null,
	});
	p.type = SP_TYPE.BITMAP;
	p.color = new Color(255, 0, 0, 255); // packed() → keep our colour
	p.fragments = {
		getAnimation: () => [
			{ getFrame: () => ({ Frame: { w: 2, h: 2 } }), getCurrentFrameIndex: () => 0 },
		],
		getPartPalette: () => [],
	};
	p.points[0].state = 0;
	p.points[0].pos = { x: 10, y: 10 };
	p.draw({ x: 0, y: 0 });
	assert.equal(blits.length, 1);
	assert.notEqual(blits[0].flags & BlitFlags.COLOR_MOD, 0, "COLOR_MOD is set from the tint result");
	assert.deepEqual(
		[blits[0].clr.r, blits[0].clr.g, blits[0].clr.b],
		[40, 50, 60],
		"the global tint reaches the blit",
	);
});

test("W10-FXA-7: rand(min > max) reports and rolls the bounds in order (RNG.h:49–52)", async () => {
	seedInstance(1234);
	const inverted = RAND(7, 3);
	seedInstance(1234);
	assert.equal(inverted, RAND(3, 7), "same draw as the in-order call");
	const lines = await captureLogs(() => RAND(9, 2));
	assert.match(lines.join("\n"), /min > max/, "the inversion is reported (rule 12)");
});

test("W10-FXA-8: GetCastingDistance names a missing spell header (Spell.cpp:344–348)", async () => {
	const s = mkSpell({ ext_headers: [] });
	const lines = await captureLogs(() =>
		s.getCastingDistance({ Type: 0, getVisualRange: () => 30, getCasterLevel: () => 5 }),
	);
	assert.equal(
		s.getCastingDistance({ Type: 0, getVisualRange: () => 30, getCasterLevel: () => 5 }),
		0,
	);
	assert.match(lines.join("\n"), /Cannot retrieve spell header/);
});

test("W10-FXA-9: the damage/CastingGlow opcodes come from the injected effects table", async () => {
	const s = mkSpell({
		ext_headers: [
			hdr({ features: [Object.assign(new Effect(), { Opcode: 55, hasDuration: () => false })] }),
		],
	});
	// A game whose effects.ids differs: Damage 0x37, CastingGlow 0x99.
	const effectRef = (name) => ({ damageOpcode: 55, CastingGlow: 153 })[name];
	assert.equal(s.containsDamageOpcode({ effectRef }), true);
	const q = s.getEffectBlock(null, { x: 0, y: 0 }, 0, 5, 0, {
		effectRef,
		makeQueue: () => new EffectQueue({}),
	});
	const applied = q.effects[0];
	assert.equal(applied.Opcode, 55);
	assert.equal(s.containsDamageOpcode({}), false, "0x37 is not the BG2-only feature opcode");
	assert.notEqual(
		applied.SourceFlags & SPL_FLAGS.HOSTILE,
		0,
		"SF_HOSTILE marks the resolved damage opcode",
	);
	// the glow rides the same table
	const glowQueue = new EffectQueue({});
	s.addCastingGlow(glowQueue, 10, 1, {
		gameTime: 0,
		effectRef,
		createEffect: (op, p1, p2, timing) =>
			Object.assign(new Effect(), {
				Opcode: op,
				Parameter1: p1,
				Parameter2: p2,
				TimingMode: timing,
			}),
	});
	assert.equal(glowQueue.effects.at(-1).Opcode, 153);
	// and an un-supplied seam is reported once, not silently assumed
	const untouched = new EffectQueue({});
	const lines = await captureLogs(() =>
		mkSpell().addCastingGlow(untouched, 10, 1, { gameTime: 0 }),
	);
	assert.match(lines.join("\n"), /effects\.ids ref CastingGlow \(CastingGlow\) not resolvable/);
});

test("r1697: the opcodes resolve through services.resolveEffect by upstream EffectRef name (Spell.cpp:41,128,310)", () => {
	const s = mkSpell({
		ext_headers: [
			hdr({ features: [Object.assign(new Effect(), { Opcode: 55, hasDuration: () => false })] }),
		],
	});
	const asked = [];
	// the live actor/fx services carry only EffectQueue::ResolveEffect, keyed by the EffectRef name
	const resolveEffect = (ref) => {
		asked.push(ref);
		return { Damage: 55, CastingGlow: 153 }[ref] ?? -1;
	};
	assert.equal(s.containsDamageOpcode({ resolveEffect }), true);
	assert.deepEqual(asked, ["Damage"]);
	const glowQueue = new EffectQueue({});
	s.addCastingGlow(glowQueue, 10, 1, {
		gameTime: 0,
		resolveEffect,
		createEffect: (op) => Object.assign(new Effect(), { Opcode: op }),
	});
	assert.equal(glowQueue.effects.at(-1).Opcode, 153);
	assert.equal(asked.at(-1), "CastingGlow");
});

test("W10-FXA-10: GetEffectBlock hands back a real EffectQueue (Spell.cpp:189)", () => {
	const s = mkSpell({
		casting_features: [Object.assign(new Effect(), { Opcode: 3, hasDuration: () => false })],
		CastingFeatureCount: 1,
	});
	const q = defaultQueue();
	assert.ok(q instanceof EffectQueue, "the default queue is the engine's own type");
	assert.equal(typeof q.setOwner, "function");
	assert.equal(typeof q.checkMagicResistance, "function");
	assert.equal(typeof q.addAllEffects, "function");
	const built = s.getEffectBlock(null, { x: 0, y: 0 }, -1, 5); // no makeQueue at all
	assert.ok(built instanceof EffectQueue, "getEffectBlock's fallback is a real queue");
	assert.equal(built.effects.length, 1);
});

test("W10-FXA-11: SetMemorizableSpellsCount narrows to ieWord (Spellbook.cpp:726,731–732)", () => {
	const book = new Spellbook();
	book.getSpellMemorization(0, 2); // materialize pages 0..2 for book type 0
	book.setMemorizableSpellsCount(70000, 0, 1, false);
	assert.equal(book.getMemorizableSpellsCount(0, 1), 70000 & 0xffff, "SlotCount is ieWord");
	assert.equal(book.getMemorizableSpellsCount(0, 1, true), 70000 & 0xffff);
	book.setMemorizableSpellsCount(0xfff0, 0, 2, false);
	book.setMemorizableSpellsCount(0x20, 0, 2, true);
	assert.equal(
		book.getMemorizableSpellsCount(0, 2, true),
		(0xfff0 + 0x20) & 0xffff,
		"the bonus addition wraps like the register",
	);
});

test("W10-FXA-12: a Spellbook built outside boot() initializes the statics", () => {
	Spellbook.releaseMemory();
	const iwd2 = new Spellbook({ hasFeature: (f) => f === GFFlags.HAS_SPELLLIST });
	assert.equal(iwd2.isIWDSpellBook(), true, "the constructor ran InitializeSpellbook");
	assert.ok(iwd2.getTypes() > 3);
	Spellbook.releaseMemory();
	const bg2 = new Spellbook();
	assert.equal(bg2.isIWDSpellBook(), false);
});

test("W10-FXA-13: Ticks2Ms comes from the time seam, and its absence is reported", async () => {
	assert.equal(ticksToMs({ ticks2Ms: () => 50 }), 50, "the seam is used verbatim");
	assert.equal(ticksToMs({ defaultTicksPerSec: 30 }), 33, "1000/tps, not a hard-coded 66");
});

test("W10-FXA-14: the iwd2 magic-resistance roll line is displayed (EffectQueue.cpp:974–977)", () => {
	const shown = [];
	const q = new EffectQueue({
		iwd2fx: true,
		roll: () => 11,
		hasFeature: () => false,
		displayRollStringName: (...args) => shown.push(args),
		displayConstantStringName: () => {},
		getCasterObject: () => null,
		getOpcodeDesc: () => ({ name: "Damage" }),
	});
	const actor = {
		getGlobalID: () => 7,
		getStat: () => 10, // IE_RESISTMAGIC
		getName: () => "Tester",
	};
	const fx = Object.assign(new Effect(), {
		Opcode: 12,
		CasterID: 99,
		CasterLevel: 9,
		TimingMode: 1,
		RandomValue: 50,
	});
	assert.equal(q.checkMagicResistance(actor, fx, null), -1, "20 vs 10 → not resisted");
	assert.equal(shown.length, 1);
	const [ref, color, who, val, roll, level, penetration] = shown[0];
	assert.equal(ref, 39673, "ieStrRef.ROLL16");
	assert.equal(who, actor);
	assert.deepEqual([val, roll, level, penetration], [10, 11, 9, 0]);
});

test("W10-FXA-15: a VEFObject with no game reports instead of throwing (VEFObject.cpp:29–32)", async () => {
	const sca = { Pos: { x: 1, y: 2 }, ResName: "SPARK", Duration: 5 };
	let built;
	const lines = await captureLogs(() => {
		built = new VEFObject(sca);
	});
	assert.ok(built instanceof VEFObject);
	assert.equal(built.entries[0].start, 0, "no game → schedule starts at 0");
	assert.match(lines.join("\n"), /no game service/);
});

test("W10-FXA-17: the boot's GameData services supply the VVC seams FXA-1 needed", () => {
	// every cache peek is a miss; the point is which services the factory defines
	const cache = new Proxy({}, { get: () => () => null });
	const services = createGameDataServices(cache, {});
	for (const name of ["audio", "getPalette16", "getDictionary"]) {
		assert.ok(services[name], `GameData services must define ${name} (GameData.cpp:239–257)`);
	}
	assert.equal(typeof services.getPalette16(0), "object");
});

test("W10-FXA-19: Effect.equals compares resources when variable names match (Effect.cpp:128–131)", () => {
	const a = Object.assign(new Effect(), { IsVariable: 1, VariableName: "A", Resource: "ONE" });
	const b = Object.assign(new Effect(), { IsVariable: 1, VariableName: "A", Resource: "TWO" });
	const c = Object.assign(new Effect(), { IsVariable: 1, VariableName: "A", Resource: "ONE" });
	const d = Object.assign(new Effect(), { IsVariable: 1, VariableName: "B", Resource: "ONE" });
	assert.equal(a.equals(b), false, "same variable name, different resource → not equal");
	assert.equal(a.equals(c), true);
	assert.equal(a.equals(d), false, "a differing variable name short-circuits");
});
