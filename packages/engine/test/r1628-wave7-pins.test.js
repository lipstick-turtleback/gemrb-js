// r1628 wave-7 HIGH-fix pins (report: docs/engine/archive/audits/audit-wave7-report.md):
//  - V2: WindowManager.orderRelativeTo reads frontWin AFTER the reorder, so the
//    FocusLost/FocusGained block is live (WindowManager.cpp:206–240).
//  - V4: Actor.rest(hours<8) now carries the oracle's RestoreSpellLevel loop
//    verbatim (Actor.cpp:9319–9333). NOTE: with type=-1 the default typemask is
//    ~0, and FindUnchargedSpell treats SET bits as exclusions (Spellbook.cpp:813),
//    so the loop is a verbatim upstream no-op for spells — pinned as such.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parseMosSync } from "@gemrb-js/formats/plugins/MOSImporter/MOSImporter.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { CREKnownSpell } from "../src/core/Spellbook.js";
import { Actor, IE } from "../src/index.js";

// --- V2 ------------------------------------------------------------------------

function mkWin(id) {
	const w = new Window({ windowId: id, frame: { x: 0, y: 0, w: 100, h: 100 } });
	w.events = [];
	w.focusLost = () => w.events.push("lost");
	w.focusGained = () => w.events.push("gained");
	return w;
}

test("r1628 V2: orderRelativeTo fires FocusLost/FocusGained when the front changes (WindowManager.cpp:222–240)", () => {
	const wm = new WindowManager();
	const a = mkWin(1);
	const b = mkWin(2);
	wm.windows.push(a, b); // a is front
	a.setVisible(true);
	b.setVisible(true);
	// move b to front: oldFront=a, new frontWin=b → both events fire
	const r = wm.orderRelativeTo(b, a, true);
	assert.equal(r, true);
	assert.equal(wm.windows[0], b);
	assert.deepEqual(a.events, ["lost"]);
	assert.deepEqual(b.events, ["gained"]);
	// moving the already-front window again: front unchanged → no events
	a.events.length = 0;
	b.events.length = 0;
	wm.orderRelativeTo(b, a, true);
	assert.deepEqual(a.events, []);
	assert.deepEqual(b.events, []);
});

// --- V4 ------------------------------------------------------------------------

test("r1628 V4: restoreSpellLevel/findUnchargedSpell typemask laws (Actor.cpp:9290–9312, Spellbook.cpp:813–837)", () => {
	const a = new Actor({});
	const book = a.spellbook;
	book.addKnownSpell(new CREKnownSpell("SPWI101", 0, 1), 0);
	book.setMemorizableSpellsCount(4, 1, 0);
	// memorize two copies in book type 1, both uncharged (Flags 0)
	book.memorizeSpell({ SpellResRef: "spwi101", Type: 1, Level: 0 }, false);
	book.memorizeSpell({ SpellResRef: "spwi101", Type: 1, Level: 0 }, false);
	assert.equal(book.getMemorizedSpell(1, 0, 0).Flags, 0);
	assert.equal(book.getMemorizedSpell(1, 0, 1).Flags, 0);
	// typemask is an EXCLUSION bitfield: -1 (~0) sets every bit → every book skipped
	assert.equal(book.findUnchargedSpell(-1, 0), null);
	assert.equal(a.restoreSpellLevel(1, -1), 0, "default typemask ~0 excludes all books");
	assert.equal(book.getMemorizedSpell(1, 0, 0).Flags, 0, "nothing charged with -1");
	// case 0 → typemask ~2 = -3: book 0 excluded (-3&1=1), book 1 allowed (-3&2=0)
	assert.equal(a.restoreSpellLevel(1, 0), 1, "book-1 level-1 spell charged, returns level");
	assert.equal(book.getMemorizedSpell(1, 0, 0).Flags, 1);
	assert.equal(book.getMemorizedSpell(1, 0, 1).Flags, 0, "only one level restored per call");
});

