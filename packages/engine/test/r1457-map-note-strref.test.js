// r1457 — MapNote text ctor allocates a dynamic strref via core->UpdateString
// (Map.cpp:149–153 → Interface.cpp:1344–1351 → TLK override). Previously the port held
// the text inline with strref left INVALID; now the wired updateString seam assigns the
// strref, and the text stays inline for hosts without a writable TLK override.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { AreaMap, Point, TileMap } from "../src/index.js";

test("r1457 AddMapNote with literal text allocates a dynamic strref via updateString (Map.cpp:149–153)", () => {
	let asked = null;
	const m = new AreaMap("AR01", new TileMap(), {
		updateString: (ref, text) => {
			asked = [ref, text];
			return 0x10005;
		},
		getString: (r) => `resolved:${r}`,
	});
	m.addMapNote(new Point(5, 5), 3, "hello world", false);
	assert.equal(m.mapnotes.length, 1);
	assert.deepEqual(asked, [ieStrRef.INVALID, "hello world"], "UpdateString(INVALID, text)");
	assert.equal(m.mapnotes[0].strref, 0x10005, "dynamic strref stored");
	assert.equal(m.mapnotes[0].text, "hello world", "text kept inline");
	assert.equal(m.mapnotes[0].color, 3, "color kept");
});

test("r1457 AddMapNote text without an updateString seam keeps strref INVALID (degraded host)", () => {
	const m = new AreaMap("AR01", new TileMap(), {});
	m.addMapNote(new Point(1, 1), 9, "note", true);
	assert.equal(m.mapnotes[0].strref, ieStrRef.INVALID >>> 0);
	assert.equal(m.mapnotes[0].text, "note");
	assert.equal(m.mapnotes[0].color, 8, "color clamped to 0..8 (Map.cpp:151)");
});

test("r1457 AddMapNote strref form resolves text via getString (Map.cpp:157–161)", () => {
	const m = new AreaMap("AR01", new TileMap(), { getString: (r) => `strref#${r}` });
	m.addMapNote(new Point(2, 2), 2, 12345, false);
	assert.equal(m.mapnotes[0].strref, 12345);
	assert.equal(m.mapnotes[0].text, "strref#12345");
});
