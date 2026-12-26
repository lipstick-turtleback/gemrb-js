// W18-S3-04 (Wave-18 S3-04) — the two header spans in `core/StringMgr.js`.
//
// `core/StringMgr.h` is 70 lines and header-only, so its block cites are the file's only
// description of what it ports. Both were off: `StringBlock` is `:27–38` (the cite said
// `:33–43`, which starts at the converting constructor and ends inside `STRING_FLAGS`), and
// `class GEM_EXPORT StringMgr` is `:56–66` (the cite said `:55–66`, one line early — the blank
// line after the Doxygen comment). The eight method cites under them were already exact, which
// is what made the wrong spans look verified to the range gate.
//
// Pinned here: the three structural spans are the header's own declaration ranges, and the
// eight method cites are exactly the pure-virtual block `:58`–`:65`.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../src/core/StringMgr.js", import.meta.url), "utf8");

test("StringBlock is StringMgr.h:27–38, the struct's own span", () => {
	assert.match(source, /StringBlock \(StringMgr\.h:27–38\)/, "the struct starts at :27");
	assert.doesNotMatch(source, /StringMgr\.h:33–43/, "not the converting constructor (:33)");
});

test("StringMgr is StringMgr.h:56–66, from `class` to its closing brace", () => {
	assert.match(source, /StringMgr \(StringMgr\.h:56–66\)/, "the class starts at :56");
	assert.doesNotMatch(source, /StringMgr\.h:55–66/, ":55 is the blank line above it");
});

test("STRING_FLAGS keeps the enum's span and the methods keep the pure-virtual block", () => {
	assert.match(source, /STRING_FLAGS \(StringMgr\.h:40–49\)/, "the enum is :40–49");
	// [`OpenAux` … `GetNextStrRef`] are the header's `:58`–`:65`, one cite each, in order.
	const methods = [...source.matchAll(/StringMgr\.h:(\d+)\)/g)].map((m) => Number(m[1]));
	assert.deepEqual(methods, [58, 59, 60, 61, 62, 63, 64, 65]);
});
