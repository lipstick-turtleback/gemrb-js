// Round 676 (Batch 299): Map cursor + map notes.
// Faithful pins for GetCursor (Map.cpp:1090–1102), AddMapNote (Map.cpp:277–282)
// and RemoveMapNote (Map.cpp:284–292).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap, IE_CURSOR, Point, TileMap } from "../src/index.js";

const mkMap = () => new AreaMap("AR01", new TileMap());
// searchmap bits (PATH_MAP_FLAGS): IMPASSABLE 0, PASSABLE 1, TRAVEL 2.
const withBlocked = (bits, explored = true) => {
	const m = mkMap();
	m.isExplored = () => explored;
	m.getBlocked = () => bits;
	return m;
};

test("GetCursor: unexplored → invalid (Map.cpp:1091–1093)", () => {
	assert.equal(withBlocked(1, false).getCursor(new Point(0, 0)), IE_CURSOR.IE_CURSOR_INVALID);
});

test("GetCursor: passable|travel bits → blocked/walk/travel (Map.cpp:1094–1101)", () => {
	const p = new Point(0, 0);
	assert.equal(withBlocked(0).getCursor(p), IE_CURSOR.IE_CURSOR_BLOCKED, "impassable");
	assert.equal(withBlocked(1).getCursor(p), IE_CURSOR.IE_CURSOR_WALK, "passable");
	assert.equal(withBlocked(2).getCursor(p), IE_CURSOR.IE_CURSOR_TRAVEL, "travel");
	assert.equal(
		withBlocked(3).getCursor(p),
		IE_CURSOR.IE_CURSOR_TRAVEL,
		"passable|travel → default",
	);
});

test("AddMapNote: anchors the note and replaces an editable note at the point (Map.cpp:277–282)", () => {
	const m = mkMap();
	const p = new Point(5, 5);
	const a = { readonly: false, text: "A" };
	m.addMapNote(p, a);
	assert.equal(m.mapnotes.length, 1);
	assert.equal(m.mapnotes[0].Pos, p, "Pos anchored");
	const b = { readonly: false, text: "B" };
	m.addMapNote(p, b);
	assert.equal(m.mapnotes.length, 1, "replaced, not appended");
	assert.equal(m.mapnotes[0].text, "B");
});

test("RemoveMapNote: removes the first editable note, keeps readonly (Map.cpp:284–292)", () => {
	const m = mkMap();
	const p = new Point(5, 5);
	const ro = { readonly: true, Pos: p, text: "RO" };
	const ed = { readonly: false, Pos: p, text: "ED" };
	m.mapnotes.push(ro, ed);
	m.removeMapNote(p);
	assert.equal(m.mapnotes.length, 1);
	assert.equal(m.mapnotes[0].text, "RO", "readonly kept, editable removed");
	// removing again is a no-op (only readonly remains)
	m.removeMapNote(p);
	assert.equal(m.mapnotes.length, 1);
});

test("AddMapNote does not displace a readonly note at the point (Map.cpp:278,286)", () => {
	const m = mkMap();
	const p = new Point(5, 5);
	const ro = { readonly: true, Pos: p, text: "RO" };
	m.mapnotes.push(ro);
	m.addMapNote(p, { readonly: false, text: "NEW" });
	assert.equal(m.mapnotes.length, 2, "readonly survives, new note appended");
	assert.equal(m.mapnotes[0].text, "RO");
	assert.equal(m.mapnotes[1].text, "NEW");
});