test("DEF-2: recharge checks the exact level once and rejects the signed overflow case (Actor.cpp:9290–9312)", () => {
	const actor = new Actor();
	const searches = [];
	actor.spellbook.findUnchargedSpell = (type, level) => {
		assert.ok(searches.length < 2, "the level lookup is bounded");
		searches.push([type, level]);
		return null;
	};
	assert.equal(actor.restoreSpellLevel(3, 0), 0);
	assert.equal(actor.restoreSpellLevel(0x80000000, 0), 0);
	assert.deepEqual(searches, [[~2, 3]]);
});

test("r1628 V4: partial rest carries the oracle loop verbatim — no spell recharge with type=-1 (Actor.cpp:9319–9333)", () => {
	const a = new Actor({});
	const book = a.spellbook;
	book.addKnownSpell(new CREKnownSpell("SPWI101", 0, 1), 0);
	book.setMemorizableSpellsCount(4, 1, 0);
	book.memorizeSpell({ SpellResRef: "spwi101", Type: 1, Level: 0 }, false);
	book.memorizeSpell({ SpellResRef: "spwi101", Type: 1, Level: 0 }, false);
	const game = { gameTime: 1000, time: { hour_sec: 300 }, services: {} };
	let calls = 0;
	const orig = a.restoreSpellLevel.bind(a);
	a.restoreSpellLevel = (level, type) => {
		calls++;
		assert.equal(type, -1, "loop always passes -1 (Actor.cpp:9327)");
		return orig(level, type);
	};
	a.rest(1, game); // remaining = 10
	assert.ok(calls > 0, "RestoreSpellLevel loop is present in the partial branch");
	assert.ok(calls <= 15, "loop walks levels 1..15 max (level < 16)");
	// verbatim upstream: typemask ~0 excludes every book → no spell recharged
	assert.equal(book.getMemorizedSpell(1, 0, 0).Flags, 0);
	assert.equal(book.getMemorizedSpell(1, 0, 1).Flags, 0);
	// full rest clears fatigue and charges everything (Actor.cpp:9336–9346)
	a.setBase(IE.IE_FATIGUE, 5);
	a.rest(8, game);
	assert.equal(a.getBase(IE.IE_FATIGUE), 0);
	assert.equal(book.getMemorizedSpell(1, 0, 0).Flags, 1, "full rest charges all spells");
	assert.equal(book.getMemorizedSpell(1, 0, 1).Flags, 1);
});

// --- V8 ------------------------------------------------------------------------

test("r1628 V8: MOS dimension cap refuses ~17 GB RGBA allocations (rule 21; w7 V8, MOSImporter.cpp:29–34,88)", () => {
	// V1: two uint16 dims — 65535x65535 would allocate ~17 GB without the cap
	const v1 = new Uint8Array(24);
	v1.set(Buffer.from("MOS V1  "), 0);
	const dv1 = new DataView(v1.buffer);
	dv1.setUint16(8, 0xffff, true);
	dv1.setUint16(10, 0xffff, true);
	assert.throws(() => parseMosSync({ name: "evil1.mos", bytes: v1 }), /RGBA cap/);
	// V2: two int32 dims pass the old isSafeInteger guard but hit the same cap
	const v2 = new Uint8Array(24);
	v2.set(Buffer.from("MOS V2  "), 0);
	const dv2 = new DataView(v2.buffer);
	dv2.setInt32(8, 0xffff, true);
	dv2.setInt32(12, 0xffff, true);
	assert.throws(() => parseMosSync({ name: "evil2.mos", bytes: v2 }), /RGBA cap/);
	// a sane header still parses (full decode covered by mos.test.js)
	const ok = new Uint8Array(24 + 1024 + 4 + 3);
	ok.set(Buffer.from("MOS V1  "), 0);
	const dvo = new DataView(ok.buffer);
	dvo.setUint16(8, 3, true);
	dvo.setUint16(10, 1, true);
	dvo.setUint16(12, 1, true);
	dvo.setUint16(14, 1, true);
	dvo.setUint32(16, 64, true);
	dvo.setUint32(20, 24, true);
	const mos = parseMosSync({ name: "ok.mos", bytes: ok });
	assert.equal(mos.width, 3);
});
