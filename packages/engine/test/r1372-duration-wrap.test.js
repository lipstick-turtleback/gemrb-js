// r1372 — ieDword duration wrap: Effect::PrepareDuration (Effect.cpp:181–184) and the
// inTicks arm of EffectQueue::ApplyEffect (EffectQueue.cpp:1191–1223): add gameTime to Duration as
// UNSIGNED 32-bit — the sum wraps mod 2^32, it does not grow past 2^32 in JS.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { EffectQueue } from "../src/core/EffectQueue.js";

test("r1372 PrepareDuration wraps mod 2^32 (Effect.cpp:183)", () => {
	const fx = new Effect();
	fx.Duration = 0xffffffff; // 1 tick short of the wrap
	fx.prepareDuration(0x10, 15); // 0xffffffff*15 overflows even in float — check the law via smaller values
	// use values that overflow 2^32 exactly: Duration*15 + gameTime >= 2^32
	const g = new Effect();
	g.Duration = 0x20000000; // *15 = 0x1E0000000 > 2^32
	g.prepareDuration(0, 15);
	assert.equal(g.Duration, (0x20000000 * 15) % 2 ** 32, "wraps mod 2^32, not 0x1E0000000");
	assert.equal(g.Duration, 0xe0000000);
	// zero duration -> 1 tick + gameTime
	const z = new Effect();
	z.Duration = 0;
	z.prepareDuration(100, 15);
	assert.equal(z.Duration, 101);
});

test("DUR-1: duration conversion preserves the low product before adding the clock (Effect.cpp:181–185)", () => {
	const effect = new Effect();
	effect.Duration = 0xffffffff;
	effect.prepareDuration(100, 0xffffffff);
	assert.equal(effect.Duration, 101);
});

test("r1372 EffectQueue inTicks arm wraps Duration + GameTime mod 2^32 (EffectQueue.cpp:1191)", () => {
	const q = new EffectQueue({
		getGameTime: () => 0xffffff00,
		defaultTicksPerSec: 15,
		pstflags: false,
	});
	const fx = new Effect();
	fx.Opcode = 1;
	fx.TimingMode = FX_DURATION.INSTANT_LIMITED_TICKS; // inTicks arm
	fx.Duration = 0x200; // + 0xffffff00 = 0x100000100 → wraps to 0x100
	fx.SourceFlags = 0;
	const target = { Pos: { x: 0, y: 0 }, fxqueue: q, setPosition() {}, getStat: () => 0 };
	q.applyEffect(target, fx, 1, 0);
	assert.equal(fx.Duration, 0x100, "wrapped mod 2^32, not 0x100000100");
});
