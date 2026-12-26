// Interface::GetString / GetMBString / UpdateString (Interface.cpp:1344–1385):
// the "Strref On" dictionary flag, ALL_STRINGS_TAGGED, the ALTREF route, and
// the no-rewrite path of UpdateString.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { getMBString, getString, updateString } from "../src/core/Interface.js";

const TLK = { 10: "Hello <TAG>", 11: "Plain" };
const base = (ref, flags) => TLK[ref] ?? "";

test("Strref On from the dictionary unless STRREFOFF (:1356–1361)", () => {
	const dictionary = new Map([["Strref On", STRING_FLAGS.STRREFON]]);
	const got = getString(10, STRING_FLAGS.NONE, {
		getStringFrom: (r, f) => `${r}|${f}`,
		dictionary,
	});
	assert.equal(got, "10|" + STRING_FLAGS.STRREFON);
	const off = getString(10, STRING_FLAGS.STRREFOFF, {
		getStringFrom: (r, f) => `${r}|${f}`,
		dictionary,
	});
	assert.equal(
		off,
		"10|" + STRING_FLAGS.STRREFOFF,
		"dictionary flag stays NONE; options pass through",
	);
});

test("ALL_STRINGS_TAGGED forces RESOLVE_TAGS (:1363–1367)", () => {
	const got = getString(10, STRING_FLAGS.NONE, {
		getStringFrom: (r, f) => `${r}|${f}`,
		hasFeature: (flag) => flag === GFFlags.ALL_STRINGS_TAGGED,
	});
	assert.equal(got, "10|" + STRING_FLAGS.RESOLVE_TAGS);
});

test("ALTREF routes to strings2; INVALID stays on the main TLK (:1369–1372)", () => {
	const alt = { getString: (r, f) => `alt:${r}|${f}` };
	const routed = getString(10 | ieStrRef.ALTREF, STRING_FLAGS.NONE, {
		getStringFrom: base,
		strings2: alt,
	});
	assert.equal(routed, `alt:${10 | ieStrRef.ALTREF}|${STRING_FLAGS.NONE}`);
	assert.equal(
		getString(10, STRING_FLAGS.NONE, { getStringFrom: base, strings2: alt }),
		"Hello <TAG>",
	);
	assert.equal(
		getString(ieStrRef.INVALID, STRING_FLAGS.NONE, { getStringFrom: base, strings2: alt }),
		"",
	);
});

test("GetMBString returns the byte form of the resolved text (:1381–1385)", () => {
	const bytes = getMBString(11, STRING_FLAGS.NONE, { getStringFrom: base });
	assert.ok(bytes instanceof Uint8Array);
	assert.equal(new TextDecoder().decode(bytes), "Plain");
});

test("UpdateString rewrites only when the text differs (:1344–1351)", () => {
	let writes = 0;
	const strings = {
		updateString: (ref, text) => {
			writes += 1;
			return 20;
		},
	};
	const seams = { getStringFrom: base, strings };
	assert.equal(updateString(11, "Plain", seams), 11, "same text → original strref");
	assert.equal(writes, 0);
	assert.equal(updateString(11, "Changed", seams), 20);
	assert.equal(writes, 1);
});
