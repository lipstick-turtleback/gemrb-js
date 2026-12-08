// Wave 18 W18-S1-03 — the camelCase-named cites that no instrument could see.
//
// `check-oracle-cites`'s NAMED regex (`scripts/check-oracle-cites.mjs:233`) requires the cite's
// name slot to be CAPITALISED, so every cite whose name is a port method (`tolower`, `c_str`,
// `read_samples`, `finishedCallback`) was never resolved against its definition: 14 of the 49
// such cites in this slice had drifted off it by −19 to +4 lines, and two ranges ran into the
// next function (`StringView.js`'s `empty` landed on `begin`; `OGGReader.js`'s `read_samples`
// ended inside `ReadSamplesIntoChannels`).
//
// The law pinned here is the same one the gate applies to capitalised names, applied by hand to
// the lowercase family: a cite's START is the declaration it names and its range ENDS on that
// declaration's last line. Each row's numbers were re-derived from the oracle this wave, not
// copied from the report (which was off by one on `tolower`: the comment above the definition is
// `CString.h:50`, the definition — and the cite — is `:51`).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { assertCiteOnDeclaration, hasOracle, oracleLine } from "./helpers/oracle-cite.js";

const SKIP = hasOracle ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent";

/** @type {Parameters<typeof assertCiteOnDeclaration>[0][]} */
const CITES = [
	{
		row: "W18-S1-03",
		port: "core/Strings/CString.js",
		name: "tolower",
		oracle: "core/Strings/CString.h",
		ranges: [[51, 54]],
		needles: ["inline int tolower(int ch)"],
	},
	{
		// `explicit operator std::string() const noexcept` — the converting operator the port's
		// toStdString() stands in for; the cite is on the operator, not on its body.
		row: "W18-S1-03",
		port: "core/Strings/CString.js",
		name: "operator std::string",
		oracle: "core/Strings/CString.h",
		ranges: [[246, 249]],
		needles: ["explicit operator std::string() const noexcept"],
	},
	{
		row: "W18-S1-03",
		port: "core/Strings/CString.js",
		name: "begin",
		oracle: "core/Strings/CString.h",
		ranges: [[251, 254]],
		needles: ["const_iterator begin() const noexcept"],
	},
	{
		row: "W18-S1-03",
		port: "core/Strings/CString.js",
		name: "end",
		oracle: "core/Strings/CString.h",
		ranges: [[256, 259]],
		needles: ["const_iterator end() const noexcept"],
	},
	{
		row: "W18-S1-03",
		port: "core/Strings/StringView.js",
		name: "c_str",
		oracle: "core/Strings/StringView.h",
		ranges: [[69, 72]],
		needles: ["CharT* c_str() const noexcept"],
	},
	{
		row: "W18-S1-03",
		port: "core/Strings/StringView.js",
		name: "length",
		oracle: "core/Strings/StringView.h",
		ranges: [[74, 77]],
		needles: ["size_type length() const noexcept"],
	},
	{
		// The reported worst of the accessor block: `:83–86` is `begin`, one function past.
		row: "W18-S1-03",
		port: "core/Strings/StringView.js",
		name: "empty",
		oracle: "core/Strings/StringView.h",
		ranges: [[79, 82]],
		needles: ["bool empty() const noexcept"],
	},
	{
		row: "W18-S1-03",
		port: "core/Strings/StringView.js",
		name: "operator[]",
		oracle: "core/Strings/StringView.h",
		ranges: [[114, 117]],
		needles: ["CharT& operator[](size_t i) const noexcept"],
	},
	{
		row: "W18-S1-03",
		port: "core/Strings/StringView.js",
		name: "operator==",
		oracle: "core/Strings/StringView.h",
		ranges: [[119, 126]],
		needles: ["bool operator==(const StringViewImp<CharT>& other) const noexcept"],
	},
	{
		// `:60–65` was `begin()`/`end()`; `find` starts at `:71`.
		row: "W18-S1-03",
		port: "plugins/INIImporter/INIImporter.js",
		name: "find",
		oracle: "plugins/INIImporter/INIImporter.cpp",
		ranges: [[71, 76]],
		needles: ["INIImporter::KeyValueGroupIterator INIImporter::find(StringView tag) const"],
	},
	{
		row: "W18-S1-03",
		port: "plugins/WAVReader/WAVReader.js",
		name: "RawPCMReader::read_samples",
		oracle: "plugins/WAVReader/WAVReader.cpp",
		ranges: [[55, 77]],
		needles: ["size_t RawPCMReader::read_samples(short* buffer, size_t count)"],
	},
	{
		row: "W18-S1-03",
		port: "plugins/ACMReader/ACMReader.js",
		name: "make_new_samples",
		oracle: "plugins/ACMReader/ACMReader.cpp",
		ranges: [[64, 76]],
		needles: ["int ACMReader::make_new_samples()"],
	},
	{
		// `:113–135` started inside the read loop and ended inside ReadSamplesIntoChannels.
		row: "W18-S1-03",
		port: "plugins/OGGReader/OGGReader.js",
		name: "read_samples",
		oracle: "plugins/OGGReader/OGGReader.cpp",
		ranges: [[95, 120]],
		needles: ["size_t OGGReader::read_samples(short* buffer, size_t count)"],
	},
	{
		row: "W18-S1-03",
		port: "plugins/SDLAudio/ChannelManager.js",
		name: "finishedCallback",
		oracle: "plugins/SDLAudio/ChannelManager.cpp",
		ranges: [[61, 65]],
		needles: ["void ChannelManager::finishedCallback(int channel)"],
	},
];

for (const cite of CITES) {
	test(`${cite.name} (${cite.oracle}) cites its own definition — ${cite.port}`, {
		skip: SKIP,
	}, () => {
		assertCiteOnDeclaration(cite);
	});
}

test("the table still covers all 14 sites and none of them cites a comment line", {
	skip: SKIP,
}, () => {
	// Why this family was invisible: every drifted cite was still *inside* its oracle file, and
	// the report's own count (14 in 7 files) is the only thing keeping the sweep complete, so the
	// count is pinned here. The comment/blank half is the shape that let a cite name a doc block
	// (`Direction (FogRenderer.h:71–83)` was a `@struct` comment) and pass for a declaration.
	assert.equal(CITES.length, 14, "seven files, fourteen lowercase-named cites (W18-S1-03)");
	assert.deepEqual(
		[...new Set(CITES.map((cite) => cite.port))].sort(),
		[
			"core/Strings/CString.js",
			"core/Strings/StringView.js",
			"plugins/ACMReader/ACMReader.js",
			"plugins/INIImporter/INIImporter.js",
			"plugins/OGGReader/OGGReader.js",
			"plugins/SDLAudio/ChannelManager.js",
			"plugins/WAVReader/WAVReader.js",
		],
		"the seven files the row lists",
	);
	for (const cite of CITES) {
		for (const [start] of cite.ranges) {
			const line = oracleLine(cite.oracle, start);
			assert.ok(
				!/^\s*(\/\/|\/\*|\*)/.test(line) && line.trim() !== "",
				`${cite.row}: ${cite.oracle}:${start} is a comment or blank, not a declaration`,
			);
		}
	}
});
