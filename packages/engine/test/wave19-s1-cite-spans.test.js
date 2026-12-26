// SPDX-License-Identifier: GPL-2.0-or-later
// Wave 19, W19-S1-03 / W19-S1-09 — range cites that started in the previous symbol.
//
// `check-oracle-cites` accepts a named *range* as soon as the identifier appears ANYWHERE inside
// it (scripts/check-oracle-cites.mjs:304–314), so nine cites whose range began one symbol earlier
// passed the gate for four waves: a `SetAt` cite that started at `LRUCache.h:55` (the constructor
// above it) and an `evictionNotice` one at `BufferCache.h:19` (the entry's constructor). Each case below states the
// law a reader depends on — the cited START is the line the symbol is declared on, the cited END
// is its own closing line — and re-derives both from the oracle, not from the audit report.
//
// The last case is W19-S1-09: a nameless constant's bare `ACMReader.cpp:104` pointed seven lines
// into `ReadSamplesIntoChannels`; the constant is declared at :97.
import assert from "node:assert/strict";
import test from "node:test";

import { CHANNEL_SPLIT_SAMPLE_SIZE } from "@gemrb-js/formats/plugins/ACMReader/ACMReader.js";
import { assertCiteOnDeclaration, hasOracle, oracleLine, portText } from "./helpers/oracle-cite.js";

const SKIP = hasOracle ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent";

/** @type {Parameters<typeof assertCiteOnDeclaration>[0][]} */
const CITES = [
	{
		row: "W19-S1-03",
		port: "core/LRUCache.js",
		name: "SetAt",
		oracle: "core/LRUCache.h",
		ranges: [[71, 100]],
		needles: ["void SetAt(const public_key_t& key, ARGS&&... args)"],
	},
	{
		row: "W19-S1-03",
		port: "core/LRUCache.js",
		name: "evict",
		oracle: "core/LRUCache.h",
		ranges: [[140, 157]],
		needles: ["void evict()"],
	},
	{
		row: "W19-S1-03",
		port: "core/LRUCache.js",
		name: "moveToBack",
		oracle: "core/LRUCache.h",
		ranges: [[159, 167]],
		needles: ["void moveToBack(QueueItem* item)"],
	},
	{
		row: "W19-S1-03",
		port: "core/LRUCache.js",
		name: "unlink",
		oracle: "core/LRUCache.h",
		ranges: [[169, 185]],
		needles: ["void unlink(QueueItem* item)"],
	},
	{
		row: "W19-S1-03",
		port: "core/Strings/CString.js",
		name: "erase",
		oracle: "core/Strings/CString.h",
		ranges: [[147, 153]],
		needles: ["FixedSizeString& erase(size_type pos, size_type len = npos) noexcept"],
		text: "erase (CString.h:147–153)",
	},
	{
		row: "W19-S1-03",
		port: "core/Strings/String.js",
		name: "FindFirstNotOf",
		oracle: "core/Strings/String.h",
		ranges: [[62, 70]],
		needles: ["typename STR::size_type FindFirstNotOf(const STR& s, "],
	},
	{
		row: "W19-S1-03",
		port: "core/Logging/Loggers/Stdio.js",
		name: "createStreamLogWriter",
		oracle: "core/Logging/Loggers/Stdio.cpp",
		ranges: [[115, 121]],
		needles: [
			"static Logger::WriterPtr createStreamLogWriter(FILE* stream, ANSIColor color) noexcept",
		],
	},
	{
		row: "W19-S1-03",
		port: "core/Audio/BufferCache.js",
		name: "evictionNotice",
		oracle: "core/Audio/BufferCache.h",
		ranges: [[22]],
		needles: ["void evictionNotice() const { /* No need. */ }"],
		text: "evictionNotice (BufferCache.h:22)",
	},
	{
		row: "W19-S1-03",
		port: "core/MoviePlayer.js",
		name: "MoviePlayerControls",
		oracle: "core/MoviePlayer.h",
		ranges: [[120, 122]],
		needles: ["explicit MoviePlayerControls(MoviePlayer& player)"],
		tail: "};",
		text: "MoviePlayerControls (MoviePlayer.h:120–122, MoviePlayer.cpp:128–141)",
	},
	// The five residual calls the tightened rule surfaced in this slice, each re-read in the oracle
	// (wave 19, follow-up round): two started 1 line late, one ran into the next symbol, one stopped
	// three lines short of its function, and the class cite began inside CstrLess.
	{
		row: "W19-S1-03",
		port: "core/Strings/String.js",
		name: "Count",
		oracle: "core/Strings/String.h",
		ranges: [[237, 246]],
		needles: ["GEM_EXPORT_T size_t Count(const STR& str, typename STR::value_type delim"],
	},
	{
		row: "W19-S1-03",
		port: "core/MoviePlayer.js",
		name: "DrawSelf",
		oracle: "core/MoviePlayer.h",
		ranges: [[109]],
		needles: ["void DrawSelf(const Region& /*drawFrame*/, const Region& /*clip*/) override {}"],
	},
	{
		row: "W19-S1-03",
		port: "core/MoviePlayer.js",
		name: "OnMouseDown",
		oracle: "core/MoviePlayer.h",
		ranges: [[113, 117]],
		needles: ["bool OnMouseDown(const MouseEvent& /*me*/, unsigned short /*Mod*/) override"],
	},
	{
		row: "W19-S1-03",
		port: "plugins/ACMReader/ACMReader.js",
		name: "Import",
		oracle: "plugins/ACMReader/ACMReader.cpp",
		ranges: [[11, 63]],
		needles: ["bool ACMReader::Import(DataStream* str)"],
	},
	{
		row: "W19-S1-03",
		port: "core/Strings/CString.js",
		name: "FixedSizeString",
		oracle: "core/Strings/CString.h",
		ranges: [[87, 305]],
		needles: ["class FixedSizeString {"],
		tail: "};",
	},
	// The two found while verifying the residuals: the CoreSettings cite began a symbol early (on
	// `namespace GemRB {`) and stopped inside the field list, and the ClearScriptingRefs cite pointed
	// at the destructor's CALL site rather than the declaration. Neither is written in cite shape
	// here — this file is scanned by check-oracle-cites, and a quoted stale cite would be drift too.
	{
		row: "W19-S1-03",
		port: "core/InterfaceConfig.js",
		name: "CoreSettings",
		oracle: "core/InterfaceConfig.h",
		ranges: [[37, 117]],
		needles: ["struct CoreSettings {"],
		tail: "};",
	},
	{
		row: "W19-S1-03",
		port: "core/Interface.js",
		name: "ClearScriptingRefs",
		oracle: "core/GUI/View.cpp",
		ranges: [[920, 930]],
		needles: ["void View::ClearScriptingRefs() noexcept"],
	},
];

