// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/exploration.md §"Map notes and the area map" — the map-note
// model and its three operations. Oracle: MapNote ctors and colour clamp (Map.cpp:144–157),
// MapNote::GetColor's nine-colour table (Map.cpp:159–174, literals from includes/RGBAColor.h:95–105),
// AddMapNote (Map.cpp:2780–2785), RemoveMapNote (Map.cpp:2787–2795) and MapNoteAtPoint
// (Map.cpp:2797–2806). Port: core/Map.js MapNote (275–311), addMapNote (1987–2015),
// removeMapNote (3294–3300), mapNoteAtPoint (526–531).
import assert from "node:assert/strict";
import test from "node:test";
import { ieStrRef } from "../../../packages/engine/src/core/ie_types.js";
import { AreaMap, MapNote } from "../../../packages/engine/src/core/Map.js";
import { Point } from "../../../packages/engine/src/core/Region.js";

const note = (color, readonly = false) => new MapNote(ieStrRef.INVALID, color, readonly);

/** The nine colours as literal RGB, RGBAColor.h:95–105 — orange is yellow upstream. */
const TABLE = [
	[0x00, 0x00, 0x00, 0xff],
	[0x80, 0x80, 0x80, 0xff],
	[0xa0, 0x00, 0xa0, 0xff],
	[0x00, 0xff, 0x00, 0xff],
	[0xff, 0xff, 0x00, 0xff],
	[0xff, 0x00, 0x00, 0xff],
	[0x00, 0x00, 0xff, 0xff],
	[0x00, 0x00, 0x80, 0xff],
	[0x00, 0x78, 0x00, 0xff],
];

test("the colour index clamps to 0..8 and GetColor returns the literal table (Map.cpp:144–174)", () => {
	assert.equal(note(12).color, 8, "above the table clamps to the last entry");
	assert.equal(note(-3).color, 0, "below the table clamps to the first entry");
	assert.equal(note(8).color, 8, "the top index is kept as-is");
	TABLE.forEach((rgba, index) => {
		const c = note(index).getColor();
		assert.deepEqual([c.r, c.g, c.b, c.a], rgba, `index ${index}`);
	});
});

test("adding at a point replaces an editable note but keeps a readonly one (Map.cpp:2780–2795)", () => {
	const map = new AreaMap("AR0001", null, {});
	const at = new Point(100, 200);

	const first = note(1);
	map.addMapNote(at, first);
	assert.equal(map.getMapNoteCount(), 1, "one note");
	assert.deepEqual([map.getMapNote(0).Pos.x, map.getMapNote(0).Pos.y], [100, 200], "Pos is copied");

	const second = note(2);
	map.addMapNote(at, second);
	assert.equal(map.getMapNoteCount(), 1, "the editable note at the point was replaced");
	assert.equal(map.getMapNote(0), second, "the replacement is the new note, not a copy");

	// The removal runs whatever the incoming note's readonly bit is: a readonly add
	// still displaces the editable note underneath it.
	const readonly = note(3, true);
	map.addMapNote(at, readonly);
	assert.equal(map.getMapNoteCount(), 1, "the readonly add displaced the editable note");
	assert.equal(map.getMapNote(0), readonly, "the readonly note is the survivor");

	// A readonly note is never the victim, so an editable add appends beside it.
	const after = note(4);
	map.addMapNote(at, after);
	assert.equal(map.getMapNoteCount(), 2, "the readonly note is kept, the new note is appended");
	assert.equal(map.getMapNote(1), after, "appended at the end");

	map.removeMapNote(at);
	assert.equal(map.getMapNoteCount(), 1, "the first non-readonly note went");
	assert.equal(map.getMapNote(0), readonly, "the readonly note survives");
	map.removeMapNote(at);
	assert.equal(map.getMapNoteCount(), 1, "a second removal is a no-op: only readonly is left");
});

test("MapNoteAtPoint scans backwards and needs Distance < radius strictly (Map.cpp:2797–2806)", () => {
	const map = new AreaMap("AR0001", null, {});
	const older = note(1);
	const newer = note(2);
	map.addMapNote(new Point(100, 100), older);
	map.addMapNote(new Point(102, 100), newer);

	assert.equal(map.mapNoteAtPoint(new Point(101, 100), 5), newer, "the newest note wins a tie");
	assert.equal(map.mapNoteAtPoint(new Point(100, 100), 5), newer, "still the newest within radius");
	assert.equal(map.mapNoteAtPoint(new Point(107, 100), 5), null, "distance 5 is not < 5");
	assert.equal(map.mapNoteAtPoint(new Point(107, 100), 6), newer, "distance 5 is < 6");
});
