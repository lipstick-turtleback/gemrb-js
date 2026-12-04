// Wave-0 faithful port pins: RGBAColor.h, MurmurHash.h/.cpp, Palette.h/.cpp,
// CircularBuffer.h, Cache.h (round 311). The Color g/b-swap arithmetic quirk,
// uchar wrapping, Murmur3_32 (BigInt cross-check), palette gradient/version
// laws, circular-buffer recency, and RCCache refcount semantics.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CircularBuffer,
	Color,
	ColorBlack,
	ColorOrange,
	ColorWhite,
	ColorYellow,
	MurmurHash3_32,
	Palette,
	RCCache,
	RGBModifier,
} from "../src/index.js";

test("Color packed ctor + Packed round-trip (RGBAColor.h:21–24,69–72)", () => {
	const c = new Color(0x12345678);
	assert.equal(c.r, 0x12);
	assert.equal(c.g, 0x34);
	assert.equal(c.b, 0x56);
	assert.equal(c.a, 0x78);
	assert.equal(c.packed(), 0x12345678);
	assert.ok(new Color(1, 2, 3, 4).equals(new Color(0x01020304)));
});

test("Color FromBGRA/ARGB/ABGR (RGBAColor.h:74–87)", () => {
	const px = 0xaabbccdd;
	// FromBGRA: Color(px>>8, px>>16, px>>24, px) → uchar truncation per channel
	assert.ok(Color.fromBGRA(px).equals(new Color(0xcc, 0xbb, 0xaa, 0xdd)));
	assert.ok(Color.fromARGB(px).equals(new Color(0xbb, 0xcc, 0xdd, 0xaa)));
	assert.ok(Color.fromABGR(px).equals(new Color(0xdd, 0xcc, 0xbb, 0xaa)));
});

test("Color arithmetic SWAPS g and b — upstream quirk kept (RGBAColor.h:36–66)", () => {
	const a = new Color(10, 20, 30, 40);
	const b = new Color(1, 2, 3, 4);
	const sum = a.add(b);
	// ctor(r, b, g, a): r=11, g=(30+3)=33, b=(20+2)=22, a=44
	assert.deepEqual([sum.r, sum.g, sum.b, sum.a], [11, 33, 22, 44]);
	const diff = a.sub(b);
	assert.deepEqual([diff.r, diff.g, diff.b, diff.a], [9, 27, 18, 36]);
	const half = a.div(2);
	assert.deepEqual([half.r, half.g, half.b, half.a], [5, 15, 10, 20]);
	const m = new Color(10, 20, 30, 40);
	m.imul(2);
	// +=/*= mutate members directly (r*=, b*=, g*=, a*=) — no observable swap
	assert.deepEqual([m.r, m.g, m.b, m.a], [20, 40, 60, 80]);
	const ia = new Color(10, 20, 30, 40);
	ia.iadd(new Color(1, 2, 3, 4));
	assert.deepEqual([ia.r, ia.g, ia.b, ia.a], [11, 22, 33, 44]);
});

test("Color uchar wrap on overflow/underflow", () => {
	const a = new Color(250, 250, 250, 250);
	const b = new Color(10, 10, 10, 10);
	const s = a.add(b);
	assert.equal(s.r, 4, "260 & 0xff");
	const d = new Color(1, 1, 1, 1).sub(new Color(2, 2, 2, 2));
	assert.equal(d.r, 255, "−1 wraps");
	const m = new Color(200, 0, 0, 0);
	m.imul(2);
	assert.equal(m.r, 144, "400 & 0xff");
});

test("named colors: ColorOrange IS yellow upstream (RGBAColor.h:104)", () => {
	assert.ok(ColorOrange.equals(ColorYellow));
	assert.ok(ColorBlack.equals(new Color(0, 0, 0, 255)));
	assert.ok(ColorWhite.equals(new Color(255, 255, 255, 255)));
});

// Independent BigInt implementation of MurmurHash.cpp:27–50 (different
// numeric representation — a genuine cross-check of the imul/>>>0 port).
function bigIntMurmur(words) {
	const M = (1n << 32n) - 1n;
	const mul = (a, b) => (a * b) & M;
	const rotl = (x, n) => ((x << BigInt(n)) | (x >> BigInt(32 - n))) & M;
	let state = 0n;
	for (const w of words) {
		let v = BigInt(w) & M;
		v = mul(v, 0xcc9e2d51n);
		v = rotl(v, 15);
		v = mul(v, 0x1b873593n);
		state ^= v;
		state = rotl(state, 13);
		state = (mul(state, 5n) + 0xe6546b64n) & M;
	}
	let h = state ^ (BigInt(words.length) * 4n);
	h ^= h >> 16n;
	h = mul(h, 0x85ebca6bn);
	h ^= h >> 13n;
	h = mul(h, 0xc2b2ae35n);
	h ^= h >> 16n;
	return Number(h & M);
}