for (const cite of CITES) {
	test(`${cite.row}: ${cite.name} is cited on its own definition (${cite.oracle.split("/").pop()})`, {
		skip: SKIP,
	}, () => {
		assertCiteOnDeclaration(cite);
	});
}

test("W19-S1-03: the MoviePlayer.cpp half of the paired cite is the handler it names", {
	skip: SKIP,
}, () => {
	assert.match(oracleLine("core/MoviePlayer.cpp", 128), /bool MoviePlayerControls::OnKeyPress/);
	assert.equal(oracleLine("core/MoviePlayer.cpp", 141).trim(), "}", "the handler ends at :141");
});

test("W19-S1-09: CHANNEL_SPLIT_SAMPLE_SIZE is cited at ACMReader.cpp:97", { skip: SKIP }, () => {
	assert.equal(
		oracleLine("plugins/ACMReader/ACMReader.cpp", 97),
		"static constexpr size_t CHANNEL_SPLIT_SAMPLE_SIZE = 2048;",
	);
	assert.ok(
		portText("plugins/ACMReader/ACMReader.js").includes("ACMReader.cpp:97"),
		"the constant's comment carries the cite",
	);
	assert.ok(
		!portText("plugins/ACMReader/ACMReader.js").includes("ACMReader.cpp:104"),
		"the seven-lines-late cite is gone",
	);
	assert.equal(CHANNEL_SPLIT_SAMPLE_SIZE, 2048, "the value is unchanged");
});
