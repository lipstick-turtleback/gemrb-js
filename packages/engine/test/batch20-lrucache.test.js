// Batch 20 LRUCache (round 396): the generic linked-list LRU cache. Pins
// SetAt/Lookup, capacity eviction (front oldest, evictionNotice), Touch
// recency, Remove, the eviction predicate, and the duplicate-key no-op.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LRUCache } from "../src/index.js";

class Val {
	constructor(id) {
		this.id = id;
		this.evicted = false;
	}
	evictionNotice() {
		this.evicted = true;
	}
}

test("SetAt (LRUCache.h:71–100) / Lookup (LRUCache.h:102–108)", () => {
	const c = new LRUCache(4);
	const a = new Val("a");
	c.setAt("a", a);
	assert.equal(c.lookup("a"), a);
	assert.equal(c.lookup("missing"), null);
});

test("evicts the front (oldest) when full (LRUCache.h:57,137–152)", () => {
	const c = new LRUCache(2);
	const a = new Val("a"),
		b = new Val("b"),
		d = new Val("d");
	c.setAt("a", a);
	c.setAt("b", b);
	c.setAt("d", d); // full → evict a
	assert.equal(c.lookup("a"), null);
	assert.equal(a.evicted, true, "evictionNotice called");
	assert.equal(c.lookup("b"), b);
	assert.equal(c.lookup("d"), d);
});

test("Touch moves to back, changing eviction order (LRUCache.h:92–103)", () => {
	const c = new LRUCache(2);
	const a = new Val("a"),
		b = new Val("b"),
		d = new Val("d");
	c.setAt("a", a);
	c.setAt("b", b);
	assert.equal(c.touch("a"), true); // a now newest
	c.setAt("d", d); // evicts b (oldest)
	assert.equal(c.lookup("a"), a);
	assert.equal(c.lookup("b"), null);
	assert.equal(c.touch("missing"), false);
});

test("Remove unlinks and erases (LRUCache.h:105–118)", () => {
	const c = new LRUCache(3);
	c.setAt("a", new Val("a"));
	c.setAt("b", new Val("b"));
	assert.equal(c.remove("a"), true);
	assert.equal(c.lookup("a"), null);
	assert.equal(c.remove("a"), false);
	assert.equal(c.lookup("b").id, "b");
});

test("predicate skips non-evictable items (LRUCache.h:142–148)", () => {
	// a is not evictable; b is the last → evicted instead.
	const c = new LRUCache(2, (v) => v.id !== "a");
	const a = new Val("a"),
		b = new Val("b"),
		d = new Val("d");
	c.setAt("a", a);
	c.setAt("b", b);
	c.setAt("d", d);
	assert.equal(c.lookup("a"), a, "a protected by predicate");
	assert.equal(c.lookup("b"), null, "b evicted (last)");
	assert.equal(b.evicted, true);
});

test("duplicate SetAt keeps the original value (LRUCache.h:64–67)", () => {
	const c = new LRUCache(4);
	const a1 = new Val("a1"),
		a2 = new Val("a2");
	c.setAt("a", a1);
	c.setAt("a", a2); // emplace fails → original kept
	assert.equal(c.lookup("a"), a1);
});
