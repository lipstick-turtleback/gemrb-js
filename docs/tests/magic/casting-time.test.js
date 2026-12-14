// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	EffectQueue,
	IE,
	SPL_FLAGS,
	SPLExtHeader,
	Spell,
} from "../../../packages/engine/src/index.js";

test("actor cast delay uses the active round and the signed dword including IWD:EE high words", () => {
	const spl = new Spell();
	spl.ext_headers = [new SPLExtHeader()];
	const game = { time: { round_size: 90 } };
	const caster = new Actor({
		game,
		getSpell: () => spl,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
	});
	caster.Modified[IE.IE_AVATARREMOVAL] = 1;
	caster.SpellResRef = "TRACE";
	for (const [low, high, ticks] of [
		[4, 0, 36],
		[4, 10, 90],
		[0, 65535, 0],
		[1, 4, 90],
	]) {
		spl.ext_headers[0].CastingTime = low + high * 65536;
		assert.equal(caster.spellCast(false, null, 1), ticks);
	}
	spl.ext_headers[0].CastingTime = 4;
	game.time.round_size = 60;
	assert.equal(caster.spellCast(false, null, 1), 24);
	assert.equal(caster.spellCast(true, null, 1), 0);
});

test("the level argument selects the header, and the header's CastingTime is the base", () => {
	// casting-time.md §"The base: level → header → CastingTime" — Scriptable.cpp:1352–1360,
	// Spell.cpp:62–75. Three thresholds (RequiredLevel 1/5/9) with CastingTime 3/5/2, round 90.
	const spl = new Spell();
	const hdr = (RequiredLevel, CastingTime) =>
		Object.assign(new SPLExtHeader(), { RequiredLevel, CastingTime });
	spl.ext_headers = [hdr(1, 3), hdr(5, 5), hdr(9, 2)];
	const caster = new Actor({
		game: { time: { round_size: 90 } },
		getSpell: () => spl,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
	});
	caster.Modified[IE.IE_AVATARREMOVAL] = 1;
	caster.SpellResRef = "TRACE";
	for (const [level, header, ticks] of [
		[1, 0, 27], // 3 × 9
		[4, 0, 27], // still below the second threshold
		[5, 1, 45], // 5 × 9 — a different header, a different base
		[9, 2, 18], // 2 × 9
	]) {
		assert.equal(caster.spellCast(false, null, level), ticks, `level ${level}`);
		assert.equal(caster.SpellHeader, header, `level ${level} resolves to header ${header}`);
	}
});

test("simplified duration reports the level as the index but takes the base from header 0", () => {
	// Spell.h:136–147 forces `which = 0` for SF_SIMPLIFIED_DURATION, while
	// Spell.cpp:62–75 returns the raw level; the two disagree by design.
	const spl = new Spell();
	const hdr = (RequiredLevel, CastingTime) =>
		Object.assign(new SPLExtHeader(), { RequiredLevel, CastingTime });
	spl.ext_headers = [hdr(1, 3), hdr(5, 5), hdr(9, 2)];
	spl.Flags = SPL_FLAGS.SIMPLIFIED_DURATION;
	const caster = new Actor({
		game: { time: { round_size: 90 } },
		getSpell: () => spl,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
	});
	caster.Modified[IE.IE_AVATARREMOVAL] = 1;
	caster.SpellResRef = "TRACE";
	// index 2 would be CastingTime 2 (18 ticks); the forced header 0 is CastingTime 3 (27 ticks)
	assert.equal(caster.spellCast(false, null, 2), 27, "base comes from header 0");
	assert.equal(caster.SpellHeader, 2, "the index keeps the level for the effect block");
});
