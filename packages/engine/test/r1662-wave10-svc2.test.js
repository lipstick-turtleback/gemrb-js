// SPDX-License-Identifier: GPL-2.0-or-later
// W10-SVC-2 — the alternate (female) talk table was never opened. boot supplied only
// `getStringFrom`, so `Interface.getString`'s ieStrRef.ALTREF branch (core/Interface.js:1727)
// was dead and every `strref & 0x0100000` resolved from the male TLK. The comment that
// legitimised it ("BG2:EE ships a single dialog.tlk") is wrong for a localised SKU:
// `lang/*/dialogf.tlk` exists in the shipped installs.
//
// Interface.cpp:518–538 — upstream:
//   if (strings->HasAltTLK())            // TLKImporter.cpp:426–430 — language id != 0
//     strings2 = <TLK plugin>; open dialogf.tlk (GamePath, then GameLanguagePath)
//     on failure: two ERRORs and strings2 = strings

import assert from "node:assert/strict";
import test from "node:test";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { buildTlk, memoryRandomAccess } from "@gemrb-js/formats/testing/fixtures";
import { bootEngine, createTlkStringCache } from "../src/boot.js";
import { getString as interfaceGetString } from "../src/core/Interface.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("W10-SVC-2: a localised install opens dialogf.tlk and ieStrRef.ALTREF reads from it", () => {
	const main = buildTlk({ strings: [{ text: "He says" }], language: 8 });
	const female = buildTlk({ strings: [{ text: "She says" }], language: 8 });
	const opened = [];
	const cache = createTlkStringCache(
		{
			openSync(path) {
				opened.push(path);
				if (path === "lang/de_DE/dialog.tlk") return memoryRandomAccess(path, main);
				if (path === "lang/de_DE/dialogf.tlk") return memoryRandomAccess(path, female);
				throw new Error(`missing ${path}`);
			},
		},
		{ languagePath: "lang/de_DE" },
	);
	assert.equal(cache.getString(0), "He says");
	assert.equal(cache.hasAltTlk(), true, "TLKImporter::HasAltTLK is the language id");
	assert.ok(opened.includes("lang/de_DE/dialogf.tlk"), "the alt table was opened");
	assert.equal(cache.getString2(0), "She says", "the alternate table's own text");

	// GetString routes an ieStrRef.ALTREF strref to strings2 and everything else to the
	// main table (Interface.cpp:1366–1371). GemRB passes the strref through unmasked
	// (TLKImporter::GetString seeks `18 + strref*26`), so the male/female entry indices
	// differ by the ALTREF bit — the routing, not an offset trick, is the law here.
	const seen = [];
	const seams = {
		getStringFrom: (ref) => {
			seen.push(["main", ref]);
			return "He says";
		},
		dictionary: new Map(),
		strings2: {
			getString: (ref) => {
				seen.push(["alt", ref]);
				return "She says";
			},
		},
	};
	assert.equal(interfaceGetString(ieStrRef.ALTREF, 0, seams), "She says");
	assert.equal(interfaceGetString(0, 0, seams), "He says");
	assert.deepEqual(seen, [
		["alt", ieStrRef.ALTREF],
		["main", 0],
	]);
});

test("W10-SVC-2: English (language id 0) has no alt table and never probes one", () => {
	const main = buildTlk({ strings: [{ text: "Only English" }] });
	const paths = [];
	const cache = createTlkStringCache(
		{
			openSync(path) {
				paths.push(path);
				if (path === "dialog.tlk") return memoryRandomAccess(path, main);
				throw new Error("missing");
			},
		},
		{ languagePath: "lang/en_US" },
	);
	assert.equal(cache.getString(0), "Only English");
	assert.equal(cache.hasAltTlk(), false);
	assert.deepEqual(paths, ["dialog.tlk"], "no dialogf.tlk probe for English");
	// Without the seam the ALTREF value is looked up as-is in the main table, i.e. it
	// reads as missing — which is exactly why the missing seam was a real bug and not a
	// harmless fallback.
	assert.equal(
		interfaceGetString(ieStrRef.ALTREF, 0, { getStringFrom: (r) => cache.getString(r) }),
		"",
		"no alt table → no female text",
	);
});

test("W10-SVC-2: a missing dialogf.tlk logs the two upstream ERRORs and falls back", () => {
	const lines = [];
	const logger = {
		error: (owner, _fmt, msg) => lines.push(`ERROR ${owner}: ${msg}`),
		warning: () => {},
		message: (owner, _fmt, msg) => lines.push(`MESSAGE ${owner}: ${msg}`),
		debug: () => {},
		once: () => {},
		getLevel: () => 0,
	};
	const main = buildTlk({ strings: [{ text: "He says" }], language: 8 });
	const cache = createTlkStringCache(
		{
			openSync(path) {
				if (path === "lang/fr_FR/dialog.tlk") return memoryRandomAccess(path, main);
				throw new Error("missing");
			},
		},
		{ logger, languagePath: "lang/fr_FR" },
	);
	assert.equal(cache.hasAltTlk(), false);
	assert.equal(cache.getString2(0), "", "no alt table → no alt text");
	const joined = lines.join("\n");
	assert.match(joined, /ERROR Core: Cannot find DialogF\.tlk\./);
	assert.match(joined, /Falling back to main TLK file/);
	assert.match(
		joined,
		/MESSAGE Core: Loading DialogF\.tlk file/,
		"upstream logs the attempt (MESSAGE)",
	);
});

test("W10-SVC-2: boot opens dialogf.tlk on a localised install", async () => {
	// strref 0 is the empty string by law (TLKImporter::GetString, :359), so the fixture
	// reads index 1.
	const main = buildTlk({ strings: [{ text: "" }, { text: "He says" }], language: 8 });
	const female = buildTlk({ strings: [{ text: "" }, { text: "She says" }], language: 8 });
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("lang/de_DE/dialog.tlk", main)
		.addFile("lang/de_DE/dialogf.tlk", female);
	const opened = [];
	const openSync = filesystem.openSync.bind(filesystem);
	filesystem.openSync = (path) => {
		opened.push(path);
		return openSync(path);
	};
	const eng = await bootEngine({
		filesystem,
		logger: quiet,
		config: { GameLanguagePath: "lang/de_DE", gamePath: "" },
	});
	assert.equal(eng.getString(1), "He says", "the main table is wired");
	assert.ok(
		opened.includes("lang/de_DE/dialogf.tlk"),
		"the alternate table is opened at boot (Interface.cpp:518–538)",
	);
});
