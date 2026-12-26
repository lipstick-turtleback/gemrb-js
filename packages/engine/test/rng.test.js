// Wave-0 faithful port pins: core/RNG.h + RNG.cpp (round 309).
// mt19937_64 reference vectors (Matsumoto's mt19937-64.c, default seed 5489),
// the libstdc++ uniform_int_distribution downscale law, and the RNG.h quirks
// (min==max no-draw, the rand()%-foo signum rescue, bernoulli canonical).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { roll } from "@gemrb-js/formats/core/RNG.js";
import {
	getInstance,
	MT19937_64,
	RAND,
	RandomFlip,
	RandomPoint,
	RNG,
	seedInstance,
} from "../src/index.js";

test("mt19937_64 reference vectors, seed 5489 (standard test output)", () => {
	const e = new MT19937_64();
	const expected = [
		14514284786278117030n,
		4620546740167642908n,
		13109570281517897720n,
		17462938647148434322n,
		355488278567739596n,
		7469126240319926998n,
		4635995468481642529n,
		418970542659199878n,
		9604170989252516556n,
		6358044926049913402n,
	];
	for (const want of expected) {
		assert.equal(e.next(), want);
	}
});

test("mt19937_64 reseed reproduces the sequence; distinct seeds diverge", () => {
	const a = new MT19937_64(12345n);
	const b = new MT19937_64(12345n);
	const c = new MT19937_64(12346n);
	for (let i = 0; i < 1000; i++) {
		const x = a.next();
		assert.equal(x, b.next());
		if (i < 10) assert.notEqual(x, c.next());
		else c.next();
	}
	a.seed(999n);
	b.seed(999n);
	assert.equal(a.next(), b.next());
});

test("mt19937_64 draws stay in [0, 2^64) across the twist boundary", () => {
	const e = new MT19937_64(42n);
	for (let i = 0; i < 2000; i++) {
		const x = e.next();
		assert.ok(x >= 0n && x <= 0xffffffffffffffffn);
	}
});

test("rand min==max returns without a draw (RNG.h:40–42)", () => {
	const r = new RNG(7);
	const before = r.engine.index;
	assert.equal(r.rand(5, 5), 5);
	assert.equal(r.engine.index, before, "no engine draw");
});

test("rand(0, negative) is the signum rescue: −rand(0, +|max|) (RNG.h:43–47)", () => {
	const a = new RNG(7);
	const b = new RNG(7);
	for (let i = 0; i < 50; i++) {
		const neg = a.rand(0, -10);
		const pos = b.rand(0, 10);
		assert.equal(neg, -pos);
		assert.ok(neg <= 0 && neg >= -10);
	}
});

test("rand min>max rolls in order instead of throwing (upstream assert, RNG.h:48–52)", () => {
	// Release-build upstream: assert(false) compiles out and the inverted bounds still
	// go into the distribution. r1686 W10-FXA-7 — the port threw a RangeError out of
	// RAND, aborting the caller's update (and with no log); it now reports and rolls
	// the bounds in order.
	const inverted = new RNG(7);
	const ordered = new RNG(7);
	assert.equal(inverted.rand(10, 5), ordered.rand(5, 10), "one draw, bounds in order");
});

test("rand bounds + coverage over the libstdc++ downscale (RNG.h:52–58)", () => {
	const r = new RNG(2026);
	const seen = new Set();
	for (let i = 0; i < 20000; i++) {
		const v = r.rand(1, 6);
		assert.ok(v >= 1 && v <= 6, `d6 out of range: ${v}`);
		seen.add(v);
	}
	assert.equal(seen.size, 6, "every face appears");
	// non-power-of-two range exercises the rejection loop
	const seen10 = new Set();
	for (let i = 0; i < 20000; i++) {
		const v = r.rand(0, 9);
		assert.ok(v >= 0 && v <= 9);
		seen10.add(v);
	}
	assert.equal(seen10.size, 10);
});

test("rand default range is [0, INT32_MAX-1] (RNG.h:36)", () => {
	const r = new RNG(1);
	for (let i = 0; i < 1000; i++) {
		const v = r.rand();
		assert.ok(Number.isInteger(v) && v >= 0 && v <= 0x7ffffffe);
	}
});

test("randPct is the bernoulli canonical compare (RNG.h:62–66)", () => {
	const r = new RNG(99);
	assert.equal(r.randPct(0), false, "p=0 never fires");
	assert.equal(r.randPct(1), true, "p=1 always fires (canonical < 1)");
	let hits = 0;
	const n = 20000;
	for (let i = 0; i < n; i++) if (r.randPct(0.25)) hits++;
	assert.ok(Math.abs(hits / n - 0.25) < 0.02, `p=0.25 frequency ${hits / n}`);
	// determinism: same seed, same sequence
	const a = new RNG(5);
	const b = new RNG(5);
	for (let i = 0; i < 100; i++) assert.equal(a.randPct(0.5), b.randPct(0.5));
});

test("singleton free functions: RAND/RandomFlip/RandomPoint draw order (RNG.h:72–99)", () => {
	seedInstance(31337);
	const x = RAND(0, 100);
	seedInstance(31337);
	const y = getInstance().rand(0, 100);
	assert.equal(x, y, "RAND rides the singleton");
	seedInstance(31337);
	const p = RandomPoint(0, 10, 0, 20);
	seedInstance(31337);
	const qx = RAND(0, 10);
	const qy = RAND(0, 20);
	assert.equal(p.x, qx, "x drawn first");
	assert.equal(p.y, qy, "then y");
	seedInstance(31337);
	const f = RandomFlip();
	seedInstance(31337);
	assert.equal(f, RAND(0, 1));
	assert.ok(f === 0 || f === 1);
});

test("Interface Roll guards and large dice counts do not advance the generator", () => {
	seedInstance(1234);
	const reference = new RNG(1234);
	assert.equal(roll(0, 6, 7), 7);
	assert.equal(roll(3, 0, 7), 7);
	assert.equal(roll(-1, 6, -4), -4);
	assert.equal(roll(101, 3, 7), 158);
	assert.equal(RAND(), reference.rand());
});

test("Interface Roll sums one inclusive die per throw through the 100-dice boundary", () => {
	seedInstance(99);
	const reference = new RNG(99);
	let expected = -3;
	for (let i = 0; i < 100; i++) expected += reference.rand(1, 6);
	assert.equal(roll(100, 6, -3), expected);
	assert.equal(RAND(), reference.rand(), "exactly the expected draws were consumed");
});