test("MurmurHash3_32 matches the BigInt cross-check", () => {
	const cases = [[], [0], [1], [0x12345678], [0xffffffff, 0, 42], [1, 2, 3, 4, 5, 6, 7]];
	for (const words of cases) {
		const h = new MurmurHash3_32();
		for (const w of words) h.feed(w);
		assert.equal(h.getHash().value, bigIntMurmur(words), `words ${words}`);
	}
});

test("MurmurHash properties: empty=0, order-sensitive, deterministic", () => {
	assert.equal(new MurmurHash3_32().getHash().value, 0);
	const a = new MurmurHash3_32();
	a.feed(1);
	a.feed(2);
	const b = new MurmurHash3_32();
	b.feed(2);
	b.feed(1);
	assert.notEqual(a.getHash().value, b.getHash().value);
	assert.ok(a.getHash().equals(a.getHash()));
	assert.ok(a.getHash().notEquals(b.getHash()));
});

test("Palette gradient ctor: transparent-green index 0, opaque lerp (Palette.cpp:14–29)", () => {
	const p = new Palette(new Color(255, 0, 0, 255), new Color(0, 0, 255, 255));
	assert.ok(p.getColorAt(0).equals(new Color(0, 255, 0, 0)), "IE transparency index");
	assert.ok(p.getColorAt(255).equals(new Color(255, 0, 0, 255)), "full color at 255");
	const mid = p.getColorAt(128);
	assert.ok(mid.r > 100 && mid.b < 150 && mid.a === 255);
	assert.ok(p.hasAlpha());
});

test("Palette version equality + SetColor/TranslucentShadowColor (Palette.cpp:32–86)", () => {
	const a = new Palette();
	const b = new Palette();
	assert.ok(a.equals(b), "empty palettes share a version");
	a.setColor(5, new Color(1, 2, 3, 4));
	assert.ok(a.notEquals(b));
	b.setColor(5, new Color(1, 2, 3, 4));
	assert.ok(a.equals(b), "same colors → same version");
	const before = a.getVersion().value;
	a.translucentShadowColor(true);
	assert.equal(a.getColorAt(1).a, 128);
	assert.notEqual(a.getVersion().value, before);
	a.translucentShadowColor(false);
	assert.equal(a.getColorAt(1).a, 255, "disable sets 255, not the original alpha");
	// restoring the ORIGINAL color[1] (alpha 0 in an empty palette) restores
	// the version — hashing is over the exact bytes.
	a.setColor(1, new Color(0, 0, 0, 0));
	assert.equal(a.getVersion().value, before, "exact bytes → exact version");
});

test("Palette CopyColors + named flag", () => {
	const p = new Palette(true);
	assert.ok(p.isNamed());
	const src = Array.from({ length: 256 }, (_, i) => new Color(i, 0, 0, 255));
	p.copyColors(src);
	assert.ok(p.getColorAt(100).equals(new Color(100, 0, 0, 255)));
	p.copyColors(200, [new Color(9, 9, 9, 9)]);
	assert.ok(p.getColorAt(200).equals(new Color(9, 9, 9, 9)));
	assert.equal(RGBModifier.BRIGHTEN, 3);
});

test("CircularBuffer: unique move-to-back, front eviction, newest-first Retrieve", () => {
	const cb = new CircularBuffer(3, "none");
	cb.append("a");
	cb.append("b");
	cb.append("c");
	assert.equal(cb.size(), 3);
	assert.equal(cb.retrieve(0), "c", "index 0 is newest");
	assert.equal(cb.retrieve(2), "a");
	cb.append("a"); // unique: erase old a, push back
	assert.deepEqual([...cb], ["b", "c", "a"]);
	cb.append("d"); // full: evict front (b)
	assert.deepEqual([...cb], ["c", "a", "d"]);
	assert.equal(cb.retrieve(99), "none", "out of range → default");
	cb.append("c", false); // non-unique: full → evict front, duplicate allowed
	assert.deepEqual([...cb], ["a", "d", "c"]);
});

test("RCCache refcount semantics (Cache.h:41–97)", () => {
	const c = new RCCache();
	assert.equal(c.getResource("x"), null);
	assert.equal(c.refCount("x"), -1);
	const { value, inserted } = c.setAt("x", { data: 1 });
	assert.ok(inserted);
	assert.equal(value.data, 1);
	assert.equal(c.refCount("x"), 1, "initial refCount 1");
	const again = c.setAt("x", { data: 2 });
	assert.ok(!again.inserted, "emplace never overwrites");
	assert.equal(again.value.data, 1);
	assert.equal(c.getResource("x").data, 1);
	assert.equal(c.refCount("x"), 2, "GetResource bumps");
	assert.equal(c.decRef("x", true), 1);
	assert.equal(c.decRef("x", true), 0, "evicted at zero");
	assert.equal(c.refCount("x"), -1);
	assert.equal(c.decRef("missing", true), -1);
	c.setAt("y", 5);
	c.getResource("y");
	assert.equal(c.decRef("y", false), 1, "no-remove keeps the entry at 0");
	c.decRef("y", false);
	assert.equal(c.refCount("y"), 0, "floor at 0");
	assert.equal(c.decRef("y", false), 0);
});
